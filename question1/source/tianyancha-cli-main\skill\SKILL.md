---
name: tianyancha
description: 中国企业/个人/集团背调工具,覆盖天眼查 213 个接口。查公司工商信息、股权、司法风险、知识产权、上市数据、舆情、招聘、融资、集团关系等;含深度背调方法论(穿透实控人、集团图谱、多公司聚类、空壳/诈骗/伪装识别、红旗打分、历史痕迹、交叉验证);可生成 ASCII/PNG 图表和完整 Markdown 背调报告;支持批量查、URL/名字自动解析为 gid。当用户询问某中国公司、机构、个人、集团的背景调查、基本信息、风险、诉讼、专利、股东、投资、年报、上市数据、实际控制人、关联公司、空壳、诈骗、尽调、合作靠谱、集团谱系时使用。
---

# 天眼查背调 Skill

本地 CLI 工具,封装天眼查 213 个接口。启动器位于当前 skill 目录下的 `./tyc`,
实际源码在 `/Users/jmr/projects/tools/tianyanchacli/`。

> **凭证位于 `~/.tyc/auth.json`**(JWT + TYCID,由用户首次 `./tyc auth set` 登记)。

## 🚨 初始化协议(每次调用本 Skill 的第一件事)

**首次需要查数据时,必须先跑 `./tyc auth check` 并把 VIP 状态告知用户**。原因:用户的 VIP 账号可能是**购买/借用**的,存在**随时被封 / 到期 / 掉线**的风险,必须在用户没主动问之前就提醒。

```bash
./tyc auth check
```

这条命令同时做 **两件事**(本地 JWT 检查 + 在线 VIP 探针):

```json
{
  "token_info": { "subject": "1XXXXXXXXXX", "days_remaining": 29.9, "expired": false },
  "vip": {
    "probed": true,
    "is_vip": true,              // 核心字段:是否 VIP
    "is_svip": false,             // 是否 SVIP(更高档)
    "is_enterprise_vip": false,   // 是否 企业 VIP
    "vip_to_time_iso": "2026-06-20 23:59:59",
    "vip_days_remaining": 57.98,
    "tier": "vip",                // none | vip | vip_monthly | svip | enterprise_vip
    "warning": null               // 非 VIP 或即将到期时填
  },
  "status": "ok",
  "warning": null
}
```

### Agent 行为规范(强制)

1. **每次进入 skill 工作时先跑一次** `./tyc auth check`,并向用户播报 **三件事**:
   - JWT 剩余天数(手机号尾 4 位 + `days_remaining`)
   - VIP 档位(`tier`)+ 到期时间(`vip_to_time_iso`)+ 剩余天数
   - 如有 `warning`,**原样转述给用户**
2. **如果 `tier == "none"`**,告知用户:"**当前不是 VIP 账号**,司法分布 / 最终受益人 / 同电话 / 个人风险等深度接口会返回空或支付页,建议开 VIP 再查"。即使用户不想开,也必须先明说,**不要假装深查成功**。
3. **如果 VIP `vip_days_remaining < 7`**,主动提示:"VIP 仅剩 X 天,建议续费或提前做完关键查询"。
4. **如果 `is_vip` 在过去的对话里是 true、这次突然变 false**(账号被封/掉了),立即停止深度查询,告知用户"VIP 已失效,请确认账号状态";不要反复重试。
5. 轻量查询(如 `search suggest`)可以跳过这个协议,但任何 **多跳 Playbook** 或 **`dossier` 命令** 前都必须有一次新鲜的 `auth check` 结果(或本 session 早先已跑过)。

### 何时 **不需要** 再跑 check
- 同一个 session 内上一次 `auth check` 距离现在 < 30 分钟,且上次状态是 `ok` + VIP 非即将过期
- 用户只要求"告诉我天眼查怎么用"这种纯讲解,不真实发 API

### 跳过 VIP 在线探针
如果网络不通或用户明确说"只要本地检查 JWT",用:
```bash
./tyc auth check --no-vip-probe
```

---

## 何时使用

