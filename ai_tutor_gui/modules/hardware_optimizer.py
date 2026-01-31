"""
硬體偵測和自動調整模組
負責偵測系統硬體配置並自動調整處理參數以優化效能
"""

import platform
import psutil
from typing import Dict, Optional
from dataclasses import dataclass
from enum import Enum


class PerformanceLevel(Enum):
    """效能等級"""
    HIGH = "high"  # 高效能（RTX 3060+ 或同等級）
    MEDIUM = "medium"  # 中等效能（GTX 1660 或同等級）
    LOW = "low"  # 低效能（入門級 GPU）
    CPU_ONLY = "cpu_only"  # 僅 CPU（無 GPU 或 GPU 不可用）


@dataclass
class HardwareInfo:
    """硬體資訊"""
    # CPU
    cpu_name: str
    cpu_cores: int
    cpu_threads: int
    cpu_freq_max: float  # GHz
    
    # RAM
    ram_total: float  # GB
    ram_available: float  # GB
    
    # GPU
    has_gpu: bool
    
    # 系統
    os_name: str
    os_version: str
    python_version: str
    
    # GPU (可選參數放最後)
    gpu_name: Optional[str] = None
    gpu_memory: Optional[float] = None  # GB
    gpu_driver: Optional[str] = None
    
    # 效能等級
    performance_level: PerformanceLevel = PerformanceLevel.CPU_ONLY


@dataclass
class OptimizedConfig:
    """優化後的配置參數"""
    # OCR 處理
    ocr_batch_size: int
    ocr_workers: int
    ocr_use_gpu: bool
    
    # 向量索引
    embedding_batch_size: int
    embedding_use_gpu: bool
    embedding_precision: str  # 'fp32' 或 'fp16'
    
    # 批次處理
    max_concurrent_files: int
    
    # 記憶體管理
    max_memory_usage: float  # GB
    enable_memory_optimization: bool
    
    # 效能等級
    performance_level: PerformanceLevel


