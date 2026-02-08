import { describe, it, expect, beforeAll } from "vitest";
import * as db from "./db";

describe("External Search Buttons", () => {
  let testButtonId: number | null = null;

  beforeAll(async () => {
    // 清理測試數據
    const allButtons = await db.getAllExternalSearchButtons();
    for (const button of allButtons) {
      if (button.name.includes("測試")) {
        await db.deleteExternalSearchButton(button.id);
      }
    }
  });

  it("應該能夠創建外部搜尋按鈕", async () => {
    const result = await db.createExternalSearchButton({
      name: "測試搜尋按鈕",
      icon: "🧪",
      urlTemplate: "https://example.com/search?q={query}",
      order: 999,
      isActive: "true",
    });

    expect(result).toBeDefined();

    // 獲取剛創建的按鈕
    const buttons = await db.getAllExternalSearchButtons();
    const createdButton = buttons.find((b) => b.name === "測試搜尋按鈕");
    expect(createdButton).toBeDefined();
    expect(createdButton?.icon).toBe("🧪");
    expect(createdButton?.urlTemplate).toBe("https://example.com/search?q={query}");

    testButtonId = createdButton!.id;
  });

  it("應該能夠獲取所有啟用的按鈕", async () => {
    const activeButtons = await db.getActiveExternalSearchButtons();
    expect(activeButtons).toBeDefined();
    expect(Array.isArray(activeButtons)).toBe(true);

    // 所有按鈕都應該是啟用狀態
    for (const button of activeButtons) {
      expect(button.isActive).toBe("true");
    }
  });

  it("應該能夠更新按鈕", async () => {
    if (!testButtonId) {
      throw new Error("測試按鈕 ID 不存在");
    }

    await db.updateExternalSearchButton(testButtonId, {
      name: "測試搜尋按鈕（已更新）",
      order: 1000,
    });

    const button = await db.getExternalSearchButtonById(testButtonId);
    expect(button).toBeDefined();
    expect(button?.name).toBe("測試搜尋按鈕（已更新）");
    expect(button?.order).toBe(1000);
  });

  it("應該能夠停用按鈕", async () => {
    if (!testButtonId) {
      throw new Error("測試按鈕 ID 不存在");
    }

    await db.updateExternalSearchButton(testButtonId, {
      isActive: "false",
    });

    const button = await db.getExternalSearchButtonById(testButtonId);
    expect(button).toBeDefined();
    expect(button?.isActive).toBe("false");

    // 獲取啟用的按鈕，應該不包含這個按鈕
    const activeButtons = await db.getActiveExternalSearchButtons();
    const foundButton = activeButtons.find((b) => b.id === testButtonId);
    expect(foundButton).toBeUndefined();
  });

  it("應該能夠刪除按鈕", async () => {
    if (!testButtonId) {
      throw new Error("測試按鈕 ID 不存在");
    }

    await db.deleteExternalSearchButton(testButtonId);

    const button = await db.getExternalSearchButtonById(testButtonId);
    expect(button).toBeNull();
  });

  it("應該能夠批量更新按鈕排序", async () => {
    // 創建兩個測試按鈕
    await db.createExternalSearchButton({
      name: "測試按鈕 A",
      icon: "🅰️",
      urlTemplate: "https://example.com/a?q={query}",
      order: 1,
      isActive: "true",
    });

    await db.createExternalSearchButton({
      name: "測試按鈕 B",
      icon: "🅱️",
      urlTemplate: "https://example.com/b?q={query}",
      order: 2,
      isActive: "true",
    });

    const buttons = await db.getAllExternalSearchButtons();
    const buttonA = buttons.find((b) => b.name === "測試按鈕 A");
    const buttonB = buttons.find((b) => b.name === "測試按鈕 B");

    expect(buttonA).toBeDefined();
    expect(buttonB).toBeDefined();

    // 交換排序
    await db.updateButtonsOrder([
      { id: buttonA!.id, order: 2 },
      { id: buttonB!.id, order: 1 },
    ]);

    const updatedButtonA = await db.getExternalSearchButtonById(buttonA!.id);
    const updatedButtonB = await db.getExternalSearchButtonById(buttonB!.id);

    expect(updatedButtonA?.order).toBe(2);
    expect(updatedButtonB?.order).toBe(1);

    // 清理測試數據
    await db.deleteExternalSearchButton(buttonA!.id);
    await db.deleteExternalSearchButton(buttonB!.id);
  });

  it("應該有預設的搜尋按鈕", async () => {
    const buttons = await db.getActiveExternalSearchButtons();
    expect(buttons.length).toBeGreaterThan(0);

    // 檢查預設按鈕
    const buttonNames = buttons.map((b) => b.name);
    expect(buttonNames).toContain("月旦知識庫");
    expect(buttonNames).toContain("高點書店");
    expect(buttonNames).toContain("知識達課程");
    expect(buttonNames).toContain("研究所考古題");
  });
});
