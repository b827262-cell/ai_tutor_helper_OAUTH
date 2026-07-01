import { useEffect, useMemo, useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { AlertCircle, BookOpen, Loader2, Search, Send } from "lucide-react";
import { Streamdown } from "streamdown";
import { toast } from "sonner";

export default function BookOnlyQaTest() {
  const [bookId, setBookId] = useState<string>("");
  const [question, setQuestion] = useState("這一章的重點是什麼？");
  const [lastQuestion, setLastQuestion] = useState("");
  const booksQuery = trpc.tutorChat.listBookOnlyQaBooks.useQuery(undefined, {
    staleTime: 30000,
  });
  const askMutation = trpc.tutorChat.askBookOnlyQa.useMutation();

  const books = booksQuery.data ?? [];
  const selectedBook = useMemo(
    () => books.find(book => String(book.id) === bookId),
    [books, bookId],
  );

  useEffect(() => {
    if (!bookId && books.length > 0) {
      const accountingBook = books.find(book => book.title.includes("中級") || book.id === 720001);
      setBookId(String(accountingBook?.id ?? books[0].id));
    }
  }, [bookId, books]);

  const handleAsk = async () => {
    const trimmed = question.trim();
    if (!bookId || !trimmed || askMutation.isPending) return;
    setLastQuestion(trimmed);
    try {
      await askMutation.mutateAsync({
        bookId: Number(bookId),
        question: trimmed,
        limit: 5,
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "書本限定問答失敗");
    }
  };

  return (
    <main className="min-h-full bg-slate-50 text-slate-950">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-4 py-6">
        <header className="flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2 text-sm text-blue-700">
              <BookOpen className="h-4 w-4" />
              智能書本限定測試
            </div>
            <h1 className="text-2xl font-semibold tracking-normal">單純 AI 問答</h1>
            <p className="mt-1 text-sm text-slate-600">
              回答範圍只限選定書本的 MD 或已抽取文字，並顯示引用片段。
            </p>
          </div>
          <Badge variant="outline" className="w-fit bg-white">
            不影響正式聊天流程
          </Badge>
        </header>

        <section className="grid gap-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
            <label className="grid gap-2 text-sm font-medium text-slate-700">
              測試書本
              <Select value={bookId} onValueChange={setBookId} disabled={booksQuery.isLoading}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="選擇一本書" />
                </SelectTrigger>
                <SelectContent>
                  {books.map(book => (
                    <SelectItem key={book.id} value={String(book.id)}>
                      {book.title}（{book.totalPages || 0} 頁）
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            <div className="flex items-center gap-2 rounded-md border border-blue-100 bg-blue-50 px-3 py-2 text-xs text-blue-800">
              <Search className="h-4 w-4" />
              {selectedBook
                ? `MD ${selectedBook.mdPages || 0} 頁 / 文字 ${selectedBook.textLength.toLocaleString()} 字`
                : booksQuery.isLoading
                  ? "載入書本中"
                  : "尚無可搜尋書本"}
            </div>
          </div>

          <label className="grid gap-2 text-sm font-medium text-slate-700">
            問題
            <Textarea
              value={question}
              onChange={event => setQuestion(event.target.value)}
              onKeyDown={event => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  handleAsk();
                }
              }}
              className="min-h-28 resize-none bg-white"
              placeholder="輸入想問這本書的問題..."
            />
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={handleAsk} disabled={!bookId || !question.trim() || askMutation.isPending}>
              {askMutation.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Send className="mr-2 h-4 w-4" />
              )}
              只查這本書回答
            </Button>
            <p className="text-xs text-slate-500">Enter 送出，Shift + Enter 換行。</p>
          </div>
        </section>

        {booksQuery.isError && (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4" />
            書本清單載入失敗：{booksQuery.error.message}
          </div>
        )}

        {askMutation.data && (
          <section className="grid gap-4">
            <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-3 text-sm text-slate-500">問題：{lastQuestion}</div>
              <div className="prose prose-slate max-w-none text-sm">
                <Streamdown>{askMutation.data.answer}</Streamdown>
              </div>
            </div>

            <div className="grid gap-3">
              <h2 className="text-sm font-semibold text-slate-700">引用片段</h2>
              {askMutation.data.sources.length === 0 ? (
                <div className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-500">
                  沒有可引用的書本片段。
                </div>
              ) : (
                askMutation.data.sources.map(source => (
                  <article key={`${source.index}-${source.page}`} className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
                    <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <Badge variant="secondary">片段 {source.index}</Badge>
                      <span>第 {source.page} 頁</span>
                      <span>{source.sourceType === "page_markdown" ? "MD" : "抽取文字"}</span>
                      <span>分數 {source.score}</span>
                    </div>
                    <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-md bg-slate-50 p-3 text-xs leading-6 text-slate-700">
                      {source.snippet}
                    </pre>
                  </article>
                ))
              )}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
