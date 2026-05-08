# -*- coding: utf-8 -*-
"""
Qwen-Math 8bit量化模型 FastAPI服务
优化点：
1. 整合single_chat中的系统提示词+apply_chat_template构建prompt逻辑
2. 修复API启动时GPU显存不足导致的ValueError异常
3. 增加本地控制台输出用户问题和模型回答
4. 优化prompt构建逻辑，提升数学问题回答质量
"""
import os
import torch
from transformers import (
    AutoModelForCausalLM,
    AutoTokenizer,
    BitsAndBytesConfig
)
from fastapi import FastAPI, HTTPException, Request  
from contextlib import asynccontextmanager
from pydantic import BaseModel
import uvicorn
from typing import List, Optional
import time
import uuid
import logging

# 配置日志格式（包含时间、级别、具体信息）
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(levelname)s - %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S"
)
logging.getLogger().handlers[0].formatter = logging.Formatter(
    "%(asctime)s - %(levelname)s - %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S"
)
logger = logging.getLogger("qw-math-api")

# ======================== 核心配置（根据你的环境修改） ========================
MODEL_PATH = r"D:\modelNew\qwen-math-v2.1"  # 模型本地路径或HuggingFace名称
DEVICE = "cuda" if torch.cuda.is_available() else "cpu"
PORT = 8888
HOST = "0.0.0.0"
MAX_INPUT_LENGTH = 2048  # 输入最大长度（和single_chat保持一致）

# ======================== 显存优化（关键：解决API环境显存占用问题） ========================
# 限制PyTorch显存预分配，避免API进程抢占资源
os.environ["PYTORCH_CUDA_ALLOC_CONF"] = "expandable_segments:True"
# 禁用CUDA缓存预加载
os.environ["CUDA_MODULE_LOADING"] = "LAZY"
# 加载模型前清空GPU缓存
torch.cuda.empty_cache() if torch.cuda.is_available() else None

# ======================== 全局变量（单例模型，避免重复加载） ========================
model = None
tokenizer = None

# ======================== 数学专用系统提示词（复用single_chat中的核心逻辑） ========================
def get_math_system_prompt():
    """数学问题专用系统提示词（Prompt工程核心）"""
    return """你是一个精通数学的AI助手，专注于准确、高效地解决各类数学问题。
- 简单数学问题直接给出简洁答案
- 复杂数学问题提供详细分步推理
- 严格按照数学逻辑推导，确保计算过程和结果的准确性"""

# ======================== FastAPI 实例化 ========================
app = FastAPI(
    title="Qwen-Math 8bit API服务",
    description="基于8bit量化的Qwen-Math模型推理API（优化prompt构建）",
    version="1.1"
)

# ======================== 请求体模型 ========================
class InferenceRequest(BaseModel):
    prompt: str          # 输入提示词
    max_new_tokens: int = 200  # 生成最大长度
    temperature: float = 0.6   # 生成温度
    top_p: float = 0.85        # 采样top_p

# ======================== OpenAI 兼容的请求/响应模型定义 =====================
class OpenAIChatMessage(BaseModel):
    """OpenAI 格式的单条消息"""
    role: str  # user/assistant/system
    content: str

class OpenAIChatCompletionRequest(BaseModel):
    """OpenAI 兼容的聊天请求体"""
    model: str  # 模型名（本地不校验，仅占位）
    messages: List[OpenAIChatMessage]  # 对话历史
    temperature: Optional[float] = 0.6
    top_p: Optional[float] = 0.85
    max_tokens: Optional[int] = 204 # OpenAI 用 max_tokens，对应你的 max_new_tokens
    stream: Optional[bool] = False  # 暂不实现流式，保持格式兼容

class OpenAIChatCompletionResponseChoice(BaseModel):
    """响应中的 choices 项"""
    index: int = 0
    message: OpenAIChatMessage
    finish_reason: str = "stop"

class OpenAIChatCompletionUsage(BaseModel):
    """响应中的 usage 项"""
    prompt_tokens: int
    completion_tokens: int
    total_tokens: int

class OpenAIChatCompletionResponse(BaseModel):
    """完整的 OpenAI 格式响应"""
    id: str
    object: str = "chat.completion"
    created: int
    choices: List[OpenAIChatCompletionResponseChoice]
    usage: OpenAIChatCompletionUsage

