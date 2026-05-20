# 天眼查 CLI 背调工具 — 设计文档

> Date: 2026-04-23
> Source: HAR 逆向 (`nianbao.tianyancha.com.har`, 3113 请求 / 183 独立 API)
> Audience: Claude Code Agent + 人类工程师

## 1. 目标

构建一个可在终端 / Agent 中调用的**天眼查企业、个人、集团背调工具**,具备:

- 完整覆盖 HAR 中 183+ 真实接口,外加从 JS/HTML 中挖掘出的隐藏接口
- 输出 Agent 友好(默认 JSON,稳定 schema,清晰退出码)
- 强重试、强错误处理、失败诊断清楚
- 可生成图表(终端 ASCII + PNG)
- 可生成完整 Markdown 背调报告
- 最终封装为 Claude Code Skill

## 2. 架构

多文件 Python 包结构(避免单文件 3000 行难维护):

```
tianyanchacli/
├── tyc/                        # 主包
│   ├── __init__.py
│   ├── __main__.py             # python -m tyc 入口
│   ├── cli.py                  # argparse 调度,子命令注册
│   ├── config.py               # ~/.tyc/auth.json, env 读写
│   ├── http.py                 # httpx 客户端 + 重试 + 错误规范
│   ├── errors.py               # 异常类,退出码常量
│   ├── jwt_util.py             # JWT 解码(检查 token 过期)
│   ├── output.py               # JSON/pretty/csv/md 输出封装
│   ├── charts.py               # plotext + matplotlib 桥接
│   ├── logger.py               # stderr 日志(不污染 stdout)
│   ├── api/                    # API 层:每组一个文件,纯函数
│   │   ├── __init__.py
│   │   ├── auth.py             # getUserInfo, getUserStates, rightsType, base/query
│   │   ├── search.py           # suggest, filter, batch-search relevant
│   │   ├── company.py          # appComIcV4, baseinfoV5, realtime, newdim/info, snapshot
│   │   ├── equity.py           # shareholders, branches, invest, control, actual, beneficiary, stockChange
│   │   ├── annual.py           # annual report list/detail/all
│   │   ├── judicial.py         # 诉讼/开庭/被执行/失信/立案 + 7 个分布统计
│   │   ├── history.py          # historyCompanyBackground / historyJudicialRisk / historyHumanJudicialRisk
│   │   ├── ip.py               # patent, trademark, software, copyright, icp
│   │   ├── listed.py           # 上市公司 18+ 接口
│   │   ├── finance.py          # financialAnalysis, financialClues, listedCompany/financial
│   │   ├── business.py         # license, recruit, weibo, wechat, bid, 行政检查, 资质证书, 进出口, 土地
│   │   ├── dev.py              # financing, team, competitor, investor, honor, scienceTech
│   │   ├── news.py             # 舆情 hot / sentiment / related / human news
│   │   ├── human.py            # 个人 modules, risk, partner, office, employment
│   │   ├── group.py            # humanGroup
│   │   ├── similar.py          # same-phone, similar, peer, same-industry/city, recommend
│   │   ├── monitor.py          # 监控
│   │   ├── batch.py            # 批量查
│   │   └── raw.py              # 任意接口直调(兜底)
│   ├── commands/               # 用户命令层:组合 + 渲染
│   │   ├── __init__.py
│   │   ├── auth_cmd.py
│   │   ├── search_cmd.py
│   │   ├── company_cmd.py
│   │   ├── equity_cmd.py
│   │   ├── annual_cmd.py
│   │   ├── judicial_cmd.py
│   │   ├── ip_cmd.py
│   │   ├── listed_cmd.py
│   │   ├── business_cmd.py
│   │   ├── human_cmd.py
│   │   ├── group_cmd.py
│   │   ├── news_cmd.py
│   │   ├── similar_cmd.py
│   │   ├── batch_cmd.py
│   │   ├── dossier_cmd.py      # 组合命令:company-dossier / human-dossier / group-dossier / risk-report
│   │   └── raw_cmd.py
│   └── data/
│       └── endpoints.json      # 打包进去的接口数据库(从 HAR 生成)
├── tools/
│   └── har_to_endpoints.py     # HAR → endpoints.json 脚本(开发用)
├── docs/
│   ├── API.md                  # 完整 API 文档(自动生成)
│   └── superpowers/specs/...   # 本文件
├── skill/
│   └── SKILL.md                # Claude Code skill
├── requirements.txt
├── pyproject.toml              # 可选(pip install -e . 支持)
├── README.md
└── tyc                         # Shebang 脚本,symlink 到 tyc/__main__.py
```