### 浅查 — 一条 dossier 就够
- 用户提到某个**中国公司、机构、个人或集团**,需要查基本工商信息、股权结构、分支机构、对外投资、年报
- 用户问**风险**(诉讼、开庭、失信、被执行、工商变更、行政处罚)
- 用户问**知识产权**(专利、商标、软著、ICP 备案)
- 用户问**上市**(股价、分红、十大股东、高管、公告、财报、质押)
- 用户问**舆情 / 新闻**、**融资、团队、竞品、荣誉**
- 用户问**人员背调**(任职、合作伙伴、关联风险)
- 用户提供公司 URL(`https://www.tianyancha.com/company/<gid>`)希望了解信息

### 深查 — 必须走方法论(见"深度背调方法论"章节)
以下关键词出现时,**不要**只发一条 `dossier company`,按 Playbook 组合多跳查询:

- **穿透**、**实控人**、**真正的老板** → Playbook 1(多层股权穿透)
- **集团**、**关联公司**、**谱系**、**生态** → Playbook 2(集团图谱)
- **空壳**、**诈骗**、**骗子**、**伪装**、**雷**、**跑路** → Playbook 3 + 4(聚类 + 红旗)
- **尽调**、**全面调查**、**深入背调**、**能不能合作/投资** → Playbook 8(场景组合)
- **这个人/公司以前干过什么** → Playbook 5(实控人其他作品) + Playbook 6(时间线)
- **他们说 XX 是真的吗** → Playbook 7(交叉验证)

## 调用

```bash
# 启动器位于 skill 目录,自动 cd 到项目路径
./tyc <command>
# 也可直接 python -m tyc(从 /Users/jmr/projects/tools/tianyanchacli 下)
```

## 输入形式(任选其一)

所有 gid 参数都接受三种输入:
1. **纯数字 gid** — `869659751`
2. **公司详情页 URL** — `https://www.tianyancha.com/company/869659751` (带尾部路径也行)
3. **公司中文名** — `阿里巴巴`(内部会调 suggest API 取第一个匹配)

人员 ID 接受:
- 两个参数 `<hgid> <cgid>`
- 短横式 `<hgid>-c<cgid>`(第二个参数随意填)
- 人员页 URL `https://www.tianyancha.com/human/<hgid>-c<cgid>`

## 输出协议(Agent 友好)

stdout 永远是 JSON 信封:

```json
{ "ok": true|false, "data": { ... }|null, "error": null|{...}, "meta": {...} }
```

### 退出码

| 码 | 含义 | 处理 |
|---|---|---|
| 0 | 成功 | 继续 |
| 1 | 参数错误 | 检查命令 |
| **2** | **未认证** | **向用户索要新 token/tycid** |
| **3** | **认证失效** | **向用户索要新 token/tycid** |
| 4 | API 业务错误 | 看 error.message |
| 5 | 网络错误 | 可重试 |
| 6 | 限流 | 稍等 / 降并发 |
| 7 | 风控 | `--rate 1` 降速 / 换网络 |
| 8 | 资源不存在 | 检查 gid |
| 99 | 未知 | 上报 |

当任意命令退出码为 **2**(未认证) 或 **3**(认证失效),或 stderr 出现 `TYC_AUTH_REQUIRED:` 前缀时,**立刻停止批量调用**。

CLI 会自动在 stderr 打印一个**醒目的带框 6 步指引**(TTY 下彩色),直接拿这段原文展示给用户即可。关键要求:

1. 浏览器登录 `https://www.tianyancha.com`
2. F12 → Network 标签
3. 刷新页面,找任一 `capi.tianyancha.com` 的请求
4. Headers → Request Headers → 复制 `X-AUTH-TOKEN`(eyJ 开头) + `X-TYCID`(32 位 UUID)
5. 执行:`./tyc auth set --token='<JWT>' --tycid='<UUID>'`
6. 验证:`./tyc auth check` 会显示过期时间

**主动检查过期 + VIP 状态** — 长任务前跑 `./tyc auth check`(见文档开头的 **初始化协议**):

| 顶层字段 | 意义 | 行为 |
|---|---|---|
| `status: "ok"` + `vip.tier != "none"` | 一切正常 | 放心跑 |
| `status: "expiring_soon"`(JWT < 3 天) | JWT 快过期 | 提醒用户尽快更新 token |
| `status: "expired"` | JWT 过期 | 不要启动网络调用,先要新凭证 |
| `vip.tier == "none"` | 非 VIP 账号 | 告知用户深度接口会返回空,建议开 VIP |
| `vip.vip_days_remaining < 7` | VIP 快到期 | 提醒续费 / 提前查完 |
| `vip.warning` 非 null | VIP 有问题 | 原样转述给用户 |

