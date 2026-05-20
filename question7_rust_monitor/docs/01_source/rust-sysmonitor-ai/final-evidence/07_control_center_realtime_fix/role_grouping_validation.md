# Role Grouping Validation

- Source: `/api/control-center/live/hosts` after realtime metrics fix
- Total hosts: 15
- 控制面: 1
- WEB 节点: 2
- 应用层: 2
- 数据库: 2
- 缓存: 2
- 消息队列: 1
- 演练节点: 2
- 边缘节点: 3
- 未分类: 0

Result: grouping is based on live hosts plus role/host_id normalization; unknown is only used when neither role nor host_id pattern is recognized.
