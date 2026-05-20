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
  group: 'control-plane'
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
  id: 'control-plane',
  label: '控制面 · Controller',
  role: 'control-plane',
  order: 1
}, {
  id: 'web',
  label: 'WEB 节点',
  role: 'web',
  order: 2
}, {
  id: 'app',
  label: '应用层 · App',
  role: 'app',
  order: 3
}, {
  id: 'database',
  label: '数据库 · Database',
  role: 'database',
  order: 4
}, {
  id: 'cache',
  label: '缓存 · Cache',
  role: 'cache',
  order: 5
}, {
  id: 'queue',
  label: '消息队列 · Queue',
  role: 'queue',
  order: 6
}, {
  id: 'ops',
  label: '演练节点 · Chaos / Ops',
  role: 'ops',
  order: 7
}, {
  id: 'edge',
  label: '边缘节点 · Edge',
  role: 'edge',
  order: 8
}, {
  id: 'unknown',
  label: '其他',
  role: 'unknown',
  order: 99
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
  high: 1,
  medium: 3,
  low: 1
}, {
  t: '10:00',
  critical: 0,
  high: 2,
  medium: 2,
  low: 2
}, {
  t: '11:00',
  critical: 1,
  high: 2,
  medium: 3,
  low: 2
}, {
  t: '12:00',
  critical: 1,
  high: 2,
  medium: 3,
  low: 1
}];
var FILE_EVENTS = [{
  ts: '12:14:08',
  path: '/etc/nginx/conf.d/upstream.conf',
  op: 'modified',
  actor: 'deploy@ci'
}, {
  ts: '11:55:31',
  path: '/var/log/postgresql/postgresql.log',
  op: 'rotated',
  actor: 'logrotate'
}, {
  ts: '11:42:01',
  path: '/var/lib/postgresql/data/base/16384/test_fill_2.dat',
  op: 'created',
  actor: 'unknown'
}, {
  ts: '11:38:55',
  path: '/var/lib/postgresql/data/base/16384/test_fill_1.dat',
  op: 'created',
  actor: 'unknown'
}, {
  ts: '11:12:42',
  path: '/etc/sysmonitor/agent.toml',
  op: 'modified',
  actor: 'root'
}];
var REMEDIATION_PLANS = [{
  id: 'PLAN-RM-014',
  incident: 'INC-2147',
  host: 'vm-db-1',
  title: '主库存储清理 · dry-run',
  risk: 'critical',
  action: 'fs.cleanup',
  perm: 'ops',
  dryrun: true,
  summary: '执行只读扫描 /var/lib/postgresql, 列出大于 1 GB 的对象，命中 allowlist 中的 test_fill_*.dat 候选物。',
  safety: [{
    ok: true,
    label: 'allowlist 匹配 (fs.cleanup · 路径前缀 /var/lib/postgresql)'
  }, {
    ok: true,
    label: 'dry-run mode active · 不会执行真实删除'
  }, {
    ok: true,
    label: '审计已开启 · audit-id 将在执行时分配'
  }, {
    ok: true,
    label: '不会触碰 *.wal / *.dat 中未在 allowlist 内的对象'
  }],
  cmd: [{
    type: 'prompt',
    v: '$'
  }, {
    type: 'cmd',
    v: 'sysmon-agent fs cleanup'
  }, {
    type: 'flag',
    v: '--path /var/lib/postgresql'
  }, {
    type: 'flag',
    v: '--min-size 1G'
  }, {
    type: 'flag',
    v: '--allowlist test_fill_*.dat'
  }, {
    type: 'flag',
    v: '--dry-run'
  }],
  verification: 'disk.usage < 88% 且 iodelay.busy_percent < 70% 持续 5 分钟',
  status: 'pending'
}, {
  id: 'PLAN-RM-013',
  incident: 'INC-2146',
  host: 'vm-ops-1',
  title: '检查 chaos-injector 进程树',
  risk: 'high',
  action: 'process.inspect',
  perm: 'safe',
  dryrun: true,
  summary: '采集 PPID 1842 对应的进程树以及 wait() 状态,不发起任何写操作。',
  safety: [{
    ok: true,
    label: 'allowlist 匹配 (process.inspect · 只读)'
  }, {
    ok: true,
    label: '默认 safe 模式, 无副作用'
  }],
  cmd: [{
    type: 'prompt',
    v: '$'
  }, {
    type: 'cmd',
    v: 'sysmon-agent process inspect'
  }, {
    type: 'flag',
    v: '--ppid 1842'
  }, {
    type: 'flag',
    v: '--include-wait-status'
  }],
  verification: 'zombie_count 下降至基线 (< 1)',
  status: 'pending'
}, {
  id: 'PLAN-RM-011',
  incident: 'INC-2144',
  host: 'vm-app-2',
  title: '重启 worker 服务 · dry-run',
  risk: 'high',
  action: 'service.restart',
  perm: 'ops',
  dryrun: true,
  summary: '对 rust-sysmonitor-demo-worker.service 执行 dry-run 重启,验证 systemd 单元健康度。',
  safety: [{
    ok: true,
    label: 'allowlist 匹配 (service.restart · 前缀 rust-sysmonitor-*)'
  }, {
    ok: true,
    label: 'dry-run mode active · 不会发起真实 systemctl restart'
  }, {
    ok: true,
    label: '冷却窗口 5 分钟内只允许一次执行'
  }],
  cmd: [{
    type: 'prompt',
    v: '$'
  }, {
    type: 'cmd',
    v: 'sysmon-agent service restart'
  }, {
    type: 'flag',
    v: '--unit rust-sysmonitor-demo-worker.service'
  }, {
    type: 'flag',
    v: '--dry-run'
  }],
  verification: 'process.observed_count >= 1 且 systemd.unit.state = active',
  status: 'already-executed',
  execStatus: 'success'
}];
window.HOSTS = HOSTS;
window.GROUPS = GROUPS;
window.INCIDENTS = INCIDENTS;
window.TASKS = TASKS;
window.AUDIT_LOGS = AUDIT_LOGS;
window.CPU_DIST_HISTORY = CPU_DIST_HISTORY;
window.INCIDENT_TIMELINE = INCIDENT_TIMELINE;
window.FILE_EVENTS = FILE_EVENTS;
window.REMEDIATION_PLANS = REMEDIATION_PLANS;

/* ===== api-data.jsx ===== */
// Live Controller API adapter for the Claude Design handoff.
// It keeps the original visual components and replaces fallback globals with
// real Rust Controller data whenever the APIs are available.

const CC_API = (() => {
  const riskMap = {
    critical: 'critical',
    high: 'high',
    warning: 'medium',
    medium: 'medium',
    low: 'low',
    info: 'low'
  };
  const statusMap = {
    Online: 'online',
    online: 'online',
    Degraded: 'degraded',
    degraded: 'degraded',
    Offline: 'offline',
    offline: 'offline'
  };
  const nowLabel = () => new Date().toLocaleTimeString('zh-CN', {
    hour12: false
  });
  const lower = value => String(value || '').toLowerCase();
  const toRisk = value => riskMap[lower(value)] || 'low';
  const toStatus = value => statusMap[value] || statusMap[lower(value)] || 'offline';
  const ROLE_DEFINITIONS = [{
    key: 'control-plane',
    label: '控制面',
    order: 1,
    roles: ['control-plane', 'controller'],
    host: /^controller$/
  }, {
    key: 'web',
    label: 'WEB 节点',
    order: 2,
    roles: ['web'],
    host: /^vm-web-/
  }, {
    key: 'app',
    label: '应用层',
    order: 3,
    roles: ['app', 'app-api', 'app-worker'],
    host: /^vm-app-/
  }, {
    key: 'database',
    label: '数据库',
    order: 4,
    roles: ['database', 'database-primary', 'database-replica', 'db'],
    host: /^vm-db-/
  }, {
    key: 'cache',
    label: '缓存',
    order: 5,
    roles: ['cache', 'cache-primary', 'cache-replica'],
    host: /^vm-cache-/
  }, {
    key: 'queue',
    label: '消息队列',
    order: 6,
    roles: ['message-queue', 'queue'],
    host: /^vm-queue-/
  }, {
    key: 'ops',
    label: '演练节点',
    order: 7,
    roles: ['ops', 'ops-chaos', 'ops-network-io'],
    host: /^vm-ops-/
  }, {
    key: 'edge',
    label: '边缘节点',
    order: 8,
    roles: ['edge', 'edge-node'],
    host: /^vm-edge-/
  }];
  const normalizeRole = (role, hostId) => {
    const raw = lower(role);
    const id = lower(hostId);
    const usableRole = raw && !['unknown', 'n/a', 'na', 'none', 'null', '-'].includes(raw);
    if (usableRole) {
      const byRole = ROLE_DEFINITIONS.find(def => def.roles.includes(raw) || def.roles.some(r => raw.includes(r)));
      if (byRole) return byRole;
    }
    const byHost = ROLE_DEFINITIONS.find(def => def.host.test(id));
    if (byHost) return byHost;
    return {
      key: 'unknown',
      label: '其他',
      order: 99,
      roles: ['unknown'],
      host: /.*/
    };
  };
  const groupHostsByRole = hosts => {
    const definitions = [...ROLE_DEFINITIONS, {
      key: 'unknown',
      label: '其他',
      order: 99
    }];
    return definitions.sort((a, b) => a.order - b.order).map(def => ({
      id: def.key,
      label: def.label,
      role: def.key,
      order: def.order,
      hosts: hosts.filter(host => host.group === def.key)
    }));
  };
  const fmtEpoch = seconds => {
    if (!seconds) return 'unknown';
    return new Date(seconds * 1000).toLocaleTimeString('zh-CN', {
      hour12: false
    });
  };
  const ageLabel = seconds => {
    if (!seconds) return 'unknown';
    const diff = Math.max(0, Math.round(Date.now() / 1000) - Number(seconds));
    if (diff < 60) return `${diff}s ago`;
    if (diff < 3600) return `${Math.round(diff / 60)}m ago`;
    return `${Math.round(diff / 3600)}h ago`;
  };
  const metricValue = (event, names) => {
    const metrics = event?.event?.metrics || [];
    const found = metrics.find(metric => names.includes(metric.name));
    return found && Number.isFinite(Number(found.value)) ? Number(found.value) : null;
  };
  const parseEventTimestamp = event => {
    const raw = event?.timestamp ?? event?.event?.timestamp;
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      return raw > 1e12 ? raw / 1000 : raw;
    }
    if (typeof raw === 'string' && raw.trim()) {
      const numeric = Number(raw);
      if (Number.isFinite(numeric)) return numeric > 1e12 ? numeric / 1000 : numeric;
      const parsed = Date.parse(raw);
      if (Number.isFinite(parsed)) return parsed / 1000;
    }
    return null;
  };
  const calculateEventsPerMinute = (events, hostId = null, nowSeconds = Date.now() / 1000) => {
    const filtered = Array.isArray(events) ? events.filter(event => !hostId || event.host_id === hostId) : [];
    if (!filtered.length) return 0;
    let parsed = 0;
    let count = 0;
    filtered.forEach(event => {
      const ts = parseEventTimestamp(event);
      if (ts === null) return;
      parsed += 1;
      if (ts >= nowSeconds - 60 && ts <= nowSeconds + 5) count += 1;
    });
    return parsed ? count : null;
  };
  const buildEventsPerMinuteByHost = events => {
    const total = calculateEventsPerMinute(events);
    if (total === null) return null;
    return (events || []).reduce((acc, event) => {
      if (!event.host_id) return acc;
      acc[event.host_id] = calculateEventsPerMinute(events, event.host_id);
      return acc;
    }, {});
  };
  const latestMetric = (events, hostId, names) => {
    const matched = events.filter(event => event.host_id === hostId).sort((a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0));
    for (const event of matched) {
      const value = metricValue(event, names);
      if (value !== null) return value;
    }
    return null;
  };
  const metricSeries = (events, hostId, names, maxItems = 14) => events.filter(event => event.host_id === hostId).sort((a, b) => Number(a.timestamp || 0) - Number(b.timestamp || 0)).map(event => metricValue(event, names)).filter(value => value !== null).slice(-maxItems);
  const buildLatestMetricsByHost = events => {
    const hostIds = [...new Set((events || []).map(event => event.host_id).filter(Boolean))];
    return hostIds.reduce((acc, hostId) => {
      acc[hostId] = {
        cpu: latestMetric(events, hostId, ['cpu.usage']),
        mem: latestMetric(events, hostId, ['memory.usage', 'memory.avg_usage']),
        disk: latestMetric(events, hostId, ['disk.usage']),
        inode: latestMetric(events, hostId, ['inode.usage']),
        fd: latestMetric(events, hostId, ['fd.used']),
        fdUsage: latestMetric(events, hostId, ['fd.usage']),
        procs: latestMetric(events, hostId, ['process.count']),
        threads: latestMetric(events, hostId, ['thread.count']),
        zombies: latestMetric(events, hostId, ['zombie.count']),
        iodelay: latestMetric(events, hostId, ['iodelay.busy_percent']),
        cpuSpark: metricSeries(events, hostId, ['cpu.usage']),
        memSpark: metricSeries(events, hostId, ['memory.usage', 'memory.avg_usage']),
        diskSpark: metricSeries(events, hostId, ['disk.usage']),
        inodeSpark: metricSeries(events, hostId, ['inode.usage'])
      };
      return acc;
    }, {});
  };
  const numericMetric = value => {
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  };
  const formatUptime = seconds => {
    const total = Math.floor(Number(seconds));
    if (!Number.isFinite(total) || total < 0) return null;
    const days = Math.floor(total / 86400);
    const hours = Math.floor(total % 86400 / 3600);
    const minutes = Math.floor(total % 3600 / 60);
    if (days > 0) return `${days}d ${hours}h`;
    if (hours > 0) return `${hours}h ${minutes}m`;
    return `${minutes}m`;
  };
  const hostLatestMetric = (host, field, rawName) => {
    const live = host?.latest_metrics || {};
    const direct = numericMetric(live[field]);
    if (direct !== null) return direct;
    return numericMetric(live.raw_metrics?.[rawName]);
  };
  const metricsFromHost = host => ({
    cpu: hostLatestMetric(host, 'cpu_usage', 'cpu.usage'),
    mem: hostLatestMetric(host, 'memory_usage', 'memory.usage') ?? numericMetric(host?.latest_metrics?.raw_metrics?.['memory.avg_usage']),
    disk: hostLatestMetric(host, 'disk_usage', 'disk.usage'),
    inode: numericMetric(host?.latest_metrics?.raw_metrics?.['inode.usage']),
    fd: hostLatestMetric(host, 'fd_used', 'fd.used'),
    fdUsage: hostLatestMetric(host, 'fd_usage', 'fd.usage'),
    procs: hostLatestMetric(host, 'process_count', 'process.count'),
    threads: hostLatestMetric(host, 'thread_count', 'thread.count'),
    zombies: hostLatestMetric(host, 'zombie_count', 'zombie.count'),
    iodelay: hostLatestMetric(host, 'iodelay_busy_percent', 'iodelay.busy_percent')
  });
  const firstUsableText = (...values) => {
    const value = values.find(item => {
      const text = String(item || '').trim();
      return text && !['unknown', 'n/a', 'na', 'none', 'null', '-'].includes(lower(text));
    });
    return value ? String(value).trim() : null;
  };
  const showToast = (message, type = 'info') => {
    let root = document.getElementById('toast-root');
    if (!root) {
      root = document.createElement('div');
      root.id = 'toast-root';
      root.className = 'toast-root';
      document.body.appendChild(root);
    }
    const item = document.createElement('div');
    item.className = `toast toast-${type}`;
    item.textContent = message;
    root.appendChild(item);
    setTimeout(() => item.remove(), 3200);
  };
  const formatTime = timestamp => fmtEpoch(timestamp);
  const renderJson = (container, data) => {
    const el = typeof container === 'string' ? document.querySelector(container) : container;
    if (el) el.textContent = JSON.stringify(data, null, 2);
  };
  const setLoading = (button, loading) => {
    if (!button) return;
    button.disabled = !!loading;
    button.dataset.loading = loading ? 'true' : 'false';
  };
  const fetchJson = async (url, options) => {
    const response = await fetch(url, options);
    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch (err) {
      data = {
        raw: text
      };
    }
    if (!response.ok) {
      throw new Error(`${response.status} ${response.statusText}: ${text.slice(0, 200)}`);
    }
    return data;
  };
  const mapHost = (host, idx, latestMetricsByHost = {}, eventsPerMinuteByHost = null) => {
    const hostId = host.host_id || host.hostname || `host-${idx}`;
    const role = normalizeRole(host.normalized_role || host.role, hostId);
    const status = toStatus(host.status);
    const warnings = Number(host.warning_count || 0);
    const critical = Number(host.critical_count || 0);
    const eventMetrics = latestMetricsByHost[hostId] || {};
    const liveMetrics = metricsFromHost(host);
    const metrics = {
      cpu: liveMetrics.cpu ?? eventMetrics.cpu ?? null,
      mem: liveMetrics.mem ?? eventMetrics.mem ?? null,
      disk: liveMetrics.disk ?? eventMetrics.disk ?? null,
      inode: liveMetrics.inode ?? eventMetrics.inode ?? null,
      fd: liveMetrics.fd ?? eventMetrics.fd ?? null,
      fdUsage: liveMetrics.fdUsage ?? eventMetrics.fdUsage ?? null,
      procs: liveMetrics.procs ?? eventMetrics.procs ?? null,
      threads: liveMetrics.threads ?? eventMetrics.threads ?? null,
      zombies: liveMetrics.zombies ?? eventMetrics.zombies ?? null,
      iodelay: liveMetrics.iodelay ?? eventMetrics.iodelay ?? null,
      cpuSpark: eventMetrics.cpuSpark || [],
      memSpark: eventMetrics.memSpark || [],
      diskSpark: eventMetrics.diskSpark || [],
      inodeSpark: eventMetrics.inodeSpark || []
    };
    const agentVersion = String(host.agent_version || '').trim();
    const agent = agentVersion && !['unknown', 'n/a', 'na'].includes(lower(agentVersion)) ? agentVersion : status === 'online' ? 'Agent online' : status === 'offline' ? 'Agent offline' : 'Unknown agent';
    const uptimeSecs = numericMetric(host.uptime_secs ?? host.uptime_seconds ?? host.server_uptime_secs ?? host.latest_metrics?.raw_metrics?.['system.uptime_secs']);
    return {
      id: hostId,
      hostname: firstUsableText(host.hostname, hostId) || hostId,
      ip: firstUsableText(host.ip) || '-',
      role: role.label,
      rawRole: host.role || 'unknown',
      roleLabel: role.label,
      status,
      risk: toRisk(host.risk_level),
      uptime: formatUptime(uptimeSecs) || '等待上报',
      uptimeSecs,
      cpu: metrics.cpu ?? null,
      mem: metrics.mem ?? null,
      disk: metrics.disk ?? null,
      inode: metrics.inode ?? null,
      fd: metrics.fd ?? null,
      fdUsage: metrics.fdUsage ?? null,
      procs: metrics.procs ?? null,
      threads: metrics.threads ?? null,
      zombies: metrics.zombies ?? null,
      agent,
      kernel: `${host.os || 'linux'} ${host.arch || ''}`.trim(),
      spark: metrics.cpuSpark.length ? metrics.cpuSpark : metrics.diskSpark,
      cpuSpark: metrics.cpuSpark,
      memSpark: metrics.memSpark,
      diskSpark: metrics.diskSpark,
      inodeSpark: metrics.inodeSpark,
      events1m: eventsPerMinuteByHost ? eventsPerMinuteByHost[hostId] ?? 0 : null,
      group: role.key,
      roleOrder: role.order,
      warning_count: warnings,
      critical_count: critical,
      last_heartbeat: host.last_heartbeat_at
    };
  };
  const eventTitle = event => {
    const ev = event?.event || {};
    return ev.message || ev.event_type || ev.source || 'monitor event';
  };
  const eventRisk = event => {
    const ev = event?.event || {};
    return toRisk(ev.severity || event?.ai_report?.risk_level || 'low');
  };
  const mapIncident = (incident, idx) => {
    const host = incident.affected_hosts?.[0] || incident.host_id || 'unknown';
    const evidence = Array.isArray(incident.evidence) ? incident.evidence.map((item, i) => typeof item === 'string' ? {
      k: `evidence.${i + 1}`,
      v: item,
      tag: 'controller'
    } : item) : [];
    return {
      id: incident.incident_id || incident.id || `INC-API-${idx + 1}`,
      title: incident.title || `Incident on ${host}`,
      titleEn: incident.title || `Incident on ${host}`,
      risk: toRisk(incident.risk_level || incident.risk),
      host,
      hostIp: HOSTS.find(h => h.hostname === host || h.id === host)?.ip || 'unknown',
      type: incident.event_types?.[0] || incident.type || 'controller.incident',
      typeLabel: incident.event_types?.[0] || 'Controller Incident',
      openedAt: fmtEpoch(incident.created_at || incident.timestamp),
      age: ageLabel(incident.created_at || incident.timestamp),
      aiSummary: incident.summary || 'Controller incident with local AI-lite evidence.',
      confidence: 0.76,
      evidence,
      actions: ['查看关联事件和主机心跳', '执行 remediation dry-run 验证处置计划', '保留 allowlist 和 audit 证据'],
      rootCause: incident.summary || '由 Controller 事件聚合生成，需结合 evidence 进一步确认。',
      trend: '观察中',
      trendDelta: 'live',
      evCount: incident.event_types?.length || evidence.length || 1,
      planId: `PLAN-${incident.incident_id || idx + 1}`,
      status: incident.status || 'open'
    };
  };
  const eventToIncident = (event, idx) => ({
    id: `EV-${event.event?.id || idx + 1}`,
    title: eventTitle(event),
    titleEn: eventTitle(event),
    risk: eventRisk(event),
    host: event.host_id || 'unknown',
    hostIp: HOSTS.find(h => h.hostname === event.host_id || h.id === event.host_id)?.ip || 'unknown',
    type: event.event?.event_type || 'event',
    typeLabel: event.event?.source || event.role || 'event',
    openedAt: fmtEpoch(event.timestamp),
    age: ageLabel(event.timestamp),
    aiSummary: event.ai_report?.diagnosis || event.event?.message || 'Recent Controller event.',
    confidence: event.ai_report?.confidence || 0.62,
    evidence: [{
      k: 'event_type',
      v: event.event?.event_type || 'unknown',
      tag: event.event?.source || 'collector'
    }, {
      k: 'host',
      v: event.host_id || 'unknown',
      tag: event.role || ''
    }],
    actions: event.ai_report?.suggested_actions || ['查看事件详情', '按需运行 AI-lite explain demo'],
    rootCause: event.ai_report?.root_cause || event.event?.message || '由 collector 上报的实时事件。',
    trend: event.ai_report?.trend || '观察中',
    trendDelta: 'live',
    evCount: 1,
    planId: `PLAN-EV-${idx + 1}`
  });
  const buildPlans = incidents => incidents.slice(0, 5).map((incident, idx) => {
    const action = incident.type.includes('disk') ? 'fs.cleanup' : incident.type.includes('process') ? 'service.restart' : incident.type.includes('custom') ? 'custom.recover' : 'diagnostic.inspect';
    return {
      id: incident.planId || `PLAN-API-${idx + 1}`,
      incident: incident.id,
      host: incident.host,
      title: `${incident.title} · dry-run`,
      risk: incident.risk,
      action,
      perm: action === 'diagnostic.inspect' ? 'safe' : 'ops',
      dryrun: true,
      summary: '由 Control Center adapter 基于 live incident 生成的 dry-run 处置建议，不执行真实危险命令。',
      safety: [{
        ok: true,
        label: 'allowlist / policy guard enabled'
      }, {
        ok: true,
        label: 'dry-run mode active · executed=false'
      }, {
        ok: true,
        label: '无 Web terminal · 无任意命令输入'
      }],
      cmd: [{
        type: 'prompt',
        v: '$'
      }, {
        type: 'cmd',
        v: `sysmon-agent ${action.replace('.', ' ')}`
      }, {
        type: 'flag',
        v: `--host ${incident.host}`
      }, {
        type: 'flag',
        v: '--dry-run'
      }],
      verification: '事件风险下降且 heartbeat 持续正常',
      status: idx === 0 ? 'pending' : 'already-executed',
      execStatus: idx === 0 ? undefined : 'success'
    };
  });
  const mapTask = (task, idx) => ({
    id: task.task_id || task.id || `TASK-${idx + 1}`,
    host: task.host_id || task.host || 'unknown',
    executor: String(task.executor || 'agent').toLowerCase(),
    type: task.title || task.task_type || task.type || 'remote.task',
    perm: lower(task.permission_mode || task.perm || 'safe'),
    dryrun: task.dry_run !== false,
    status: lower(task.status || 'pending'),
    created: task.created_at || task.created || 'unknown',
    durMs: null,
    audit: task.audit_id || task.audit || 'audit-pending',
    reason: task.description || ''
  });
  const mapAudit = (entry, idx) => ({
    id: entry.audit_id || entry.id || `AUD-${idx + 1}`,
    ts: entry.timestamp || entry.ts || 'unknown',
    actor: entry.requester || entry.actor || 'controller',
    host: entry.host_id || entry.host || 'unknown',
    action: entry.action || 'remote.task',
    perm: lower(entry.permission_mode || entry.perm || 'safe'),
    dryrun: entry.dry_run !== false,
    allowed: entry.allowed !== false,
    reason: entry.reason || entry.command_preview || ''
  });
  const applyData = payload => {
    const hostList = Array.isArray(payload.hosts) ? payload.hosts : [];
    const eventList = Array.isArray(payload.events?.events) ? payload.events.events : [];
    const incidentList = Array.isArray(payload.incidents) ? payload.incidents : [];
    const taskList = Array.isArray(payload.tasks?.tasks) ? payload.tasks.tasks : [];
    const auditList = Array.isArray(payload.audit?.audit) ? payload.audit.audit : [];
    const latestMetricsByHost = buildLatestMetricsByHost(eventList);
    const eventsPerMinuteByHost = buildEventsPerMinuteByHost(eventList);
    const fleetEventsPerMinute = calculateEventsPerMinute(eventList);
    if (hostList.length > 0) {
      HOSTS = hostList.map((host, idx) => mapHost(host, idx, latestMetricsByHost, eventsPerMinuteByHost)).sort((a, b) => a.roleOrder - b.roleOrder || a.hostname.localeCompare(b.hostname));
      window.HOSTS = HOSTS;
      window.__CONTROL_CENTER_GROUPS = groupHostsByRole(HOSTS);
    }
    if (incidentList.length > 0) {
      INCIDENTS = incidentList.map(mapIncident);
      window.INCIDENTS = INCIDENTS;
    } else if (eventList.length > 0) {
      INCIDENTS = eventList.slice(0, 12).map(eventToIncident);
      window.INCIDENTS = INCIDENTS;
    } else if (hostList.length > 0) {
      const firstHost = HOSTS[0]?.hostname || HOSTS[0]?.id || 'controller';
      INCIDENTS = [{
        id: 'INC-LIVE-EMPTY',
        title: '当前无活跃 Incident',
        titleEn: 'No active incident from Controller API',
        risk: 'low',
        host: firstHost,
        hostIp: HOSTS[0]?.ip || 'unknown',
        type: 'fleet.healthy',
        typeLabel: 'Empty state',
        openedAt: nowLabel(),
        age: 'live',
        aiSummary: 'Controller API 可用，但当前 incidents/events 为空；页面显示真实空状态而不是静态告警数据。',
        confidence: 1,
        evidence: [{
          k: 'api.incidents',
          v: '0',
          tag: 'live'
        }],
        actions: ['可点击安全故障触发按钮生成演示事件', '或等待 Agent 上报真实事件'],
        rootCause: '无活跃异常。',
        trend: '平稳',
        trendDelta: 'live',
        evCount: 0,
        planId: 'PLAN-LIVE-EMPTY'
      }];
      window.INCIDENTS = INCIDENTS;
    }
    if (INCIDENTS.length > 0) {
      REMEDIATION_PLANS = buildPlans(INCIDENTS);
      window.REMEDIATION_PLANS = REMEDIATION_PLANS;
    }
    if (taskList.length > 0 || hostList.length > 0) {
      TASKS = taskList.map(mapTask);
      window.TASKS = TASKS;
    }
    if (auditList.length > 0 || hostList.length > 0) {
      AUDIT_LOGS = auditList.map(mapAudit);
      window.AUDIT_LOGS = AUDIT_LOGS;
    }
    window.__CONTROL_CENTER_SUMMARY = payload.summary || {
      total_hosts: HOSTS.length,
      online_hosts: HOSTS.filter(h => h.status === 'online').length,
      offline_hosts: HOSTS.filter(h => h.status === 'offline').length,
      warning_count: HOSTS.reduce((sum, h) => sum + (h.warning_count || 0), 0),
      critical_count: HOSTS.reduce((sum, h) => sum + (h.critical_count || 0), 0)
    };
    window.__CONTROL_CENTER_SUMMARY.events_per_minute = fleetEventsPerMinute;
    window.__CONTROL_CENTER_EVENTS = eventList;
    window.__CONTROL_CENTER_EVENT_RATE_BY_HOST = eventsPerMinuteByHost || {};
    window.__CONTROL_CENTER_LATEST_METRICS_BY_HOST = latestMetricsByHost;
    window.__CONTROL_CENTER_DATA_SOURCE = payload.dataSource || (hostList.length > 0 ? 'Live API' : 'API empty · demo fallback');
    window.__CONTROL_CENTER_STATUS = {
      ok: true
    };
    window.__CONTROL_CENTER_LAST_SYNC = nowLabel();
  };
  const loadFromBase = async (base, sourceLabel) => {
    const [summary, hosts, events, incidents, tasks, audit] = await Promise.all([fetchJson(`${base}/fleet/summary`), fetchJson(`${base}/hosts`), fetchJson(`${base}/events?limit=100`), fetchJson(`${base}/incidents`), fetchJson(`${base}/tasks?limit=50`).catch(() => ({
      tasks: []
    })), fetchJson(`${base}/audit?limit=50`).catch(() => ({
      audit: []
    }))]);
    return {
      summary,
      hosts,
      events,
      incidents,
      tasks,
      audit,
      dataSource: sourceLabel
    };
  };
  const refresh = async (options = {}) => {
    try {
      let payload = await loadFromBase('/api', 'Local Controller API');
      const localHostCount = Array.isArray(payload.hosts) ? payload.hosts.length : 0;
      const localSummaryCount = Number(payload.summary?.total_hosts || 0);
      if (localHostCount === 0 && localSummaryCount === 0) {
        try {
          const livePayload = await loadFromBase('/api/control-center/live', '15 VM Live API via proxy');
          const liveHostCount = Array.isArray(livePayload.hosts) ? livePayload.hosts.length : 0;
          const liveSummaryCount = Number(livePayload.summary?.total_hosts || 0);
          if (liveHostCount > 0 || liveSummaryCount > 0) {
            payload = livePayload;
          }
        } catch (liveErr) {
          payload.dataSource = `Local empty · live proxy unavailable`;
          payload.liveProxyError = String(liveErr.message || liveErr);
        }
      }
      applyData(payload);
      if (options.manual) {
        showToast('刷新完成', 'success');
      }
    } catch (err) {
      window.__CONTROL_CENTER_STATUS = {
        ok: false,
        error: String(err.message || err)
      };
      window.__CONTROL_CENTER_DATA_SOURCE = 'API unavailable · demo fallback';
      window.__CONTROL_CENTER_LAST_SYNC = nowLabel();
      if (options.manual) {
        showToast(`刷新失败: ${err.message || err}`, 'error');
      }
    } finally {
      window.dispatchEvent(new CustomEvent('sysmon:data-updated'));
    }
  };
  const postJson = (url, body) => fetchJson(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: body == null ? undefined : JSON.stringify(body)
  });
  const apiGet = path => fetchJson(path);
  const apiPost = (path, body) => postJson(path, body);
  const generateAiReport = async () => {
    showToast('正在生成 AI 报告...', 'info');
    const data = await postJson('/api/demo/generate-ai-report', {});
    window.__LATEST_AI_REPORT = data;
    window.dispatchEvent(new CustomEvent('sysmon:ai-report', {
      detail: data
    }));
    showToast('AI 报告已生成', 'success');
    return data;
  };
  return {
    refresh,
    postJson,
    apiGet,
    apiPost,
    generateAiReport,
    showToast,
    renderJson,
    setLoading,
    formatTime,
    normalizeRole,
    groupHostsByRole,
    buildLatestMetricsByHost,
    calculateEventsPerMinute
  };
})();
window.apiGet = CC_API.apiGet;
window.apiPost = CC_API.apiPost;
window.showToast = CC_API.showToast;
window.renderJson = CC_API.renderJson;
window.setLoading = CC_API.setLoading;
window.formatTime = CC_API.formatTime;
window.sysmonRefreshControlCenterData = CC_API.refresh;
window.sysmonGenerateAiReport = CC_API.generateAiReport;
window.sysmonPostControlCenterDemo = CC_API.postJson;
window.normalizeRole = CC_API.normalizeRole;
window.groupHostsByRole = CC_API.groupHostsByRole;
window.buildLatestMetricsByHost = CC_API.buildLatestMetricsByHost;
window.calculateEventsPerMinute = CC_API.calculateEventsPerMinute;
CC_API.refresh();
setInterval(CC_API.refresh, 3000);

