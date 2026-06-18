const OPTION_SYMBOL_MAP: Record<string, string> = {
  "\uef85": "(A)",
  "\uef86": "(B)",
  "\uef87": "(C)",
  "\uef88": "(D)",
  "\uef89": "(E)",
  "\uef8a": "(F)",
  "\uef8b": "(G)",
  "\uef8c": "(H)",

  "Ⓐ": "(A)",
  "Ⓑ": "(B)",
  "Ⓒ": "(C)",
  "Ⓓ": "(D)",
  "Ⓔ": "(E)",
  "Ⓕ": "(F)",
  "Ⓖ": "(G)",
  "Ⓗ": "(H)",
  "Ⓘ": "(I)",
  "Ⓙ": "(J)",

  "ⓐ": "(A)",
  "ⓑ": "(B)",
  "ⓒ": "(C)",
  "ⓓ": "(D)",
  "ⓔ": "(E)",
  "ⓕ": "(F)",
  "ⓖ": "(G)",
  "ⓗ": "(H)",
  "ⓘ": "(I)",
  "ⓙ": "(J)",

  "①": "(A)",
  "②": "(B)",
  "③": "(C)",
  "④": "(D)",
  "⑤": "(E)",
  "⑥": "(F)",
  "⑦": "(G)",
  "⑧": "(H)",
  "⑨": "(I)",
  "⑩": "(J)",

  "⚪": "(A)",
  "⚫": "(B)",
  "☐": "(A)",
  "☑": "(B)",
  "☒": "(C)",
  "■": "(D)",
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function hasGarbledSymbols(text: string): boolean {
  return Object.keys(OPTION_SYMBOL_MAP).some((symbol) => text.includes(symbol));
}

export function normalizeText(text: string): string {
  if (!text) return "";

  let normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

  for (const [symbol, replacement] of Object.entries(OPTION_SYMBOL_MAP)) {
    const isPrivateUseOption = symbol >= "\uef85" && symbol <= "\uef8c";
    if (isPrivateUseOption) {
      normalized = normalized.replace(
        new RegExp(`[ \\t]*${escapeRegExp(symbol)}[ \\t]*`, "g"),
        `\n${replacement} `,
      );
    } else {
      normalized = normalized.split(symbol).join(replacement);
    }
  }

  normalized = normalized.replace(/\n{3,}/g, "\n\n");
  normalized = normalized.replace(/^\s+(\([A-J]\))/gm, "$1");
  return normalized.trim();
}

export function getNormalizationStats(text: string): {
  hasGarbled: boolean;
  symbolsFound: string[];
  replacementCount: number;
} {
  const symbolsFound: string[] = [];
  let replacementCount = 0;

  for (const symbol of Object.keys(OPTION_SYMBOL_MAP)) {
    const count = (text.match(new RegExp(escapeRegExp(symbol), "g")) || []).length;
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
