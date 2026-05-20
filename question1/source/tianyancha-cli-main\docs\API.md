# 天眼查 API 文档

> 逆向自浏览器实际会话的 HAR 抓包(2026-04-23)。
> 共 213 个独立接口,分 20 类。

## 鉴权

所有需要登录的接口都必须携带以下请求头:

| Header | 说明 | 示例 |
| --- | --- | --- |
| `X-AUTH-TOKEN` | JWT 令牌。`sub` 字段为手机号,`exp` 字段为过期时间 | `eyJhbGciOi...` |
| `X-TYCID` | 设备 UUID | `xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx` |
| `version` | 固定值 `TYC-Web` | `TYC-Web` |
| `Origin` | `https://www.tianyancha.com` | |
| `Referer` | `https://www.tianyancha.com/` | |

### 响应信封

所有 JSON 响应都遵循此结构:

```json
{
  "state": "ok" | "error",
  "message": "",
  "special": "",
  "vipMessage": "",
  "isLogin": 0 | 1,
  "errorCode": 0,
  "data": { ... }
}
```

### 错误码

| errorCode | 含义 |
| --- | --- |
| 0 | 成功 |
| -500 / 401x | 认证失效,需要重新登录 |
| 202 | 参数错误 |
| 403 | 无权限 / VIP 限制 |
| state=error 且 message 含 "风控" | 触发反爬 |

## 接口分类