### 运行方式

```bash
# 单文件脚本运行(用户选的方式):python -m tyc 或 ./tyc
python -m tyc company 869659751 --pretty
./tyc judicial 869659751 --chart sankey --pretty
```

安装依赖一次即可,包本身不需要 pip install。

## 3. 鉴权与凭证管理

### 3.1 凭证字段

- `X-AUTH-TOKEN`: JWT,sub=手机号,iat/exp 时间戳,HS512 签名
- `X-TYCID`: UUID,设备 ID,一般绑定 token

### 3.2 来源优先级(高 → 低)

1. 命令行 `--token / --tycid`
2. 环境变量 `TYC_AUTH_TOKEN / TYC_TYCID`
3. 配置文件 `~/.tyc/auth.json`

### 3.3 生命周期管理

- `tyc auth set --token=... --tycid=...` 落盘配置
- `tyc auth check` 解码 JWT,打印手机号 / 签发时间 / 过期时间 / 剩余有效期
- `tyc auth clear` 清除配置
- 每次请求前在客户端 side 先检查 JWT 是否即将过期(<1 小时),即过期直接抛 `AuthExpiredError` 不发请求

### 3.4 Agent 遇到鉴权失败时的行为

- 退出码 2:未认证(完全无 token)
- 退出码 3:认证失效(token 过期或被服务器拒绝)
- stderr 输出固定格式:

```
TYC_AUTH_REQUIRED: 需要用户提供 X-AUTH-TOKEN 和 X-TYCID
获取方法(请指引用户):
  1. 在浏览器打开 https://www.tianyancha.com 并登录
  2. F12 打开 DevTools → Network
  3. 刷新页面,在任一 api.* 请求的请求头中找:
     - X-AUTH-TOKEN: 长 JWT(eyJ 开头)
     - X-TYCID: 32 位 UUID
  4. 拿到后运行:
     tyc auth set --token=<JWT> --tycid=<UUID>
```

Agent 看到此前缀后应直接向用户索取这两个值。

## 4. HTTP 客户端与重试

### 4.1 默认 headers

每个请求附带(从 HAR 还原):

```
User-Agent: Mozilla/5.0 ... Chrome/147 ... (最新版本)
Accept: application/json, text/plain, */*
Accept-Language: zh-CN,zh;q=0.9,en;q=0.8
Origin: https://www.tianyancha.com
Referer: https://www.tianyancha.com/
version: TYC-Web
sec-ch-ua: "Google Chrome";v="147", "Not.A/Brand";v="8", "Chromium";v="147"
sec-ch-ua-mobile: ?0
sec-ch-ua-platform: "macOS"
X-AUTH-TOKEN: <JWT>
X-TYCID: <UUID>
```

### 4.2 重试策略

| 错误类型 | 行为 |
|---|---|
| 网络超时 / 连接失败 | 指数退避重试 3 次,base=0.5s,max=8s |
| HTTP 429(限流) | 解析 `Retry-After` 或退避 5s、15s、30s;最多 3 次 |
| HTTP 5xx | 退避重试 3 次 |
| HTTP 401 | 立刻抛 `AuthExpiredError`,不重试 |
| HTTP 403 | 抛 `ForbiddenError`,不重试 |
| `state=error` 且 `message` 含"风控" | 抛 `RiskControlError`,不重试,提示用户可能触发反爬 |
| `state=error` 其它 | 抛 `ApiError`,不重试 |
| `errorCode=-500 / 401X` | 视为认证失效,抛 `AuthExpiredError` |
| JSON 解析失败 | 重试 1 次(可能是断流),再失败抛 `ProtocolError` |

### 4.3 断路器

