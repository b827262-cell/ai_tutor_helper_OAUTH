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
  "ⓐ": "(A)",
  "ⓑ": "(B)",
  "ⓒ": "(C)",
  "ⓓ": "(D)",
  "①": "(A)",
  "②": "(B)",
  "③": "(C)",
  "④": "(D)",
  "⑤": "(E)",
  "⑥": "(F)",
  "⑦": "(G)",
  "⑧": "(H)",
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

export function normalizePdfOptionSymbols(text: string): string {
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

export function cleanPdfText(text: string): string {
  if (!text) return "";

  let cleaned = normalizePdfOptionSymbols(text);

  cleaned = cleaned.replace(/[ \t]+/g, " ");
  cleaned = cleaned.replace(/([^\x00-\x7F]) +([^\x00-\x7F])/g, "$1$2");
  cleaned = cleaned.replace(/\n{3,}/g, "\n\n");

  return cleaned.trim();
}

export function formatQuestionText(text: string): string {
  if (!text) return "";

  let formatted = cleanPdfText(text);

  formatted = formatted.replace(/(\d+)\s*[.、]\s*/g, "\n\n題目 $1：");
  formatted = formatted.replace(/\s*([A-D])\s*[.、]\s*/g, "\n選項 $1：");
  formatted = formatted.replace(/\s*\(([A-D])\)\s*/g, "\n選項 $1：");
  formatted = formatted.replace(/\n{3,}/g, "\n\n");

  return formatted.trim();
}

export function parseQuestion(text: string): {
  questionText: string;
  options: { label: string; text: string }[];
  answer: string;
} | null {
  const lines = formatQuestionText(text).split("\n").map((line) => line.trim()).filter(Boolean);

  let questionText = "";
  const options: { label: string; text: string }[] = [];
  let answer = "";

  for (const line of lines) {
    if (line.startsWith("題目")) {
      questionText = line.replace(/^題目\s*\d+\s*[：:]\s*/, "");
    } else if (line.startsWith("選項")) {
      const match = line.match(/^選項\s*([A-D])\s*[：:]\s*(.+)$/);
      if (match) {
        options.push({ label: match[1], text: match[2] });
      }
    } else if (line.startsWith("答案")) {
      answer = line.replace(/^答案\s*[：:]\s*/, "");
    }
  }

  if (!questionText) return null;

  return { questionText, options, answer };
}