/* ===== components.jsx ===== */
// Shared UI components for Rust SysMonitor AI Fleet
// All components exported to window for cross-script access.

// ─── Icons (line-style, 16px) ──────────────────────────
const Icon = ({
  name,
  size = 16,
  stroke = 'currentColor',
  className = ''
}) => {
  const props = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke,
    strokeWidth: 1.6,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    className: 'icon ' + className
  };
  const paths = {
    fleet: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("rect", {
      x: "3",
      y: "3",
      width: "7",
      height: "7",
      rx: "1.2"
    }), /*#__PURE__*/React.createElement("rect", {
      x: "14",
      y: "3",
      width: "7",
      height: "7",
      rx: "1.2"
    }), /*#__PURE__*/React.createElement("rect", {
      x: "3",
      y: "14",
      width: "7",
      height: "7",
      rx: "1.2"
    }), /*#__PURE__*/React.createElement("rect", {
      x: "14",
      y: "14",
      width: "7",
      height: "7",
      rx: "1.2"
    })),
    host: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("rect", {
      x: "3",
      y: "5",
      width: "18",
      height: "6",
      rx: "1.4"
    }), /*#__PURE__*/React.createElement("rect", {
      x: "3",
      y: "13",
      width: "18",
      height: "6",
      rx: "1.4"
    }), /*#__PURE__*/React.createElement("circle", {
      cx: "7",
      cy: "8",
      r: "0.6",
      fill: stroke
    }), /*#__PURE__*/React.createElement("circle", {
      cx: "7",
      cy: "16",
      r: "0.6",
      fill: stroke
    })),
    incident: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("path", {
      d: "M12 3l9 16H3z"
    }), /*#__PURE__*/React.createElement("path", {
      d: "M12 10v4"
    }), /*#__PURE__*/React.createElement("circle", {
      cx: "12",
      cy: "17",
      r: "0.6",
      fill: stroke
    })),
    metric: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("path", {
      d: "M3 19V5"
    }), /*#__PURE__*/React.createElement("path", {
      d: "M3 19h18"
    }), /*#__PURE__*/React.createElement("path", {
      d: "M7 15l3-4 3 2 5-7"
    })),
    ai: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("path", {
      d: "M12 4v3"
    }), /*#__PURE__*/React.createElement("path", {
      d: "M12 17v3"
    }), /*#__PURE__*/React.createElement("path", {
      d: "M4 12H7"
    }), /*#__PURE__*/React.createElement("path", {
      d: "M17 12h3"
    }), /*#__PURE__*/React.createElement("circle", {
      cx: "12",
      cy: "12",
      r: "4"
    }), /*#__PURE__*/React.createElement("path", {
      d: "M9 9l6 6M15 9l-6 6"
    })),
    remediation: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("path", {
      d: "M14 4l-7 7h4l-1 5 7-7h-4l1-5z"
    })),
    tasks: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("rect", {
      x: "3",
      y: "4",
      width: "18",
      height: "16",
      rx: "1.6"
    }), /*#__PURE__*/React.createElement("path", {
      d: "M7 9h10M7 13h7M7 17h5"
    })),
    audit: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("path", {
      d: "M4 4h12l4 4v12H4z"
    }), /*#__PURE__*/React.createElement("path", {
      d: "M16 4v4h4"
    }), /*#__PURE__*/React.createElement("path", {
      d: "M8 14h8M8 18h6M8 10h4"
    })),
    settings: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("circle", {
      cx: "12",
      cy: "12",
      r: "3"
    }), /*#__PURE__*/React.createElement("path", {
      d: "M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 0 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 0 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 0 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 0 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8 1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"
    })),
    search: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("circle", {
      cx: "11",
      cy: "11",
      r: "7"
    }), /*#__PURE__*/React.createElement("path", {
      d: "M21 21l-4.3-4.3"
    })),
    chevron: /*#__PURE__*/React.createElement("path", {
      d: "M9 6l6 6-6 6"
    }),
    chevronDown: /*#__PURE__*/React.createElement("path", {
      d: "M6 9l6 6 6-6"
    }),
    close: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("path", {
      d: "M6 6l12 12M18 6L6 18"
    })),
    plus: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("path", {
      d: "M12 5v14M5 12h14"
    })),
    filter: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("path", {
      d: "M4 5h16l-6 8v5l-4 2v-7z"
    })),
    refresh: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("path", {
      d: "M21 12a9 9 0 0 0-15-6.7L3 8"
    }), /*#__PURE__*/React.createElement("path", {
      d: "M3 4v4h4"
    }), /*#__PURE__*/React.createElement("path", {
      d: "M3 12a9 9 0 0 0 15 6.7l3-2.7"
    }), /*#__PURE__*/React.createElement("path", {
      d: "M21 20v-4h-4"
    })),
    cpu: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("rect", {
      x: "6",
      y: "6",
      width: "12",
      height: "12",
      rx: "1.2"
    }), /*#__PURE__*/React.createElement("rect", {
      x: "9",
      y: "9",
      width: "6",
      height: "6"
    }), /*#__PURE__*/React.createElement("path", {
      d: "M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"
    })),
    mem: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("rect", {
      x: "3",
      y: "7",
      width: "18",
      height: "10",
      rx: "1.4"
    }), /*#__PURE__*/React.createElement("path", {
      d: "M7 12h2M11 12h2M15 12h2"
    })),
    disk: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("ellipse", {
      cx: "12",
      cy: "6",
      rx: "8",
      ry: "2.5"
    }), /*#__PURE__*/React.createElement("path", {
      d: "M4 6v6c0 1.4 3.6 2.5 8 2.5s8-1.1 8-2.5V6"
    }), /*#__PURE__*/React.createElement("path", {
      d: "M4 12v6c0 1.4 3.6 2.5 8 2.5s8-1.1 8-2.5v-6"
    })),
    network: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("circle", {
      cx: "12",
      cy: "12",
      r: "9"
    }), /*#__PURE__*/React.createElement("path", {
      d: "M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"
    })),
    shield: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("path", {
      d: "M12 3l8 3v5c0 5-4 9-8 10-4-1-8-5-8-10V6z"
    })),
    bolt: /*#__PURE__*/React.createElement("path", {
      d: "M13 3L4 14h7l-1 7 9-11h-7z"
    }),
    eye: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("path", {
      d: "M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7z"
    }), /*#__PURE__*/React.createElement("circle", {
      cx: "12",
      cy: "12",
      r: "3"
    })),
    play: /*#__PURE__*/React.createElement("path", {
      d: "M6 4l14 8-14 8z"
    }),
    pause: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("rect", {
      x: "6",
      y: "4",
      width: "4",
      height: "16"
    }), /*#__PURE__*/React.createElement("rect", {
      x: "14",
      y: "4",
      width: "4",
      height: "16"
    })),
    check: /*#__PURE__*/React.createElement("path", {
      d: "M5 12l4 4 10-10"
    }),
    x: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("path", {
      d: "M6 6l12 12M18 6L6 18"
    })),
    warn: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("path", {
      d: "M12 3l10 18H2z"
    }), /*#__PURE__*/React.createElement("path", {
      d: "M12 10v5"
    }), /*#__PURE__*/React.createElement("circle", {
      cx: "12",
      cy: "18",
      r: "0.6",
      fill: stroke
    })),
    info: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("circle", {
      cx: "12",
      cy: "12",
      r: "9"
    }), /*#__PURE__*/React.createElement("path", {
      d: "M12 8v0M12 11v5"
    })),
    arrowUp: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("path", {
      d: "M12 19V5M5 12l7-7 7 7"
    })),
    arrowDown: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("path", {
      d: "M12 5v14M5 12l7 7 7-7"
    })),
    arrowRight: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("path", {
      d: "M5 12h14M12 5l7 7-7 7"
    })),
    dot: /*#__PURE__*/React.createElement("circle", {
      cx: "12",
      cy: "12",
      r: "3",
      fill: stroke
    }),
    log: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("rect", {
      x: "4",
      y: "4",
      width: "16",
      height: "16",
      rx: "1.6"
    }), /*#__PURE__*/React.createElement("path", {
      d: "M8 9h8M8 13h8M8 17h5"
    })),
    code: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("path", {
      d: "M16 6l5 6-5 6M8 6l-5 6 5 6"
    })),
    db: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("ellipse", {
      cx: "12",
      cy: "5",
      rx: "8",
      ry: "2.5"
    }), /*#__PURE__*/React.createElement("path", {
      d: "M4 5v6c0 1.4 3.6 2.5 8 2.5s8-1.1 8-2.5V5"
    }), /*#__PURE__*/React.createElement("path", {
      d: "M4 11v6c0 1.4 3.6 2.5 8 2.5s8-1.1 8-2.5v-6"
    }))
  };
  return /*#__PURE__*/React.createElement("svg", props, paths[name] || paths.dot);
};

// ─── Sparkline ─────────────────────────────────────────
const Sparkline = ({
  data,
  color = 'var(--rust)',
  fill = true,
  width = 120,
  height = 24,
  strokeWidth = 1.2
}) => {
  const values = (data || []).filter(v => typeof v === 'number' && Number.isFinite(v));
  if (!values.length) return /*#__PURE__*/React.createElement("span", {
    className: "metric-na"
  }, "N/A");
  const max = Math.max(...values);
  const min = Math.min(...values);
  const range = Math.max(max - min, 1);
  const pad = 2;
  const w = width - pad * 2;
  const h = height - pad * 2;
  const pts = values.map((v, i) => {
    const x = pad + i / Math.max(values.length - 1, 1) * w;
    const y = pad + h - (v - min) / range * h;
    return [x, y];
  });
  const path = pts.map((p, i) => i === 0 ? `M${p[0]},${p[1]}` : `L${p[0]},${p[1]}`).join(' ');
  const areaPath = path + ` L${pts[pts.length - 1][0]},${height} L${pts[0][0]},${height} Z`;
  const gid = 'sg' + Math.random().toString(36).slice(2, 8);
  return /*#__PURE__*/React.createElement("svg", {
    width: "100%",
    height: height,
    viewBox: `0 0 ${width} ${height}`,
    preserveAspectRatio: "none",
    style: {
      display: 'block'
    }
  }, fill && /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("defs", null, /*#__PURE__*/React.createElement("linearGradient", {
    id: gid,
    x1: "0",
    x2: "0",
    y1: "0",
    y2: "1"
  }, /*#__PURE__*/React.createElement("stop", {
    offset: "0%",
    stopColor: color,
    stopOpacity: "0.28"
  }), /*#__PURE__*/React.createElement("stop", {
    offset: "100%",
    stopColor: color,
    stopOpacity: "0"
  }))), /*#__PURE__*/React.createElement("path", {
    d: areaPath,
    fill: `url(#${gid})`
  })), /*#__PURE__*/React.createElement("path", {
    d: path,
    stroke: color,
    strokeWidth: strokeWidth,
    fill: "none",
    strokeLinejoin: "round"
  }));
};

// ─── Risk badge ────────────────────────────────────────
const RISK_LABEL = {
  critical: 'Critical',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
  info: 'Info'
};
const RiskBadge = ({
  level,
  size = 'sm'
}) => /*#__PURE__*/React.createElement("span", {
  className: `risk risk-${level}`,
  style: size === 'lg' ? {
    padding: '3px 8px',
    fontSize: 10.5
  } : {}
}, RISK_LABEL[level] || level);
const PermBadge = ({
  mode
}) => {
  const label = {
    safe: 'Safe',
    ops: 'Ops',
    danger: 'Blocked'
  }[mode] || mode;
  return /*#__PURE__*/React.createElement("span", {
    className: `permission-badge pm-${mode}`
  }, mode === 'danger' && 'Blocked · ', label);
};
const DryRunBadge = () => /*#__PURE__*/React.createElement("span", {
  className: "dryrun-badge"
}, "DRY-RUN");
const StatusPill = ({
  tone = 'success',
  children
}) => /*#__PURE__*/React.createElement("span", {
  className: "status-pill"
}, /*#__PURE__*/React.createElement("span", {
  className: `dot dot-${tone} dot-pulse`
}), children);
const isMetricNumber = value => typeof value === 'number' && Number.isFinite(value);
const metricText = (value, digits = 0, fallback = 'N/A') => isMetricNumber(value) ? value.toFixed(digits) : fallback;

// ─── Meter ─────────────────────────────────────────────
const Meter = ({
  value,
  tone,
  label,
  suffix = '%',
  width = 'auto'
}) => {
  if (!isMetricNumber(value)) {
    return /*#__PURE__*/React.createElement("div", {
      className: "meter-with-val",
      title: "\u7B49\u5F85 Agent \u4E0A\u62A5\u6700\u65B0\u6307\u6807",
      style: width !== 'auto' ? {
        width
      } : {}
    }, /*#__PURE__*/React.createElement("div", {
      className: "meter"
    }, /*#__PURE__*/React.createElement("div", {
      className: "fill",
      style: {
        width: 0
      }
    })), /*#__PURE__*/React.createElement("div", {
      className: "val"
    }, "N/A"));
  }
  const v = Math.min(100, Math.max(0, value));
  const auto = tone || (v >= 85 ? 'crit' : v >= 70 ? 'warn' : '');
  return /*#__PURE__*/React.createElement("div", {
    className: "meter-with-val",
    style: width !== 'auto' ? {
      width
    } : {}
  }, /*#__PURE__*/React.createElement("div", {
    className: "meter"
  }, /*#__PURE__*/React.createElement("div", {
    className: `fill ${auto}`,
    style: {
      width: v + '%'
    }
  })), /*#__PURE__*/React.createElement("div", {
    className: "val"
  }, value.toFixed ? value.toFixed(value < 10 ? 1 : 0) : value, suffix));
};

// ─── Drawer ────────────────────────────────────────────
const Drawer = ({
  open,
  onClose,
  title,
  subtitle,
  children,
  headExtra
}) => {
  if (!open) return null;
  return /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("div", {
    className: "drawer-overlay",
    onClick: onClose
  }), /*#__PURE__*/React.createElement("div", {
    className: "drawer"
  }, /*#__PURE__*/React.createElement("div", {
    className: "drawer-head"
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1
    }
  }, /*#__PURE__*/React.createElement("div", {
    className: "drawer-title"
  }, title), subtitle && /*#__PURE__*/React.createElement("div", {
    className: "card-sub",
    style: {
      marginTop: 2
    }
  }, subtitle)), headExtra, /*#__PURE__*/React.createElement("button", {
    className: "icon-btn",
    onClick: onClose
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "close",
    size: 14
  }))), /*#__PURE__*/React.createElement("div", {
    className: "drawer-body"
  }, children)));
};

// ─── Distribution chart (stacked area, used for CPU/Mem dist) ──
const StackedArea = ({
  data,
  keys,
  colors,
  height = 120
}) => {
  const w = 100;
  const h = 100;
  const totals = data.map(d => keys.reduce((s, k) => s + d[k], 0));
  const max = Math.max(...totals, 1);
  const stepX = w / (data.length - 1);
  const stacks = keys.map(() => []);
  data.forEach((d, i) => {
    let acc = 0;
    keys.forEach((k, ki) => {
      const top = acc + d[k];
      stacks[ki].push({
        x: i * stepX,
        yTop: h - top / max * h,
        yBot: h - acc / max * h
      });
      acc = top;
    });
  });
  return /*#__PURE__*/React.createElement("svg", {
    viewBox: `0 0 ${w} ${h}`,
    preserveAspectRatio: "none",
    style: {
      width: '100%',
      height,
      display: 'block'
    }
  }, [0.25, 0.5, 0.75].map(p => /*#__PURE__*/React.createElement("line", {
    key: p,
    x1: "0",
    x2: w,
    y1: h * p,
    y2: h * p,
    stroke: "var(--border-1)",
    strokeWidth: "0.3",
    strokeDasharray: "1 1.5"
  })), stacks.map((pts, ki) => {
    const top = pts.map(p => `${p.x},${p.yTop}`).join(' L');
    const bot = [...pts].reverse().map(p => `${p.x},${p.yBot}`).join(' L');
    return /*#__PURE__*/React.createElement("path", {
      key: ki,
      d: `M${top} L${bot} Z`,
      fill: colors[ki],
      opacity: "0.85"
    });
  }));
};

// ─── Bar chart (horizontal, used for disk usage by node) ──
const HBarChart = ({
  items,
  max = 100
}) => /*#__PURE__*/React.createElement("div", {
  style: {
    display: 'flex',
    flexDirection: 'column',
    gap: 6
  }
}, items.map((it, i) => {
  const valid = isMetricNumber(it.value);
  const tone = valid && it.value >= 85 ? 'crit' : valid && it.value >= 70 ? 'warn' : '';
  return /*#__PURE__*/React.createElement("div", {
    key: i,
    style: {
      display: 'grid',
      gridTemplateColumns: '92px 1fr 50px',
      gap: 10,
      alignItems: 'center'
    }
  }, /*#__PURE__*/React.createElement("div", {
    className: "mono",
    style: {
      fontSize: 11.5,
      color: 'var(--text-2)'
    }
  }, it.label), /*#__PURE__*/React.createElement("div", {
    className: "meter",
    style: {
      height: 6
    }
  }, /*#__PURE__*/React.createElement("div", {
    className: `fill ${tone}`,
    style: {
      width: valid ? it.value / max * 100 + '%' : 0
    }
  })), /*#__PURE__*/React.createElement("div", {
    className: "mono",
    style: {
      fontSize: 11.5,
      color: tone === 'crit' ? '#ff8a80' : tone === 'warn' ? '#fbcb73' : 'var(--text-1)',
      textAlign: 'right'
    }
  }, valid ? `${it.value.toFixed(it.value < 10 ? 1 : it.value < 100 ? 1 : 0)}%` : 'N/A'));
}));

// ─── Line chart with multiple series ───────────────────
const LineChart = ({
  data,
  series,
  height = 160,
  xLabels,
  yMax
}) => {
  const w = 600;
  const h = height;
  const padL = 36,
    padR = 12,
    padT = 14,
    padB = 22;
  const ww = w - padL - padR;
  const hh = h - padT - padB;
  const all = series.flatMap(s => data.map(d => d[s.key]));
  const max = yMax || Math.max(...all, 1);
  const stepX = ww / Math.max(data.length - 1, 1);
  const yScale = v => padT + hh - v / max * hh;
  return /*#__PURE__*/React.createElement("svg", {
    viewBox: `0 0 ${w} ${h}`,
    preserveAspectRatio: "none",
    style: {
      width: '100%',
      height,
      display: 'block'
    }
  }, [0, 0.25, 0.5, 0.75, 1].map(p => {
    const y = padT + hh * p;
    return /*#__PURE__*/React.createElement("g", {
      key: p
    }, /*#__PURE__*/React.createElement("line", {
      x1: padL,
      x2: w - padR,
      y1: y,
      y2: y,
      stroke: "var(--border-1)",
      strokeWidth: "0.6",
      strokeDasharray: p === 1 ? '' : '2 3'
    }), /*#__PURE__*/React.createElement("text", {
      x: padL - 6,
      y: y + 3,
      textAnchor: "end",
      fill: "var(--text-4)",
      fontSize: "9",
      fontFamily: "var(--font-mono)"
    }, Math.round(max * (1 - p))));
  }), data.map((d, i) => {
    if (i % Math.ceil(data.length / 8) !== 0 && i !== data.length - 1) return null;
    const x = padL + i * stepX;
    return /*#__PURE__*/React.createElement("text", {
      key: i,
      x: x,
      y: h - 6,
      textAnchor: "middle",
      fill: "var(--text-4)",
      fontSize: "9",
      fontFamily: "var(--font-mono)"
    }, xLabels ? xLabels[i] : d.t || i);
  }), series.map((s, si) => {
    const pts = data.map((d, i) => [padL + i * stepX, yScale(d[s.key])]);
    const path = pts.map((p, i) => i === 0 ? `M${p[0]},${p[1]}` : `L${p[0]},${p[1]}`).join(' ');
    const areaPath = path + ` L${pts[pts.length - 1][0]},${padT + hh} L${pts[0][0]},${padT + hh} Z`;
    const gid = 'lg' + si + Math.random().toString(36).slice(2, 6);
    return /*#__PURE__*/React.createElement("g", {
      key: si
    }, s.fill && /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("defs", null, /*#__PURE__*/React.createElement("linearGradient", {
      id: gid,
      x1: "0",
      x2: "0",
      y1: "0",
      y2: "1"
    }, /*#__PURE__*/React.createElement("stop", {
      offset: "0%",
      stopColor: s.color,
      stopOpacity: "0.25"
    }), /*#__PURE__*/React.createElement("stop", {
      offset: "100%",
      stopColor: s.color,
      stopOpacity: "0"
    }))), /*#__PURE__*/React.createElement("path", {
      d: areaPath,
      fill: `url(#${gid})`
    })), /*#__PURE__*/React.createElement("path", {
      d: path,
      stroke: s.color,
      strokeWidth: "1.4",
      fill: "none",
      strokeLinejoin: "round"
    }));
  }));
};

// ─── Donut ─────────────────────────────────────────────
const Donut = ({
  segments,
  size = 100,
  thickness = 14,
  centerLabel,
  centerValue
}) => {
  const r = size / 2 - thickness / 2 - 2;
  const c = size / 2;
  const total = segments.reduce((s, x) => s + (isMetricNumber(x.value) ? x.value : 0), 0);
  let offset = 0;
  const circumference = 2 * Math.PI * r;
  return /*#__PURE__*/React.createElement("svg", {
    width: size,
    height: size,
    viewBox: `0 0 ${size} ${size}`
  }, /*#__PURE__*/React.createElement("circle", {
    cx: c,
    cy: c,
    r: r,
    stroke: "var(--bg-3)",
    strokeWidth: thickness,
    fill: "none"
  }), segments.map((seg, i) => {
    if (!total) return null;
    const len = seg.value / total * circumference;
    const dashOffset = -offset;
    offset += len;
    return /*#__PURE__*/React.createElement("circle", {
      key: i,
      cx: c,
      cy: c,
      r: r,
      stroke: seg.color,
      strokeWidth: thickness,
      fill: "none",
      strokeDasharray: `${len} ${circumference}`,
      strokeDashoffset: dashOffset,
      transform: `rotate(-90 ${c} ${c})`,
      strokeLinecap: "butt"
    });
  }), centerValue && /*#__PURE__*/React.createElement("text", {
    x: c,
    y: c - 2,
    textAnchor: "middle",
    fill: "var(--text-1)",
    fontSize: "18",
    fontFamily: "var(--font-mono)",
    fontWeight: "500"
  }, centerValue), centerLabel && /*#__PURE__*/React.createElement("text", {
    x: c,
    y: c + 13,
    textAnchor: "middle",
    fill: "var(--text-3)",
    fontSize: "9.5",
    fontFamily: "var(--font-mono)"
  }, centerLabel));
};

// ─── Topology Node ─────────────────────────────────────
const TopologyNode = ({
  host,
  selected,
  onClick
}) => {
  const sparkColor = host.risk === 'critical' ? 'var(--danger)' : host.risk === 'high' ? 'var(--amber)' : host.risk === 'medium' ? '#fbcb73' : 'var(--success)';
  return /*#__PURE__*/React.createElement("div", {
    className: `node-card tone-${host.risk}` + (selected ? ' sel' : ''),
    onClick: onClick
  }, /*#__PURE__*/React.createElement("div", {
    className: "nc-head"
  }, /*#__PURE__*/React.createElement("span", {
    className: `dot dot-${host.risk === 'critical' || host.risk === 'high' ? host.risk === 'critical' ? 'danger' : 'amber' : 'success'} dot-pulse`,
    style: {
      width: 6,
      height: 6,
      borderRadius: 999
    }
  }), /*#__PURE__*/React.createElement("span", {
    className: "nc-name"
  }, host.hostname)), /*#__PURE__*/React.createElement("div", {
    className: "nc-ip"
  }, host.ip), /*#__PURE__*/React.createElement(Sparkline, {
    data: host.spark,
    color: sparkColor,
    height: 18,
    width: 120,
    strokeWidth: 1.1
  }), /*#__PURE__*/React.createElement("div", {
    className: "nc-meta"
  }, /*#__PURE__*/React.createElement("span", null, "cpu ", /*#__PURE__*/React.createElement("span", {
    style: {
      color: 'var(--text-1)'
    }
  }, isMetricNumber(host.cpu) ? `${host.cpu.toFixed(0)}%` : 'N/A')), /*#__PURE__*/React.createElement("span", null, "disk ", /*#__PURE__*/React.createElement("span", {
    style: {
      color: host.disk >= 85 ? '#ff8a80' : host.disk >= 70 ? '#fbcb73' : 'var(--text-1)'
    }
  }, isMetricNumber(host.disk) ? `${host.disk.toFixed(0)}%` : 'N/A'))));
};

// ─── Empty / Loading ───────────────────────────────────
const Empty = ({
  icon = 'info',
  label
}) => /*#__PURE__*/React.createElement("div", {
  className: "empty"
}, /*#__PURE__*/React.createElement(Icon, {
  name: icon,
  size: 20
}), /*#__PURE__*/React.createElement("div", null, label));
Object.assign(window, {
  Icon,
  Sparkline,
  RiskBadge,
  PermBadge,
  DryRunBadge,
  StatusPill,
  Meter,
  Drawer,
  StackedArea,
  HBarChart,
  LineChart,
  Donut,
  TopologyNode,
  Empty,
  isMetricNumber,
  metricText,
  RISK_LABEL
});

/* ===== shell.jsx ===== */
// App shell: sidebar + topbar + router