单命令内连续 5 个请求返回认证失效 → 直接熔断,提示 agent 停止批量调用。

### 4.4 并发与节流

- 默认串行(稳妥)
- `--concurrency N`(最大 5)可并发,内部用 `httpx.AsyncClient` + `asyncio.Semaphore`
- 全局节流:默认 5 请求/秒(可 `TYC_RATE=10` 调整)

### 4.5 日志

- 默认安静,只输出结果到 stdout
- `--verbose / -v`:stderr 打印每个请求 method/url/耗时/status
- `--debug`:stderr 打印完整请求/响应(调试用)
- 日志永远不混进 stdout(Agent 解析 JSON 不被污染)

## 5. 错误规范(Agent-first)

### 5.1 退出码

| 码 | 含义 |
|---|---|
| 0 | 成功 |
| 1 | 参数错误(argparse 错、缺必选参数) |
| 2 | 未认证(无 token) |
| 3 | 认证失效(token 过期 / 被拒) |
| 4 | API 业务错误(state=error) |
| 5 | 网络错误(重试耗尽) |
| 6 | 限流熔断 |
| 7 | 风控拦截 |
| 8 | 资源不存在 / 参数无匹配 |
| 99 | 未知错误 |

### 5.2 错误输出格式

stdout 永远是 JSON(即使是失败):

```json
{
  "ok": false,
  "error": {
    "code": "AUTH_EXPIRED",
    "message": "JWT token has expired at 2026-04-21 12:00:00",
    "exit_code": 3,
    "retryable": false,
    "hint": "运行 tyc auth set --token=... --tycid=..."
  },
  "data": null,
  "meta": {
    "endpoint": "capi.tianyancha.com/cloud-judicial-risk/judicialCase/list/v2",
    "request_id": "..."
  }
}
```

成功格式:

```json
{
  "ok": true,
  "error": null,
  "data": { /* 业务数据 */ },
  "meta": {
    "endpoint": "...",
    "count": 10,
    "total": 234,
    "page": 1,
    "elapsed_ms": 345
  }
}
```

## 6. 命令清单(总计 80+ 子命令)

完整清单详见附录 A。核心分组:

- **auth** (4):set / check / clear / whoami
- **search** (4):company / human / suggest / advanced
- **company** (6):basic / snapshot / peer / realtime / atlas / updateLog
- **equity** (10):shareholders / branches / invest / control / actual / beneficiary / change / contribution / stockChange / regCapital
- **annual** (3):list / detail / all
- **judicial** (18):case / lawsuit / courtNotice / courtRegister / courtAnnouncement / litigation / executed / statistic / analysis + 7 分布图
- **history** (12):commerce / officer / staff / holder-mirror / foreignInv / lawsuit / court / hearing / executed / human-legal / human-holder / human-officer / human-positions
- **ip** (10):patent / trademark / software / copyright / icp / patent-stat / trademark-stat / trademark-doc
- **listed** (20):basic / corpBasic / stock-daily / stock-basic / top10 / holders / dividend / executives / senior-stat / announcement / announcement-stat / financial / prospectus / guarantee / illegal / a-share / share-structure / core-theme / equity-change / hk-report / issue-related / bonus / holding-company
- **finance** (3):analysis / clues / overview
- **business** (18):license / license-history / recruit / recruit-stat / weibo / wechat / bid / check-list / product-qc / certification-qc / double-check / tax-credit / certificate / land / import-export / standard / ranking / announcement-report / supply / client / taxpayer
- **dev** (8):financing / team / competitor / investor / biz-line / honor / science-tech / atlas
- **news** (6):list / sentiment-ratio / sentiment-trend / hot / related-top / human-news
- **human** (10):detail / risk / partner / office / positions / employment / group / news / analysis-config / modules
- **group** (3):list / tags / members
- **similar** (9):same-phone / similar / peer / same-industry / same-city / related / new-company / hot / recommend
- **monitor** (7):state / check / dynamic / brief-dynamic / focus-list / exist / pop
- **batch** (8):match / match-import / state / record-list / record-detail / excel-list / export-fields / example
- **dossier** (4) — 组合命令:company / human / group / risk-report
- **raw** (2):get / post(兜底)

