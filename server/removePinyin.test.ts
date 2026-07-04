import { describe, it, expect } from "vitest";

/**
 * 測試拼音移除函數
 * 這個函數模擬 routers.ts 中的拼音移除邏輯
 */
function removePinyin(text: string): string {
  // 移除拼音：匹配括號中的拼音（例如：fú yùn bì rì、huā yán qiǎo yǔ）
  // 匹配模式：括號中包含拼音字母、聲調符號、空格
  let result = text.replace(/\([a-zāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ\s]+\)/gi, "");
  // 移除可能的多餘空格
  result = result.replace(/\s{2,}/g, " ").trim();
  return result;
}

describe("removePinyin", () => {
  it("應該移除括號中的拼音（無聲調）", () => {
    const input = "浮雲蔽日 (fu yun bi ri)：遮蔽陽光的浮雲，指遮蔽真理的事物。";
    const expected = "浮雲蔽日 ：遮蔽陽光的浮雲，指遮蔽真理的事物。";
    expect(removePinyin(input)).toBe(expected);
  });

  it("應該移除括號中的拼音（有聲調）", () => {
    const input = "花言巧語 (huā yán qiǎo yǔ)：虛偽而動聽的話。";
    const expected = "花言巧語 ：虛偽而動聽的話。";
    expect(removePinyin(input)).toBe(expected);
  });

  it("應該移除多個拼音", () => {
    const input = "甜言蜜語 (tián yán mì yǔ)：溫柔動聽的話。花言巧語 (huā yán qiǎo yǔ)：虛偽而動聽的話。";
    const expected = "甜言蜜語 ：溫柔動聽的話。花言巧語 ：虛偽而動聽的話。";
    expect(removePinyin(input)).toBe(expected);
  });

  it("應該保留非拼音的括號內容", () => {
    const input = "這是一個測試（這是註解）。";
    const expected = "這是一個測試（這是註解）。";
    expect(removePinyin(input)).toBe(expected);
  });

  it("應該處理混合內容", () => {
    const input = "浮雲蔽日 (fú yùn bì rì)：遮蔽陽光的浮雲（比喻），指遮蔽真理的事物。";
    const expected = "浮雲蔽日 ：遮蔽陽光的浮雲（比喻），指遮蔽真理的事物。";
    expect(removePinyin(input)).toBe(expected);
  });

  it("應該移除多餘的空格", () => {
    const input = "浮雲蔽日  (fú yùn bì rì)  ：遮蔽陽光的浮雲。";
    const expected = "浮雲蔽日 ：遮蔽陽光的浮雲。";
    expect(removePinyin(input)).toBe(expected);
  });

  it("應該處理沒有拼音的文本", () => {
    const input = "這是一個沒有拼音的文本。";
    const expected = "這是一個沒有拼音的文本。";
    expect(removePinyin(input)).toBe(expected);
  });

  it("應該移除實際案例中的拼音", () => {
    const input = `分析各選項

我們來一一檢視每個選項中的錯誤：

選項 A：浮雲蔽日 (fú yùn bì rì)：遮蔽陽光是真正的意思，「蔽日」指遮蔽太陽，用字無誤。

選項 B：蔽車羸馬 (bì chē yíng mǎ)：這個成語是指破舊的車馬，「蔽」指破舊，用字無誤。

選項 C：蔽帚自珍 (bì zhǒu zì zhēn)：這個成語是指把自己的破舊掃帚當作寶貝，「蔽」指破舊，用字無誤。

選項 D：遮蔽陽光 (zhē bì yáng guāng)：「遮蔽」指遮擋、遮住，用字無誤。`;
    
    const result = removePinyin(input);
    
    // 確認所有拼音都被移除
    expect(result).not.toContain("fú yùn bì rì");
    expect(result).not.toContain("bì chē yíng mǎ");
    expect(result).not.toContain("bì zhǒu zì zhēn");
    expect(result).not.toContain("zhē bì yáng guāng");
    
    // 確認中文內容保留
    expect(result).toContain("浮雲蔽日");
    expect(result).toContain("蔽車羸馬");
    expect(result).toContain("蔽帚自珍");
    expect(result).toContain("遮蔽陽光");
  });
});
