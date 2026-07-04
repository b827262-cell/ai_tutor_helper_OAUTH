; ================================================================
; AI 課輔助教系統 - NSIS 安裝腳本
; ================================================================
; 版本: 1.0.0
; 說明: 用於建立專業的 Windows 安裝程式
; ================================================================

; 應用程式基本資訊
!define APP_NAME "AI課輔助教"
!define APP_VERSION "1.0.0"
!define APP_PUBLISHER "iBrain智匯"
!define APP_EXE "AI課輔助教.exe"
!define APP_DESCRIPTION "AI 課輔助教系統 - 本地離線 OCR 處理工具"
!define APP_WEBSITE "https://github.com/iamflashon/ai_tutor_helper"

; 包含現代 UI 和其他必要模組
!include "MUI2.nsh"
!include "FileFunc.nsh"

; ================================================================
; 一般設定
; ================================================================

; 安裝程式名稱和輸出檔案
Name "${APP_NAME} ${APP_VERSION}"
OutFile "AI課輔助教_Setup_v${APP_VERSION}.exe"

; 預設安裝目錄
InstallDir "$PROGRAMFILES\${APP_NAME}"

; 從登錄檔讀取上次安裝路徑
InstallDirRegKey HKLM "Software\${APP_NAME}" "Install_Dir"

; 請求管理員權限
RequestExecutionLevel admin

; 壓縮設定（使用 LZMA 獲得最佳壓縮率）
SetCompressor /SOLID lzma

; 顯示安裝詳細資訊
ShowInstDetails show
ShowUnInstDetails show

; ================================================================
; 介面設定
; ================================================================

; 現代 UI 設定
!define MUI_ABORTWARNING
!define MUI_WELCOMEFINISHPAGE_BITMAP "installer_banner.bmp"  ; 可選：164x314 像素
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "installer_banner.bmp"

; 完成頁面設定
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APP_EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "立即啟動 ${APP_NAME}"
!define MUI_FINISHPAGE_SHOWREADME "$INSTDIR\QUICK_START.md"
!define MUI_FINISHPAGE_SHOWREADME_TEXT "查看快速開始指南"

; ================================================================
; 安裝程式頁面
; ================================================================

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_LICENSE "LICENSE"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

; ================================================================
; 解除安裝程式頁面
; ================================================================

!insertmacro MUI_UNPAGE_WELCOME
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_UNPAGE_FINISH

; ================================================================
; 語言設定
; ================================================================

!insertmacro MUI_LANGUAGE "TradChinese"

; ================================================================
; 安裝程式主要區段
; ================================================================

Section "主程式" SEC01
    SectionIn RO  ; 此區段為必要，無法取消勾選
    
    ; 設定輸出路徑
    SetOutPath "$INSTDIR"
    
    ; 複製主程式
    DetailPrint "正在安裝主程式..."
    File "dist\${APP_EXE}"
    
    ; 複製文件檔案
    DetailPrint "正在安裝文件檔案..."
    File /oname=README.txt "README.md"
    File /oname=LICENSE.txt "LICENSE"
    File /oname=快速開始.txt "QUICK_START.md"
    File /oname=批次處理指南.txt "BATCH_PROCESSING_GUIDE.md"
    File /oname=打包指南.txt "PACKAGING_GUIDE.md"
    
    ; 建立 output 目錄
    DetailPrint "正在建立輸出目錄..."
    CreateDirectory "$INSTDIR\output"
    
    ; 建立開始選單捷徑
    DetailPrint "正在建立開始選單捷徑..."
    CreateDirectory "$SMPROGRAMS\${APP_NAME}"
    CreateShortCut "$SMPROGRAMS\${APP_NAME}\${APP_NAME}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\${APP_EXE}" 0
    CreateShortCut "$SMPROGRAMS\${APP_NAME}\快速開始.lnk" "$INSTDIR\快速開始.txt"
    CreateShortCut "$SMPROGRAMS\${APP_NAME}\批次處理指南.lnk" "$INSTDIR\批次處理指南.txt"
    CreateShortCut "$SMPROGRAMS\${APP_NAME}\輸出目錄.lnk" "$INSTDIR\output"
    CreateShortCut "$SMPROGRAMS\${APP_NAME}\解除安裝.lnk" "$INSTDIR\Uninstall.exe"
    
    ; 建立桌面捷徑
    DetailPrint "正在建立桌面捷徑..."
    CreateShortCut "$DESKTOP\${APP_NAME}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\${APP_EXE}" 0
    
    ; 寫入登錄檔
    DetailPrint "正在寫入登錄檔..."
    WriteRegStr HKLM "Software\${APP_NAME}" "Install_Dir" "$INSTDIR"
    WriteRegStr HKLM "Software\${APP_NAME}" "Version" "${APP_VERSION}"
    
    ; 寫入解除安裝資訊
    WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_NAME}" "DisplayName" "${APP_NAME}"
    WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_NAME}" "DisplayVersion" "${APP_VERSION}"
    WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_NAME}" "Publisher" "${APP_PUBLISHER}"
    WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_NAME}" "URLInfoAbout" "${APP_WEBSITE}"
    WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_NAME}" "DisplayIcon" "$INSTDIR\${APP_EXE}"
    WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_NAME}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
    WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_NAME}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
    WriteRegDWORD HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_NAME}" "NoModify" 1
    WriteRegDWORD HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_NAME}" "NoRepair" 1
    
    ; 計算並寫入安裝大小
    ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
    IntFmt $0 "0x%08X" $0
    WriteRegDWORD HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_NAME}" "EstimatedSize" "$0"
    
    ; 建立解除安裝程式
    DetailPrint "正在建立解除安裝程式..."
    WriteUninstaller "$INSTDIR\Uninstall.exe"
    
    DetailPrint "安裝完成！"