### 组合命令(dossier)设计

`tyc dossier company <id>` 会并发调用:
- appComIcV4(基本信息)
- shareholders, branches, actual-controller, beneficiary
- judicial/case, judicial/lawsuit, executed
- patent, trademark(if any)
- news/hot, sentiment-ratio
- honor(荣誉)
- peer(同行对比)

然后输出一份结构化的背调报告,默认 JSON,`--md` 时输出 Markdown(可直接粘到飞书/钉钉)。

## 7. 输出与渲染

### 7.1 格式选项

- `--json`(默认):{ok, data, error, meta} 结构
- `--pretty`:Rich 表格(人类可读)
- `--md`:Markdown 表格(报告用)
- `--csv <file>` / `--tsv <file>`:导出
- `--yaml`:YAML 输出(可选)

### 7.2 图表

- `--chart ascii`:终端 plotext 柱/线/饼/点
- `--chart png <file>`:matplotlib 生成 PNG
- `--chart html <file>`:pyecharts(可选)输出交互式 HTML

支持的图:
- 司法案件按类型/原因/年份/地区/身份分布(饼/柱)
- 司法案件趋势(折线)
- 股权结构(饼 + 层级)
- 财务指标多年趋势(多折线)
- 专利/商标申请年份(柱)
- 舆情情感比(饼) + 趋势(折线)

## 8. 接口数据库 `endpoints.json`

由 HAR → 脚本生成,包含每个接口:

```json
{
  "id": "judicial.case.list",
  "method": "POST",
  "host": "capi.tianyancha.com",
  "path": "/cloud-judicial-risk/judicialCase/list/v2",
  "category": "judicial",
  "description": "司法案件列表",
  "params": {
    "gid": {"type": "string", "required": true, "desc": "公司 ID"},
    "pageSize": {"type": "int", "default": 10},
    "pageNum": {"type": "int", "default": 1},
    "caseType": {"type": "string", "default": "-100"},
    ...
  },
  "response_example": "{...}",
  "notes": "需要 VIP 权限才能返回非脱敏数据"
}
```

这份文件会:
1. 打包进 `tyc/data/endpoints.json`(运行时用)
2. 由脚本生成为 `docs/API.md`(给人看)
3. 给 Agent 读,方便它知道每个命令的参数

## 9. Claude Code Skill 封装

`skill/SKILL.md` 前置 matter + 说明:

```markdown
---
name: tianyancha
description: 企业/个人/集团背调工具。可查询公司工商信息、股权、司法风险、知识产权、上市数据、舆情;生成图表和完整背调报告。需用户提供 X-AUTH-TOKEN 和 X-TYCID。
---

# 天眼查背调

## 可用命令
<所有子命令 + 示例>

## 鉴权
<如何引导用户取 token>

## 常见任务
- 背调一家公司: tyc dossier company <gid>
- 查法律风险: tyc judicial case <gid> --chart ascii
- ...
```

## 10. 实现顺序(进入 writing-plans 时细化)

1. HAR 深度解析 → `endpoints.json`(含 JS 文件中的额外接口)
2. 骨架:config, errors, http, logger, output
3. api/ 逐组实现(先 company/search/auth,再铺开)
4. commands/ 逐组实现
5. charts 模块
6. dossier 组合命令
7. 自动生成 docs/API.md
8. 用用户 token 做 smoke test
9. skill/SKILL.md

## 附录 A:完整命令清单

(生成到 README.md,此处略)

## 附录 B:HAR 解析统计

- 总请求:3113
- API 请求(去除静态资源、OPTIONS、追踪):651
- 独立接口:183(根据 method + host + path 去重)
- 主要 host:
  - capi.tianyancha.com(主 API)
  - napi-huawei.tianyancha.com(用户/登录/SEO)
  - cloud-gateway.tianyancha.com(网关)
  - soptotp.tianyancha.com(OTP)
  - nianbao.tianyancha.com(年报前端)
- 覆盖操作:搜索公司、查看公司详情(多家)、查看人员详情、查看集团、批量查、年报详情
