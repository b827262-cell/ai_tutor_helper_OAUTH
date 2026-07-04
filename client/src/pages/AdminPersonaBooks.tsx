import { useState, useEffect, useMemo } from "react";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Loader2, BookOpen, Save, Filter, CheckSquare, Square, Settings2, Eye, EyeOff } from "lucide-react";
import { Switch } from "@/components/ui/switch";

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
  const { data: books = [], isLoading: booksLoading } = trpc.personaBookBinding.getAvailableBooks.useQuery();
  const { data: bindings = [], isLoading: bindingsLoading, refetch: refetchBindings } = trpc.personaBookBinding.getBindings.useQuery();
  const { data: settingsData = [], isLoading: settingsLoading, refetch: refetchSettings } = trpc.personaBookBinding.getPersonaSettings.useQuery();
  const { data: visibilityData, refetch: refetchVisibility } = trpc.personaBookBinding.getPersonaVisibility.useQuery();
  // 本地 visibility state（用於樂觀更新）
  const [localVisibility, setLocalVisibility] = useState<Record<string, boolean>>({});
  useEffect(() => {
    if (visibilityData) setLocalVisibility(visibilityData);
  }, [visibilityData]);
  const setVisibilityMutation = trpc.personaBookBinding.setPersonaVisibility.useMutation({
    onSuccess: () => { refetchVisibility(); toast.success('助教顯示設定已更新'); },
    onError: (err) => toast.error('儲存失敗：' + err.message),
  });
  const handleToggleVisibility = (style: string, visible: boolean) => {
    const next = { ...localVisibility, [style]: visible };
    setLocalVisibility(next);
    setVisibilityMutation.mutate({ visibility: next });
  };

  const [selections, setSelections] = useState<Record<ChatStyle, number[]>>({
    brother_kind: [], brother_strict: [], brother_funny: [],
    sister_kind: [], sister_strict: [], sister_funny: [],
  });
  const [personaTitles, setPersonaTitles] = useState<Record<ChatStyle, string>>({
    brother_kind: '', brother_strict: '', brother_funny: '',
    sister_kind: '', sister_strict: '', sister_funny: '',
  });
  const [personaSpecialties, setPersonaSpecialties] = useState<Record<ChatStyle, string>>({
    brother_kind: '', brother_strict: '', brother_funny: '',
    sister_kind: '', sister_strict: '', sister_funny: '',
  });
  const [personaShowLinkedBooks, setPersonaShowLinkedBooks] = useState<Record<ChatStyle, boolean>>({
    brother_kind: false, brother_strict: false, brother_funny: false,
    sister_kind: false, sister_strict: false, sister_funny: false,
  });
  const [savingStyle, setSavingStyle] = useState<ChatStyle | null>(null);
  const [savingSettings, setSavingSettings] = useState<ChatStyle | null>(null);
  const [filterCategory, setFilterCategory] = useState<string>('全部');
  const [filterAuthor, setFilterAuthor] = useState<string>('全部');
  const [activePersona, setActivePersona] = useState<ChatStyle>('brother_kind');

  // 初始化書本勾選
  useEffect(() => {
    if (bindings.length === 0) return;
    const newSelections: Record<ChatStyle, number[]> = {
      brother_kind: [], brother_strict: [], brother_funny: [],
      sister_kind: [], sister_strict: [], sister_funny: [],
    };
    for (const b of bindings) {
      const style = b.chatStyle as ChatStyle;
      if (newSelections[style]) newSelections[style].push(b.bookId);
    }
    setSelections(newSelections);
  }, [bindings]);

  // 初始化助教設定
  useEffect(() => {
    if (settingsData.length === 0) return;
    const newTitles = { ...personaTitles };
    const newSpecialties = { ...personaSpecialties };
    const newShowLinkedBooks = { ...personaShowLinkedBooks };
    for (const s of settingsData) {
      const style = s.chatStyle as ChatStyle;
      if (style in newTitles) {
        newTitles[style] = s.title ?? '';
        newSpecialties[style] = s.specialty ?? '';
        newShowLinkedBooks[style] = !!(s as any).showLinkedBooks;
      }
    }
    setPersonaTitles(newTitles);
    setPersonaSpecialties(newSpecialties);
    setPersonaShowLinkedBooks(newShowLinkedBooks);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsData]);

  const categories = useMemo(() => {
    const cats = Array.from(new Set(books.map(b => b.category).filter(Boolean))) as string[];
    return ['全部', ...cats.sort()];
  }, [books]);

  const authors = useMemo(() => {
    const auths = Array.from(new Set(books.map(b => b.author).filter(Boolean))) as string[];
    return ['全部', ...auths.sort()];
  }, [books]);

  const filteredBooks = useMemo(() => {
    return books.filter(b => {
      const catOk = filterCategory === '全部' || b.category === filterCategory;
      const authOk = filterAuthor === '全部' || b.author === filterAuthor;
      return catOk && authOk;
    });
  }, [books, filterCategory, filterAuthor]);

  const setBindingsMutation = trpc.personaBookBinding.setBindings.useMutation({
    onSuccess: () => { refetchBindings(); toast.success("書本綁定已更新"); },
    onError: (err) => { toast.error("儲存失敗：" + err.message); },
    onSettled: () => setSavingStyle(null),
  });

  const setPersonaSettingMutation = trpc.personaBookBinding.setPersonaSetting.useMutation({
    onSuccess: () => { refetchSettings(); toast.success("助教設定已更新"); },
    onError: (err) => { toast.error("儲存失敗：" + err.message); },
    onSettled: () => setSavingSettings(null),
  });

  const setShowLinkedBooksMutation = trpc.personaBookBinding.setPersonaShowLinkedBooks.useMutation({
    onSuccess: () => { refetchSettings(); toast.success("公開書名設定已更新"); },
    onError: (err) => { toast.error("儲存失敗：" + err.message); },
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

  const handleSelectAll = (style: ChatStyle) => {
    const filteredIds = filteredBooks.map(b => b.id);
    setSelections(prev => {
      const current = prev[style] ?? [];
      const allSelected = filteredIds.every(id => current.includes(id));
      if (allSelected) {
        return { ...prev, [style]: current.filter(id => !filteredIds.includes(id)) };
      } else {
        const merged = Array.from(new Set([...current, ...filteredIds]));
        return { ...prev, [style]: merged };
      }
    });
  };

  const handleSaveBindings = (style: ChatStyle) => {
    setSavingStyle(style);
    setBindingsMutation.mutate({ chatStyle: style, bookIds: selections[style] ?? [] });
  };

  const handleSaveSettings = (style: ChatStyle) => {
    setSavingSettings(style);
    setPersonaSettingMutation.mutate({
      chatStyle: style,
      title: personaTitles[style] || undefined,
      specialty: personaSpecialties[style] || undefined,
    });
  };

  const isLoading = booksLoading || bindingsLoading || settingsLoading;
  const activePersonaInfo = PERSONAS.find(p => p.key === activePersona)!;
  const selectedCount = (selections[activePersona] ?? []).length;
  const filteredIds = filteredBooks.map(b => b.id);
  const allFilteredSelected = filteredIds.length > 0 && filteredIds.every(id => (selections[activePersona] ?? []).includes(id));

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <BookOpen className="w-6 h-6 text-blue-600" />
          AI 助教書本綁定管理
        </h1>
        <p className="text-muted-foreground mt-1">
          為每位 AI 助教設定抬頭、擅長科目，並勾選可搜尋的書本。
        </p>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div className="flex gap-4">
          {/* 左側：助教選擇 */}
          <div className="w-52 flex-shrink-0 space-y-2">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide px-1 mb-3">選擇助教</p>
            {PERSONAS.map(persona => {
              const style = persona.key as ChatStyle;
              const count = (selections[style] ?? []).length;
              const isActive = activePersona === style;
              const titleText = personaTitles[style];
              const isVisible = localVisibility[style] !== false;
              return (
                <div key={style} className={`rounded-lg border-2 transition-all ${
                  isActive ? 'border-blue-500 bg-blue-50 shadow-sm' : `${persona.color} hover:border-blue-300`
                } ${!isVisible ? 'opacity-50' : ''}`}>
                  <button
                    onClick={() => setActivePersona(style)}
                    className="w-full text-left px-3 py-2 rounded-lg"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-lg">{persona.icon}</span>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium truncate">{persona.label}</div>
                        {titleText ? (
                          <div className="text-xs text-blue-600 truncate">{titleText}</div>
                        ) : (
                          <div className="text-xs text-muted-foreground">{count} 本書</div>
                        )}
                      </div>
                    </div>
                  </button>
                  {/* 顯示開關 */}
                  <div className="flex items-center justify-between px-3 pb-2 pt-0">
                    <span className="text-xs text-muted-foreground flex items-center gap-1">
                      {isVisible ? <Eye className="w-3 h-3 text-green-500" /> : <EyeOff className="w-3 h-3 text-gray-400" />}
                      {isVisible ? '顯示中' : '已隱藏'}
                    </span>
                    <Switch
                      checked={isVisible}
                      onCheckedChange={(v) => handleToggleVisibility(style, v)}
                      className="scale-75"
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* 右側：設定區 */}
          <div className="flex-1 min-w-0 space-y-3">
            {/* 助教描述設定卡 */}
            <Card className={`border-2 ${activePersonaInfo.color}`}>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Settings2 className="w-4 h-4" />
                  {activePersonaInfo.icon} {activePersonaInfo.label} — 助教設定
                </CardTitle>
                <CardDescription>設定此助教的抬頭與擅長科目描述，學生選擇助教時可看到</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 gap-3">
                  <div>
                    <Label className="text-xs font-medium">助教抬頭</Label>
                    <Input
                      placeholder="例如：中級會計專家、刑法達人"
                      value={personaTitles[activePersona]}
                      onChange={e => setPersonaTitles(prev => ({ ...prev, [activePersona]: e.target.value }))}
                      className="mt-1 h-8 text-sm"
                    />
                  </div>
                  <div>
                    <Label className="text-xs font-medium">擅長科目描述</Label>
                    <Textarea
                      placeholder="例如：專精中級會計學、成本管理會計，熟悉國考命題趨勢"
                      value={personaSpecialties[activePersona]}
                      onChange={e => setPersonaSpecialties(prev => ({ ...prev, [activePersona]: e.target.value }))}
                      className="mt-1 text-sm resize-none"
                      rows={2}
                    />
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="w-full"
                    onClick={() => handleSaveSettings(activePersona)}
                    disabled={savingSettings === activePersona}
                  >
                    {savingSettings === activePersona ? (
                      <><Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />儲存中...</>
                    ) : (
                      <><Save className="w-3.5 h-3.5 mr-1" />儲存助教設定</>
                    )}
                  </Button>
                  {/* 公開關聯書名開關 */}
                  <div className="flex items-center justify-between py-2 px-1 border-t border-border mt-1">
                    <div>
                      <p className="text-xs font-medium text-muted-foreground">📚 公開關聯書名</p>
                      <p className="text-xs text-gray-400">開啟後，學生首頁可看到此助教關聯的書本列表</p>
                    </div>
                    <Switch
                      checked={!!personaShowLinkedBooks[activePersona]}
                      onCheckedChange={(checked) => {
                        setPersonaShowLinkedBooks(prev => ({ ...prev, [activePersona]: checked }));
                        setShowLinkedBooksMutation.mutate({ chatStyle: activePersona, showLinkedBooks: checked });
                      }}
                    />
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* 書本綁定卡 */}
            <Card className={`border-2 ${activePersonaInfo.color}`}>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center justify-between text-base">
                  <span className="flex items-center gap-2">
                    <BookOpen className="w-4 h-4" />
                    書本綁定
                  </span>
                  <div className="flex items-center gap-2">
                    <Badge variant={selectedCount > 0 ? "default" : "secondary"}>
                      已綁定 {selectedCount} 本
                    </Badge>
                    <Button
                      size="sm"
                      onClick={() => handleSaveBindings(activePersona)}
                      disabled={savingStyle === activePersona}
                    >
                      {savingStyle === activePersona ? (
                        <><Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />儲存中...</>
                      ) : (
                        <><Save className="w-3.5 h-3.5 mr-1" />儲存綁定</>
                      )}
                    </Button>
                  </div>
                </CardTitle>
                <CardDescription>勾選此助教可搜尋的書本</CardDescription>
              </CardHeader>
              <CardContent>
                {/* 篩選列 */}
                <div className="flex flex-wrap items-center gap-2 mb-3 p-2 bg-muted/30 rounded-lg">
                  <Filter className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                  <div className="flex items-center gap-1">
                    <span className="text-xs text-muted-foreground">類科：</span>
                    <select
                      value={filterCategory}
                      onChange={e => setFilterCategory(e.target.value)}
                      className="text-xs border rounded px-1.5 py-0.5 bg-background"
                    >
                      {categories.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-xs text-muted-foreground">老師：</span>
                    <select
                      value={filterAuthor}
                      onChange={e => setFilterAuthor(e.target.value)}
                      className="text-xs border rounded px-1.5 py-0.5 bg-background"
                    >
                      {authors.map(a => <option key={a} value={a}>{a}</option>)}
                    </select>
                  </div>
                  <button
                    onClick={() => handleSelectAll(activePersona)}
                    className="ml-auto flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 font-medium"
                  >
                    {allFilteredSelected
                      ? <><Square className="w-3.5 h-3.5" />取消全選</>
                      : <><CheckSquare className="w-3.5 h-3.5" />一鍵全選</>
                    }
                    <span className="text-muted-foreground">
                      {filterCategory !== '全部' || filterAuthor !== '全部'
                        ? `（篩選 ${filteredBooks.length} 本）`
                        : `（全 ${filteredBooks.length} 本）`
                      }
                    </span>
                  </button>
                </div>

                {/* 書本列表 */}
                <div className="space-y-1 max-h-72 overflow-y-auto pr-1">
                  {filteredBooks.length === 0 ? (
                    <p className="text-sm text-muted-foreground py-4 text-center">沒有符合條件的書本</p>
                  ) : (
                    filteredBooks.map(book => (
                      <label
                        key={book.id}
                        className="flex items-center gap-2 cursor-pointer hover:bg-white/60 rounded px-2 py-1.5"
                      >
                        <Checkbox
                          checked={(selections[activePersona] ?? []).includes(book.id)}
                          onCheckedChange={() => handleToggleBook(activePersona, book.id)}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-medium truncate">{book.title}</div>
                          <div className="text-xs text-muted-foreground flex gap-2">
                            {book.category && <span>{book.category}</span>}
                            {book.author && <span>· {book.author}</span>}
                          </div>
                        </div>
                      </label>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
