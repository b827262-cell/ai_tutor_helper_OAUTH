import { useState } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { ArrowLeft, BookOpen, CheckCircle, Clock, TrendingUp, Award } from "lucide-react";

export default function LearningProgress() {
  const [, setLocation] = useLocation();
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null);
  
  // 獲取類科列表
  const { data: categoriesData } = trpc.knowledgeLearning.listCategories.useQuery();
  const categories = categoriesData?.categories || [];
  
  // 獲取學習進度（如果有選擇類科）
  const { data: progressData } = trpc.knowledgeLearning.getLearningProgress.useQuery(
    { categoryId: selectedCategoryId! },
    { enabled: selectedCategoryId !== null }
  );
  
  const progress = progressData?.progress || [];
  const stats = progressData?.stats || {
    totalChaptersCompleted: 0,
    totalQuizzesTaken: 0,
    averageQuizScore: 0,
    totalStudyTimeMinutes: 0,
  };
  
  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-purple-50">
      {/* 頂部導航 */}
      <div className="bg-white border-b sticky top-0 z-10">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center gap-4">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setLocation("/student/knowledge-learning")}
            >
              <ArrowLeft className="h-4 w-4 mr-2" />
              返回智能專區
            </Button>
            <div className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5 text-blue-600" />
              <h1 className="text-lg font-semibold">學習記錄</h1>
            </div>
          </div>
        </div>
      </div>
      
      {/* 主要內容 */}
      <div className="container mx-auto px-4 py-8 max-w-6xl">
        {/* 類科選擇 */}
        <Card className="mb-6">
          <CardHeader>
            <CardTitle>選擇類科</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {categories.map((category) => (
                <Button
                  key={category.id}
                  variant={selectedCategoryId === category.id ? "default" : "outline"}
                  className="h-auto py-4"
                  onClick={() => setSelectedCategoryId(category.id)}
                >
                  <div className="text-center">
                    <div className="font-semibold">{category.displayName || category.name}</div>
                    {category.documentCount > 0 && (
                      <div className="text-xs mt-1 opacity-75">
                        {category.documentCount} 份文檔
                      </div>
                    )}
                  </div>
                </Button>
              ))}
            </div>
          </CardContent>
        </Card>
        
        {/* 學習統計 */}
        {selectedCategoryId && (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
              <Card>
                <CardContent className="pt-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm text-gray-600">已完成章節</p>
                      <p className="text-2xl font-bold text-blue-600">{stats.totalChaptersCompleted}</p>
                    </div>
                    <CheckCircle className="h-8 w-8 text-blue-600" />
                  </div>
                </CardContent>
              </Card>
              
              <Card>
                <CardContent className="pt-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm text-gray-600">測驗次數</p>
                      <p className="text-2xl font-bold text-green-600">{stats.totalQuizzesTaken}</p>
                    </div>
                    <Award className="h-8 w-8 text-green-600" />
                  </div>
                </CardContent>
              </Card>
              
              <Card>
                <CardContent className="pt-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm text-gray-600">平均分數</p>
                      <p className="text-2xl font-bold text-purple-600">
                        {stats.averageQuizScore > 0 ? Math.round(stats.averageQuizScore) : 0}
                      </p>
                    </div>
                    <TrendingUp className="h-8 w-8 text-purple-600" />
                  </div>
                </CardContent>
              </Card>
              
              <Card>
                <CardContent className="pt-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm text-gray-600">學習時長</p>
                      <p className="text-2xl font-bold text-orange-600">
                        {Math.round(stats.totalStudyTimeMinutes)} 分鐘
                      </p>
                    </div>
                    <Clock className="h-8 w-8 text-orange-600" />
                  </div>
                </CardContent>
              </Card>
            </div>
            
            {/* 章節學習記錄 */}
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle>全部學習記錄 (共 {progress.length} 筆)</CardTitle>
                  {progress.length > 0 && (
                    <div className="text-sm text-gray-600">
                      按最近更新時間排序
                    </div>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                {progress.length === 0 ? (
                  <div className="text-center py-12 text-gray-500">
                    <BookOpen className="h-12 w-12 mx-auto mb-4 opacity-50" />
                    <p>尚無學習記錄，開始學習吧！</p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {progress.map((record) => (
                      <div
                        key={record.id}
                        className="flex items-center justify-between p-4 border rounded-lg hover:bg-gray-50 transition-colors"
                      >
                        <div className="flex items-center gap-4 flex-1">
                          <div className={`w-10 h-10 rounded-full flex items-center justify-center ${
                            record.status === "completed" ? "bg-green-100" :
                            record.status === "in_progress" ? "bg-blue-100" :
                            "bg-gray-100"
                          }`}>
                            {record.status === "completed" ? (
                              <CheckCircle className="h-5 w-5 text-green-600" />
                            ) : record.status === "in_progress" ? (
                              <Clock className="h-5 w-5 text-blue-600" />
                            ) : (
                              <BookOpen className="h-5 w-5 text-gray-600" />
                            )}
                          </div>
                          
                          <div className="flex-1">
                            <h3 className="font-semibold">{record.chapterTitle}</h3>
                            <div className="flex items-center gap-4 mt-1 text-sm text-gray-600">
                              <span>
                                狀態：
                                {record.status === "completed" ? "已完成" :
                                 record.status === "in_progress" ? "學習中" :
                                 "未開始"}
                              </span>
                              {record.lastQuizScore !== null && (
                                <span>最近測驗：{record.lastQuizScore} 分</span>
                              )}
                              {record.quizAttempts > 0 && (
                                <span>測驗次數：{record.quizAttempts} 次</span>
                              )}
                            </div>
                          </div>
                        </div>
                        
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setLocation(`/student/knowledge-learning/chapter/${selectedCategoryId}/${record.chapterIndex}/${encodeURIComponent(record.chapterTitle)}`)}
                        >
                          {record.status === "completed" ? "複習" : "繼續學習"}
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </>
        )}
        
        {!selectedCategoryId && (
          <Card>
            <CardContent className="py-12">
              <div className="text-center text-gray-500">
                <TrendingUp className="h-12 w-12 mx-auto mb-4 opacity-50" />
                <p>請先選擇一個類科查看學習記錄</p>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