`auth check` 即使 token 失效也返回退出码 0,但 JSON 里的 `status` / `warning` / `vip.warning` 字段会说明问题,stderr 会打 `⚠️` 或 `ℹ️` 提示。

## 高频命令

### 一键出完整背调 (推荐!)

```bash
./tyc dossier company <gid-或-名字-或-URL>          # 28 次请求,含基本/股权/年报/司法/IP/舆情/融资/荣誉/许可/招投标
./tyc dossier company <id> --fmt md > report.md     # 输出完整 Markdown 背调报告(12 节结构化,可直接贴飞书/钉钉)
./tyc dossier risk <id>                             # 18 次请求,专项风险报告
./tyc dossier human <hgid> <cgid>                   # 11 次请求,个人专项

./tyc dossier company <id> --dry-run                # 只预览会调哪些接口,不真正发请求
```

### 搜索 + 基本信息

```bash
./tyc search suggest "阿里巴巴"                     # 候选公司列表
./tyc company detail <id>                           # 工商基本信息 (name/legal/capital/status/credit/industry)
./tyc company base <id>                             # V5 版本 (可能更全)
./tyc company info <id>                             # newdim 新版
./tyc company snapshot <id>                         # 快照
./tyc company peer <id>                             # 同行对比
```

### 股权 / 分支 / 投资

```bash
./tyc equity shareholders <id>                      # 股东列表
./tyc equity beneficiary <id>                       # 最终受益人
./tyc equity actual <id>                            # 实际控制人
./tyc equity branches <id>                          # 分支机构
./tyc equity invest <id>                            # 对外投资
./tyc equity change <id>                            # 工商变更记录
./tyc equity stock-change <id>                      # 股权变更
./tyc equity reg-capital <id>                       # 注册资本变化图
```

### 年报

```bash
./tyc annual all <id>                               # 所有年份列表
./tyc annual detail <id> <reportId>                 # 某年详情
```

### 司法风险(21 个接口)

```bash
./tyc judicial case <id>                            # 司法案件列表
./tyc judicial lawsuit <id>                         # 诉讼
./tyc judicial court-notice <id>                    # 法院公告
./tyc judicial court-register <id>                  # 立案
./tyc judicial court-announcement <id>              # 开庭公告
./tyc judicial litigation <id>                      # 相关诉讼
./tyc judicial analysis <id>                        # 统计摘要
./tyc judicial case-type <id> --chart ascii         # 案件类型分布(附 ASCII 柱状图)
./tyc judicial case-reason <id> --chart ascii       # 案由分布
./tyc judicial case-location <id>                   # 地域分布
./tyc judicial case-trends <id> --png trends.png    # 趋势图导出为 PNG
./tyc judicial case-amount <id>                     # 金额分布
./tyc judicial case-identity <id>                   # 身份分布
./tyc history executed <id>                         # 历史被执行人
```

### 知识产权

```bash
./tyc ip patent <id>                                # 专利列表
./tyc ip patent-stat <id> --chart ascii             # 专利统计(带图)
./tyc ip trademark <id>                             # 商标
./tyc ip trademark-stat <id>                        # 商标统计
./tyc ip software <id>                              # 软著
./tyc ip copyright <id>                             # 作品著作权
./tyc ip icp <id>                                   # ICP 备案
```

### 上市公司(23 个接口)

```bash
./tyc listed base <id>                              # A 股基本信息
./tyc listed top10 <id> --bond-num 300354           # 十大股东(需股票代码)
./tyc listed senior <id>                            # 高管
./tyc listed bonus <id>                             # 分红
./tyc listed financial <id>                         # 财务报表
./tyc listed announcement <id>                      # 公告
./tyc listed prospectus <id>                        # 招股书
./tyc listed pledge-trend <id>                      # 股权质押趋势
./tyc listed financial-analysis <id>                # 财务分析
```

### 经营状态(20 个接口)

```bash
./tyc business license <id>                         # 许可证
./tyc business recruit <id>                         # 招聘
./tyc business weibo <id> / wechat <id>             # 社交账号
./tyc business bid <id>                             # 招投标
./tyc business tax-credit <id>                      # 税务评级
./tyc business certificate <id>                     # 资质证书
./tyc business land <id>                            # 土地公示
./tyc business import-export <id>                   # 进出口
./tyc business standard <id>                        # 标准
./tyc business ranking <id>                         # 排行榜
```

