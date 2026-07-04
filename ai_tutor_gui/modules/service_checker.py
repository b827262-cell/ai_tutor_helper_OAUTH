"""
服務檢查模組
非阻塞式檢查外部服務狀態
"""

import requests
import threading
import time
from typing import Dict, Callable, Optional
from enum import Enum


class ServiceStatus(Enum):
    """服務狀態枚舉"""
    ONLINE = "online"
    OFFLINE = "offline"
    CHECKING = "checking"
    UNKNOWN = "unknown"


class ServiceChecker:
    """服務狀態檢查器"""
    
    def __init__(
        self,
        services: Dict[str, str],
        check_interval: int = 30,
        timeout: int = 5
    ):
        """
        初始化服務檢查器
        
        Args:
            services: 服務字典 {服務名稱: URL}
            check_interval: 檢查間隔（秒）
            timeout: 請求超時時間（秒）
        """
        self.services = services
        self.check_interval = check_interval
        self.timeout = timeout
        
        # 服務狀態
        self.status: Dict[str, ServiceStatus] = {
            name: ServiceStatus.UNKNOWN for name in services.keys()
        }
        
        # 監控執行緒
        self.monitor_thread: Optional[threading.Thread] = None
        self.running = False
        
        # 狀態變更回調
        self.status_callbacks: list[Callable[[str, ServiceStatus], None]] = []
    
    def add_status_callback(self, callback: Callable[[str, ServiceStatus], None]):
        """
        添加狀態變更回調函數
        
        Args:
            callback: 回調函數，接收 (service_name, status)
        """
        self.status_callbacks.append(callback)
    
    def _notify_status_change(self, service_name: str, status: ServiceStatus):
        """通知狀態變更"""
        for callback in self.status_callbacks:
            try:
                callback(service_name, status)
            except Exception as e:
                print(f"狀態回調執行錯誤: {e}")
    
    def check_service(self, service_name: str, url: str) -> ServiceStatus:
        """
        檢查單一服務狀態
        
        Args:
            service_name: 服務名稱
            url: 服務 URL
        
        Returns:
            服務狀態
        """
        try:
            # 根據服務類型使用不同的檢查端點
            if "ocr" in service_name.lower() or "8000" in url:
                # dots.ocr 服務
                check_url = f"{url.rstrip('/')}/health"
            elif "qdrant" in service_name.lower() or "6333" in url:
                # Qdrant 服務
                check_url = f"{url.rstrip('/')}/health"
            else:
                # 一般服務
                check_url = url
            
            response = requests.get(
                check_url,
                timeout=self.timeout,
                headers={"User-Agent": "AITutorGUI/1.0"}
            )
            
            if response.status_code == 200:
                return ServiceStatus.ONLINE
            else:
                return ServiceStatus.OFFLINE
        
        except requests.exceptions.Timeout:
            return ServiceStatus.OFFLINE
        except requests.exceptions.ConnectionError:
            return ServiceStatus.OFFLINE
        except Exception as e:
            print(f"檢查服務 {service_name} 時發生錯誤: {e}")
            return ServiceStatus.OFFLINE
    
    def check_all_services(self) -> Dict[str, ServiceStatus]:
        """
        檢查所有服務狀態
        
        Returns:
            服務狀態字典 {服務名稱: 狀態}
        """
        results = {}
        
        for service_name, url in self.services.items():
            # 標記為檢查中
            old_status = self.status.get(service_name, ServiceStatus.UNKNOWN)
            self.status[service_name] = ServiceStatus.CHECKING
            
            # 檢查服務
            status = self.check_service(service_name, url)
            results[service_name] = status
            self.status[service_name] = status
            
            # 如果狀態改變，通知回調
            if status != old_status:
                self._notify_status_change(service_name, status)
        
        return results
    
    def get_status(self, service_name: str) -> ServiceStatus:
        """
        取得服務狀態
        
        Args:
            service_name: 服務名稱
        
        Returns:
            服務狀態
        """
        return self.status.get(service_name, ServiceStatus.UNKNOWN)
    
    def get_all_status(self) -> Dict[str, ServiceStatus]:
        """取得所有服務狀態"""
        return self.status.copy()
    
    def start_monitoring(self):
        """啟動服務監控"""
        if self.running:
            print("服務監控已在運行中")
            return
        
        self.running = True
        self.monitor_thread = threading.Thread(
            target=self._monitor_loop,
            daemon=True
        )
        self.monitor_thread.start()
        print("服務監控已啟動")
    
    def stop_monitoring(self):
        """停止服務監控"""
        if not self.running:
            return
        
        self.running = False
        if self.monitor_thread:
            self.monitor_thread.join(timeout=self.check_interval + 5)
        print("服務監控已停止")
    
    def _monitor_loop(self):
        """監控迴圈"""
        # 首次立即檢查
        self.check_all_services()
        
        while self.running:
            time.sleep(self.check_interval)
            if self.running:
                self.check_all_services()
    
    def check_service_sync(self, service_name: str) -> ServiceStatus:
        """
        同步檢查單一服務（立即返回結果）
        
        Args:
            service_name: 服務名稱
        
        Returns:
            服務狀態
        """
        if service_name not in self.services:
            return ServiceStatus.UNKNOWN
        
        url = self.services[service_name]
        old_status = self.status.get(service_name, ServiceStatus.UNKNOWN)
        
        # 檢查服務
        status = self.check_service(service_name, url)
        self.status[service_name] = status
        
        # 如果狀態改變，通知回調
        if status != old_status:
            self._notify_status_change(service_name, status)
        
        return status
    
    def update_service_url(self, service_name: str, url: str):
        """
        更新服務 URL
        
        Args:
            service_name: 服務名稱
            url: 新的 URL
        """
        self.services[service_name] = url
        self.status[service_name] = ServiceStatus.UNKNOWN
    
    def add_service(self, service_name: str, url: str):
        """
        添加新服務
        
        Args:
            service_name: 服務名稱
            url: 服務 URL
        """
        self.services[service_name] = url
        self.status[service_name] = ServiceStatus.UNKNOWN
    
    def remove_service(self, service_name: str):
        """
        移除服務
        
        Args:
            service_name: 服務名稱
        """
        if service_name in self.services:
            del self.services[service_name]
        if service_name in self.status:
            del self.status[service_name]


# 測試程式碼
if __name__ == "__main__":
    def status_callback(service_name: str, status: ServiceStatus):
        print(f"[回調] {service_name} 狀態變更為: {status.value}")
    
    # 建立服務檢查器
    services = {
        "dots.ocr": "http://localhost:8000",
        "Qdrant": "http://localhost:6333",
        "測試服務": "http://httpbin.org/status/200"
    }
    
    checker = ServiceChecker(
        services=services,
        check_interval=10,
        timeout=5
    )
    
    # 添加狀態回調
    checker.add_status_callback(status_callback)
    
    # 測試同步檢查
    print("\n=== 同步檢查測試 ===")
    for service_name in services.keys():
        status = checker.check_service_sync(service_name)
        print(f"{service_name}: {status.value}")
    
    # 測試批次檢查
    print("\n=== 批次檢查測試 ===")
    all_status = checker.check_all_services()
    for service_name, status in all_status.items():
        print(f"{service_name}: {status.value}")
    
    # 測試監控
    print("\n=== 啟動監控（10 秒） ===")
    checker.start_monitoring()
    time.sleep(10)
    checker.stop_monitoring()
    
    print("\n測試完成")