class HardwareOptimizer:
    """硬體優化器"""
    
    def __init__(self):
        """初始化硬體優化器"""
        self.hardware_info = self._detect_hardware()
        self.optimized_config = self._generate_optimized_config()
    
    def _detect_hardware(self) -> HardwareInfo:
        """
        偵測系統硬體配置
        
        Returns:
            硬體資訊
        """
        # CPU 資訊
        cpu_name = platform.processor() or "Unknown CPU"
        cpu_cores = psutil.cpu_count(logical=False) or 1
        cpu_threads = psutil.cpu_count(logical=True) or 1
        cpu_freq = psutil.cpu_freq()
        cpu_freq_max = cpu_freq.max / 1000 if cpu_freq else 0  # MHz to GHz
        
        # RAM 資訊
        ram = psutil.virtual_memory()
        ram_total = ram.total / (1024**3)  # Bytes to GB
        ram_available = ram.available / (1024**3)
        
        # GPU 資訊
        has_gpu, gpu_name, gpu_memory, gpu_driver = self._detect_gpu()
        
        # 系統資訊
        os_name = platform.system()
        os_version = platform.version()
        python_version = platform.python_version()
        
        # 判斷效能等級
        performance_level = self._determine_performance_level(
            has_gpu, gpu_memory, ram_total
        )
        
        return HardwareInfo(
            cpu_name=cpu_name,
            cpu_cores=cpu_cores,
            cpu_threads=cpu_threads,
            cpu_freq_max=cpu_freq_max,
            ram_total=ram_total,
            ram_available=ram_available,
            has_gpu=has_gpu,
            gpu_name=gpu_name,
            gpu_memory=gpu_memory,
            gpu_driver=gpu_driver,
            os_name=os_name,
            os_version=os_version,
            python_version=python_version,
            performance_level=performance_level
        )
    
    def _detect_gpu(self) -> tuple:
        """
        偵測 GPU 資訊
        
        Returns:
            (是否有 GPU, GPU 名稱, GPU 記憶體 GB, 驅動版本)
        """
        try:
            import torch
            
            if torch.cuda.is_available():
                gpu_name = torch.cuda.get_device_name(0)
                gpu_memory = torch.cuda.get_device_properties(0).total_memory / (1024**3)
                gpu_driver = torch.version.cuda
                return True, gpu_name, gpu_memory, gpu_driver
            else:
                return False, None, None, None
        
        except ImportError:
            # PyTorch 未安裝，嘗試其他方法
            try:
                import subprocess
                
                # 嘗試使用 nvidia-smi
                result = subprocess.check_output(
                    ["nvidia-smi", "--query-gpu=name,memory.total,driver_version", 
                     "--format=csv,noheader"],
                    encoding='utf-8'
                )
                
                parts = result.strip().split(',')
                if len(parts) >= 3:
                    gpu_name = parts[0].strip()
                    gpu_memory = float(parts[1].strip().split()[0]) / 1024  # MB to GB
                    gpu_driver = parts[2].strip()
                    return True, gpu_name, gpu_memory, gpu_driver
            
            except:
                pass
            
            return False, None, None, None
    
    def _determine_performance_level(
        self,
        has_gpu: bool,
        gpu_memory: Optional[float],
        ram_total: float
    ) -> PerformanceLevel:
        """
        判斷效能等級
        
        Args:
            has_gpu: 是否有 GPU
            gpu_memory: GPU 記憶體 (GB)
            ram_total: 系統記憶體 (GB)
        
        Returns:
            效能等級
        """
        if not has_gpu:
            return PerformanceLevel.CPU_ONLY
        
        # 根據 GPU 記憶體判斷
        if gpu_memory >= 10:  # 10GB+
            return PerformanceLevel.HIGH
        elif gpu_memory >= 6:  # 6-10GB
            return PerformanceLevel.MEDIUM
        else:  # <6GB
            return PerformanceLevel.LOW
    
    def _generate_optimized_config(self) -> OptimizedConfig:
        """
        根據硬體配置生成優化參數
        
        Returns:
            優化後的配置
        """
        hw = self.hardware_info
        level = hw.performance_level
        
        # 根據效能等級設定參數
        if level == PerformanceLevel.HIGH:
            config = OptimizedConfig(
                ocr_batch_size=16,
                ocr_workers=4,
                ocr_use_gpu=True,
                embedding_batch_size=128,
                embedding_use_gpu=True,
                embedding_precision='fp16',  # 使用半精度加速
                max_concurrent_files=4,
                max_memory_usage=hw.ram_total * 0.7,
                enable_memory_optimization=False,
                performance_level=level
            )
        
        elif level == PerformanceLevel.MEDIUM:
            config = OptimizedConfig(
                ocr_batch_size=8,
                ocr_workers=2,
                ocr_use_gpu=True,
                embedding_batch_size=64,
                embedding_use_gpu=True,
                embedding_precision='fp32',
                max_concurrent_files=2,
                max_memory_usage=hw.ram_total * 0.6,
                enable_memory_optimization=True,
                performance_level=level
            )
        
        elif level == PerformanceLevel.LOW:
            config = OptimizedConfig(
                ocr_batch_size=4,
                ocr_workers=1,
                ocr_use_gpu=True,
                embedding_batch_size=32,
                embedding_use_gpu=True,
                embedding_precision='fp32',
                max_concurrent_files=1,
                max_memory_usage=hw.ram_total * 0.5,
                enable_memory_optimization=True,
                performance_level=level
            )
        
        else:  # CPU_ONLY
            config = OptimizedConfig(
                ocr_batch_size=2,
                ocr_workers=min(hw.cpu_threads, 4),
                ocr_use_gpu=False,
                embedding_batch_size=16,
                embedding_use_gpu=False,
                embedding_precision='fp32',
                max_concurrent_files=1,
                max_memory_usage=hw.ram_total * 0.5,
                enable_memory_optimization=True,
                performance_level=level
            )
        
        return config
    
    def get_hardware_info(self) -> HardwareInfo:
        """
        獲取硬體資訊
        
        Returns:
            硬體資訊
        """
        return self.hardware_info
    
    def get_optimized_config(self) -> OptimizedConfig:
        """
        獲取優化後的配置
        
        Returns:
            優化配置
        """
        return self.optimized_config
    
    def get_hardware_summary(self) -> Dict:
        """
        獲取硬體摘要（用於顯示）
        
        Returns:
            硬體摘要字典
        """
        hw = self.hardware_info
        
        summary = {
            "CPU": f"{hw.cpu_name} ({hw.cpu_cores}核/{hw.cpu_threads}執行緒)",
            "RAM": f"{hw.ram_total:.1f} GB (可用: {hw.ram_available:.1f} GB)",
            "作業系統": f"{hw.os_name} {hw.os_version}",
            "Python": hw.python_version,
        }
        
        if hw.has_gpu:
            summary["GPU"] = f"{hw.gpu_name} ({hw.gpu_memory:.1f} GB)"
            summary["CUDA"] = hw.gpu_driver
        else:
            summary["GPU"] = "未偵測到 NVIDIA GPU"
        
        summary["效能等級"] = self._get_performance_level_text(hw.performance_level)
        
        return summary
    
    def get_config_summary(self) -> Dict:
        """
        獲取配置摘要（用於顯示）
        
        Returns:
            配置摘要字典
        """
        cfg = self.optimized_config
        
        summary = {
            "OCR 批次大小": cfg.ocr_batch_size,
            "OCR 工作執行緒": cfg.ocr_workers,
            "OCR 使用 GPU": "是" if cfg.ocr_use_gpu else "否",
            "Embedding 批次大小": cfg.embedding_batch_size,
            "Embedding 使用 GPU": "是" if cfg.embedding_use_gpu else "否",
            "Embedding 精度": cfg.embedding_precision.upper(),
            "最大並行檔案數": cfg.max_concurrent_files,
            "記憶體限制": f"{cfg.max_memory_usage:.1f} GB",
            "記憶體優化": "啟用" if cfg.enable_memory_optimization else "停用"
        }
        
        return summary
    
    def _get_performance_level_text(self, level: PerformanceLevel) -> str:
        """獲取效能等級文字描述"""
        level_text = {
            PerformanceLevel.HIGH: "🚀 高效能",
            PerformanceLevel.MEDIUM: "⚡ 中等效能",
            PerformanceLevel.LOW: "💻 低效能",
            PerformanceLevel.CPU_ONLY: "🐢 僅 CPU"
        }
        return level_text.get(level, "未知")
    
    def apply_config_to_modules(self, config_manager) -> None:
        """
        將優化配置應用到各個模組
        
        Args:
            config_manager: 配置管理器
        """
        cfg = self.optimized_config
        
        # 更新配置
        config_manager.set("performance.ocr_batch_size", cfg.ocr_batch_size)
        config_manager.set("performance.ocr_workers", cfg.ocr_workers)
        config_manager.set("performance.ocr_use_gpu", cfg.ocr_use_gpu)
        
        config_manager.set("performance.embedding_batch_size", cfg.embedding_batch_size)
        config_manager.set("performance.embedding_use_gpu", cfg.embedding_use_gpu)
        config_manager.set("performance.embedding_precision", cfg.embedding_precision)
        
        config_manager.set("performance.max_concurrent_files", cfg.max_concurrent_files)
        config_manager.set("performance.max_memory_usage", cfg.max_memory_usage)
        config_manager.set("performance.enable_memory_optimization", cfg.enable_memory_optimization)
        
        # 儲存配置
        config_manager.save_config()


# 測試程式碼
if __name__ == "__main__":
    # 建立硬體優化器
    optimizer = HardwareOptimizer()
    
    # 顯示硬體資訊
    print("=" * 50)
    print("硬體資訊")
    print("=" * 50)
    for key, value in optimizer.get_hardware_summary().items():
        print(f"{key}: {value}")
    
    print("\n" + "=" * 50)
    print("優化配置")
    print("=" * 50)
    for key, value in optimizer.get_config_summary().items():
        print(f"{key}: {value}")
