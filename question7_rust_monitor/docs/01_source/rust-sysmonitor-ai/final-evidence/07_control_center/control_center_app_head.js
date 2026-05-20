/* ===== data.js ===== */
// Fallback demo data for Rust SysMonitor AI Fleet.
// The live controller adapter in api-data.jsx replaces these globals whenever
// Controller API data is reachable. Field names stay English for engineering
// legibility; user-facing labels are Chinese.

var HOSTS = [{
  id: 'controller',
  hostname: 'controller',
  ip: '192.168.150.10',
  role: 'control-plane',
  roleLabel: '控制面',
  status: 'online',
  risk: 'low',
  uptime: '32d 14h',
  cpu: 18,
  mem: 42,
  disk: 38,
  inode: 12,
  fd: 28,
  procs: 184,
  threads: 1240,
  zombies: 0,
  agent: 'v0.9.4-rc2',
  kernel: '6.6.32-1-lts',
  spark: [22, 18, 20, 25, 19, 18, 16, 18, 20, 22, 18, 17, 19, 18],
  events1m: 24,
  group: 'controller'
}, {
  id: 'vm-web-1',
  hostname: 'vm-web-1',
  ip: '192.168.150.11',
  role: 'web',
  roleLabel: 'Web',
  status: 'online',
  risk: 'low',
  uptime: '21d 06h',
  cpu: 34,
  mem: 58,
  disk: 41,
  inode: 18,
  fd: 64,
  procs: 142,
  threads: 880,
  zombies: 0,
  agent: 'v0.9.4',
  kernel: '6.6.32-1-lts',
  spark: [40, 38, 42, 36, 34, 32, 30, 34, 38, 36, 32, 30, 34, 36],
  events1m: 8,
  group: 'web'
}, {
  id: 'vm-web-2',
  hostname: 'vm-web-2',
  ip: '192.168.150.12',
  role: 'web',
  roleLabel: 'Web',
  status: 'online',
  risk: 'medium',
  uptime: '21d 06h',
  cpu: 52,
  mem: 71,
  disk: 44,
  inode: 19,
  fd: 89,
  procs: 156,
  threads: 940,
  zombies: 0,
  agent: 'v0.9.4',
  kernel: '6.6.32-1-lts',
  spark: [42, 48, 52, 55, 58, 54, 50, 52, 56, 60, 58, 54, 52, 50],
  events1m: 12,
  group: 'web'
}, {
  id: 'vm-app-1',
  hostname: 'vm-app-1',
  ip: '192.168.150.13',
  role: 'app-api',
  roleLabel: 'API 应用',
  status: 'online',
  risk: 'low',
  uptime: '15d 22h',
  cpu: 28,
  mem: 49,
  disk: 36,
  inode: 14,
  fd: 112,
  procs: 168,
  threads: 1024,
  zombies: 0,
  agent: 'v0.9.4',
  kernel: '6.6.32-1-lts',
  spark: [25, 28, 30, 26, 24, 28, 32, 30, 28, 26, 24, 28, 30, 28],
  events1m: 6,
  group: 'app'
}, {
  id: 'vm-app-2',
  hostname: 'vm-app-2',
  ip: '192.168.150.14',
  role: 'app-worker',
  roleLabel: 'Worker',
  status: 'online',
  risk: 'high',
  uptime: '08d 14h',
  cpu: 41,
  mem: 64,
  disk: 39,
  inode: 16,
  fd: 78,
  procs: 96,
  threads: 612,
  zombies: 0,
  agent: 'v0.9.4',
  kernel: '6.6.32-1-lts',
  spark: [36, 38, 42, 45, 40, 38, 42, 44, 40, 36, 0, 0, 38, 41],
  events1m: 18,
  group: 'app',
  flags: ['service-down']
}, {
  id: 'vm-db-1',
  hostname: 'vm-db-1',
  ip: '192.168.150.15',
  role: 'database-primary',
  roleLabel: '主库',
  status: 'online',
  risk: 'critical',
  uptime: '42d 18h',
  cpu: 67,
  mem: 78,
  disk: 91.2,
  inode: 64,
  fd: 234,
  procs: 88,
  threads: 412,
  zombies: 0,
  agent: 'v0.9.4',
  kernel: '6.6.32-1-lts',
  spark: [62, 64, 66, 68, 70, 72, 70, 68, 70, 72, 75, 78, 80, 82],
  events1m: 32,
  group: 'database',
  flags: ['disk-pressure', 'io-busy']
}, {
  id: 'vm-db-2',
  hostname: 'vm-db-2',
  ip: '192.168.150.16',
  role: 'database-replica',
  roleLabel: '从库',
  status: 'online',
  risk: 'medium',
  uptime: '42d 18h',
  cpu: 38,
  mem: 62,
  disk: 67,
  inode: 48,
  fd: 198,
  procs: 84,
  threads: 388,
  zombies: 0,
  agent: 'v0.9.4',
  kernel: '6.6.32-1-lts',
  spark: [32, 36, 38, 40, 38, 36, 38, 40, 42, 38, 36, 38, 40, 38],
  events1m: 14,
  group: 'database'
}, {
  id: 'vm-cache-1',
  hostname: 'vm-cache-1',
  ip: '192.168.150.17',
  role: 'cache-primary',
  roleLabel: '缓存主',
  status: 'online',
  risk: 'low',
  uptime: '29d 03h',
  cpu: 22,
  mem: 81,
  disk: 28,
  inode: 8,
  fd: 156,
  procs: 64,
  threads: 240,
  zombies: 0,
  agent: 'v0.9.4',
  kernel: '6.6.32-1-lts',
  spark: [20, 22, 24, 22, 20, 22, 24, 22, 20, 22, 24, 22, 20, 22],
  events1m: 4,
  group: 'cache'
}, {
  id: 'vm-cache-2',
  hostname: 'vm-cache-2',
  ip: '192.168.150.18',
  role: 'cache-replica',
  roleLabel: '缓存从',
  status: 'online',
  risk: 'low',
  uptime: '29d 03h',
  cpu: 16,
  mem: 74,
  disk: 26,
  inode: 7,
  fd: 142,
  procs: 60,
  threads: 224,
  zombies: 0,
  agent: 'v0.9.4',
  kernel: '6.6.32-1-lts',
  spark: [14, 16, 18, 16, 14, 16, 18, 16, 14, 16, 18, 16, 14, 16],
  events1m: 3,
  group: 'cache'
}, {
  id: 'vm-queue-1',
  hostname: 'vm-queue-1',
  ip: '192.168.150.19',
  role: 'message-queue',
  roleLabel: '消息队列',
  status: 'online',
  risk: 'medium',
  uptime: '18d 11h',
  cpu: 44,
  mem: 58,
  disk: 52,
  inode: 22,
  fd: 318,
  procs: 76,
  threads: 320,
  zombies: 0,
  agent: 'v0.9.4',
  kernel: '6.6.32-1-lts',
  spark: [38, 42, 44, 48, 46, 44, 42, 44, 46, 48, 44, 42, 44, 46],
  events1m: 16,
  group: 'queue'
}, {
  id: 'vm-ops-1',
  hostname: 'vm-ops-1',
  ip: '192.168.150.20',
  role: 'ops-chaos',
  roleLabel: 'Chaos 演练',
  status: 'online',
  risk: 'high',
  uptime: '02d 06h',
  cpu: 56,
  mem: 48,
  disk: 34,
  inode: 11,
  fd: 96,
  procs: 124,
  threads: 580,
  zombies: 7,
  agent: 'v0.9.4',
  kernel: '6.6.32-1-lts',
  spark: [40, 45, 50, 55, 60, 58, 56, 54, 56, 58, 56, 54, 52, 56],
  events1m: 28,
  group: 'ops',
  flags: ['zombie-procs']
}, {
  id: 'vm-ops-2',
  hostname: 'vm-ops-2',
  ip: '192.168.150.21',
  role: 'ops-network-io',
  roleLabel: '网络 IO 演练',
  status: 'online',
  risk: 'medium',
  uptime: '02d 06h',
  cpu: 38,
  mem: 42,
  disk: 30,
  inode: 9,
  fd: 88,
  procs: 102,
  threads: 412,
  zombies: 1,
  agent: 'v0.9.4',
  kernel: '6.6.32-1-lts',
  spark: [32, 36, 38, 40, 38, 36, 38, 40, 42, 38, 36, 38, 40, 38],
  events1m: 22,
  group: 'ops'
}, {
  id: 'vm-edge-1',
  hostname: 'vm-edge-1',
  ip: '192.168.150.22',
  role: 'edge-node',
  roleLabel: '边缘',
  status: 'online',
  risk: 'low',
  uptime: '11d 09h',
  cpu: 19,
  mem: 36,
  disk: 22,
  inode: 6,
  fd: 48,
  procs: 92,
  threads: 312,
  zombies: 0,
  agent: 'v0.9.4',
  kernel: '6.6.32-1-lts',
  spark: [16, 18, 20, 18, 16, 18, 20, 18, 16, 18, 20, 18, 16, 18],
  events1m: 5,
  group: 'edge'
}, {
  id: 'vm-edge-2',
  hostname: 'vm-edge-2',
  ip: '192.168.150.23',
  role: 'edge-node',
  roleLabel: '边缘',
  status: 'online',
  risk: 'low',
  uptime: '11d 09h',
  cpu: 21,
  mem: 38,
  disk: 24,
  inode: 6,
  fd: 50,
  procs: 90,
  threads: 308,
  zombies: 0,
  agent: 'v0.9.4',
  kernel: '6.6.32-1-lts',
  spark: [18, 20, 22, 20, 18, 20, 22, 20, 18, 20, 22, 20, 18, 20],
  events1m: 4,
  group: 'edge'
}, {
  id: 'vm-edge-3',
  hostname: 'vm-edge-3',
  ip: '192.168.150.24',
  role: 'edge-node',
  roleLabel: '边缘',
  status: 'online',
  risk: 'medium',
  uptime: '11d 09h',
  cpu: 28,
  mem: 44,
  disk: 31,
  inode: 8,
  fd: 62,
  procs: 94,
  threads: 324,
  zombies: 0,
  agent: 'v0.9.4',
  kernel: '6.6.32-1-lts',
  spark: [22, 24, 26, 28, 30, 28, 26, 28, 30, 28, 26, 28, 30, 28],
  events1m: 9,
  group: 'edge',
  flags: ['file-watch']
}];
var GROUPS = [{
  id: 'controller',
  label: '控制面 · Controller',
  role: 'control-plane'
}, {
  id: 'web',
  label: 'Web 节点',
  role: 'web'
}, {
  id: 'app',
  label: '应用层 · App',
  role: 'app'
}, {
  id: 'database',
  label: '数据库 · Database',
  role: 'database'
}, {
  id: 'cache',
  label: '缓存 · Cache',
  role: 'cache'
}, {
  id: 'queue',
  label: '消息队列 · Queue',
  role: 'queue'
}, {
  id: 'ops',
  label: '演练节点 · Chaos / Ops',
  role: 'ops'
}, {
  id: 'edge',
  label: '边缘节点 · Edge',
  role: 'edge'
}];
var INCIDENTS = [{
  id: 'INC-2147',
  title: '主库磁盘使用率持续上升',
  titleEn: 'Disk usage high on vm-db-1',
  risk: 'critical',
  host: 'vm-db-1',
  hostIp: '192.168.150.15',
  type: 'disk.usage.high',
  typeLabel: '存储压力',
  openedAt: '11:42:08',
  age: '36 分钟前',
  aiSummary: '主库节点存储压力持续 38 分钟。检测到 /var/lib/postgresql 数据目录在过去 6 小时内增长 14 GB，结合 I/O busy 维持 84.6%，预计在 22 小时内触发写满风险。建议执行 dry-run 清理计划并检查异常大文件。',
  confidence: 0.88,
  evidence: [{
    k: 'disk.usage',
    v: '91.2%',
    tag: 'threshold > 85%'
  }, {
    k: 'disk.growth_rate',
    v: '2.3 GB/h',
    tag: 'last 6h'
  }, {
    k: 'iodelay.busy_percent',
    v: '84.6%',
    tag: 'sustained'
  }, {
    k: 'iodelay.await_ms',
    v: '142 ms',
    tag: 'p99'
  }, {
    k: 'affected_host',
    v: 'vm-db-1',
    tag: 'primary'
  }],
  actions: ['检查 /var/lib/postgresql 内大于 1 GB 的对象', '回顾数据库日志最近的 vacuum / autovacuum 行为', '若检测到测试 fill file，执行 dry-run cleanup 计划', '不要自动删除任何未知 *.dat / *.wal 文件'],
  rootCause: '数据目录写入速率超过历史 P95，结合 I/O 延迟同步抬升，初判为写放大或非预期大对象写入。',
  trend: '上升',
  trendDelta: '+14.2% / 6h',
  evCount: 5,
  planId: 'PLAN-RM-014'
}, {
  id: 'INC-2146',
  title: '检测到僵尸进程 (zombie) 数量上升',
  titleEn: 'Zombie processes detected on vm-ops-1',
  risk: 'high',
  host: 'vm-ops-1',
  hostIp: '192.168.150.20',
  type: 'process.zombie',
  typeLabel: '进程异常',
  openedAt: '11:18:51',
  age: '1 小时前',
  aiSummary: 'vm-ops-1 当前存在 7 个僵尸进程，PPID 集中在 chaos-injector 服务下。父进程未及时 wait() 子进程退出，建议检查 PPID 1842 及对应服务日志。',
  confidence: 0.81,
  evidence: [{
    k: 'process.zombie_count',
    v: '7',
    tag: 'rising'
  }, {
    k: 'process.parent_pid',
    v: '1842',
    tag: 'chaos-injector'
  }, {
    k: 'process.zombie_trend',
    v: '+5 / 30m',
    tag: ''
  }, {
    k: 'affected_host',
    v: 'vm-ops-1',
    tag: ''
  }],
  actions: ['检查 PPID 1842 (chaos-injector) 的 wait() 调用路径', '查看 systemctl status chaos-injector.service 日志', '如确认为已知场景，标记 incident 为 acknowledged'],
  rootCause: 'chaos-injector 服务派生子进程后未回收 exit status；本身处于演练上下文，可能为预期行为。',
  trend: '上升',
  trendDelta: '+5 / 30m',
  evCount: 4,
  planId: 'PLAN-RM-013'
}, {
  id: 'INC-2145',
  title: '监控目录文件变更',
  titleEn: 'File change detected in watched path',
  risk: 'medium',
  host: 'vm-edge-3',
  hostIp: '192.168.150.24',
  type: 'file.modified',
  typeLabel: '文件事件',
  openedAt: '10:55:12',
  age: '1 小时 23 分前',
  aiSummary: '/etc/nginx/conf.d/ 路径下检测到 3 次写入事件，时间点与最近发布窗口对齐，建议人工确认是否为预期发布。',
  confidence: 0.62,
  evidence: [{
    k: 'file.events_5m',
    v: '3',
    tag: ''
  }, {
    k: 'file.path',
    v: '/etc/nginx/conf.d/upstream.conf',
    tag: ''
  }, {
    k: 'file.actor',
    v: 'deploy@ci',
    tag: 'last writer'
  }, {
    k: 'affected_host',
    v: 'vm-edge-3',
    tag: ''
  }],
  actions: ['确认是否为 CI 流水线触发的发布', '校验 nginx -t 配置是否通过'],
  rootCause: '监控目录发生变更，未自动识别为已知发布操作。',
  trend: '平稳',
  trendDelta: '—',
  evCount: 4,
  planId: 'PLAN-RM-012'
}, {
  id: 'INC-2144',
  title: 'Worker 服务进程消失',
  titleEn: 'process_watch_down on vm-app-2',
  risk: 'high',
  host: 'vm-app-2',
  hostIp: '192.168.150.14',
  type: 'process.watch.down',
  typeLabel: '服务下线',
  openedAt: '10:31:44',
  age: '1 小时 47 分前',
  aiSummary: 'rust-sysmonitor-demo-worker.service 进程从进程表消失，已连续 3 次 scrape 未发现。建议执行 dry-run restart，并核对最近发布。',
  confidence: 0.93,
  evidence: [{
    k: 'process.name',
    v: 'rust-sysmonitor-demo-worker',
    tag: 'expected'
  }, {
    k: 'process.observed_count',
    v: '0',
    tag: 'last 3 scrapes'
  }, {
    k: 'systemd.unit.state',
    v: 'failed',
    tag: ''
  }, {
    k: 'affected_host',
    v: 'vm-app-2',
    tag: ''
  }],
  actions: ['systemctl restart rust-sysmonitor-demo-worker.service (dry-run)', '检查 journalctl -u rust-sysmonitor-demo-worker -n 200'],
  rootCause: '服务进程异常退出，systemd 单元处于 failed 状态。',
  trend: '稳定',
  trendDelta: '—',
  evCount: 4,
  planId: 'PLAN-RM-011'
}, {
  id: 'INC-2143',
  title: 'Web 节点内存使用率突增',
  titleEn: 'Memory spike on vm-web-2',
  risk: 'medium',
  host: 'vm-web-2',
  hostIp: '192.168.150.12',
  type: 'memory.spike',
  typeLabel: '内存抖动',
  openedAt: '09:48:20',
  age: '2 小时 30 分前',
  aiSummary: 'vm-web-2 内存使用率在 8 分钟内从 52% 攀升至 71%，结合 RSS 集中在 nginx worker，疑似突发流量。',
  confidence: 0.71,
  evidence: [{
    k: 'mem.usage',
    v: '71.4%',
    tag: 'rising'
  }, {
    k: 'mem.top_process',
    v: 'nginx[worker]',
    tag: 'rss 1.8G'
  }, {
    k: 'tcp.active_conns',
    v: '4,128',
    tag: '+62% baseline'
  }],
  actions: ['观察 5 分钟，确认是否回落', '检查上游流量与连接数'],
  rootCause: '突发连接数上升带来 worker RSS 增长。',
  trend: '回落中',
  trendDelta: '-3% / 5m',
  evCount: 3,
  planId: 'PLAN-RM-010'
}, {
  id: 'INC-2142',
  title: 'FD 使用接近上限',
  titleEn: 'High FD on vm-queue-1',
  risk: 'low',
  host: 'vm-queue-1',
  hostIp: '192.168.150.19',
  type: 'fd.high',
  typeLabel: '文件句柄',
  openedAt: '08:22:01',
  age: '3 小时 56 分前',
  aiSummary: 'vm-queue-1 当前 FD 使用 318，距 soft limit 还有 24%，趋势平稳但建议关注消费者重连风暴。',
  confidence: 0.55,
  evidence: [{
    k: 'fd.used',
    v: '318',
    tag: 'soft 4096'
  }, {
    k: 'fd.trend',
    v: '+4 / h',
    tag: 'slow'
  }],
  actions: ['观察消费者连接重建频率'],
  rootCause: '消费者短连接较多，FD 持续增长但未越过阈值。',
  trend: '平稳',
  trendDelta: '—',
  evCount: 2,
  planId: 'PLAN-RM-009'
}];
var TASKS = [{
  id: 'TSK-8042',
  host: 'vm-db-1',
  executor: 'sre@hbo',
  type: 'fs.list_large',
  perm: 'safe',
  dryrun: true,
  status: 'success',
  created: '12:18:02',
  durMs: 412,
  audit: 'AUD-3128'
}, {
  id: 'TSK-8041',
  host: 'vm-app-2',
  executor: 'auto-remediation',
  type: 'service.restart',
  perm: 'ops',
  dryrun: true,
  status: 'success',
  created: '12:11:34',
  durMs: 86,
  audit: 'AUD-3127'
}, {
  id: 'TSK-8040',
  host: 'vm-ops-1',
  executor: 'sre@hbo',
  type: 'process.inspect',
  perm: 'safe',
  dryrun: true,
  status: 'success',
  created: '12:04:18',
  durMs: 124,
  audit: 'AUD-3126'
}, {
  id: 'TSK-8039',
  host: 'vm-db-1',
  executor: 'auto-remediation',
  type: 'fs.cleanup',
  perm: 'ops',
  dryrun: true,
  status: 'pending',
  created: '11:58:50',
  durMs: null,
  audit: 'AUD-3125'
}, {
  id: 'TSK-8038',
  host: 'vm-edge-3',
  executor: 'sre@hbo',
  type: 'config.verify',
  perm: 'safe',
  dryrun: true,
  status: 'success',
  created: '11:42:11',
  durMs: 56,
  audit: 'AUD-3124'
}, {
  id: 'TSK-8037',
  host: 'vm-web-2',
  executor: 'sre@hbo',
  type: 'fixed.action.blocked',
  perm: 'safe',
  dryrun: true,
  status: 'rejected',
  created: '11:30:02',
  durMs: null,
  audit: 'AUD-3123',
  reason: '任意命令输入被策略拒绝；Control Center 只暴露固定安全动作'
}, {
  id: 'TSK-8036',
  host: 'vm-db-2',
  executor: 'auto-remediation',
  type: 'replication.check',
  perm: 'safe',
  dryrun: true,
  status: 'success',
  created: '11:22:48',
  durMs: 318,
  audit: 'AUD-3122'
}, {
  id: 'TSK-8035',
  host: 'vm-queue-1',
  executor: 'sre@hbo',
  type: 'fd.inspect',
  perm: 'safe',
  dryrun: true,
  status: 'success',
  created: '11:08:15',
  durMs: 78,
  audit: 'AUD-3121'
}, {
  id: 'TSK-8034',
  host: 'vm-app-1',
  executor: 'sre@hbo',
  type: 'logs.tail',
  perm: 'safe',
  dryrun: true,
  status: 'failed',
  created: '10:55:32',
  durMs: 1842,
  audit: 'AUD-3120',
  reason: 'agent 超时, 未连接到目标主机'
}, {
  id: 'TSK-8033',
  host: 'vm-app-2',
  executor: 'auto-remediation',
  type: 'service.restart',
  perm: 'ops',
  dryrun: true,
  status: 'success',
  created: '10:31:48',
  durMs: 92,
  audit: 'AUD-3119'
}, {
  id: 'TSK-8032',
  host: 'controller',
  executor: 'sre@hbo',
  type: 'fleet.sync',
  perm: 'safe',
  dryrun: true,
  status: 'success',
  created: '10:18:22',
  durMs: 1206,
  audit: 'AUD-3118'
}, {
  id: 'TSK-8031',
  host: 'vm-cache-1',
  executor: 'sre@hbo',
  type: 'metrics.scrape',
  perm: 'safe',
  dryrun: true,
  status: 'success',
  created: '10:04:07',
  durMs: 44,
  audit: 'AUD-3117'
}];
var AUDIT_LOGS = [{
  id: 'AUD-3128',
  ts: '12:18:02',
  actor: 'sre@hbo',
  host: 'vm-db-1',
  action: 'fs.list_large',
  perm: 'safe',
  dryrun: true,
  allowed: true,
  reason: 'allowlist matched · prefix /var/lib'
}, {
  id: 'AUD-3127',
  ts: '12:11:34',
  actor: 'auto-remediation',
  host: 'vm-app-2',
  action: 'service.restart',
  perm: 'ops',
  dryrun: true,
  allowed: true,
  reason: 'service prefix rust-sysmonitor-* allowed'
}, {
  id: 'AUD-3126',
  ts: '12:04:18',
  actor: 'sre@hbo',
  host: 'vm-ops-1',
  action: 'process.inspect',
  perm: 'safe',
  dryrun: true,
  allowed: true,
  reason: 'read-only operation'
}, {
  id: 'AUD-3125',
  ts: '11:58:50',
  actor: 'auto-remediation',
  host: 'vm-db-1',
  action: 'fs.cleanup',
  perm: 'ops',
  dryrun: true,
  allowed: true,
  reason: 'plan PLAN-RM-014 dry-run authorized'
}, {
  id: 'AUD-3124',
  ts: '11:42:11',
  actor: 'sre@hbo',
  host: 'vm-edge-3',
  action: 'config.verify',
  perm: 'safe',
  dryrun: true,
  allowed: true,
  reason: 'verify-only · nginx -t'
}, {
  id: 'AUD-3123',
  ts: '11:30:02',
  actor: 'sre@hbo',
  host: 'vm-web-2',
  action: 'fixed.action.blocked',
  perm: 'safe',
  dryrun: true,
  allowed: false,
  reason: '任意命令输入被禁用 · 仅允许固定安全 Demo API'
}, {
  id: 'AUD-3122',
  ts: '11:22:48',
  actor: 'auto-remediation',
  host: 'vm-db-2',
  action: 'replication.check',
  perm: 'safe',
  dryrun: true,
  allowed: true,
  reason: 'monitored read endpoint'
}, {
  id: 'AUD-3121',
  ts: '11:08:15',
  actor: 'sre@hbo',
  host: 'vm-queue-1',
  action: 'fd.inspect',
  perm: 'safe',
  dryrun: true,
  allowed: true,
  reason: 'read-only operation'
}, {
  id: 'AUD-3120',
  ts: '10:55:32',
  actor: 'sre@hbo',
  host: 'vm-app-1',
  action: 'logs.tail',
  perm: 'safe',
  dryrun: true,
  allowed: false,
  reason: 'agent timeout · 未连接到目标主机'
}, {
  id: 'AUD-3119',
  ts: '10:31:48',
  actor: 'auto-remediation',
  host: 'vm-app-2',
  action: 'service.restart',
  perm: 'ops',
  dryrun: true,
  allowed: true,
  reason: 'service prefix rust-sysmonitor-* allowed'
}, {
  id: 'AUD-3118',
  ts: '10:18:22',
  actor: 'sre@hbo',
  host: 'controller',
  action: 'fleet.sync',
  perm: 'safe',
  dryrun: true,
  allowed: true,
  reason: 'sync from controller (idempotent)'
}, {
  id: 'AUD-3117',
  ts: '10:04:07',
  actor: 'sre@hbo',
  host: 'vm-cache-1',
  action: 'metrics.scrape',
  perm: 'safe',
  dryrun: true,
  allowed: true,
  reason: 'scheduled scrape window'
}, {
  id: 'AUD-3116',
  ts: '09:48:24',
  actor: 'system',
  host: 'vm-web-2',
  action: 'incident.open',
  perm: 'safe',
  dryrun: true,
  allowed: true,
  reason: 'INC-2143 auto-opened by memory.spike rule'
}, {
  id: 'AUD-3115',
  ts: '09:30:01',
  actor: 'sre@hbo',
  host: 'controller',
  action: 'policy.update',
  perm: 'ops',
  dryrun: true,
  allowed: true,
  reason: 'allowlist updated · added fs.cleanup for db role'
}];

// Mini sparkline data for charts
var CPU_DIST_HISTORY = Array.from({
  length: 36
}, (_, i) => {
  const t = i / 36;
  return {
    t,
    low: 6 + Math.round(Math.sin(t * 6.2) * 1.5),
    med: 5 + Math.round(Math.sin(t * 4.1 + 1) * 1.2),
    high: 3 + Math.round(Math.cos(t * 5.0 + 0.5) * 1.2 + i * 0.04),
    crit: 1 + Math.round(Math.max(0, Math.sin(t * 3.5 - 0.5)) * 1.2)
  };
});
var INCIDENT_TIMELINE = [{
  t: '00:00',
  critical: 0,
  high: 1,
  medium: 2,
  low: 1
}, {
  t: '02:00',
  critical: 0,
  high: 0,
  medium: 1,
  low: 2
}, {
  t: '04:00',
  critical: 0,
  high: 0,
  medium: 0,
  low: 1
}, {
  t: '06:00',
  critical: 0,
  high: 1,
  medium: 1,
  low: 0
}, {
  t: '08:00',
  critical: 0,
  high: 1,
  medium: 2,
  low: 1
}, {
  t: '09:00',
  critical: 0,
  