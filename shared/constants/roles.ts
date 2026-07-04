/**
 * 角色定義和權限矩陣
 */

export const ROLES = {
  USER: 'user',                    // 一般學生
  ADMIN: 'admin',                  // 管理員（最高權限）
  ASSISTANT: 'assistant',          // 助教
  TEACHER: 'teacher',              // 老師
  ACADEMIC_AFFAIRS: 'academic_affairs', // 教務
  EDITOR: 'editor',                // 編輯
} as const;

export type Role = typeof ROLES[keyof typeof ROLES];

/**
 * 角色顯示名稱
 */
export const ROLE_LABELS: Record<Role, string> = {
  [ROLES.USER]: '學生',
  [ROLES.ADMIN]: '管理員',
  [ROLES.ASSISTANT]: '助教',
  [ROLES.TEACHER]: '老師',
  [ROLES.ACADEMIC_AFFAIRS]: '教務',
  [ROLES.EDITOR]: '編輯',
};

/**
 * 權限定義
 */
export const PERMISSIONS = {
  // 學生問題管理
  VIEW_STUDENT_QUESTIONS: 'view_student_questions',
  
  // 試題管理
  VIEW_EXAM_QUESTIONS: 'view_exam_questions',
  CREATE_EXAM_QUESTIONS: 'create_exam_questions',
  EDIT_EXAM_QUESTIONS: 'edit_exam_questions',
  DELETE_EXAM_QUESTIONS: 'delete_exam_questions',
  APPROVE_EXAM_QUESTIONS: 'approve_exam_questions',
  
  // 知識庫管理
  VIEW_KNOWLEDGE_BASE: 'view_knowledge_base',
  UPLOAD_KNOWLEDGE_BASE: 'upload_knowledge_base',
  EDIT_KNOWLEDGE_BASE: 'edit_knowledge_base',
  DELETE_KNOWLEDGE_BASE: 'delete_knowledge_base',
  EXTRACT_QUESTIONS: 'extract_questions',
  
  // 類科管理
  VIEW_CATEGORIES: 'view_categories',
  MANAGE_CATEGORIES: 'manage_categories',
  
  // 意見回饋
  VIEW_FEEDBACK: 'view_feedback',
  MANAGE_FEEDBACK: 'manage_feedback',
  
  // 公告管理
  VIEW_ANNOUNCEMENTS: 'view_announcements',
  MANAGE_ANNOUNCEMENTS: 'manage_announcements',
  
  // Banner 管理
  VIEW_BANNERS: 'view_banners',
  MANAGE_BANNERS: 'manage_banners',
  
  // 系統管理
  MANAGE_USERS: 'manage_users',
  MANAGE_ROLES: 'manage_roles',
  VIEW_ANALYTICS: 'view_analytics',
} as const;

export type Permission = typeof PERMISSIONS[keyof typeof PERMISSIONS];

/**
 * 角色權限矩陣
 */