const NAV_ITEMS = [{
  id: 'fleet',
  label: '集群总览',
  sub: 'Fleet Overview',
  icon: 'fleet'
}, {
  id: 'hosts',
  label: '主机列表',
  sub: 'Hosts',
  icon: 'host',
  tag: '15'
}, {
  id: 'incidents',
  label: '事件中心',
  sub: 'Incidents',
  icon: 'incident',
  tag: '6'
}, {
  id: 'metrics',
  label: '指标监控',
  sub: 'Metrics',
  icon: 'metric'
}, {
  id: 'ai',
  label: 'AI 分析',
  sub: 'AI Analysis',
  icon: 'ai'
}, {
  id: 'ai-chat',
  label: 'AI 问答',
  sub: 'AI Chat',
  icon: 'ai'
}, {
  id: 'remediation',
  label: '处置建议',
  sub: 'Remediation',
  icon: 'remediation',
  tag: '3'
}, {
  id: 'tasks',
  label: '远程任务',
  sub: 'Tasks',
  icon: 'tasks'
}, {
  id: 'audit',
  label: '审计日志',
  sub: 'Audit Logs',
  icon: 'audit'
}, {
  id: 'settings',
  label: '设置',
  sub: 'Settings',
  icon: 'settings'
}];
const Sidebar = ({
  active,
  onChange
}) => /*#__PURE__*/React.createElement("aside", {
  className: "sidebar"
}, /*#__PURE__*/React.createElement("div", {
  className: "brand"
}, /*#__PURE__*/React.createElement("div", {
  className: "brand-mark"
}, "R"), /*#__PURE__*/React.createElement("div", {
  className: "brand-text"
}, /*#__PURE__*/React.createElement("div", {
  className: "brand-name"
}, "Rust SysMonitor"), /*#__PURE__*/React.createElement("div", {
  className: "brand-sub"
}, "AI Fleet \xB7 v0.9.4"))), /*#__PURE__*/React.createElement("nav", {
  className: "nav"
}, /*#__PURE__*/React.createElement("div", {
  className: "nav-label"
}, "\u63A7\u5236\u9762"), NAV_ITEMS.slice(0, 1).map(it => /*#__PURE__*/React.createElement("a", {
  key: it.id,
  className: 'nav-item' + (active === it.id ? ' active' : ''),
  onClick: () => onChange(it.id)
}, /*#__PURE__*/React.createElement(Icon, {
  name: it.icon,
  size: 15
}), /*#__PURE__*/React.createElement("span", null, it.label), it.tag && /*#__PURE__*/React.createElement("span", {
  className: "nav-tag"
}, it.tag))), /*#__PURE__*/React.createElement("div", {
  className: "nav-label"
}, "\u8D44\u4EA7"), NAV_ITEMS.slice(1, 4).map(it => /*#__PURE__*/React.createElement("a", {
  key: it.id,
  className: 'nav-item' + (active === it.id ? ' active' : ''),
  onClick: () => onChange(it.id)
}, /*#__PURE__*/React.createElement(Icon, {
  name: it.icon,
  size: 15
}), /*#__PURE__*/React.createElement("span", null, it.label), it.tag && /*#__PURE__*/React.createElement("span", {
  className: "nav-tag"
}, it.tag))), /*#__PURE__*/React.createElement("div", {
  className: "nav-label"
}, "\u667A\u80FD\u8FD0\u7EF4"), NAV_ITEMS.slice(4, 8).map(it => /*#__PURE__*/React.createElement("a", {
  key: it.id,
  className: 'nav-item' + (active === it.id ? ' active' : ''),
  onClick: () => onChange(it.id)
}, /*#__PURE__*/React.createElement(Icon, {
  name: it.icon,
  size: 15
}), /*#__PURE__*/React.createElement("span", null, it.label), it.tag && /*#__PURE__*/React.createElement("span", {
  className: "nav-tag"
}, it.tag))), /*#__PURE__*/React.createElement("div", {
  className: "nav-label"
}, "\u5408\u89C4"), NAV_ITEMS.slice(8, 10).map(it => /*#__PURE__*/React.createElement("a", {
  key: it.id,
  className: 'nav-item' + (active === it.id ? ' active' : ''),
  onClick: () => onChange(it.id)
}, /*#__PURE__*/React.createElement(Icon, {
  name: it.icon,
  size: 15
}), /*#__PURE__*/React.createElement("span", null, it.label), it.tag && /*#__PURE__*/React.createElement("span", {
  className: "nav-tag"
}, it.tag)))), /*#__PURE__*/React.createElement("div", {
  className: "sidebar-footer"
}, /*#__PURE__*/React.createElement("span", {
  className: "dot dot-success dot-pulse",
  style: {
    width: 6,
    height: 6,
    borderRadius: 999
  }
}), /*#__PURE__*/React.createElement("span", null, "controller \xB7 192.168.150.10")));
const Topbar = ({
  pageTitle,
  pageSub
}) => {
  const [refreshing, setRefreshing] = React.useState(false);
  const summary = window.__CONTROL_CENTER_SUMMARY || {};
  const dataSource = window.__CONTROL_CENTER_DATA_SOURCE || 'Connecting';
  const total = summary.total_hosts ?? HOSTS.length;
  const online = summary.online_hosts ?? HOSTS.filter(h => h.status === 'online').length;
  const controllerStatus = window.__CONTROL_CENTER_STATUS?.ok === false ? 'Degraded' : 'Online';
  const lastSync = window.__CONTROL_CENTER_LAST_SYNC || 'waiting';
  const refreshNow = async () => {
    if (!window.sysmonRefreshControlCenterData) return;
    setRefreshing(true);
    try {
      await window.sysmonRefreshControlCenterData({
        manual: true
      });
    } finally {
      setRefreshing(false);
    }
  };
  return /*#__PURE__*/React.createElement("header", {
    className: "topbar"
  }, /*#__PURE__*/React.createElement("div", {
    className: "tb-section",
    style: {
      flex: 1,
      minWidth: 0
    }
  }, /*#__PURE__*/React.createElement("button", {
    className: "env-selector"
  }, /*#__PURE__*/React.createElement("span", {
    className: "env-dot"
  }), /*#__PURE__*/React.createElement("span", {
    style: {
      fontWeight: 500
    }
  }, "FusionXpark Lab"), /*#__PURE__*/React.createElement("span", {
    className: "muted mono",
    style: {
      fontSize: 11
    }
  }, dataSource), /*#__PURE__*/React.createElement(Icon, {
    name: "chevronDown",
    size: 12
  })), /*#__PURE__*/React.createElement("div", {
    className: "tb-divider"
  }), /*#__PURE__*/React.createElement("span", {
    className: "permission-badge pm-safe"
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "shield",
    size: 11
  }), "Permission \xB7 Safe"), /*#__PURE__*/React.createElement("div", {
    className: "tb-divider"
  }), /*#__PURE__*/React.createElement(StatusPill, {
    tone: controllerStatus === 'Online' ? 'success' : 'amber'
  }, /*#__PURE__*/React.createElement("span", {
    className: "v"
  }, "Controller"), "\xA0", controllerStatus), /*#__PURE__*/React.createElement(StatusPill, {
    tone: online === total && total > 0 ? 'success' : 'amber'
  }, /*#__PURE__*/React.createElement("span", {
    className: "v"
  }, online), "\xA0/\xA0", /*#__PURE__*/React.createElement("span", {
    className: "v"
  }, total), "\xA0Nodes"), /*#__PURE__*/React.createElement("span", {
    className: "status-pill"
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "refresh",
    size: 10,
    stroke: "var(--text-3)"
  }), /*#__PURE__*/React.createElement("span", null, "Last sync\xA0", /*#__PURE__*/React.createElement("span", {
    className: "v"
  }, lastSync))), /*#__PURE__*/React.createElement("button", {
    className: "btn btn-ghost",
    disabled: refreshing,
    onClick: refreshNow
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "refresh",
    size: 12
  }), refreshing ? '刷新中...' : '刷新')), /*#__PURE__*/React.createElement("div", {
    className: "tb-section"
  }, /*#__PURE__*/React.createElement("div", {
    className: "search"
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "search",
    size: 13,
    stroke: "var(--text-3)"
  }), /*#__PURE__*/React.createElement("input", {
    placeholder: "\u641C\u7D22\u4E3B\u673A\u3001incident\u3001task ID..."
  }), /*#__PURE__*/React.createElement("span", {
    className: "kbd"
  }, "\u2318K")), /*#__PURE__*/React.createElement("a", {
    className: "icon-btn",
    href: "/dashboard",
    title: "Open legacy dashboard"
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "info",
    size: 14
  })), /*#__PURE__*/React.createElement("div", {
    className: "avatar"
  }, "RS")));
};
const PageHeader = ({
  title,
  subtitle,
  actions
}) => /*#__PURE__*/React.createElement("div", {
  className: "page-header"
}, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("h1", {
  className: "page-title"
}, title), subtitle && /*#__PURE__*/React.createElement("div", {
  className: "page-subtitle"
}, subtitle)), actions && /*#__PURE__*/React.createElement("div", {
  className: "page-actions"
}, actions));
Object.assign(window, {
  Sidebar,
  Topbar,
  PageHeader,
  NAV_ITEMS
});

/* ===== page-fleet.jsx ===== */
// Fleet Overview — hero page

const SummaryCard = ({
  label,
  sub,
  value,
  delta,
  tone
}) => /*#__PURE__*/React.createElement("div", {
  className: 'summary-card' + (tone ? ' tone-' + tone : '')
}, /*#__PURE__*/React.createElement("div", {
  className: "label"
}, label, /*#__PURE__*/React.createElement("span", {
  style: {
    color: 'var(--text-4)',
    textTransform: 'none',
    fontFamily: 'var(--font-mono)'
  }
}, sub)), /*#__PURE__*/React.createElement("div", {
  className: "value"
}, value), delta && /*#__PURE__*/React.createElement("div", {
  className: "delta"
}, delta));
const FleetSummary = () => {
  const summary = window.__CONTROL_CENTER_SUMMARY || {};
  const events = window.__CONTROL_CENTER_EVENTS || [];
  const aiReports = events.filter(e => e.ai_report).length;
  const generatedReports = window.__LATEST_AI_REPORT ? 1 : 0;
  const total = summary.total_hosts ?? HOSTS.length;
  const online = summary.online_hosts ?? HOSTS.filter(h => h.status === 'online').length;
  const offline = summary.offline_hosts ?? HOSTS.filter(h => h.status === 'offline').length;
  const warnings = summary.warning_count ?? HOSTS.reduce((sum, h) => sum + (h.warning_count || 0), 0);
  const critical = summary.critical_count ?? HOSTS.reduce((sum, h) => sum + (h.critical_count || 0), 0);
  const eventsPerMinute = summary.events_per_minute;
  return /*#__PURE__*/React.createElement("div", {
    className: "summary-grid"
  }, /*#__PURE__*/React.createElement(SummaryCard, {
    label: "\u603B\u4E3B\u673A\u6570",
    sub: "hosts",
    value: total,
    delta: window.__CONTROL_CENTER_DATA_SOURCE || 'loading'
  }), /*#__PURE__*/React.createElement(SummaryCard, {
    label: "\u5728\u7EBF",
    sub: "online",
    value: online,
    tone: "good",
    delta: total ? `${Math.round(online / total * 100)}% 心跳正常` : 'N/A'
  }), /*#__PURE__*/React.createElement(SummaryCard, {
    label: "\u79BB\u7EBF",
    sub: "offline",
    value: offline,
    delta: offline ? '需要确认 heartbeat' : '—'
  }), /*#__PURE__*/React.createElement(SummaryCard, {
    label: "Critical",
    sub: "events",
    value: critical,
    tone: critical ? 'critical' : undefined,
    delta: "\u6765\u81EA Controller API"
  }), /*#__PURE__*/React.createElement(SummaryCard, {
    label: "Warnings",
    sub: "warnings",
    value: warnings,
    tone: warnings ? 'warn' : undefined,
    delta: "\u6765\u81EA Controller API"
  }), /*#__PURE__*/React.createElement(SummaryCard, {
    label: "Events/min",
    sub: "last 60s",
    value: eventsPerMinute ?? 'N/A',
    tone: "accent",
    delta: "\u7531 events timestamp \u8BA1\u7B97"
  }), /*#__PURE__*/React.createElement(SummaryCard, {
    label: "AI \u62A5\u544A",
    sub: "generated",
    value: aiReports + generatedReports,
    delta: aiReports ? 'events.ai_report' : generatedReports ? 'manual generated' : '可手动生成'
  }), /*#__PURE__*/React.createElement(SummaryCard, {
    label: "\u5904\u7F6E\u6A21\u5F0F",
    sub: "mode",
    value: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("span", {
      style: {
        fontSize: 16,
        color: '#c4b5fd'
      }
    }, "Dry-run"), /*#__PURE__*/React.createElement("span", {
      style: {
        fontSize: 13,
        color: 'var(--text-3)'
      }
    }, " only")),
    delta: "\u65E0\u771F\u5B9E\u5199\u64CD\u4F5C"
  }));
};

// Topology grouped by role
const FleetTopology = ({
  onSelectHost,
  selectedId
}) => {
  const grouped = window.__CONTROL_CENTER_GROUPS || GROUPS.map(g => ({
    ...g,
    hosts: HOSTS.filter(h => h.group === g.id)
  }));
  return /*#__PURE__*/React.createElement("div", {
    className: "card"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-head"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-title"
  }, "\u96C6\u7FA4\u62D3\u6251", /*#__PURE__*/React.createElement("span", {
    className: "card-sub",
    style: {
      fontWeight: 400,
      marginLeft: 6
    }
  }, HOSTS.length, " nodes \xB7 grouped by normalized role")), /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      gap: 12
    }
  }, /*#__PURE__*/React.createElement("span", {
    className: "row",
    style: {
      gap: 4,
      fontSize: 11,
      color: 'var(--text-3)'
    }
  }, /*#__PURE__*/React.createElement("span", {
    className: "dot dot-success",
    style: {
      width: 5,
      height: 5,
      borderRadius: 999
    }
  }), "healthy"), /*#__PURE__*/React.createElement("span", {
    className: "row",
    style: {
      gap: 4,
      fontSize: 11,
      color: 'var(--text-3)'
    }
  }, /*#__PURE__*/React.createElement("span", {
    className: "dot dot-amber",
    style: {
      width: 5,
      height: 5,
      borderRadius: 999
    }
  }), "warn"), /*#__PURE__*/React.createElement("span", {
    className: "row",
    style: {
      gap: 4,
      fontSize: 11,
      color: 'var(--text-3)'
    }
  }, /*#__PURE__*/React.createElement("span", {
    className: "dot dot-danger",
    style: {
      width: 5,
      height: 5,
      borderRadius: 999
    }
  }), "critical"))), /*#__PURE__*/React.createElement("div", {
    className: "card-body"
  }, /*#__PURE__*/React.createElement("div", {
    className: "topology"
  }, grouped.map(g => /*#__PURE__*/React.createElement("div", {
    key: g.id,
    className: "topo-row"
  }, /*#__PURE__*/React.createElement("div", {
    className: "topo-label"
  }, /*#__PURE__*/React.createElement("div", {
    className: "role"
  }, g.label.split(' · ')[0]), /*#__PURE__*/React.createElement("div", {
    className: "count"
  }, g.hosts.length, " ", g.hosts.length === 1 ? 'node' : 'nodes')), /*#__PURE__*/React.createElement("div", {
    className: "topo-nodes"
  }, g.hosts.map(h => /*#__PURE__*/React.createElement(TopologyNode, {
    key: h.id,
    host: h,
    selected: h.id === selectedId,
    onClick: () => onSelectHost(h)
  }))))))));
};
const ClusterHealth = () => {
  const numericHosts = key => HOSTS.filter(h => isMetricNumber(h[key]));
  const avgMetric = key => {
    const hosts = numericHosts(key);
    if (!hosts.length) return 'N/A';
    return `${(hosts.reduce((s, h) => s + h[key], 0) / hosts.length).toFixed(1)}%`;
  };
  // CPU usage distribution donut
  const cpuBuckets = numericHosts('cpu').reduce((acc, h) => {
    if (h.cpu >= 80) acc.crit++;else if (h.cpu >= 60) acc.high++;else if (h.cpu >= 40) acc.med++;else acc.low++;
    return acc;
  }, {
    low: 0,
    med: 0,
    high: 0,
    crit: 0
  });
  const memBuckets = numericHosts('mem').reduce((acc, h) => {
    if (h.mem >= 80) acc.crit++;else if (h.mem >= 60) acc.high++;else if (h.mem >= 40) acc.med++;else acc.low++;
    return acc;
  }, {
    low: 0,
    med: 0,
    high: 0,
    crit: 0
  });
  const diskItems = [...HOSTS].filter(h => isMetricNumber(h.disk)).sort((a, b) => b.disk - a.disk).slice(0, 8).map(h => ({
    label: h.hostname,
    value: h.disk
  }));
  const processTotal = HOSTS.reduce((s, h) => s + (isMetricNumber(h.procs) ? h.procs : 0), 0);
  const threadTotal = HOSTS.reduce((s, h) => s + (isMetricNumber(h.threads) ? h.threads : 0), 0);
  const fdValues = HOSTS.map(h => h.fd).filter(isMetricNumber);
  const zombieTotal = HOSTS.reduce((s, h) => s + (isMetricNumber(h.zombies) ? h.zombies : 0), 0);
  return /*#__PURE__*/React.createElement("div", {
    className: "grid-3",
    style: {
      marginTop: 14
    }
  }, /*#__PURE__*/React.createElement("div", {
    className: "card"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-head"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-title"
  }, "CPU \u4F7F\u7528\u7387\u5206\u5E03", /*#__PURE__*/React.createElement("span", {
    className: "count"
  }, HOSTS.length)), /*#__PURE__*/React.createElement("span", {
    className: "card-sub"
  }, "avg ", avgMetric('cpu'))), /*#__PURE__*/React.createElement("div", {
    className: "card-body"
  }, /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      gap: 18
    }
  }, /*#__PURE__*/React.createElement(Donut, {
    segments: [{
      value: cpuBuckets.low,
      color: 'var(--success)'
    }, {
      value: cpuBuckets.med,
      color: 'var(--info)'
    }, {
      value: cpuBuckets.high,
      color: 'var(--amber)'
    }, {
      value: cpuBuckets.crit,
      color: 'var(--danger)'
    }],
    size: 110,
    thickness: 14,
    centerValue: HOSTS.length,
    centerLabel: "hosts"
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      display: 'flex',
      flexDirection: 'column',
      gap: 6
    }
  }, [{
    label: '< 40%',
    value: cpuBuckets.low,
    color: 'var(--success)'
  }, {
    label: '40 – 60%',
    value: cpuBuckets.med,
    color: 'var(--info)'
  }, {
    label: '60 – 80%',
    value: cpuBuckets.high,
    color: 'var(--amber)'
  }, {
    label: '≥ 80%',
    value: cpuBuckets.crit,
    color: 'var(--danger)'
  }].map((d, i) => /*#__PURE__*/React.createElement("div", {
    key: i,
    className: "row",
    style: {
      justifyContent: 'space-between',
      fontSize: 11.5,
      color: 'var(--text-2)'
    }
  }, /*#__PURE__*/React.createElement("span", {
    className: "row",
    style: {
      gap: 6
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      width: 8,
      height: 8,
      borderRadius: 2,
      background: d.color
    }
  }), d.label), /*#__PURE__*/React.createElement("span", {
    className: "mono",
    style: {
      color: 'var(--text-1)'
    }
  }, d.value))))))), /*#__PURE__*/React.createElement("div", {
    className: "card"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-head"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-title"
  }, "\u5185\u5B58\u4F7F\u7528\u7387\u5206\u5E03", /*#__PURE__*/React.createElement("span", {
    className: "count"
  }, HOSTS.length)), /*#__PURE__*/React.createElement("span", {
    className: "card-sub"
  }, "avg ", avgMetric('mem'))), /*#__PURE__*/React.createElement("div", {
    className: "card-body"
  }, /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      gap: 18
    }
  }, /*#__PURE__*/React.createElement(Donut, {
    segments: [{
      value: memBuckets.low,
      color: 'var(--success)'
    }, {
      value: memBuckets.med,
      color: 'var(--info)'
    }, {
      value: memBuckets.high,
      color: 'var(--amber)'
    }, {
      value: memBuckets.crit,
      color: 'var(--danger)'
    }],
    size: 110,
    thickness: 14,
    centerValue: HOSTS.length,
    centerLabel: "hosts"
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      display: 'flex',
      flexDirection: 'column',
      gap: 6
    }
  }, [{
    label: '< 40%',
    value: memBuckets.low,
    color: 'var(--success)'
  }, {
    label: '40 – 60%',
    value: memBuckets.med,
    color: 'var(--info)'
  }, {
    label: '60 – 80%',
    value: memBuckets.high,
    color: 'var(--amber)'
  }, {
    label: '≥ 80%',
    value: memBuckets.crit,
    color: 'var(--danger)'
  }].map((d, i) => /*#__PURE__*/React.createElement("div", {
    key: i,
    className: "row",
    style: {
      justifyContent: 'space-between',
      fontSize: 11.5,
      color: 'var(--text-2)'
    }
  }, /*#__PURE__*/React.createElement("span", {
    className: "row",
    style: {
      gap: 6
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      width: 8,
      height: 8,
      borderRadius: 2,
      background: d.color
    }
  }), d.label), /*#__PURE__*/React.createElement("span", {
    className: "mono",
    style: {
      color: 'var(--text-1)'
    }
  }, d.value))))))), /*#__PURE__*/React.createElement("div", {
    className: "card"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-head"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-title"
  }, "\u8FDB\u7A0B / \u7EBF\u7A0B / FD", /*#__PURE__*/React.createElement("span", {
    className: "count"
  }, "fleet")), /*#__PURE__*/React.createElement("span", {
    className: "card-sub"
  }, "aggregated")), /*#__PURE__*/React.createElement("div", {
    className: "card-body"
  }, /*#__PURE__*/React.createElement("div", {
    className: "grid-2",
    style: {
      gap: 16
    }
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 11,
      color: 'var(--text-3)',
      textTransform: 'uppercase',
      letterSpacing: '0.06em'
    }
  }, "\u8FDB\u7A0B\u6570"), /*#__PURE__*/React.createElement("div", {
    className: "mono",
    style: {
      fontSize: 22,
      color: 'var(--text-1)',
      marginTop: 2
    }
  }, processTotal ? processTotal.toLocaleString() : 'N/A'), /*#__PURE__*/React.createElement(Sparkline, {
    data: [1620, 1640, 1635, 1650, 1648, 1660, 1672, 1668, 1680],
    color: "var(--info)",
    height: 20
  })), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 11,
      color: 'var(--text-3)',
      textTransform: 'uppercase',
      letterSpacing: '0.06em'
    }
  }, "\u7EBF\u7A0B\u6570"), /*#__PURE__*/React.createElement("div", {
    className: "mono",
    style: {
      fontSize: 22,
      color: 'var(--text-1)',
      marginTop: 2
    }
  }, threadTotal ? threadTotal.toLocaleString() : 'N/A'), /*#__PURE__*/React.createElement(Sparkline, {
    data: [7400, 7420, 7480, 7500, 7520, 7540, 7560, 7580, 7600],
    color: "var(--violet)",
    height: 20
  })), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 11,
      color: 'var(--text-3)',
      textTransform: 'uppercase',
      letterSpacing: '0.06em'
    }
  }, "FD \u5E73\u5747"), /*#__PURE__*/React.createElement("div", {
    className: "mono",
    style: {
      fontSize: 22,
      color: 'var(--text-1)',
      marginTop: 2
    }
  }, fdValues.length ? Math.round(fdValues.reduce((s, fd) => s + fd, 0) / fdValues.length) : 'N/A'), /*#__PURE__*/React.createElement(Sparkline, {
    data: [110, 118, 122, 128, 132, 130, 134, 138, 142],
    color: "var(--info)",
    height: 20
  })), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 11,
      color: 'var(--text-3)',
      textTransform: 'uppercase',
      letterSpacing: '0.06em'
    }
  }, "Zombie \u603B\u6570"), /*#__PURE__*/React.createElement("div", {
    className: "mono",
    style: {
      fontSize: 22,
      color: '#ff9d96',
      marginTop: 2
    }
  }, zombieTotal || 'N/A', /*#__PURE__*/React.createElement("span", {
    style: {
      fontSize: 12,
      color: 'var(--text-3)'
    }
  }, " / ", HOSTS.length)), /*#__PURE__*/React.createElement(Sparkline, {
    data: [0, 0, 1, 2, 3, 5, 6, 7, 8],
    color: "var(--danger)",
    height: 20
  }))))), /*#__PURE__*/React.createElement("div", {
    className: "card",
    style: {
      gridColumn: 'span 2'
    }
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-head"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-title"
  }, "Incident \u98CE\u9669\u65F6\u95F4\u7EBF", /*#__PURE__*/React.createElement("span", {
    className: "count"
  }, "last 12h")), /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      gap: 12,
      fontSize: 11,
      color: 'var(--text-3)'
    }
  }, /*#__PURE__*/React.createElement("span", {
    className: "row",
    style: {
      gap: 4
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      width: 8,
      height: 8,
      background: 'var(--danger)',
      borderRadius: 2
    }
  }), "critical"), /*#__PURE__*/React.createElement("span", {
    className: "row",
    style: {
      gap: 4
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      width: 8,
      height: 8,
      background: 'var(--amber)',
      borderRadius: 2
    }
  }), "high"), /*#__PURE__*/React.createElement("span", {
    className: "row",
    style: {
      gap: 4
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      width: 8,
      height: 8,
      background: 'var(--info)',
      borderRadius: 2
    }
  }), "medium"), /*#__PURE__*/React.createElement("span", {
    className: "row",
    style: {
      gap: 4
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      width: 8,
      height: 8,
      background: 'var(--success)',
      borderRadius: 2
    }
  }), "low"))), /*#__PURE__*/React.createElement("div", {
    className: "card-body"
  }, /*#__PURE__*/React.createElement(LineChart, {
    data: INCIDENT_TIMELINE,
    series: [{
      key: 'critical',
      color: 'var(--danger)',
      fill: true
    }, {
      key: 'high',
      color: 'var(--amber)',
      fill: false
    }, {
      key: 'medium',
      color: 'var(--info)',
      fill: false
    }, {
      key: 'low',
      color: 'var(--success)',
      fill: false
    }],
    height: 150,
    yMax: 5
  }))), /*#__PURE__*/React.createElement("div", {
    className: "card"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-head"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-title"
  }, "\u78C1\u76D8\u4F7F\u7528\u7387 \xB7 \u4E3B\u673A\u6392\u5E8F", /*#__PURE__*/React.createElement("span", {
    className: "count"
  }, "top 8")), /*#__PURE__*/React.createElement("span", {
    className: "card-sub"
  }, "threshold 85%")), /*#__PURE__*/React.createElement("div", {
    className: "card-body"
  }, diskItems.length ? /*#__PURE__*/React.createElement(HBarChart, {
    items: diskItems
  }) : /*#__PURE__*/React.createElement(Empty, {
    icon: "metric",
    label: "Recent Controller events do not include disk.usage metrics yet."
  }))));
};
const IncidentList = ({
  onSelect,
  selectedId,
  full = false
}) => /*#__PURE__*/React.createElement("div", {
  className: "card"
}, /*#__PURE__*/React.createElement("div", {
  className: "card-head"
}, /*#__PURE__*/React.createElement("div", {
  className: "card-title"
}, "\u6700\u8FD1 Incidents", /*#__PURE__*/React.createElement("span", {
  className: "count"
}, INCIDENTS.length)), /*#__PURE__*/React.createElement("span", {
  className: "card-sub"
}, "\u5B9E\u65F6 \xB7 \u6309 risk \u6392\u5E8F")), /*#__PURE__*/React.createElement("div", {
  className: "card-body flush"
}, INCIDENTS.slice(0, full ? INCIDENTS.length : 4).map(inc => /*#__PURE__*/React.createElement("div", {
  key: inc.id,
  className: 'incident-card' + (selectedId === inc.id ? ' sel' : ''),
  onClick: () => onSelect && onSelect(inc)
}, /*#__PURE__*/React.createElement("div", {
  className: "ic-head"
}, /*#__PURE__*/React.createElement(RiskBadge, {
  level: inc.risk
}), /*#__PURE__*/React.createElement("span", {
  className: "ic-title"
}, inc.title), /*#__PURE__*/React.createElement("span", {
  className: "card-sub mono"
}, inc.id)), /*#__PURE__*/React.createElement("div", {
  className: "ic-meta"
}, /*#__PURE__*/React.createElement("span", {
  className: "mono"
}, inc.host), /*#__PURE__*/React.createElement("span", {
  className: "sep"
}, "\xB7"), /*#__PURE__*/React.createElement("span", null, inc.typeLabel), /*#__PURE__*/React.createElement("span", {
  className: "sep"
}, "\xB7"), /*#__PURE__*/React.createElement("span", null, inc.age)), /*#__PURE__*/React.createElement("div", {
  className: "ic-ai"
}, /*#__PURE__*/React.createElement("span", {
  className: "label"
}, "AI \u8BCA\u65AD"), inc.aiSummary.slice(0, 110), inc.aiSummary.length > 110 && '…'), /*#__PURE__*/React.createElement("div", {
  className: "ic-foot"
}, /*#__PURE__*/React.createElement("span", {
  className: "ic-evidence"
}, /*#__PURE__*/React.createElement("span", {
  className: "mono",
  style: {
    color: 'var(--text-2)'
  }
}, inc.evCount), /*#__PURE__*/React.createElement("span", {
  style: {
    color: 'var(--text-3)'
  }
}, " evidence"), /*#__PURE__*/React.createElement("span", {
  style: {
    color: 'var(--text-4)'
  }
}, " \xB7 "), /*#__PURE__*/React.createElement("span", {
  style: {
    color: 'var(--text-2)'
  }
}, "\u5EFA\u8BAE ", inc.actions.length, " \u9879")), /*#__PURE__*/React.createElement(DryRunBadge, null))))));
const FleetOverview = ({
  onOpenHost,
  onOpenIncident
}) => {
  const [selectedHost, setSelectedHost] = React.useState(null);
  return /*#__PURE__*/React.createElement("div", {
    className: "page"
  }, /*#__PURE__*/React.createElement(PageHeader, {
    title: "\u96C6\u7FA4\u603B\u89C8",
    subtitle: `Fleet Overview · ${window.__CONTROL_CENTER_DATA_SOURCE || 'connecting'} · last sync ${window.__CONTROL_CENTER_LAST_SYNC || 'waiting'}`,
    actions: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("button", {
      className: "btn btn-ghost",
      onClick: () => window.sysmonRefreshControlCenterData && window.sysmonRefreshControlCenterData({
        manual: true
      })
    }, /*#__PURE__*/React.createElement(Icon, {
      name: "refresh",
      size: 13
    }), "\u5237\u65B0"), /*#__PURE__*/React.createElement("button", {
      className: "btn"
    }, /*#__PURE__*/React.createElement(Icon, {
      name: "filter",
      size: 13
    }), "\u89C6\u56FE"), /*#__PURE__*/React.createElement("button", {
      className: "btn btn-primary",
      onClick: () => window.sysmonGenerateAiReport && window.sysmonGenerateAiReport()
    }, /*#__PURE__*/React.createElement(Icon, {
      name: "bolt",
      size: 13
    }), "\u751F\u6210 AI \u62A5\u544A"))
  }), /*#__PURE__*/React.createElement(FleetSummary, null), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gridTemplateColumns: '1fr 380px',
      gap: 14,
      alignItems: 'start'
    }
  }, /*#__PURE__*/React.createElement("div", {
    className: "col"
  }, /*#__PURE__*/React.createElement(FleetTopology, {
    onSelectHost: h => onOpenHost(h),
    selectedId: selectedHost?.id
  }), /*#__PURE__*/React.createElement(ClusterHealth, null)), /*#__PURE__*/React.createElement("div", {
    className: "col",
    style: {
      position: 'sticky',
      top: 14
    }
  }, /*#__PURE__*/React.createElement(IncidentList, {
    onSelect: onOpenIncident
  }))));
};
window.FleetOverview = FleetOverview;
window.IncidentList = IncidentList;

