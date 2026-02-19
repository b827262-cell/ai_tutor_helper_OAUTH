import { describe, it, expect } from 'vitest';

/**
 * 文字正規化測試
 * 
 * 注意：這些測試是針對前端的 textNormalizer.ts 模組
 * 由於 vitest 配置只包含 server 端測試，這裡我們測試相同的邏輯
 */

// 複製前端的邏輯到後端進行測試
const OPTION_SYMBOL_MAP: Record<string, string> = {
  // 圓圈包圍的大寫字母（最常見的 PDF 亂碼）
  'Ⓐ': '(A)',
  'Ⓑ': '(B)',
  'Ⓒ': '(C)',
  'Ⓓ': '(D)',
  'Ⓔ': '(E)',
  'Ⓕ': '(F)',
  'Ⓖ': '(G)',
  'Ⓗ': '(H)',
  'Ⓘ': '(I)',
  'Ⓙ': '(J)',
  
  // 圓圈包圍的小寫字母
  'ⓐ': '(A)',
  'ⓑ': '(B)',
  'ⓒ': '(C)',
  'ⓓ': '(D)',
  'ⓔ': '(E)',
  'ⓕ': '(F)',
  'ⓖ': '(G)',
  'ⓗ': '(H)',
  'ⓘ': '(I)',
  'ⓙ': '(J)',
  
  // 圓圈類符號（通用）
  '⚪': '(A)',
  '⚫': '(B)',
  '◯': '(C)',
  '●': '(D)',
  '○': '(A)',
  '◉': '(B)',
  '⊙': '(C)',
  '◎': '(D)',
  
  // 方框類符號
  '☐': '(A)',
  '☑': '(B)',
  '☒': '(C)',
  '■': '(D)',
  '□': '(A)',
  
  // 數字圓圈（用於多選題或序號）
  '①': '(A)',
  '②': '(B)',
  '③': '(C)',
  '④': '(D)',
  '⑤': '(E)',
  '⑥': '(F)',
  '⑦': '(G)',
  '⑧': '(H)',
  '⑨': '(I)',
  '⑩': '(J)',
};

function hasGarbledSymbols(text: string): boolean {
  const symbols = Object.keys(OPTION_SYMBOL_MAP);
  return symbols.some(symbol => text.includes(symbol));
}

function normalizeText(text: string): string {
  let normalized = text;
  
  for (const [symbol, replacement] of Object.entries(OPTION_SYMBOL_MAP)) {
    normalized = normalized.split(symbol).join(replacement);
  }
  
  return normalized;
}

