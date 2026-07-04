import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { appRouter } from "../routers";
import type { Context } from "../_core/context";
import * as db from "../db";

// Mock context for admin user
const mockAdminContext: Context = {
  user: {
    id: 1,
    openId: "admin-openid",
    name: "Admin User",
    nickname: "Admin",
    role: "admin",
    email: "admin@example.com",
    createdAt: new Date(),
    updatedAt: new Date(),
  },
};

// Mock context for teacher user
const mockTeacherContext: Context = {
  user: {
    id: 2,
    openId: "teacher-openid",
    name: "Teacher User",
    nickname: "Teacher",
    role: "teacher",
    email: "teacher@example.com",
    createdAt: new Date(),
    updatedAt: new Date(),
  },
};

// Mock context for student user
const mockStudentContext: Context = {
  user: {
    id: 3,
    openId: "student-openid",
    name: "Student User",
    nickname: "Student",
    role: "user",
    email: "student@example.com",
    createdAt: new Date(),
    updatedAt: new Date(),
  },
};

describe("UserManagement Router", () => {
  let createdUserId: number | null = null;

  describe("listTeachersAndAssistants", () => {
    it("should allow admin to list teachers and assistants", async () => {
      const caller = appRouter.createCaller(mockAdminContext);
      const result = await caller.userManagement.listTeachersAndAssistants({
        role: "all",
        page: 1,
        pageSize: 20,
      });

      expect(result).toHaveProperty("users");
      expect(result).toHaveProperty("total");
      expect(result).toHaveProperty("totalPages");
      expect(Array.isArray(result.users)).toBe(true);
    });

    it("should deny student access to list teachers", async () => {
      const caller = appRouter.createCaller(mockStudentContext);
      await expect(
        caller.userManagement.listTeachersAndAssistants({
          role: "all",
          page: 1,
          pageSize: 20,
        })
      ).rejects.toThrow();
    });

    it("should filter by role correctly", async () => {
      const caller = appRouter.createCaller(mockAdminContext);
      const result = await caller.userManagement.listTeachersAndAssistants({
        role: "teacher",
        page: 1,
        pageSize: 20,
      });

      // All returned users should be teachers
      result.users.forEach((user) => {
        expect(user.role).toBe("teacher");
      });
    });
  });

  describe("createTeacherOrAssistant", () => {
    it("should allow admin to create a teacher", async () => {
      const caller = appRouter.createCaller(mockAdminContext);
      const newUser = await caller.userManagement.createTeacherOrAssistant({
        openId: `test-teacher-${Date.now()}`,
        name: "Test Teacher",
        email: "test-teacher@example.com",
        role: "teacher",
      });

      expect(newUser).toHaveProperty("userId");
      expect(newUser.success).toBe(true);

      // Save the created user ID for cleanup
      createdUserId = newUser.userId;
    });

    it("should allow admin to create an assistant", async () => {
      const caller = appRouter.createCaller(mockAdminContext);
      const newUser = await caller.userManagement.createTeacherOrAssistant({
        openId: `test-assistant-${Date.now()}`,
        name: "Test Assistant",
        email: "test-assistant@example.com",
        role: "assistant",
      });

      expect(newUser).toHaveProperty("userId");
      expect(newUser.success).toBe(true);

      // Clean up immediately
      await db.deleteUser(newUser.userId);
    });

    it("should deny teacher from creating users", async () => {
      const caller = appRouter.createCaller(mockTeacherContext);
      await expect(
        caller.userManagement.createTeacherOrAssistant({
          openId: `test-user-${Date.now()}`,
          name: "Test User",
          email: "test@example.com",
          role: "teacher",
        })
      ).rejects.toThrow();
    });

    it("should reject duplicate openId", async () => {
      const caller = appRouter.createCaller(mockAdminContext);
      const openId = `duplicate-test-${Date.now()}`;

      // Create first user
      const firstUser = await caller.userManagement.createTeacherOrAssistant({
        openId,
        name: "First User",
        email: "first@example.com",
        role: "teacher",
      });

      // Try to create duplicate
      await expect(
        caller.userManagement.createTeacherOrAssistant({
          openId,
          name: "Second User",
          email: "second@example.com",
          role: "teacher",
        })
      ).rejects.toThrow();

      // Clean up
      await db.deleteUser(firstUser.userId);
    });
  });

  describe("updateTeacherOrAssistant", () => {
    it("should allow admin to update teacher information", async () => {
      if (!createdUserId) {
        throw new Error("No user created for update test");
      }

      const caller = appRouter.createCaller(mockAdminContext);
      const updatedUser = await caller.userManagement.updateTeacherOrAssistant({
        userId: createdUserId,
        name: "Updated Teacher Name",
        email: "updated-teacher@example.com",
        role: "teacher",
      });

      expect(updatedUser.name).toBe("Updated Teacher Name");
      expect(updatedUser.email).toBe("updated-teacher@example.com");
    });

    it("should allow admin to change role from teacher to assistant", async () => {
      if (!createdUserId) {
        throw new Error("No user created for role change test");
      }

      const caller = appRouter.createCaller(mockAdminContext);
      const updatedUser = await caller.userManagement.updateTeacherOrAssistant({
        userId: createdUserId,
        name: "Updated Teacher Name",
        email: "updated-teacher@example.com",
        role: "assistant",
      });

      expect(updatedUser.role).toBe("assistant");
    });

    it("should deny teacher from updating users", async () => {
      if (!createdUserId) {
        throw new Error("No user created for permission test");
      }

      const caller = appRouter.createCaller(mockTeacherContext);
      await expect(
        caller.userManagement.updateTeacherOrAssistant({
          userId: createdUserId,
          name: "Unauthorized Update",
          email: "unauthorized@example.com",
          role: "teacher",
        })
      ).rejects.toThrow();
    });
  });

  describe("changeUserRole", () => {
    it("should allow admin to change user role", async () => {
      if (!createdUserId) {
        throw new Error("No user created for role change test");
      }

      const caller = appRouter.createCaller(mockAdminContext);
      const updatedUser = await caller.userManagement.changeUserRole({
        userId: createdUserId,
        newRole: "teacher",
      });

      expect(updatedUser.role).toBe("teacher");
    });

    it("should deny non-admin from changing roles", async () => {
      if (!createdUserId) {
        throw new Error("No user created for permission test");
      }

      const caller = appRouter.createCaller(mockTeacherContext);
      await expect(
        caller.userManagement.changeUserRole({
          userId: createdUserId,
          newRole: "assistant",
        })
      ).rejects.toThrow();
    });
  });

  describe("deleteTeacherOrAssistant", () => {
    it("should allow admin to delete teacher or assistant", async () => {
      if (!createdUserId) {
        throw new Error("No user created for delete test");
      }

      const caller = appRouter.createCaller(mockAdminContext);
      const result = await caller.userManagement.deleteTeacherOrAssistant({
        userId: createdUserId,
      });
      
      expect(result.success).toBe(true);

      // Reset createdUserId after deletion
      createdUserId = null;
    });

    it("should deny teacher from deleting users", async () => {
      // Create a temporary user for this test
      const caller = appRouter.createCaller(mockAdminContext);
      const tempUser = await caller.userManagement.createTeacherOrAssistant({
        openId: `temp-delete-test-${Date.now()}`,
        name: "Temp User",
        email: "temp@example.com",
        role: "teacher",
      });

      // Try to delete as teacher
      const teacherCaller = appRouter.createCaller(mockTeacherContext);
      await expect(
        teacherCaller.userManagement.deleteTeacherOrAssistant({
          userId: tempUser.userId,
        })
      ).rejects.toThrow();

      // Clean up
      await db.deleteUser(tempUser.userId);
    });

    it("should reject deleting non-existent user", async () => {
      const caller = appRouter.createCaller(mockAdminContext);
      await expect(
        caller.userManagement.deleteTeacherOrAssistant({
          userId: 999999, // Non-existent ID
        })
      ).rejects.toThrow();
    });
  });

  describe("batchDeleteTeachersOrAssistants", () => {
    it("should allow admin to batch delete users", async () => {
      const caller = appRouter.createCaller(mockAdminContext);

      // Create multiple users for batch delete
      const user1 = await caller.userManagement.createTeacherOrAssistant({
        openId: `batch-test-1-${Date.now()}`,
        name: "Batch Test 1",
        email: "batch1@example.com",
        role: "teacher",
      });

      const user2 = await caller.userManagement.createTeacherOrAssistant({
        openId: `batch-test-2-${Date.now()}`,
        name: "Batch Test 2",
        email: "batch2@example.com",
        role: "assistant",
      });

      // Batch delete
      const result = await caller.userManagement.batchDeleteTeachersOrAssistants({
        userIds: [user1.userId, user2.userId],
      });

      expect(result.success).toBe(true);
      expect(result.deletedCount).toBe(2);
    });

    it("should deny teacher from batch deleting users", async () => {
      const caller = appRouter.createCaller(mockTeacherContext);
      await expect(
        caller.userManagement.batchDeleteTeachersOrAssistants({
          userIds: [1, 2],
        })
      ).rejects.toThrow();
    });
  });
});
