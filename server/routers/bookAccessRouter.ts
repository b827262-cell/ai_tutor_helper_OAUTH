import { z } from "zod";
import { TRPCError } from "@trpc/server";
import IPCIDR from "ip-cidr";
import { router, publicProcedure, adminProcedure } from "../_core/trpc";
import { getClientIp } from "../ipRegionResolver";
import { getSystemSetting, setSystemSetting } from "../db";

const BOOK_ACCESS_ENABLED_KEY = "book_access_ip_whitelist_enabled";
const BOOK_ACCESS_WHITELIST_KEY = "book_access_ip_whitelist";
const BOOK_ACCESS_REQUIRE_STUDENT_CODE_KEY = "book_access_require_student_code";
const BOOK_ACCESS_STUDENT_CODES_KEY = "book_access_student_codes";
const BOOK_ACCESS_STUDENT_DIRECTORY_KEY = "book_access_student_directory";
const BOOK_ACCESS_ITEM_RULES_KEY = "book_access_item_rules";
const BOOK_ACCESS_CLASSES_KEY = "book_access_classes";

const DEFAULT_TEST_STUDENT_CODES = ["STU001", "STU002", "IBRAIN001", "TEST001"];

const itemAccessRuleSchema = z.enum(["inherit", "free", "class_only", "locked"]);
type ItemAccessRule = z.infer<typeof itemAccessRuleSchema>;

const studentRecordSchema = z.object({
  code: z.string().min(1).max(80),
  name: z.string().max(120).optional().default(""),
});
type StudentRecord = z.infer<typeof studentRecordSchema>;

const classGroupSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().min(1).max(120),
  studentCodes: z.array(z.string().max(80)).max(2000),
  bookIds: z.array(z.number().int().positive()).max(5000),
});
type ClassGroup = z.infer<typeof classGroupSchema>;

function normalizeIp(ip: string) {
  const normalized = ip.trim().replace(/^::ffff:/, "");
  if (normalized === "::1") return "127.0.0.1";
  return normalized;
}

function parseWhitelist(raw: string | null) {
  if (!raw) return [];
  return Array.from(new Set(
    raw
      .split(/[\n,\s]+/)
      .map((item) => item.trim())
      .filter(Boolean),
  ));
}

function normalizeStudentCode(code: string | null | undefined) {
  return (code || "").trim().toUpperCase();
}

function parseStudentCodes(raw: string | null) {
  const source = raw === null ? DEFAULT_TEST_STUDENT_CODES.join("\n") : raw;
  if (!source) return [];
  return Array.from(new Set(
    source
      .split(/[\n,\s]+/)
      .map((item) => normalizeStudentCode(item))
      .filter(Boolean),
  ));
}

function normalizeStudentDirectory(records: StudentRecord[] | undefined): StudentRecord[] {
  const byCode = new Map<string, StudentRecord>();
  for (const record of records ?? []) {
    const result = studentRecordSchema.safeParse(record);
    if (!result.success) continue;
    const code = normalizeStudentCode(result.data.code);
    if (!code) continue;
    byCode.set(code, {
      code,
      name: (result.data.name ?? "").trim(),
    });
  }
  return Array.from(byCode.values());
}

function parseStudentDirectory(raw: string | null): StudentRecord[] {
  if (!raw) {
    return DEFAULT_TEST_STUDENT_CODES.map((code) => ({ code, name: "" }));
  }
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return normalizeStudentDirectory(parsed);
  } catch {
    return [];
  }
}

function parseItemRules(raw: string | null): Record<string, ItemAccessRule> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const result: Record<string, ItemAccessRule> = {};
    for (const [key, value] of Object.entries(parsed)) {
      const parsedRule = itemAccessRuleSchema.safeParse(value);
      if (/^\d+$/.test(key) && parsedRule.success && parsedRule.data !== "inherit") {
        result[key] = parsedRule.data;
      }
    }
    return result;
  } catch {
    return {};
  }
}

function normalizeItemRules(rules: Record<string, ItemAccessRule> | undefined) {
  const result: Record<string, ItemAccessRule> = {};
  for (const [key, value] of Object.entries(rules ?? {})) {
    const parsedRule = itemAccessRuleSchema.safeParse(value);
    if (/^\d+$/.test(key) && parsedRule.success && parsedRule.data !== "inherit") {
      result[key] = parsedRule.data;
    }
  }
  return result;
}

