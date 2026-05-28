import { useRef, useState, useEffect, useCallback } from "react";
import { Pen, Minus, Type, Eraser, Trash2, RotateCcw, Download, Check } from "lucide-react";
import { Button } from "@/components/ui/button";

type Tool = "pen" | "line" | "text" | "eraser";

interface TextObject {
  id: string;
  x: number;
  y: number;
  text: string;
  fontSize: number;
  color: string;
  editing: boolean;
}

interface DrawingCanvasProps {
  onSubmit: (imageDataUrl: string) => void;
  onCancel: () => void;
  width?: number;
  height?: number;
}

const COLORS = ["#000000", "#1d4ed8", "#dc2626", "#16a34a", "#9333ea", "#ea580c"];

export default function DrawingCanvas({ onSubmit, onCancel, width = 800, height = 560 }: DrawingCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [tool, setTool] = useState<Tool>("pen");
  const [color, setColor] = useState("#000000");
  const [lineWidth, setLineWidth] = useState(2);
  const [fontSize, setFontSize] = useState(14);
  const [isDrawing, setIsDrawing] = useState(false);
  const [startPos, setStartPos] = useState({ x: 0, y: 0 });
  const [textObjects, setTextObjects] = useState<TextObject[]>([]);
  const [activeTextId, setActiveTextId] = useState<string | null>(null);
  const [history, setHistory] = useState<ImageData[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  // 暫存直線預覽用的快照
  const lineSnapshotRef = useRef<ImageData | null>(null);

  // 初始化畫布（白色背景）
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    saveHistory();
  }, []);

  const saveHistory = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    setHistory(prev => {
      const newHistory = prev.slice(0, historyIndex + 1);
      newHistory.push(imageData);
      return newHistory.slice(-30); // 最多保留 30 步
    });
    setHistoryIndex(prev => Math.min(prev + 1, 29));
  }, [historyIndex]);

  const undo = useCallback(() => {
    if (historyIndex <= 0) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const newIndex = historyIndex - 1;
    ctx.putImageData(history[newIndex], 0, 0);
    setHistoryIndex(newIndex);
  }, [history, historyIndex]);

  const clearCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    setTextObjects([]);
    saveHistory();
  }, [saveHistory]);

  // 取得相對於 canvas 的座標（支援觸控和滑鼠）
  const getPos = useCallback((e: MouseEvent | TouchEvent | React.MouseEvent | React.TouchEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;

    if ("touches" in e && e.touches.length > 0) {
      const touch = e.touches[0];
      return {
        x: (touch.clientX - rect.left) * scaleX,
        y: (touch.clientY - rect.top) * scaleY,
      };
    } else {
      const me = e as MouseEvent | React.MouseEvent;
      return {
        x: (me.clientX - rect.left) * scaleX,
        y: (me.clientY - rect.top) * scaleY,
      };
    }
  }, []);

  const startDraw = useCallback((e: React.MouseEvent | React.TouchEvent) => {
    // Apple Pencil / 觸控：防止頁面捲動
    if ("touches" in e) e.preventDefault();

    const pos = getPos(e);
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (tool === "text") {
      // 點擊新增文字物件
      const id = Date.now().toString();
      setTextObjects(prev => [...prev, {
        id, x: pos.x, y: pos.y, text: "", fontSize, color, editing: true,
      }]);
      setActiveTextId(id);
      return;
    }

    setIsDrawing(true);
    setStartPos(pos);

    if (tool === "line") {
      // 儲存快照供預覽
      lineSnapshotRef.current = ctx.getImageData(0, 0, canvas.width, canvas.height);
    }

    if (tool === "pen" || tool === "eraser") {
      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y);
    }
  }, [tool, fontSize, color, getPos]);

  const draw = useCallback((e: React.MouseEvent | React.TouchEvent) => {
    if (!isDrawing) return;
    if ("touches" in e) e.preventDefault();

    const pos = getPos(e);
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (tool === "pen") {
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.lineTo(pos.x, pos.y);
      ctx.stroke();
    } else if (tool === "eraser") {
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = lineWidth * 6;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.lineTo(pos.x, pos.y);
      ctx.stroke();
    } else if (tool === "line") {
      // 恢復快照後重繪預覽直線
      if (lineSnapshotRef.current) {
        ctx.putImageData(lineSnapshotRef.current, 0, 0);
      }
      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.lineCap = "round";
      ctx.moveTo(startPos.x, startPos.y);
      ctx.lineTo(pos.x, pos.y);
      ctx.stroke();
    }
  }, [isDrawing, tool, color, lineWidth, startPos, getPos]);

  const endDraw = useCallback((e: React.MouseEvent | React.TouchEvent) => {
    if (!isDrawing) return;
    if ("touches" in e) e.preventDefault();

    setIsDrawing(false);
    lineSnapshotRef.current = null;
    saveHistory();
  }, [isDrawing, saveHistory]);

  // 渲染文字物件到 canvas（文字確認後）
  const commitText = useCallback((id: string) => {
    const obj = textObjects.find(t => t.id === id);
    if (!obj || !obj.text.trim()) {
      setTextObjects(prev => prev.filter(t => t.id !== id));
      setActiveTextId(null);
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.font = `${obj.fontSize}px sans-serif`;
    ctx.fillStyle = obj.color;
    // 支援多行
    const lines = obj.text.split("\n");
    lines.forEach((line, i) => {
      ctx.fillText(line, obj.x, obj.y + i * (obj.fontSize + 4));
    });

    setTextObjects(prev => prev.filter(t => t.id !== id));
    setActiveTextId(null);
    saveHistory();
  }, [textObjects, saveHistory]);

  const handleSubmit = useCallback(() => {
    // 先把所有未確認的文字渲染到 canvas
    textObjects.forEach(obj => {
      if (!obj.text.trim()) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.font = `${obj.fontSize}px sans-serif`;
      ctx.fillStyle = obj.color;
      const lines = obj.text.split("\n");
      lines.forEach((line, i) => {
        ctx.fillText(line, obj.x, obj.y + i * (obj.fontSize + 4));
      });
    });
    setTextObjects([]);

    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL("image/png");
    onSubmit(dataUrl);
  }, [textObjects, onSubmit]);

  const cursorStyle = tool === "eraser" ? "cell" : tool === "text" ? "text" : "crosshair";

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-2">
      <div className="bg-white rounded-xl shadow-2xl flex flex-col w-full max-w-4xl max-h-[95vh]">
        {/* 工具列 */}
        <div className="flex items-center gap-2 px-4 py-2 border-b flex-wrap shrink-0">
          {/* 工具選擇 */}
          <div className="flex items-center gap-1 border rounded-lg p-1">
            {([
              { key: "pen", icon: <Pen className="w-4 h-4" />, label: "畫筆" },
              { key: "line", icon: <Minus className="w-4 h-4" />, label: "直線" },
              { key: "text", icon: <Type className="w-4 h-4" />, label: "文字" },
              { key: "eraser", icon: <Eraser className="w-4 h-4" />, label: "橡皮擦" },
            ] as const).map(({ key, icon, label }) => (
              <button
                key={key}
                title={label}
                onClick={() => setTool(key)}
                className={`p-1.5 rounded transition-colors ${tool === key ? "bg-blue-100 text-blue-700" : "hover:bg-gray-100 text-gray-600"}`}
              >
                {icon}
              </button>
            ))}
          </div>

          {/* 顏色 */}
          <div className="flex items-center gap-1">
            {COLORS.map(c => (
              <button
                key={c}
                onClick={() => setColor(c)}
                className={`w-5 h-5 rounded-full border-2 transition-transform ${color === c ? "scale-125 border-gray-800" : "border-transparent"}`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>

          {/* 線條粗細 */}
          {(tool === "pen" || tool === "line" || tool === "eraser") && (
            <div className="flex items-center gap-1">
              <span className="text-xs text-gray-500">粗細</span>
              <input
                type="range" min={1} max={10} value={lineWidth}
                onChange={e => setLineWidth(Number(e.target.value))}
                className="w-20 h-1.5"
              />
              <span className="text-xs text-gray-500 w-4">{lineWidth}</span>
            </div>
          )}

          {/* 字體大小 */}
          {tool === "text" && (
            <div className="flex items-center gap-1">
              <span className="text-xs text-gray-500">字級</span>
              <select
                value={fontSize}
                onChange={e => setFontSize(Number(e.target.value))}
                className="text-xs border rounded px-1 py-0.5"
              >
                {[10, 12, 14, 16, 18, 20, 24, 28, 32].map(s => (
                  <option key={s} value={s}>{s}pt</option>
                ))}
              </select>
            </div>
          )}

          <div className="flex-1" />

          {/* 撤銷 / 清除 */}
          <button onClick={undo} title="撤銷" className="p-1.5 rounded hover:bg-gray-100 text-gray-600">
            <RotateCcw className="w-4 h-4" />
          </button>
          <button onClick={clearCanvas} title="清除全部" className="p-1.5 rounded hover:bg-red-50 text-red-500">
            <Trash2 className="w-4 h-4" />
          </button>
        </div>

        {/* 畫布區域 */}
        <div
          ref={containerRef}
          className="relative flex-1 overflow-hidden bg-gray-50"
          style={{ touchAction: "none" }}
        >
          <canvas
            ref={canvasRef}
            width={width}
            height={height}
            style={{ cursor: cursorStyle, width: "100%", height: "100%", display: "block" }}
            onMouseDown={startDraw}
            onMouseMove={draw}
            onMouseUp={endDraw}
            onMouseLeave={endDraw}
            onTouchStart={startDraw}
            onTouchMove={draw}
            onTouchEnd={endDraw}
          />

          {/* 文字輸入框（浮動在 canvas 上） */}
          {textObjects.filter(t => t.editing).map(obj => {
            const canvas = canvasRef.current;
            const rect = canvas?.getBoundingClientRect();
            const scaleX = canvas ? rect!.width / canvas.width : 1;
            const scaleY = canvas ? rect!.height / canvas.height : 1;
            return (
              <div
                key={obj.id}
                style={{
                  position: "absolute",
                  left: obj.x * scaleX,
                  top: obj.y * scaleY - obj.fontSize,
                  zIndex: 10,
                }}
              >
                <textarea
                  autoFocus
                  value={obj.text}
                  onChange={e => setTextObjects(prev => prev.map(t => t.id === obj.id ? { ...t, text: e.target.value } : t))}
                  onBlur={() => commitText(obj.id)}
                  onKeyDown={e => {
                    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); commitText(obj.id); }
                    if (e.key === "Escape") { setTextObjects(prev => prev.filter(t => t.id !== obj.id)); setActiveTextId(null); }
                  }}
                  style={{
                    fontSize: obj.fontSize,
                    color: obj.color,
                    background: "rgba(255,255,200,0.85)",
                    border: "1px dashed #999",
                    borderRadius: 4,
                    padding: "2px 4px",
                    minWidth: 80,
                    resize: "both",
                    fontFamily: "sans-serif",
                    lineHeight: 1.4,
                  }}
                  rows={3}
                  placeholder="輸入文字..."
                />
                <div className="text-xs text-gray-500 mt-0.5">Enter 確認 · Shift+Enter 換行 · Esc 取消</div>
              </div>
            );
          })}
        </div>

        {/* 底部按鈕 */}
        <div className="flex items-center justify-between px-4 py-3 border-t shrink-0">
          <div className="text-xs text-gray-400">
            {tool === "line" && "拖拉畫直線（適合分錄橫線）"}
            {tool === "pen" && "自由畫筆（支援 Apple Pencil 壓感）"}
            {tool === "text" && "點擊畫布插入文字"}
            {tool === "eraser" && "橡皮擦（拖拉擦除）"}
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={onCancel}>取消</Button>
            <Button size="sm" className="bg-orange-500 hover:bg-orange-600 text-white" onClick={handleSubmit}>
              <Check className="w-4 h-4 mr-1" />送出 AI 批改
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
