# 数学问答系统

课程综合实践项目：**React** 单页应用经开发代理对接业务后端（会话、知识库、评价等）；**Qwen-Math** 以 FastAPI 提供 OpenAI 兼容推理接口；**混元 VL** 脚本用于图片/文档结构化解析，支撑题目与讲义入库扩展。

---

## 项目结构

| 路径 | 说明 |
|------|------|
| `react-basic/react-basic/` | 前端工程（Create React App） |
| `react-basic/react-basic/src/App.js` | 问答、历史、学习档案、知识库只读页 |
| `react-basic/react-basic/src/api.js` | `/api/*` HTTP 封装 |
| `react-basic/react-basic/src/setupProxy.js` | 开发代理：`/api` → 后端；`/kb-local` 聚合本地 JSON |
| `react-basic/react-basic/baike_math/*.json` | 本地题型百科元数据 |
| `算法/算法/qw_math_api.py` | Qwen-Math 8bit + FastAPI，`POST /v1/chat/completions` |
| `算法/算法/qw_test_stream.py` | 命令行流式对话与量化加载 |
| `算法/算法/huanyuan-test.py` | 混元 VL：图像 → Markdown/HTML/LaTeX |
| `math-rag-backend_(2)/math-rag-backend.zip` | RAG 后端压缩包，解压后按其说明部署 |

---

## 功能概览（前端）

- **用户问答**：题型与本地知识库名称联动、LaTeX 快捷插入、步骤与结果展示（MathJax）。
- **会话与登录**：注册、登录、会话创建、发消息、消息列表、评价；字段以后端接口为准。
- **知识库（只读）**：管理员入口口令见 `App.js`（默认 `admin123`）；数据优先来自 `/kb-local`。
- **学习档案与历史**：本地统计、TXT 导出、收藏/置顶/标签、二次方程 Canvas 示意。
- **个性化**：新手/进阶步骤密度、行内/块级公式、浅色/深色主题。

---

## 环境要求

**前端**：Node.js 18.x 或 20.x；npm（或 yarn / pnpm）。

**数学 API**：Python 3.10+；PyTorch（GPU 时与 CUDA 版本匹配）；`transformers`、`accelerate`、`bitsandbytes`、`fastapi`、`uvicorn`、`pydantic` 等（与脚本 import 一致）。模型路径在 `qw_math_api.py` 的 `MODEL_PATH` 中配置（仓库内默认示例：`D:\modelNew\qwen-math-v2.1`）。

---

## 配置说明

**API 与代理**：`react-basic/react-basic/src/api.js` 中开发环境 `BASE_URL` 为空，请求走同源，由 `setupProxy.js` 转发；仓库当前默认上游为 `http://n5fc2258.natappfree.cc`。生产构建前将 `BASE_URL` 与 `setupProxy.js` 的 `target` 改为目标环境地址并重新执行 `npm run build`。

**本地知识库**：JSON 置于 `react-basic/react-basic/baike_math/`，开发态由 `/kb-local` 合并返回。

```json
{
  "title": "二次方程",
  "category": "数学",
  "tags": ["二次方程"],
  "content": "",
  "intro": "",
  "source_url": "https://...",
  "language": "zh"
}
```

**Qwen-Math 服务**：`算法/算法/qw_math_api.py` 顶部配置 `MODEL_PATH`、`PORT`（默认 `8888`）。健康检查：`GET http://<host>:<port>/check`。

---

## 运行方式

**前端开发**

```bash
cd react-basic/react-basic
npm install
npm start
```

浏览器访问 `http://localhost:3000`。代理目标不可达时，登录与发消息请求失败。

**生产构建**

```bash
cd react-basic/react-basic
npm run build
```

产物在 `build/` 目录；与生产环境域名、HTTPS、CORS 策略一并配置。

**Qwen-Math API**

```bash
cd 算法/算法
python qw_math_api.py
```

`uvicorn` 使用 `workers=1`、`reload=False`，单进程加载模型。

**混元解析**

配置 `huanyuan-test.py` 中 `model_name_or_path`、`img_path` 后：

```bash
cd 算法/算法
python huanyuan-test.py
```

输出文件：`test.md`（同目录）。

---

## 相关文档

实现过程、提示词与版本记录见 **`实现过程记录.md`**。

---

## 声明

课程作业用途。模型权重、百科链接、CDN 资源版权归各自权利人。