/* ===== page-host.jsx ===== */
// Host detail page + drawer

const HostStatusDot = ({
  status,
  risk
}) => {
  const tone = status === 'offline' ? 'danger' : risk === 'critical' ? 'danger' : risk === 'high' ? 'amber' : risk === 'medium' ? 'amber' : 'success';
  return /*#__PURE__*/React.createElement("span", {
    className: `dot dot-${tone} dot-pulse`,
    style: {
      width: 8,
      height: 8,
      borderRadius: 999
    }
  });
};
const HostIdentityCard = ({
  host
}) => /*#__PURE__*/React.createElement("div", {
  className: "card"
}, /*#__PURE__*/React.createElement("div", {
  className: "card-body"
}, /*#__PURE__*/React.createElement("div", {
  style: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr 1fr 1fr',
    gap: 14
  }
}, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
  className: "row",
  style: {
    gap: 8,
    marginBottom: 6
  }
}, /*#__PURE__*/React.createElement(HostStatusDot, {
  status: host.status,
  risk: host.risk
}), /*#__PURE__*/React.createElement("span", {
  className: "mono",
  style: {
    fontSize: 16,
    color: 'var(--text-1)',
    fontWeight: 500
  }
}, host.hostname), /*#__PURE__*/React.createElement(RiskBadge, {
  level: host.risk
})), /*#__PURE__*/React.createElement("div", {
  className: "mono",
  style: {
    fontSize: 12,
    color: 'var(--text-3)'
  }
}, host.ip), /*#__PURE__*/React.createElement("div", {
  className: "row",
  style: {
    gap: 6,
    marginTop: 8
  }
}, /*#__PURE__*/React.createElement("span", {
  className: "role-badge"
}, host.role), /*#__PURE__*/React.createElement("span", {
  className: "role-badge"
}, host.roleLabel))), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
  style: {
    fontSize: 10.5,
    color: 'var(--text-3)',
    textTransform: 'uppercase',
    letterSpacing: '0.06em'
  }
}, "Agent"), /*#__PURE__*/React.createElement("div", {
  className: "mono",
  style: {
    fontSize: 13,
    color: 'var(--text-1)',
    marginTop: 4
  }
}, "sysmon-agent"), /*#__PURE__*/React.createElement("div", {
  className: "mono",
  style: {
    fontSize: 11,
    color: 'var(--text-3)',
    marginTop: 2
  }
}, host.agent, " \xB7 rust 1.78")), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
  style: {
    fontSize: 10.5,
    color: 'var(--text-3)',
    textTransform: 'uppercase',
    letterSpacing: '0.06em'
  }
}, "Kernel"), /*#__PURE__*/React.createElement("div", {
  className: "mono",
  style: {
    fontSize: 13,
    color: 'var(--text-1)',
    marginTop: 4
  }
}, host.kernel), /*#__PURE__*/React.createElement("div", {
  className: "mono",
  style: {
    fontSize: 11,
    color: 'var(--text-3)',
    marginTop: 2
  }
}, "linux \xB7 x86_64")), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
  style: {
    fontSize: 10.5,
    color: 'var(--text-3)',
    textTransform: 'uppercase',
    letterSpacing: '0.06em'
  }
}, "Uptime"), /*#__PURE__*/React.createElement("div", {
  className: "mono",
  style: {
    fontSize: 13,
    color: 'var(--text-1)',
    marginTop: 4
  }
}, host.uptime), /*#__PURE__*/React.createElement("div", {
  className: "mono",
  style: {
    fontSize: 11,
    color: 'var(--text-3)',
    marginTop: 2
  }
}, "last reboot \xB7 stable")))));
const ResourceMetric = ({
  icon,
  label,
  value,
  suffix = '%',
  tone,
  sub,
  spark,
  sparkColor
}) => {
  const known = isMetricNumber(value);
  const t = tone || (known && value >= 85 ? 'crit' : known && value >= 70 ? 'warn' : '');
  const valColor = t === 'crit' ? '#ff8a80' : t === 'warn' ? '#fbcb73' : 'var(--text-1)';
  return /*#__PURE__*/React.createElement("div", {
    className: "card"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-body compact"
  }, /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      justifyContent: 'space-between'
    }
  }, /*#__PURE__*/React.createElement("span", {
    className: "row",
    style: {
      gap: 6,
      fontSize: 11,
      color: 'var(--text-3)',
      textTransform: 'uppercase',
      letterSpacing: '0.06em'
    }
  }, /*#__PURE__*/React.createElement(Icon, {
    name: icon,
    size: 12
  }), label), sub && /*#__PURE__*/React.createElement("span", {
    className: "mono",
    style: {
      fontSize: 10.5,
      color: 'var(--text-4)'
    }
  }, sub)), /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      alignItems: 'baseline',
      gap: 4,
      marginTop: 6
    }
  }, /*#__PURE__*/React.createElement("span", {
    className: "mono",
    style: {
      fontSize: 22,
      color: valColor,
      fontWeight: 500,
      letterSpacing: '-0.02em'
    }
  }, known ? value.toFixed(value < 10 && suffix === '%' ? 1 : 0) : 'N/A'), known && /*#__PURE__*/React.createElement("span", {
    style: {
      fontSize: 12,
      color: 'var(--text-3)'
    }
  }, suffix)), /*#__PURE__*/React.createElement(Sparkline, {
    data: spark,
    color: sparkColor || (t === 'crit' ? 'var(--danger)' : t === 'warn' ? 'var(--amber)' : 'var(--success)'),
    height: 26,
    width: 200
  })));
};
const AIDiagnosisCard = ({
  incident,
  compact = false
}) => /*#__PURE__*/React.createElement("div", {
  className: "ai-card"
}, /*#__PURE__*/React.createElement("div", {
  className: "row",
  style: {
    justifyContent: 'space-between',
    alignItems: 'flex-start'
  }
}, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
  className: "ai-label"
}, /*#__PURE__*/React.createElement("span", {
  className: "gem"
}), "AI-lite Diagnosis \xB7 ", incident.id), /*#__PURE__*/React.createElement("div", {
  className: "ai-title"
}, incident.title)), /*#__PURE__*/React.createElement("div", {
  className: "row",
  style: {
    gap: 8
  }
}, /*#__PURE__*/React.createElement(RiskBadge, {
  level: incident.risk,
  size: "lg"
}))), /*#__PURE__*/React.createElement("div", {
  className: "ai-summary"
}, incident.aiSummary), /*#__PURE__*/React.createElement("div", {
  className: "row",
  style: {
    gap: 24,
    marginTop: 14
  }
}, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
  style: {
    fontSize: 10.5,
    color: 'var(--text-3)',
    textTransform: 'uppercase',
    letterSpacing: '0.06em'
  }
}, "\u7F6E\u4FE1\u5EA6"), /*#__PURE__*/React.createElement("div", {
  className: "ai-conf",
  style: {
    marginTop: 4
  }
}, /*#__PURE__*/React.createElement("div", {
  className: "ai-conf-bar"
}, /*#__PURE__*/React.createElement("div", {
  className: "f",
  style: {
    width: incident.confidence * 100 + '%'
  }
})), /*#__PURE__*/React.createElement("span", {
  className: "mono",
  style: {
    color: 'var(--text-1)'
  }
}, incident.confidence.toFixed(2)))), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
  style: {
    fontSize: 10.5,
    color: 'var(--text-3)',
    textTransform: 'uppercase',
    letterSpacing: '0.06em'
  }
}, "\u8D8B\u52BF"), /*#__PURE__*/React.createElement("div", {
  className: "mono",
  style: {
    fontSize: 12.5,
    color: 'var(--text-1)',
    marginTop: 4
  }
}, incident.trend, " ", /*#__PURE__*/React.createElement("span", {
  style: {
    color: incident.trendDelta.startsWith('-') ? '#6ee2a3' : '#fbcb73'
  }
}, incident.trendDelta))), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
  style: {
    fontSize: 10.5,
    color: 'var(--text-3)',
    textTransform: 'uppercase',
    letterSpacing: '0.06em'
  }
}, "\u5904\u7F6E\u8BA1\u5212"), /*#__PURE__*/React.createElement("div", {
  className: "mono",
  style: {
    fontSize: 12.5,
    color: 'var(--rust-2)',
    marginTop: 4
  }
}, incident.planId))), /*#__PURE__*/React.createElement("div", {
  className: "hr"
}), /*#__PURE__*/React.createElement("div", {
  style: {
    fontSize: 11,
    color: 'var(--text-3)',
    textTransform: 'uppercase',
    letterSpacing: '0.06em',
    marginBottom: 6
  }
}, "\u8BC1\u636E\u94FE \xB7 evidence"), /*#__PURE__*/React.createElement("div", {
  className: "evidence-list"
}, incident.evidence.map((e, i) => /*#__PURE__*/React.createElement("div", {
  key: i,
  className: "evidence-row"
}, /*#__PURE__*/React.createElement("span", {
  style: {
    color: 'var(--text-4)'
  }
}, "\xB7"), /*#__PURE__*/React.createElement("span", null, /*#__PURE__*/React.createElement("span", {
  className: "k"
}, e.k), " = ", /*#__PURE__*/React.createElement("span", {
  className: "v"
}, e.v)), /*#__PURE__*/React.createElement("span", {
  className: "tag"
}, e.tag)))), !compact && /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("div", {
  style: {
    fontSize: 11,
    color: 'var(--text-3)',
    textTransform: 'uppercase',
    letterSpacing: '0.06em',
    margin: '14px 0 6px'
  }
}, "\u5EFA\u8BAE\u52A8\u4F5C \xB7 suggested"), /*#__PURE__*/React.createElement("ul", {
  style: {
    margin: 0,
    paddingLeft: 18,
    color: 'var(--text-2)',
    fontSize: 12.5,
    display: 'flex',
    flexDirection: 'column',
    gap: 4
  }
}, incident.actions.map((a, i) => /*#__PURE__*/React.createElement("li", {
  key: i
}, a)))));
const HostDetail = ({
  host: hostProp,
  onBack
}) => {
  const host = hostProp || HOSTS.find(h => h.id === 'vm-db-1');
  const hostIncidents = INCIDENTS.filter(i => i.host === host.hostname);
  const procCount = isMetricNumber(host.procs) ? host.procs : 0;
  const threadText = isMetricNumber(host.threads) ? host.threads.toLocaleString() : 'N/A';
  const runningCount = Math.max(procCount - 20, 0);
  return /*#__PURE__*/React.createElement("div", {
    className: "page"
  }, /*#__PURE__*/React.createElement(PageHeader, {
    title: /*#__PURE__*/React.createElement("span", {
      className: "row",
      style: {
        gap: 10
      }
    }, /*#__PURE__*/React.createElement("span", {
      style: {
        color: 'var(--text-3)',
        cursor: 'pointer'
      },
      onClick: onBack
    }, "\u4E3B\u673A\u5217\u8868"), /*#__PURE__*/React.createElement(Icon, {
      name: "chevron",
      size: 14,
      stroke: "var(--text-4)"
    }), /*#__PURE__*/React.createElement("span", {
      className: "mono"
    }, host.hostname)),
    subtitle: `Host Detail · ${host.ip} · ${host.roleLabel}`,
    actions: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("button", {
      className: "btn btn-ghost",
      disabled: true,
      title: "Control Center \u4E0D\u63D0\u4F9B Web SSH \u6216\u4EFB\u610F\u547D\u4EE4\u8F93\u5165"
    }, /*#__PURE__*/React.createElement(Icon, {
      name: "log",
      size: 13
    }), "\u5B89\u5168\u65E5\u5FD7"), /*#__PURE__*/React.createElement("button", {
      className: "btn"
    }, /*#__PURE__*/React.createElement(Icon, {
      name: "refresh",
      size: 13
    }), "\u7ACB\u5373\u91C7\u96C6"), hostIncidents.length > 0 && /*#__PURE__*/React.createElement("button", {
      className: "btn btn-primary"
    }, /*#__PURE__*/React.createElement(Icon, {
      name: "bolt",
      size: 13
    }), "\u67E5\u770B\u5904\u7F6E\u8BA1\u5212"))
  }), /*#__PURE__*/React.createElement(HostIdentityCard, {
    host: host
  }), /*#__PURE__*/React.createElement("div", {
    className: "grid-4",
    style: {
      marginTop: 14
    }
  }, /*#__PURE__*/React.createElement(ResourceMetric, {
    icon: "cpu",
    label: "CPU",
    value: host.cpu,
    sub: "latest event metric",
    spark: host.cpuSpark,
    sparkColor: "var(--info)"
  }), /*#__PURE__*/React.createElement(ResourceMetric, {
    icon: "mem",
    label: "Memory",
    value: host.mem,
    sub: "latest event metric",
    spark: host.memSpark,
    sparkColor: "var(--violet)"
  }), /*#__PURE__*/React.createElement(ResourceMetric, {
    icon: "disk",
    label: "Disk",
    value: host.disk,
    sub: "latest event metric",
    spark: host.diskSpark
  }), /*#__PURE__*/React.createElement(ResourceMetric, {
    icon: "info",
    label: "Inode",
    value: host.inode,
    suffix: "%",
    sub: "latest event metric",
    spark: host.inodeSpark,
    sparkColor: "var(--info)"
  })), hostIncidents.length > 0 && /*#__PURE__*/React.createElement("div", {
    style: {
      marginTop: 14
    }
  }, /*#__PURE__*/React.createElement(AIDiagnosisCard, {
    incident: hostIncidents[0]
  })), /*#__PURE__*/React.createElement("div", {
    className: "grid-3",
    style: {
      marginTop: 14,
      gridTemplateColumns: '1.4fr 1fr 1fr'
    }
  }, /*#__PURE__*/React.createElement("div", {
    className: "card"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-head"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-title"
  }, "\u8FDB\u7A0B\u5065\u5EB7", /*#__PURE__*/React.createElement("span", {
    className: "count"
  }, "processes")), /*#__PURE__*/React.createElement("span", {
    className: "card-sub mono"
  }, "snapshot \xB7 12:18")), /*#__PURE__*/React.createElement("div", {
    className: "card-body"
  }, /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      gap: 20
    }
  }, /*#__PURE__*/React.createElement(Donut, {
    segments: [{
      value: Math.max(runningCount, 1),
      color: 'var(--success)'
    }, {
      value: procCount ? 14 : 0,
      color: 'var(--info)'
    }, {
      value: procCount ? 4 : 0,
      color: 'var(--amber)'
    }, {
      value: isMetricNumber(host.zombies) ? host.zombies : 0,
      color: 'var(--danger)'
    }],
    size: 96,
    thickness: 12,
    centerValue: procCount || 'N/A',
    centerLabel: "processes"
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      display: 'flex',
      flexDirection: 'column',
      gap: 8,
      fontSize: 11.5
    }
  }, /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      justifyContent: 'space-between'
    }
  }, /*#__PURE__*/React.createElement("span", {
    className: "row",
    style: {
      gap: 6
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      width: 8,
      height: 8,
      borderRadius: 2,
      background: 'var(--success)'
    }
  }), "running"), /*#__PURE__*/React.createElement("span", {
    className: "mono",
    style: {
      color: 'var(--text-1)'
    }
  }, procCount ? runningCount : 'N/A')), /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      justifyContent: 'space-between'
    }
  }, /*#__PURE__*/React.createElement("span", {
    className: "row",
    style: {
      gap: 6
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      width: 8,
      height: 8,
      borderRadius: 2,
      background: 'var(--info)'
    }
  }), "sleeping"), /*#__PURE__*/React.createElement("span", {
    className: "mono",
    style: {
      color: 'var(--text-1)'
    }
  }, procCount ? 14 : 'N/A')), /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      justifyContent: 'space-between'
    }
  }, /*#__PURE__*/React.createElement("span", {
    className: "row",
    style: {
      gap: 6
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      width: 8,
      height: 8,
      borderRadius: 2,
      background: 'var(--amber)'
    }
  }), "waiting"), /*#__PURE__*/React.createElement("span", {
    className: "mono",
    style: {
      color: 'var(--text-1)'
    }
  }, procCount ? 4 : 'N/A')), /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      justifyContent: 'space-between'
    }
  }, /*#__PURE__*/React.createElement("span", {
    className: "row",
    style: {
      gap: 6
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      width: 8,
      height: 8,
      borderRadius: 2,
      background: 'var(--danger)'
    }
  }), "zombie"), /*#__PURE__*/React.createElement("span", {
    className: "mono",
    style: {
      color: host.zombies > 0 ? '#ff8a80' : 'var(--text-1)'
    }
  }, metricText(host.zombies, 0))), /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      justifyContent: 'space-between'
    }
  }, /*#__PURE__*/React.createElement("span", {
    className: "row",
    style: {
      gap: 6,
      color: 'var(--text-3)'
    }
  }, "threads"), /*#__PURE__*/React.createElement("span", {
    className: "mono",
    style: {
      color: 'var(--text-1)'
    }
  }, threadText)))))), /*#__PURE__*/React.createElement("div", {
    className: "card"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-head"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-title"
  }, "\u7F51\u7EDC\u72B6\u6001", /*#__PURE__*/React.createElement("span", {
    className: "count"
  }, "eth0")), /*#__PURE__*/React.createElement("span", {
    className: "card-sub"
  }, "up")), /*#__PURE__*/React.createElement("div", {
    className: "card-body compact"
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gap: 10
    }
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      justifyContent: 'space-between',
      fontSize: 11
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      color: 'var(--text-3)'
    }
  }, "RX"), /*#__PURE__*/React.createElement("span", {
    className: "mono",
    style: {
      color: 'var(--text-1)'
    }
  }, "184.2 MB/s")), /*#__PURE__*/React.createElement(Sparkline, {
    data: [160, 170, 175, 180, 184, 182, 184, 186, 184],
    color: "var(--info)",
    height: 22
  })), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      justifyContent: 'space-between',
      fontSize: 11
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      color: 'var(--text-3)'
    }
  }, "TX"), /*#__PURE__*/React.createElement("span", {
    className: "mono",
    style: {
      color: 'var(--text-1)'
    }
  }, "62.4 MB/s")), /*#__PURE__*/React.createElement(Sparkline, {
    data: [58, 60, 62, 64, 62, 60, 62, 64, 62],
    color: "var(--violet)",
    height: 22
  })), /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      justifyContent: 'space-between',
      fontSize: 11,
      paddingTop: 4,
      borderTop: '1px solid var(--border-1)'
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      color: 'var(--text-3)'
    }
  }, "TCP conns"), /*#__PURE__*/React.createElement("span", {
    className: "mono",
    style: {
      color: 'var(--text-1)'
    }
  }, "1,284")), /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      justifyContent: 'space-between',
      fontSize: 11
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      color: 'var(--text-3)'
    }
  }, "FD"), /*#__PURE__*/React.createElement("span", {
    className: "mono",
    style: {
      color: 'var(--text-1)'
    }
  }, host.fd, " / 4096"))))), /*#__PURE__*/React.createElement("div", {
    className: "card"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-head"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-title"
  }, "I/O \u72B6\u6001", /*#__PURE__*/React.createElement("span", {
    className: "count"
  }, "sda")), /*#__PURE__*/React.createElement("span", {
    className: "card-sub mono"
  }, host.disk >= 85 ? 'busy' : 'normal')), /*#__PURE__*/React.createElement("div", {
    className: "card-body compact"
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gap: 10
    }
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      justifyContent: 'space-between',
      fontSize: 11
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      color: 'var(--text-3)'
    }
  }, "busy"), /*#__PURE__*/React.createElement("span", {
    className: "mono",
    style: {
      color: host.disk >= 85 ? '#fbcb73' : 'var(--text-1)'
    }
  }, host.disk >= 85 ? '84.6' : '32.1', "%")), /*#__PURE__*/React.createElement(Meter, {
    value: host.disk >= 85 ? 84.6 : 32,
    tone: host.disk >= 85 ? 'warn' : '',
    suffix: ""
  })), /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      justifyContent: 'space-between',
      fontSize: 11
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      color: 'var(--text-3)'
    }
  }, "ops/sec"), /*#__PURE__*/React.createElement("span", {
    className: "mono",
    style: {
      color: 'var(--text-1)'
    }
  }, host.disk >= 85 ? '4,820' : '1,240')), /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      justifyContent: 'space-between',
      fontSize: 11
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      color: 'var(--text-3)'
    }
  }, "await p99"), /*#__PURE__*/React.createElement("span", {
    className: "mono",
    style: {
      color: host.disk >= 85 ? '#fbcb73' : 'var(--text-1)'
    }
  }, host.disk >= 85 ? '142' : '18', " ms")), /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      justifyContent: 'space-between',
      fontSize: 11
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      color: 'var(--text-3)'
    }
  }, "queue depth"), /*#__PURE__*/React.createElement("span", {
    className: "mono",
    style: {
      color: 'var(--text-1)'
    }
  }, host.disk >= 85 ? '8.4' : '1.2')))))), /*#__PURE__*/React.createElement("div", {
    className: "grid-2",
    style: {
      marginTop: 14
    }
  }, /*#__PURE__*/React.createElement("div", {
    className: "card"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-head"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-title"
  }, "\u6700\u8FD1\u4E8B\u4EF6", /*#__PURE__*/React.createElement("span", {
    className: "count"
  }, host.events1m * 6)), /*#__PURE__*/React.createElement("span", {
    className: "card-sub"
  }, "last 1h")), /*#__PURE__*/React.createElement("div", {
    className: "card-body flush"
  }, /*#__PURE__*/React.createElement("table", {
    className: "dt"
  }, /*#__PURE__*/React.createElement("thead", null, /*#__PURE__*/React.createElement("tr", null, /*#__PURE__*/React.createElement("th", {
    style: {
      width: 72
    }
  }, "\u65F6\u95F4"), /*#__PURE__*/React.createElement("th", null, "\u4E8B\u4EF6"), /*#__PURE__*/React.createElement("th", {
    style: {
      width: 80
    }
  }, "\u4E25\u91CD\u7A0B\u5EA6"))), /*#__PURE__*/React.createElement("tbody", null, [{
    ts: '12:14:08',
    e: 'disk.usage crossed 90%',
    r: 'critical'
  }, {
    ts: '12:08:31',
    e: 'iodelay.busy_percent > 80%',
    r: 'high'
  }, {
    ts: '11:55:42',
    e: 'file.modified /var/lib/postgresql/data',
    r: 'medium'
  }, {
    ts: '11:42:01',
    e: 'unknown file created · test_fill_2.dat',
    r: 'high'
  }, {
    ts: '11:38:55',
    e: 'unknown file created · test_fill_1.dat',
    r: 'high'
  }, {
    ts: '11:12:08',
    e: 'metrics.collected ok',
    r: 'info'
  }, {
    ts: '10:55:42',
    e: 'systemd unit reloaded',
    r: 'info'
  }].map((row, i) => /*#__PURE__*/React.createElement("tr", {
    key: i
  }, /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement("span", {
    className: "mono muted"
  }, row.ts)), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement("span", {
    className: "mono"
  }, row.e)), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement(RiskBadge, {
    level: row.r
  })))))))), /*#__PURE__*/React.createElement("div", {
    className: "card"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-head"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-title"
  }, "\u6587\u4EF6\u4E8B\u4EF6", /*#__PURE__*/React.createElement("span", {
    className: "count"
  }, FILE_EVENTS.length)), /*#__PURE__*/React.createElement("span", {
    className: "card-sub"
  }, "watched paths")), /*#__PURE__*/React.createElement("div", {
    className: "card-body flush"
  }, /*#__PURE__*/React.createElement("table", {
    className: "dt"
  }, /*#__PURE__*/React.createElement("thead", null, /*#__PURE__*/React.createElement("tr", null, /*#__PURE__*/React.createElement("th", {
    style: {
      width: 72
    }
  }, "\u65F6\u95F4"), /*#__PURE__*/React.createElement("th", null, "\u8DEF\u5F84"), /*#__PURE__*/React.createElement("th", {
    style: {
      width: 72
    }
  }, "\u64CD\u4F5C"), /*#__PURE__*/React.createElement("th", {
    style: {
      width: 100
    }
  }, "actor"))), /*#__PURE__*/React.createElement("tbody", null, FILE_EVENTS.map((row, i) => /*#__PURE__*/React.createElement("tr", {
    key: i
  }, /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement("span", {
    className: "mono muted"
  }, row.ts)), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement("span", {
    className: "mono",
    style: {
      fontSize: 11
    }
  }, row.path)), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement("span", {
    className: 'risk risk-' + (row.op === 'created' ? 'high' : row.op === 'modified' ? 'medium' : 'info')
  }, row.op)), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement("span", {
    className: "mono muted"
  }, row.actor))))))))), /*#__PURE__*/React.createElement("div", {
    className: "card",
    style: {
      marginTop: 14
    }
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-head"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-title"
  }, "Agent Logs Preview"), /*#__PURE__*/React.createElement("span", {
    className: "card-sub mono"
  }, "tail -f /var/log/sysmonitor/agent.log")), /*#__PURE__*/React.createElement("div", {
    className: "card-body",
    style: {
      background: '#06070a'
    }
  }, /*#__PURE__*/React.createElement("div", {
    className: "cmd-preview",
    style: {
      background: 'transparent',
      border: 'none',
      padding: 0,
      fontSize: 11.5
    }
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("span", {
    className: "comment"
  }, "2026-05-17T12:18:42.118Z"), " ", /*#__PURE__*/React.createElement("span", {
    style: {
      color: 'var(--success)'
    }
  }, "INFO "), " agent.scrape elapsed=42ms target=", host.hostname), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("span", {
    className: "comment"
  }, "2026-05-17T12:18:08.041Z"), " ", /*#__PURE__*/React.createElement("span", {
    style: {
      color: '#fbcb73'
    }
  }, "WARN "), " disk.usage=91.2% threshold=85.0% path=/var/lib"), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("span", {
    className: "comment"
  }, "2026-05-17T12:17:42.502Z"), " ", /*#__PURE__*/React.createElement("span", {
    style: {
      color: 'var(--success)'
    }
  }, "INFO "), " ai.rule.match rule=disk.pressure confidence=0.88"), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("span", {
    className: "comment"
  }, "2026-05-17T12:17:42.503Z"), " ", /*#__PURE__*/React.createElement("span", {
    style: {
      color: '#c4b5fd'
    }
  }, "INCID"), " incident.open id=INC-2147 risk=critical host=", host.hostname), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("span", {
    className: "comment"
  }, "2026-05-17T12:17:42.541Z"), " ", /*#__PURE__*/React.createElement("span", {
    style: {
      color: 'var(--success)'
    }
  }, "INFO "), " plan.generate id=PLAN-RM-014 dry_run=true allowlist_matched=true"), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("span", {
    className: "comment"
  }, "2026-05-17T12:14:08.220Z"), " ", /*#__PURE__*/React.createElement("span", {
    style: {
      color: '#fbcb73'
    }
  }, "WARN "), " file.created path=/var/lib/postgresql/data/base/16384/test_fill_2.dat actor=unknown"), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("span", {
    className: "comment"
  }, "2026-05-17T12:08:31.118Z"), " ", /*#__PURE__*/React.createElement("span", {
    style: {
      color: '#fbcb73'
    }
  }, "WARN "), " iodelay.busy_percent=84.6 await_ms=142"), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("span", {
    className: "comment"
  }, "2026-05-17T12:00:08.041Z"), " ", /*#__PURE__*/React.createElement("span", {
    style: {
      color: 'var(--success)'
    }
  }, "INFO "), " agent.heartbeat ok controller=192.168.150.10")))));
};

