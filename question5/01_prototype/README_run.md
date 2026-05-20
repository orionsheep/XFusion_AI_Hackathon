# PPTSight 可运行原型系统说明

## 目录

核心代码位于：

`可运行的软件原型系统/PPTSight`

主要内容：

- `backend/`：FastAPI 后端、文档解析、检索、问答、benchmark 批量生成。
- `frontend/`：React + Vite 前端控制台。
- `scripts/run_benchmark.py`：命令行 benchmark JSON 生成与本地评估入口。
- `sample_resource/`：演示所需样例文档、question_set 模板、benchmark evaluator。
- `storage/app.db`：已预置索引库，便于现场快速打开演示。
- `tests/`：关键回归测试。

## 启动后端

在 `PPTSight` 目录下执行：

```powershell
python -m pip install -r backend/requirements.txt
copy .env.example .env
```

然后编辑 `.env`，填入评测平台提供的模型 API Key。不要把 `.env` 放入提交或公开仓库。

启动后端：

```powershell
python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```

## 启动前端

在 `PPTSight/frontend` 目录下执行：

```powershell
npm install
npm run dev -- --host 127.0.0.1 --port 8796
```

浏览器打开：

```text
http://127.0.0.1:8796/
```

## 快速演示流程

1. 打开首页，展示总览、文档数量、页面索引、研读包。
2. 进入文档管理，点击“加载样例集”或上传新的 PPT/PPTX/PDF。
3. 进入检索问答，输入自然语言问题，展示答案、证据页、文档来源、模型链路。
4. 进入 Benchmark，上传 `sample_resource/json/question_set.json`，生成提交 JSON。
5. 下载 JSON，并说明最终提交 JSON 将以正式测试集重新生成的结果为准。

## 重新生成当前 benchmark JSON

在 `PPTSight` 目录下执行：

```powershell
python scripts/run_benchmark.py --use-llm --llm-timeout 8 --llm-workers 8 --questions <正式测试集question_set.json路径> --output ../../JSON结果文件/final_submission.json
```

如果需要本地评分，并且评委提供标准答案，可将标准答案作为 evaluator 输入；系统实现过程不依赖标准答案。
