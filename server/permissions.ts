/**
 * 權限管理中間件
 * 定義角色權限矩陣和權限檢查函數
 */

import { TRPCError } from "@trpc/server";
import type { User } from "../drizzle/schema";

// 角色類型
export type Role = "user" | "admin" | "assistant" | "teacher" | "academic_affairs" | "editor";

// 權限類型
export type Permission =
  | "view_dashboard"           // 查看管理後台首頁（統計數據）
  | "view_student_questions"   // 查看學生問題列表
  | "manage_categories"        // 管理類科
  | "view_exam_questions"      // 查看試題
  | "manage_exam_questions"    // 管理試題（上傳/編輯）
  | "view_knowledge_base"      // 查看知識庫
  | "manage_knowledge_base"    // 管理知識庫（上傳/編輯）
  | "view_feedback"            // 查看意見回饋
  | "manage_announcements"     // 管理公告
  | "manage_banners"           // 管理 Banner
  | "manage_users"             // 管理用戶（修改角色）
  | "manage_external_search"   // 管理外部搜尋按鈕
  ;

// 權限矩陣：定義每個角色擁有的權限
const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  admin: [
    "view_dashboard",
    "view_student_questions",
    "manage_categories",
    "view_exam_questions",
    "manage_exam_questions",
    "view_knowledge_base",
    "manage_knowledge_base",
    "view_feedback",
    "manage_announcements",
    "manage_banners",
    "manage_users",
    "manage_external_search",
  ],
  assistant: [
    "view_student_questions",
    "view_exam_questions",
    "view_knowledge_base",
  ],
  teacher: [
    "view_student_questions",
    "view_exam_questions",
    "view_knowledge_base",
  ],
  academic_affairs: [
    "view_student_questions",
    "manage_categories",
    "view_exam_questions",
    "manage_exam_questions",
    "view_knowledge_base",
    "manage_knowledge_base",
    "manage_announcements",
    "manage_banners",
  ],
  editor: [
    "view_exam_questions",
    "manage_exam_questions",
    "view_knowledge_base",
    "manage_knowledge_base",
  ],
  user: [], // 一般用戶沒有管理後台權限
};

/**
 * 檢查用戶是否擁有指定權限
 */
export function hasPermission(user: User | null | undefined, permission: Permission): boolean {
  if (!user) return false;
  
  const role = user.role as Role;
  const permissions = ROLE_PERMISSIONS[role] || [];
  
  return permissions.includes(permission);
}

/**
 * 檢查用戶是否擁有任一權限
 */
export function hasAnyPermission(user: User | null | undefined, permissions: Permission[]): boolean {
  return permissions.some(permission => hasPermission(user, permission));
}

/**
 * 檢查用戶是否擁有所有權限
 */
export function hasAllPermissions(user: User | null | undefined, permissions: Permission[]): boolean {
  return permissions.every(permission => hasPermission(user, permission));
}

/**
 * 要求用戶擁有指定權限，否則拋出錯誤
 */
export function requirePermission(user: User | null | undefined, permission: Permission): void {
  if (!hasPermission(user, permission)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: `您沒有權限執行此操作（需要權限：${permission}）`,
    });
  }
}

/**
 * 要求用戶擁有任一權限，否則拋出錯誤
 */
export function requireAnyPermission(user: User | null | undefined, permissions: Permission[]): void {
  if (!hasAnyPermission(user, permissions)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: `您沒有權限執行此操作（需要以下任一權限：${permissions.join(", ")}）`,
    });
  }
}

/**
 * 要求用戶擁有所有權限，否則拋出錯誤
 */
export function requireAllPermissions(user: User | null | undefined, permissions: Permission[]): void {
  if (!hasAllPermissions(user, permissions)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: `您沒有權限執行此操作（需要以下所有權限：${permissions.join(", ")}）`,
    });
  }
}

/**
 * 檢查用戶是否為管理員
 */
export function isAdmin(user: User | null | undefined): boolean {
  return user?.role === "admin";
}

/**
 * 要求用戶為管理員，否則拋出錯誤
 */
export function requireAdmin(user: User | null | undefined): void {
  if (!isAdmin(user)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "此操作僅限管理員執行",
    });
  }
}