// Compact drawer body — shown when clicking a host on Fleet Overview
const HostDrawerBody = ({
  host,
  onOpenFull
}) => {
  const hostIncidents = INCIDENTS.filter(i => i.host === host.hostname);
  return /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      gap: 10,
      marginBottom: 14
    }
  }, /*#__PURE__*/React.createElement(HostStatusDot, {
    status: host.status,
    risk: host.risk
  }), /*#__PURE__*/React.createElement("span", {
    className: "role-badge"
  }, host.role), /*#__PURE__*/React.createElement(RiskBadge, {
    level: host.risk
  }), /*#__PURE__*/React.createElement("span", {
    className: "mono muted",
    style: {
      marginLeft: 'auto',
      fontSize: 11
    }
  }, host.ip, " \xB7 uptime ", host.uptime)), /*#__PURE__*/React.createElement("div", {
    className: "grid-2",
    style: {
      gap: 10,
      marginBottom: 14
    }
  }, /*#__PURE__*/React.createElement(ResourceMetric, {
    icon: "cpu",
    label: "CPU",
    value: host.cpu,
    sub: "load 0.84",
    spark: host.spark,
    sparkColor: "var(--info)"
  }), /*#__PURE__*/React.createElement(ResourceMetric, {
    icon: "mem",
    label: "Memory",
    value: host.mem,
    sub: "RSS 12.4G",
    spark: [host.mem - 4, host.mem - 2, host.mem - 1, host.mem, host.mem + 1, host.mem, host.mem - 1, host.mem, host.mem + 1],
    sparkColor: "var(--violet)"
  }), /*#__PURE__*/React.createElement(ResourceMetric, {
    icon: "disk",
    label: "Disk",
    value: host.disk,
    sub: "/var/lib",
    spark: [host.disk - 8, host.disk - 6, host.disk - 5, host.disk - 4, host.disk - 3, host.disk - 2, host.disk - 1, host.disk - 0.5, host.disk]
  }), /*#__PURE__*/React.createElement(ResourceMetric, {
    icon: "info",
    label: "FD",
    value: host.fd,
    suffix: "",
    sub: "/ 4096",
    spark: [host.fd - 12, host.fd - 10, host.fd - 6, host.fd - 4, host.fd - 2, host.fd, host.fd + 1, host.fd],
    sparkColor: "var(--info)"
  })), hostIncidents.length > 0 ? /*#__PURE__*/React.createElement(AIDiagnosisCard, {
    incident: hostIncidents[0],
    compact: true
  }) : /*#__PURE__*/React.createElement("div", {
    className: "card"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-body",
    style: {
      color: 'var(--text-3)',
      textAlign: 'center',
      padding: 24
    }
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "check",
    size: 22,
    stroke: "var(--success)"
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      marginTop: 8,
      fontSize: 13,
      color: 'var(--text-2)'
    }
  }, "\u5F53\u524D\u65E0 incident"), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 11,
      marginTop: 2
    }
  }, "AI-lite \u89C4\u5219\u672A\u5339\u914D \xB7 ", host.events1m, " events/min"))), /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      marginTop: 14,
      justifyContent: 'flex-end',
      gap: 8
    }
  }, /*#__PURE__*/React.createElement("button", {
    className: "btn btn-ghost"
  }, "\u67E5\u770B Agent \u65E5\u5FD7"), /*#__PURE__*/React.createElement("button", {
    className: "btn btn-primary",
    onClick: onOpenFull
  }, "\u6253\u5F00\u4E3B\u673A\u8BE6\u60C5", /*#__PURE__*/React.createElement(Icon, {
    name: "arrowRight",
    size: 12
  }))));
};
window.HostDetail = HostDetail;
window.HostDrawerBody = HostDrawerBody;
window.AIDiagnosisCard = AIDiagnosisCard;

/* ===== page-hosts.jsx ===== */
// Hosts list page

const HostsList = ({
  onOpenHost
}) => {
  const [filter, setFilter] = React.useState('all');
  const roleGroups = window.__CONTROL_CENTER_GROUPS || GROUPS.map(g => ({
    ...g,
    hosts: HOSTS.filter(h => h.group === g.id)
  }));
  const hosts = HOSTS.filter(h => {
    if (filter === 'all') return true;
    if (filter === 'critical') return h.risk === 'critical';
    if (filter === 'warn') return h.risk === 'high' || h.risk === 'medium';
    if (filter === 'healthy') return h.risk === 'low';
    return h.group === filter;
  });
  return /*#__PURE__*/React.createElement("div", {
    className: "page"
  }, /*#__PURE__*/React.createElement(PageHeader, {
    title: "\u4E3B\u673A\u5217\u8868",
    subtitle: `Hosts · ${HOSTS.length} nodes managed by controller`,
    actions: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("button", {
      className: "btn btn-ghost",
      onClick: () => window.sysmonRefreshControlCenterData && window.sysmonRefreshControlCenterData({
        manual: true
      })
    }, /*#__PURE__*/React.createElement(Icon, {
      name: "refresh",
      size: 13
    }), "\u5237\u65B0"), /*#__PURE__*/React.createElement("button", {
      className: "btn"
    }, /*#__PURE__*/React.createElement(Icon, {
      name: "filter",
      size: 13
    }), "\u5217\u8BBE\u7F6E"))
  }), /*#__PURE__*/React.createElement("div", {
    className: "filter-bar"
  }, /*#__PURE__*/React.createElement("span", {
    className: "card-sub mono",
    style: {
      marginRight: 6
    }
  }, "FILTERS"), /*#__PURE__*/React.createElement("span", {
    className: 'filter-chip' + (filter === 'all' ? ' active' : ''),
    onClick: () => setFilter('all')
  }, "\u6240\u6709 \xB7 ", HOSTS.length), /*#__PURE__*/React.createElement("span", {
    className: 'filter-chip' + (filter === 'critical' ? ' active' : ''),
    onClick: () => setFilter('critical')
  }, "Critical \xB7 ", HOSTS.filter(h => h.risk === 'critical').length), /*#__PURE__*/React.createElement("span", {
    className: 'filter-chip' + (filter === 'warn' ? ' active' : ''),
    onClick: () => setFilter('warn')
  }, "Warning \xB7 ", HOSTS.filter(h => ['high', 'medium'].includes(h.risk)).length), /*#__PURE__*/React.createElement("span", {
    className: 'filter-chip' + (filter === 'healthy' ? ' active' : ''),
    onClick: () => setFilter('healthy')
  }, "Healthy \xB7 ", HOSTS.filter(h => h.risk === 'low').length), /*#__PURE__*/React.createElement("div", {
    style: {
      width: 1,
      height: 18,
      background: 'var(--border-2)',
      margin: '0 4px'
    }
  }), roleGroups.map(g => /*#__PURE__*/React.createElement("span", {
    key: g.id,
    className: 'filter-chip' + (filter === g.id ? ' active' : ''),
    onClick: () => setFilter(g.id)
  }, g.label.split(' · ')[0], " \xB7 ", g.hosts?.length ?? HOSTS.filter(h => h.group === g.id).length))), /*#__PURE__*/React.createElement("div", {
    className: "card"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-body flush"
  }, /*#__PURE__*/React.createElement("table", {
    className: "dt"
  }, /*#__PURE__*/React.createElement("thead", null, /*#__PURE__*/React.createElement("tr", null, /*#__PURE__*/React.createElement("th", {
    style: {
      width: 16
    }
  }), /*#__PURE__*/React.createElement("th", null, "\u4E3B\u673A"), /*#__PURE__*/React.createElement("th", null, "\u89D2\u8272"), /*#__PURE__*/React.createElement("th", {
    style: {
      width: 80
    }
  }, "\u98CE\u9669"), /*#__PURE__*/React.createElement("th", {
    style: {
      width: 140
    }
  }, "CPU"), /*#__PURE__*/React.createElement("th", {
    style: {
      width: 140
    }
  }, "Memory"), /*#__PURE__*/React.createElement("th", {
    style: {
      width: 140
    }
  }, "Disk"), /*#__PURE__*/React.createElement("th", {
    style: {
      width: 60
    }
  }, "FD"), /*#__PURE__*/React.createElement("th", {
    style: {
      width: 60
    }
  }, "Zombie"), /*#__PURE__*/React.createElement("th", {
    style: {
      width: 100
    }
  }, "\u4E8B\u4EF6/\u5206\u949F"), /*#__PURE__*/React.createElement("th", {
    style: {
      width: 110
    }
  }, "\u8FD0\u884C\u65F6\u95F4"), /*#__PURE__*/React.createElement("th", {
    style: {
      width: 90
    }
  }, "Agent"))), /*#__PURE__*/React.createElement("tbody", null, hosts.map(h => /*#__PURE__*/React.createElement("tr", {
    key: h.id,
    onClick: () => onOpenHost(h)
  }, /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement("span", {
    className: `dot dot-${h.risk === 'critical' ? 'danger' : h.risk === 'high' || h.risk === 'medium' ? 'amber' : 'success'} dot-pulse`,
    style: {
      width: 7,
      height: 7,
      borderRadius: 999,
      display: 'inline-block'
    }
  })), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      gap: 8
    }
  }, /*#__PURE__*/React.createElement("span", {
    className: "mono",
    style: {
      color: 'var(--text-1)',
      fontWeight: 500
    }
  }, h.hostname), /*#__PURE__*/React.createElement("span", {
    className: "mono muted",
    style: {
      fontSize: 11
    }
  }, h.ip))), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement("span", {
    className: "role-badge",
    title: h.rawRole ? `raw role: ${h.rawRole}` : ''
  }, h.roleLabel || h.role)), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement(RiskBadge, {
    level: h.risk
  })), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement(Meter, {
    value: h.cpu
  })), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement(Meter, {
    value: h.mem
  })), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement(Meter, {
    value: h.disk
  })), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement("span", {
    className: "mono"
  }, metricText(h.fd, 0))), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement("span", {
    className: "mono",
    style: {
      color: h.zombies > 0 ? '#ff8a80' : 'var(--text-2)'
    }
  }, metricText(h.zombies, 0))), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      gap: 8
    }
  }, /*#__PURE__*/React.createElement("span", {
    className: "mono",
    style: {
      color: h.events1m > 20 ? '#fbcb73' : 'var(--text-1)'
    }
  }, h.events1m ?? 'N/A'), /*#__PURE__*/React.createElement(Sparkline, {
    data: h.spark.slice(-10),
    color: h.events1m > 20 ? 'var(--amber)' : 'var(--info)',
    width: 60,
    height: 16
  }))), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement("span", {
    className: "mono muted",
    title: "\u670D\u52A1\u5668\u6B63\u5E38\u8FD0\u884C\u65F6\u95F4"
  }, h.uptime)), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement("span", {
    className: "mono muted",
    style: {
      fontSize: 11
    }
  }, h.agent)))))))));
};
window.HostsList = HostsList;

/* ===== page-incidents.jsx ===== */
// AI Analysis / Incident Center — 3-pane

const Pipeline = ({
  current = 4
}) => {
  const stages = [{
    id: 0,
    name: 'Detect',
    desc: '本地 metrics 触发规则'
  }, {
    id: 1,
    name: 'Analyze',
    desc: 'AI-lite 规则聚合证据'
  }, {
    id: 2,
    name: 'Explain',
    desc: '生成根因摘要'
  }, {
    id: 3,
    name: 'Plan',
    desc: 'allowlist 匹配 + 计划生成'
  }, {
    id: 4,
    name: 'Dry-run',
    desc: '安全沙盒预演'
  }, {
    id: 5,
    name: 'Verify',
    desc: '验证恢复条件'
  }];
  return /*#__PURE__*/React.createElement("div", {
    className: "pipeline"
  }, stages.map((s, i) => {
    const status = i < current ? 'done' : i === current ? 'current' : 'pending';
    return /*#__PURE__*/React.createElement("div", {
      key: s.id,
      className: `pipeline-stage ${status}`
    }, /*#__PURE__*/React.createElement("div", {
      className: "ps-num"
    }, /*#__PURE__*/React.createElement("span", {
      className: "dot"
    }), /*#__PURE__*/React.createElement("span", null, "STEP ", String(i + 1).padStart(2, '0'))), /*#__PURE__*/React.createElement("div", {
      className: "ps-name"
    }, s.name), /*#__PURE__*/React.createElement("div", {
      className: "ps-desc"
    }, s.desc));
  }));
};
const SafetyChecklist = ({
  items
}) => /*#__PURE__*/React.createElement("div", {
  style: {
    display: 'flex',
    flexDirection: 'column',
    gap: 6
  }
}, items.map((it, i) => /*#__PURE__*/React.createElement("div", {
  key: i,
  className: "row",
  style: {
    gap: 8,
    padding: '6px 10px',
    background: 'var(--bg-2)',
    borderRadius: 'var(--r-2)',
    border: '1px solid var(--border-1)'
  }
}, /*#__PURE__*/React.createElement("span", {
  className: "center",
  style: {
    width: 16,
    height: 16,
    borderRadius: 999,
    background: it.ok ? 'rgba(45, 189, 110, 0.18)' : 'rgba(240, 71, 61, 0.18)',
    color: it.ok ? '#6ee2a3' : '#ff8a80'
  }
}, /*#__PURE__*/React.createElement(Icon, {
  name: it.ok ? 'check' : 'x',
  size: 10
})), /*#__PURE__*/React.createElement("span", {
  style: {
    fontSize: 11.5,
    color: 'var(--text-2)'
  }
}, it.label))));
const CmdPreview = ({
  parts
}) => /*#__PURE__*/React.createElement("div", {
  className: "cmd-preview"
}, parts.map((p, i) => {
  if (p.type === 'prompt') return /*#__PURE__*/React.createElement("span", {
    key: i,
    className: "prompt"
  }, p.v);
  if (p.type === 'cmd') return /*#__PURE__*/React.createElement("span", {
    key: i,
    style: {
      color: 'var(--text-1)'
    }
  }, p.v);
  if (p.type === 'flag') return /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("br", null), /*#__PURE__*/React.createElement("span", {
    key: i,
    className: "flag"
  }, "\xA0\xA0", p.v));
  if (p.type === 'arg') return /*#__PURE__*/React.createElement("span", {
    key: i,
    className: "arg"
  }, p.v);
  if (p.type === 'comment') return /*#__PURE__*/React.createElement("span", {
    key: i,
    className: "comment"
  }, p.v);
  return p.v;
}));
const IncidentCenter = ({
  initialIncident,
  onOpenHost
}) => {
  const [filter, setFilter] = React.useState('all');
  const [selectedId, setSelectedId] = React.useState(initialIncident?.id || INCIDENTS[0].id);
  const [generatedReport, setGeneratedReport] = React.useState(window.__LATEST_AI_REPORT || null);
  React.useEffect(() => {
    const onReport = event => setGeneratedReport(event.detail);
    window.addEventListener('sysmon:ai-report', onReport);
    return () => window.removeEventListener('sysmon:ai-report', onReport);
  }, []);
  const filtered = INCIDENTS.filter(i => filter === 'all' ? true : filter === 'critical' ? i.risk === 'critical' : i.risk === filter);
  const incident = INCIDENTS.find(i => i.id === selectedId) || INCIDENTS[0];
  const plan = REMEDIATION_PLANS.find(p => p.incident === incident.id);
  return /*#__PURE__*/React.createElement("div", {
    className: "page",
    style: {
      maxWidth: 'none',
      padding: '22px 18px 30px'
    }
  }, /*#__PURE__*/React.createElement(PageHeader, {
    title: "\u4E8B\u4EF6\u4E2D\u5FC3 \xB7 AI \u5206\u6790",
    subtitle: "Incident Center \xB7 \u672C\u5730 AI-lite \u89C4\u5219\u63A8\u7406 \xB7 evidence-based",
    actions: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("button", {
      className: "btn btn-ghost"
    }, /*#__PURE__*/React.createElement(Icon, {
      name: "filter",
      size: 13
    }), "\u89C4\u5219\u8BBE\u7F6E"), /*#__PURE__*/React.createElement("button", {
      className: "btn",
      onClick: () => window.sysmonRefreshControlCenterData && window.sysmonRefreshControlCenterData({
        manual: true
      })
    }, /*#__PURE__*/React.createElement(Icon, {
      name: "refresh",
      size: 13
    }), "\u5237\u65B0"), /*#__PURE__*/React.createElement("button", {
      className: "btn btn-primary",
      onClick: () => window.sysmonGenerateAiReport && window.sysmonGenerateAiReport()
    }, /*#__PURE__*/React.createElement(Icon, {
      name: "bolt",
      size: 13
    }), "\u751F\u6210 AI \u62A5\u544A"))
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      marginBottom: 14
    }
  }, /*#__PURE__*/React.createElement(Pipeline, {
    current: 4
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gridTemplateColumns: '340px 1fr 320px',
      gap: 12,
      alignItems: 'start'
    }
  }, /*#__PURE__*/React.createElement("div", {
    className: "card",
    style: {
      position: 'sticky',
      top: 14
    }
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-head"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-title"
  }, "Incidents", /*#__PURE__*/React.createElement("span", {
    className: "count"
  }, filtered.length))), /*#__PURE__*/React.createElement("div", {
    style: {
      padding: '8px 10px',
      display: 'flex',
      gap: 4,
      flexWrap: 'wrap',
      borderBottom: '1px solid var(--border-1)'
    }
  }, ['all', 'critical', 'high', 'medium', 'low'].map(f => /*#__PURE__*/React.createElement("span", {
    key: f,
    className: 'filter-chip' + (filter === f ? ' active' : ''),
    onClick: () => setFilter(f),
    style: {
      padding: '2px 7px',
      fontSize: 10.5
    }
  }, f))), /*#__PURE__*/React.createElement("div", {
    className: "card-body flush",
    style: {
      maxHeight: 720,
      overflowY: 'auto'
    }
  }, filtered.map(inc => /*#__PURE__*/React.createElement("div", {
    key: inc.id,
    className: 'incident-card' + (selectedId === inc.id ? ' sel' : ''),
    onClick: () => setSelectedId(inc.id)
  }, /*#__PURE__*/React.createElement("div", {
    className: "ic-head"
  }, /*#__PURE__*/React.createElement(RiskBadge, {
    level: inc.risk
  }), /*#__PURE__*/React.createElement("span", {
    className: "ic-title",
    style: {
      fontSize: 12
    }
  }, inc.title)), /*#__PURE__*/React.createElement("div", {
    className: "ic-meta",
    style: {
      marginBottom: 0
    }
  }, /*#__PURE__*/React.createElement("span", {
    className: "mono"
  }, inc.id), /*#__PURE__*/React.createElement("span", {
    className: "sep"
  }, "\xB7"), /*#__PURE__*/React.createElement("span", {
    className: "mono"
  }, inc.host), /*#__PURE__*/React.createElement("span", {
    className: "sep"
  }, "\xB7"), /*#__PURE__*/React.createElement("span", null, inc.age)))))), /*#__PURE__*/React.createElement("div", {
    className: "col"
  }, generatedReport && /*#__PURE__*/React.createElement("div", {
    className: "card",
    style: {
      borderColor: 'rgba(167, 139, 250, 0.35)'
    }
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-head"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-title"
  }, "\u751F\u6210\u7684 AI \u62A5\u544A"), /*#__PURE__*/React.createElement("span", {
    className: "card-sub mono"
  }, generatedReport.data?.source || generatedReport.action)), /*#__PURE__*/React.createElement("div", {
    className: "card-body"
  }, /*#__PURE__*/React.createElement("div", {
    className: "grid-2"
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    className: "card-sub"
  }, "Diagnosis"), /*#__PURE__*/React.createElement("div", {
    style: {
      color: 'var(--text-1)',
      marginTop: 5
    }
  }, generatedReport.data?.report?.diagnosis || generatedReport.message)), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    className: "card-sub"
  }, "Root Cause"), /*#__PURE__*/React.createElement("div", {
    style: {
      color: 'var(--text-2)',
      marginTop: 5
    }
  }, generatedReport.data?.report?.root_cause || 'N/A'))), /*#__PURE__*/React.createElement("details", {
    style: {
      marginTop: 10
    }
  }, /*#__PURE__*/React.createElement("summary", {
    className: "card-sub"
  }, "Raw JSON"), /*#__PURE__*/React.createElement("pre", {
    className: "mini-json"
  }, JSON.stringify(generatedReport, null, 2))))), /*#__PURE__*/React.createElement(AIDiagnosisCard, {
    incident: incident
  }), /*#__PURE__*/React.createElement("div", {
    className: "card"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-head"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-title"
  }, "Incident \u65F6\u95F4\u7EBF"), /*#__PURE__*/React.createElement("span", {
    className: "card-sub mono"
  }, "opened \xB7 ", incident.openedAt)), /*#__PURE__*/React.createElement("div", {
    className: "card-body"
  }, /*#__PURE__*/React.createElement("div", {
    className: "timeline"
  }, /*#__PURE__*/React.createElement("div", {
    className: "tl-item crit"
  }, /*#__PURE__*/React.createElement("div", {
    className: "t"
  }, incident.openedAt), /*#__PURE__*/React.createElement("div", {
    className: "title"
  }, "\u89C4\u5219\u89E6\u53D1 \xB7 ", incident.type), /*#__PURE__*/React.createElement("div", {
    className: "desc"
  }, "\u672C\u5730\u89C4\u5219\u5728 controller \u63A8\u7406\u5468\u671F t=8.4s \u5185\u5339\u914D,\u751F\u6210 incident\u3002")), /*#__PURE__*/React.createElement("div", {
    className: "tl-item ai"
  }, /*#__PURE__*/React.createElement("div", {
    className: "t"
  }, incident.openedAt, " +2s"), /*#__PURE__*/React.createElement("div", {
    className: "title"
  }, "AI-lite \u6839\u56E0\u6458\u8981\u751F\u6210"), /*#__PURE__*/React.createElement("div", {
    className: "desc"
  }, incident.rootCause)), /*#__PURE__*/React.createElement("div", {
    className: "tl-item info"
  }, /*#__PURE__*/React.createElement("div", {
    className: "t"
  }, incident.openedAt, " +6s"), /*#__PURE__*/React.createElement("div", {
    className: "title"
  }, "\u5904\u7F6E\u8BA1\u5212\u751F\u6210 \xB7 ", incident.planId), /*#__PURE__*/React.createElement("div", {
    className: "desc"
  }, "allowlist \u5339\u914D\u901A\u8FC7, dry-run \u6A21\u5F0F\u9ED8\u8BA4\u5F00\u542F\u3002")), plan?.status === 'already-executed' && /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("div", {
    className: "tl-item ok"
  }, /*#__PURE__*/React.createElement("div", {
    className: "t"
  }, incident.openedAt, " +18s"), /*#__PURE__*/React.createElement("div", {
    className: "title"
  }, "Dry-run \u5B8C\u6210"), /*#__PURE__*/React.createElement("div", {
    className: "desc"
  }, plan.verification)), /*#__PURE__*/React.createElement("div", {
    className: "tl-item ok"
  }, /*#__PURE__*/React.createElement("div", {
    className: "t"
  }, incident.openedAt, " +24s"), /*#__PURE__*/React.createElement("div", {
    className: "title"
  }, "Verification passed"), /*#__PURE__*/React.createElement("div", {
    className: "desc"
  }, "\u670D\u52A1\u8FDB\u7A0B\u6062\u590D, incident \u81EA\u52A8\u6807\u8BB0\u4E3A recovered (\u5F85\u4EBA\u5DE5\u786E\u8BA4)\u3002"))), plan?.status === 'pending' && /*#__PURE__*/React.createElement("div", {
    className: "tl-item warn"
  }, /*#__PURE__*/React.createElement("div", {
    className: "t"
  }, "now"), /*#__PURE__*/React.createElement("div", {
    className: "title"
  }, "\u7B49\u5F85\u6267\u884C"), /*#__PURE__*/React.createElement("div", {
    className: "desc"
  }, "\u5904\u7F6E\u8BA1\u5212\u5DF2\u751F\u6210, \u5F53\u524D Permission \u4E3A Safe \u2014 \u9700\u8981\u5207\u6362\u5230 Ops \u6A21\u5F0F\u624D\u80FD\u89E6\u53D1 dry-run\u3002"))))), plan && /*#__PURE__*/React.createElement("div", {
    className: "card"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-head"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-title"
  }, "\u5904\u7F6E\u8BA1\u5212 \xB7 ", plan.id), /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      gap: 6
    }
  }, /*#__PURE__*/React.createElement(PermBadge, {
    mode: plan.perm
  }), /*#__PURE__*/React.createElement(DryRunBadge, null))), /*#__PURE__*/React.createElement("div", {
    className: "card-body"
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 12.5,
      color: 'var(--text-2)',
      marginBottom: 10
    }
  }, plan.summary), /*#__PURE__*/React.createElement(CmdPreview, {
    parts: plan.cmd
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      marginTop: 12
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 11,
      color: 'var(--text-3)',
      textTransform: 'uppercase',
      letterSpacing: '0.06em',
      marginBottom: 6
    }
  }, "\u5B89\u5168\u68C0\u67E5 \xB7 safety"), /*#__PURE__*/React.createElement(SafetyChecklist, {
    items: plan.safety
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      marginTop: 12,
      padding: '10px 12px',
      background: 'var(--bg-2)',
      borderRadius: 'var(--r-2)',
      border: '1px solid var(--border-1)'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 10.5,
      color: 'var(--text-3)',
      textTransform: 'uppercase',
      letterSpacing: '0.06em'
    }
  }, "Verification"), /*#__PURE__*/React.createElement("div", {
    className: "mono",
    style: {
      fontSize: 12,
      color: 'var(--text-1)',
      marginTop: 4
    }
  }, plan.verification))))), /*#__PURE__*/React.createElement("div", {
    className: "col",
    style: {
      position: 'sticky',
      top: 14
    }
  }, /*#__PURE__*/React.createElement("div", {
    className: "card"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-head"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-title"
  }, "\u53D7\u5F71\u54CD\u4E3B\u673A"), /*#__PURE__*/React.createElement("span", {
    className: "card-sub"
  }, "1 host")), /*#__PURE__*/React.createElement("div", {
    className: "card-body",
    style: {
      padding: 12
    }
  }, (() => {
    const h = HOSTS.find(x => x.hostname === incident.host);
    if (!h) return null;
    return /*#__PURE__*/React.createElement("div", {
      className: "node-card tone-critical",
      onClick: () => onOpenHost(h),
      style: {
        maxWidth: 'none',
        cursor: 'pointer'
      }
    }, /*#__PURE__*/React.createElement("div", {
      className: "nc-head"
    }, /*#__PURE__*/React.createElement(HostStatusDot, {
      status: h.status,
      risk: h.risk
    }), /*#__PURE__*/React.createElement("span", {
      className: "nc-name"
    }, h.hostname), /*#__PURE__*/React.createElement("span", {
      style: {
        marginLeft: 'auto'
      }
    }, /*#__PURE__*/React.createElement(RiskBadge, {
      level: h.risk
    }))), /*#__PURE__*/React.createElement("div", {
      className: "nc-ip"
    }, h.ip, " \xB7 ", h.roleLabel), /*#__PURE__*/React.createElement(Sparkline, {
      data: h.spark,
      color: "var(--danger)",
      height: 22
    }), /*#__PURE__*/React.createElement("div", {
      className: "nc-meta"
    }, /*#__PURE__*/React.createElement("span", null, "disk ", /*#__PURE__*/React.createElement("span", {
      style: {
        color: '#ff8a80'
      }
    }, h.disk.toFixed(1), "%")), /*#__PURE__*/React.createElement("span", null, "io ", /*#__PURE__*/React.createElement("span", {
      style: {
        color: '#fbcb73'
      }
    }, "84.6%"))));
  })())), /*#__PURE__*/React.createElement("div", {
    className: "card"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-head"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-title"
  }, "\u5EFA\u8BAE\u52A8\u4F5C"), /*#__PURE__*/React.createElement("span", {
    className: "card-sub"
  }, incident.actions.length, " items")), /*#__PURE__*/React.createElement("div", {
    className: "card-body",
    style: {
      padding: 12
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      flexDirection: 'column',
      gap: 6
    }
  }, incident.actions.map((a, i) => /*#__PURE__*/React.createElement("div", {
    key: i,
    className: "row",
    style: {
      gap: 8,
      padding: '6px 8px',
      background: 'var(--bg-2)',
      borderRadius: 4,
      alignItems: 'flex-start'
    }
  }, /*#__PURE__*/React.createElement("span", {
    className: "mono",
    style: {
      fontSize: 10,
      color: 'var(--rust-2)',
      marginTop: 2
    }
  }, String(i + 1).padStart(2, '0')), /*#__PURE__*/React.createElement("span", {
    style: {
      fontSize: 11.5,
      color: 'var(--text-2)',
      lineHeight: 1.5
    }
  }, a)))))), /*#__PURE__*/React.createElement("div", {
    className: "card"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-head"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-title"
  }, "\u5B89\u5168\u8FB9\u754C")), /*#__PURE__*/React.createElement("div", {
    className: "card-body",
    style: {
      padding: 12,
      fontSize: 11.5,
      color: 'var(--text-2)',
      lineHeight: 1.7
    }
  }, /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      gap: 8
    }
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "shield",
    size: 13,
    stroke: "#6ee2a3"
  }), /*#__PURE__*/React.createElement("span", null, "\u7CFB\u7EDF\u4E0D\u4F1A\u76F2\u76EE\u6267\u884C\u771F\u5B9E\u547D\u4EE4")), /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      gap: 8
    }
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "check",
    size: 13,
    stroke: "#6ee2a3"
  }), /*#__PURE__*/React.createElement("span", null, "\u6240\u6709\u6267\u884C\u7ECF\u8FC7 allowlist \u6821\u9A8C")), /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      gap: 8
    }
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "check",
    size: 13,
    stroke: "#6ee2a3"
  }), /*#__PURE__*/React.createElement("span", null, "\u9ED8\u8BA4 dry-run \xB7 \u4E0D\u4EA7\u751F\u5B9E\u9645\u5199\u64CD\u4F5C")), /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      gap: 8
    }
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "check",
    size: 13,
    stroke: "#6ee2a3"
  }), /*#__PURE__*/React.createElement("span", null, "\u6BCF\u4E00\u6B65\u90FD\u5199\u5165 audit log")), /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      gap: 8
    }
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "check",
    size: 13,
    stroke: "#6ee2a3"
  }), /*#__PURE__*/React.createElement("span", null, "\u771F\u5B9E\u6267\u884C\u4E0D\u5728\u672C\u6B21 Demo \u66B4\u9732\u8303\u56F4\u5185")))))));
};
window.IncidentCenter = IncidentCenter;
window.Pipeline = Pipeline;
window.SafetyChecklist = SafetyChecklist;
window.CmdPreview = CmdPreview;

/* ===== page-remediation.jsx ===== */
// Remediation page