### 发展 / 融资

```bash
./tyc dev financing <id>                            # 融资历史
./tyc dev team <id>                                 # 核心团队
./tyc dev competitor <id>                           # 竞品
./tyc dev investor <id>                             # 投资机构
./tyc dev science-tech <id>                         # 科技详情
./tyc dev honor <id>                                # 荣誉
```

### 舆情

```bash
./tyc news list <id>                                # 新闻列表
./tyc news hot <id>                                 # 热点
./tyc news sentiment-ratio <id> --chart ascii       # 情感比(饼图)
./tyc news sentiment-trend <id> --png trend.png     # 情感趋势(PNG)
./tyc news human <hgid> <cgid>                      # 个人舆情
```

### 个人背调

```bash
./tyc human detail <hgid> <cgid>                    # 个人详情
./tyc human risk <hgid> <cgid>                      # 风险面板
./tyc human employment <hgid> <cgid>                # 全部任职
./tyc human partner <hgid> <cgid>                   # 合作伙伴
./tyc human office <hgid> <cgid>                    # 任职详情
```

### 集团

```bash
./tyc group tags <pid>                              # 集团标签
./tyc group list <pid> <hgid> <cgid>                # 集团企业列表
```

### 相似 / 推荐

```bash
./tyc similar same-phone <id>                       # 同电话公司
./tyc similar similar <id>                          # 相似
./tyc similar industry <id>                         # 同行
./tyc similar city <id>                             # 同城
```

### 批量查

```bash
./tyc batch match --text='阿里,腾讯,字节'            # 关键词批量匹配
./tyc batch record-list                             # 历史任务
./tyc batch excel-list <excelId>                    # 某任务的结果
```

### 监控 / 关注

```bash
./tyc monitor state <id>                            # 关注状态
./tyc monitor check <id>                            # 监控状态
./tyc monitor brief <id>                            # 动态摘要
./tyc monitor focus-list                            # 我的关注列表
```

## 探索未知接口

213 个接口大部分已有独立命令,剩下没封装的用 `raw`:

```bash
./tyc endpoints                                     # 列出全部 213 个
./tyc endpoints --category judicial                 # 按分类过滤
./tyc endpoints --search patent                     # 按关键词搜
./tyc docs <path-或-id-或-关键词>                   # 看单个接口完整 schema + 调用示例
./tyc raw get capi.tianyancha.com <path> -q k=v     # GET 任意接口
./tyc raw post capi.tianyancha.com <path> -d '{...}'  # POST 任意接口
```

## 输出格式

```bash
./tyc company detail <id>                  # 默认 JSON(Agent 用)
./tyc company detail <id> --fmt pretty     # Rich 表格(人看)
./tyc company detail <id> --fmt md         # Markdown 表格
./tyc company detail <id> --fmt csv > x.csv
./tyc company detail <id> --fmt yaml

# 图表(--chart 走 stderr, stdout 依然是 JSON,不会污染管道)
./tyc judicial case-type <id> --chart ascii
./tyc judicial case-trends <id> --chart ascii        # 线图
./tyc news sentiment-ratio <id> --chart ascii        # 饼图
./tyc ip patent-stat <id> --png /tmp/patents.png     # matplotlib PNG(带 CJK 字体)
```

## 重要 UX 细节

- **全局 flag 可以放在子命令前或后**(`--token`/`--tycid`/`--fmt`/`--chart`/`--png`/`--rate`/`--timeout`/`--retries`)
- **`--fmt md dossier company <id>`** 输出真正的 12 节**背调报告**(基本信息 / 股权 / 对外投资 / 分支 / 年报 / 司法 / IP / 舆情 / 融资 / 荣誉 / 许可 / 招投标),不是通用表格转换
- **stdout 永远只有 JSON**(或 --fmt md 的 Markdown),日志 / 图表都走 stderr,Agent 可安全管道解析
- **`--dry-run`** 对 dossier 子命令可用,预览要调的接口清单不发请求

## 典型工作流(浅查)

单一维度查询,`dossier` 一条命令就够:

### "查下这家公司"
1. `./tyc dossier company "<名字>" --fmt md` → 一份完整 Markdown 报告

