"""
設定管理模組
負責載入、保存和驗證設定檔
"""

import json
import os
from pathlib import Path
from typing import Any, Dict, Optional
from copy import deepcopy


class ConfigManager:
    """設定管理器"""
    
    # 預設設定
    DEFAULT_CONFIG = {
        "services": {
            "ocr_url": "http://localhost:8000",
            "qdrant_url": "http://localhost:6333",
            "enable_qdrant": False
        },
        "cloud": {
            "api_endpoint": "",
            "api_key": "",
            "enable_upload": False
        },
        "output": {
            "default_dir": "output",
            "auto_naming": True,
            "save_metadata": True,
            "formats": {
                "text": True,
                "markdown": True,
                "json": False,
                "latex": False
            }
        },
        "logging": {
            "save_to_file": True,
            "show_debug": False,
            "log_dir": "logs"
        },
        "gui": {
            "window_width": 900,
            "window_height": 700,
            "theme": "default"
        },
        "version": "1.0.0"
    }
    
    def __init__(self, config_file: str = "config.json"):
        """
        初始化設定管理器
        
        Args:
            config_file: 設定檔路徑
        """
        self.config_file = Path(config_file)
        self.config: Dict = {}
        self.load_config()
    
    def load_config(self) -> Dict:
        """
        載入設定檔
        
        Returns:
            設定字典
        """
        if self.config_file.exists():
            try:
                with open(self.config_file, "r", encoding="utf-8") as f:
                    loaded_config = json.load(f)
                
                # 合併預設設定和載入的設定
                self.config = self._merge_configs(
                    deepcopy(self.DEFAULT_CONFIG),
                    loaded_config
                )
                
                # 驗證設定
                self._validate_config()
                
                return self.config
            except json.JSONDecodeError as e:
                print(f"設定檔格式錯誤: {e}")
                print("將使用預設設定")
                self.config = deepcopy(self.DEFAULT_CONFIG)
                return self.config
            except Exception as e:
                print(f"載入設定檔失敗: {e}")
                print("將使用預設設定")
                self.config = deepcopy(self.DEFAULT_CONFIG)
                return self.config
        else:
            # 設定檔不存在，使用預設設定並建立檔案
            print(f"設定檔不存在: {self.config_file}")
            print("將建立預設設定檔")
            self.config = deepcopy(self.DEFAULT_CONFIG)
            self.save_config(self.config)
            return self.config
    
    def save_config(self, config: Optional[Dict] = None) -> bool:
        """
        保存設定到檔案
        
        Args:
            config: 要保存的設定字典（如果為 None，則保存當前設定）
        
        Returns:
            是否保存成功
        """
        if config is not None:
            self.config = config
        
        try:
            # 確保目錄存在
            self.config_file.parent.mkdir(parents=True, exist_ok=True)
            
            # 保存設定
            with open(self.config_file, "w", encoding="utf-8") as f:
                json.dump(self.config, f, indent=2, ensure_ascii=False)
            
            return True
        except Exception as e:
            print(f"保存設定檔失敗: {e}")
            return False
    
    def get(self, key: str, default: Any = None) -> Any:
        """
        取得設定值（支援點號分隔的巢狀鍵）
        
        Args:
            key: 設定鍵（例如 "services.ocr_url"）
            default: 預設值
        
        Returns:
            設定值
        """
        keys = key.split(".")
        value = self.config
        
        for k in keys:
            if isinstance(value, dict) and k in value:
                value = value[k]
            else:
                return default
        
        return value
    
    def set(self, key: str, value: Any) -> None:
        """
        設定值（支援點號分隔的巢狀鍵）
        
        Args:
            key: 設定鍵（例如 "services.ocr_url"）
            value: 設定值
        """
        keys = key.split(".")
        config = self.config
        
        for k in keys[:-1]:
            if k not in config or not isinstance(config[k], dict):
                config[k] = {}
            config = config[k]
        
        config[keys[-1]] = value
    
    def reset_to_default(self) -> None:
        """重置為預設設定"""
        self.config = deepcopy(self.DEFAULT_CONFIG)
        self.save_config()
    
    def _merge_configs(self, base: Dict, override: Dict) -> Dict:
        """
        遞迴合併兩個設定字典
        
        Args:
            base: 基礎設定（預設值）
            override: 覆蓋設定（使用者設定）
        
        Returns:
            合併後的設定
        """
        result = base.copy()
        
        for key, value in override.items():
            if key in result and isinstance(result[key], dict) and isinstance(value, dict):
                result[key] = self._merge_configs(result[key], value)
            else:
                result[key] = value
        
        return result
    
    def _validate_config(self) -> None:
        """驗證設定的有效性"""
        # 驗證 URL 格式
        ocr_url = self.get("services.ocr_url", "")
        if ocr_url and not (ocr_url.startswith("http://") or ocr_url.startswith("https://")):
            print(f"警告: OCR URL 格式不正確: {ocr_url}")
        
        qdrant_url = self.get("services.qdrant_url", "")
        if qdrant_url and not (qdrant_url.startswith("http://") or qdrant_url.startswith("https://")):
            print(f"警告: Qdrant URL 格式不正確: {qdrant_url}")
        
        api_endpoint = self.get("cloud.api_endpoint", "")
        if api_endpoint and not (api_endpoint.startswith("http://") or api_endpoint.startswith("https://")):
            print(f"警告: API 端點格式不正確: {api_endpoint}")
        
        # 驗證目錄路徑
        output_dir = self.get("output.default_dir", "")
        if output_dir:
            try:
                Path(output_dir).mkdir(parents=True, exist_ok=True)
            except Exception as e:
                print(f"警告: 無法建立輸出目錄 {output_dir}: {e}")
        
        log_dir = self.get("logging.log_dir", "")
        if log_dir:
            try:
                Path(log_dir).mkdir(parents=True, exist_ok=True)
            except Exception as e:
                print(f"警告: 無法建立日誌目錄 {log_dir}: {e}")
    
    def get_all(self) -> Dict:
        """取得完整設定字典"""
        return deepcopy(self.config)
    
    def update(self, updates: Dict) -> None:
        """
        批次更新設定
        
        Args:
            updates: 要更新的設定字典
        """
        self.config = self._merge_configs(self.config, updates)
        self._validate_config()


# 測試程式碼
if __name__ == "__main__":
    # 建立設定管理器
    config_manager = ConfigManager("test_config.json")
    
    # 測試取得設定
    print("OCR URL:", config_manager.get("services.ocr_url"))
    print("自動命名:", config_manager.get("output.auto_naming"))
    print("不存在的鍵:", config_manager.get("nonexistent.key", "預設值"))
    
    # 測試設定值
    config_manager.set("services.ocr_url", "http://localhost:9000")
    print("更新後的 OCR URL:", config_manager.get("services.ocr_url"))
    
    # 測試保存設定
    if config_manager.save_config():
        print("設定已保存")
    
    # 測試批次更新
    config_manager.update({
        "services": {
            "ocr_url": "http://localhost:8000"
        },
        "cloud": {
            "enable_upload": True
        }
    })
    print("批次更新後的設定:", config_manager.get_all())
    
    # 清理測試檔案
    import os
    if os.path.exists("test_config.json"):
        os.remove("test_config.json")
    print("測試完成")