function parseClassGroups(raw: string | null): ClassGroup[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const groups: ClassGroup[] = [];
    for (const group of parsed) {
      const result = classGroupSchema.safeParse(group);
      if (!result.success) continue;
      groups.push({
        ...result.data,
        studentCodes: Array.from(new Set(result.data.studentCodes.map(normalizeStudentCode).filter(Boolean))),
        bookIds: Array.from(new Set(result.data.bookIds.filter((id: number) => Number.isInteger(id) && id > 0))),
      });
    }
    return groups.filter((group) => group.name.trim());
  } catch {
    return [];
  }
}

function normalizeClassGroups(groups: ClassGroup[] | undefined): ClassGroup[] {
  const normalized: ClassGroup[] = [];
  for (const group of groups ?? []) {
    const result = classGroupSchema.safeParse(group);
    if (!result.success) continue;
    normalized.push({
      id: result.data.id.trim(),
      name: result.data.name.trim(),
      studentCodes: Array.from(new Set(result.data.studentCodes.map(normalizeStudentCode).filter(Boolean))),
      bookIds: Array.from(new Set(result.data.bookIds.filter((id: number) => Number.isInteger(id) && id > 0))),
    });
  }
  return normalized.filter((group) => group.id && group.name);
}

function ipMatchesRule(clientIp: string, rule: string) {
  const ip = normalizeIp(clientIp);
  const normalizedRule = normalizeIp(rule);
  if (!normalizedRule) return false;
  if (normalizedRule === ip) return true;

  try {
    if (!IPCIDR.isValidCIDR(normalizedRule)) return false;
    const cidr = new IPCIDR(normalizedRule);
    return cidr.contains(ip);
  } catch {
    return false;
  }
}

function isStudentAllowedForBook(classGroups: ClassGroup[], studentCode: string, bookId: number | null | undefined) {
  if (!studentCode || !bookId) return false;
  return classGroups.some((group) => (
    group.bookIds.includes(bookId) && group.studentCodes.includes(studentCode)
  ));
}

async function getBookAccessStatus(
  req: any,
  studentCode?: string | null,
  includePrivateSettings = false,
  bookId?: number | null,
) {
  const clientIp = normalizeIp(getClientIp(req));
  const enabledRaw = await getSystemSetting(BOOK_ACCESS_ENABLED_KEY).catch(() => null);
  const whitelistRaw = await getSystemSetting(BOOK_ACCESS_WHITELIST_KEY).catch(() => null);
  const requireStudentCodeRaw = await getSystemSetting(BOOK_ACCESS_REQUIRE_STUDENT_CODE_KEY).catch(() => null);
  const studentCodesRaw = await getSystemSetting(BOOK_ACCESS_STUDENT_CODES_KEY).catch(() => null);
  const studentDirectoryRaw = await getSystemSetting(BOOK_ACCESS_STUDENT_DIRECTORY_KEY).catch(() => null);
  const itemRulesRaw = await getSystemSetting(BOOK_ACCESS_ITEM_RULES_KEY).catch(() => null);
  const classGroupsRaw = await getSystemSetting(BOOK_ACCESS_CLASSES_KEY).catch(() => null);

  const globalEnabled = enabledRaw === "true";
  const globalStudentCodeRequired = requireStudentCodeRaw === "true";
  const whitelist = parseWhitelist(whitelistRaw);
  const studentCodes = parseStudentCodes(studentCodesRaw);
  const studentDirectory = parseStudentDirectory(studentDirectoryRaw);
  const itemRules = parseItemRules(itemRulesRaw);
  const classGroups = parseClassGroups(classGroupsRaw);
  const itemAccessRule = bookId ? itemRules[String(bookId)] ?? "inherit" : "inherit";
  const normalizedStudentCode = normalizeStudentCode(studentCode);

  const forcedFree = itemAccessRule === "free";
  const forcedLocked = itemAccessRule === "locked";
  const hasClassBookAssignments = Boolean(bookId) && classGroups.some((group) => group.bookIds.length > 0);
  const classOnly = itemAccessRule === "class_only" || hasClassBookAssignments;
  const enabled = !forcedFree && (globalEnabled || classOnly || forcedLocked);

  const ipAllowed = forcedFree || !globalEnabled || (!forcedLocked && whitelist.some((rule) => ipMatchesRule(clientIp, rule)));
  const classAccessVerified = forcedFree || !classOnly || isStudentAllowedForBook(classGroups, normalizedStudentCode, bookId);
  const globalStudentCodeVerified = forcedFree || !globalStudentCodeRequired || studentCodes.includes(normalizedStudentCode);
  const studentCodeRequired = !forcedFree && (globalStudentCodeRequired || classOnly);
  const studentCodeVerified = forcedFree || !studentCodeRequired || (classOnly ? classAccessVerified : globalStudentCodeVerified);
  const allowed = forcedFree || (!forcedLocked && ipAllowed && studentCodeVerified);
  const blockedReason = allowed
    ? null
    : forcedLocked
      ? "book_locked"
      : !ipAllowed
        ? "ip"
        : "student_code";

  const status = {
    clientIp,
    enabled,
    globalEnabled,
    whitelistText: whitelist.join("\n"),
    ipAllowed,
    studentCodeRequired,
    studentCodeVerified,
    classAccessVerified,
    hasStudentCode: Boolean(normalizedStudentCode),
    allowed,
    blockedReason,
    itemAccessRule,
  };

  if (!includePrivateSettings) return status;

  return {
    ...status,
    whitelist,
    studentCodes,
    studentCodesText: studentCodes.join("\n"),
    studentDirectory,
    itemRules,
    classGroups,
  };
}