### "这家公司法律风险大不大"
1. `./tyc dossier risk <id>` → 高层概览
2. `./tyc judicial case-type <id> --chart ascii` → 看类型分布
3. `./tyc judicial case-trends <id> --chart ascii` → 看年度趋势

### "这个人靠谱吗"
1. 从用户给的天眼查人员 URL 提取: `https://www.tianyancha.com/human/<hgid>-c<cgid>`
2. `./tyc dossier human <hgid> <cgid>`

### "这家公司的上市数据"
1. `./tyc listed base <id>` → A 股基本信息 (含股票代码 bondNum)
2. `./tyc listed top10 <id> --bond-num <code>` → 十大股东
3. `./tyc listed financial <id>` → 财务

### "他们专利多吗"
1. `./tyc ip patent-stat <id> --chart ascii`
2. `./tyc ip patent <id>` → 列表

---

## 深度背调方法论(Deep Investigation Playbooks)

**触发场景**:用户说"**全面**、**深入**、**穿透**、**调查**、**尽调**、**实控人**、**集团**、**关联公司**、**有没有伪装**、**空壳**、**骗子**、**能不能合作**"时,**必须**走下面的多跳流程,而不是单条 `dossier company`。

### Playbook 1 — 穿透实际控制人(多层股权拆解)

当股东里出现**法人股东**(如"XX投资有限公司"、"XX管理中心"、"XX合伙企业"),**必须递归**,否则看不到真正的自然人老板。

```
# 步骤 1. 读顶层
./tyc equity shareholders <gid>                  # 直接股东(可能全是法人)
./tyc equity actual <gid>                        # 官方认定的实控人(有时为空)
./tyc equity beneficiary <gid>                   # 最终受益人(≥25% 穿透结果)

# 步骤 2. 对每个"法人股东"递归
#   取 股东.name → ./tyc search suggest '<name>' → 拿 childGid
./tyc equity shareholders <childGid>             # 再往上一层
./tyc equity actual <childGid>

# 步骤 3. 直到股东全部是自然人;记录路径上每层持股比例
#   累积比例 = 各层比例连乘
#   路径 A 公司 --80%--> B 合伙 --90%--> C 自然人 ⇒ 实控 72%
```

- 合伙企业 (LP/GP) 股东类型标记为 `有限合伙` / `普通合伙`,`partnerList` 接口看合伙人
- 当 `beneficiary` 返回多条路径,取累积比例最高者为主实控人
- **警惕**: `actual` 接口"无实控人"+股权多层分散 → **刻意隐藏实控**

### Playbook 2 — 集团图谱(Group Map)

找出一家公司所属的**整个生态**:上游股东、下游被投、兄弟公司、海外架构。

```
# 上行(谁控制它)
./tyc equity shareholders <gid>                  # 直接股东
./tyc equity beneficiary <gid>                   # 最终受益人链
./tyc equity actual <gid>

# 下行(它控制谁)
./tyc equity invest <gid>                        # 对外投资(子公司)
./tyc equity branches <gid>                      # 分公司(不是独立法人)

# 横向(同一实控人/控股股东的其他企业)
./tyc human employment <hgid> <cgid>             # 实控人名下全部任职
./tyc human partner <hgid> <cgid>                # 合作伙伴(共同持股/任职)

# 集团专属
./tyc group tags <pid>                           # 集团标签(pid 是集团 id,从 search suggest 取)
./tyc group list <pid> <hgid> <cgid>             # 集团下所有企业

# 把这些合并成一张图,节点=公司,边=股东/投资/分支/共同任职关系
```

**输出建议**: 用 ASCII 层级图或 Mermaid,标注每条边的持股比例、状态(存续/注销)、业务类型。

### Playbook 3 — 多公司聚类(Same-phone / Same-address / Same-person)

用于识别**空壳军团**、**虚拟办公集群**、**一人多壳**。

```
./tyc similar same-phone <gid>                   # 共用联系电话(强信号)
./tyc similar similar <gid>                      # 同名/同地/同人关联
./tyc similar city <gid>                         # 同城(弱信号,城市太大)
./tyc similar industry <gid>                     # 同行业

# 自然人维度
./tyc human employment <hgid> <cgid>             # 一个人名下所有公司
./tyc human risk <hgid> <cgid>                   # 个人风险(被执行/失信/限消)
```

