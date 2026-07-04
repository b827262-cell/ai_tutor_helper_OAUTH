"""
PyInstaller 打包腳本
用於將 AI 課輔助教系統打包成獨立的 Windows 執行檔
"""

import os
import sys
import shutil
import subprocess
from pathlib import Path


def clean_build_dirs():
    """清理舊的建置目錄"""
    print("清理舊的建置目錄...")
    
    dirs_to_clean = ['build', 'dist', '__pycache__']
    
    for dir_name in dirs_to_clean:
        if os.path.exists(dir_name):
            shutil.rmtree(dir_name)
            print(f"  已刪除: {dir_name}")
    
    # 清理 .spec 檔案
    for spec_file in Path('.').glob('*.spec'):
        spec_file.unlink()
        print(f"  已刪除: {spec_file}")


def build_exe():
    """使用 PyInstaller 建置執行檔"""
    print("\n開始建置執行檔...")
    
    # PyInstaller 參數
    pyinstaller_args = [
        'pyinstaller',
        '--name=AI課輔助教',
        '--windowed',  # 不顯示命令列視窗
        '--onefile',  # 打包成單一執行檔
        # '--icon=icon.ico',  # 應用程式圖示（暫時停用，避免找不到檔案錯誤）
        
        # 添加模組搜尋路徑
        '--paths=ai_tutor_gui',
        
        # 包含資料檔案
        '--add-data=ai_tutor_gui/config.json;ai_tutor_gui',
        '--add-data=ai_tutor_gui/modules;ai_tutor_gui/modules',
        
        # 隱藏匯入（避免遺漏）
        '--hidden-import=tkinter',
        '--hidden-import=PIL',
        '--hidden-import=requests',
        '--hidden-import=torch',
        '--hidden-import=sentence_transformers',
        '--hidden-import=psutil',
        '--hidden-import=numpy',
        
        # 主程式
        'ai_tutor_gui/ai_tutor_gui.py'
    ]
    
    # 執行 PyInstaller
    try:
        subprocess.run(pyinstaller_args, check=True)
        print("\n✅ 執行檔建置成功！")
        print(f"輸出位置: {os.path.abspath('dist')}")
        return True
    except subprocess.CalledProcessError as e:
        print(f"\n❌ 建置失敗: {e}")
        return False


def copy_additional_files():
    """複製額外的檔案到 dist 目錄"""
    print("\n複製額外檔案...")
    
    dist_dir = Path('dist')
    
    # 要複製的檔案
    files_to_copy = [
        'README.md',
        'LICENSE',
        'QUICK_START.md',
        'BATCH_PROCESSING_GUIDE.md'
    ]
    
    for file_name in files_to_copy:
        src = Path(file_name)
        if src.exists():
            dst = dist_dir / file_name
            shutil.copy2(src, dst)
            print(f"  已複製: {file_name}")


