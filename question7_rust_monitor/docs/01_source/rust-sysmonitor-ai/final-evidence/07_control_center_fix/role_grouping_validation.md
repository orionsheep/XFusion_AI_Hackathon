# Role grouping validation

- hosts source: /api/control-center/live/hosts
- host count: 15
- events source: /api/control-center/live/events?limit=100
- parsed event timestamps: 100/100
- calculated fleet events/min: 100

| Group | Count |
|---|---:|
| 控制面 | 1 |
| WEB 节点 | 2 |
| 应用层 | 2 |
| 数据库 | 2 |
| 缓存 | 2 |
| 消息队列 | 1 |
| 演练节点 | 2 |
| 边缘节点 | 3 |
| 未分类 | 0 |

| Host | Raw role | Normalized role | Status | Raw agent_version | Displayed agent | events/min |
|---|---|---|---|---|---|---:|
| controller | unknown | 控制面 | Online | unknown | Agent online | 13 |
| vm-app-1 | unknown | 应用层 | Online | unknown | Agent online | 13 |
| vm-app-2 | unknown | 应用层 | Online | unknown | Agent online | 13 |
| vm-cache-1 | unknown | 缓存 | Online | unknown | Agent online | 0 |
| vm-cache-2 | unknown | 缓存 | Online | unknown | Agent online | 0 |
| vm-db-1 | unknown | 数据库 | Online | unknown | Agent online | 0 |
| vm-db-2 | unknown | 数据库 | Online | unknown | Agent online | 0 |
| vm-edge-1 | unknown | 边缘节点 | Online | unknown | Agent online | 0 |
| vm-edge-2 | unknown | 边缘节点 | Online | unknown | Agent online | 0 |
| vm-edge-3 | unknown | 边缘节点 | Online | unknown | Agent online | 13 |
| vm-ops-1 | unknown | 演练节点 | Online | unknown | Agent online | 13 |
| vm-ops-2 | unknown | 演练节点 | Online | unknown | Agent online | 9 |
| vm-queue-1 | unknown | 消息队列 | Online | unknown | Agent online | 0 |
| vm-web-1 | unknown | WEB 节点 | Online | unknown | Agent online | 13 |
| vm-web-2 | unknown | WEB 节点 | Online | unknown | Agent online | 13 |