# ======================== 模型加载函数（复用你原本能运行的逻辑） ========================
def load_qwen_math_model():
    """加载8bit量化的Qwen-Math模型，保持和纯脚本一致的配置"""
    global model, tokenizer
    
    # 8bit量化配置（核心：和你纯脚本一致，仅新增兼容API的兜底参数）
    bnb_config = BitsAndBytesConfig(
        load_in_8bit=True,
        llm_int8_enable_fp32_cpu_offload=True,  # API环境兜底参数
        llm_int8_threshold=6.0,
        llm_int8_skip_modules=None,
        bnb_4bit_compute_dtype=torch.float16,
    )

    try:
        # 加载Tokenizer
        tokenizer = AutoTokenizer.from_pretrained(
            MODEL_PATH,
            trust_remote_code=True,
            padding_side="right",
            truncation_side="left",
            use_fast=False,
            cache_dir="./model_cache"  # 模型缓存目录，避免重复下载
        )
        
        # 设置pad_token（Qwen默认无pad_token，复用single_chat逻辑）
        if tokenizer.pad_token is None:
            tokenizer.pad_token = tokenizer.eos_token
        
        # 加载8bit模型（和你纯脚本一致的device_map配置）
        model = AutoModelForCausalLM.from_pretrained(
            MODEL_PATH,
            trust_remote_code=True,
            quantization_config=bnb_config,
            device_map="auto",  # 保持和纯脚本一致
            dtype=torch.float16,
            low_cpu_mem_usage=True,  # 减少CPU内存占用
            cache_dir="./model_cache"
        )
        
        # 推理优化：禁用梯度计算，节省显存
        model.eval()
        for param in model.parameters():
            param.requires_grad = False
        
        print(f"✅ 模型加载成功！设备分配: {model.hf_device_map if hasattr(model, 'hf_device_map') else DEVICE}")
        return model, tokenizer
    
    except Exception as e:
        print(f"❌ 模型加载失败: {str(e)}")
        raise e

