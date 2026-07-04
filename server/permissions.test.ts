/**
 * 權限管理系統測試
 */

import { describe, it, expect } from "vitest";
import {
  hasPermission,
  hasAnyPermission,
  hasAllPermissions,
  requirePermission,
  requireAnyPermission,
  requireAllPermissions,
  isAdmin,
  requireAdmin,
} from "./permissions";
import type { User } from "../drizzle/schema";

// 模擬用戶數據
const adminUser: Partial<User> = {
  id: 1,
  openId: "admin123",
  name: "管理員",
  role: "admin",
};

const assistantUser: Partial<User> = {
  id: 2,
  openId: "assistant123",
  name: "助教",
  role: "assistant",
};

const teacherUser: Partial<User> = {
  id: 3,
  openId: "teacher123",
  name: "老師",
  role: "teacher",
};

const academicAffairsUser: Partial<User> = {
  id: 4,
  openId: "academic123",
  name: "教務",
  role: "academic_affairs",
};

const editorUser: Partial<User> = {
  id: 5,
  openId: "editor123",
  name: "編輯",
  role: "editor",
};

const normalUser: Partial<User> = {
  id: 6,
  openId: "user123",
  name: "一般用戶",
  role: "user",
};

describe("權限管理系統", () => {
  describe("hasPermission", () => {
    it("管理員應該擁有所有權限", () => {
      expect(hasPermission(adminUser as User, "view_dashboard")).toBe(true);
      expect(hasPermission(adminUser as User, "manage_users")).toBe(true);
      expect(hasPermission(adminUser as User, "manage_exam_questions")).toBe(true);
    });

    it("助教應該只有查看權限", () => {
      expect(hasPermission(assistantUser as User, "view_student_questions")).toBe(true);
      expect(hasPermission(assistantUser as User, "view_exam_questions")).toBe(true);
      expect(hasPermission(assistantUser as User, "manage_exam_questions")).toBe(false);
      expect(hasPermission(assistantUser as User, "manage_users")).toBe(false);
    });

    it("老師應該只有查看權限", () => {
      expect(hasPermission(teacherUser as User, "view_student_questions")).toBe(true);
      expect(hasPermission(teacherUser as User, "view_exam_questions")).toBe(true);
      expect(hasPermission(teacherUser as User, "manage_exam_questions")).toBe(false);
    });

    it("教務應該有管理權限但沒有用戶管理權限", () => {
      expect(hasPermission(academicAffairsUser as User, "manage_exam_questions")).toBe(true);
      expect(hasPermission(academicAffairsUser as User, "manage_knowledge_base")).toBe(true);
      expect(hasPermission(academicAffairsUser as User, "manage_users")).toBe(false);
    });

    it("編輯應該只有試題和知識庫管理權限", () => {
      expect(hasPermission(editorUser as User, "manage_exam_questions")).toBe(true);
      expect(hasPermission(editorUser as User, "manage_knowledge_base")).toBe(true);
      expect(hasPermission(editorUser as User, "manage_users")).toBe(false);
      expect(hasPermission(editorUser as User, "manage_announcements")).toBe(false);
    });

    it("一般用戶應該沒有任何管理權限", () => {
      expect(hasPermission(normalUser as User, "view_dashboard")).toBe(false);
      expect(hasPermission(normalUser as User, "view_student_questions")).toBe(false);
      expect(hasPermission(normalUser as User, "manage_exam_questions")).toBe(false);
    });

    it("null 或 undefined 用戶應該沒有任何權限", () => {
      expect(hasPermission(null, "view_dashboard")).toBe(false);
      expect(hasPermission(undefined, "view_dashboard")).toBe(false);
    });
  });

  describe("hasAnyPermission", () => {
    it("應該正確檢查是否擁有任一權限", () => {
      expect(
        hasAnyPermission(assistantUser as User, ["view_student_questions", "manage_users"])
      ).toBe(true);
      expect(
        hasAnyPermission(normalUser as User, ["view_student_questions", "manage_users"])
      ).toBe(false);
    });
  });

  describe("hasAllPermissions", () => {
    it("應該正確檢查是否擁有所有權限", () => {
      expect(
        hasAllPermissions(adminUser as User, ["view_dashboard", "manage_users"])
      ).toBe(true);
      expect(
        hasAllPermissions(assistantUser as User, ["view_student_questions", "manage_users"])
      ).toBe(false);
    });
  });

  describe("requirePermission", () => {
    it("擁有權限時不應該拋出錯誤", () => {
      expect(() => {
        requirePermission(adminUser as User, "view_dashboard");
      }).not.toThrow();
    });

    it("沒有權限時應該拋出錯誤", () => {
      expect(() => {
        requirePermission(normalUser as User, "view_dashboard");
      }).toThrow("您沒有權限執行此操作");
    });
  });

  describe("requireAnyPermission", () => {
    it("擁有任一權限時不應該拋出錯誤", () => {
      expect(() => {
        requireAnyPermission(assistantUser as User, ["view_student_questions", "manage_users"]);
      }).not.toThrow();
    });

    it("沒有任何權限時應該拋出錯誤", () => {
      expect(() => {
        requireAnyPermission(normalUser as User, ["view_student_questions", "manage_users"]);
      }).toThrow("您沒有權限執行此操作");
    });
  });

  describe("requireAllPermissions", () => {
    it("擁有所有權限時不應該拋出錯誤", () => {
      expect(() => {
        requireAllPermissions(adminUser as User, ["view_dashboard", "manage_users"]);
      }).not.toThrow();
    });

    it("缺少任一權限時應該拋出錯誤", () => {
      expect(() => {
        requireAllPermissions(assistantUser as User, ["view_student_questions", "manage_users"]);
      }).toThrow("您沒有權限執行此操作");
    });
  });

  describe("isAdmin", () => {
    it("應該正確識別管理員", () => {
      expect(isAdmin(adminUser as User)).toBe(true);
      expect(isAdmin(assistantUser as User)).toBe(false);
      expect(isAdmin(normalUser as User)).toBe(false);
    });
  });

  describe("requireAdmin", () => {
    it("管理員不應該拋出錯誤", () => {
      expect(() => {
        requireAdmin(adminUser as User);
      }).not.toThrow();
    });

    it("非管理員應該拋出錯誤", () => {
      expect(() => {
        requireAdmin(normalUser as User);
      }).toThrow("此操作僅限管理員執行");
    });
  });
});
