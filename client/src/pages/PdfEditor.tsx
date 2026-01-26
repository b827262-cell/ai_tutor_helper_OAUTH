import { useState, useRef } from 'react';
import { Document, Page, pdfjs } from 'react-pdf';
import { PDFDocument, degrees } from 'pdf-lib';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Upload, Download, RotateCw, Crop, Eraser, Scissors, Droplet, X } from 'lucide-react';
import { toast } from 'sonner';
import PdfCanvas from '@/components/PdfCanvas';
import WatermarkRemover from '@/components/WatermarkRemover';

// 設定 PDF.js worker
pdfjs.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

type EditTool = 'select' | 'whiteout' | 'crop' | 'rotate' | 'watermark';

interface PageEdit {
  pageNumber: number;
  editedImageUrl?: string;
  rotation?: number;
}

export default function PdfEditor() {
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [numPages, setNumPages] = useState<number>(0);
  const [selectedPages, setSelectedPages] = useState<Set<number>>(new Set());
  const [activeTool, setActiveTool] = useState<EditTool>('select');
  const [scale, setScale] = useState<number>(1.0);
  const [editingPage, setEditingPage] = useState<number | null>(null);
  const [pageEdits, setPageEdits] = useState<Map<number, PageEdit>>(new Map());
  const fileInputRef = useRef<HTMLInputElement>(null);

  // 處理 PDF 上傳
  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file && file.type === 'application/pdf') {
      setPdfFile(file);
      const url = URL.createObjectURL(file);
      setPdfUrl(url);
      setSelectedPages(new Set());
      setPageEdits(new Map());
      toast.success('PDF 上傳成功！');
    } else {
      toast.error('請上傳 PDF 檔案');
    }
  };

  // PDF 載入完成
  const onDocumentLoadSuccess = ({ numPages }: { numPages: number }) => {
    setNumPages(numPages);
    toast.success(`PDF 載入成功！共 ${numPages} 頁`);
  };

  // 選擇/取消選擇頁面
  const togglePageSelection = (pageNum: number) => {
    const newSelection = new Set(selectedPages);
    if (newSelection.has(pageNum)) {
      newSelection.delete(pageNum);
    } else {
      newSelection.add(pageNum);
    }
    setSelectedPages(newSelection);
  };

  // 全選/取消全選
  const toggleSelectAll = () => {
    if (selectedPages.size === numPages) {
      setSelectedPages(new Set());
    } else {
      setSelectedPages(new Set(Array.from({ length: numPages }, (_, i) => i + 1)));
    }
  };

  // 開始編輯頁面
  const startEditingPage = (pageNum: number) => {
    if (activeTool === 'select') return;
    if (activeTool === 'watermark') {
      // 去除浮水印模式
      setEditingPage(pageNum);
    } else {
      setEditingPage(pageNum);
    }
  };

  // 儲存頁面編輯
  const savePageEdit = (editedImageUrl: string) => {
    if (editingPage === null) return;
    
    const newEdits = new Map(pageEdits);
    newEdits.set(editingPage, {
      pageNumber: editingPage,
      editedImageUrl,
      rotation: pageEdits.get(editingPage)?.rotation || 0,
    });
    setPageEdits(newEdits);
    setEditingPage(null);
    toast.success(`第 ${editingPage} 頁編輯已儲存`);
  };

  // 旋轉頁面
  const rotatePage = (deg: 90 | 180 | 270) => {
    if (selectedPages.size === 0) {
      toast.error('請先選擇要旋轉的頁面');
      return;
    }

    const newEdits = new Map(pageEdits);
    selectedPages.forEach(pageNum => {
      const currentEdit = newEdits.get(pageNum) || { pageNumber: pageNum, rotation: 0 };
      const newRotation = ((currentEdit.rotation || 0) + deg) % 360;
      newEdits.set(pageNum, { ...currentEdit, rotation: newRotation });
    });
    setPageEdits(newEdits);
    toast.success(`已旋轉 ${selectedPages.size} 個頁面 ${deg}°`);
  };

  // 匯出 PDF
  const exportPdf = async () => {
    if (!pdfFile) {
      toast.error('請先上傳 PDF 檔案');
      return;
    }

    if (selectedPages.size === 0) {
      toast.error('請先選擇要匯出的頁面');
      return;
    }

    try {
      toast.info('正在處理 PDF...');

      // 讀取原始 PDF
      const arrayBuffer = await pdfFile.arrayBuffer();
      const pdfDoc = await PDFDocument.load(arrayBuffer);
      
      // 創建新 PDF
      const newPdfDoc = await PDFDocument.create();

      // 複製選中的頁面
      const sortedPages = Array.from(selectedPages).sort((a, b) => a - b);
      
      for (const pageNum of sortedPages) {
        const pageIndex = pageNum - 1;
        const [copiedPage] = await newPdfDoc.copyPages(pdfDoc, [pageIndex]);
        
        // 應用旋轉
        const pageEdit = pageEdits.get(pageNum);
        if (pageEdit?.rotation) {
          copiedPage.setRotation(degrees(pageEdit.rotation));
        }

        newPdfDoc.addPage(copiedPage);
      }

      // 生成 PDF
      const pdfBytes = await newPdfDoc.save();
      const blob = new Blob([pdfBytes as any], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);

      // 下載
      const link = document.createElement('a');
      link.href = url;
      link.download = `edited_${pdfFile.name}`;
      link.click();

      toast.success(`已匯出 ${selectedPages.size} 個頁面`);
    } catch (error) {
      console.error('匯出 PDF 失敗:', error);
      toast.error('匯出 PDF 失敗');
    }
  };

  // 重置
  const handleReset = () => {
    setPdfFile(null);
    setPdfUrl(null);
    setNumPages(0);
    setSelectedPages(new Set());
    setPageEdits(new Map());
    setActiveTool('select');
    setEditingPage(null);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-purple-50 p-6">
      <div className="container mx-auto max-w-7xl">
        {/* 標題區 */}
        <div className="mb-6">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">📄 PDF 編輯工具</h1>
          <p className="text-gray-600">
            上傳 PDF 檔案，進行截圖、塗白、裁切、旋轉等編輯操作
          </p>
        </div>

        {/* 上傳區 */}
        {!pdfFile && (
          <Card className="p-12 border-2 border-dashed border-gray-300 hover:border-blue-500 transition-colors">
            <div className="flex flex-col items-center justify-center">
              <Upload className="w-16 h-16 text-gray-400 mb-4" />
              <h3 className="text-xl font-semibold text-gray-700 mb-2">
                上傳 PDF 檔案
              </h3>
              <p className="text-gray-500 mb-4">
                支援 PDF 格式，檔案大小限制 50MB
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf"
                onChange={handleFileUpload}
                className="hidden"
              />
              <Button
                onClick={() => fileInputRef.current?.click()}
                size="lg"
                className="bg-blue-600 hover:bg-blue-700"
              >
                <Upload className="w-5 h-5 mr-2" />
                選擇檔案
              </Button>
            </div>
          </Card>
        )}

        {/* 編輯區 */}
        {pdfFile && pdfUrl && (
          <div className="grid grid-cols-12 gap-6">
            {/* 左側工具欄 */}
            <div className="col-span-3">
              <Card className="p-4 sticky top-6">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-semibold text-lg">編輯工具</h3>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleReset}
                  >
                    <X className="w-4 h-4" />
                  </Button>
                </div>
                
                {/* 工具按鈕 */}
                <div className="space-y-2 mb-6">
                  <Button
                    variant={activeTool === 'select' ? 'default' : 'outline'}
                    className="w-full justify-start"
                    onClick={() => setActiveTool('select')}
                  >
                    <Scissors className="w-4 h-4 mr-2" />
                    選擇頁面
                  </Button>
                  <Button
                    variant={activeTool === 'whiteout' ? 'default' : 'outline'}
                    className="w-full justify-start"
                    onClick={() => setActiveTool('whiteout')}
                  >
                    <Eraser className="w-4 h-4 mr-2" />
                    塗白工具
                  </Button>
                  <Button
                    variant={activeTool === 'crop' ? 'default' : 'outline'}
                    className="w-full justify-start"
                    onClick={() => setActiveTool('crop')}
                  >
                    <Crop className="w-4 h-4 mr-2" />
                    裁切工具
                  </Button>
                  <Button
                    variant={activeTool === 'rotate' ? 'default' : 'outline'}
                    className="w-full justify-start"
                    onClick={() => setActiveTool('rotate')}
                  >
                    <RotateCw className="w-4 h-4 mr-2" />
                    旋轉工具
                  </Button>
                  <Button
                    variant={activeTool === 'watermark' ? 'default' : 'outline'}
                    className="w-full justify-start"
                    onClick={() => setActiveTool('watermark')}
                  >
                    <Droplet className="w-4 h-4 mr-2" />
                    去除浮水印
                  </Button>
                </div>

                {/* 已選擇頁面 */}
                <div className="border-t pt-4">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-medium">
                      已選擇 {selectedPages.size} / {numPages} 頁
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={toggleSelectAll}
                    >
                      {selectedPages.size === numPages ? '取消全選' : '全選'}
                    </Button>
                  </div>
                </div>

                {/* 旋轉按鈕 */}
                {activeTool === 'rotate' && (
                  <div className="border-t pt-4 mt-4">
                    <h4 className="text-sm font-medium mb-2">旋轉角度</h4>
                    <div className="grid grid-cols-3 gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => rotatePage(90)}
                      >
                        90°
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => rotatePage(180)}
                      >
                        180°
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => rotatePage(270)}
                      >
                        270°
                      </Button>
                    </div>
                  </div>
                )}

                {/* 匯出按鈕 */}
                <div className="border-t pt-4 mt-4">
                  <Button
                    className="w-full bg-green-600 hover:bg-green-700"
                    onClick={exportPdf}
                    disabled={selectedPages.size === 0}
                  >
                    <Download className="w-4 h-4 mr-2" />
                    匯出 PDF ({selectedPages.size} 頁)
                  </Button>
                </div>
              </Card>
            </div>

            {/* 右側預覽區 */}
            <div className="col-span-9">
              <Card className="p-6">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-semibold text-lg">PDF 預覽</h3>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setScale(Math.max(0.5, scale - 0.1))}
                    >
                      縮小
                    </Button>
                    <span className="text-sm text-gray-600 min-w-[60px] text-center">
                      {Math.round(scale * 100)}%
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setScale(Math.min(2.0, scale + 0.1))}
                    >
                      放大
                    </Button>
                  </div>
                </div>

                {/* 提示 */}
                {activeTool !== 'select' && (
                  <div className="mb-4 p-3 bg-blue-50 rounded-lg text-sm text-blue-800">
                    💡 點擊頁面開始編輯
                  </div>
                )}

                {/* PDF 頁面網格 */}
                <div className="grid grid-cols-3 gap-4 max-h-[calc(100vh-200px)] overflow-y-auto">
                  <Document
                    file={pdfUrl}
                    onLoadSuccess={onDocumentLoadSuccess}
                    loading={
                      <div className="flex items-center justify-center p-12">
                        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
                      </div>
                    }
                  >
                    {Array.from({ length: numPages }, (_, index) => index + 1).map((pageNum) => {
                      const pageEdit = pageEdits.get(pageNum);
                      const isSelected = selectedPages.has(pageNum);
                      
                      return (
                        <div
                          key={pageNum}
                          className={`relative border-2 rounded-lg overflow-hidden cursor-pointer transition-all ${
                            isSelected
                              ? 'border-blue-500 ring-2 ring-blue-200'
                              : 'border-gray-200 hover:border-blue-300'
                          }`}
                          onClick={() => {
                            if (activeTool === 'select') {
                              togglePageSelection(pageNum);
                            } else {
                              startEditingPage(pageNum);
                            }
                          }}
                        >
                          <Page
                            pageNumber={pageNum}
                            scale={scale * 0.3}
                            renderTextLayer={false}
                            renderAnnotationLayer={false}
                            rotate={pageEdit?.rotation || 0}
                          />
                          <div className="absolute top-2 left-2 bg-black/70 text-white px-2 py-1 rounded text-xs font-medium">
                            第 {pageNum} 頁
                          </div>
                          {isSelected && (
                            <div className="absolute inset-0 bg-blue-500/10 flex items-center justify-center">
                              <div className="bg-blue-600 text-white rounded-full w-8 h-8 flex items-center justify-center font-bold">
                                ✓
                              </div>
                            </div>
                          )}
                          {pageEdit?.editedImageUrl && (
                            <div className="absolute top-2 right-2 bg-green-600 text-white px-2 py-1 rounded text-xs font-medium">
                              已編輯
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </Document>
                </div>
              </Card>
            </div>
          </div>
        )}

        {/* 編輯對話框 */}
        <Dialog open={editingPage !== null} onOpenChange={() => setEditingPage(null)}>
          <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>編輯第 {editingPage} 頁</DialogTitle>
            </DialogHeader>
            {editingPage !== null && pdfUrl && (
              <>
                {activeTool === 'watermark' ? (
                  <WatermarkRemover
                    imageUrl={`${pdfUrl}#page=${editingPage}`}
                    onSave={savePageEdit}
                  />
                ) : (
                  <PdfCanvas
                    imageUrl={`${pdfUrl}#page=${editingPage}`}
                    pageNumber={editingPage}
                    tool={activeTool === 'whiteout' || activeTool === 'crop' ? activeTool : null}
                    onSave={savePageEdit}
                  />
                )}
              </>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}