const Remediation = ({
  onOpenIncident
}) => {
  const [result, setResult] = React.useState(null);
  const [fixture, setFixture] = React.useState('high_disk_event');
  const [loading, setLoading] = React.useState(false);
  const runDryRun = async () => {
    setLoading(true);
    try {
      const data = await window.apiPost('/api/demo/remediate-dry-run', {
        fixture
      });
      setResult(data);
      window.showToast && window.showToast('Remediation dry-run 完成', 'success');
    } catch (err) {
      setResult({
        ok: false,
        error: String(err.message || err)
      });
      window.showToast && window.showToast(`Dry-run 失败: ${err.message || err}`, 'error');
    } finally {
      setLoading(false);
    }
  };
  return /*#__PURE__*/React.createElement("div", {
    className: "page"
  }, /*#__PURE__*/React.createElement(PageHeader, {
    title: "\u5904\u7F6E\u5EFA\u8BAE",
    subtitle: "Remediation \xB7 AI-lite \u751F\u6210 \xB7 \u9ED8\u8BA4 dry-run only",
    actions: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("span", {
      className: "permission-badge pm-safe"
    }, /*#__PURE__*/React.createElement(Icon, {
      name: "shield",
      size: 11
    }), "\u5F53\u524D Permission \xB7 Safe"), /*#__PURE__*/React.createElement("button", {
      className: "btn"
    }, /*#__PURE__*/React.createElement(Icon, {
      name: "filter",
      size: 13
    }), "\u7B56\u7565"))
  }), /*#__PURE__*/React.createElement("div", {
    className: "card",
    style: {
      marginBottom: 14,
      borderColor: 'rgba(167, 139, 250, 0.28)'
    }
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-head"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-title"
  }, "Dry-run \u9A8C\u8BC1"), /*#__PURE__*/React.createElement("span", {
    className: "card-sub"
  }, "\u8C03\u7528 /api/demo/remediate-dry-run \xB7 executed=false")), /*#__PURE__*/React.createElement("div", {
    className: "card-body"
  }, /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      gap: 8,
      marginBottom: 10
    }
  }, /*#__PURE__*/React.createElement("select", {
    className: "demo-select",
    style: {
      maxWidth: 260
    },
    value: fixture,
    onChange: e => setFixture(e.target.value)
  }, /*#__PURE__*/React.createElement("option", {
    value: "high_disk_event"
  }, "high_disk_event"), /*#__PURE__*/React.createElement("option", {
    value: "process_down_event"
  }, "process_down_event"), /*#__PURE__*/React.createElement("option", {
    value: "custom_failed_event"
  }, "custom_failed_event")), /*#__PURE__*/React.createElement("button", {
    className: "btn btn-primary",
    disabled: loading,
    onClick: runDryRun
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "play",
    size: 11
  }), loading ? 'Running...' : 'Run Remediation Dry-run')), result && /*#__PURE__*/React.createElement("pre", {
    className: "mini-json"
  }, JSON.stringify(result, null, 2)))), /*#__PURE__*/React.createElement("div", {
    className: "summary-grid",
    style: {
      gridTemplateColumns: 'repeat(5, 1fr)'
    }
  }, /*#__PURE__*/React.createElement(SummaryCard, {
    label: "\u5F85\u5904\u7F6E",
    sub: "pending",
    value: REMEDIATION_PLANS.filter(p => p.status === 'pending').length,
    tone: "warn"
  }), /*#__PURE__*/React.createElement(SummaryCard, {
    label: "\u5DF2 Dry-run",
    sub: "executed",
    value: REMEDIATION_PLANS.filter(p => p.status === 'already-executed').length,
    tone: "good"
  }), /*#__PURE__*/React.createElement(SummaryCard, {
    label: "Allowlist \u547D\u4E2D",
    sub: "ratio",
    value: "100%",
    tone: "good"
  }), /*#__PURE__*/React.createElement(SummaryCard, {
    label: "\u62D2\u7EDD\u4EFB\u52A1",
    sub: "rejected 24h",
    value: "1",
    tone: "critical"
  }), /*#__PURE__*/React.createElement(SummaryCard, {
    label: "\u81EA\u52A8\u6267\u884C",
    sub: "auto \xB7 24h",
    value: "0",
    delta: "\u5168\u90E8 dry-run"
  })), /*#__PURE__*/React.createElement("div", {
    className: "col"
  }, REMEDIATION_PLANS.map(plan => {
    const inc = INCIDENTS.find(i => i.id === plan.incident);
    return /*#__PURE__*/React.createElement("div", {
      key: plan.id,
      className: "card"
    }, /*#__PURE__*/React.createElement("div", {
      className: "card-head"
    }, /*#__PURE__*/React.createElement("div", {
      className: "card-title"
    }, /*#__PURE__*/React.createElement(RiskBadge, {
      level: plan.risk
    }), /*#__PURE__*/React.createElement("span", null, plan.title), /*#__PURE__*/React.createElement("span", {
      className: "card-sub mono",
      style: {
        fontWeight: 400
      }
    }, plan.id)), /*#__PURE__*/React.createElement("div", {
      className: "row",
      style: {
        gap: 6
      }
    }, /*#__PURE__*/React.createElement(PermBadge, {
      mode: plan.perm
    }), /*#__PURE__*/React.createElement(DryRunBadge, null), plan.status === 'already-executed' && /*#__PURE__*/React.createElement("span", {
      className: "risk risk-low"
    }, /*#__PURE__*/React.createElement(Icon, {
      name: "check",
      size: 9
    }), "\xA0\u5DF2\u6267\u884C"), plan.status === 'pending' && /*#__PURE__*/React.createElement("span", {
      className: "risk risk-medium"
    }, "\u7B49\u5F85"))), /*#__PURE__*/React.createElement("div", {
      className: "card-body"
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        display: 'grid',
        gridTemplateColumns: '1.6fr 1fr',
        gap: 18
      }
    }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
      className: "row",
      style: {
        gap: 16,
        marginBottom: 12,
        alignItems: 'flex-start'
      }
    }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
      style: {
        fontSize: 10.5,
        color: 'var(--text-3)',
        textTransform: 'uppercase',
        letterSpacing: '0.06em'
      }
    }, "\u89E6\u53D1\u4E8B\u4EF6"), /*#__PURE__*/React.createElement("div", {
      className: "mono",
      style: {
        fontSize: 12.5,
        color: 'var(--rust-2)',
        marginTop: 4,
        cursor: 'pointer'
      },
      onClick: () => onOpenIncident && inc && onOpenIncident(inc)
    }, inc?.id, " \xB7 ", inc?.title.slice(0, 30), "\u2026")), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
      style: {
        fontSize: 10.5,
        color: 'var(--text-3)',
        textTransform: 'uppercase',
        letterSpacing: '0.06em'
      }
    }, "\u76EE\u6807\u4E3B\u673A"), /*#__PURE__*/React.createElement("div", {
      className: "mono",
      style: {
        fontSize: 12.5,
        color: 'var(--text-1)',
        marginTop: 4
      }
    }, plan.host)), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
      style: {
        fontSize: 10.5,
        color: 'var(--text-3)',
        textTransform: 'uppercase',
        letterSpacing: '0.06em'
      }
    }, "\u52A8\u4F5C"), /*#__PURE__*/React.createElement("div", {
      className: "mono",
      style: {
        fontSize: 12.5,
        color: 'var(--text-1)',
        marginTop: 4
      }
    }, plan.action)), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
      style: {
        fontSize: 10.5,
        color: 'var(--text-3)',
        textTransform: 'uppercase',
        letterSpacing: '0.06em'
      }
    }, "\u81EA\u52A8\u6267\u884C"), /*#__PURE__*/React.createElement("div", {
      className: "mono",
      style: {
        fontSize: 12.5,
        color: '#ff9d96',
        marginTop: 4
      }
    }, "\u7981\u6B62 \xB7 \u4EC5 dry-run"))), /*#__PURE__*/React.createElement("div", {
      style: {
        fontSize: 12.5,
        color: 'var(--text-2)',
        lineHeight: 1.6,
        marginBottom: 10
      }
    }, plan.summary), /*#__PURE__*/React.createElement(CmdPreview, {
      parts: plan.cmd
    }), /*#__PURE__*/React.createElement("div", {
      style: {
        marginTop: 10,
        padding: '8px 10px',
        background: 'var(--bg-2)',
        borderRadius: 'var(--r-2)',
        border: '1px solid var(--border-1)'
      }
    }, /*#__PURE__*/React.createElement("div", {
      className: "row",
      style: {
        justifyContent: 'space-between'
      }
    }, /*#__PURE__*/React.createElement("span", {
      style: {
        fontSize: 10.5,
        color: 'var(--text-3)',
        textTransform: 'uppercase',
        letterSpacing: '0.06em'
      }
    }, "Verification"), plan.status === 'already-executed' && plan.execStatus === 'success' && /*#__PURE__*/React.createElement("span", {
      className: "row",
      style: {
        gap: 4,
        fontSize: 11,
        color: '#6ee2a3'
      }
    }, /*#__PURE__*/React.createElement(Icon, {
      name: "check",
      size: 11
    }), "verified \xB7 recovered")), /*#__PURE__*/React.createElement("div", {
      className: "mono",
      style: {
        fontSize: 12,
        color: 'var(--text-1)',
        marginTop: 4
      }
    }, plan.verification))), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
      style: {
        fontSize: 11,
        color: 'var(--text-3)',
        textTransform: 'uppercase',
        letterSpacing: '0.06em',
        marginBottom: 8
      }
    }, "\u5B89\u5168\u68C0\u67E5\u6E05\u5355"), /*#__PURE__*/React.createElement(SafetyChecklist, {
      items: plan.safety
    }), /*#__PURE__*/React.createElement("div", {
      className: "row",
      style: {
        marginTop: 14,
        gap: 8,
        justifyContent: 'flex-end'
      }
    }, /*#__PURE__*/React.createElement("button", {
      className: "btn btn-ghost"
    }, "\u67E5\u770B incident"), plan.status === 'pending' ? /*#__PURE__*/React.createElement("button", {
      className: "btn btn-primary"
    }, /*#__PURE__*/React.createElement(Icon, {
      name: "play",
      size: 11
    }), "\u6267\u884C Dry-run") : /*#__PURE__*/React.createElement("button", {
      className: "btn"
    }, /*#__PURE__*/React.createElement(Icon, {
      name: "eye",
      size: 11
    }), "\u67E5\u770B\u7ED3\u679C"))))));
  })));
};
window.Remediation = Remediation;

/* ===== page-tasks.jsx ===== */
// Tasks / Remote Operations page

const TaskStatusBadge = ({
  status
}) => {
  const map = {
    pending: {
      cls: 'medium',
      label: 'Pending',
      icon: null
    },
    running: {
      cls: 'info',
      label: 'Running',
      icon: null
    },
    success: {
      cls: 'low',
      label: 'Success',
      icon: 'check'
    },
    failed: {
      cls: 'critical',
      label: 'Failed',
      icon: 'x'
    },
    rejected: {
      cls: 'high',
      label: 'Rejected',
      icon: 'shield'
    }
  };
  const m = map[status] || map.pending;
  return /*#__PURE__*/React.createElement("span", {
    className: `risk risk-${m.cls}`
  }, m.icon && /*#__PURE__*/React.createElement(Icon, {
    name: m.icon,
    size: 9
  }), "\xA0", m.label);
};
const TaskStatCard = ({
  label,
  value,
  tone,
  sub
}) => /*#__PURE__*/React.createElement("div", {
  className: 'summary-card' + (tone ? ' tone-' + tone : ''),
  style: {
    padding: '12px 14px'
  }
}, /*#__PURE__*/React.createElement("div", {
  className: "label",
  style: {
    textTransform: 'uppercase'
  }
}, label), /*#__PURE__*/React.createElement("div", {
  className: "value",
  style: {
    fontSize: 22
  }
}, value), sub && /*#__PURE__*/React.createElement("div", {
  className: "delta"
}, sub));
const Tasks = () => {
  const [selectedTask, setSelectedTask] = React.useState(null);
  const [filter, setFilter] = React.useState('all');
  const tasks = TASKS.filter(t => filter === 'all' ? true : t.status === filter);
  const stats = {
    pending: TASKS.filter(t => t.status === 'pending').length,
    running: TASKS.filter(t => t.status === 'running').length,
    success: TASKS.filter(t => t.status === 'success').length,
    failed: TASKS.filter(t => t.status === 'failed').length,
    rejected: TASKS.filter(t => t.status === 'rejected').length
  };
  return /*#__PURE__*/React.createElement("div", {
    className: "page"
  }, /*#__PURE__*/React.createElement(PageHeader, {
    title: "\u8FDC\u7A0B\u4EFB\u52A1",
    subtitle: "Tasks \xB7 Controller \u2192 Agents \xB7 \u9ED8\u8BA4 dry-run \xB7 allowlist guarded",
    actions: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("span", {
      className: "permission-badge pm-safe"
    }, /*#__PURE__*/React.createElement(Icon, {
      name: "shield",
      size: 11
    }), "Safe"), /*#__PURE__*/React.createElement("button", {
      className: "btn btn-ghost"
    }, /*#__PURE__*/React.createElement(Icon, {
      name: "filter",
      size: 13
    }), "\u7B5B\u9009"), /*#__PURE__*/React.createElement("button", {
      className: "btn",
      onClick: () => window.sysmonRefreshControlCenterData && window.sysmonRefreshControlCenterData({
        manual: true
      })
    }, /*#__PURE__*/React.createElement(Icon, {
      name: "refresh",
      size: 13
    }), "\u5237\u65B0"))
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gridTemplateColumns: 'repeat(5, 1fr)',
      gap: 10,
      marginBottom: 14
    }
  }, /*#__PURE__*/React.createElement(TaskStatCard, {
    label: "Pending",
    value: stats.pending,
    tone: "warn"
  }), /*#__PURE__*/React.createElement(TaskStatCard, {
    label: "Running",
    value: stats.running,
    sub: "\u5B9E\u65F6\u6267\u884C\u4E2D"
  }), /*#__PURE__*/React.createElement(TaskStatCard, {
    label: "Success",
    value: stats.success,
    tone: "good",
    sub: "24h"
  }), /*#__PURE__*/React.createElement(TaskStatCard, {
    label: "Failed",
    value: stats.failed,
    tone: "critical"
  }), /*#__PURE__*/React.createElement(TaskStatCard, {
    label: "Rejected",
    value: stats.rejected,
    tone: "critical",
    sub: "policy / allowlist"
  })), /*#__PURE__*/React.createElement("div", {
    className: "filter-bar"
  }, /*#__PURE__*/React.createElement("span", {
    className: "card-sub mono",
    style: {
      marginRight: 6
    }
  }, "STATUS"), ['all', 'pending', 'success', 'failed', 'rejected'].map(f => /*#__PURE__*/React.createElement("span", {
    key: f,
    className: 'filter-chip' + (filter === f ? ' active' : ''),
    onClick: () => setFilter(f)
  }, f)), /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1
    }
  }), /*#__PURE__*/React.createElement("span", {
    className: "card-sub mono"
  }, tasks.length, " of ", TASKS.length, " tasks")), /*#__PURE__*/React.createElement("div", {
    className: "card"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-body flush"
  }, /*#__PURE__*/React.createElement("table", {
    className: "dt"
  }, /*#__PURE__*/React.createElement("thead", null, /*#__PURE__*/React.createElement("tr", null, /*#__PURE__*/React.createElement("th", {
    style: {
      width: 100
    }
  }, "Task ID"), /*#__PURE__*/React.createElement("th", {
    style: {
      width: 130
    }
  }, "\u4E3B\u673A"), /*#__PURE__*/React.createElement("th", null, "\u52A8\u4F5C"), /*#__PURE__*/React.createElement("th", {
    style: {
      width: 100
    }
  }, "Executor"), /*#__PURE__*/React.createElement("th", {
    style: {
      width: 90
    }
  }, "Permission"), /*#__PURE__*/React.createElement("th", {
    style: {
      width: 80
    }
  }, "Mode"), /*#__PURE__*/React.createElement("th", {
    style: {
      width: 100
    }
  }, "\u72B6\u6001"), /*#__PURE__*/React.createElement("th", {
    style: {
      width: 100
    }
  }, "\u521B\u5EFA\u65F6\u95F4"), /*#__PURE__*/React.createElement("th", {
    style: {
      width: 80
    }
  }, "\u8017\u65F6"), /*#__PURE__*/React.createElement("th", {
    style: {
      width: 100
    }
  }, "Audit"))), /*#__PURE__*/React.createElement("tbody", null, tasks.map(t => /*#__PURE__*/React.createElement("tr", {
    key: t.id,
    className: selectedTask?.id === t.id ? 'sel' : '',
    onClick: () => setSelectedTask(t)
  }, /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement("span", {
    className: "mono",
    style: {
      color: 'var(--rust-2)'
    }
  }, t.id)), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement("span", {
    className: "mono"
  }, t.host)), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement("span", {
    className: "mono",
    style: {
      fontSize: 11.5,
      color: 'var(--text-2)'
    }
  }, t.type)), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement("span", {
    className: t.executor === 'auto-remediation' ? 'mono' : 'mono',
    style: {
      color: t.executor === 'auto-remediation' ? '#c4b5fd' : 'var(--text-2)',
      fontSize: 11.5
    }
  }, t.executor)), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement(PermBadge, {
    mode: t.perm
  })), /*#__PURE__*/React.createElement("td", null, t.dryrun ? /*#__PURE__*/React.createElement(DryRunBadge, null) : /*#__PURE__*/React.createElement("span", {
    className: "risk risk-critical"
  }, "BLOCKED")), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement(TaskStatusBadge, {
    status: t.status
  })), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement("span", {
    className: "mono muted"
  }, t.created)), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement("span", {
    className: "mono"
  }, t.durMs != null ? `${t.durMs}ms` : '—')), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement("span", {
    className: "mono muted",
    style: {
      fontSize: 11
    }
  }, t.audit)))))))), /*#__PURE__*/React.createElement(Drawer, {
    open: !!selectedTask,
    onClose: () => setSelectedTask(null),
    title: selectedTask ? /*#__PURE__*/React.createElement("span", {
      className: "row",
      style: {
        gap: 8
      }
    }, /*#__PURE__*/React.createElement("span", {
      className: "mono"
    }, selectedTask.id), /*#__PURE__*/React.createElement(TaskStatusBadge, {
      status: selectedTask.status
    })) : '',
    subtitle: selectedTask ? `${selectedTask.type} · ${selectedTask.host} · created ${selectedTask.created}` : ''
  }, selectedTask && /*#__PURE__*/React.createElement(TaskDetail, {
    task: selectedTask
  })));
};
const TaskDetail = ({
  task
}) => {
  const stdout = task.status === 'success' ? `[sysmon-agent v0.9.4]
[12:18:02.118] ${task.type} starting (dry-run)
[12:18:02.142] allowlist: matched (rule rust-sysmonitor-*)
[12:18:02.156] target host=${task.host} reachable
[12:18:02.182] performing simulation...
[12:18:02.412] DRY-RUN OK
  - 0 files would be removed
  - 0 services would be restarted
  - 1 candidate identified for review
[12:18:02.530] task completed, audit=${task.audit}` : task.status === 'rejected' ? '' : task.status === 'failed' ? `[sysmon-agent v0.9.4]
[10:55:32.502] ${task.type} starting (dry-run)
[10:55:32.518] allowlist: matched
[10:55:32.580] connecting to host=${task.host}...
[10:57:14.802] ERROR: agent unreachable (timeout after 90s)
[10:57:14.802] task aborted` : '';
  return /*#__PURE__*/React.createElement("div", {
    className: "col"
  }, /*#__PURE__*/React.createElement("div", {
    className: "grid-2"
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 10.5,
      color: 'var(--text-3)',
      textTransform: 'uppercase',
      letterSpacing: '0.06em'
    }
  }, "Permission"), /*#__PURE__*/React.createElement("div", {
    style: {
      marginTop: 6
    }
  }, /*#__PURE__*/React.createElement(PermBadge, {
    mode: task.perm
  }))), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 10.5,
      color: 'var(--text-3)',
      textTransform: 'uppercase',
      letterSpacing: '0.06em'
    }
  }, "Mode"), /*#__PURE__*/React.createElement("div", {
    style: {
      marginTop: 6
    }
  }, task.dryrun ? /*#__PURE__*/React.createElement(DryRunBadge, null) : /*#__PURE__*/React.createElement("span", {
    className: "risk risk-critical"
  }, "BLOCKED"))), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 10.5,
      color: 'var(--text-3)',
      textTransform: 'uppercase',
      letterSpacing: '0.06em'
    }
  }, "Executor"), /*#__PURE__*/React.createElement("div", {
    className: "mono",
    style: {
      marginTop: 6,
      color: task.executor === 'auto-remediation' ? '#c4b5fd' : 'var(--text-1)'
    }
  }, task.executor)), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 10.5,
      color: 'var(--text-3)',
      textTransform: 'uppercase',
      letterSpacing: '0.06em'
    }
  }, "Audit ID"), /*#__PURE__*/React.createElement("div", {
    className: "mono",
    style: {
      marginTop: 6,
      color: 'var(--rust-2)'
    }
  }, task.audit))), /*#__PURE__*/React.createElement("div", {
    className: "hr"
  }), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    className: "card-sub",
    style: {
      marginBottom: 6,
      color: 'var(--text-3)'
    }
  }, "\u547D\u4EE4\u9884\u89C8"), /*#__PURE__*/React.createElement(CmdPreview, {
    parts: [{
      type: 'prompt',
      v: '$'
    }, {
      type: 'cmd',
      v: `sysmon-agent ${task.type.replace('.', ' ')}`
    }, {
      type: 'flag',
      v: `--host ${task.host}`
    }, ...(task.dryrun ? [{
      type: 'flag',
      v: '--dry-run'
    }] : []), {
      type: 'flag',
      v: `--audit ${task.audit}`
    }]
  })), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    className: "card-sub",
    style: {
      marginBottom: 6,
      color: 'var(--text-3)'
    }
  }, "\u5B89\u5168\u68C0\u67E5"), /*#__PURE__*/React.createElement(SafetyChecklist, {
    items: task.status === 'rejected' ? [{
      ok: false,
      label: '任意命令输入被禁用 · 不在固定安全动作 allowlist 内'
    }, {
      ok: false,
      label: 'Permission Mode 不足 (要求 ops, 当前 safe)'
    }, {
      ok: true,
      label: '已写入 audit log · ' + task.audit
    }] : task.status === 'failed' ? [{
      ok: true,
      label: 'allowlist matched · 任务策略校验通过'
    }, {
      ok: true,
      label: 'dry-run mode active'
    }, {
      ok: false,
      label: 'agent timeout · 任务执行未完成'
    }] : [{
      ok: true,
      label: 'allowlist matched · ' + task.type
    }, {
      ok: true,
      label: 'dry-run mode active · 无真实写操作'
    }, {
      ok: true,
      label: '审计记录已写入 ' + task.audit
    }, {
      ok: true,
      label: '冷却窗口内未触发重复执行'
    }]
  })), task.reason && /*#__PURE__*/React.createElement("div", {
    className: "card",
    style: {
      borderColor: 'rgba(240, 71, 61, 0.25)'
    }
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-body compact"
  }, /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      gap: 8,
      alignItems: 'flex-start'
    }
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "warn",
    size: 14,
    stroke: "#ff8a80"
  }), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 12,
      color: '#ff8a80',
      fontWeight: 500
    }
  }, "Policy reason"), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 12,
      color: 'var(--text-2)',
      marginTop: 4
    }
  }, task.reason))))), stdout && /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    className: "card-sub",
    style: {
      marginBottom: 6,
      color: 'var(--text-3)'
    }
  }, "stdout"), /*#__PURE__*/React.createElement("div", {
    className: "cmd-preview",
    style: {
      fontSize: 11,
      lineHeight: 1.6,
      whiteSpace: 'pre-wrap'
    }
  }, stdout)), /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      justifyContent: 'space-between',
      paddingTop: 6
    }
  }, /*#__PURE__*/React.createElement("span", {
    className: "row",
    style: {
      gap: 6
    }
  }, /*#__PURE__*/React.createElement("span", {
    className: "card-sub mono"
  }, "exit code"), /*#__PURE__*/React.createElement("span", {
    className: "mono",
    style: {
      color: task.status === 'success' ? '#6ee2a3' : task.status === 'failed' ? '#ff8a80' : 'var(--text-3)'
    }
  }, task.status === 'success' ? '0' : task.status === 'failed' ? '124 (timeout)' : task.status === 'rejected' ? 'n/a' : 'pending')), /*#__PURE__*/React.createElement("span", {
    className: "row",
    style: {
      gap: 6
    }
  }, /*#__PURE__*/React.createElement("button", {
    className: "btn btn-ghost"
  }, "\u67E5\u770B audit"), /*#__PURE__*/React.createElement("button", {
    className: "btn"
  }, "\u590D\u5236 task"))));
};
window.Tasks = Tasks;
window.TaskDetail = TaskDetail;
window.TaskStatusBadge = TaskStatusBadge;

/* ===== page-audit.jsx ===== */
// Audit Logs page

const AuditLogs = () => {
  const [filters, setFilters] = React.useState({
    actor: 'all',
    allowed: 'all',
    perm: 'all'
  });
  const filtered = AUDIT_LOGS.filter(l => {
    if (filters.actor !== 'all' && l.actor !== filters.actor) return false;
    if (filters.allowed === 'allowed' && !l.allowed) return false;
    if (filters.allowed === 'rejected' && l.allowed) return false;
    if (filters.perm !== 'all' && l.perm !== filters.perm) return false;
    return true;
  });
  return /*#__PURE__*/React.createElement("div", {
    className: "page"
  }, /*#__PURE__*/React.createElement(PageHeader, {
    title: "\u5BA1\u8BA1\u65E5\u5FD7",
    subtitle: "Audit Logs \xB7 \u4E0D\u53EF\u7BE1\u6539 \xB7 \u6BCF\u6B21\u6267\u884C / \u62D2\u7EDD\u90FD\u4F1A\u8BB0\u5F55",
    actions: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("button", {
      className: "btn btn-ghost"
    }, /*#__PURE__*/React.createElement(Icon, {
      name: "filter",
      size: 13
    }), "\u9AD8\u7EA7\u7B5B\u9009"), /*#__PURE__*/React.createElement("button", {
      className: "btn",
      onClick: () => window.sysmonRefreshControlCenterData && window.sysmonRefreshControlCenterData({
        manual: true
      })
    }, /*#__PURE__*/React.createElement(Icon, {
      name: "refresh",
      size: 13
    }), "\u5237\u65B0"), /*#__PURE__*/React.createElement("button", {
      className: "btn"
    }, /*#__PURE__*/React.createElement(Icon, {
      name: "arrowDown",
      size: 13
    }), "\u5BFC\u51FA CSV"))
  }), /*#__PURE__*/React.createElement("div", {
    className: "summary-grid",
    style: {
      gridTemplateColumns: 'repeat(5, 1fr)'
    }
  }, /*#__PURE__*/React.createElement(SummaryCard, {
    label: "\u4ECA\u65E5\u8BB0\u5F55",
    sub: "entries",
    value: AUDIT_LOGS.length
  }), /*#__PURE__*/React.createElement(SummaryCard, {
    label: "Allowed",
    sub: "ok",
    value: AUDIT_LOGS.filter(l => l.allowed).length,
    tone: "good"
  }), /*#__PURE__*/React.createElement(SummaryCard, {
    label: "Rejected",
    sub: "blocked",
    value: AUDIT_LOGS.filter(l => !l.allowed).length,
    tone: "critical"
  }), /*#__PURE__*/React.createElement(SummaryCard, {
    label: "Dry-run",
    sub: "no side-effect",
    value: AUDIT_LOGS.filter(l => l.dryrun).length,
    tone: "accent"
  }), /*#__PURE__*/React.createElement(SummaryCard, {
    label: "\u81EA\u52A8 actor",
    sub: "auto-remediation",
    value: AUDIT_LOGS.filter(l => l.actor === 'auto-remediation').length
  })), /*#__PURE__*/React.createElement("div", {
    className: "filter-bar"
  }, /*#__PURE__*/React.createElement("span", {
    className: "card-sub mono",
    style: {
      marginRight: 6
    }
  }, "ACTOR"), ['all', 'sre@hbo', 'auto-remediation', 'system'].map(f => /*#__PURE__*/React.createElement("span", {
    key: f,
    className: 'filter-chip' + (filters.actor === f ? ' active' : ''),
    onClick: () => setFilters({
      ...filters,
      actor: f
    })
  }, f)), /*#__PURE__*/React.createElement("div", {
    style: {
      width: 1,
      height: 18,
      background: 'var(--border-2)',
      margin: '0 4px'
    }
  }), /*#__PURE__*/React.createElement("span", {
    className: "card-sub mono",
    style: {
      marginRight: 6
    }
  }, "OUTCOME"), ['all', 'allowed', 'rejected'].map(f => /*#__PURE__*/React.createElement("span", {
    key: f,
    className: 'filter-chip' + (filters.allowed === f ? ' active' : ''),
    onClick: () => setFilters({
      ...filters,
      allowed: f
    })
  }, f)), /*#__PURE__*/React.createElement("div", {
    style: {
      width: 1,
      height: 18,
      background: 'var(--border-2)',
      margin: '0 4px'
    }
  }), /*#__PURE__*/React.createElement("span", {
    className: "card-sub mono",
    style: {
      marginRight: 6
    }
  }, "PERM"), [{
    id: 'all',
    label: 'all'
  }, {
    id: 'safe',
    label: 'safe'
  }, {
    id: 'ops',
    label: 'ops'
  }, {
    id: 'danger',
    label: 'blocked'
  }].map(f => /*#__PURE__*/React.createElement("span", {
    key: f.id,
    className: 'filter-chip' + (filters.perm === f.id ? ' active' : ''),
    onClick: () => setFilters({
      ...filters,
      perm: f.id
    })
  }, f.label)), /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1
    }
  }), /*#__PURE__*/React.createElement("span", {
    className: "card-sub mono"
  }, filtered.length, " entries")), /*#__PURE__*/React.createElement("div", {
    className: "card"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-body flush"
  }, /*#__PURE__*/React.createElement("table", {
    className: "dt"
  }, /*#__PURE__*/React.createElement("thead", null, /*#__PURE__*/React.createElement("tr", null, /*#__PURE__*/React.createElement("th", {
    style: {
      width: 86
    }
  }, "Time"), /*#__PURE__*/React.createElement("th", {
    style: {
      width: 120
    }
  }, "Audit ID"), /*#__PURE__*/React.createElement("th", {
    style: {
      width: 140
    }
  }, "Actor"), /*#__PURE__*/React.createElement("th", {
    style: {
      width: 130
    }
  }, "Host"), /*#__PURE__*/React.createElement("th", null, "Action"), /*#__PURE__*/React.createElement("th", {
    style: {
      width: 90
    }
  }, "Permission"), /*#__PURE__*/React.createElement("th", {
    style: {
      width: 80
    }
  }, "Mode"), /*#__PURE__*/React.createElement("th", {
    style: {
      width: 100
    }
  }, "Outcome"), /*#__PURE__*/React.createElement("th", {
    style: {
      width: 340
    }
  }, "Reason"))), /*#__PURE__*/React.createElement("tbody", null, filtered.map(l => /*#__PURE__*/React.createElement("tr", {
    key: l.id
  }, /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement("span", {
    className: "mono muted"
  }, l.ts)), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement("span", {
    className: "mono",
    style: {
      color: 'var(--rust-2)'
    }
  }, l.id)), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement("span", {
    className: "mono",
    style: {
      color: l.actor === 'auto-remediation' ? '#c4b5fd' : l.actor === 'system' ? '#7dd3fc' : 'var(--text-1)'
    }
  }, l.actor)), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement("span", {
    className: "mono"
  }, l.host)), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement("span", {
    className: "mono",
    style: {
      fontSize: 11.5,
      color: 'var(--text-2)'
    }
  }, l.action)), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement(PermBadge, {
    mode: l.perm
  })), /*#__PURE__*/React.createElement("td", null, l.dryrun ? /*#__PURE__*/React.createElement(DryRunBadge, null) : /*#__PURE__*/React.createElement("span", {
    className: "role-badge",
    style: {
      color: 'var(--text-3)'
    }
  }, "real")), /*#__PURE__*/React.createElement("td", null, l.allowed ? /*#__PURE__*/React.createElement("span", {
    className: "risk risk-low"
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "check",
    size: 9
  }), "\xA0Allowed") : /*#__PURE__*/React.createElement("span", {
    className: "risk risk-critical"
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "x",
    size: 9
  }), "\xA0Rejected")), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement("span", {
    style: {
      fontSize: 11.5,
      color: l.allowed ? 'var(--text-3)' : '#ff9d96'
    }
  }, l.reason)))))))));
};
window.AuditLogs = AuditLogs;

