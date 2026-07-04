/**
 * 前端圖片壓縮工具
 * 使用 Canvas 將圖片壓縮到指定最大尺寸和品質
 * @param file 原始圖片檔案
 * @param maxSize 最大邊長（預設 1920px）
 * @param quality 壓縮品質 0-1（預設 0.8）
 * @returns 壓縮後的 base64 data URL
 */
export async function compressImage(
  file: File,
  maxSize = 1920,
  quality = 0.8
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new window.Image();
      img.onload = () => {
        let { width, height } = img;

        // 計算縮放比例
        if (width > maxSize || height > maxSize) {
          if (width > height) {
            height = Math.round((height * maxSize) / width);
            width = maxSize;
          } else {
            width = Math.round((width * maxSize) / height);
            height = maxSize;
          }
        }

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) { reject(new Error("Canvas not supported")); return; }
        ctx.drawImage(img, 0, 0, width, height);

        // 輸出為 JPEG（PNG 也壓縮成 JPEG 以縮小體積）
        const outputType = file.type === "image/png" ? "image/jpeg" : file.type;
        const compressed = canvas.toDataURL(outputType, quality);
        resolve(compressed);
      };
      img.onerror = reject;
      img.src = e.target?.result as string;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/**
 * 從 data URL 取出 base64 和 mime type
 */
export function parseDataUrl(dataUrl: string): { base64: string; mime: string } {
  const [meta, base64] = dataUrl.split(",");
  const mime = meta.split(":")[1].split(";")[0];
  return { base64, mime };
}
