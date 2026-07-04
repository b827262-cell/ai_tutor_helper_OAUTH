import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { BookOpen, ChevronDown, ChevronRight, Plus, RefreshCw, Save, Search, ShieldAlert, Trash2, Users } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";

type ItemRule = "inherit" | "free" | "class_only" | "locked";
type BookKindFilter = "all" | "book" | "handout";

type ClassGroup = {
  id: string;
  name: string;
  studentCodes: string[];
  bookIds: number[];
};

type StudentRecord = {
  code: string;
  name: string;
};

function normalizeStudentCode(code: string | null | undefined) {
  return (code || "").trim().toUpperCase();
}

function normalizeStudentRecord(record: Partial<StudentRecord>): StudentRecord | null {
  const code = (record.code || "").trim().toUpperCase();
  if (!code) return null;
  return {
    code,
    name: (record.name || "").trim(),
  };
}

function getBookTitle(book: any) {
  return String(book?.title ?? "");
}

function getBookId(book: any) {
  return Number(book?.id);
}

function getBookKind(book: any) {
  return book?.contentType === "handout" ? "講義" : "書本";
}

function bookMatchesKindFilter(book: any, filter: BookKindFilter) {
  if (filter === "all") return true;
  const isHandout = book?.contentType === "handout";
  return filter === "handout" ? isHandout : !isHandout;
}