**判定**:
- 共用电话 >3 家 + 同地址 → 极可能是一个老板的空壳/外包注册代理
- 一人名下 20+ 公司 + 多家注销/吊销 → "注册机器"嫌疑
- 多家公司法人一致 + 行业分散(如既卖药又搞网贷) → 空壳链条

### Playbook 4 — 伪装 / 诈骗 / 空壳红旗清单

**任何**一条命中就该警示;**3 条以上**命中基本可定性为高风险。

| 红旗 | 取数命令 | 命中条件 |
|---|---|---|
| 认缴 ≫ 实缴 | `company detail <id>` 看 `regCapital` + `annual detail` 的实缴 | 实缴 / 认缴 < 5% 且成立 > 2 年 |
| 突击增资 | `equity reg-capital <id>` | 半年内注册资本 ≥ 10x 跳涨(上市/融资前正常,否则可疑) |
| 频繁工商变更 | `equity change <id>` | 半年 ≥ 3 次法人/股东/地址/经营范围变更 |
| 股权变更抽逃 | `equity stock-change <id>` | 成立后股权快速洗牌,原始股东全退出 |
| 被执行人 | `history executed <id>` / `human risk` | 有执行记录(公司或实控人) |
| 失信被执行(老赖) | `judicial case <id>` + 看 `caseType=失信` | 有失信标记 |
| 限制高消费 | `human risk <hgid> <cgid>` | 实控人被限高 |
| 同址同电话军团 | `similar same-phone <id>` | 共用电话 ≥ 5 家 |
| 零员工 | `annual all <id>` → `employeeSum` | 持续 ≥ 2 年员工数 ≤ 3 且非咨询业 |
| 无经营痕迹 | `ip patent-stat` + `ip icp` + `business recruit` + `business license` | 所有维度全部为 0/空 |
| 经营范围画饼 | `company detail` 的 `businessScope` | 经营范围 > 2000 字 + 跨度极大(如"卖药+网贷+直播+跨境电商") |
| 司法集中爆发 | `judicial case-trends <id>` | 近 1 年诉讼数是历史累计的 > 50% |
| 被告主导 | `judicial lawsuit <id>` + 统计 | 被告次数 / 总次数 > 70% |
| 行政处罚 | `judicial court-notice <id>` | 有行政处罚、罚款、责令整改记录 |
| 境外层级 | `equity shareholders` | 股东出现"开曼"、"维京"、港资 + 无上市 → VIE/避税架构,合规风险 |
| 无税务信誉 | `business tax-credit <id>` | 评级 D 或未参评 |
| 上过负面新闻 | `news list <id>` + 人工筛关键词 | "跑路""爆雷""虚假宣传""立案" |

**打分模板**: 每条红旗 1 分,≥ 5 分 🔴 高危,3-4 分 🟡 中危,0-2 分 🟢 常规。

### Playbook 5 — 反查实控人的"其他作品"

拿到实控人 hgid/cgid 后,**务必**扩展:

```
./tyc human employment <hgid> <cgid>             # 他名下所有公司
# 对每家公司:
#   - dossier risk 看是否有雷
#   - equity reg-capital 看资本操作
#   - judicial case 看诉讼
```

- **系统性诈骗**特征:同一人名下 10+ 家公司,多家集中在某行业(如培训、理财、跨境电商),多家在成立后 1-2 年内注销,或法人/股权频繁洗换。
- **拉人当挂名法人**特征:hgid 对应的自然人在多家公司只任"法人"一职但**非股东**,且公司分散于不同省份 → 可能是职业挂名(被骗或贩卖身份证)。

### Playbook 6 — 历史痕迹(Timeline)

公司**现在**可能光鲜,**过去**可能有雷。用时间线拼起来:

```
./tyc equity change <id>                         # 工商变更(法人/股东/资本/地址)
./tyc equity stock-change <id>                   # 股权变更
./tyc equity reg-capital <id> --chart ascii      # 注册资本变化图
./tyc history executed <id>                      # 历史被执行人(不止当前)
./tyc annual all <id>                            # 每年员工数、社保、营收变化
./tyc news list <id>                             # 新闻时间序列
```

- 重点关注:**突然静音**(新闻断档超半年)、**静音后突然大额增资**、**法人从自然人换成法人股东**。