export const bookAccessRouter = router({
  getStatus: publicProcedure
    .input(z.object({
      studentCode: z.string().optional().nullable(),
      bookId: z.number().optional().nullable(),
    }).optional())
    .query(async ({ ctx, input }) => {
      return getBookAccessStatus(ctx.req as any, input?.studentCode, false, input?.bookId);
    }),

  getItemRules: publicProcedure.query(async () => {
    const itemRulesRaw = await getSystemSetting(BOOK_ACCESS_ITEM_RULES_KEY).catch(() => null);
    return parseItemRules(itemRulesRaw);
  }),

  getAdminSettings: adminProcedure.query(async ({ ctx }) => {
    if (ctx.user.role !== "admin") {
      throw new TRPCError({ code: "FORBIDDEN", message: "Admin only" });
    }
    return getBookAccessStatus(ctx.req as any, null, true);
  }),

  updateSettings: adminProcedure
    .input(z.object({
      enabled: z.boolean(),
      whitelistText: z.string().max(20000),
      requireStudentCode: z.boolean(),
      studentCodesText: z.string().max(20000),
      studentDirectory: z.array(studentRecordSchema).max(5000).optional(),
      itemRules: z.record(z.string(), itemAccessRuleSchema).optional(),
      classGroups: z.array(classGroupSchema).max(200).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Admin only" });
      }

      const whitelist = parseWhitelist(input.whitelistText);
      const studentCodes = parseStudentCodes(input.studentCodesText);
      const studentDirectory = normalizeStudentDirectory(input.studentDirectory);
      const itemRules = normalizeItemRules(input.itemRules);
      const classGroups = normalizeClassGroups(input.classGroups);

      await setSystemSetting(
        BOOK_ACCESS_ENABLED_KEY,
        input.enabled ? "true" : "false",
        "書本與講義 IP 白名單限制",
      );
      await setSystemSetting(
        BOOK_ACCESS_WHITELIST_KEY,
        whitelist.join("\n"),
        "允許閱讀書本與講義的 IP 白名單，一行一個 IP 或 CIDR",
      );
      await setSystemSetting(
        BOOK_ACCESS_REQUIRE_STUDENT_CODE_KEY,
        input.requireStudentCode ? "true" : "false",
        "是否全域要求輸入學員編號",
      );
      await setSystemSetting(
        BOOK_ACCESS_STUDENT_CODES_KEY,
        studentCodes.join("\n"),
        "全域允許閱讀的測試學員編號",
      );
      await setSystemSetting(
        BOOK_ACCESS_STUDENT_DIRECTORY_KEY,
        JSON.stringify(studentDirectory),
        "測試用學員資料庫：學員編號與姓名",
      );
      await setSystemSetting(
        BOOK_ACCESS_ITEM_RULES_KEY,
        JSON.stringify(itemRules),
        "單本書本與講義閱讀規則：free/class_only/locked",
      );
      await setSystemSetting(
        BOOK_ACCESS_CLASSES_KEY,
        JSON.stringify(classGroups),
        "班級授權測試資料：班級、學員編號、可閱讀教材",
      );

      const status = await getBookAccessStatus(ctx.req as any, null, true);
      return {
        ...status,
        globalEnabled: input.enabled,
        whitelistText: whitelist.join("\n"),
        studentCodeRequired: input.requireStudentCode,
        studentCodesText: studentCodes.join("\n"),
        studentDirectory,
        itemRules,
        classGroups,
      };
    }),
});