export default function AdminBookAccessSettings() {
  const [enabled, setEnabled] = useState(false);
  const [whitelistText, setWhitelistText] = useState("");
  const [requireStudentCode, setRequireStudentCode] = useState(false);
  const [studentCodesText, setStudentCodesText] = useState("");
  const [studentDirectory, setStudentDirectory] = useState<StudentRecord[]>([]);
  const [studentDirectorySearch, setStudentDirectorySearch] = useState("");
  const [itemRules, setItemRules] = useState<Record<string, ItemRule>>({});
  const [classGroups, setClassGroups] = useState<ClassGroup[]>([]);
  const [itemSearch, setItemSearch] = useState("");
  const [itemKindFilter, setItemKindFilter] = useState<BookKindFilter>("all");
  const [classBookSearch, setClassBookSearch] = useState<Record<string, string>>({});
  const [classBookKindFilter, setClassBookKindFilter] = useState<Record<string, BookKindFilter>>({});
  const [classStudentSearch, setClassStudentSearch] = useState<Record<string, string>>({});
  const [collapsedClassIds, setCollapsedClassIds] = useState<Record<string, boolean>>({});
  const [selectedItemIds, setSelectedItemIds] = useState<number[]>([]);
  const [bulkRule, setBulkRule] = useState<ItemRule>("class_only");

  const statusQuery = trpc.bookAccess.getAdminSettings.useQuery(undefined, {
    refetchOnWindowFocus: false,
  });
  const { data: books = [] } = trpc.smartBookAdmin.list.useQuery(undefined, {
    refetchOnWindowFocus: false,
  });

  const updateMutation = trpc.bookAccess.updateSettings.useMutation({
    onSuccess: (data, variables) => {
      const adminData = data as any;
      setEnabled(adminData.globalEnabled ?? variables.enabled);
      setWhitelistText(adminData.whitelistText ?? variables.whitelistText);
      setRequireStudentCode(adminData.studentCodeRequired ?? variables.requireStudentCode);
      setStudentCodesText(adminData.studentCodesText ?? variables.studentCodesText);
      setStudentDirectory(adminData.studentDirectory ?? variables.studentDirectory ?? []);
      setItemRules(adminData.itemRules ?? variables.itemRules ?? {});
      setClassGroups(adminData.classGroups ?? variables.classGroups ?? []);
      toast.success("閱讀門禁設定已儲存");
    },
    onError: (error) => {
      toast.error(error.message || "設定儲存失敗");
    },
  });

  useEffect(() => {
    if (!statusQuery.data) return;
    const adminData = statusQuery.data as any;
    setEnabled(adminData.globalEnabled ?? adminData.enabled);
    setWhitelistText(adminData.whitelistText ?? "");
    setRequireStudentCode(adminData.studentCodeRequired ?? false);
    setStudentCodesText(adminData.studentCodesText ?? "");
    setStudentDirectory(adminData.studentDirectory ?? []);
    setItemRules(adminData.itemRules ?? {});
    setClassGroups(adminData.classGroups ?? []);
  }, [statusQuery.data]);

  const sortedBooks = useMemo(() => {
    return [...books].sort((a: any, b: any) => {
      const typeA = a.contentType === "handout" ? 1 : 0;
      const typeB = b.contentType === "handout" ? 1 : 0;
      return typeA - typeB || getBookTitle(a).localeCompare(getBookTitle(b), "zh-Hant");
    });
  }, [books]);

  const filteredBooks = useMemo(() => {
    const keyword = itemSearch.trim().toLowerCase();
    return sortedBooks.filter((book: any) => {
      if (!bookMatchesKindFilter(book, itemKindFilter)) return false;
      if (!keyword) return true;
      const haystack = [
        book.id,
        book.title,
        book.author,
        book.contentType,
      ].filter(Boolean).join(" ").toLowerCase();
      return haystack.includes(keyword);
    });
  }, [itemSearch, itemKindFilter, sortedBooks]);

  const filteredBookIds = useMemo(() => (
    filteredBooks
      .map((book: any) => getBookId(book))
      .filter((bookId) => Number.isInteger(bookId) && bookId > 0)
  ), [filteredBooks]);

  const selectedItemIdSet = useMemo(() => new Set(selectedItemIds), [selectedItemIds]);
  const selectedVisibleCount = filteredBookIds.filter((bookId) => selectedItemIdSet.has(bookId)).length;
  const allVisibleSelected = filteredBookIds.length > 0 && selectedVisibleCount === filteredBookIds.length;

  const currentIp = statusQuery.data?.clientIp ?? "尚未取得";
  const allowed = statusQuery.data?.allowed ?? true;

  const filteredStudentDirectory = useMemo(() => {
    const keyword = studentDirectorySearch.trim().toLowerCase();
    if (!keyword) return studentDirectory;
    return studentDirectory.filter((student) => (
      `${student.code} ${student.name}`.toLowerCase().includes(keyword)
    ));
  }, [studentDirectory, studentDirectorySearch]);

  const setSampleStudentDirectory = () => {
    const samples = [
      { code: "STU001", name: "測試學員一" },
      { code: "STU002", name: "測試學員二" },
      { code: "IBRAIN001", name: "主管測試" },
      { code: "TEST001", name: "臨時測試" },
    ];
    setStudentDirectory(samples);
    setStudentCodesText(samples.map((student) => student.code).join("\n"));
  };

  const addStudentRecord = () => {
    setStudentDirectory((prev) => [...prev, { code: "", name: "" }]);
  };

  const updateStudentRecord = (index: number, patch: Partial<StudentRecord>) => {
    setStudentDirectory((prev) => prev.map((student, studentIndex) => (
      studentIndex === index ? { ...student, ...patch } : student
    )));
  };

  const removeStudentRecord = (index: number) => {
    const removedCode = normalizeStudentCode(studentDirectory[index]?.code);
    setStudentDirectory((prev) => prev.filter((_, studentIndex) => studentIndex !== index));
    if (removedCode) {
      setClassGroups((prev) => prev.map((group) => ({
        ...group,
        studentCodes: group.studentCodes.filter((code) => code !== removedCode),
      })));
    }
  };

  const updateItemRule = (bookId: number, rule: ItemRule) => {
    setItemRules((prev) => {
      const next = { ...prev };
      if (rule === "inherit") delete next[String(bookId)];
      else next[String(bookId)] = rule;
      return next;
    });
  };

  const toggleItemSelection = (bookId: number, checked: boolean) => {
    setSelectedItemIds((prev) => (
      checked
        ? Array.from(new Set([...prev, bookId]))
        : prev.filter((id) => id !== bookId)
    ));
  };

  const toggleVisibleSelection = (checked: boolean) => {
    setSelectedItemIds((prev) => {
      if (!checked) return prev.filter((id) => !filteredBookIds.includes(id));
      return Array.from(new Set([...prev, ...filteredBookIds]));
    });
  };

  const applyBulkRule = () => {
    if (selectedItemIds.length === 0) {
      toast.warning("請先勾選要批次修改的書本或講義");
      return;
    }
    setItemRules((prev) => {
      const next = { ...prev };
      selectedItemIds.forEach((bookId) => {
        if (bulkRule === "inherit") delete next[String(bookId)];
        else next[String(bookId)] = bulkRule;
      });
      return next;
    });
    toast.success(`已套用 ${selectedItemIds.length} 本教材的閱讀權限，記得儲存設定`);
  };

  const addClassGroup = () => {
    const now = Date.now();
    const id = `class_${now}`;
    setClassGroups((prev) => [
      ...prev,
      {
        id,
        name: "115年中級會計學",
        studentCodes: ["STU001"],
        bookIds: [],
      },
    ]);
    setCollapsedClassIds((prev) => ({ ...prev, [id]: false }));
  };

  const updateClassGroup = (id: string, patch: Partial<ClassGroup>) => {
    setClassGroups((prev) => prev.map((group) => (
      group.id === id ? { ...group, ...patch } : group
    )));
  };

  const removeClassGroup = (id: string) => {
    setClassGroups((prev) => prev.filter((group) => group.id !== id));
    setCollapsedClassIds((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const toggleClassCollapsed = (id: string) => {
    setCollapsedClassIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleClassBook = (classId: string, bookId: number, checked: boolean) => {
    setClassGroups((prev) => prev.map((group) => {
      if (group.id !== classId) return group;
      const nextBookIds = checked
        ? Array.from(new Set([...group.bookIds, bookId]))
        : group.bookIds.filter((id) => id !== bookId);
      return { ...group, bookIds: nextBookIds };
    }));
  };

  const toggleClassStudent = (classId: string, studentCode: string, checked: boolean) => {
    const normalizedCode = normalizeStudentCode(studentCode);
    if (!normalizedCode) return;
    setClassGroups((prev) => prev.map((group) => {
      if (group.id !== classId) return group;
      const nextStudentCodes = checked
        ? Array.from(new Set([...group.studentCodes, normalizedCode]))
        : group.studentCodes.filter((code) => code !== normalizedCode);
      return { ...group, studentCodes: nextStudentCodes };
    }));
  };

  const saveSettings = () => {
    const normalizedDirectory = studentDirectory
      .map(normalizeStudentRecord)
      .filter(Boolean) as StudentRecord[];
    updateMutation.mutate({
      enabled,
      whitelistText,
      requireStudentCode,
      studentCodesText,
      studentDirectory: normalizedDirectory,
      itemRules,
      classGroups,
    });
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-5xl px-4 py-6">
        <div className="mb-5">
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
            <ShieldAlert className="h-6 w-6 text-blue-600" />
            書本與講義閱讀門禁
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            測試 IP 白名單、學員編號、單本教材規則，以及班級授權。正式上線後可改接公司會員與課程資料。
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">目前連線狀態</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-4">
              <div className="rounded-md border bg-white p-3">
                <div className="text-xs text-slate-500">伺服器看到的 IP</div>
                <div className="mt-1 font-mono text-sm font-semibold text-slate-900">{currentIp}</div>
              </div>
              <div className="rounded-md border bg-white p-3">
                <div className="text-xs text-slate-500">IP 門禁</div>
                <div className="mt-1">
                  <Badge variant={enabled ? "default" : "secondary"}>{enabled ? "已啟用" : "未啟用"}</Badge>
                </div>
              </div>
              <div className="rounded-md border bg-white p-3">
                <div className="text-xs text-slate-500">目前連線是否可閱讀</div>
                <div className="mt-1">
                  <Badge variant={allowed ? "secondary" : "destructive"}>{allowed ? "可通過" : "阻擋"}</Badge>
                </div>
              </div>
              <div className="rounded-md border bg-white p-3">
                <div className="text-xs text-slate-500">學員編號驗證</div>
                <div className="mt-1">
                  <Badge variant={requireStudentCode ? "default" : "secondary"}>{requireStudentCode ? "全域需要" : "依教材規則"}</Badge>
                </div>
              </div>
            </div>

            <section className="space-y-4 rounded-lg border bg-white p-4">
              <div className="flex items-center justify-between rounded-md border border-amber-200 bg-amber-50 p-4">
                <div>
                  <Label className="text-sm font-semibold text-amber-900">啟用 IP 白名單限制</Label>
                  <p className="mt-1 text-xs text-amber-700">開啟後，不在白名單內的 IP 無法進入書本與講義閱讀頁。</p>
                </div>
                <Switch checked={enabled} onCheckedChange={setEnabled} />
              </div>

              <div className="space-y-2">
                <Label htmlFor="book-ip-whitelist">白名單 IP</Label>
                <Textarea
                  id="book-ip-whitelist"
                  className="min-h-32 font-mono text-sm"
                  placeholder={"一行一個 IP 或 CIDR，例如：\n127.0.0.1\n34.81.110.125\n192.168.1.0/24"}
                  value={whitelistText}
                  onChange={(event) => setWhitelistText(event.target.value)}
                />
              </div>

              <div className="flex items-center justify-between rounded-md border border-blue-200 bg-blue-50 p-4">
                <div>
                  <Label className="text-sm font-semibold text-blue-900">全域要求輸入學員編號</Label>
                  <p className="mt-1 text-xs text-blue-700">開啟後，即使 IP 符合，也必須輸入下方白名單中的學員編號才可閱讀。若單本設為「限指定班級」，則改看班級名單。</p>
                </div>
                <Switch checked={requireStudentCode} onCheckedChange={setRequireStudentCode} />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="book-student-codes">全域測試學員編號</Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setStudentCodesText("STU001\nSTU002\nIBRAIN001\nTEST001")}
                  >
                    載入測試名單
                  </Button>
                </div>
                <Textarea
                  id="book-student-codes"
                  className="min-h-28 font-mono text-sm"
                  placeholder={"一行一個學員編號，例如：\nSTU001\nSTU002\nIBRAIN001"}
                  value={studentCodesText}
                  onChange={(event) => setStudentCodesText(event.target.value)}
                />
              </div>
            </section>

            <section className="space-y-3 rounded-lg border bg-white p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-blue-600" />
                    <Label className="text-sm font-semibold text-slate-900">學員資料庫</Label>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">先建立學員編號與姓名，班級裡就能用搜尋勾選。</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={setSampleStudentDirectory}>
                    載入測試學員
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={addStudentRecord}>
                    <Plus className="mr-2 h-4 w-4" />
                    新增學員
                  </Button>
                </div>
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  className="pl-9"
                  placeholder="搜尋學員編號或姓名..."
                  value={studentDirectorySearch}
                  onChange={(event) => setStudentDirectorySearch(event.target.value)}
                />
              </div>
              <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                {filteredStudentDirectory.map((student) => {
                  const index = studentDirectory.findIndex((item) => item === student);
                  return (
                    <div key={`${student.code}-${index}`} className="grid gap-2 rounded-md border border-slate-100 bg-slate-50 p-2 sm:grid-cols-[1fr_1fr_auto]">
                      <Input
                        value={student.code}
                        placeholder="學員編號"
                        onChange={(event) => updateStudentRecord(index, { code: event.target.value.toUpperCase() })}
                      />
                      <Input
                        value={student.name}
                        placeholder="姓名或備註"
                        onChange={(event) => updateStudentRecord(index, { name: event.target.value })}
                      />
                      <Button type="button" variant="ghost" size="icon" onClick={() => removeStudentRecord(index)}>
                        <Trash2 className="h-4 w-4 text-red-500" />
                      </Button>
                    </div>
                  );
                })}
                {filteredStudentDirectory.length === 0 && (
                  <div className="rounded-md border border-dashed p-5 text-center text-sm text-slate-500">
                    尚未建立符合條件的學員。
                  </div>
                )}
              </div>
            </section>

            <section className="space-y-3 rounded-lg border bg-white p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-blue-600" />
                  <Label className="text-sm font-semibold text-slate-900">單本書本 / 講義閱讀規則</Label>
                </div>
                <select
                  className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm"
                  value={itemKindFilter}
                  onChange={(event) => setItemKindFilter(event.target.value as BookKindFilter)}
                >
                  <option value="all">全部</option>
                  <option value="book">書本</option>
                  <option value="handout">講義</option>
                </select>
                <div className="relative w-full sm:w-80">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    className="pl-9"
                    placeholder="搜尋書名、作者、ID..."
                    value={itemSearch}
                    onChange={(event) => setItemSearch(event.target.value)}
                  />
                </div>
              </div>
              <p className="text-xs leading-5 text-slate-500">
                「免費試閱」不檢查 IP 與學員；「限指定班級」會檢查下方班級是否包含該學員與該教材；「已鎖住」學生端不可閱讀。
              </p>
              <div className="flex flex-col gap-2 rounded-md border border-blue-100 bg-blue-50 p-3 sm:flex-row sm:items-center sm:justify-between">
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    className="h-4 w-4"
                    checked={allVisibleSelected}
                    onChange={(event) => toggleVisibleSelection(event.target.checked)}
                  />
                  <span>勾選目前篩選結果</span>
                  <span className="text-xs text-slate-500">已選 {selectedItemIds.length} 本</span>
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
                    value={bulkRule}
                    onChange={(event) => setBulkRule(event.target.value as ItemRule)}
                  >
                    <option value="inherit">跟隨全域</option>
                    <option value="free">免費試閱</option>
                    <option value="class_only">限指定班級</option>
                    <option value="locked">已鎖住</option>
                  </select>
                  <Button type="button" variant="outline" size="sm" onClick={applyBulkRule}>
                    一鍵套用閱讀權限
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setSelectedItemIds([])}>
                    清除勾選
                  </Button>
                </div>
              </div>
              <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
                {filteredBooks.map((book: any) => {
                  const bookId = getBookId(book);
                  if (!Number.isInteger(bookId) || bookId <= 0) return null;
                  const rule = itemRules[String(bookId)] ?? "inherit";
                  return (
                    <div key={bookId} className="flex items-center gap-3 rounded-md border border-slate-100 bg-slate-50 px-3 py-2">
                      <input
                        type="checkbox"
                        className="h-4 w-4"
                        checked={selectedItemIdSet.has(bookId)}
                        onChange={(event) => toggleItemSelection(bookId, event.target.checked)}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-slate-800">{book.title}</div>
                        <div className="text-xs text-slate-500">{getBookKind(book)} ID {bookId}</div>
                      </div>
                      <select
                        className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
                        value={rule}
                        onChange={(event) => updateItemRule(bookId, event.target.value as ItemRule)}
                      >
                        <option value="inherit">跟隨全域</option>
                        <option value="free">免費試閱</option>
                        <option value="class_only">限指定班級</option>
                        <option value="locked">已鎖住</option>
                      </select>
                    </div>
                  );
                })}
                {filteredBooks.length === 0 && (
                  <div className="rounded-md border border-dashed p-6 text-center text-sm text-slate-500">找不到符合條件的書本或講義</div>
                )}
              </div>
            </section>

            <section className="space-y-3 rounded-lg border bg-white p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-blue-600" />
                    <Label className="text-sm font-semibold text-slate-900">班級授權測試</Label>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">班級可關聯多位學員，也可關聯多本書與講義。學生可同時屬於多個班。</p>
                </div>
                <Button type="button" variant="outline" size="sm" onClick={addClassGroup}>
                  <Plus className="mr-2 h-4 w-4" />
                  新增班級
                </Button>
              </div>

              <div className="space-y-3">
                {classGroups.map((group) => {
                  const keyword = (classBookSearch[group.id] ?? "").trim().toLowerCase();
                  const kindFilter = classBookKindFilter[group.id] ?? "all";
                  const visibleBooks = sortedBooks
                    .filter((book: any) => {
                      if (!bookMatchesKindFilter(book, kindFilter)) return false;
                      if (!keyword) return true;
                      const haystack = [book.id, book.title, book.author, book.contentType].filter(Boolean).join(" ").toLowerCase();
                      return haystack.includes(keyword);
                    })
                    .slice(0, 80);
                  const studentKeyword = (classStudentSearch[group.id] ?? "").trim().toLowerCase();
                  const visibleStudents = studentDirectory.filter((student) => {
                    if (!studentKeyword) return true;
                    return `${student.code} ${student.name}`.toLowerCase().includes(studentKeyword);
                  });
                  const isCollapsed = collapsedClassIds[group.id] ?? false;

                  return (
                    <div key={group.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <div className="flex items-start gap-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="mt-0.5 h-9 w-9 shrink-0"
                          onClick={() => toggleClassCollapsed(group.id)}
                          aria-label={isCollapsed ? "展開班級" : "收合班級"}
                        >
                          {isCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                        </Button>
                        <div className="min-w-0 flex-1 space-y-2">
                          <Input
                            value={group.name}
                            onChange={(event) => updateClassGroup(group.id, { name: event.target.value })}
                            placeholder="班級名稱，例如：115年中級會計學"
                          />
                          <div className="flex flex-wrap gap-2 text-xs text-slate-500">
                            <Badge variant="secondary">{group.studentCodes.length} 位學員</Badge>
                            <Badge variant="secondary">{group.bookIds.length} 本教材</Badge>
                            {isCollapsed && <span className="leading-6">已收合，點左側箭頭展開管理。</span>}
                          </div>
                          {!isCollapsed && (
                          <div className="grid gap-3 md:grid-cols-2">
                            <div className="space-y-1">
                              <Label className="text-xs text-slate-600">班級學員</Label>
                              <div className="relative">
                                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                                <Input
                                  className="pl-9"
                                  placeholder="搜尋學員編號或姓名..."
                                  value={classStudentSearch[group.id] ?? ""}
                                  onChange={(event) => setClassStudentSearch((prev) => ({ ...prev, [group.id]: event.target.value }))}
                                />
                              </div>
                              <div className="max-h-44 space-y-1 overflow-y-auto rounded-md border bg-white p-2">
                                {visibleStudents.map((student) => {
                                  const checked = group.studentCodes.includes(normalizeStudentCode(student.code));
                                  return (
                                    <label key={student.code} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm hover:bg-slate-50">
                                      <input
                                        type="checkbox"
                                        className="h-4 w-4"
                                        checked={checked}
                                        onChange={(event) => toggleClassStudent(group.id, student.code, event.target.checked)}
                                      />
                                      <span className="min-w-0 flex-1 truncate">{student.name || "未命名學員"}</span>
                                      <span className="shrink-0 font-mono text-xs text-slate-400">{student.code}</span>
                                    </label>
                                  );
                                })}
                                {visibleStudents.length === 0 && (
                                  <div className="rounded-md border border-dashed p-4 text-center text-xs text-slate-500">
                                    尚無符合條件的學員。
                                  </div>
                                )}
                              </div>
                              <p className="text-xs text-slate-500">已選 {group.studentCodes.length} 位學員。</p>
                            </div>
                            <div className="space-y-2">
                              <Label className="text-xs text-slate-600">可閱讀教材</Label>
                              <select
                                className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm"
                                value={kindFilter}
                                onChange={(event) => setClassBookKindFilter((prev) => ({ ...prev, [group.id]: event.target.value as BookKindFilter }))}
                              >
                                <option value="all">全部</option>
                                <option value="book">書本</option>
                                <option value="handout">講義</option>
                              </select>
                              <div className="relative">
                                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                                <Input
                                  className="pl-9"
                                  placeholder="搜尋要加入班級的書本或講義..."
                                  value={classBookSearch[group.id] ?? ""}
                                  onChange={(event) => setClassBookSearch((prev) => ({ ...prev, [group.id]: event.target.value }))}
                                />
                              </div>
                              <div className="max-h-44 space-y-1 overflow-y-auto rounded-md border bg-white p-2">
                                {visibleBooks.map((book: any) => {
                                  const bookId = getBookId(book);
                                  if (!Number.isInteger(bookId) || bookId <= 0) return null;
                                  const checked = group.bookIds.includes(bookId);
                                  return (
                                    <label key={bookId} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm hover:bg-slate-50">
                                      <input
                                        type="checkbox"
                                        className="h-4 w-4"
                                        checked={checked}
                                        onChange={(event) => toggleClassBook(group.id, bookId, event.target.checked)}
                                      />
                                      <span className="min-w-0 flex-1 truncate">{book.title}</span>
                                      <span className="shrink-0 text-xs text-slate-400">{getBookKind(book)} {bookId}</span>
                                    </label>
                                  );
                                })}
                              </div>
                              <p className="text-xs text-slate-500">已選 {group.bookIds.length} 本教材。若某教材設為「限指定班級」，只有這裡被勾選且在學員名單內的人可閱讀。</p>
                            </div>
                          </div>
                          )}
                        </div>
                        <Button type="button" variant="ghost" size="icon" onClick={() => removeClassGroup(group.id)}>
                          <Trash2 className="h-4 w-4 text-red-500" />
                        </Button>
                      </div>
                    </div>
                  );
                })}

                {classGroups.length === 0 && (
                  <div className="rounded-md border border-dashed p-6 text-center text-sm text-slate-500">
                    尚未建立班級。可以先新增一個「115年中級會計學」來測試指定學員與教材。
                  </div>
                )}
              </div>
            </section>

            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" onClick={() => statusQuery.refetch()} disabled={statusQuery.isFetching}>
                <RefreshCw className={`mr-2 h-4 w-4 ${statusQuery.isFetching ? "animate-spin" : ""}`} />
                重新偵測
              </Button>
              <Button onClick={saveSettings} disabled={updateMutation.isPending}>
                <Save className="mr-2 h-4 w-4" />
                儲存設定
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