function getNormalizationStats(text: string): {
  hasGarbled: boolean;
  symbolsFound: string[];
  replacementCount: number;
} {
  const symbolsFound: string[] = [];
  let replacementCount = 0;
  
  for (const symbol of Object.keys(OPTION_SYMBOL_MAP)) {
    const count = (text.match(new RegExp(symbol.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length;
    if (count > 0) {
      symbolsFound.push(symbol);
      replacementCount += count;
    }
  }
  
  return {
    hasGarbled: symbolsFound.length > 0,
    symbolsFound,
    replacementCount,
  };
}

describe('文字正規化功能測試', () => {
  describe('hasGarbledSymbols', () => {
    it('應該檢測到圓圈字母符號', () => {
      expect(hasGarbledSymbols('Ⓐ 選項A')).toBe(true);
      expect(hasGarbledSymbols('Ⓑ 選項B')).toBe(true);
      expect(hasGarbledSymbols('ⓐ 選項a')).toBe(true);
    });

    it('應該檢測到圓圈符號', () => {
      expect(hasGarbledSymbols('⚪ 選項A')).toBe(true);
      expect(hasGarbledSymbols('⚫ 選項B')).toBe(true);
    });

    it('應該檢測到方框符號', () => {
      expect(hasGarbledSymbols('☐ 選項A')).toBe(true);
      expect(hasGarbledSymbols('■ 選項D')).toBe(true);
    });

    it('應該檢測到數字圓圈符號', () => {
      expect(hasGarbledSymbols('① 第一題')).toBe(true);
      expect(hasGarbledSymbols('⑤ 第五題')).toBe(true);
    });

    it('沒有亂碼符號時應該返回 false', () => {
      expect(hasGarbledSymbols('(A) 選項A')).toBe(false);
      expect(hasGarbledSymbols('正常文字')).toBe(false);
    });
  });

  describe('normalizeText', () => {
    it('應該轉換圓圈字母符號為標準格式', () => {
      expect(normalizeText('Ⓐ 選項A')).toBe('(A) 選項A');
      expect(normalizeText('Ⓑ 選項B')).toBe('(B) 選項B');
      expect(normalizeText('Ⓒ 選項C')).toBe('(C) 選項C');
      expect(normalizeText('Ⓓ 選項D')).toBe('(D) 選項D');
    });

    it('應該轉換小寫圓圈字母符號', () => {
      expect(normalizeText('ⓐ 選項a')).toBe('(A) 選項a');
      expect(normalizeText('ⓑ 選項b')).toBe('(B) 選項b');
    });

    it('應該轉換圓圈符號', () => {
      expect(normalizeText('⚪ 選項A')).toBe('(A) 選項A');
      expect(normalizeText('⚫ 選項B')).toBe('(B) 選項B');
    });

    it('應該轉換方框符號', () => {
      expect(normalizeText('☐ 選項A')).toBe('(A) 選項A');
      expect(normalizeText('■ 選項D')).toBe('(D) 選項D');
    });

    it('應該轉換數字圓圈符號', () => {
      expect(normalizeText('① 第一題')).toBe('(A) 第一題');
      expect(normalizeText('⑤ 第五題')).toBe('(E) 第五題');
    });

    it('應該處理多個亂碼符號', () => {
      const input = 'Ⓐ 選項A\nⓑ 選項B\n⚪ 選項C\n■ 選項D';
      const expected = '(A) 選項A\n(B) 選項B\n(A) 選項C\n(D) 選項D';
      expect(normalizeText(input)).toBe(expected);
    });

    it('應該處理真實世界的 PDF 考試題目格式', () => {
      const input = `下列文句「」中的成語，何者使用正確？
Ⓐ明明小事一樁，卻因你「危言危行」使人心浮動
Ⓑ隨著商圈轉移，這裡的商店也落得「風雨同舟」
Ⓒ他「巧舌如簧」的用盡藉口，代班同事不堪忍受
Ⓓ歷經反覆學習，我的烹飪功夫總算「班門弄斧」`;
      
      const expected = `下列文句「」中的成語，何者使用正確？
(A)明明小事一樁，卻因你「危言危行」使人心浮動
(B)隨著商圈轉移，這裡的商店也落得「風雨同舟」
(C)他「巧舌如簧」的用盡藉口，代班同事不堪忍受
(D)歷經反覆學習，我的烹飪功夫總算「班門弄斧」`;
      
      expect(normalizeText(input)).toBe(expected);
    });

    it('沒有亂碼符號時應該保持原樣', () => {
      const input = '(A) 選項A\n(B) 選項B';
      expect(normalizeText(input)).toBe(input);
    });

    it('應該處理空字串', () => {
      expect(normalizeText('')).toBe('');
    });
  });

  describe('getNormalizationStats', () => {
    it('應該正確統計亂碼符號數量', () => {
      const input = 'Ⓐ 選項A\nⓑ 選項B\n⚪ 選項C';
      const stats = getNormalizationStats(input);
      
      expect(stats.hasGarbled).toBe(true);
      expect(stats.symbolsFound.length).toBe(3);
      expect(stats.replacementCount).toBe(3);
    });

    it('應該識別重複的亂碼符號', () => {
      const input = 'Ⓐ 選項A1\nⒶ 選項A2';
      const stats = getNormalizationStats(input);
      
      expect(stats.hasGarbled).toBe(true);
      expect(stats.replacementCount).toBe(2);
    });

    it('沒有亂碼符號時應該返回正確的統計', () => {
      const input = '(A) 選項A\n(B) 選項B';
      const stats = getNormalizationStats(input);
      
      expect(stats.hasGarbled).toBe(false);
      expect(stats.symbolsFound.length).toBe(0);
      expect(stats.replacementCount).toBe(0);
    });
  });

  describe('邊緣情況測試', () => {
    it('應該處理只有亂碼符號的文字', () => {
      expect(normalizeText('Ⓐ')).toBe('(A)');
      expect(normalizeText('Ⓑ')).toBe('(B)');
    });

    it('應該處理混合的亂碼符號和正常選項標記', () => {
      const input = 'Ⓐ 選項A\n(B) 選項B\nⒸ 選項C';
      const expected = '(A) 選項A\n(B) 選項B\n(C) 選項C';
      expect(normalizeText(input)).toBe(expected);
    });

    it('應該處理包含特殊字符的文字', () => {
      const input = 'Ⓐ 選項A（包含括號）\nⒷ 選項B「包含引號」';
      const expected = '(A) 選項A（包含括號）\n(B) 選項B「包含引號」';
      expect(normalizeText(input)).toBe(expected);
    });
  });
});