# ======================== API生命周期事件 ========================
@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    替代弃用的on_event：
    - yield前：启动时加载模型（仅一次）
    - yield后：关闭时清理资源
    """
    global model, tokenizer
    # 启动逻辑（对应原startup_event）
    if model is None or tokenizer is None:
        model, tokenizer = load_qwen_math_model()
    yield  # 分界点：启动完成，开始处理请求
    # 关闭逻辑（对应原shutdown_event）
    if torch.cuda.is_available():
        torch.cuda.empty_cache()  # 清理GPU显存
    model = None
    tokenizer = None
    print("✅ 资源清理完成")

# 初始化FastAPI时绑定lifespan
app = FastAPI(
    title="Qwen-Math 数学大模型 API",
    lifespan=lifespan  # 关键：绑定生命周期管理器
)

# ======================== 推理API接口（核心优化） ========================
@app.post("/v1/chat/completions", summary="OpenAI兼容 - Qwen-Math数学推理")
async def openai_chat_completions(api_request: OpenAIChatCompletionRequest, request: Request):
    """
    完全兼容 OpenAI 的聊天接口（优化prompt构建逻辑）
    核心改进：复用single_chat中的system prompt + apply_chat_template构建方式
    """
    # 1. 获取调用方信息（日志用）
    client_ip = request.client.host
    client_port = request.client.port
    user_agent = request.headers.get("User-Agent", "未知")
    logger.info(f"收到调用请求 - IP: {client_ip}:{client_port} | 客户端: {user_agent}")

    # 2. 前置检查
    if model is None or tokenizer is None:
        logger.error(f"调用失败 - IP: {client_ip} | 原因：模型未加载")
        raise HTTPException(status_code=503, detail="模型未加载，无法推理")
    if not api_request.messages:
        logger.error(f"调用失败 - IP: {client_ip} | 原因：messages为空")
        raise HTTPException(status_code=400, detail="messages 不能为空")

    # 3. 提取用户原始输入（复用single_chat逻辑，优先取最后一条用户消息）
    user_messages = [msg for msg in api_request.messages if msg.role == "user"]
    if not user_messages:
        logger.error(f"调用失败 - IP: {client_ip} | 原因：无用户消息")
        raise HTTPException(status_code=400, detail="未找到用户消息（role=user）")
    user_prompt = user_messages[-1].content.strip()  # 仅取最后一条用户消息
    
    # ======== 新增：本地控制台打印用户问题 ========
    print("\n" + "="*80)
    print(f"📩 用户提问 (IP: {client_ip}):")
    print(f"内容：{user_prompt}")
    print(f"参数：temperature={api_request.temperature}, top_p={api_request.top_p}, max_tokens={api_request.max_tokens}")
    print("="*80)
    logger.info(f"处理请求 - IP: {client_ip} | 用户问题: {user_prompt[:50]}...")

    try:
        # 4. 构建prompt（核心优化：复用single_chat的逻辑）
        # 4.1 构建包含系统提示词的消息列表
        messages = [
            {"role": "system", "content": get_math_system_prompt()},
            {"role": "user", "content": user_prompt}
        ]
        
        # 4.2 使用apply_chat_template构建标准化prompt（和single_chat完全一致）
        prompt = tokenizer.apply_chat_template(
            messages,
            tokenize=False,
            add_generation_prompt=True  # 关键：添加生成提示词，符合Qwen格式要求
        )
        
        # 4.3 编码输入（复用single_chat的配置）
        inputs = tokenizer(
            prompt,
            return_tensors="pt",
            truncation=True,
            max_length=MAX_INPUT_LENGTH  # 和single_chat保持一致的2048
        ).to(model.device)  # 使用model.device而非固定DEVICE，适配auto分配
        
        # 4.4 计算输入token数（复用single_chat逻辑）
        prompt_token_count = len(inputs["input_ids"][0])
        start_time = time.time()

        # 5. 模型推理（性能优化：保持和single_chat一致的生成策略）
        with torch.no_grad():
            outputs = model.generate(
                **inputs,
                max_new_tokens=api_request.max_tokens,
                temperature=api_request.temperature,
                top_p=api_request.top_p,
                do_sample=True,
                pad_token_id=tokenizer.pad_token_id,
                eos_token_id=tokenizer.eos_token_id,
                repetition_penalty=1.1,  # 适度惩罚重复，避免冗余推理
                num_beams=1,  # 关闭束搜索，加快生成速度（数学问题准确性优先）
                use_cache=True,
            )

        # 6. 解码结果（仅提取生成部分）
        generated_content = tokenizer.decode(
            outputs[0][prompt_token_count:],
            skip_special_tokens=True
        ).strip()
        completion_token_count = len(outputs[0]) - prompt_token_count
        total_time = round(time.time() - start_time, 2)
        
        # ======== 新增：本地控制台打印模型回答 ========
        print(f"\n🤖 模型回答 (耗时: {total_time}秒):")
        print(f"内容：{generated_content}")
        print(f"Token统计：提问{prompt_token_count}个 | 回答{completion_token_count}个 | 总计{prompt_token_count + completion_token_count}个")
        print("="*80 + "\n")

        # 7. 构造OpenAI格式响应
        response = OpenAIChatCompletionResponse(
            id=f"chat-{uuid.uuid4().hex[:8]}",
            created=int(time.time()),
            choices=[
                OpenAIChatCompletionResponseChoice(
                    message=OpenAIChatMessage(role="assistant", content=generated_content)
                )
            ],
            usage=OpenAIChatCompletionUsage(
                prompt_tokens=prompt_token_count,
                completion_tokens=completion_token_count,
                total_tokens=prompt_token_count + completion_token_count
            )
        )

        # 8. 记录成功日志
        logger.info(
            f"调用成功 - IP: {client_ip} | 生成Token数: {completion_token_count} | "
            f"耗时: {total_time}秒 | 总Token数: {prompt_token_count + completion_token_count}"
        )

        return response.model_dump()

    except Exception as e:
        # ======== 新增：异常时也打印错误信息 ========
        print(f"\n❌ 推理出错 (IP: {client_ip}): {str(e)}")
        print("="*80 + "\n")
        logger.error(f"调用失败 - IP: {client_ip} | 原因: {str(e)}")
        raise HTTPException(status_code=500, detail=f"推理失败: {str(e)}")

@app.get("/check", summary="检查")
async def health_check():
    """检查模型是否加载成功"""
    if model is not None and tokenizer is not None:
        return {"code": 200, "msg": "服务正常", "model_loaded": True}
    else:
        return {"code": 503, "msg": "模型未加载", "model_loaded": False}

# ======================== 主函数（启动服务） ========================
if __name__ == "__main__":
    # 关键：必须设置workers=1、reload=False，避免多进程加载模型
    print(f"\n🚀 启动Qwen-Math API服务...")
    print(f"📡 服务地址: http://{HOST}:{PORT}")
    print(f"🔧 模型路径: {MODEL_PATH}")
    print(f"💻 运行设备: {DEVICE}")
    print(f"⚠️  注意：本地调试请确保workers=1、reload=False\n")
    
    uvicorn.run(
        app="qw_math_api:app",  # 替换为你的文件名（如当前文件是qw_math_api.py）
        host=HOST,
        port=PORT,
        workers=1,  # 模型是单例，只能用1个worker（核心！）
        reload=False,  # 禁止热重载（避免二次加载模型）
        loop="asyncio",  # 异步循环，减少资源占用
        log_level="info"
    )