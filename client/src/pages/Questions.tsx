import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";
import { ArrowLeft, FileText, Loader2, Upload } from "lucide-react";
import { Link } from "wouter";
import { formatDistanceToNow } from "date-fns";
import { zhTW } from "date-fns/locale";

export default function Questions() {
  const { user } = useAuth();

  const questionsQuery = trpc.question.list.useQuery({ limit: 50 });

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p>請先登入</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="container py-4">
          <div className="flex items-center justify-between">
            <Link href="/">
              <Button variant="ghost" size="sm">
                <ArrowLeft className="w-4 h-4 mr-2" />
                返回首頁
              </Button>
            </Link>
            <Link href="/upload">
              <Button size="sm">
                <Upload className="w-4 h-4 mr-2" />
                上傳新題目
              </Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="container py-8">
        <div className="mb-6">
          <h1 className="text-3xl font-bold mb-2">題目歷史</h1>
          <p className="text-muted-foreground">查看所有已上傳的題目和解答記錄</p>
        </div>

        {questionsQuery.isLoading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
          </div>
        ) : questionsQuery.data && questionsQuery.data.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {questionsQuery.data.map((question) => (
              <Link key={question.id} href={`/question/${question.id}`}>
                <Card className="hover:border-primary transition-colors cursor-pointer h-full">
                  <CardHeader>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <CardTitle className="text-base truncate">{question.title || question.fileName}</CardTitle>
                        <CardDescription className="text-xs mt-1">
                          {formatDistanceToNow(new Date(question.createdAt), {
                            addSuffix: true,
                            locale: zhTW,
                          })}
                        </CardDescription>
                      </div>
                      <FileText className="w-5 h-5 text-muted-foreground flex-shrink-0" />
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-2">
                      {question.content && (
                        <p className="text-sm text-muted-foreground line-clamp-3">{question.content}</p>
                      )}
                      <div className="flex flex-wrap gap-2">
                        {question.subject && (
                          <span className="text-xs px-2 py-1 bg-primary/10 text-primary rounded">
                            {question.subject}
                          </span>
                        )}
                        {question.difficulty && (
                          <span
                            className={`text-xs px-2 py-1 rounded ${
                              question.difficulty === "easy"
                                ? "bg-green-500/10 text-green-500"
                                : question.difficulty === "medium"
                                ? "bg-yellow-500/10 text-yellow-500"
                                : "bg-red-500/10 text-red-500"
                            }`}
                          >
                            {question.difficulty === "easy"
                              ? "簡單"
                              : question.difficulty === "medium"
                              ? "中等"
                              : "困難"}
                          </span>
                        )}
                        {question.isMultiQuestion === 1 && (
                          <span className="text-xs px-2 py-1 bg-accent/10 text-accent rounded">多題</span>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        ) : (
          <Card>
            <CardContent className="py-12 text-center">
              <FileText className="w-16 h-16 text-muted-foreground mx-auto mb-4" />
              <h3 className="text-lg font-semibold mb-2">還沒有題目</h3>
              <p className="text-muted-foreground mb-6">上傳第一個題目開始使用AI課輔助教</p>
              <Link href="/upload">
                <Button>
                  <Upload className="w-4 h-4 mr-2" />
                  上傳題目
                </Button>
              </Link>
            </CardContent>
          </Card>
        )}
      </main>
    </div>
  );
}