SectionEnd

; ================================================================
; 區段描述
; ================================================================

!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
    !insertmacro MUI_DESCRIPTION_TEXT ${SEC01} "安裝 ${APP_NAME} 主程式和相關文件"
!insertmacro MUI_FUNCTION_DESCRIPTION_END

; ================================================================
; 解除安裝程式
; ================================================================

Section "Uninstall"
    ; 刪除主程式
    DetailPrint "正在刪除主程式..."
    Delete "$INSTDIR\${APP_EXE}"
    
    ; 刪除文件檔案
    DetailPrint "正在刪除文件檔案..."
    Delete "$INSTDIR\README.txt"
    Delete "$INSTDIR\LICENSE.txt"
    Delete "$INSTDIR\快速開始.txt"
    Delete "$INSTDIR\批次處理指南.txt"
    Delete "$INSTDIR\打包指南.txt"
    
    ; 刪除解除安裝程式
    Delete "$INSTDIR\Uninstall.exe"
    
    ; 詢問是否刪除輸出目錄
    MessageBox MB_YESNO|MB_ICONQUESTION "是否刪除輸出目錄及其內容？$\n$\n路徑: $INSTDIR\output" IDNO skip_output_delete
    RMDir /r "$INSTDIR\output"
    skip_output_delete:
    
    ; 刪除桌面捷徑
    DetailPrint "正在刪除桌面捷徑..."
    Delete "$DESKTOP\${APP_NAME}.lnk"
    
    ; 刪除開始選單捷徑
    DetailPrint "正在刪除開始選單捷徑..."
    Delete "$SMPROGRAMS\${APP_NAME}\${APP_NAME}.lnk"
    Delete "$SMPROGRAMS\${APP_NAME}\快速開始.lnk"
    Delete "$SMPROGRAMS\${APP_NAME}\批次處理指南.lnk"
    Delete "$SMPROGRAMS\${APP_NAME}\輸出目錄.lnk"
    Delete "$SMPROGRAMS\${APP_NAME}\解除安裝.lnk"
    RMDir "$SMPROGRAMS\${APP_NAME}"
    
    ; 刪除登錄檔
    DetailPrint "正在刪除登錄檔..."
    DeleteRegKey HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_NAME}"
    DeleteRegKey HKLM "Software\${APP_NAME}"
    
    ; 刪除安裝目錄
    DetailPrint "正在刪除安裝目錄..."
    RMDir "$INSTDIR"
    
    DetailPrint "解除安裝完成！"
SectionEnd

; ================================================================
; 安裝程式初始化函式
; ================================================================

Function .onInit
    ; 檢查是否已經安裝
    ReadRegStr $R0 HKLM "Software\${APP_NAME}" "Install_Dir"
    StrCmp $R0 "" done
    
    ; 詢問是否覆蓋安裝
    MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION \
        "${APP_NAME} 已經安裝在 $R0$\n$\n點擊「確定」繼續覆蓋安裝，或點擊「取消」退出。" \
        IDOK done
    Abort
    
    done:
FunctionEnd

; ================================================================
; 解除安裝程式初始化函式
; ================================================================

Function un.onInit
    MessageBox MB_YESNO|MB_ICONQUESTION "確定要完全移除 ${APP_NAME} 及其所有元件？" IDYES +2
    Abort
FunctionEnd
