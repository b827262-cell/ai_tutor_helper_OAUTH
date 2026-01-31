"""
授權管控模組
負責軟體授權驗證、硬體綁定、本地快取管理
"""

import hashlib
import json
import platform
import subprocess
import uuid
from datetime import datetime, timedelta
from pathlib import Path
from typing import Optional, Dict, Tuple
import requests


class LicenseManager:
    """授權管理器"""
    
    def __init__(self, app_name: str = "AI課輔助教", version: str = "1.0.0"):
        """
        初始化授權管理器
        
        Args:
            app_name: 應用程式名稱
            version: 應用程式版本
        """
        self.app_name = app_name
        self.version = version
        
        # 授權檔案路徑（存放在用戶目錄）
        self.license_dir = Path.home() / ".ai_tutor_helper"
        self.license_file = self.license_dir / "license.dat"
        
        # 確保目錄存在
        self.license_dir.mkdir(parents=True, exist_ok=True)
        
        # 雲端驗證 API（需要替換為實際的 API 端點）
        self.verify_api = "https://api.ibrain.com/license/verify"
        
        # 快取有效期（天數）
        self.cache_days = 30
    
    def get_machine_id(self) -> str:
        """
        獲取機器唯一識別碼（硬體綁定）
        結合 MAC 地址和 CPU ID 生成
        
        Returns:
            機器 ID（SHA256 雜湊值）
        """
        try:
            # 獲取 MAC 地址
            mac = ':'.join(['{:02x}'.format((uuid.getnode() >> elements) & 0xff)
                           for elements in range(0, 2*6, 2)][::-1])
            
            # 獲取 CPU 資訊
            cpu_info = platform.processor()
            
            # 獲取主機板序號（Windows）
            try:
                if platform.system() == "Windows":
                    result = subprocess.check_output(
                        "wmic baseboard get serialnumber",
                        shell=True
                    ).decode().strip().split('\n')
                    motherboard_serial = result[1].strip() if len(result) > 1 else ""
                else:
                    motherboard_serial = ""
            except:
                motherboard_serial = ""
            
            # 組合硬體資訊
            hardware_info = f"{mac}|{cpu_info}|{motherboard_serial}"
            
            # 生成 SHA256 雜湊
            machine_id = hashlib.sha256(hardware_info.encode()).hexdigest()
            
            return machine_id
        
        except Exception as e:
            # 如果無法獲取硬體資訊，使用 UUID
            return str(uuid.uuid4())
    
    def generate_license_key(self, machine_id: str, expiry_days: int = 365) -> str:
        """
        生成授權碼（伺服器端使用）
        
        Args:
            machine_id: 機器 ID
            expiry_days: 有效期（天數）
        
        Returns:
            授權碼
        """
        expiry_date = (datetime.now() + timedelta(days=expiry_days)).strftime("%Y-%m-%d")
        
        # 組合資訊
        data = f"{machine_id}|{expiry_date}|{self.app_name}|{self.version}"
        
        # 生成簽章（使用密鑰，這裡用簡單的 SHA256 示範）
        secret_key = "YOUR_SECRET_KEY_HERE"  # 實際應用中應該使用更安全的密鑰管理
        signature = hashlib.sha256(f"{data}|{secret_key}".encode()).hexdigest()
        
        # 格式化授權碼：XXXX-XXXX-XXXX-XXXX
        license_key = f"{signature[:4]}-{signature[4:8]}-{signature[8:12]}-{signature[12:16]}".upper()
        
        return license_key
    
    def verify_license_online(self, license_key: str) -> Tuple[bool, str, Optional[Dict]]:
        """
        線上驗證授權碼
        
        Args:
            license_key: 授權碼
        
        Returns:
            (是否有效, 訊息, 授權資訊)
        """
        try:
            machine_id = self.get_machine_id()
            
            # 發送驗證請求
            response = requests.post(
                self.verify_api,
                json={
                    "license_key": license_key,
                    "machine_id": machine_id,
                    "app_name": self.app_name,
                    "version": self.version
                },
                timeout=10
            )
            
            if response.status_code == 200:
                data = response.json()
                
                if data.get("valid"):
                    # 授權有效，儲存到本地快取
                    license_info = {
                        "license_key": license_key,
                        "machine_id": machine_id,
                        "expiry_date": data.get("expiry_date"),
                        "user_name": data.get("user_name", ""),
                        "cached_at": datetime.now().isoformat(),
                        "cache_expiry": (datetime.now() + timedelta(days=self.cache_days)).isoformat()
                    }
                    
                    self._save_license_cache(license_info)
                    
                    return True, "授權驗證成功", license_info
                else:
                    return False, data.get("message", "授權碼無效"), None
            else:
                return False, f"驗證失敗：HTTP {response.status_code}", None
        
        except requests.exceptions.Timeout:
            return False, "連接超時，請檢查網路連接", None
        
        except requests.exceptions.ConnectionError:
            return False, "無法連接到驗證伺服器", None
        
        except Exception as e:
            return False, f"驗證過程發生錯誤：{str(e)}", None
    
    def verify_license_offline(self) -> Tuple[bool, str, Optional[Dict]]:
        """
        離線驗證授權碼（使用本地快取）
        
        Returns:
            (是否有效, 訊息, 授權資訊)
        """
        try:
            # 讀取本地快取
            license_info = self._load_license_cache()
            
            if not license_info:
                return False, "未找到授權資訊，請連接網路進行首次驗證", None
            
            # 檢查機器 ID 是否匹配
            current_machine_id = self.get_machine_id()
            if license_info.get("machine_id") != current_machine_id:
                return False, "授權碼與當前機器不匹配", None
            
            # 檢查快取是否過期
            cache_expiry = datetime.fromisoformat(license_info.get("cache_expiry"))
            if datetime.now() > cache_expiry:
                return False, "授權快取已過期，請連接網路重新驗證", None
            
            # 檢查授權是否到期
            expiry_date = datetime.fromisoformat(license_info.get("expiry_date"))
            if datetime.now() > expiry_date:
                return False, "授權已到期", None
            
            return True, "授權有效（離線驗證）", license_info
        
        except Exception as e:
            return False, f"離線驗證失敗：{str(e)}", None
    
    def verify_license(self, license_key: Optional[str] = None) -> Tuple[bool, str, Optional[Dict]]:
        """
        驗證授權碼（混合模式：優先線上，失敗則離線）
        
        Args:
            license_key: 授權碼（如果提供則進行線上驗證）
        
        Returns:
            (是否有效, 訊息, 授權資訊)
        """
        # 如果提供授權碼，進行線上驗證
        if license_key:
            valid, message, info = self.verify_license_online(license_key)
            if valid:
                return True, message, info
            else:
                # 線上驗證失敗，嘗試離線驗證
                return self.verify_license_offline()
        
        # 沒有提供授權碼，使用離線驗證
        valid, message, info = self.verify_license_offline()
        
        if valid:
            return True, message, info
        else:
            # 離線驗證失敗，提示需要線上驗證
            return False, "請輸入授權碼進行驗證", None
    
    def _save_license_cache(self, license_info: Dict) -> None:
        """
        儲存授權資訊到本地快取
        
        Args:
            license_info: 授權資訊
        """
        try:
            # 加密儲存（簡單的 Base64 編碼，實際應用中應使用更強的加密）
            import base64
            
            json_str = json.dumps(license_info)
            encrypted = base64.b64encode(json_str.encode()).decode()
            
            with open(self.license_file, 'w') as f:
                f.write(encrypted)
        
        except Exception as e:
            print(f"儲存授權快取失敗：{e}")
    
    def _load_license_cache(self) -> Optional[Dict]:
        """
        從本地快取讀取授權資訊
        
        Returns:
            授權資訊，如果不存在則返回 None
        """
        try:
            if not self.license_file.exists():
                return None
            
            # 解密讀取
            import base64
            
            with open(self.license_file, 'r') as f:
                encrypted = f.read()
            
            json_str = base64.b64decode(encrypted.encode()).decode()
            license_info = json.loads(json_str)
            
            return license_info
        
        except Exception as e:
            print(f"讀取授權快取失敗：{e}")
            return None
    
    def clear_license_cache(self) -> None:
        """清除本地授權快取"""
        try:
            if self.license_file.exists():
                self.license_file.unlink()
        except Exception as e:
            print(f"清除授權快取失敗：{e}")
    
    def get_license_info(self) -> Optional[Dict]:
        """
        獲取當前授權資訊
        
        Returns:
            授權資訊，如果未授權則返回 None
        """
        valid, _, info = self.verify_license()
        return info if valid else None
    
    def get_days_until_expiry(self) -> Optional[int]:
        """
        獲取授權剩餘天數
        
        Returns:
            剩餘天數，如果未授權則返回 None
        """
        info = self.get_license_info()
        if not info:
            return None
        
        try:
            expiry_date = datetime.fromisoformat(info.get("expiry_date"))
            days = (expiry_date - datetime.now()).days
            return max(0, days)
        except:
            return None


# 測試程式碼
if __name__ == "__main__":
    # 建立授權管理器
    lm = LicenseManager()
    
    # 獲取機器 ID
    machine_id = lm.get_machine_id()
    print(f"機器 ID: {machine_id}")
    
    # 生成授權碼（伺服器端操作）
    license_key = lm.generate_license_key(machine_id, expiry_days=365)
    print(f"授權碼: {license_key}")
    
    # 驗證授權（客戶端操作）
    # 注意：這裡的線上驗證會失敗，因為沒有實際的 API 伺服器
    # valid, message, info = lm.verify_license(license_key)
    # print(f"驗證結果: {valid}, 訊息: {message}")