- [annual](#annual) — 4 个
- [auth](#auth) — 7 个
- [batch](#batch) — 2 个
- [business](#business) — 20 个
- [company](#company) — 28 个
- [dev](#dev) — 5 个
- [equity](#equity) — 5 个
- [finance](#finance) — 2 个
- [group](#group) — 1 个
- [history](#history) — 11 个
- [human](#human) — 2 个
- [ip](#ip) — 6 个
- [judicial](#judicial) — 21 个
- [listed](#listed) — 23 个
- [meta](#meta) — 3 个
- [misc](#misc) — 45 个
- [monitor](#monitor) — 8 个
- [news](#news) — 7 个
- [search](#search) — 12 个
- [similar](#similar) — 1 个


## annual

### `POST /cloud-company-background/company/annual/report/all`

**年报列表 (所有年份摘要)**

- Host: `capi.tianyancha.com`
- ID: `post.company.annual.report.all`
- HAR 调用次数: 1

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `4232546510` |

**POST 请求体示例:**

```json
{"gid":"4232546510"}
```

**响应示例:**

```json
{"state":"ok","message":"","special":"","vipMessage":"","isLogin":0,"errorCode":0,"data":{"annualReports":[{"reportYear":"2025","reportId":4797406326,"companyInfo":null,"baseInfo":null,"companyId":null,"changeRecordList":null,"equityChangeInfoList":null,"outGuaranteeInfoList":null,"outboundInvestmentList":null,"shareholderList":[{"investorName":"北京阿舱教育科技有限公司","subscribeAmount":"100万元","subscribeTime":"2051-01-15","subscribeType":"货币","paidAmount":"0万元","paidTime":null,"paidType":"其他","type":null,"clickId":null,"reportYear":null,"logo":null,"cid":null,"alias":null,"serviceType":null,"serviceCount":null,"pid":null,"toco":null}],"webInfoList":null,"reportSocialSecurityInfo":null,"shareholderCount":"1人","subscribeAmountSum":"100万元","paidAmountSum":"0万元","outboundInvestmentCount":null,"indexData":null,"govReport":null,"type":0,"annualReportList":null},{"reportYear":"2024","reportId":4703723645,"companyInfo":null,"baseInfo":null,"companyId":null,"changeRecordList":null,"equityChangeInfoList":null,"outGuaranteeInfoList":null,"outboundInvestmentList":null,"shareholderList":[{"investorName":"北京阿舱教育科技有限公司","subscribeAmount":"100万元","subscribeTime":"2051-01-15","subscribeType":"货币","paidAmoun
```

### `POST /cloud-company-background/company/annual/report/detail`

**指定年报详情**

- Host: `capi.tianyancha.com`
- ID: `post.company.annual.report.detail`
- HAR 调用次数: 5

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `4232546510` |
| `pageNum` | integer | `1` |
| `pageSize` | integer | `100` |
| `reportId` | integer | `4797406326` |

**POST 请求体示例:**

```json
{"gid":"4232546510","pageNum":1,"pageSize":100,"reportId":4797406326}
```

**响应示例:**

```json
{"state":"ok","message":"","special":"","vipMessage":"","isLogin":0,"errorCode":0,"data":{"reportYear":null,"reportId":null,"companyInfo":null,"baseInfo":{"reportYear":"2025","companyName":"成都阿舱教育科技有限公司","creditCode":"91510107MA69G5H646","regNumber":"510107002360754","phoneNumber":"010-86461609","postcode":"610000","postalAddress":"成都市武侯区人民南路四段27号1栋1单元14楼6号","email":"-","manageState":"开业","employeeNum":"企业选择不公示","operatorName":"","totalAssets":"企业选择不公示","totalEquity":"企业选择不公示","totalSales":"企业选择不公示","totalProfit":"企业选择不公示","primeBusProfit":"企业选择不公示","retainedProfit":"企业选择不公示","totalTax":"企业选择不公示","totalLiability":"企业选择不公示","latestYear":null,"pubTime":null,"profitRate":"","netProfitMargin":"","companyLogo":null,"alias":"阿舱教育"},"companyId":"4232546510","changeRecordList":[],"equityChangeInfoList":[],"outGuaranteeInfoList":[],"outboundInvestmentList":[],"shareholderList":[{"investorName":"北京阿舱教育科技有限公司","subscribeAmount":"100万元","subscribeTime":"2051-01-15","subscribeType":"货币","paidAmount":"0万元","paidTime":"","paidType":"其他","type":"2","clickId":"2350585863","reportYear":null,"logo":"https://img5.tianyancha.com/logo/lll/887967f4bdc7c6ae0740017cae3d2f30.png@!f_200x200","cid":4232546510
```

### `GET /cloud-company-background/company/annualReportList`

**年报简列**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_company_background.company.annualReportList`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | string | `20` |
| `pageNum` | string | `1` |

### `GET /services/v3/claim/year/check/company`

**认领年报检查**

- Host: `napi-huawei.tianyancha.com`
- ID: `get.claim.year.check.company`
- HAR 调用次数: 8

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `graphId` | string | `869659751` |


## auth

### `GET /next/web/getUserInfo`

**获取当前登录用户信息 (昵称、头像、会员等级等)**

- Host: `napi-huawei.tianyancha.com`
- ID: `get.next.web.getUserInfo`
- HAR 调用次数: 11

**响应示例:**

```json
{"data":{"anonymityLogo":"https://static.tianyancha.com/design/anonymity/anonymity1.png","explainPoint":"0","onum":"0","messageBubbleCount":"0","companyName":"","monitorUnreadCount":"0","score":"0","integrity":"15%","myQuestionCount":"0","pleaseAnswerCount":"0","headPicUrl":"https://cdn.tianyancha.com/design/avatar/v3/man4.png","claimPoint":"0","weChatNumber":"","announcementPoint":"0","state":"4","claimEditPoint":"0","privateMessagePointWeb":"0","messageShowRedPoint":"0","vipManager":"0","originalScore":"0","redPoint":"0","headPicEditAble":"true","myAnswerCount":"0","surday":"59","companyAuthStatus":"2","bossStatus":"2","schoolAuthStatus":"2","phoneNumber":"","isClaim":"0","isSvip":"false","vipToMonth":"false","discussCommendCount":"0","claimCompanyStatus":"","personalClaimType":"none","isValidEnterpriseVip":"0","gender":"保密","yellowDiamondEndTime":"0","isShowClaimCompany":"0","isSystemNickname":"1","scoreUnit":"","nicknameEditAble":"true","nickname":"1XX****XXXX","vipToTime":"1781971199999","realBossStatus":"2","introduce":"","privateMessagePoint":"0","vnum":"0","mobile":"1XXXXXXXXXX","userId":"0","showPost":"","showAnonymityName":"匿名用户xxxxxxxx","isExpired":"0","companyGi
```

### `GET /next/web/getUserStates`

**获取用户登录状态 (isLogin / isVip / isRed)**

- Host: `napi-huawei.tianyancha.com`
- ID: `get.next.web.getUserStates`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `id` | string | `2350585863` |

**响应示例:**

```json
{"isLogin":true,"isVip":true,"isRed":false,"isAmbiguous":false}
```

### `GET /services/v3/appuser/getSysConfig`

**系统配置 (前端动态 flag)**

- Host: `napi-huawei.tianyancha.com`
- ID: `get.services.v3.appuser.getSysConfig`
- HAR 调用次数: 8

### `GET /services/v3/user/cacheToken`

**缓存 token 检查**

- Host: `napi-huawei.tianyancha.com`
- ID: `get.services.v3.user.cacheToken`
- HAR 调用次数: 2

### `GET /services/v3/user/scanLogin`

**扫码登录状态查询**

- Host: `napi-huawei.tianyancha.com`
- ID: `get.services.v3.user.scanLogin`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `token` | string | `pre_login:2de354ff-6542-4ef4-8343-3eac5cec66a0-TFVMU24wWjFkY` |

### `GET /tyc-user/personal/center/base/query`

**个人中心-账户基本信息**

- Host: `capi.tianyancha.com`
- ID: `get.personal.center.base.query`
- HAR 调用次数: 15

**响应示例:**

```json
{"state":"ok","message":"","special":"","vipMessage":"","isLogin":0,"errorCode":0,"data":{"userId":349312303,"nickName":"1XX****XXXX","sex":null,"headPicUrl":"https://cdn.tianyancha.com/design/avatar/v3/man4.png","industry":null,"companyName":null,"companyGid":null,"humanGid":null,"vipStatus":4,"vipExpiredTime":"2026-06-20","vipUseDays":null,"yellowDiamondStatus":0,"yellowExpiredTime":null,"redDiamondStatus":0,"redExpiredTime":null,"medalNum":0,"personalAuthStatus":0,"specialVipDesc":null,"specialVipUrl":null,"specialVipType":null,"bossAuthStatus":null,"topPictureUrl":null,"registDays":27,"state":4,"specialUI":null,"rightsNum":null,"upgradeExtraRightsNum":null,"amountPerDay":null,"vipDetail":null,"vipSvipMixedVisible":1,"rightsGroupType":"vip"}}
```

### `GET /tyc-user/personal/center/rightsType`

**会员权益类型**

- Host: `capi.tianyancha.com`
- ID: `get.tyc_user.personal.center.rightsType`
- HAR 调用次数: 19

**响应示例:**

```json
{"state":"ok","message":"","special":"","vipMessage":"","isLogin":0,"errorCode":0,"data":{"rightsType":2,"isAb":false}}
```


## batch

### `POST /cloud-third-party/api/v5/batch/company/matchByFreeText`

**自由文本批量匹配**

- Host: `capi.tianyancha.com`
- ID: `post.v5.batch.company.matchByFreeText`
- HAR 调用次数: 1

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `text` | string | `美食
科技
测试` |

**POST 请求体示例:**

```json
{"text":"美食\n科技\n测试"}
```

### `POST /cloud-third-party/api/v5/batch/company/matchResultImport`

**匹配结果入库**

- Host: `capi.tianyancha.com`
- ID: `post.v5.batch.company.matchResultImport`
- HAR 调用次数: 1

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `companyList` | array | `[{"inputWord": "美食", "outWord": "山东龙大美食股份有限公司", "matchType":` |
| `fuzzyMatchCount` | integer | `3` |
| `nonMatchCount` | integer | `0` |
| `exactMatchCount` | integer | `0` |
| `nonMainlandCount` | integer | `0` |
| `duplicationNameCount` | integer | `0` |
| `duplicatesCount` | integer | `0` |

**POST 请求体示例:**

```json
{"companyList":[{"inputWord":"美食","outWord":"山东龙大美食股份有限公司","matchType":2,"matched":true,"duplicates":false,"mainland":true,"suggest":false,"location":{"startOffSet":0,"endOffSet":1},"relatedCompany":[{"companyId":864561630,"companyName":"山东龙大美食股份有限公司","registationStatus":null,"statusSort":null,"logo":null,"estiblishTime":null,"province":null,"city":null,"historyNameList":null}],"isRemove":false},{"inputWord":"科技","outWord":"北京百度网讯科技有限公司","matchType":2,"matched":true,"duplicates":false,"mainland":true,"suggest":false,"location":{"startOffSet":3,"endOffSet":4},"relatedCompany":[{"companyId":22822,"companyName":"北京百度网讯科技有限公司","registationStatus":null,"statusSort":null,"logo":null,"estiblishTime":null,"province":null,"city":null,"historyNameList":null}],"isRemove":false},{"inputWord":"测试","outWord":"谱尼测试集团股份有限公司","matchType":2,"matched":true,"duplicates":false,"mainland":true,"suggest":false,"location":{"startOffSet":6,"endOffSet":7},"relatedCompany":[{"companyId":194650063,"companyName":"
```


## business

### `POST /cloud-business-state/bid/company/announce/list`

**招投标公告**

- Host: `capi.tianyancha.com`
- ID: `post.bid.company.announce.list`
- HAR 调用次数: 4

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | integer | `10` |
| `pageNum` | integer | `1` |
| `bidTypes` | array | `["5"]` |

**POST 请求体示例:**

```json
{"gid":"869659751","pageSize":10,"pageNum":1}
```

### `GET /cloud-business-state/client/summaryList`

**客户列表**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_business_state.client.summaryList`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |
| `year` | string | `-100` |

### `GET /cloud-business-state/common/taxpayer/list`

**一般纳税人**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_business_state.common.taxpayer.list`
- HAR 调用次数: 2

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `graphId` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |

### `POST /cloud-business-state/company/certificate/chart/analysis`

**资质证书统计**

- Host: `capi.tianyancha.com`
- ID: `post.company.certificate.chart.analysis`
- HAR 调用次数: 2

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `companyGid` | string | `869659751` |

**POST 请求体示例:**

```json
{"companyGid":"869659751"}
```

### `POST /cloud-business-state/company/certificate/detail/list`

**资质证书详情**

- Host: `capi.tianyancha.com`
- ID: `post.company.certificate.detail.list`
- HAR 调用次数: 2

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `companyGid` | string | `869659751` |
| `pageSize` | integer | `10` |
| `pageNum` | integer | `1` |
| `certificateName` | string | `-100` |
| `status` | string | `-100` |
| `issueYear` | string | `-100` |
| `searchKey` | string | `` |
| `sortType` | string | `` |

**POST 请求体示例:**

```json
{"companyGid":"869659751","pageSize":10,"pageNum":1,"certificateName":"-100","status":"-100","issueYear":"-100","searchKey":"","sortType":""}
```

### `POST /cloud-business-state/company/certificate/list`

**资质证书列表**

- Host: `capi.tianyancha.com`
- ID: `post.cloud_business_state.company.certificate.list`
- HAR 调用次数: 2

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `companyGid` | string | `869659751` |
| `pageSize` | integer | `40` |
| `pageNum` | integer | `1` |
| `status` | string | `-100` |
| `issueYear` | string | `-100` |
| `searchKey` | string | `` |

**POST 请求体示例:**

```json
{"companyGid":"869659751","pageSize":40,"pageNum":1,"status":"-100","issueYear":"-100","searchKey":""}
```

### `GET /cloud-business-state/company/certificate/menu/list`

**资质证书分类菜单**

- Host: `capi.tianyancha.com`
- ID: `get.company.certificate.menu.list`
- HAR 调用次数: 2

### `GET /cloud-business-state/import/export/credit/info`

**进出口信用**

- Host: `capi.tianyancha.com`
- ID: `get.import.export.credit.info`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `graphId` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |

### `GET /cloud-business-state/license/licenseList`

**资质许可列表**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_business_state.license.licenseList`
- HAR 调用次数: 2

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageNum` | string | `1` |
| `pageSize` | string | `10` |

### `GET /cloud-business-state/rankingList/human/list`

**个人排行**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_business_state.rankingList.human.list`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `hgid` | string | `2350585864` |
| `cgid` | string | `2350585863` |
| `pageNum` | string | `1` |
| `pageSize` | string | `5` |

### `GET /cloud-business-state/rankingList/list`

**排行榜**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_business_state.rankingList.list`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `3079059596` |
| `year` | string | `` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |

### `GET /cloud-business-state/recruitment/list`

**招聘列表**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_business_state.recruitment.list`
- HAR 调用次数: 2

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `graphId` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |
| `startDate` | string | `` |
| `experience` | string | `` |
| `city` | string | `` |
| `fullSearchText` | string | `` |

### `GET /cloud-business-state/recruitment/statistics`

**招聘统计**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_business_state.recruitment.statistics`
- HAR 调用次数: 2

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `graphId` | string | `869659751` |

### `GET /cloud-business-state/standard/list`

**标准列表**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_business_state.standard.list`
- HAR 调用次数: 2

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |
| `sortField` | string | `` |
| `sortType` | string | `-100` |
| `level` | string | `-100` |
| `status` | string | `-100` |
| `nature` | string | `-100` |
| `pubYear` | string | `-100` |
| `fullSearchText` | string | `` |

### `GET /cloud-business-state/supply/summaryList`

**供应商**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_business_state.supply.summaryList`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |
| `year` | string | `-100` |

### `GET /cloud-business-state/v3/ar/taxcred`

**税务评级**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_business_state.v3.ar.taxcred`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |

### `GET /cloud-business-state/wechat/list`

**微信公众号**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_business_state.wechat.list`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `graphId` | string | `3079059596` |
| `pageSize` | string | `1` |
| `pageNum` | string | `1` |

### `GET /cloud-business-state/weibo/list`

**微博账号**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_business_state.weibo.list`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `graphId` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |

### `GET /cloud-operating-risk/services/v3/expanse/certificateDetail`

**资质证书详情 (运营风险)**

- Host: `capi.tianyancha.com`
- ID: `get.services.v3.expanse.certificateDetail`
- HAR 调用次数: 2

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `id` | string | `` |

### `GET /tyc-export/export/user/rights`

**导出权限**

- Host: `capi.tianyancha.com`
- ID: `get.tyc_export.export.user.rights`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `spm` | string | `i299` |


## company

### `GET /cloud-business-state/company/getLandPublicitys`

**土地公示**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_business_state.company.getLandPublicitys`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |

### `GET /cloud-company-background/company/branchList`

**分支机构列表**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_company_background.company.branchList`
- HAR 调用次数: 4

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |
| `year` | string | `-100` |
| `regStatus` | string | `-100` |
| `fullSearchText` | string | `` |

### `POST /cloud-company-background/company/change/record`

**工商变更记录**

- Host: `capi.tianyancha.com`
- ID: `post.cloud_company_background.company.change.record`
- HAR 调用次数: 2

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageNum` | integer | `1` |
| `pageSize` | integer | `10` |
| `changeItem` | string | `-100` |
| `changeTime` | string | `-100` |

**POST 请求体示例:**

```json
{"gid":"869659751","pageNum":1,"pageSize":10,"changeItem":"-100","changeTime":"-100"}
```

### `GET /cloud-company-background/company/dim/staff/announcement`

**员工公告**

- Host: `capi.tianyancha.com`
- ID: `get.company.dim.staff.announcement`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `4232546510` |
| `pageSize` | string | `20` |
| `pageNum` | string | `1` |
| `stockType` | string | `0` |

### `GET /cloud-company-background/company/invest/percent/select`

**投资比例筛选**

- Host: `capi.tianyancha.com`
- ID: `get.company.invest.percent.select`
- HAR 调用次数: 5

### `POST /cloud-company-background/company/investListV2`

**对外投资 V2**

- Host: `capi.tianyancha.com`
- ID: `post.cloud_company_background.company.investListV2`
- HAR 调用次数: 4

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | integer | `10` |
| `pageNum` | integer | `1` |
| `benefitSharesType` | integer | `1` |
| `percentLevel` | string | `-100` |
| `registation` | string | `-100` |
| `province` | string | `-100` |
| `category` | string | `-100` |
| `fullSearchText` | string | `` |

**POST 请求体示例:**

```json
{"gid":"869659751","pageSize":10,"pageNum":1,"benefitSharesType":1}
```

### `GET /cloud-company-background/company/stockChangeInfo`

**股权变更**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_company_background.company.stockChangeInfo`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageNum` | string | `1` |
| `pageSize` | string | `10` |

### `POST /cloud-company-background/companyV2/dim/holder/latest/announcement`

**最新股东公告 / 股东列表**

- Host: `capi.tianyancha.com`
- ID: `post.dim.holder.latest.announcement`
- HAR 调用次数: 6

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | integer | `50` |
| `pageNum` | integer | `1` |
| `historyType` | string | `None` |
| `benefitSharesType` | integer | `1` |
| `_unUseParam` | integer | `0` |
| `shareholderType` | string | `-100` |
| `percentLevel` | string | `-100` |
| `keyword` | string | `` |

**POST 请求体示例:**

```json
{"gid":"869659751","pageSize":50,"pageNum":1,"historyType":null,"benefitSharesType":1,"_unUseParam":0}
```

### `GET /cloud-company-development/company/development/enterprisebusinesslist`

**主营业务**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_company_development.company.development.enterprisebusinesslist`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |

### `GET /cloud-company-development/company/development/investorgs`

**投资机构**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_company_development.company.development.investorgs`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |

### `GET /cloud-facade/company/atlas/list`

**公司图谱列表**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_facade.company.atlas.list`
- HAR 调用次数: 5

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |

### `GET /cloud-newdim/company/banner.json`

**公司 banner**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_newdim.company.banner.json`
- HAR 调用次数: 15

**响应示例:**

```json
{"state":"ok","message":"","special":"","vipMessage":"","isLogin":0,"data":{"centerImage":[{"redirectUrl":"https://tianyancha.com/dishonest","eventClick":"Shouye.Banner.Chalaolai","imageUrl":"https://image.tianyancha.com/3116d35182ce4f86a52806c2afc836c3.jpg","name":"查老赖"},{"redirectUrl":"https://tianyancha.com/claim/entry","eventClick":"shouye.banner","imageUrl":"https://image.tianyancha.com/a77b961962b143619c7e939700515c6c.jpg","name":"企业认证"},{"redirectUrl":"https://ip.tianyancha.com/introduce/fst_Zg2k76Jm/sec_HyHymT8N?oust_referral=THOME_ES_BANNER","eventClick":"Shouye.Banner.TelephoneCounsel","imageUrl":"https://image.tianyancha.com/e14923fc53774925b4c6b3680e83e274.jpg","name":"法律咨询"}],"bottomImage":{"redirectUrl":"http://app.tianyancha.com/","eventClick":"shouye.Dibubanner.open","eventClick2":"shouye.Dibubanner.zhankai","imageUrl2":"https://cdn.tianyancha.com/web-require-js/public/images/banner/dyr/banner-web-bg-0320.png","background":"#1D64F4","imageUrl":"https://cdn.tianyancha.com/web-require-js/public/images/banner/dyr/left-banner-2022-1230.png","specialContent":".banner-bottom{height: 72px;}.banner-bottom .close{right:23px;bottom:37px}.banner-left{width: 80px;left:-12px;}.b
```

### `GET /cloud-newdim/company/info`

**新版公司基本信息**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_newdim.company.info`
- HAR 调用次数: 2

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |

### `GET /cloud-other-information/companyinfo/companyPhoneList`

**公司电话列表**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_other_information.companyinfo.companyPhoneList`
- HAR 调用次数: 5

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |

### `GET /cloud-search-seo/company/home/hot/`

**热门推荐**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_search_seo.company.home.hot`
- HAR 调用次数: 5

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `type` | string | `2` |

### `GET /cloud-search-seo/company/home/new`

**新公司**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_search_seo.company.home.new`
- HAR 调用次数: 5

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `type` | string | `2` |

### `GET /cloud-search-seo/company/home/related`

**关联推荐**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_search_seo.company.home.related`
- HAR 调用次数: 5

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `type` | string | `2` |

### `GET /cloud-search-seo/company/home/same/city`

**同城推荐**

- Host: `capi.tianyancha.com`
- ID: `get.company.home.same.city`
- HAR 调用次数: 5

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `type` | string | `2` |

### `GET /cloud-search-seo/company/home/same/industry`

**同行业推荐**

- Host: `capi.tianyancha.com`
- ID: `get.company.home.same.industry`
- HAR 调用次数: 5

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `type` | string | `2` |

### `GET /cloud-tempest/company/list/settings/get`

**列表显示设置**

- Host: `capi.tianyancha.com`
- ID: `get.company.list.settings.get`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `bizType` | string | `1` |

### `GET /cloud-tempest/services/v3/ar/company/snapshot`

**公司快照**

- Host: `capi.tianyancha.com`
- ID: `get.v3.ar.company.snapshot`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `id` | string | `869659751` |

### `GET /op-content-platform/companyBlogroll/query`

**公司友链**

- Host: `capi.tianyancha.com`
- ID: `get.op_content_platform.companyBlogroll.query`
- HAR 调用次数: 5

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `companyId` | string | `869659751` |

### `GET /services/v3/expanse/pv/company`

**公司 PV**

- Host: `napi-huawei.tianyancha.com`
- ID: `get.v3.expanse.pv.company`
- HAR 调用次数: 5

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `id` | string | `869659751` |

### `GET /services/v3/t/common/baseinfoV5/3079059596.json`

**公司详情 V5 基础信息**

- Host: `napi-huawei.tianyancha.com`
- ID: `get.t.common.baseinfoV5.json`
- HAR 调用次数: 2

### `GET /services/v3/t/details/appComIcV4/4232546510`

**公司详情主接口 (工商基础信息)**

- Host: `napi-huawei.tianyancha.com`
- ID: `get.v3.t.details.appComIcV4`
- HAR 调用次数: 1

### `GET /services/v3/t/details/appComIcV4/864561630`

**公司详情主接口 (工商基础信息)**

- Host: `napi-huawei.tianyancha.com`
- ID: `get.v3.t.details.appComIcV4`
- HAR 调用次数: 1

### `GET /services/v3/t/details/appComIcV4/869659751`

**公司详情主接口 (工商基础信息)**

- Host: `napi-huawei.tianyancha.com`
- ID: `get.v3.t.details.appComIcV4`
- HAR 调用次数: 1

### `POST /tyc-enterprise-dimview/company/dimension/count/logEvent`

**维度计数埋点**

- Host: `cloud-gateway.tianyancha.com`
- ID: `post.company.dimension.count.logEvent`
- HAR 调用次数: 2

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `companyId` | string | `869659751` |
| `dimKey` | string | `bidExcludeBuildCount` |
| `pfasterCount` | string | `` |
| `allCountV3Count` | integer | `2470` |
| `listCount` | integer | `2472` |

**POST 请求体示例:**

```json
{"companyId":"869659751","dimKey":"bidExcludeBuildCount","pfasterCount":"","allCountV3Count":2470,"listCount":2472}
```


## dev

### `GET /cloud-company-development/company/development/financinghistorylist`

**融资历史**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_company_development.company.development.financinghistorylist`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |

### `GET /cloud-company-development/company/development/jingpinlist`

**竞品**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_company_development.company.development.jingpinlist`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |

### `GET /cloud-company-development/company/development/teammemberlist`

**核心团队**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_company_development.company.development.teammemberlist`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |

### `POST /cloud-company-development/company/honor/list`

**荣誉资质**

- Host: `capi.tianyancha.com`
- ID: `post.cloud_company_development.company.honor.list`
- HAR 调用次数: 8

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `cid` | string | `869659751` |
| `isHistory` | integer | `1` |
| `pageSize` | integer | `10` |
| `pageNum` | integer | `1` |
| `honorKind` | string | `-100` |
| `honorLevel` | string | `-100` |
| `publishYear` | string | `-100` |
| `fullSearchText` | string | `` |

**POST 请求体示例:**

```json
{"cid":"869659751","isHistory":1,"pageSize":10,"pageNum":1}
```

### `GET /cloud-company-development/scienceTechnology/detail`

**科技创新详情**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_company_development.scienceTechnology.detail`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |


## equity

### `POST /cloud-company-background/company/actual/controller/list`

**实际控制人**

- Host: `capi.tianyancha.com`
- ID: `post.company.actual.controller.list`
- HAR 调用次数: 3

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `entityId` | string | `869659751` |

**POST 请求体示例:**

```json
{"entityId":"869659751"}
```

### `POST /cloud-company-background/company/control/company/list`

**控制的企业**

- Host: `capi.tianyancha.com`
- ID: `post.company.control.company.list`
- HAR 调用次数: 4

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `companyGid` | string | `869659751` |
| `entityType` | integer | `1` |
| `pageSize` | integer | `10` |
| `pageNum` | integer | `1` |
| `searchKey` | string | `` |

**POST 请求体示例:**

```json
{"companyGid":"869659751","entityType":1,"pageSize":10,"pageNum":1}
```

### `GET /cloud-company-background/company/shareholderContributionList`

**股东出资信息**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_company_background.company.shareholderContributionList`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `864561630` |
| `pageNum` | string | `1` |
| `pageSize` | string | `10` |
| `sortField` | string | `` |
| `sortType` | string | `-100` |

### `GET /cloud-operating-risk/operating/stockPledge/shareholderList.json`

**出质股东列表**

- Host: `capi.tianyancha.com`
- ID: `get.operating.stockPledge.shareholderList.json`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |

### `GET /cloud-other-information/companyinfo/reg/capital/graph`

**注册资本关系图**

- Host: `capi.tianyancha.com`
- ID: `get.companyinfo.reg.capital.graph`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `companyGid` | string | `869659751` |


## finance

### `GET /cloud-company-background/company/financialAnalysis.json`

**财务分析**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_company_background.company.financialAnalysis.json`
- HAR 调用次数: 2

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `hkReport` | string | `false` |

### `GET /cloud-company-background/company/financialClues/overview`

**财务线索概览**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_company_background.company.financialClues.overview`
- HAR 调用次数: 5

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |


## group

### `POST /tyc-enterprise-layout/web/human/analysis/config`

**个人分析布局配置**

- Host: `capi.tianyancha.com`
- ID: `post.web.human.analysis.config`
- HAR 调用次数: 1

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `humanNameId` | string | `2350585864` |
| `companyId` | string | `2350585863` |

**POST 请求体示例:**

```json
{"humanNameId":"2350585864","companyId":"2350585863"}
```


## history

### `GET /cloud-business-state/license/historyLicenseList`

**历史许可**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_business_state.license.historyLicenseList`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |

### `POST /cloud-history-information/historyCompanyBackground/foreignInvestment/v3`

**历史对外投资**

- Host: `capi.tianyancha.com`
- ID: `post.cloud_history_information.historyCompanyBackground.foreignInvestment.v3`
- HAR 调用次数: 6

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | integer | `10` |
| `pageNum` | integer | `1` |
| `benefitSharesType` | integer | `1` |
| `percentLevel` | string | `-100` |
| `registation` | string | `-100` |
| `province` | string | `-100` |
| `category` | string | `-100` |
| `fullSearchText` | string | `` |

**POST 请求体示例:**

```json
{"gid":"869659751","pageSize":10,"pageNum":1,"benefitSharesType":1}
```

### `GET /cloud-history-information/historyCompanyBackground/industrialCommercialInformationV2`

**历史工商信息**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_history_information.historyCompanyBackground.industrialCommercialInformationV2`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `cid` | string | `869659751` |

### `GET /cloud-history-information/historyCompanyBackground/officerForWeb`

**历史主要人员**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_history_information.historyCompanyBackground.officerForWeb`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |

### `GET /cloud-history-information/historyCompanyBackground/staffMirror/list`

**历史员工镜像**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_history_information.historyCompanyBackground.staffMirror.list`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |

### `GET /cloud-history-information/historyCompanyBackground/web/shareHolderMirror/list`

**历史股东镜像**

- Host: `capi.tianyancha.com`
- ID: `get.historyCompanyBackground.web.shareHolderMirror.list`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |

### `GET /cloud-history-information/historyHumanJudicialRisk/allHistoryPositions`

**所有历史任职**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_history_information.historyHumanJudicialRisk.allHistoryPositions`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `hgid` | string | `2350585864` |
| `cgid` | string | `2350585863` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |

### `GET /cloud-history-information/historyHumanJudicialRisk/holder`

**历史股东身份**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_history_information.historyHumanJudicialRisk.holder`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `hgid` | string | `2350585864` |
| `cgid` | string | `2350585863` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |

### `GET /cloud-history-information/historyHumanJudicialRisk/legalPerson`

**历史法定代表人**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_history_information.historyHumanJudicialRisk.legalPerson`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `hgid` | string | `2350585864` |
| `cgid` | string | `2350585863` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |

### `GET /cloud-history-information/historyHumanJudicialRisk/officer`

**历史主要人员身份**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_history_information.historyHumanJudicialRisk.officer`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `hgid` | string | `2350585864` |
| `cgid` | string | `2350585863` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |

### `GET /cloud-history-information/historyJudicialRisk/hearingAnnouncement`

**历史开庭公告**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_history_information.historyJudicialRisk.hearingAnnouncement`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `id` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |
| `sortType` | string | `` |
| `casereason` | string | `-100` |
| `identity` | string | `-100` |
| `fullSearchText` | string | `` |


## human

### `POST /tyc-enterprise-human-agg/humanOfficeDetail`

**个人任职详情**

- Host: `capi.tianyancha.com`
- ID: `post.tyc_enterprise_human_agg.humanOfficeDetail`
- HAR 调用次数: 2

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `hid` | string | `2350585864` |
| `cid` | string | `2350585863` |
| `registationStatus` | string | `` |
| `pageSize` | integer | `10` |
| `pageNum` | integer | `1` |

**POST 请求体示例:**

```json
{"hid":"2350585864","cid":"2350585863","registationStatus":"","pageSize":10,"pageNum":1}
```

### `GET /tyc-human-query/employment/all`

**全部任职**

- Host: `capi.tianyancha.com`
- ID: `get.tyc_human_query.employment.all`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `hgid` | string | `2350585864` |
| `cgid` | string | `2350585863` |


## ip

### `GET /cloud-intellectual-property/intellectualProperty/icpRecordList`

**ICP 备案**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_intellectual_property.intellectualProperty.icpRecordList`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `id` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |

### `POST /cloud-intellectual-property/intellectualProperty/trademarkList`

**商标列表**

- Host: `capi.tianyancha.com`
- ID: `post.cloud_intellectual_property.intellectualProperty.trademarkList`
- HAR 调用次数: 1

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `id` | string | `869659751` |
| `ps` | integer | `10` |
| `pn` | integer | `1` |
| `category` | string | `-100` |
| `fullSearchText` | string | `` |
| `sortField` | string | `` |
| `sortType` | string | `` |

**POST 请求体示例:**

```json
{"id":"869659751","ps":10,"pn":1,"category":"-100","fullSearchText":"","sortField":"","sortType":""}
```

### `GET /cloud-intellectual-property/patent/patentListV7`

**专利列表 V7**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_intellectual_property.patent.patentListV7`
- HAR 调用次数: 2

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `id` | string | `869659751` |
| `pageNum` | string | `1` |
| `pageSize` | string | `10` |
| `history` | string | `0` |
| `sortField` | string | `` |
| `sortType` | string | `-100` |
| `type` | string | `-100` |
| `lprs` | string | `-100` |
| `applyYear` | string | `-100` |
| `pubYear` | string | `-100` |
| `fullSearchText` | string | `` |

### `GET /cloud-intellectual-property/patent/statistics`

**专利统计**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_intellectual_property.patent.statistics`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `cgid` | string | `869659751` |

### `POST /cloud-intellectual-property/trademark/document/list`

**商标文档列表**

- Host: `capi.tianyancha.com`
- ID: `post.cloud_intellectual_property.trademark.document.list`
- HAR 调用次数: 1

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `cgid` | string | `869659751` |
| `pageSize` | integer | `10` |
| `pageNum` | integer | `1` |
| `docType` | string | `-100` |
| `caseIdentity` | string | `-100` |

**POST 请求体示例:**

```json
{"cgid":"869659751","pageSize":10,"pageNum":1,"docType":"-100","caseIdentity":"-100"}
```

### `GET /cloud-intellectual-property/trademark/statistics`

**商标统计**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_intellectual_property.trademark.statistics`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `cgid` | string | `869659751` |


## judicial

### `GET /cloud-history-information/historyJudicialRisk/executedPerson`

**历史被执行人**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_history_information.historyJudicialRisk.executedPerson`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `id` | string | `869659751` |
| `pageNum` | string | `1` |
| `pageSize` | string | `10` |

### `POST /cloud-history-information/historyJudicialRisk/lawsuitWithLabelV1`

**历史带标签诉讼**

- Host: `capi.tianyancha.com`
- ID: `post.cloud_history_information.historyJudicialRisk.lawsuitWithLabelV1`
- HAR 调用次数: 6

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `id` | string | `869659751` |
| `pageSize` | integer | `10` |
| `pageNum` | integer | `1` |
| `sortField` | array | `[]` |
| `sortDirect` | array | `[]` |
| `identity` | array | `[]` |
| `casereason` | string | `-100` |
| `area` | string | `-100` |
| `publishYear` | string | `-100` |
| `publishMonth` | string | `-100` |
| `courtLevel` | string | `-100` |
| `judgeResult` | string | `-100` |
| `caseType` | string | `-100` |
| `documentType` | string | `-100` |
| `procType` | string | `-100` |
| `caseAmt` | string | `-100` |
| `fullSearchText` | string | `` |

**POST 请求体示例:**

```json
{"id":"869659751","pageSize":10,"pageNum":1,"sortField":[],"sortDirect":[]}
```

### `POST /cloud-history-information/judicialRisk/courtRegisters`

**历史立案登记**

- Host: `capi.tianyancha.com`
- ID: `post.cloud_history_information.judicialRisk.courtRegisters`
- HAR 调用次数: 6

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `id` | string | `869659751` |
| `history` | integer | `1` |
| `cgid` | string | `869659751` |
| `pageSize` | integer | `10` |
| `pageNum` | integer | `1` |
| `identity` | string | `-100` |
| `reason` | string | `-100` |
| `publishYear` | string | `-100` |
| `fullSearchText` | string | `` |

**POST 请求体示例:**

```json
{"gid":"869659751","id":"869659751","history":1,"cgid":"869659751","pageSize":10,"pageNum":1}
```

### `POST /cloud-judicial-risk/company/courtAnnouncement`

**开庭公告**

- Host: `capi.tianyancha.com`
- ID: `post.cloud_judicial_risk.company.courtAnnouncement`
- HAR 调用次数: 5

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `history` | integer | `1` |
| `cgid` | string | `869659751` |
| `pageSize` | integer | `10` |
| `pageNum` | integer | `1` |
| `identity` | string | `-100` |
| `bltntypename` | string | `-100` |
| `publishYear` | string | `-100` |
| `reason` | string | `-100` |
| `fullSearchText` | string | `` |

**POST 请求体示例:**

```json
{"gid":"869659751","history":1,"cgid":"869659751","pageSize":10,"pageNum":1}
```

### `POST /cloud-judicial-risk/judicial/lawsuit/statistic`

**诉讼统计**

- Host: `capi.tianyancha.com`
- ID: `post.cloud_judicial_risk.judicial.lawsuit.statistic`
- HAR 调用次数: 1

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `864561630` |
| `history` | boolean | `False` |

**POST 请求体示例:**

```json
{"gid":"864561630","history":false}
```

### `GET /cloud-judicial-risk/judicialCase/analysisInfo/v2`

**司法案件统计摘要**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_judicial_risk.judicialCase.analysisInfo.v2`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `cgid` | string | `869659751` |

### `GET /cloud-judicial-risk/judicialCase/caseAmount/distribute/v2`

**案件金额分布**

- Host: `capi.tianyancha.com`
- ID: `get.judicialCase.caseAmount.distribute.v2`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `cgid` | string | `869659751` |

### `GET /cloud-judicial-risk/judicialCase/caseLocation/distribute/v2`

**地区分布**

- Host: `capi.tianyancha.com`
- ID: `get.judicialCase.caseLocation.distribute.v2`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `cgid` | string | `869659751` |

### `GET /cloud-judicial-risk/judicialCase/caseNum/distribute/v2`

**案件数量分布**

- Host: `capi.tianyancha.com`
- ID: `get.judicialCase.caseNum.distribute.v2`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `cgid` | string | `869659751` |

### `GET /cloud-judicial-risk/judicialCase/caseReason/distribute/v2`

**案由分布**

- Host: `capi.tianyancha.com`
- ID: `get.judicialCase.caseReason.distribute.v2`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `cgid` | string | `869659751` |

### `GET /cloud-judicial-risk/judicialCase/caseTrends/distribute/v2`

**案件趋势分布 (按年)**

- Host: `capi.tianyancha.com`
- ID: `get.judicialCase.caseTrends.distribute.v2`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `cgid` | string | `869659751` |

### `GET /cloud-judicial-risk/judicialCase/caseType/distribute/v2`

**案件类型分布**

- Host: `capi.tianyancha.com`
- ID: `get.judicialCase.caseType.distribute.v2`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `cgid` | string | `869659751` |

### `GET /cloud-judicial-risk/judicialCase/entityinfo`

**案件实体信息**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_judicial_risk.judicialCase.entityinfo`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `cgid` | string | `869659751` |
| `caseIdentity` | string | `1` |

### `GET /cloud-judicial-risk/judicialCase/identity/distribute/v2`

**当事人身份分布**

- Host: `capi.tianyancha.com`
- ID: `get.judicialCase.identity.distribute.v2`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `cgid` | string | `869659751` |

### `POST /cloud-judicial-risk/judicialCase/list/v2`

**司法案件列表 V2**

- Host: `capi.tianyancha.com`
- ID: `post.cloud_judicial_risk.judicialCase.list.v2`
- HAR 调用次数: 6

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | integer | `10` |
| `pageNum` | integer | `1` |
| `caseType` | string | `-100` |
| `caseReason` | string | `-100` |
| `trialProcedure` | string | `-100` |
| `caseIdentity` | string | `-100` |
| `caseTag` | string | `-100` |
| `disputeObjectGid` | string | `-100` |
| `caseLocation` | string | `-100` |
| `year` | string | `-100` |
| `fullSearchText` | string | `` |
| `needFilter` | integer | `1` |
| `isSameSerialCaseAgg` | integer | `1` |
| `caseTitleId` | string | `` |
| `source` | string | `` |

**POST 请求体示例:**

```json
{"gid":"869659751","pageSize":10,"pageNum":1,"caseType":"-100","caseReason":"-100","trialProcedure":"-100","caseIdentity":"-100","caseTag":"-100","disputeObjectGid":"-100","caseLocation":"-100","year":"-100","fullSearchText":"","needFilter":1,"isSameSerialCaseAgg":1,"caseTitleId":"","source":""}
```

### `GET /cloud-judicial-risk/litigationRelated/caseReason/distribute/v2`

**相关诉讼案由分布**

- Host: `capi.tianyancha.com`
- ID: `get.litigationRelated.caseReason.distribute.v2`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |

### `GET /cloud-judicial-risk/litigationRelated/identity/distribute/v2`

**相关诉讼身份分布**

- Host: `capi.tianyancha.com`
- ID: `get.litigationRelated.identity.distribute.v2`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |

### `GET /cloud-judicial-risk/litigationRelated/list/v2`

**相关诉讼列表**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_judicial_risk.litigationRelated.list.v2`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |
| `subjectType` | string | `` |
| `relationType` | string | `` |
| `fullSearchText` | string | `` |

### `GET /cloud-judicial-risk/litigationRelated/subjectType/distribute/v2`

**相关诉讼主体类型分布**

- Host: `capi.tianyancha.com`
- ID: `get.litigationRelated.subjectType.distribute.v2`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |

### `GET /cloud-judicial-risk/risk/courtNotice`

**法院公告**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_judicial_risk.risk.courtNotice`
- HAR 调用次数: 4

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `id` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |
| `sortType` | string | `` |
| `fullSearchText` | string | `` |
| `casereason` | string | `-100` |
| `identity` | string | `-100` |
| `year` | string | `-100` |

### `POST /cloud-judicial-risk/risk/lawsuitV1`

**诉讼列表 V1**

- Host: `capi.tianyancha.com`
- ID: `post.cloud_judicial_risk.risk.lawsuitV1`
- HAR 调用次数: 2

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `864561630` |
| `pageSize` | integer | `10` |
| `pageNum` | integer | `1` |
| `sortField` | array | `[]` |
| `sortDirect` | array | `[]` |
| `identity` | array | `[]` |
| `casereason` | string | `-100` |
| `area` | string | `-100` |
| `publishYear` | string | `-100` |
| `publishMonth` | string | `-100` |
| `courtLevel` | string | `-100` |
| `judgeResult` | string | `-100` |
| `caseType` | string | `-100` |
| `documentType` | string | `-100` |
| `procType` | string | `-100` |
| `caseAmt` | string | `-100` |
| `fullSearchText` | string | `` |

**POST 请求体示例:**

```json
{"gid":"864561630","pageSize":10,"pageNum":1,"sortField":[],"sortDirect":[]}
```


## listed

### `GET /cloud-listed-company/listed/aShareBaseInfo.json`

**A 股基础信息**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_listed_company.listed.aShareBaseInfo.json`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |

### `POST /cloud-listed-company/listed/announcementList`

**公告列表**

- Host: `capi.tianyancha.com`
- ID: `post.cloud_listed_company.listed.announcementList`
- HAR 调用次数: 5

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageNum` | integer | `1` |
| `pageSize` | integer | `10` |
| `stockType` | integer | `1` |
| `categorys` | array | `[""]` |
| `year` | string | `` |
| `keyword` | string | `` |

**POST 请求体示例:**

```json
{"gid":"869659751","pageNum":1,"pageSize":10,"stockType":1,"categorys":[""],"year":"","keyword":""}
```

### `GET /cloud-listed-company/listed/announcementStatistic`

**公告统计**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_listed_company.listed.announcementStatistic`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `stockType` | string | `1` |

### `GET /cloud-listed-company/listed/bonusInfo.json`

**分红送股信息**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_listed_company.listed.bonusInfo.json`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |

### `GET /cloud-listed-company/listed/coreTheme.json`

**核心题材**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_listed_company.listed.coreTheme.json`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |

### `GET /cloud-listed-company/listed/equityChange.json`

**股本结构变动**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_listed_company.listed.equityChange.json`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |

### `GET /cloud-listed-company/listed/getCorpBasicInfo`

**公司基本信息**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_listed_company.listed.getCorpBasicInfo`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `` |

### `GET /cloud-listed-company/listed/getCorpContactInfo.json`

**公司联系方式**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_listed_company.listed.getCorpContactInfo.json`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `` |

### `GET /cloud-listed-company/listed/getCorpGuarantees.json`

**公司担保**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_listed_company.listed.getCorpGuarantees.json`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |

### `GET /cloud-listed-company/listed/getCorpIllegals.json`

**公司违规**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_listed_company.listed.getCorpIllegals.json`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |

### `GET /cloud-listed-company/listed/getCorpMainIndex.json`

**公司主要指标**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_listed_company.listed.getCorpMainIndex.json`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `` |

### `GET /cloud-listed-company/listed/getProspectusList.json`

**招股书列表**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_listed_company.listed.getProspectusList.json`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |

### `GET /cloud-listed-company/listed/getSecBasicInfo`

**证券基本信息**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_listed_company.listed.getSecBasicInfo`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |

### `GET /cloud-listed-company/listed/holdingCompany.json`

**控股参股公司**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_listed_company.listed.holdingCompany.json`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |
| `sortType` | string | `-100` |

### `GET /cloud-listed-company/listed/issueRelated.json`

**发行相关**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_listed_company.listed.issueRelated.json`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |

### `GET /cloud-listed-company/listed/noRepeatSeniorExecutive`

**高管 (去重)**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_listed_company.listed.noRepeatSeniorExecutive`
- HAR 调用次数: 2

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | string | `20` |
| `pageNum` | string | `1` |

### `GET /cloud-listed-company/listed/seniorExecutiveV2`

**高管 V2**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_listed_company.listed.seniorExecutiveV2`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |
| `managerGroup` | string | `` |

### `GET /cloud-listed-company/listed/seniorStatistic`

**高管统计**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_listed_company.listed.seniorStatistic`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `type` | string | `1` |

### `GET /cloud-listed-company/listed/shareStructure.json`

**股本结构**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_listed_company.listed.shareStructure.json`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `time` | string | `` |

### `GET /cloud-listed-company/listed/stock/basicInfo`

**股票基本信息**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_listed_company.listed.stock.basicInfo`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `bondNum` | string | `300354` |
| `type` | string | `A%E8%82%A1` |

### `GET /cloud-listed-company/listed/stock/trendDaily`

**股票日线趋势**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_listed_company.listed.stock.trendDaily`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `bondNum` | string | `300354` |
| `type` | string | `A%E8%82%A1` |

### `GET /cloud-listed-company/listed/topTenHolder`

**十大股东**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_listed_company.listed.topTenHolder`
- HAR 调用次数: 12

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `type` | string | `1` |
| `bondNum` | string | `300354tycA%E8%82%A1` |
| `time` | string | `` |

### `POST /cloud-newdim/listedCompany/financial/listV2`

**财务报表 V2**

- Host: `capi.tianyancha.com`
- ID: `post.cloud_newdim.listedCompany.financial.listV2`
- HAR 调用次数: 4

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `timeType` | string | `QUARTER` |
| `dataType` | string | `FINANCIAL` |
| `companyType` | string | `A` |
| `codeType` | string | `HB` |
| `hideLine` | boolean | `False` |
| `showBasis` | boolean | `False` |
| `amountUnit` | integer | `0` |
| `timeSort` | integer | `0` |
| `decimal` | integer | `2` |
| `quarterList` | array | `[5, 4]` |

**POST 请求体示例:**

```json
{"gid":"869659751","timeType":"QUARTER","dataType":"FINANCIAL","companyType":"A","codeType":"HB","hideLine":false,"showBasis":false,"amountUnit":0,"timeSort":0,"decimal":2,"quarterList":[5,4]}
```


## meta

### `GET /next/web/apollo/config`

**Apollo 动态配置**

- Host: `napi-huawei.tianyancha.com`
- ID: `get.next.web.apollo.config`
- HAR 调用次数: 15

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `key` | string | `headerApplicationSetting` |

**响应示例:**

```json
{"data":"{\n  \"data\": [\n    [\n      {\n        \"title\": \"风险查询\",\n        \"links\": [\n          {\n            \"label\": \"查风险\",\n            \"href\": \"https://www.tianyancha.com/risk\",\n            \"tip\": \"查询企业人员风险，合理决策\",\n            \"badge\": \"hot\"\n          },\n          {\n            \"label\": \"查老赖\",\n            \"href\": \"https://www.tianyancha.com/dishonest\",\n            \"tip\": \"查失信，规避合作风险\"\n          },\n          {\n            \"label\": \"查诉讼\",\n            \"href\": \"https://susong.tianyancha.com/\",\n            \"tip\": \"查询企业诉讼，追踪案件进展\"\n          }\n        ]\n      },\n      {\n        \"title\": \"知识产权\",\n        \"links\": [\n          {\n            \"label\": \"查商标\",\n            \"href\": \"https://shangbiao.tianyancha.com/\",\n            \"tip\": \"智能查询识别，降低注册风险\"\n          },\n          {\n            \"label\": \"查专利\",\n            \"href\": \"https://zhuanli.tianyancha.com/\",\n            \"tip\": \"智能检索专利数据库\"\n          },\n          {\n            \"label\": \"软件著作权\",\n            \"href\": \"https://banquan.tianyancha.com/rj\",\n            \"tip\": \"软件著作权，速查即得\"\n          },\n          {\n            \"labe
```

### `POST /overlapping-abtest-traffic/abtest/experiment`

**ABTest 实验**

- Host: `capi.tianyancha.com`
- ID: `post.overlapping_abtest_traffic.abtest.experiment`
- HAR 调用次数: 2

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `experimentKey` | array | `["web_picture_related_company_tycid", "pc_company_person_dyn` |
| `userIdentity` | object | `{"deviceUuid": "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx", "mobile":` |

**POST 请求体示例:**

```json
{"experimentKey":["web_picture_related_company_tycid","pc_company_person_dynamics_2509","company_info_dim_index_pc_2510"],"userIdentity":{"deviceUuid":"xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx","mobile":"1XXXXXXXXXX","userId":"0"}}
```

**响应示例:**

```json
{"state":"ok","message":"","special":"","vipMessage":"","isLogin":0,"errorCode":0,"data":[{"experimentKey":"web_picture_related_company_tycid","experimentUnitValue":"1"},{"experimentKey":"pc_company_person_dynamics_2509","experimentUnitValue":"0"},{"experimentKey":"company_info_dim_index_pc_2510","experimentUnitValue":"1"}]}
```

### `GET /service-auth/service/global/auth`

**全局权限**

- Host: `cloud-gateway.tianyancha.com`
- ID: `get.service_auth.service.global.auth`
- HAR 调用次数: 9


## misc

### `GET /4232546510/2025`

- Host: `nianbao.tianyancha.com`
- ID: `get.`
- HAR 调用次数: 1

**响应示例:**

```json
<!DOCTYPE html><html lang="zh-Hans-CN"><head><meta charSet="utf-8"/><link rel="preconnect" href="https://cdn.tianyancha.com" crossorigin="anonymous"/><link rel="dns-prefetch" href="https://cdn.tianyancha.com"/><link rel="preconnect" href="https://capi.tianyancha.com"/><link rel="dns-prefetch" href="https://capi.tianyancha.com"/><link rel="preconnect" href="https://napi-huawei.tianyancha.com"/><link rel="dns-prefetch" href="https://napi-huawei.tianyancha.com"/><link rel="shortcut icon" href="https://cdn.tianyancha.com/wap/images/18blue/weixinlogo.png" type="image/x-icon"/><link rel="canonical" href="https://www.tianyancha.com/annualReport/4232546510/2025"/><meta name="viewport" content="width=device-width, initial-scale=1"/><meta name="renderer" content="webkit"/><meta http-equiv="X-UA-Compatible" content="IE=edge,chrome=1"/><meta name="format-detection" content="telephone=no"/><meta name="MobileOptimized" content="width"/><meta name="HandheldFriendly" content="true"/><meta name="applicable-device" content="pc"/><meta name="mobile-agent" content="format=html5; url=https://m.tianyancha.com/company/4232546510"/><link rel="alternate" media="only screen and (max-width:640px)" href="http
```

### `GET /cloud-app-management/resource/config/web/getByUser`

**用户资源配置**

- Host: `capi.tianyancha.com`
- ID: `get.resource.config.web.getByUser`
- HAR 调用次数: 2

### `GET /cloud-app-management/service/layout/vipStatus`

**VIP 状态**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_app_management.service.layout.vipStatus`
- HAR 调用次数: 4

### `GET /cloud-business-state/announcement/announcementReport`

**公告报告**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_business_state.announcement.announcementReport`
- HAR 调用次数: 2

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `graphId` | string | `869659751` |
| `type` | string | `1` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |

### `GET /cloud-business-state/check/certificationSupervision/list`

**资质认证抽查**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_business_state.check.certificationSupervision.list`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |

### `GET /cloud-business-state/check/list`

**抽查检查**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_business_state.check.list`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `name` | string | `%E6%B1%9F%E8%8B%8F%E4%B8%9C%E5%8D%8E%E6%B5%8B%E8%AF%95%E6%8A` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |

### `GET /cloud-business-state/check/productQualitySupervision/list`

**产品质量抽查**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_business_state.check.productQualitySupervision.list`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |

### `GET /cloud-business-state/doublecheck/list/web`

**双随机一公开**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_business_state.doublecheck.list.web`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `graphId` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |

### `GET /cloud-business-state/v3/e/comPurchaseLand/purchaseLandV2`

**购地信息**

- Host: `capi.tianyancha.com`
- ID: `get.v3.e.comPurchaseLand.purchaseLandV2`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |

### `GET /cloud-c-report/myReport/upgrade/redDot`

**报告升级红点**

- Host: `cloud-gateway.tianyancha.com`
- ID: `get.cloud_c_report.myReport.upgrade.redDot`
- HAR 调用次数: 5

### `GET /cloud-company-background/assetTrans/showImportantInfo`

**重要信息展示权限**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_company_background.assetTrans.showImportantInfo`
- HAR 调用次数: 5

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |

### `GET /cloud-company-group/humanGroup/groupList`

**个人控制的企业集团列表**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_company_group.humanGroup.groupList`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `pid` | string | `K09M99C02RAC0AQHF` |
| `hgid` | string | `2350585864` |
| `cgid` | string | `2350585863` |
| `pageNum` | string | `1` |
| `pageSize` | string | `10` |
| `type` | string | `-100` |

### `GET /cloud-company-group/humanGroup/tagList/v2`

**集团标签**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_company_group.humanGroup.tagList.v2`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `pid` | string | `K09M99C02RAC0AQHF` |

### `GET /cloud-data-stream/top/tooltip/get/message`

**顶部提示**

- Host: `capi.tianyancha.com`
- ID: `get.top.tooltip.get.message`
- HAR 调用次数: 5

### `GET /cloud-discuss/discuss/v1/redPoint`

**讨论红点**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_discuss.discuss.v1.redPoint`
- HAR 调用次数: 2

### `GET /cloud-equity-provider/v4/hold/final/beneficiary/list`

**最终受益人**

- Host: `capi.tianyancha.com`
- ID: `get.hold.final.beneficiary.list`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageNum` | string | `1` |
| `pageSize` | string | `20` |

### `GET /cloud-facade/human/detail/modules`

**个人详情模块配置**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_facade.human.detail.modules`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `hid` | string | `2350585864` |
| `cid` | string | `2350585863` |

### `GET /cloud-intellectual-property/intellectualProperty/softwareCopyrightListV2`

**软件著作权 V2**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_intellectual_property.intellectualProperty.softwareCopyrightListV2`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `id` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |

### `GET /cloud-intellectual-property/intellectualProperty/worksCopyrightListNew`

**作品著作权**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_intellectual_property.intellectualProperty.worksCopyrightListNew`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |

### `GET /cloud-judicial-risk/risk/getCourtRegister`

**立案信息**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_judicial_risk.risk.getCourtRegister`
- HAR 调用次数: 4

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `id` | string | `869659751` |
| `history` | string | `0` |
| `cgid` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |
| `identity` | string | `-100` |
| `reason` | string | `-100` |
| `publishYear` | string | `-100` |
| `fullSearchText` | string | `` |

### `GET /cloud-monitor-provider/userCenter/getVisitorsChartWeek.json`

**访客图**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_monitor_provider.userCenter.getVisitorsChartWeek.json`
- HAR 调用次数: 5

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `companyGid` | string | `869659751` |

### `GET /cloud-operating-risk/debtAndCredit/countOverview`

**债权债务概览**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_operating_risk.debtAndCredit.countOverview`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |

### `GET /cloud-operating-risk/operating/stockPledge/detailList.json`

**股权出质详情**

- Host: `capi.tianyancha.com`
- ID: `get.operating.stockPledge.detailList.json`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |
| `status` | string | `-100` |

### `GET /cloud-operating-risk/operating/stockPledge/ratio.json`

**股权出质占比**

- Host: `capi.tianyancha.com`
- ID: `get.operating.stockPledge.ratio.json`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |
| `dateStr` | string | `` |

### `GET /cloud-operating-risk/operating/stockPledge/stockDetailList.json`

**股权出质明细**

- Host: `capi.tianyancha.com`
- ID: `get.operating.stockPledge.stockDetailList.json`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |
| `status` | string | `-100` |

### `GET /cloud-operating-risk/operating/stockPledge/trend.json`

**股权出质趋势**

- Host: `capi.tianyancha.com`
- ID: `get.operating.stockPledge.trend.json`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `pageSize` | string | `10` |
| `pageNum` | string | `1` |

### `GET /cloud-other-information/guide/shuffling`

**引导轮播**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_other_information.guide.shuffling`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `type` | string | `3` |

### `GET /cloud-other-information/risk/humanRiskPanel`

**个人风险面板**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_other_information.risk.humanRiskPanel`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `hgid` | string | `2350585864` |
| `cgid` | string | `2350585863` |

### `POST /cloud-other-information/services/v3/human/partner/page`

**合作伙伴**

- Host: `capi.tianyancha.com`
- ID: `post.v3.human.partner.page`
- HAR 调用次数: 1

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `hid` | string | `2350585864` |
| `gid` | string | `2350585863` |
| `pageSize` | integer | `10` |
| `pageNum` | integer | `1` |

**POST 请求体示例:**

```json
{"hid":"2350585864","gid":"2350585863","pageSize":10,"pageNum":1}
```

### `GET /cloud-third-party/v4/getlinks.json`

**友链 V4**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_third_party.v4.getlinks.json`
- HAR 调用次数: 13

**响应示例:**

```json
{"state":"ok","message":"","special":"","vipMessage":"","isLogin":0,"data":[{"isNoFollow":false,"name":"企业培训系统","url":"https://www.yxt.com/","order":35},{"isNoFollow":false,"name":"豆丁网","url":"https://www.docin.com","order":34},{"isNoFollow":false,"name":"有声小说","url":"https://www.ximalaya.com","order":33},{"isNoFollow":false,"name":"品牌网","url":"https://www.chinapp.com","order":32},{"isNoFollow":false,"name":"高瓴","url":"https://www.tianyancha.com/company/3226648941","order":31},{"isNoFollow":false,"name":"找法网","url":"https://china.findlaw.cn","order":30},{"isNoFollow":false,"name":"全国城市企业排名","url":"https://sitemap.tianyancha.com/city","order":29},{"isNoFollow":false,"name":"站长之家","url":"http://www.chinaz.com","order":28},{"isNoFollow":false,"name":"看准网","url":"https://www.kanzhun.com","order":24},{"isNoFollow":false,"name":"企鹅直播","url":"http://live.qq.com","order":23},{"isNoFollow":false,"name":"19楼","url":"https://www.19lou.com","order":17},{"isNoFollow":false,"name":"快科技","url":"http://www.mydrivers.com","order":16},{"isNoFollow":false,"name":"黄页88","url":"https://www.huangye88.com","order":14},{"isNoFollow":false,"name":"电子发烧友","url":"http://www.elecfans.com","order":12},{"isNoFo
```

### `GET /next/web/cdloginv2_validatev2`

**密码登录校验 (V2,含 geetest 参数)**

- Host: `napi-huawei.tianyancha.com`
- ID: `get.next.web.cdloginv2_validatev2`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `mobile` | string | `1XXXXXXXXXX` |
| `cdpassword` | string | `<hex-32>` |
| `loginway` | string | `PL` |
| `captcha_id` | string | `<hex-32>` |
| `lot_number` | string | `<hex-32>` |
| `pass_token` | string | `<scrubbed>` |
| `gen_time` | string | `1776946974` |
| `captcha_output` | string | `vv-nLxkAF8CxwGayC3zZWvWpPxjDCKmkRaE4EvynrRU2OeuhI7s3W9TI0GaA` |
| `captcha_type` | string | `pcLogin` |

### `GET /next/web/home/vajialist`

**首页导航**

- Host: `napi-huawei.tianyancha.com`
- ID: `get.next.web.home.vajialist`
- HAR 调用次数: 17

**响应示例:**

```json
{"data":{"detailList":[{"resourceKey":"navigationBar","resourceName":"首页导航栏","route":"","pictureUrl":"","tagUrl":null,"subContent":"","needLogin":0,"childrenList":[{"resourceKey":"treasureChest","resourceName":"应用","route":"","pictureUrl":"","tagUrl":null,"subContent":"","needLogin":0,"childrenList":[{"resourceKey":"综合查询5630","resourceName":"综合查询","route":"","pictureUrl":"","tagUrl":null,"subContent":"","needLogin":0,"childrenList":[{"resourceKey":"高级搜索","resourceName":"高级搜索","route":"https://www.tianyancha.com/advance/search/e-pc_homeicon","pictureUrl":"http://image.tianyancha.com/activity/image/online/edde0234d7224157876cd5cf85fd2975.png","tagUrl":null,"subContent":"","needLogin":0,"childrenList":[]},{"resourceKey":"批量查询","resourceName":"批量查询","route":"https://www.tianyancha.com/batch","pictureUrl":"http://image.tianyancha.com/activity/image/online/adb89df0da62458eaa691d74699c4333.png","tagUrl":null,"subContent":"","needLogin":0,"childrenList":[]},{"resourceKey":"天眼地图","resourceName":"天眼地图","route":"https://www.tianyancha.com/map","pictureUrl":"http://image.tianyancha.com/activity/image/online/ccfc1047c66a45c88eedea8dea55ed00.png","tagUrl":null,"subContent":"","needLogin":0,"chil
```

### `GET /next/web/seo/seoCompanyRecommend`

**SEO 推荐公司**

- Host: `napi-huawei.tianyancha.com`
- ID: `get.next.web.seo.seoCompanyRecommend`
- HAR 调用次数: 5

### `GET /next/web/seo/seoConfig`

**SEO 配置**

- Host: `napi-huawei.tianyancha.com`
- ID: `get.next.web.seo.seoConfig`
- HAR 调用次数: 5

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `type` | string | `companyPT` |

### `GET /next/web/seo/tdkConfig`

**TDK 配置**

- Host: `napi-huawei.tianyancha.com`
- ID: `get.next.web.seo.tdkConfig`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `type` | string | `human` |

### `POST /op-content-platform/resource/display/component/query`

**资源展示组件**

- Host: `capi.tianyancha.com`
- ID: `post.resource.display.component.query`
- HAR 调用次数: 2

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `pageTypes` | array | `[1]` |

**POST 请求体示例:**

```json
{"pageTypes":[1]}
```

### `GET /services/f/getTagList.json`

**标签列表**

- Host: `napi-huawei.tianyancha.com`
- ID: `get.services.f.getTagList.json`
- HAR 调用次数: 1

### `GET /services/v3/realtime/updatetime/3079059596.json`

**实时更新时间戳**

- Host: `napi-huawei.tianyancha.com`
- ID: `get.v3.realtime.updatetime.json`
- HAR 调用次数: 1

### `GET /services/v3/realtime/updatetime/4232546510.json`

**实时更新时间戳**

- Host: `napi-huawei.tianyancha.com`
- ID: `get.v3.realtime.updatetime.json`
- HAR 调用次数: 1

### `GET /services/v3/realtime/updatetime/864561630.json`

**实时更新时间戳**

- Host: `napi-huawei.tianyancha.com`
- ID: `get.v3.realtime.updatetime.json`
- HAR 调用次数: 1

### `GET /services/v3/realtime/updatetime/869659751.json`

**实时更新时间戳**

- Host: `napi-huawei.tianyancha.com`
- ID: `get.v3.realtime.updatetime.json`
- HAR 调用次数: 2

### `GET /services/v3/structure/haveEquityPermission.json`

**股权结构权限**

- Host: `napi-huawei.tianyancha.com`
- ID: `get.v3.structure.haveEquityPermission.json`
- HAR 调用次数: 5

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `id` | string | `869659751` |

### `GET /tyc-enterprise-graph/ei/get/suspected/list`

**疑似关联列表**

- Host: `capi.tianyancha.com`
- ID: `get.ei.get.suspected.list`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `companyId` | string | `869659751` |
| `pageNum` | string | `1` |
| `pageSize` | string | `10` |
| `types` | string | `` |
| `keyword` | string | `` |

### `GET /tyc-risk/services/v3/risk/havePermission`

**风险权限**

- Host: `capi.tianyancha.com`
- ID: `get.services.v3.risk.havePermission`
- HAR 调用次数: 2

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `type` | string | `1` |
| `cid` | string | `869659751` |

### `POST /tyc-trade-center/trade/init`

**交易中心初始化**

- Host: `capi.tianyancha.com`
- ID: `post.tyc_trade_center.trade.init`
- HAR 调用次数: 5

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `pageType` | integer | `2` |
| `payPointId` | string | `web_businfo_sffx_sdfxfx_com` |
| `companyId` | string | `869659751` |
| `pageSource` | integer | `1` |
| `saleCode` | string | `` |

**POST 请求体示例:**

```json
{"pageType":2,"payPointId":"web_businfo_sffx_sdfxfx_com","companyId":"869659751","pageSource":1,"saleCode":""}
```


## monitor

### `GET /cloud-monitor-provider/focus/state/`

**关注状态**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_monitor_provider.focus.state`
- HAR 调用次数: 5

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `id` | string | `869659751` |

### `GET /cloud-monitor-provider/v4/monitor/checkMonitor.json`

**监控状态 V4**

- Host: `capi.tianyancha.com`
- ID: `get.v4.monitor.checkMonitor.json`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `type` | string | `1` |
| `gid` | string | `869659751` |
| `extraId` | string | `` |

### `GET /cloud-monitor-provider/v4/monitor/checkMonitorNew.json`

**监控状态 V4 New**

- Host: `capi.tianyancha.com`
- ID: `get.v4.monitor.checkMonitorNew.json`
- HAR 调用次数: 6

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `type` | string | `1` |
| `gid` | string | `869659751` |
| `extraId` | string | `2350585863` |

### `GET /cloud-other-information/companyinfo/myPage/focusList/v3`

**我的关注列表**

- Host: `capi.tianyancha.com`
- ID: `get.companyinfo.myPage.focusList.v3`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `flag` | string | `1` |
| `pageNum` | string | `1` |
| `pageSize` | string | `10` |

### `POST /tyc-enterprise-monitor/monitor/brief/dynamic/list`

**监控动态摘要**

- Host: `capi.tianyancha.com`
- ID: `post.monitor.brief.dynamic.list`
- HAR 调用次数: 6

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `entityType` | integer | `1` |
| `hid` | string | `2350585864` |

**POST 请求体示例:**

```json
{"gid":"869659751","entityType":1}
```

### `POST /tyc-enterprise-monitor/monitor/dynamicList`

**监控动态列表**

- Host: `capi.tianyancha.com`
- ID: `post.tyc_enterprise_monitor.monitor.dynamicList`
- HAR 调用次数: 2

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `pageNum` | integer | `1` |
| `pageSize` | integer | `1` |
| `isRead` | boolean | `False` |

**POST 请求体示例:**

```json
{"pageNum":1,"pageSize":1,"isRead":false}
```

### `GET /tyc-enterprise-monitor/monitor/exist/new`

**是否有新监控**

- Host: `capi.tianyancha.com`
- ID: `get.tyc_enterprise_monitor.monitor.exist.new`
- HAR 调用次数: 2

### `GET /tyc-enterprise-monitor/monitor/report/homePop`

**监控首页弹窗**

- Host: `capi.tianyancha.com`
- ID: `get.tyc_enterprise_monitor.monitor.report.homePop`
- HAR 调用次数: 2


## news

### `GET /cloud-yq-news/company/detail/publicmsg/news/hot`

**公司热点新闻**

- Host: `capi.tianyancha.com`
- ID: `get.detail.publicmsg.news.hot`
- HAR 调用次数: 5

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `id` | string | `869659751` |
| `type` | string | `0` |

### `GET /cloud-yq-news/company/detail/publicmsg/news/related/top/companies`

**关联公司 Top**

- Host: `capi.tianyancha.com`
- ID: `get.news.related.top.companies`
- HAR 调用次数: 2

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `hid` | string | `` |
| `oid` | string | `` |

### `GET /cloud-yq-news/company/detail/publicmsg/news/sentiment/ratio`

**情感比例**

- Host: `capi.tianyancha.com`
- ID: `get.publicmsg.news.sentiment.ratio`
- HAR 调用次数: 2

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `hid` | string | `` |
| `oid` | string | `` |

### `GET /cloud-yq-news/company/detail/publicmsg/news/sentiment/trend`

**情感趋势**

- Host: `capi.tianyancha.com`
- ID: `get.publicmsg.news.sentiment.trend`
- HAR 调用次数: 2

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `gid` | string | `869659751` |
| `hid` | string | `` |
| `oid` | string | `` |

### `POST /cloud-yq-news/company/detail/publicmsg/news/webSimple/v2`

**公司舆情**

- Host: `capi.tianyancha.com`
- ID: `post.publicmsg.news.webSimple.v2`
- HAR 调用次数: 1

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `id` | string | `869659751` |
| `pn` | integer | `1` |
| `ps` | integer | `10` |
| `keyword` | string | `` |
| `sentiment` | string | `` |
| `startTime` | string | `` |
| `endTime` | string | `` |

**POST 请求体示例:**

```json
{"id":"869659751","pn":1,"ps":10,"keyword":"","sentiment":"","startTime":"","endTime":""}
```

### `POST /cloud-yq-news/human/news/list/v2`

**个人舆情**

- Host: `capi.tianyancha.com`
- ID: `post.human.news.list.v2`
- HAR 调用次数: 1

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `humanGraphId` | string | `2350585864` |
| `humanCompanyGraphId` | string | `2350585863` |
| `pn` | integer | `1` |
| `ps` | integer | `10` |
| `keyword` | string | `` |
| `sentiment` | string | `` |
| `startTime` | string | `` |
| `endTime` | string | `` |

**POST 请求体示例:**

```json
{"humanGraphId":"2350585864","humanCompanyGraphId":"2350585863","pn":1,"ps":10,"keyword":"","sentiment":"","startTime":"","endTime":""}
```

### `GET /op-content-platform/news/flash/list`

**快讯**

- Host: `capi.tianyancha.com`
- ID: `get.op_content_platform.news.flash.list`
- HAR 调用次数: 2

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `type` | string | `2` |
| `pageSize` | string | `10` |
| `cursor` | string | `` |


## search

### `POST /cloud-other-information/search/web/samePhoneCompany`

**同电话公司**

- Host: `capi.tianyancha.com`
- ID: `post.cloud_other_information.search.web.samePhoneCompany`
- HAR 调用次数: 5

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `pageNum` | integer | `1` |
| `pageSize` | integer | `20` |
| `gid` | string | `869659751` |

**POST 请求体示例:**

```json
{"pageNum":1,"pageSize":20,"gid":"869659751"}
```

### `POST /cloud-other-information/search/web/similarCompany`

**相似公司**

- Host: `capi.tianyancha.com`
- ID: `post.cloud_other_information.search.web.similarCompany`
- HAR 调用次数: 5

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `graphId` | string | `869659751` |
| `pageNum` | integer | `1` |
| `pageSize` | integer | `20` |

**POST 请求体示例:**

```json
{"graphId":"869659751","pageNum":1,"pageSize":20}
```

### `POST /cloud-tempest/company/search/filter/show`

**搜索页筛选器可选项**

- Host: `capi.tianyancha.com`
- ID: `post.company.search.filter.show`
- HAR 调用次数: 6

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `filterJson` | string | `{"economicTypeMethod":{"key":"economicTypeMethod","items":[{` |

**POST 请求体示例:**

```json
{"filterJson":"{\"economicTypeMethod\":{\"key\":\"economicTypeMethod\",\"items\":[{\"value\":\"1\"}]},\"institutionTypeMethod\":{\"key\":\"institutionTypeMethod\",\"items\":[{\"value\":\"1\"}]}}"}
```

### `GET /cloud-tempest/company/search/user/filter/list`

**用户自定义筛选**

- Host: `capi.tianyancha.com`
- ID: `get.search.user.filter.list`
- HAR 调用次数: 7

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `requestSource` | string | `suggest` |

### `POST /cloud-tempest/search/suggest/company/main`

**公司搜索联想词**

- Host: `capi.tianyancha.com`
- ID: `post.search.suggest.company.main`
- HAR 调用次数: 4

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `keyword` | string | `https://www.tianyancha.com/batch` |

**POST 请求体示例:**

```json
{"keyword":"https://www.tianyancha.com/batch"}
```

### `GET /cloud-third-party/api/v4/batch/search/company/example`

**批量查示例**

- Host: `capi.tianyancha.com`
- ID: `get.batch.search.company.example`
- HAR 调用次数: 1

### `POST /cloud-third-party/api/v4/batch/search/company/excel/list`

**Excel 结果列表**

- Host: `capi.tianyancha.com`
- ID: `post.search.company.excel.list`
- HAR 调用次数: 3

**Body 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `excelId` | string | `<scrubbed>` |
| `pageNum` | integer | `1` |
| `matchFailure` | boolean | `False` |

**POST 请求体示例:**

```json
{"excelId":"<scrubbed>","pageNum":1,"matchFailure":false}
```

### `GET /cloud-third-party/api/v4/batch/search/company/state`

**批量查状态**

- Host: `capi.tianyancha.com`
- ID: `get.batch.search.company.state`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `excelId` | string | `<scrubbed>` |

### `GET /cloud-third-party/api/v4/batch/search/import/recordDetail`

**批量查导入详情**

- Host: `capi.tianyancha.com`
- ID: `get.batch.search.import.recordDetail`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `excelId` | string | `<scrubbed>` |

### `GET /cloud-third-party/api/v4/batch/search/import/recordList`

**批量查导入历史**

- Host: `capi.tianyancha.com`
- ID: `get.batch.search.import.recordList`
- HAR 调用次数: 4

### `GET /cloud-third-party/api/v5/batch/search/company/dimInfo`

**批量查可选维度**

- Host: `capi.tianyancha.com`
- ID: `get.batch.search.company.dimInfo`
- HAR 调用次数: 2

### `GET /cloud-third-party/api/v5/batch/search/company/exportFields`

**批量查导出字段**

- Host: `capi.tianyancha.com`
- ID: `get.batch.search.company.exportFields`
- HAR 调用次数: 1

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `excelId` | string | `<scrubbed>` |


## similar

### `GET /cloud-company-background/company/peer/analysis`

**同行对比分析**

- Host: `capi.tianyancha.com`
- ID: `get.cloud_company_background.company.peer.analysis`
- HAR 调用次数: 3

**Query 参数:**

| 参数 | 类型 | 示例 |
| --- | --- | --- |
| `companyGid` | string | `869659751` |
