from transformers import AutoTokenizer, AutoModelForCausalLM, BitsAndBytesConfig, TextStreamer
import torch
import time
from peft import PeftModel

model_path = r"D:\modelNew\qwen-math-v2.1"
# model_path = r"D:\modelNew\qwen-math"
# model_path = r"D:\modelNew\qwen-math-v2"
# model_path = r"D:\model\Qwen3-4B"

def load_8bit_qwen_model(model_path):
    """8bit量化加载Qwen3-4B模型和分词器"""
    try:
        # 配置8bit量化参数
        bnb_config = BitsAndBytesConfig(
            load_in_8bit=True,  # 启用8bit量化
            bnb_8bit_compute_dtype=torch.float16,  # 计算时使用float16精度（平衡速度和精度）
            bnb_8bit_quant_type="fp8",  # 量化类型
            bnb_8bit_use_double_quant=True,  # 启用双量化（进一步压缩，不影响精度）
        )

        # 加载分词器
        tokenizer = AutoTokenizer.from_pretrained(
            model_path,
            trust_remote_code=True
        )

        # 加载8bit量化模型
        model = AutoModelForCausalLM.from_pretrained(
            model_path,
            quantization_config=bnb_config,  # 应用8bit量化配置
            device_map="auto",  # 自动分配设备（优先GPU）
            trust_remote_code=True,
            dtype=torch.float16  # 基础数据类型
        ).eval()
        # 设置pad_token（Qwen默认无pad_token）
        if tokenizer.pad_token is None:
            tokenizer.pad_token = tokenizer.eos_token

        print("8bit量化模型和分词器加载成功！")
        return model, tokenizer
    except Exception as e:
        print(f"加载失败：{e}")
        return None, None

def calculate_token_speed(start_time, end_time, generated_tokens):
    """计算Token生成速度"""
    if generated_tokens <= 0 or (end_time - start_time) <= 0:
        return 0.0
    return round(generated_tokens / (end_time - start_time), 2)

def get_math_system_prompt():
    """数学问题专用系统提示词（Prompt工程核心）"""
    return """你是一个精通数学的AI助手，专注于准确、高效地解决各类数学问题。"""

def chat_loop(model, tokenizer, max_history=5, max_response_tokens=4096):
    """流式输出对话循环（含数学问题Prompt优化）"""
    if model is None or tokenizer is None:
        print("模型未加载，无法启动对话")
        return
    
    # 初始化对话历史，加入系统提示词（只在首次加载时添加一次）
    history = [{"role": "system", "content": get_math_system_prompt()}]
    
    print("===== 数学问题求解助手（输入 'exit' 退出） =====")
    print("提示：1. 简单数学问题将直接给出简洁答案")
    print("      2. 复杂数学问题将提供详细分步推理")
    print("      3. 流式输出中，模型会逐词生成回复...\n")
    
    while True:
        user_input = input("你（请输入数学问题）: ")
        if user_input.lower() == "exit":
            print("对话结束，再见！")
            break
        if not user_input.strip():
            print("请输入有效的数学问题")
            continue
        
        # 更新对话历史
        history.append({"role": "user", "content": user_input.strip()})
        # 保持历史长度限制（系统提示词始终保留）
        if len(history) > 2 * max_history + 1:  # +1 是因为系统提示词占1个位置
            # 移除最早的用户-助手对话对，保留系统提示词和最新的对话
            history = [history[0]] + history[-2 * max_history:]
        
        try:
            # 构建对话prompt（包含系统提示词）
            prompt = tokenizer.apply_chat_template(
                history,
                tokenize=False,
                add_generation_prompt=True
            )
            
            # 编码输入
            inputs = tokenizer(
                prompt,
                return_tensors="pt",
                truncation=True,
                max_length=2048  # 可根据需要调整，确保能容纳系统提示词+对话历史
            ).to(model.device)
            input_token_count = len(inputs["input_ids"][0])
            
            # 初始化流式输出器
            streamer = TextStreamer(
                tokenizer,
                skip_special_tokens=True,
                decode_kwargs={"clean_up_tokenization_spaces": True}
            )
            
            print("助手: ", end="", flush=True)  # 不换行，准备流式输出
            start_time = time.time()
            
            with torch.no_grad():
                # 生成回复（流式输出）
                outputs = model.generate(
                    **inputs,
                    streamer=streamer,  # 启用流式输出
                    
                    # 结束符配置
                    eos_token_id=tokenizer.eos_token_id,
                    pad_token_id=tokenizer.pad_token_id,
                    
                    # 长度限制（复杂数学问题可能需要更长回复）
                    max_new_tokens=max_response_tokens,
                    
                    # 生成策略优化（针对数学问题调整）
                    temperature=0.6,  # 降低随机性，提高计算准确性
                    do_sample=True,
                    top_p=0.85,
                    repetition_penalty=1.1,  # 适度惩罚重复，避免冗余推理
                    num_beams=1,  # 关闭束搜索，加快生成速度（数学问题准确性优先于多样性）
                )
            
            end_time = time.time()
            
            # 计算统计信息
            total_token_count = len(outputs[0])
            generated_token_count = total_token_count - input_token_count
            speed = calculate_token_speed(start_time, end_time, generated_token_count)
            elapsed_time = round(end_time - start_time, 2)
            
            # 输出统计信息
            print(f"\n[生成统计] 生成Token: {generated_token_count} | 耗时: {elapsed_time}秒 | 速度: {speed} Tokens/秒\n")
            
            # 解码完整回复并更新历史（用于上下文管理）
            full_response = tokenizer.decode(
                outputs[0][input_token_count:],
                skip_special_tokens=True
            ).strip()
            history.append({"role": "assistant", "content": full_response})
        
        except Exception as e:
            print(f"\n生成错误：{e}")
            if history and history[-1]["role"] == "user":
                history.pop()

# 增强版：自定义流式输出器（可选，支持更灵活的格式控制）
class CustomTextStreamer(TextStreamer):
    """自定义流式输出器，可以添加更多格式控制"""
    def __init__(self, tokenizer, skip_special_tokens=True, **decode_kwargs):
        super().__init__(tokenizer, skip_special_tokens, **decode_kwargs)
        self.buffer = []
        
    def on_token(self, token: str, **kwargs):
        """每个token生成时的回调"""
        # 可以在这里添加自定义逻辑，比如换行处理、标点优化等
        print(token, end="", flush=True)
        self.buffer.append(token)
    
    def on_end(self):
        """生成结束时的回调"""
        print()  # 最后换行

if __name__ == "__main__":
    # 加载8bit量化模型
    model, tokenizer = load_8bit_qwen_model(model_path)
    if model and tokenizer:
        # 启动流式对话，最大回复长度4096（足够容纳复杂数学推理）
        chat_loop(model, tokenizer, max_response_tokens=200)