def create_installer_script():
    """建立 NSIS 安裝程式腳本"""
    print("\n建立 NSIS 安裝程式腳本...")
    
    nsis_script = """
; AI 課輔助教系統 - NSIS 安裝腳本

!define APP_NAME "AI課輔助教"
!define APP_VERSION "1.0.0"
!define APP_PUBLISHER "iBrain智匯"
!define APP_EXE "AI課輔助教.exe"
!define APP_ICON "icon.ico"

; 包含現代 UI
!include "MUI2.nsh"

; 一般設定
Name "${APP_NAME}"
OutFile "AI課輔助教_Setup_v${APP_VERSION}.exe"
InstallDir "$PROGRAMFILES\\${APP_NAME}"
InstallDirRegKey HKLM "Software\\${APP_NAME}" "Install_Dir"
RequestExecutionLevel admin

; 介面設定
!define MUI_ABORTWARNING
!define MUI_ICON "${APP_ICON}"
!define MUI_UNICON "${APP_ICON}"

; 頁面
!insertmacro MUI_PAGE_LICENSE "LICENSE"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

; 語言
!insertmacro MUI_LANGUAGE "TradChinese"

; 安裝程式
Section "MainSection" SEC01
    SetOutPath "$INSTDIR"
    
    ; 複製檔案
    File "dist\\${APP_EXE}"
    File "README.md"
    File "LICENSE"
    File "QUICK_START.md"
    File "BATCH_PROCESSING_GUIDE.md"
    
    ; 建立開始選單捷徑
    CreateDirectory "$SMPROGRAMS\\${APP_NAME}"
    CreateShortCut "$SMPROGRAMS\\${APP_NAME}\\${APP_NAME}.lnk" "$INSTDIR\\${APP_EXE}"
    CreateShortCut "$SMPROGRAMS\\${APP_NAME}\\快速開始.lnk" "$INSTDIR\\QUICK_START.md"
    CreateShortCut "$SMPROGRAMS\\${APP_NAME}\\解除安裝.lnk" "$INSTDIR\\Uninstall.exe"
    
    ; 建立桌面捷徑
    CreateShortCut "$DESKTOP\\${APP_NAME}.lnk" "$INSTDIR\\${APP_EXE}"
    
    ; 寫入登錄檔
    WriteRegStr HKLM "Software\\${APP_NAME}" "Install_Dir" "$INSTDIR"
    WriteRegStr HKLM "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${APP_NAME}" "DisplayName" "${APP_NAME}"
    WriteRegStr HKLM "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${APP_NAME}" "UninstallString" '"$INSTDIR\\Uninstall.exe"'
    WriteRegStr HKLM "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${APP_NAME}" "DisplayIcon" "$INSTDIR\\${APP_EXE}"
    WriteRegStr HKLM "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${APP_NAME}" "DisplayVersion" "${APP_VERSION}"
    WriteRegStr HKLM "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${APP_NAME}" "Publisher" "${APP_PUBLISHER}"
    WriteRegDWORD HKLM "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${APP_NAME}" "NoModify" 1
    WriteRegDWORD HKLM "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${APP_NAME}" "NoRepair" 1
    WriteUninstaller "$INSTDIR\\Uninstall.exe"
SectionEnd

; 解除安裝程式
Section "Uninstall"
    ; 刪除檔案
    Delete "$INSTDIR\\${APP_EXE}"
    Delete "$INSTDIR\\README.md"
    Delete "$INSTDIR\\LICENSE"
    Delete "$INSTDIR\\QUICK_START.md"
    Delete "$INSTDIR\\BATCH_PROCESSING_GUIDE.md"
    Delete "$INSTDIR\\Uninstall.exe"
    
    ; 刪除捷徑
    Delete "$DESKTOP\\${APP_NAME}.lnk"
    Delete "$SMPROGRAMS\\${APP_NAME}\\*.*"
    RMDir "$SMPROGRAMS\\${APP_NAME}"
    
    ; 刪除登錄檔
    DeleteRegKey HKLM "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${APP_NAME}"
    DeleteRegKey HKLM "Software\\${APP_NAME}"
    
    ; 刪除安裝目錄
    RMDir "$INSTDIR"
SectionEnd
"""
    
    with open('installer.nsi', 'w', encoding='utf-8') as f:
        f.write(nsis_script)
    
    print("  已建立: installer.nsi")
    print("\n提示: 請使用 NSIS 編譯此腳本以建立安裝程式")
    print("      makensis installer.nsi")


def main():
    """主函式"""
    print("=" * 60)
    print("AI 課輔助教系統 - 打包工具")
    print("=" * 60)
    
    # 檢查是否在正確的目錄
    if not os.path.exists('ai_tutor_gui'):
        print("❌ 錯誤: 請在專案根目錄執行此腳本")
        sys.exit(1)
    
    # 檢查是否安裝 PyInstaller
    try:
        subprocess.run(['pyinstaller', '--version'], 
                      capture_output=True, check=True)
    except (subprocess.CalledProcessError, FileNotFoundError):
        print("❌ 錯誤: 未安裝 PyInstaller")
        print("請執行: pip install pyinstaller")
        sys.exit(1)
    
    # 清理舊的建置
    clean_build_dirs()
    
    # 建置執行檔
    if not build_exe():
        sys.exit(1)
    
    # 複製額外檔案
    copy_additional_files()
    
    # 建立 NSIS 安裝程式腳本
    create_installer_script()
    
    print("\n" + "=" * 60)
    print("✅ 打包完成！")
    print("=" * 60)
    print("\n下一步:")
    print("1. 測試執行檔: dist\\AI課輔助教.exe")
    print("2. 使用 NSIS 建立安裝程式: makensis installer.nsi")
    print("3. 測試安裝程式")


if __name__ == "__main__":
    main()