### Playbook 7 — 交叉验证(对账)

单一数据源可能失真,用多接口交叉对账:

| 声称 | 验证 |
|---|---|
| "我们是上市公司" | `listed base <id>` 有无 `bondNum`(股票代码)|
| "我们有 XX 专利/商标" | `ip patent` / `ip trademark` 实际数量 |
| "我们服务过 XX 客户" | `business bid` 中标历史 + `news` 合作新闻 |
| "融资 XX 亿" | `dev financing` 历史轮次 vs 对外说法 |
| "员工 500+" | `annual` 社保人数 + `business recruit` 招聘规模 |
| "和 XX 公司合作" | `similar similar` + `human partner` 是否有关联 |
| "大老板是 XX" | `equity beneficiary` 穿透后的最终受益人 ≥ 25% |

**不一致**就是红旗。

### Playbook 8 — 按场景组合

**场景 A — 要不要投资这家公司?**
1. `dossier company <id> --fmt md` — 基线
2. Playbook 1(实控人穿透) + Playbook 4(红旗清单)
3. `listed financial` (若上市) / `annual all` (若未上市)
4. `dev financing` + `dev investor` — 对比自身说法
5. 打分:红旗数 + 竞品(`dev competitor`)水平

**场景 B — 对方想收购 / 合作,怎么查?**
1. Playbook 1(实控人) + Playbook 2(集团) + Playbook 5(实控人其他公司)
2. `judicial lawsuit` + `history executed` — 司法清白
3. `business bid` + `news sentiment-ratio` — 市场口碑
4. `equity change` 近 2 年 — 股权稳定性

**场景 C — 疑似被骗 / 要维权**
1. `judicial case` — 找同类受害者的案件
2. Playbook 5 — 实控人反查(他是否已在其他公司跑过路)
3. `human risk` + `history executed` — 看能不能执行到财产
4. Playbook 3 — 同一批人还开了哪些壳,把威胁扩大

**场景 D — 招聘方/Offer 对方是不是靠谱**
1. `dossier company <id>` 基线
2. `business recruit` — 招聘活跃度、岗位范围
3. `annual all` 的 `employeeSum` + 社保 — 真实规模
4. Playbook 4 红旗:尤其是"零员工""被执行""失信"

## 深度背调的输出格式建议

做完多跳查询后,**不要把 JSON 原样甩给用户**。应该输出:

1. **结论一句话**: 🟢 / 🟡 / 🔴 + 一句总结
2. **结构化表格**: 基线 + 红旗清单(打分)
3. **关系图**: ASCII 树或 Mermaid,展示实控人→公司→子公司
4. **时间线**: 关键事件按时间排列
5. **证据列表**: 每个结论附原始接口出处,便于用户核验
6. **还没查的**: 坦诚说明哪些维度受 VIP / 数据缺失限制

---

## 错误处理模板

```python
import json, subprocess
r = subprocess.run(['./tyc', 'company', 'detail', target],
                   cwd='/Users/jmr/.claude/skills/tianyancha',
                   capture_output=True, text=True)
data = json.loads(r.stdout)
if r.returncode == 0:
    info = data['data']  # 业务数据
elif r.returncode in (2, 3):
    # 引导用户刷新 token
    raise AuthNeeded(data['error']['hint'])
elif r.returncode == 7:
    # 风控,降速
    ...
elif r.returncode == 8:
    # 公司不存在
    ...
else:
    err = data['error']
    raise RuntimeError(err['message'])
```

## 已知限制

- 部分接口需要 VIP 才返回完整字段(普通账号会看到 `*` 脱敏或 `data: null`)
- 搜索联想词 (`search suggest`) 对非登录态返回 `errorCode=600001`;需要真实 token
- 高频并发可能触发风控,建议 `--rate 2`
- 批量查的 `batch.excel-list` 需要先有已上传的 Excel 任务

## 在哪里找什么

| 找 | 文件 |
|---|---|
| 全 213 接口文档 | `/Users/jmr/projects/tools/tianyanchacli/docs/API.md` |
| 结构化接口数据库 | `/Users/jmr/projects/tools/tianyanchacli/tyc/data/endpoints.json` |
| 源码 | `/Users/jmr/projects/tools/tianyanchacli/tyc/` |
| GitHub | https://github.com/jiangmuran/tianyancha-cli (私仓) |