export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  // 一般學生：只能使用對話功能，無管理權限
  [ROLES.USER]: [],
  
  // 助教：可以查看學生問題和試題，但不能編輯
  [ROLES.ASSISTANT]: [
    PERMISSIONS.VIEW_STUDENT_QUESTIONS,
    PERMISSIONS.VIEW_EXAM_QUESTIONS,
    PERMISSIONS.VIEW_KNOWLEDGE_BASE,
    PERMISSIONS.VIEW_CATEGORIES,
  ],
  
  // 老師：可以查看學生問題和試題，可以審核試題
  [ROLES.TEACHER]: [
    PERMISSIONS.VIEW_STUDENT_QUESTIONS,
    PERMISSIONS.VIEW_EXAM_QUESTIONS,
    PERMISSIONS.APPROVE_EXAM_QUESTIONS,
    PERMISSIONS.VIEW_KNOWLEDGE_BASE,
    PERMISSIONS.VIEW_CATEGORIES,
  ],
  
  // 教務：可以上傳和管理試題、知識庫
  [ROLES.ACADEMIC_AFFAIRS]: [
    PERMISSIONS.VIEW_STUDENT_QUESTIONS,
    PERMISSIONS.VIEW_EXAM_QUESTIONS,
    PERMISSIONS.CREATE_EXAM_QUESTIONS,
    PERMISSIONS.EDIT_EXAM_QUESTIONS,
    PERMISSIONS.APPROVE_EXAM_QUESTIONS,
    PERMISSIONS.VIEW_KNOWLEDGE_BASE,
    PERMISSIONS.UPLOAD_KNOWLEDGE_BASE,
    PERMISSIONS.EDIT_KNOWLEDGE_BASE,
    PERMISSIONS.EXTRACT_QUESTIONS,
    PERMISSIONS.VIEW_CATEGORIES,
    PERMISSIONS.MANAGE_CATEGORIES,
  ],
  
  // 編輯：可以編輯試題和知識庫內容
  [ROLES.EDITOR]: [
    PERMISSIONS.VIEW_STUDENT_QUESTIONS,
    PERMISSIONS.VIEW_EXAM_QUESTIONS,
    PERMISSIONS.CREATE_EXAM_QUESTIONS,
    PERMISSIONS.EDIT_EXAM_QUESTIONS,
    PERMISSIONS.VIEW_KNOWLEDGE_BASE,
    PERMISSIONS.UPLOAD_KNOWLEDGE_BASE,
    PERMISSIONS.EDIT_KNOWLEDGE_BASE,
    PERMISSIONS.EXTRACT_QUESTIONS,
    PERMISSIONS.VIEW_CATEGORIES,
  ],
  
  // 管理員：擁有所有權限
  [ROLES.ADMIN]: [
    PERMISSIONS.VIEW_STUDENT_QUESTIONS,
    PERMISSIONS.VIEW_EXAM_QUESTIONS,
    PERMISSIONS.CREATE_EXAM_QUESTIONS,
    PERMISSIONS.EDIT_EXAM_QUESTIONS,
    PERMISSIONS.DELETE_EXAM_QUESTIONS,
    PERMISSIONS.APPROVE_EXAM_QUESTIONS,
    PERMISSIONS.VIEW_KNOWLEDGE_BASE,
    PERMISSIONS.UPLOAD_KNOWLEDGE_BASE,
    PERMISSIONS.EDIT_KNOWLEDGE_BASE,
    PERMISSIONS.DELETE_KNOWLEDGE_BASE,
    PERMISSIONS.EXTRACT_QUESTIONS,
    PERMISSIONS.VIEW_CATEGORIES,
    PERMISSIONS.MANAGE_CATEGORIES,
    PERMISSIONS.VIEW_FEEDBACK,
    PERMISSIONS.MANAGE_FEEDBACK,
    PERMISSIONS.VIEW_ANNOUNCEMENTS,
    PERMISSIONS.MANAGE_ANNOUNCEMENTS,
    PERMISSIONS.VIEW_BANNERS,
    PERMISSIONS.MANAGE_BANNERS,
    PERMISSIONS.MANAGE_USERS,
    PERMISSIONS.MANAGE_ROLES,
    PERMISSIONS.VIEW_ANALYTICS,
  ],
};

/**
 * 檢查角色是否擁有特定權限
 */
export function hasPermission(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) || false;
}

/**
 * 檢查角色是否擁有任一權限
 */
export function hasAnyPermission(role: Role, permissions: Permission[]): boolean {
  return permissions.some(permission => hasPermission(role, permission));
}

/**
 * 檢查角色是否擁有所有權限
 */
export function hasAllPermissions(role: Role, permissions: Permission[]): boolean {
  return permissions.every(permission => hasPermission(role, permission));
}

/**
 * 獲取角色的所有權限
 */
export function getRolePermissions(role: Role): Permission[] {
  return ROLE_PERMISSIONS[role] || [];
}
