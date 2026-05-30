import { useState, useEffect } from "react";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Loader2, BookOpen, Save } from "lucide-react";

const PERSONAS = [
  { key: 'brother_kind',   label: '親切學長', icon: '🧑‍🎓', color: 'bg-blue-50 border-blue-200' },
  { key: 'brother_strict', label: '嚴格學長', icon: '👨‍💼', color: 'bg-gray-50 border-gray-200' },
  { key: 'brother_funny',  label: '幽默學長', icon: '😄',   color: 'bg-yellow-50 border-yellow-200' },
  { key: 'sister_kind',    label: '親切學姊', icon: '👩‍🎓', color: 'bg-pink-50 border-pink-200' },
  { key: 'sister_strict',  label: '嚴格學姊', icon: '👩‍💼', color: 'bg-purple-50 border-purple-200' },
  { key: 'sister_funny',   label: '幽默學姊', icon: '😊',   color: 'bg-orange-50 border-orange-200' },
] as const;

type ChatStyle = typeof PERSONAS[number]['key'];

export default function AdminPersonaBooks() {
  // 取得所有書本
  const { data: books = [], isLoading: booksLoading } = trpc.personaBookBinding.getAvailableBooks.useQuery();
  // 取得目前綁定
  const { data: bindings = [], isLoading: bindingsLoading, refetch } = trpc.personaBookBinding.getBindings.useQuery();

  // 每個助教目前勾選的 bookIds
  const [selections, setSelections] = useState<Record<ChatStyle, number[]>>({
    brother_kind: [], brother_strict: [], brother_funny: [],
    sister_kind: [], sister_strict: [], sister_funny: [],
  });
  const [savingStyle, setSavingStyle] = useState<ChatStyle | null>(null);

  // 初始化勾選狀態
  useEffect(() => {
    if (bindings.length === 0) return;
    const newSelections: Record<ChatStyle, number[]> = {
      brother_kind: [], brother_strict: [], brother_funny: [],
      sister_kind: [], sister_strict: [], sister_funny: [],
    };
    for (const b of bindings) {
      const style = b.chatStyle as ChatStyle;
      if (newSelections[style]) {
        newSelections[style].push(b.bookId);
      }
    }
    setSelections(newSelections);
  }, [bindings]);

  const setBindingsMutation = trpc.personaBookBinding.setBindings.useMutation({
    onSuccess: () => {
      refetch();
      toast.success("書本綁定已更新");
    },
    onError: (err) => {
      toast.error("儲存失敗：" + err.message);
    },
    onSettled: () => setSavingStyle(null),
  });

  const handleToggleBook = (style: ChatStyle, bookId: number) => {
    setSelections(prev => {
      const current = prev[style] ?? [];
      const next = current.includes(bookId)
        ? current.filter(id => id !== bookId)
        : [...current, bookId];
      return { ...prev, [style]: next };
    });
  };

  const handleSave = (style: ChatStyle) => {
    setSavingStyle(style);
    setBindingsMutation.mutate({ chatStyle: style, bookIds: selections[style] ?? [] });
  };

  const isLoading = booksLoading || bindingsLoading;

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <BookOpen className="w-6 h-6 text-blue-600" />
          AI 助教書本綁定管理
        </h1>
        <p className="text-muted-foreground mt-1">
          為每位 AI 助教角色勾選書本，學生對話時 AI 會自動搜尋這些書本的 MD 建庫內容來回答問題。
        </p>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {PERSONAS.map(persona => {
            const style = persona.key as ChatStyle;
            const selectedCount = (selections[style] ?? []).length;
            const isSaving = savingStyle === style;

            return (
              <Card key={style} className={`border-2 ${persona.color}`}>
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center justify-between text-base">
                    <span className="flex items-center gap-2">
                      <span className="text-xl">{persona.icon}</span>
                      {persona.label}
                    </span>
                    <Badge variant={selectedCount > 0 ? "default" : "secondary"}>
                      已綁定 {selectedCount} 本
                    </Badge>
                  </CardTitle>
                  <CardDescription>勾選此助教可搜尋的書本</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {books.length === 0 ? (
                      <p className="text-sm text-muted-foreground">目前沒有書本</p>
                    ) : (
                      books.map(book => (
                        <label
                          key={book.id}
                          className="flex items-center gap-2 cursor-pointer hover:bg-white/60 rounded px-2 py-1"
                        >
                          <Checkbox
                            checked={(selections[style] ?? []).includes(book.id)}
                            onCheckedChange={() => handleToggleBook(style, book.id)}
                          />
                          <span className="text-sm">{book.title}</span>
                        </label>
                      ))
                    )}
                  </div>
                  <Button
                    size="sm"
                    className="mt-3 w-full"
                    onClick={() => handleSave(style)}
                    disabled={isSaving}
                  >
                    {isSaving ? (
                      <><Loader2 className="w-4 h-4 mr-1 animate-spin" />儲存中...</>
                    ) : (
                      <><Save className="w-4 h-4 mr-1" />儲存綁定</>
                    )}
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
