// PdfViewer 的 types 獨立檔案，供 lazy import 時使用（避免 type-only import 造成 bundle 問題）
import type React from "react";

/** 筆記標記類型 */
export type AnnotationType = "highlighter" | "pen" | "eraser" | "line" | "rect" | "ellipse" | "sticky";

/** 筆記標記（比例座標 0-1） */
export interface HighlightMark {
  x0: number; y0: number; x1: number; y1: number;
  color: string; lineWidth: number;
  /** 標記類型：螢光筆/一般筆/橡皮擦/直線/矩形/橢圓/便利貼（預設 highlighter） */
  type?: AnnotationType;
  /** 同一筆劃的 ID（用於重繪時分組，避免 multiply 疊加） */
  strokeId?: string;
  /** 便利貼文字內容（type=sticky 時使用） */
  text?: string;
  /** 便利貼背景色（type=sticky 時使用，預設黃色） */
  stickyColor?: string;
  /** 便利貼是否折疊（type=sticky 時使用） */
  collapsed?: boolean;
}

export interface WatermarkConfig {
  text?: string;
  opacity?: number;
  fontSize?: number;
  color?: string;
  angle?: number;
  repeat?: boolean;
}