/* ===== page-metrics.jsx ===== */
// Metrics — simpler page with key fleet charts

const Metrics = () => {
  const events = window.__CONTROL_CENTER_EVENTS || [];
  const eventMetric = (event, names) => {
    const metric = (event.event?.metrics || []).find(item => names.includes(item.name));
    return metric && Number.isFinite(Number(metric.value)) ? Number(metric.value) : null;
  };
  const labelTime = timestamp => timestamp ? new Date(timestamp * 1000).toLocaleTimeString('zh-CN', {
    hour12: false
  }) : 'unknown';
  const metricTimeline = (names, key = 'value') => events.slice().reverse().map(event => ({
    t: labelTime(event.timestamp),
    [key]: eventMetric(event, names)
  })).filter(point => point[key] !== null).slice(-36);
  const cpuTimeline = metricTimeline(['cpu.usage']);
  const memTimeline = metricTimeline(['memory.usage']);
  const ioTimeline = events.slice().reverse().map(event => ({
    t: labelTime(event.timestamp),
    busy: eventMetric(event, ['iodelay.busy_percent']),
    await: eventMetric(event, ['iodelay.await_approx_ms'])
  })).filter(point => point.busy !== null || point.await !== null).map(point => ({
    ...point,
    busy: point.busy || 0,
    await: point.await || 0
  })).slice(-36);
  const eventBuckets = events.slice().reverse().reduce((acc, event) => {
    const key = labelTime(event.timestamp);
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
  const eventsTimeline = Object.entries(eventBuckets).map(([t, count]) => ({
    t,
    events: count
  })).slice(-36);
  return /*#__PURE__*/React.createElement("div", {
    className: "page"
  }, /*#__PURE__*/React.createElement(PageHeader, {
    title: "\u6307\u6807\u76D1\u63A7",
    subtitle: `Metrics · live event snapshots · ${window.__CONTROL_CENTER_DATA_SOURCE || 'connecting'}`,
    actions: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("div", {
      className: "row",
      style: {
        background: 'var(--bg-2)',
        border: '1px solid var(--border-2)',
        borderRadius: 'var(--r-2)',
        padding: 2
      }
    }, ['1h', '6h', '24h', '7d'].map((t, i) => /*#__PURE__*/React.createElement("span", {
      key: t,
      style: {
        padding: '4px 10px',
        fontSize: 11.5,
        borderRadius: 4,
        background: t === '24h' ? 'var(--bg-3)' : 'transparent',
        color: t === '24h' ? 'var(--text-1)' : 'var(--text-3)',
        cursor: 'pointer',
        fontFamily: 'var(--font-mono)'
      }
    }, t))), /*#__PURE__*/React.createElement("button", {
      className: "btn",
      onClick: () => window.sysmonRefreshControlCenterData && window.sysmonRefreshControlCenterData({
        manual: true
      })
    }, /*#__PURE__*/React.createElement(Icon, {
      name: "refresh",
      size: 13
    }), "\u5237\u65B0"))
  }), /*#__PURE__*/React.createElement("div", {
    className: "grid-2",
    style: {
      marginBottom: 14
    }
  }, /*#__PURE__*/React.createElement("div", {
    className: "card"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-head"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-title"
  }, "CPU \u4F7F\u7528\u7387", /*#__PURE__*/React.createElement("span", {
    className: "count"
  }, "fleet avg / p95 / p99")), /*#__PURE__*/React.createElement("span", {
    className: "card-sub"
  }, "last 24h")), /*#__PURE__*/React.createElement("div", {
    className: "card-body"
  }, cpuTimeline.length ? /*#__PURE__*/React.createElement(LineChart, {
    data: cpuTimeline,
    series: [{
      key: 'value',
      color: 'var(--info)',
      fill: true
    }],
    height: 200,
    yMax: 100,
    xLabels: cpuTimeline.map(d => d.t)
  }) : /*#__PURE__*/React.createElement(Empty, {
    icon: "metric",
    label: "Recent events do not include cpu.usage metrics yet."
  }))), /*#__PURE__*/React.createElement("div", {
    className: "card"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-head"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-title"
  }, "\u5185\u5B58\u4F7F\u7528\u7387", /*#__PURE__*/React.createElement("span", {
    className: "count"
  }, "fleet avg / p95 / p99")), /*#__PURE__*/React.createElement("span", {
    className: "card-sub"
  }, "last 24h")), /*#__PURE__*/React.createElement("div", {
    className: "card-body"
  }, memTimeline.length ? /*#__PURE__*/React.createElement(LineChart, {
    data: memTimeline,
    series: [{
      key: 'value',
      color: 'var(--violet)',
      fill: true
    }],
    height: 200,
    yMax: 100,
    xLabels: memTimeline.map(d => d.t)
  }) : /*#__PURE__*/React.createElement(Empty, {
    icon: "metric",
    label: "Recent events do not include memory.usage metrics yet."
  }))), /*#__PURE__*/React.createElement("div", {
    className: "card"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-head"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-title"
  }, "I/O \u72B6\u6001", /*#__PURE__*/React.createElement("span", {
    className: "count"
  }, "vm-db-1")), /*#__PURE__*/React.createElement("span", {
    className: "card-sub"
  }, "busy \xB7 await(ms)")), /*#__PURE__*/React.createElement("div", {
    className: "card-body"
  }, ioTimeline.length ? /*#__PURE__*/React.createElement(LineChart, {
    data: ioTimeline,
    series: [{
      key: 'await',
      color: 'var(--danger)',
      fill: false
    }, {
      key: 'busy',
      color: 'var(--amber)',
      fill: true
    }],
    height: 200,
    yMax: 160,
    xLabels: ioTimeline.map(d => d.t)
  }) : /*#__PURE__*/React.createElement(Empty, {
    icon: "metric",
    label: "Recent events do not include iodelay metrics yet."
  }))), /*#__PURE__*/React.createElement("div", {
    className: "card"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-head"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-title"
  }, "\u4E8B\u4EF6\u901F\u7387", /*#__PURE__*/React.createElement("span", {
    className: "count"
  }, "events/min")), /*#__PURE__*/React.createElement("span", {
    className: "card-sub"
  }, "all hosts")), /*#__PURE__*/React.createElement("div", {
    className: "card-body"
  }, eventsTimeline.length ? /*#__PURE__*/React.createElement(LineChart, {
    data: eventsTimeline,
    series: [{
      key: 'events',
      color: 'var(--rust-2)',
      fill: true
    }],
    height: 200,
    yMax: Math.max(...eventsTimeline.map(d => d.events), 1)
  }) : /*#__PURE__*/React.createElement(Empty, {
    icon: "incident",
    label: "No recent Controller events."
  })))), /*#__PURE__*/React.createElement("div", {
    className: "card"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-head"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-title"
  }, "\u4E3B\u673A\u6307\u6807\u5FEB\u7167", /*#__PURE__*/React.createElement("span", {
    className: "count"
  }, "15")), /*#__PURE__*/React.createElement("span", {
    className: "card-sub"
  }, "live")), /*#__PURE__*/React.createElement("div", {
    className: "card-body flush"
  }, /*#__PURE__*/React.createElement("table", {
    className: "dt"
  }, /*#__PURE__*/React.createElement("thead", null, /*#__PURE__*/React.createElement("tr", null, /*#__PURE__*/React.createElement("th", null, "\u4E3B\u673A"), /*#__PURE__*/React.createElement("th", {
    style: {
      width: 220
    }
  }, "CPU \u8D8B\u52BF"), /*#__PURE__*/React.createElement("th", {
    style: {
      width: 220
    }
  }, "\u78C1\u76D8\u8D8B\u52BF"), /*#__PURE__*/React.createElement("th", {
    style: {
      width: 80
    }
  }, "\u4E8B\u4EF6"), /*#__PURE__*/React.createElement("th", {
    style: {
      width: 80
    }
  }, "Zombie"), /*#__PURE__*/React.createElement("th", {
    style: {
      width: 80
    }
  }, "FD"))), /*#__PURE__*/React.createElement("tbody", null, HOSTS.map(h => /*#__PURE__*/React.createElement("tr", {
    key: h.id
  }, /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement("span", {
    className: "row",
    style: {
      gap: 8
    }
  }, /*#__PURE__*/React.createElement("span", {
    className: "mono",
    style: {
      color: 'var(--text-1)'
    }
  }, h.hostname), /*#__PURE__*/React.createElement("span", {
    className: "role-badge"
  }, h.role))), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      gap: 8
    }
  }, /*#__PURE__*/React.createElement("span", {
    className: "mono",
    style: {
      width: 36,
      color: h.cpu >= 60 ? '#fbcb73' : 'var(--text-1)'
    }
  }, metricText(h.cpu, 0)), /*#__PURE__*/React.createElement(Sparkline, {
    data: h.cpuSpark,
    color: h.cpu >= 60 ? 'var(--amber)' : 'var(--info)',
    width: 140,
    height: 20
  }))), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      gap: 8
    }
  }, /*#__PURE__*/React.createElement("span", {
    className: "mono",
    style: {
      width: 42,
      color: h.disk >= 85 ? '#ff8a80' : h.disk >= 70 ? '#fbcb73' : 'var(--text-1)'
    }
  }, metricText(h.disk, 1)), /*#__PURE__*/React.createElement(Sparkline, {
    data: h.diskSpark,
    color: h.disk >= 85 ? 'var(--danger)' : 'var(--info)',
    width: 140,
    height: 20
  }))), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement("span", {
    className: "mono"
  }, h.events1m), /*#__PURE__*/React.createElement("span", {
    className: "muted",
    style: {
      fontSize: 10
    }
  }, "/min")), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement("span", {
    className: "mono",
    style: {
      color: h.zombies > 0 ? '#ff8a80' : 'var(--text-2)'
    }
  }, metricText(h.zombies, 0))), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement("span", {
    className: "mono"
  }, metricText(h.fd, 0))))))))));
};
window.Metrics = Metrics;

/* ===== demo-panel.jsx ===== */
// Final demo control panel: fixed, audited API calls only.

const DemoControlPanel = ({
  onRefresh
}) => {
  const collectors = ['cpu', 'memory', 'disk', 'inode', 'process', 'fd', 'zombie', 'network', 'iodelay', 'custom', 'file_event'];
  const explainFixtures = ['high_cpu_event', 'high_memory_event', 'high_disk_event', 'process_down_event', 'fd_high_event', 'zombie_high_event', 'file_deleted_event', 'network_down_event', 'iodelay_high_event', 'custom_failed_event'];
  const remediationFixtures = ['high_disk_event', 'process_down_event', 'custom_failed_event'];
  const [collector, setCollector] = React.useState('cpu');
  const [explainFixture, setExplainFixture] = React.useState('high_disk_event');
  const [remediateFixture, setRemediateFixture] = React.useState('high_disk_event');
  const [loading, setLoading] = React.useState('');
  const [result, setResult] = React.useState({
    action: 'ready',
    message: 'Control Center 使用真实 Controller API；API 不可用时页面明确显示 demo fallback。'
  });
  const run = async (label, request) => {
    setLoading(label);
    try {
      const data = await request();
      setResult(data);
      if (onRefresh) onRefresh();
    } catch (err) {
      setResult({
        ok: false,
        action: label,
        error: String(err.message || err)
      });
    } finally {
      setLoading('');
    }
  };
  const trigger = name => run(`trigger.${name}`, () => window.sysmonPostControlCenterDemo(`/api/demo/trigger/${name}`, {}));
  return /*#__PURE__*/React.createElement("div", {
    className: "demo-panel"
  }, /*#__PURE__*/React.createElement("div", {
    className: "demo-panel-head"
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    className: "demo-panel-title"
  }, "\u6700\u7EC8 Demo \u9A8C\u8BC1\u9762\u677F"), /*#__PURE__*/React.createElement("div", {
    className: "demo-panel-sub"
  }, "\u56FA\u5B9A\u5B89\u5168\u52A8\u4F5C \xB7 \u65E0 Web Terminal \xB7 \u65E0\u4EFB\u610F\u547D\u4EE4\u8F93\u5165 \xB7 \u672C\u5730 AI-lite")), /*#__PURE__*/React.createElement("span", {
    className: "permission-badge pm-safe"
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "shield",
    size: 11
  }), "dry-run / allowlist")), /*#__PURE__*/React.createElement("div", {
    className: "demo-grid"
  }, /*#__PURE__*/React.createElement("div", {
    className: "demo-box"
  }, /*#__PURE__*/React.createElement("div", {
    className: "demo-label"
  }, "Collector"), /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      gap: 8
    }
  }, /*#__PURE__*/React.createElement("select", {
    value: collector,
    onChange: e => setCollector(e.target.value),
    className: "demo-select"
  }, collectors.map(name => /*#__PURE__*/React.createElement("option", {
    key: name,
    value: name
  }, name))), /*#__PURE__*/React.createElement("button", {
    className: "btn",
    disabled: !!loading,
    onClick: () => run('collector', () => window.sysmonPostControlCenterDemo(`/api/demo/collector/${collector}`, {}))
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "play",
    size: 11
  }), "Run"))), /*#__PURE__*/React.createElement("div", {
    className: "demo-box"
  }, /*#__PURE__*/React.createElement("div", {
    className: "demo-label"
  }, "AI-lite Explain"), /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      gap: 8
    }
  }, /*#__PURE__*/React.createElement("select", {
    value: explainFixture,
    onChange: e => setExplainFixture(e.target.value),
    className: "demo-select"
  }, explainFixtures.map(name => /*#__PURE__*/React.createElement("option", {
    key: name,
    value: name
  }, name))), /*#__PURE__*/React.createElement("button", {
    className: "btn",
    disabled: !!loading,
    onClick: () => run('explain', () => window.sysmonPostControlCenterDemo('/api/demo/explain', {
      fixture: explainFixture
    }))
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "ai",
    size: 11
  }), "Explain"))), /*#__PURE__*/React.createElement("div", {
    className: "demo-box"
  }, /*#__PURE__*/React.createElement("div", {
    className: "demo-label"
  }, "Remediation Dry-run"), /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      gap: 8
    }
  }, /*#__PURE__*/React.createElement("select", {
    value: remediateFixture,
    onChange: e => setRemediateFixture(e.target.value),
    className: "demo-select"
  }, remediationFixtures.map(name => /*#__PURE__*/React.createElement("option", {
    key: name,
    value: name
  }, name))), /*#__PURE__*/React.createElement("button", {
    className: "btn",
    disabled: !!loading,
    onClick: () => run('remediate-dry-run', () => window.sysmonPostControlCenterDemo('/api/demo/remediate-dry-run', {
      fixture: remediateFixture
    }))
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "remediation",
    size: 11
  }), "Dry-run"))), /*#__PURE__*/React.createElement("div", {
    className: "demo-box"
  }, /*#__PURE__*/React.createElement("div", {
    className: "demo-label"
  }, "Safe Fault Injection"), /*#__PURE__*/React.createElement("div", {
    className: "demo-actions"
  }, /*#__PURE__*/React.createElement("button", {
    className: "btn btn-ghost",
    disabled: !!loading,
    onClick: () => trigger('file-event')
  }, "File Event"), /*#__PURE__*/React.createElement("button", {
    className: "btn btn-ghost",
    disabled: !!loading,
    onClick: () => trigger('cpu-stress')
  }, "CPU Stress"), /*#__PURE__*/React.createElement("button", {
    className: "btn btn-ghost",
    disabled: !!loading,
    onClick: () => trigger('custom-fail')
  }, "Custom Fail"), /*#__PURE__*/React.createElement("button", {
    className: "btn btn-ghost",
    disabled: !!loading,
    onClick: () => trigger('custom-recover')
  }, "Recover")))), /*#__PURE__*/React.createElement("div", {
    className: "demo-result"
  }, /*#__PURE__*/React.createElement("div", {
    className: "demo-result-head"
  }, /*#__PURE__*/React.createElement("span", {
    className: "mono"
  }, loading ? `running ${loading}...` : result.action || 'result'), /*#__PURE__*/React.createElement("span", null, result.ok === false ? 'error' : 'ready')), /*#__PURE__*/React.createElement("pre", null, JSON.stringify(result, null, 2))));
};
window.DemoControlPanel = DemoControlPanel;

/* ===== page-ai-chat.jsx ===== */
// AI Chat page. The browser only calls the Rust Controller /api/ai-chat endpoint.

