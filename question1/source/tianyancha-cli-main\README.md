# tyc — 天眼查命令行背调工具

[![Python](https://img.shields.io/badge/python-3.9%2B-blue)](https://www.python.org/)
[![License](https://img.shields.io/badge/license-MIT-green)](#license)
[![Endpoints](https://img.shields.io/badge/endpoints-213-orange)](docs/API.md)
[![Status](https://img.shields.io/badge/status-beta-yellow)](#)

一个面向 **Agent + 人类** 的终端 CLI,覆盖天眼查 **213 个 API**,逆向自浏览器真实会话的 HAR 抓包。
一条 `tyc dossier company <公司名> --fmt md` 就能产出 12 节结构化 Markdown 背调报告。

**为什么写这个:**
- 天眼查没有公开官方 API,但网页端 capi.tianyancha.com 是完整的 JSON 接口
- 大模型 Agent 需要结构化、稳定、可预测的工具,浏览器点击或爬虫不适合
- 一次 HAR 抓包 → 213 个已知接口 → 统一错误处理 + 重试 + 熔断

---

## 特性

- 🔍 **213 接口覆盖** — 公司基本/股权/年报/司法/IP/上市/舆情/招聘/集团 全维度
- 🤖 **Agent-first 设计** — 默认 JSON 信封,明确退出码,`TYC_AUTH_REQUIRED:` 前缀方便识别鉴权失败
- 🛡️ **强错误处理** — 429/5xx 指数退避重试,401 自动熔断,风控识别后降速提示
- 📊 **终端图表** — ASCII 柱/线/饼图(`plotext`) + PNG 导出(`matplotlib`,支持 CJK 字体)
- 📑 **一键背调** — `dossier company/human/risk` 组合 28/11/18 个接口生成完整报告
- 🧰 **兜底通道** — `raw get/post` 直调任意内部接口,即使 CLI 未封装也能用
- 📦 **零强制依赖** — 核心基于 stdlib,`rich`/`plotext`/`matplotlib` 为可选增强
- 🧩 **Claude Code Skill 原生集成** — 附带 `skill/SKILL.md`,可直接注册为 Agent 技能

---

## 安装

```bash
# 从 GitHub 克隆(私有仓,需 gh auth)
git clone git@github.com:jiangmuran/tianyancha-cli.git
cd tianyancha-cli

# 推荐: pip 安装(注册 `tyc` 命令 + 可选 extras)
pip install -e .                         # 最小依赖,stdlib 即可
pip install -e '.[full]'                 # 带 rich/plotext/matplotlib/yaml

# 或不装,直接运行
python3 -m tyc <command>
./bin/tyc <command>

# 可选: 启用 shell 补全
./bin/tyc completion bash > ~/.bash_completion.d/tyc.sh
./bin/tyc completion zsh > "${fpath[1]}/_tyc"
```

---

## 样本输出

```bash
$ tyc dossier company 小红书 --fmt md | head -30
```

```markdown
# 公司背调报告 — 行吟信息科技（上海）有限公司

> 生成时间: 2026-04-23 23:45:45
> GID: `418971972`

## 一、基本信息

| 字段 | 值 |
| --- | --- |
| 公司名称 | 行吟信息科技（上海）有限公司 |
| 法定代表人 | 任爽 |
| 注册资本 | 1980万人民币 |
| 经营状态 | 存续 |
| 统一社会信用代码 | 91310114074811922G |
| 所属行业 | 专业技术服务业 |
| 成立时间 | 2013-08-02 |
| 英文名 | Xingin Information Technology(Shanghai)Co.,Ltd. |
...

## 二、股权结构

### 股东 (共 2 个,展示 2 个)
| 股东 | 持股比例 | 认缴金额 | 实缴金额 |
| --- | --- | --- | --- |
| 毛文超 | 80% | 1584万元人民币 | 80万元人民币 |
| 瞿芳 | 20% | 396万元人民币 | 20万元人民币 |
```

完整报告包含 **12 节**:基本信息、股权结构、对外投资、分支机构、历年年报、司法风险、知识产权、舆情、融资历史、荣誉资质、许可证、招投标。

---

## 快速上手

### 1. 配置凭证

CLI 不做登录,而是要求用户提供 **浏览器里登录后的 token** 和 **设备 ID**:

```bash
# 1. 在浏览器打开并登录 https://www.tianyancha.com
# 2. 按 F12 → Network 标签 → 刷新页面
# 3. 在任意 capi.* 请求的 Request Headers 里,找:
#    - X-AUTH-TOKEN: eyJ 开头的 JWT
#    - X-TYCID: 32 位 UUID
# 4. 写入 CLI 配置:
./bin/tyc auth set --token='eyJ.....' --tycid='840789c0...'

# 5. 验证:
./bin/tyc auth check        # 解码 JWT,查看手机号、过期时间
./bin/tyc auth whoami       # 调用 getUserInfo,验证在线状态
```

凭证位于 `~/.tyc/auth.json`(权限 `600`)。也可走环境变量:

```bash
export TYC_AUTH_TOKEN='eyJ...'
export TYC_TYCID='840789c0...'
```

### 2. 常用命令

```bash
# 搜索
./bin/tyc search suggest 阿里巴巴

# 公司基本信息(gid 是天眼查内部数字 ID)
./bin/tyc company detail 869659751
./bin/tyc company detail 869659751 --fmt pretty    # 表格视图
./bin/tyc company detail 869659751 --fmt md        # Markdown

# 股权结构
./bin/tyc equity shareholders 869659751
./bin/tyc equity beneficiary 869659751             # 最终受益人
./bin/tyc equity actual 869659751                  # 实际控制人
./bin/tyc equity branches 869659751                # 分支机构

# 年报
./bin/tyc annual all 869659751
./bin/tyc annual detail 869659751 <reportId>

# 司法风险(带图表)
./bin/tyc judicial case 869659751
./bin/tyc judicial case-type 869659751 --chart ascii
./bin/tyc judicial case-trends 869659751 --png trends.png
./bin/tyc judicial lawsuit-stat 869659751

# 知识产权
./bin/tyc ip patent 869659751
./bin/tyc ip trademark 869659751
./bin/tyc ip icp 869659751

# 上市公司
./bin/tyc listed top10 869659751                   # 十大股东
./bin/tyc listed senior 869659751                  # 高管
./bin/tyc listed financial 869659751               # 财务报表
./bin/tyc listed bonus 869659751                   # 分红

# 经营状态
./bin/tyc business license 869659751               # 许可证
./bin/tyc business recruit 869659751               # 招聘
./bin/tyc business bid 869659751                   # 招投标

# 舆情
./bin/tyc news list 869659751
./bin/tyc news sentiment-ratio 869659751 --chart ascii

# 个人背调(hgid + cgid)
./bin/tyc human detail 2350585864 2350585863
./bin/tyc human risk 2350585864 2350585863
./bin/tyc human employment 2350585864 2350585863

# 集团
./bin/tyc group list <pid> 2350585864 2350585863

# 相似公司
./bin/tyc similar same-phone 869659751
./bin/tyc similar similar 869659751

# 批量查
./bin/tyc batch match --text='阿里,腾讯,字节'
./bin/tyc batch record-list

# 完整背调报告(组合接口)
./bin/tyc dossier company 869659751 > dossier.json
./bin/tyc dossier human 2350585864 2350585863
./bin/tyc dossier risk 869659751

# 任意接口直调(CLI 没封装时用)
./bin/tyc raw get capi.tianyancha.com /cloud-xxx/foo -q gid=869659751 -q page=1
./bin/tyc raw post capi.tianyancha.com /cloud-xxx/foo -d '{"gid": "869659751"}'

# 查看所有内置接口
./bin/tyc endpoints
./bin/tyc endpoints --category judicial
./bin/tyc endpoints --search patent

# 查看单个接口的完整文档 + 调用示例
./bin/tyc docs /cloud-intellectual-property/patent/patentListV7
./bin/tyc docs 商标                # 关键词匹配

# 预演 dossier 会调哪些接口(不发网络请求)
./bin/tyc dossier company 869659751 --dry-run
./bin/tyc dossier risk 869659751 --dry-run
./bin/tyc dossier human 123 456 --dry-run
```

---

## 输出格式

| --fmt | 说明 |
|---|---|
| `json`(默认) | 稳定信封 `{ok, data, error, meta}`,Agent 友好 |
| `pretty` | `rich` 表格(需 `rich`) |
| `md` | Markdown 表格 |
| `csv` / `tsv` | 导出表格 |
| `yaml` | YAML(需 `PyYAML`) |
| `raw` | 仅打印原始值 |

### JSON 信封

```json
{
  "ok": true,
  "error": null,
  "data": { ... },
  "meta": { "command": "company.detail" }
}
```

### 错误信封

```json
{
  "ok": false,
  "error": {
    "code": "AUTH_EXPIRED",
    "message": "JWT is expired",
    "exit_code": 3,
    "retryable": false,
    "hint": "重新登录 tianyancha.com 并更新凭证"
  },
  "data": null,
  "meta": { ... }
}
```

同时 stderr 会打印简短诊断。当 `code` 是 `AUTH_MISSING` / `AUTH_EXPIRED` 时,
stderr 额外追加 **`TYC_AUTH_REQUIRED:` 前缀块**,方便 Agent 直接识别并向用户索要凭证。

---

## 退出码

| 码 | 含义 |
|---|---|
| 0 | 成功 |
| 1 | 参数错误 |
| 2 | 未认证(无 token) |
| 3 | 认证失效(JWT 过期或被拒) |
| 4 | API 业务错误(state=error) |
| 5 | 网络错误(重试耗尽) |
| 6 | 限流(HTTP 429 熔断) |
| 7 | 风控拦截 |
| 8 | 资源不存在 |
| 99 | 未知错误 |

---

## 重试与限流

| 情况 | 行为 |
|---|---|
| 网络超时 / 连接失败 | 指数退避重试 3 次 |
| HTTP 429 | 解析 `Retry-After` 或退避 5s/15s/30s,最多 3 次 |
| HTTP 5xx | 退避重试 3 次 |
| HTTP 401 | 立即抛 `AuthExpiredError`,不重试 |
| `state=error` + 登录失败 | 抛 `AuthExpiredError` |
| `state=error` + 含"风控" | 抛 `RiskControlError`,提示降并发/换 IP |
| 连续 5 个 401 | 熔断,终止批量调用 |

全局节流:默认 5 请求/秒,可用 `TYC_RATE=10` 调整,或 `--rate 3` 每命令覆盖。

---

## 目录结构

```
tianyanchacli/
├── tyc/                       # 主包
│   ├── __main__.py            # python -m tyc 入口
│   ├── cli.py                 # argparse 调度
│   ├── config.py              # 凭证 I/O
│   ├── errors.py              # 异常类 + 退出码
│   ├── http.py                # HTTP 客户端 + 重试 + 错误分类
│   ├── jwt_util.py            # JWT 解码
│   ├── output.py              # JSON/pretty/md/csv 输出
│   ├── charts.py              # plotext + matplotlib 图表
│   ├── logger.py              # stderr 日志
│   ├── dossier.py             # 组合背调报告
│   ├── api/                   # 接口层(每组一个文件)
│   │   ├── auth.py            # 用户 / 会话
│   │   ├── search.py          # 搜索
│   │   ├── company.py         # 公司基本信息
│   │   ├── equity.py          # 股权
│   │   ├── annual.py          # 年报
│   │   ├── judicial.py        # 司法
│   │   ├── history.py         # 历史信息
│   │   ├── ip.py              # 知识产权
│   │   ├── listed.py          # 上市公司(30+ 接口)
│   │   ├── business.py        # 经营状态
│   │   ├── dev.py             # 发展/融资
│   │   ├── news.py            # 舆情
│   │   ├── human.py           # 个人
│   │   ├── group.py           # 集团
│   │   ├── similar.py         # 相似公司
│   │   ├── monitor.py         # 监控
│   │   ├── batch.py           # 批量查
│   │   └── raw.py             # 任意接口
│   └── data/
│       └── endpoints.json     # 接口元数据库(供 `tyc endpoints` + Agent 查阅)
├── tools/
│   └── har_to_endpoints.py    # HAR 解析,生成 endpoints.json + API.md
├── docs/
│   ├── API.md                 # 全量 API 文档(自动生成)
│   └── superpowers/specs/...  # 设计文档
├── skill/
│   └── SKILL.md               # Claude Code Skill 封装
├── bin/tyc                    # shell 包装脚本
├── requirements.txt
└── README.md
```

---

## Claude Code Skill

本项目附带 `skill/SKILL.md`,可注册为 Claude Code 的 skill(把 `skill/` 目录作为 plugin 安装,或通过 `/skills` 命令)。
Agent 会自动了解如何调用本 CLI、如何处理鉴权失败、如何分类错误码。

---

## FAQ

**Q: 为什么有些接口返回空?**
A: 大概率是:a) 非 VIP 受限,b) 该公司没有该维度的数据,c) token 权限不足。
所有返回信封里 `vipMessage` / `isLogin` / `errorCode` 字段可以指示原因。

**Q: 提示 RISK_CONTROL 怎么办?**
A: 触发反爬。建议 `--rate 1` 降速、换出口 IP、减少并发,过一会再试。

**Q: gid 从哪来?**
A: 打开天眼查公司详情页,URL 里 `/company/<数字>` 的数字就是 gid。
或用 `tyc search suggest <关键字>` 拿候选。

**Q: 支持哪些 API 没覆盖?**
A: `tyc endpoints` 列出所有已知接口。还没单独封装的,用 `tyc raw get/post` 调。

---

## 开发

### HAR 重新解析(有新抓包时)

```bash
# 1. 浏览器登录天眼查,F12 → Network,点几个页面
# 2. 右键 → Save all as HAR with content → 存到项目根目录
# 3. 运行解析器(自动更新 endpoints.json + docs/API.md)
python3 tools/har_to_endpoints.py <your-capture.har>
```

`.har` 文件不会进 git(见 `.gitignore`),因为里面包含你的 JWT / TYCID / Cookie。

### 跑测试

```bash
# 目前没有正式测试套件(API 依赖外部登录态,难稳定)
# 冒烟:拿一个不存在的 gid,确认返回 NOT_FOUND
./bin/tyc company detail 999999999999
```

### 添加新接口

1. 在 `tyc/data/endpoints.json` 里加一条(参考已有条目的 schema)
2. 在 `tyc/api/<分类>.py` 里写一个薄包装函数
3. 在 `tyc/cli.py` 里注册子命令

或直接用 `tyc raw get/post` 调,不用改代码。

---

## 安全提示

- 🔐 **凭证写在 `~/.tyc/auth.json`(0600 权限),不进 git**
- 🔐 **`.har` 文件含 Cookie/Token,已被 `.gitignore` 屏蔽,不要手动 commit**
- 🔐 **本仓库已清理 HAR 抓包中的手机号 / 设备 UUID / userId**(见 `docs/API.md` 占位符)
- ⚠️ 高并发会触发天眼查风控,建议 `--rate 2` 降速,或用付费 VIP 账号

---

## License

MIT。仅供学习、研究、个人合法背调使用。请遵守天眼查的 Terms of Service 和当地法律法规,
禁止用于恶意爬取、非法倒卖、未授权收集他人信息等用途。
