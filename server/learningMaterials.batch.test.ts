/**
 * 學習資料批次上傳和自訂分類功能測試
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { getDb } from "./db";
import { learningMaterials } from "../drizzle/schema";
import { eq } from "drizzle-orm";

describe("學習資料批次上傳和自訂分類功能", () => {
  let testMaterialIds: number[] = [];

  afterAll(async () => {
    // 清理測試數據
    const db = await getDb();
    for (const id of testMaterialIds) {
      await db.delete(learningMaterials).where(eq(learningMaterials.id, id));
    }
  });

  it("應該能夠修改category欄位為varchar類型", async () => {
    const db = await getDb();
    
    // 測試插入自訂分類
    const [result] = await db.insert(learningMaterials).values({
      title: "測試自訂分類",
      category: "測試分類A",
      fileUrl: "https://example.com/test.pdf",
      fileKey: "test-key-1",
      fileSize: 1024,
      isPublic: true,
      uploadedBy: 1,
    });

    testMaterialIds.push(result.insertId);

    // 驗證插入成功
    const [material] = await db
      .select()
      .from(learningMaterials)
      .where(eq(learningMaterials.id, result.insertId));

    expect(material).toBeDefined();
    expect(material.category).toBe("測試分類A");
  });

  it("應該能夠插入多種不同的自訂分類", async () => {
    const db = await getDb();
    
    const categories = ["會計學", "管理學", "經濟學", "統計學"];
    
    for (const category of categories) {
      const [result] = await db.insert(learningMaterials).values({
        title: `測試${category}`,
        category,
        fileUrl: `https://example.com/${category}.pdf`,
        fileKey: `test-key-${category}`,
        fileSize: 1024,
        isPublic: true,
        uploadedBy: 1,
      });

      testMaterialIds.push(result.insertId);
    }

    // 驗證所有分類都插入成功
    const materials = await db
      .select()
      .from(learningMaterials)
      .where(eq(learningMaterials.uploadedBy, 1));

    const insertedCategories = materials.map((m) => m.category);
    
    for (const category of categories) {
      expect(insertedCategories).toContain(category);
    }
  });

  it("應該能夠獲取所有不重複的分類列表", async () => {
    const db = await getDb();
    
    const materials = await db
      .select({ category: learningMaterials.category })
      .from(learningMaterials);

    const categories = [...new Set(materials.map((m) => m.category))].sort();

    expect(categories.length).toBeGreaterThan(0);
    expect(categories).toContain("測試分類A");
    expect(categories).toContain("會計學");
    expect(categories).toContain("管理學");
  });

  it("應該能夠按自訂分類篩選學習資料", async () => {
    const db = await getDb();
    
    const materials = await db
      .select()
      .from(learningMaterials)
      .where(eq(learningMaterials.category, "會計學"));

    expect(materials.length).toBeGreaterThan(0);
    expect(materials.every((m) => m.category === "會計學")).toBe(true);
  });
});
