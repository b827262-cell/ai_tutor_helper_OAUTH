import { useEffect, useRef, useState } from "react";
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
import { AlertCircle, BookOpen, Loader2, RefreshCw, Send, ShieldAlert, Trash2 } from "lucide-react";
import { Streamdown } from "streamdown";
import { toast } from "sonner";

type BookQaSource = {
  index: number;
  relevance?: "primary" | "related";
  page: number;
  score: number;
  sourceType: "page_markdown" | "extracted_text";
  snippet: string;
};

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources?: BookQaSource[];
};

type StarterBook = {
  title?: string | null;
  starterQuestions?: string[] | null;
};

const BOOK_IP_LOCK_TEST_KEY = "ibrain.bookIpLockTest";

function buildHistoryContent(message: ChatMessage) {
  if (message.role !== "assistant" || !message.sources?.length) {
    return message.content;
  }

  const pages = Array.from(new Set(message.sources.map(source => source.page)))
    .sort((a, b) => a - b);

  return `${message.content}\n\n來源頁：${pages.map(page => `第 ${page} 頁`).join("、")}`;
}

function pickStarterQuestions(book?: StarterBook | null) {
  const starterQuestionBank = (book?.starterQuestions ?? []).filter(Boolean);
  return [...starterQuestionBank]
    .sort(() => Math.random() - 0.5)
    .slice(0, 3);
}

function splitMarkdownTableRow(line: string) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map(cell => cell.replace(/\\\|/g, "|").trim());
}

function isMarkdownTableLine(line: string) {
  return /^\s*\|.+\|\s*$/.test(line);
}

function isMarkdownSeparatorLine(line: string) {
  return /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);
}