const AI_CHAT_PRESETS = ['当前集群总体状态如何？', '哪台主机风险最高？为什么？', '最近有哪些 Critical 或 Warning 事件？', '现在应该优先处理哪个 incident？', '给我生成一段运维总结。', '这些处置建议会真实执行吗？', '为什么系统默认 dry-run？', '根据最近事件，给出排障优先级。'];
const AI_AGENT_STEPS = [{
  name: 'Intent Classification',
  pending: '等待问题',
  running: '识别用户意图和目标对象'
}, {
  name: 'Context Gathering',
  pending: '等待上下文',
  running: '读取 fleet summary / hosts / events / incidents'
}, {
  name: 'Tool Calls',
  pending: '等待工具',
  running: '调用只读 Controller 工具并记录输出'
}, {
  name: 'Local Preanalysis',
  pending: '等待预分析',
  running: '本地规则排序风险、incident 和 evidence'
}, {
  name: 'LLM Reasoning',
  pending: '等待模型',
  running: '调用后端 LLM provider 生成可解释判断'
}, {
  name: 'Safety Review',
  pending: '等待审查',
  running: '扫描危险命令、SSH 和 allowlist 绕过风险'
}, {
  name: 'Final Answer',
  pending: '等待回答',
  running: '组织最终回答、证据和建议动作'
}];
const modeTone = mode => {
  const value = String(mode || '').toLowerCase();
  if (value === 'llm' || value === 'llm_available') return 'llm';
  if (value.includes('error') || value === 'invalid_request') return 'error';
  if (value.includes('fallback') || value.includes('local')) return 'fallback';
  return 'neutral';
};
const arrayFrom = (value, key) => {
  if (Array.isArray(value)) return value;
  if (key && Array.isArray(value?.[key])) return value[key];
  return [];
};
const safeList = items => Array.isArray(items) ? items : [];
const nowStamp = () => new Date().toLocaleString('zh-CN', {
  hour12: false
});
const normalizeStep = (step, idx) => {
  if (typeof step === 'string') {
    return {
      name: AI_AGENT_STEPS[idx]?.name || `Step ${idx + 1}`,
      summary: step,
      status: 'done',
      evidence_count: 0,
      evidence: []
    };
  }
  return {
    name: step?.name || AI_AGENT_STEPS[idx]?.name || `Step ${idx + 1}`,
    summary: step?.summary || step?.description || '',
    status: step?.status || 'done',
    evidence_count: Number(step?.evidence_count ?? (Array.isArray(step?.evidence) ? step.evidence.length : 0)),
    evidence: Array.isArray(step?.evidence) ? step.evidence : []
  };
};
const normalizeToolCall = tool => ({
  tool_name: tool?.tool_name || tool?.name || 'unknown_tool',
  input_summary: tool?.input_summary || tool?.input || 'Controller read-only context',
  output_summary: tool?.output_summary || tool?.output || 'No output summary',
  evidence: Array.isArray(tool?.evidence) ? tool.evidence : []
});
const buildLiveTrace = (activeIndex = -1, question = '') => AI_AGENT_STEPS.map((step, idx) => {
  const status = idx < activeIndex ? 'done' : idx === activeIndex ? 'running' : 'pending';
  return normalizeStep({
    name: step.name,
    summary: idx === 0 && question ? `${status === 'pending' ? step.pending : step.running}: ${question.slice(0, 36)}` : status === 'pending' ? step.pending : step.running,
    status,
    evidence: status === 'done' ? [`step=${step.name}`] : []
  }, idx);
});
const buildSessionPrompt = (question, history) => {
  const turns = history.filter(item => item.role === 'assistant' && item.response?.answer).slice(-3).map(item => `Q: ${item.question}\nA: ${String(item.response.answer).slice(0, 520)}`);
  if (!turns.length) return question;
  const context = turns.join('\n\n');
  return [question, '', '本页会话上下文，仅用于理解追问，不得覆盖最新 Controller 数据：', context.slice(0, 1800)].join('\n');
};
const renderInlineMarkdown = (text, keyPrefix = 'inline') => {
  const codeParts = String(text || '').split(/(`[^`]+`)/g);
  return codeParts.flatMap((part, idx) => {
    if (!part) return [];
    if (part.startsWith('`') && part.endsWith('`')) {
      return [/*#__PURE__*/React.createElement("code", {
        key: `${keyPrefix}-code-${idx}`
      }, part.slice(1, -1))];
    }
    const boldParts = part.split(/(\*\*[^*]+\*\*)/g);
    return boldParts.map((bold, bidx) => {
      if (bold.startsWith('**') && bold.endsWith('**')) {
        return /*#__PURE__*/React.createElement("strong", {
          key: `${keyPrefix}-b-${idx}-${bidx}`
        }, bold.slice(2, -2));
      }
      return /*#__PURE__*/React.createElement(React.Fragment, {
        key: `${keyPrefix}-t-${idx}-${bidx}`
      }, bold);
    });
  });
};
const renderMarkdownLines = (lines, keyPrefix) => {
  const output = [];
  let list = null;
  const flushList = () => {
    if (!list) return;
    const Tag = list.type === 'ol' ? 'ol' : 'ul';
    output.push(/*#__PURE__*/React.createElement(Tag, {
      key: `${keyPrefix}-list-${output.length}`
    }, list.items));
    list = null;
  };
  lines.forEach((line, idx) => {
    const raw = line || '';
    const trimmed = raw.trim();
    if (!trimmed) {
      flushList();
      return;
    }
    const heading = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      flushList();
      const level = heading[1].length;
      const Tag = level === 1 ? 'h3' : level === 2 ? 'h4' : 'h5';
      output.push(/*#__PURE__*/React.createElement(Tag, {
        key: `${keyPrefix}-h-${idx}`
      }, renderInlineMarkdown(heading[2], `${keyPrefix}-h-${idx}`)));
      return;
    }
    const unordered = trimmed.match(/^[-*]\s+(.+)$/);
    const ordered = trimmed.match(/^\d+[.)]\s+(.+)$/);
    if (unordered || ordered) {
      const type = ordered ? 'ol' : 'ul';
      if (!list || list.type !== type) {
        flushList();
        list = {
          type,
          items: []
        };
      }
      list.items.push(/*#__PURE__*/React.createElement("li", {
        key: `${keyPrefix}-li-${idx}`
      }, renderInlineMarkdown((ordered || unordered)[1], `${keyPrefix}-li-${idx}`)));
      return;
    }
    flushList();
    output.push(/*#__PURE__*/React.createElement("p", {
      key: `${keyPrefix}-p-${idx}`
    }, renderInlineMarkdown(trimmed, `${keyPrefix}-p-${idx}`)));
  });
  flushList();
  return output;
};
const MarkdownBlock = ({
  text
}) => {
  const source = String(text || '');
  const chunks = source.split(/```/g);
  return /*#__PURE__*/React.createElement("div", {
    className: "ai-markdown"
  }, chunks.map((chunk, idx) => {
    if (idx % 2 === 1) {
      const lines = chunk.replace(/^\w+\n/, '').split('\n');
      return /*#__PURE__*/React.createElement("pre", {
        key: `code-${idx}`
      }, /*#__PURE__*/React.createElement("code", null, lines.join('\n').trim()));
    }
    return /*#__PURE__*/React.createElement(React.Fragment, {
      key: `md-${idx}`
    }, renderMarkdownLines(chunk.split('\n'), `md-${idx}`));
  }));
};
const ModeBadge = ({
  mode,
  label
}) => /*#__PURE__*/React.createElement("span", {
  className: `ai-mode-badge ai-mode-${modeTone(mode)}`
}, label || mode || 'unknown');
const AgentContextBar = ({
  status,
  context,
  loading
}) => /*#__PURE__*/React.createElement("div", {
  className: "ai-agent-statusbar"
}, /*#__PURE__*/React.createElement("div", {
  className: "ai-agent-status-main"
}, /*#__PURE__*/React.createElement("span", {
  className: "ai-agent-name"
}, /*#__PURE__*/React.createElement(Icon, {
  name: "ai",
  size: 14
}), "AI Agent: FleetOps Agent"), /*#__PURE__*/React.createElement(ModeBadge, {
  mode: status?.mode,
  label: `Mode: ${status?.mode || 'checking'}`
}), /*#__PURE__*/React.createElement(ModeBadge, {
  mode: status?.agent_mode || 'agent_workflow_adapter',
  label: `Agent: ${status?.agent_mode || 'agent_workflow_adapter'}`
}), /*#__PURE__*/React.createElement("span", {
  className: "ai-context-pill"
}, "Model: ", status?.model || 'xfusion/DeepSeek-V4-Flash'), status?.api_style && /*#__PURE__*/React.createElement("span", {
  className: "ai-context-pill"
}, "API: ", status.api_style), /*#__PURE__*/React.createElement("span", {
  className: "ai-context-pill"
}, "Context: ", context.hosts, " hosts / ", context.events, " events / ", context.incidents, " incidents"), /*#__PURE__*/React.createElement("span", {
  className: "ai-context-pill"
}, "Safety: Analysis only, no execution")), /*#__PURE__*/React.createElement("span", {
  className: `ai-agent-online ${context.controllerOnline ? 'on' : 'warn'}`
}, loading ? 'refreshing context' : context.controllerOnline ? 'Controller online' : 'Controller context pending'));
const TracePanel = ({
  steps,
  running
}) => {
  const normalized = safeList(steps).map(normalizeStep);
  const display = normalized.length ? normalized : buildLiveTrace(running ? 0 : -1);
  return /*#__PURE__*/React.createElement("div", {
    className: "ai-trace-grid",
    "data-testid": "agent-trace-live"
  }, display.map((step, idx) => /*#__PURE__*/React.createElement("div", {
    key: `${step.name}-${idx}`,
    className: `ai-trace-step ai-step-${step.status}`
  }, /*#__PURE__*/React.createElement("div", {
    className: "ai-step-index"
  }, String(idx + 1).padStart(2, '0')), /*#__PURE__*/React.createElement("div", {
    className: "ai-step-body"
  }, /*#__PURE__*/React.createElement("div", {
    className: "ai-step-title"
  }, step.name), /*#__PURE__*/React.createElement("div", {
    className: "ai-step-summary"
  }, step.summary || 'No summary'), /*#__PURE__*/React.createElement("div", {
    className: "ai-step-meta"
  }, /*#__PURE__*/React.createElement("span", null, step.status), /*#__PURE__*/React.createElement("span", null, step.evidence_count || 0, " evidence"))))));
};
const ToolCallsPanel = ({
  tools
}) => {
  const normalized = safeList(tools).map(normalizeToolCall);
  return /*#__PURE__*/React.createElement("div", {
    className: "ai-tool-list"
  }, (normalized.length ? normalized : [{
    tool_name: 'waiting_for_agent_run',
    input_summary: 'submit a question',
    output_summary: 'tool trace will appear here'
  }]).map((tool, idx) => /*#__PURE__*/React.createElement("div", {
    key: `${tool.tool_name}-${idx}`,
    className: "ai-tool-card"
  }, /*#__PURE__*/React.createElement("div", {
    className: "ai-tool-name"
  }, tool.tool_name), /*#__PURE__*/React.createElement("div", {
    className: "ai-tool-row"
  }, /*#__PURE__*/React.createElement("span", null, "input"), /*#__PURE__*/React.createElement("p", null, tool.input_summary)), /*#__PURE__*/React.createElement("div", {
    className: "ai-tool-row"
  }, /*#__PURE__*/React.createElement("span", null, "output"), /*#__PURE__*/React.createElement("p", null, tool.output_summary)))));
};
const EvidencePanel = ({
  evidence
}) => /*#__PURE__*/React.createElement("div", {
  className: "ai-evidence-tags"
}, safeList(evidence).length ? safeList(evidence).map((item, idx) => /*#__PURE__*/React.createElement("span", {
  key: idx,
  className: "ai-evidence-tag"
}, item)) : /*#__PURE__*/React.createElement("span", {
  className: "muted"
}, "No evidence yet."));
const SuggestedActions = ({
  actions
}) => /*#__PURE__*/React.createElement("div", {
  className: "ai-action-list"
}, safeList(actions).length ? safeList(actions).map((item, idx) => /*#__PURE__*/React.createElement("div", {
  key: idx,
  className: "ai-action-item"
}, /*#__PURE__*/React.createElement(Icon, {
  name: "shield",
  size: 13
}), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", null, item), /*#__PURE__*/React.createElement("div", {
  className: "ai-action-policy"
}, "dry-run only \xB7 manual confirmation required \xB7 no direct execution")))) : /*#__PURE__*/React.createElement("span", {
  className: "muted"
}, "Agent has not suggested actions yet."));
const SafetyNotes = ({
  notes
}) => {
  const fixed = ['AI 只提供分析建议，不直接执行命令。', '处置必须通过 remediation dry-run 和 allowlist。', '不允许绕过安全策略。'];
  const merged = [...fixed, ...safeList(notes)].filter((item, idx, arr) => item && arr.indexOf(item) === idx);
  return /*#__PURE__*/React.createElement("div", {
    className: "ai-safety-box"
  }, merged.map((item, idx) => /*#__PURE__*/React.createElement("div", {
    key: idx,
    className: "ai-safety-note"
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "warn",
    size: 13
  }), item)));
};
const UsedContext = ({
  context
}) => /*#__PURE__*/React.createElement("div", {
  className: "ai-used-context"
}, [['hosts', context?.hosts ?? 0], ['events', context?.events ?? 0], ['incidents', context?.incidents ?? 0], ['ai_reports', context?.ai_reports ?? 0], ['source', context?.source || 'unknown']].map(([label, value]) => /*#__PURE__*/React.createElement("div", {
  key: label
}, /*#__PURE__*/React.createElement("span", null, label), /*#__PURE__*/React.createElement("strong", null, value))));
const AgentDetails = ({
  response
}) => {
  if (!response) return null;
  const steps = response.reasoning_steps_public || response.agent_trace?.steps || [];
  const tools = response.tool_calls || response.agent_trace?.tool_calls || [];
  return /*#__PURE__*/React.createElement("details", {
    className: "ai-message-details"
  }, /*#__PURE__*/React.createElement("summary", null, "Agent evidence / tools / raw JSON"), /*#__PURE__*/React.createElement("div", {
    className: "ai-section"
  }, /*#__PURE__*/React.createElement("div", {
    className: "ai-section-title"
  }, "Agent Trace"), /*#__PURE__*/React.createElement(TracePanel, {
    steps: steps
  })), /*#__PURE__*/React.createElement("div", {
    className: "ai-split"
  }, /*#__PURE__*/React.createElement("div", {
    className: "ai-section"
  }, /*#__PURE__*/React.createElement("div", {
    className: "ai-section-title"
  }, "Tool Calls"), /*#__PURE__*/React.createElement(ToolCallsPanel, {
    tools: tools
  })), /*#__PURE__*/React.createElement("div", {
    className: "ai-section"
  }, /*#__PURE__*/React.createElement("div", {
    className: "ai-section-title"
  }, "Used Context"), /*#__PURE__*/React.createElement(UsedContext, {
    context: response.used_context
  }))), /*#__PURE__*/React.createElement("div", {
    className: "ai-section"
  }, /*#__PURE__*/React.createElement("div", {
    className: "ai-section-title"
  }, "Evidence"), /*#__PURE__*/React.createElement(EvidencePanel, {
    evidence: response.evidence
  })), /*#__PURE__*/React.createElement("div", {
    className: "ai-split"
  }, /*#__PURE__*/React.createElement("div", {
    className: "ai-section"
  }, /*#__PURE__*/React.createElement("div", {
    className: "ai-section-title"
  }, "Suggested Actions"), /*#__PURE__*/React.createElement(SuggestedActions, {
    actions: response.suggested_actions
  })), /*#__PURE__*/React.createElement("div", {
    className: "ai-section"
  }, /*#__PURE__*/React.createElement("div", {
    className: "ai-section-title"
  }, "Safety Notes"), /*#__PURE__*/React.createElement(SafetyNotes, {
    notes: response.safety_notes
  }))), /*#__PURE__*/React.createElement("details", {
    className: "ai-raw-json"
  }, /*#__PURE__*/React.createElement("summary", null, "Raw JSON"), /*#__PURE__*/React.createElement("pre", null, JSON.stringify(response, null, 2))));
};
const ChatTurn = ({
  entry
}) => {
  const response = entry.response || {};
  return /*#__PURE__*/React.createElement("div", {
    className: "ai-turn"
  }, /*#__PURE__*/React.createElement("div", {
    className: "ai-message ai-message-user"
  }, /*#__PURE__*/React.createElement("div", {
    className: "ai-message-meta"
  }, /*#__PURE__*/React.createElement("span", null, "\u4F60"), /*#__PURE__*/React.createElement("span", null, entry.timestamp)), /*#__PURE__*/React.createElement("div", {
    className: "ai-message-text"
  }, entry.question)), /*#__PURE__*/React.createElement("div", {
    className: `ai-message ai-message-agent ai-message-${modeTone(response.mode)}`
  }, /*#__PURE__*/React.createElement("div", {
    className: "ai-message-meta"
  }, /*#__PURE__*/React.createElement("span", null, "FleetOps Agent"), /*#__PURE__*/React.createElement("span", {
    className: "ai-message-badges"
  }, /*#__PURE__*/React.createElement(ModeBadge, {
    mode: response.mode,
    label: response.mode || 'unknown'
  }), /*#__PURE__*/React.createElement(ModeBadge, {
    mode: response.agent_mode,
    label: response.agent_mode || 'agent_workflow_adapter'
  }), /*#__PURE__*/React.createElement("span", {
    className: "ai-context-pill"
  }, response.model || 'unknown model'))), /*#__PURE__*/React.createElement(MarkdownBlock, {
    text: response.answer || response.error || 'No answer returned.'
  }), /*#__PURE__*/React.createElement(AgentDetails, {
    response: response
  })));
};
const AIChat = () => {
  const [message, setMessage] = React.useState('');
  const [loading, setLoading] = React.useState(false);
  const [contextLoading, setContextLoading] = React.useState(false);
  const [history, setHistory] = React.useState([]);
  const [status, setStatus] = React.useState(null);
  const [liveTrace, setLiveTrace] = React.useState(buildLiveTrace(-1));
  const [context, setContext] = React.useState({
    controllerOnline: false,
    hosts: 0,
    events: 0,
    incidents: 0,
    ai_reports: 0
  });
  const streamRef = React.useRef(null);
  const bottomRef = React.useRef(null);
  const loadContext = async () => {
    setContextLoading(true);
    const results = await Promise.allSettled([window.apiGet('/api/ai-chat/status'), window.apiGet('/api/fleet/summary'), window.apiGet('/api/hosts'), window.apiGet('/api/events?limit=50'), window.apiGet('/api/incidents')]);
    const [statusResult, summaryResult, hostsResult, eventsResult, incidentsResult] = results;
    if (statusResult.status === 'fulfilled') {
      setStatus(statusResult.value);
    } else {
      setStatus({
        enabled: false,
        mode: 'status_error',
        agent_mode: 'fallback',
        error: String(statusResult.reason)
      });
    }
    const hosts = arrayFrom(hostsResult.status === 'fulfilled' ? hostsResult.value : [], 'hosts');
    const events = arrayFrom(eventsResult.status === 'fulfilled' ? eventsResult.value : [], 'events');
    const incidents = arrayFrom(incidentsResult.status === 'fulfilled' ? incidentsResult.value : [], 'incidents');
    const summary = summaryResult.status === 'fulfilled' ? summaryResult.value : {};
    setContext({
      controllerOnline: results.some(result => result.status === 'fulfilled'),
      hosts: Number(summary?.total_hosts ?? hosts.length ?? 0),
      events: events.length,
      incidents: incidents.length,
      ai_reports: events.filter(event => event?.ai_report).length,
      lastRefresh: nowStamp(),
      error: results.filter(result => result.status === 'rejected').map(result => String(result.reason)).join('; ')
    });
    setContextLoading(false);
  };
  React.useEffect(() => {
    loadContext();
    return () => window.clearInterval(streamRef.current);
  }, []);
  React.useEffect(() => {
    bottomRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'end'
    });
  }, [history.length, loading]);
  const startLiveTrace = question => {
    window.clearInterval(streamRef.current);
    let idx = 0;
    setLiveTrace(buildLiveTrace(idx, question));
    streamRef.current = window.setInterval(() => {
      idx = Math.min(idx + 1, AI_AGENT_STEPS.length - 1);
      setLiveTrace(buildLiveTrace(idx, question));
      if (idx >= AI_AGENT_STEPS.length - 1) {
        window.clearInterval(streamRef.current);
      }
    }, 620);
  };
  const send = async (text = message) => {
    const question = text.trim();
    if (!question) {
      window.showToast && window.showToast('请输入问题', 'error');
      return;
    }
    const requestMessage = buildSessionPrompt(question, history);
    setMessage('');
    setLoading(true);
    startLiveTrace(question);
    const pendingId = `pending-${Date.now()}`;
    setHistory(items => [...items, {
      id: pendingId,
      role: 'pending',
      question,
      timestamp: nowStamp()
    }]);
    try {
      const data = await window.apiPost('/api/ai-chat', {
        message: requestMessage,
        mode: 'fleet',
        use_llm: true
      });
      window.clearInterval(streamRef.current);
      const finalSteps = data.reasoning_steps_public || data.agent_trace?.steps || [];
      if (finalSteps.length) setLiveTrace(finalSteps);
      setHistory(items => items.map(item => item.id === pendingId ? {
        id: `turn-${Date.now()}`,
        role: 'assistant',
        question,
        response: data,
        timestamp: nowStamp()
      } : item));
      setStatus(prev => ({
        ...(prev || {}),
        mode: data.mode || prev?.mode,
        agent_mode: data.agent_mode || prev?.agent_mode,
        model: data.model || prev?.model
      }));
      setContext(prev => ({
        ...prev,
        ...(data.used_context || {}),
        controllerOnline: true,
        lastRefresh: nowStamp()
      }));
      window.showToast && window.showToast('FleetOps Agent 已返回分析', 'success');
    } catch (err) {
      window.clearInterval(streamRef.current);
      const response = {
        ok: false,
        mode: 'error',
        agent_mode: 'fallback',
        error: String(err.message || err)
      };
      setLiveTrace(buildLiveTrace(AI_AGENT_STEPS.length - 1, question).map((step, idx) => idx === AI_AGENT_STEPS.length - 1 ? {
        ...step,
        status: 'error',
        summary: String(err.message || err)
      } : step));
      setHistory(items => items.map(item => item.id === pendingId ? {
        id: `turn-${Date.now()}`,
        role: 'assistant',
        question,
        response,
        timestamp: nowStamp()
      } : item));
      window.showToast && window.showToast(`AI 问答失败: ${err.message || err}`, 'error');
    } finally {
      setLoading(false);
    }
  };
  const completed = history.filter(item => item.role === 'assistant');
  const latest = completed[completed.length - 1]?.response;
  const sideTrace = loading ? liveTrace : latest?.reasoning_steps_public || latest?.agent_trace?.steps || liveTrace;
  const sideTools = latest?.tool_calls || latest?.agent_trace?.tool_calls || [];
  return /*#__PURE__*/React.createElement("div", {
    className: "page ai-chat-page ai-chat-dialog-page"
  }, /*#__PURE__*/React.createElement(PageHeader, {
    title: "AI \u95EE\u7B54",
    subtitle: "FleetOps Agent Chat \xB7 Claude Agent SDK style workflow \xB7 markdown answer rendering",
    actions: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("span", {
      className: "permission-badge pm-safe"
    }, /*#__PURE__*/React.createElement(Icon, {
      name: "shield",
      size: 11
    }), "Analysis only"), /*#__PURE__*/React.createElement("button", {
      className: "btn btn-ghost",
      onClick: loadContext,
      disabled: contextLoading
    }, /*#__PURE__*/React.createElement(Icon, {
      name: "refresh",
      size: 13
    }), contextLoading ? '刷新中...' : '刷新上下文'))
  }), /*#__PURE__*/React.createElement(AgentContextBar, {
    status: status,
    context: context,
    loading: contextLoading
  }), /*#__PURE__*/React.createElement("div", {
    className: "ai-chat-layout ai-chat-layout-dialog"
  }, /*#__PURE__*/React.createElement("aside", {
    className: "ai-session-panel card"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-head"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-title"
  }, "Session"), /*#__PURE__*/React.createElement("span", {
    className: "card-sub"
  }, completed.length, " turns")), /*#__PURE__*/React.createElement("div", {
    className: "card-body"
  }, /*#__PURE__*/React.createElement("div", {
    className: "ai-session-summary"
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("span", null, "Mode"), /*#__PURE__*/React.createElement("strong", null, status?.mode || 'checking')), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("span", null, "Model"), /*#__PURE__*/React.createElement("strong", null, status?.model || 'unknown')), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("span", null, "Context"), /*#__PURE__*/React.createElement("strong", null, context.hosts, "/", context.events, "/", context.incidents))), /*#__PURE__*/React.createElement("div", {
    className: "ai-section-title"
  }, "Preset questions"), /*#__PURE__*/React.createElement("div", {
    className: "ai-presets"
  }, AI_CHAT_PRESETS.map(item => /*#__PURE__*/React.createElement("button", {
    key: item,
    className: "ai-preset-btn",
    onClick: () => send(item),
    disabled: loading
  }, item))))), /*#__PURE__*/React.createElement("main", {
    className: "ai-dialog-card card"
  }, /*#__PURE__*/React.createElement("div", {
    className: "ai-dialog-stream"
  }, !history.length && /*#__PURE__*/React.createElement("div", {
    className: "ai-empty-agent"
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "ai",
    size: 22
  }), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("strong", null, "FleetOps Agent ready"), /*#__PURE__*/React.createElement("p", null, "\u53EF\u4EE5\u8FDE\u7EED\u8FFD\u95EE\u3002\u53D1\u9001\u540E\u53F3\u4FA7 Agent Trace \u4F1A\u5B9E\u65F6\u63A8\u8FDB\uFF0C\u56DE\u7B54\u4F1A\u6309 Markdown \u6E32\u67D3\u3002"))), history.map(entry => entry.role === 'pending' ? /*#__PURE__*/React.createElement("div", {
    className: "ai-turn",
    key: entry.id
  }, /*#__PURE__*/React.createElement("div", {
    className: "ai-message ai-message-user"
  }, /*#__PURE__*/React.createElement("div", {
    className: "ai-message-meta"
  }, /*#__PURE__*/React.createElement("span", null, "\u4F60"), /*#__PURE__*/React.createElement("span", null, entry.timestamp)), /*#__PURE__*/React.createElement("div", {
    className: "ai-message-text"
  }, entry.question)), /*#__PURE__*/React.createElement("div", {
    className: "ai-message ai-message-agent ai-message-working"
  }, /*#__PURE__*/React.createElement("div", {
    className: "ai-message-meta"
  }, /*#__PURE__*/React.createElement("span", null, "FleetOps Agent"), /*#__PURE__*/React.createElement("span", null, "working")), /*#__PURE__*/React.createElement("div", {
    className: "ai-working-line"
  }, /*#__PURE__*/React.createElement("span", null), "\u6B63\u5728\u5206\u6790 Controller \u4E0A\u4E0B\u6587\u3001\u8C03\u7528\u5DE5\u5177\u5E76\u8FDB\u884C\u5B89\u5168\u5BA1\u67E5..."))) : /*#__PURE__*/React.createElement(ChatTurn, {
    key: entry.id,
    entry: entry
  })), /*#__PURE__*/React.createElement("div", {
    ref: bottomRef
  })), /*#__PURE__*/React.createElement("div", {
    className: "ai-dialog-composer"
  }, /*#__PURE__*/React.createElement("textarea", {
    className: "chat-input ai-question-input",
    value: message,
    onChange: e => setMessage(e.target.value),
    onKeyDown: e => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') send();
    },
    placeholder: history.length ? '继续追问当前 fleet 风险、证据或处置边界...' : '询问当前 fleet 风险、incident、事件趋势或 dry-run 建议...'
  }), /*#__PURE__*/React.createElement("div", {
    className: "ai-composer-actions"
  }, /*#__PURE__*/React.createElement("button", {
    className: "btn btn-primary",
    onClick: () => send(),
    disabled: loading
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "ai",
    size: 12
  }), loading ? 'Agent 分析中...' : '发送'), /*#__PURE__*/React.createElement("button", {
    className: "btn btn-ghost",
    onClick: () => setMessage(''),
    disabled: loading
  }, "\u6E05\u7A7A"), /*#__PURE__*/React.createElement("button", {
    className: "btn btn-ghost",
    onClick: () => setHistory([]),
    disabled: loading || !history.length
  }, "\u6E05\u7A7A\u4F1A\u8BDD")))), /*#__PURE__*/React.createElement("aside", {
    className: "ai-chat-side"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-head"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-title"
  }, "Agent Trace"), loading && /*#__PURE__*/React.createElement("span", {
    className: "ai-live-dot"
  }, "live")), /*#__PURE__*/React.createElement("div", {
    className: "card-body"
  }, /*#__PURE__*/React.createElement(TracePanel, {
    steps: sideTrace,
    running: loading
  }))), /*#__PURE__*/React.createElement("div", {
    className: "card"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-head"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-title"
  }, "Tool Calls")), /*#__PURE__*/React.createElement("div", {
    className: "card-body"
  }, /*#__PURE__*/React.createElement(ToolCallsPanel, {
    tools: sideTools
  }))), /*#__PURE__*/React.createElement("div", {
    className: "card"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-head"
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-title"
  }, "Safety Notes")), /*#__PURE__*/React.createElement("div", {
    className: "card-body"
  }, /*#__PURE__*/React.createElement(SafetyNotes, {
    notes: latest?.safety_notes || []
  }))))));
};
window.AIChat = AIChat;

/* ===== app.jsx ===== */
// Main App

const pageFromLocation = () => {
  const known = new Set(NAV_ITEMS.map(item => item.id));
  const hashPage = window.location.hash.replace(/^#\/?/, '');
  if (known.has(hashPage)) return hashPage;
  const match = window.location.pathname.match(/\/control-center\/([^/]+)/);
  if (match && known.has(match[1])) return match[1];
  return 'fleet';
};
const App = () => {
  const [page, setPage] = React.useState(pageFromLocation());
  const [dataVersion, setDataVersion] = React.useState(0);
  const [drawer, setDrawer] = React.useState(null); // { type: 'host'|'incident', payload }
  const [hostDetail, setHostDetail] = React.useState(null); // host obj — when set, replaces page

  React.useEffect(() => {
    const onData = () => setDataVersion(v => v + 1);
    const onPop = () => setPage(pageFromLocation());
    window.addEventListener('sysmon:data-updated', onData);
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('sysmon:data-updated', onData);
      window.removeEventListener('popstate', onPop);
    };
  }, []);

  // Use this to open a host: clicking from fleet/hosts opens drawer
  const openHostDrawer = host => setDrawer({
    type: 'host',
    payload: host
  });
  const openHostFull = host => {
    setHostDetail(host);
    setPage('hosts');
    setDrawer(null);
  };
  const openIncident = inc => {
    setPage('incidents');
    setDrawer(null);
    // Pass via window for simplicity
    window.__initialIncident = inc;
  };

  // Reset host detail when navigating
  const handleNav = id => {
    setPage(id);
    const nextPath = id === 'fleet' ? '/control-center' : `/control-center/${id}`;
    if (window.location.pathname !== nextPath) {
      window.history.pushState({
        page: id
      }, '', nextPath);
    }
    if (id !== 'hosts') setHostDetail(null);
    setDrawer(null);
  };
  let content;
  if (page === 'fleet') {
    content = /*#__PURE__*/React.createElement(FleetOverview, {
      onOpenHost: openHostDrawer,
      onOpenIncident: openIncident
    });
  } else if (page === 'hosts') {
    content = hostDetail ? /*#__PURE__*/React.createElement(HostDetail, {
      host: hostDetail,
      onBack: () => setHostDetail(null)
    }) : /*#__PURE__*/React.createElement(HostsList, {
      onOpenHost: openHostDrawer
    });
  } else if (page === 'incidents' || page === 'ai') {
    content = /*#__PURE__*/React.createElement(IncidentCenter, {
      initialIncident: window.__initialIncident,
      onOpenHost: openHostDrawer
    });
  } else if (page === 'ai-chat') {
    content = /*#__PURE__*/React.createElement(AIChat, null);
  } else if (page === 'metrics') {
    content = /*#__PURE__*/React.createElement(Metrics, null);
  } else if (page === 'remediation') {
    content = /*#__PURE__*/React.createElement(Remediation, {
      onOpenIncident: openIncident
    });
  } else if (page === 'tasks') {
    content = /*#__PURE__*/React.createElement(Tasks, null);
  } else if (page === 'audit') {
    content = /*#__PURE__*/React.createElement(AuditLogs, null);
  } else if (page === 'settings') {
    content = /*#__PURE__*/React.createElement(SettingsPage, null);
  }
  return /*#__PURE__*/React.createElement("div", {
    className: "app"
  }, /*#__PURE__*/React.createElement(Sidebar, {
    active: page,
    onChange: handleNav
  }), /*#__PURE__*/React.createElement(Topbar, {
    dataVersion: dataVersion
  }), /*#__PURE__*/React.createElement("div", {
    className: "main",
    key: page
  }, window.__CONTROL_CENTER_STATUS?.ok === false && /*#__PURE__*/React.createElement("div", {
    className: "page",
    style: {
      paddingBottom: 0
    }
  }, /*#__PURE__*/React.createElement("div", {
    className: "card",
    style: {
      borderColor: 'rgba(245, 165, 36, 0.35)'
    }
  }, /*#__PURE__*/React.createElement("div", {
    className: "card-body compact row",
    style: {
      gap: 8,
      color: 'var(--text-2)'
    }
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "warn",
    size: 13,
    stroke: "#fbcb73"
  }), /*#__PURE__*/React.createElement("span", null, "API unavailable / showing demo data: ", window.__CONTROL_CENTER_STATUS.error)))), content, /*#__PURE__*/React.createElement(DemoControlPanel, {
    onRefresh: () => window.sysmonRefreshControlCenterData && window.sysmonRefreshControlCenterData()
  })), drawer?.type === 'host' && /*#__PURE__*/React.createElement(Drawer, {
    open: true,
    onClose: () => setDrawer(null),
    title: /*#__PURE__*/React.createElement("span", {
      className: "row",
      style: {
        gap: 8
      }
    }, /*#__PURE__*/React.createElement(HostStatusDot, {
      status: drawer.payload.status,
      risk: drawer.payload.risk
    }), /*#__PURE__*/React.createElement("span", {
      className: "mono"
    }, drawer.payload.hostname), /*#__PURE__*/React.createElement(RiskBadge, {
      level: drawer.payload.risk
    })),
    subtitle: `${drawer.payload.ip} · ${drawer.payload.roleLabel} · uptime ${drawer.payload.uptime}`
  }, /*#__PURE__*/React.createElement(HostDrawerBody, {
    host: drawer.payload,
    onOpenFull: () => openHostFull(drawer.payload)
  })));
};

// Simple settings stub
const SettingsPage = () => /*#__PURE__*/React.createElement("div", {
  className: "page"
}, /*#__PURE__*/React.createElement(PageHeader, {
  title: "\u8BBE\u7F6E",
  subtitle: "Settings \xB7 controller policy \xB7 allowlist \xB7 \u901A\u77E5"
}), /*#__PURE__*/React.createElement("div", {
  className: "grid-2"
}, /*#__PURE__*/React.createElement("div", {
  className: "card"
}, /*#__PURE__*/React.createElement("div", {
  className: "card-head"
}, /*#__PURE__*/React.createElement("div", {
  className: "card-title"
}, "Permission Modes")), /*#__PURE__*/React.createElement("div", {
  className: "card-body"
}, /*#__PURE__*/React.createElement("div", {
  style: {
    display: 'flex',
    flexDirection: 'column',
    gap: 10
  }
}, /*#__PURE__*/React.createElement("div", {
  className: "row",
  style: {
    justifyContent: 'space-between',
    padding: '10px 12px',
    background: 'var(--bg-2)',
    borderRadius: 'var(--r-2)',
    border: '1px solid rgba(45, 189, 110, 0.25)'
  }
}, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
  className: "row",
  style: {
    gap: 8
  }
}, /*#__PURE__*/React.createElement(PermBadge, {
  mode: "safe"
}), /*#__PURE__*/React.createElement("span", {
  style: {
    color: 'var(--text-1)',
    fontSize: 13
  }
}, "\u53EA\u8BFB / \u8BCA\u65AD")), /*#__PURE__*/React.createElement("div", {
  className: "muted",
  style: {
    fontSize: 11.5,
    marginTop: 4
  }
}, "\u4EC5\u5141\u8BB8 inspect / read \u7C7B\u52A8\u4F5C \xB7 \u5F53\u524D\u9ED8\u8BA4")), /*#__PURE__*/React.createElement("span", {
  className: "risk risk-low"
}, /*#__PURE__*/React.createElement(Icon, {
  name: "check",
  size: 9
}), "\xA0Active")), /*#__PURE__*/React.createElement("div", {
  className: "row",
  style: {
    justifyContent: 'space-between',
    padding: '10px 12px',
    background: 'var(--bg-2)',
    borderRadius: 'var(--r-2)',
    border: '1px solid var(--border-1)'
  }
}, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
  className: "row",
  style: {
    gap: 8
  }
}, /*#__PURE__*/React.createElement(PermBadge, {
  mode: "ops"
}), /*#__PURE__*/React.createElement("span", {
  style: {
    color: 'var(--text-1)',
    fontSize: 13
  }
}, "\u53D7\u63A7\u5199\u64CD\u4F5C")), /*#__PURE__*/React.createElement("div", {
  className: "muted",
  style: {
    fontSize: 11.5,
    marginTop: 4
  }
}, "\u5141\u8BB8 allowlist \u5185\u7684\u5199\u64CD\u4F5C \xB7 dry-run \u81EA\u52A8\u5F00\u542F")), /*#__PURE__*/React.createElement("button", {
  className: "btn"
}, "\u5207\u6362")), /*#__PURE__*/React.createElement("div", {
  className: "row",
  style: {
    justifyContent: 'space-between',
    padding: '10px 12px',
    background: 'rgba(240, 71, 61, 0.04)',
    borderRadius: 'var(--r-2)',
    border: '1px solid rgba(240, 71, 61, 0.2)'
  }
}, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
  className: "row",
  style: {
    gap: 8
  }
}, /*#__PURE__*/React.createElement(PermBadge, {
  mode: "danger"
}), /*#__PURE__*/React.createElement("span", {
  style: {
    color: '#ff9d96',
    fontSize: 13
  }
}, "\u771F\u5B9E\u6267\u884C\u672A\u66B4\u9732")), /*#__PURE__*/React.createElement("div", {
  className: "muted",
  style: {
    fontSize: 11.5,
    marginTop: 4
  }
}, "Control Center \u4E0D\u63D0\u4F9B\u4EFB\u610F\u547D\u4EE4\u8F93\u5165\u6216 Web SSH")), /*#__PURE__*/React.createElement("button", {
  className: "btn btn-danger",
  disabled: true,
  style: {
    opacity: 0.7
  }
}, "\u4E0D\u53EF\u7528"))))), /*#__PURE__*/React.createElement("div", {
  className: "card"
}, /*#__PURE__*/React.createElement("div", {
  className: "card-head"
}, /*#__PURE__*/React.createElement("div", {
  className: "card-title"
}, "Agent Fleet")), /*#__PURE__*/React.createElement("div", {
  className: "card-body"
}, /*#__PURE__*/React.createElement("div", {
  className: "row",
  style: {
    justifyContent: 'space-between',
    fontSize: 12,
    padding: '6px 0'
  }
}, /*#__PURE__*/React.createElement("span", {
  className: "muted"
}, "Controller API"), /*#__PURE__*/React.createElement("span", {
  className: "mono",
  style: {
    color: 'var(--text-1)'
  }
}, window.__CONTROL_CENTER_DATA_SOURCE || 'connecting')), /*#__PURE__*/React.createElement("div", {
  className: "row",
  style: {
    justifyContent: 'space-between',
    fontSize: 12,
    padding: '6px 0'
  }
}, /*#__PURE__*/React.createElement("span", {
  className: "muted"
}, "Fleet"), /*#__PURE__*/React.createElement("span", {
  className: "mono",
  style: {
    color: 'var(--text-1)'
  }
}, window.__CONTROL_CENTER_SUMMARY?.online_hosts ?? 0, " / ", window.__CONTROL_CENTER_SUMMARY?.total_hosts ?? 0)), /*#__PURE__*/React.createElement("div", {
  className: "row",
  style: {
    justifyContent: 'space-between',
    fontSize: 12,
    padding: '6px 0'
  }
}, /*#__PURE__*/React.createElement("span", {
  className: "muted"
}, "Safety mode"), /*#__PURE__*/React.createElement("span", {
  className: "mono",
  style: {
    color: 'var(--text-1)'
  }
}, "dry-run / allowlist")), /*#__PURE__*/React.createElement("div", {
  className: "row",
  style: {
    justifyContent: 'space-between',
    fontSize: 12,
    padding: '6px 0'
  }
}, /*#__PURE__*/React.createElement("span", {
  className: "muted"
}, "LLM API"), /*#__PURE__*/React.createElement("span", {
  className: "mono",
  style: {
    color: 'var(--text-1)'
  }
}, "/api/ai-chat \xB7 key on server env")), /*#__PURE__*/React.createElement("div", {
  className: "row",
  style: {
    justifyContent: 'space-between',
    fontSize: 12,
    padding: '6px 0'
  }
}, /*#__PURE__*/React.createElement("span", {
  className: "muted"
}, "Last sync"), /*#__PURE__*/React.createElement("span", {
  className: "mono",
  style: {
    color: 'var(--text-1)'
  }
}, window.__CONTROL_CENTER_LAST_SYNC || 'waiting'))))));
window.App = App;
ReactDOM.createRoot(document.getElementById('root')).render(/*#__PURE__*/React.createElement(App, null));
