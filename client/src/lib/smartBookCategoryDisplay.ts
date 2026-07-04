export const SMART_BOOK_CATEGORY_ICON_SRC = "/icons/books.png";

export function cleanSmartBookCategoryTitle(value: unknown): string {
  let s = String(value ?? "")
    .replace(/ðŸ“š/g, "")
    .replace(/ðŸ[\s\S]{0,8}?š/g, "")
    .replace(/ðŸ/g, "")
    .replace(/📚/g, "")
    .replace(/^\s*#{1,6}\s*/gm, "")
    .replace(/\s+/g, " ")
    .trim();

  const cjk = s.match(/[\u4e00-\u9fff].*$/u);
  if (cjk?.[0]) {
    return cjk[0]
      .replace(/^\s*#{1,6}\s*/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  return s;
}

export function getCleanSmartBookCategoryName(category: any): string {
  const combined = `${category?.icon ?? ""} ${category?.name ?? ""}`;
  return (
    cleanSmartBookCategoryTitle(combined) ||
    cleanSmartBookCategoryTitle(category?.name) ||
    "未分類"
  );
}