function renderAssistantContent(content: string) {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const parts: Array<{ type: "text"; content: string } | { type: "table"; rows: string[][] }> = [];
  let textBuffer: string[] = [];

  const flushText = () => {
    const text = textBuffer.join("\n").trim();
    if (text) parts.push({ type: "text", content: text });
    textBuffer = [];
  };

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const nextLine = lines[index + 1] || "";
    const nextNextLine = lines[index + 2] || "";

    if (line.trim().toLowerCase() === "markdown" && isMarkdownTableLine(nextLine) && isMarkdownSeparatorLine(nextNextLine)) {
      continue;
    }

    if (isMarkdownTableLine(line) && isMarkdownSeparatorLine(nextLine)) {
      flushText();
      const tableLines = [line];
      index += 2;
      while (index < lines.length && isMarkdownTableLine(lines[index])) {
        tableLines.push(lines[index]);
        index += 1;
      }
      index -= 1;
      parts.push({ type: "table", rows: tableLines.map(splitMarkdownTableRow) });
      continue;
    }

    textBuffer.push(line);
  }
  flushText();

  return (
    <>
      {parts.map((part, index) => {
        if (part.type === "text") {
          return <Streamdown key={`text-${index}`}>{part.content}</Streamdown>;
        }

        const [header = [], ...body] = part.rows;
        return (
          <div key={`table-${index}`} className="my-3 overflow-x-auto rounded-md border border-slate-200 bg-white">
            <table className="min-w-full border-collapse text-left text-sm">
              <thead className="bg-slate-50 text-slate-700">
                <tr>
                  {header.map((cell, cellIndex) => (
                    <th key={cellIndex} className="border-b border-slate-200 px-3 py-2 font-medium">
                      {cell}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {body.map((row, rowIndex) => (
                  <tr key={rowIndex} className="border-t border-slate-100">
                    {header.map((_, cellIndex) => (
                      <td key={cellIndex} className="px-3 py-2 align-top text-slate-700">
                        {row[cellIndex] || ""}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </>
  );
}

export default function BookOnlyQaTest() {
  const [bookId, setBookId] = useState<string>("");
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [visibleStarters, setVisibleStarters] = useState<string[]>([]);
  const [lockedBookId] = useState(() => new URLSearchParams(window.location.search).get("bookId"));
  const [bookIpLockTest, setBookIpLockTest] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);
  const booksQuery = trpc.tutorChat.listBookOnlyQaBooks.useQuery(undefined, {
    staleTime: 30000,
  });
  const askMutation = trpc.tutorChat.askBookOnlyQa.useMutation();

  const books = booksQuery.data ?? [];
  const selectedBook = books.find(book => String(book.id) === bookId);
  const isBookLocked = Boolean(lockedBookId);

  useEffect(() => {
    setBookIpLockTest(localStorage.getItem(BOOK_IP_LOCK_TEST_KEY) === "true");
  }, []);

  useEffect(() => {
    if (!bookId && books.length > 0) {
      if (lockedBookId) {
        setBookId(lockedBookId);
        return;
      }
      const accountingBook = books.find(book => book.title.includes("中級") || book.id === 720001);
      setBookId(String(accountingBook?.id ?? books[0].id));
    }
  }, [bookId, books, lockedBookId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, askMutation.isPending]);

  useEffect(() => {
    setVisibleStarters(pickStarterQuestions(selectedBook));
  }, [bookId, selectedBook]);

  useEffect(() => {
    if (!bookId) return;

    const url = new URL(window.location.href);
    if (url.searchParams.get("bookId") === bookId) return;

    url.searchParams.set("bookId", bookId);
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }, [bookId]);

  const handleAsk = async (overrideQuestion?: string) => {
    const trimmed = (overrideQuestion ?? question).trim();
    if (!bookId || !trimmed || askMutation.isPending) return;

    const userMessage: ChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: trimmed,
    };
    const nextMessages = [...messages, userMessage];
    setMessages(nextMessages);
    setQuestion("");

    try {
      const response = await askMutation.mutateAsync({
        bookId: Number(bookId),
        question: trimmed,
        limit: 5,
        history: messages.slice(-8).map(message => ({
          role: message.role,
          content: buildHistoryContent(message),
        })),
      });

      setMessages([
        ...nextMessages,
        {
          id: `assistant-${Date.now()}`,
          role: "assistant",
          content: response.answer,
          sources: response.sources,
        },
      ]);
    } catch (error) {
      setMessages(messages);
      setQuestion(trimmed);
      toast.error(error instanceof Error ? error.message : "書本限定問答失敗");
    }
  };

  const resetChat = () => {
    setMessages([]);
    setQuestion("");
  };

  if (isBookLocked && bookIpLockTest) {
    return (
      <main className="min-h-screen bg-slate-50 px-4 py-10 text-slate-950">
        <section className="mx-auto max-w-lg rounded-lg border border-amber-200 bg-white p-6 shadow-sm">
          <div className="mb-3 flex items-center gap-2 text-amber-700">
            <ShieldAlert className="h-5 w-5" />
            <h1 className="text-lg font-semibold">IP 限制測試中</h1>
          </div>
          <p className="text-sm leading-6 text-slate-600">
            {selectedBook?.title || "這本書"} 目前模擬為「只允許指定 IP / 公司或教室網路閱讀」，此裝置不在允許名單內。
          </p>
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => { window.location.href = "/"; }}>
              回首頁
            </Button>
            <Button
              type="button"
              onClick={() => {
                localStorage.setItem(BOOK_IP_LOCK_TEST_KEY, "false");
                setBookIpLockTest(false);
              }}
            >
              關閉測試
            </Button>
          </div>
        </section>
      </main>
    );
  }

  const renderSources = (message: ChatMessage) => {
    const sources = message.sources ?? [];
    if (sources.length === 0) {
      return null;
    }

    const pages = Array.from(new Set(sources.map(source => source.page))).sort((a, b) => a - b);

    return (
      <div className="flex flex-wrap items-center gap-2">
        {pages.map(page => (
          <Badge key={page} variant="outline" className="border-slate-200 bg-white text-slate-500">
            第 {page} 頁
          </Badge>
        ))}
      </div>
    );
  };

  return (
    <main className="min-h-full bg-slate-50 text-slate-950">
      <div className="mx-auto flex min-h-screen w-full max-w-5xl flex-col gap-4 px-4 py-5">
        <header className="flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2 text-sm text-blue-700">
              <BookOpen className="h-4 w-4" />
              智能書本限定測試
            </div>
            <h1 className="text-2xl font-semibold tracking-normal">書本限定 AI 對話</h1>
            <p className="mt-1 text-sm text-slate-600">
              直接問書本內容，可以連續追問；回答只會依據目前選定的書。
            </p>
          </div>
          <Badge variant="outline" className="w-fit bg-white">
            測試頁，不影響正式聊天流程
          </Badge>
        </header>

        <section className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
            <label className="grid gap-2 text-sm font-medium text-slate-700">
              測試書本
              {isBookLocked ? (
                <div className="flex min-h-10 items-center rounded-md border border-slate-200 bg-slate-50 px-3 text-sm text-slate-700">
                  {selectedBook ? `${selectedBook.title}（${selectedBook.totalPages || 0} 頁）` : "載入指定書本中..."}
                </div>
              ) : (
                <Select
                  value={bookId}
                  onValueChange={value => {
                    setBookId(value);
                    resetChat();
                  }}
                  disabled={booksQuery.isLoading}
                >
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
              )}
            </label>
            <Button type="button" variant="outline" size="sm" onClick={resetChat} disabled={messages.length === 0 && !question}>
              <Trash2 className="mr-2 h-4 w-4" />
              清空
            </Button>
          </div>
        </section>

        {booksQuery.isError && (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4" />
            書本清單載入失敗：{booksQuery.error.message}
          </div>
        )}

        <section className="flex min-h-[420px] flex-1 flex-col rounded-lg border border-slate-200 bg-white shadow-sm">
          <div className="flex-1 overflow-y-auto p-4">
            {messages.length === 0 ? (
              <div className="flex h-full min-h-[300px] flex-col items-center justify-center gap-4 text-center">
                <div className="rounded-full bg-blue-50 p-4 text-blue-700">
                  <BookOpen className="h-8 w-8" />
                </div>
                <div>
                  <div className="flex items-center justify-center gap-2">
                    <h2 className="text-lg font-semibold">問這本書就好</h2>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 gap-1 px-2 text-xs text-slate-500"
                      onClick={() => setVisibleStarters(pickStarterQuestions(selectedBook))}
                      disabled={askMutation.isPending || !selectedBook?.starterQuestions?.length}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      換一組
                    </Button>
                  </div>
                  <p className="mt-1 text-sm text-slate-500">
                    像平常聊天一樣問，找不到書本依據時會直接說明。
                  </p>
                </div>
                {visibleStarters.length > 0 ? (
                  <div className="flex flex-wrap justify-center gap-2">
                    {visibleStarters.map(item => (
                      <Button key={item} type="button" variant="outline" size="sm" onClick={() => handleAsk(item)} disabled={!bookId || askMutation.isPending}>
                        {item}
                      </Button>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-slate-400">這本書尚未建立建議問題，可直接輸入想問的標題或專有名詞。</p>
                )}
              </div>
            ) : (
              <div className="grid gap-4">
                {messages.map(message => (
                  <article
                    key={message.id}
                    className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={`max-w-[88%] rounded-lg px-4 py-3 text-sm ${
                        message.role === "user"
                          ? "bg-blue-600 text-white"
                          : "border border-slate-200 bg-slate-50 text-slate-900"
                      }`}
                    >
                      {message.role === "assistant" ? (
                        <div className="prose prose-slate max-w-none text-sm leading-6 prose-p:my-1 prose-ol:my-1.5 prose-ol:pl-5 prose-ul:my-1.5 prose-ul:pl-5 prose-li:my-0 prose-li:pl-0 prose-li:leading-6 prose-li:[&>p]:my-0 prose-strong:text-slate-900">
                          {renderAssistantContent(message.content)}
                        </div>
                      ) : (
                        <div className="whitespace-pre-wrap">{message.content}</div>
                      )}

                      {message.role === "assistant" && message.sources && message.sources.length > 0 && (
                        <div className="mt-2">
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                            <span>來源</span>
                            {renderSources(message)}
                          </div>
                        </div>
                      )}
                    </div>
                  </article>
                ))}
                {askMutation.isPending && (
                  <article className="flex justify-start">
                    <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-500">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      正在查書本並回答...
                    </div>
                  </article>
                )}
                <div ref={endRef} />
              </div>
            )}
          </div>

          <div className="border-t border-slate-200 p-4">
            <div className="grid gap-2">
              <Textarea
                value={question}
                onChange={event => setQuestion(event.target.value)}
                onKeyDown={event => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    handleAsk();
                  }
                }}
                className="min-h-20 resize-none bg-white"
                placeholder="像聊天一樣追問這本書，例如：那這個觀念和前面差在哪？"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-500">Enter 送出，Shift + Enter 換行。回答只會根據這本書的可搜尋文字。</p>
                <Button type="button" onClick={() => handleAsk()} disabled={!bookId || !question.trim() || askMutation.isPending}>
                  {askMutation.isPending ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="mr-2 h-4 w-4" />
                  )}
                  送出
                </Button>
              </div>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
