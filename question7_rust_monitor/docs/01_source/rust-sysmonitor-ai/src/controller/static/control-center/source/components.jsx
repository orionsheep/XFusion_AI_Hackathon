// Shared UI components for Rust SysMonitor AI Fleet
// All components exported to window for cross-script access.

// ─── Icons (line-style, 16px) ──────────────────────────
const Icon = ({ name, size = 16, stroke = 'currentColor', className = '' }) => {
  const props = {
    width: size, height: size, viewBox: '0 0 24 24',
    fill: 'none', stroke, strokeWidth: 1.6,
    strokeLinecap: 'round', strokeLinejoin: 'round',
    className: 'icon ' + className,
  };
  const paths = {
    fleet: <><rect x="3" y="3" width="7" height="7" rx="1.2"/><rect x="14" y="3" width="7" height="7" rx="1.2"/><rect x="3" y="14" width="7" height="7" rx="1.2"/><rect x="14" y="14" width="7" height="7" rx="1.2"/></>,
    host: <><rect x="3" y="5" width="18" height="6" rx="1.4"/><rect x="3" y="13" width="18" height="6" rx="1.4"/><circle cx="7" cy="8" r="0.6" fill={stroke}/><circle cx="7" cy="16" r="0.6" fill={stroke}/></>,
    incident: <><path d="M12 3l9 16H3z"/><path d="M12 10v4"/><circle cx="12" cy="17" r="0.6" fill={stroke}/></>,
    metric: <><path d="M3 19V5"/><path d="M3 19h18"/><path d="M7 15l3-4 3 2 5-7"/></>,
    ai: <><path d="M12 4v3"/><path d="M12 17v3"/><path d="M4 12H7"/><path d="M17 12h3"/><circle cx="12" cy="12" r="4"/><path d="M9 9l6 6M15 9l-6 6"/></>,
    remediation: <><path d="M14 4l-7 7h4l-1 5 7-7h-4l1-5z"/></>,
    tasks: <><rect x="3" y="4" width="18" height="16" rx="1.6"/><path d="M7 9h10M7 13h7M7 17h5"/></>,
    audit: <><path d="M4 4h12l4 4v12H4z"/><path d="M16 4v4h4"/><path d="M8 14h8M8 18h6M8 10h4"/></>,
    settings: <><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 0 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 0 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 0 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 0 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8 1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></>,
    search: <><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></>,
    chevron: <path d="M9 6l6 6-6 6"/>,
    chevronDown: <path d="M6 9l6 6 6-6"/>,
    close: <><path d="M6 6l12 12M18 6L6 18"/></>,
    plus: <><path d="M12 5v14M5 12h14"/></>,
    filter: <><path d="M4 5h16l-6 8v5l-4 2v-7z"/></>,
    refresh: <><path d="M21 12a9 9 0 0 0-15-6.7L3 8"/><path d="M3 4v4h4"/><path d="M3 12a9 9 0 0 0 15 6.7l3-2.7"/><path d="M21 20v-4h-4"/></>,
    cpu: <><rect x="6" y="6" width="12" height="12" rx="1.2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/></>,
    mem: <><rect x="3" y="7" width="18" height="10" rx="1.4"/><path d="M7 12h2M11 12h2M15 12h2"/></>,
    disk: <><ellipse cx="12" cy="6" rx="8" ry="2.5"/><path d="M4 6v6c0 1.4 3.6 2.5 8 2.5s8-1.1 8-2.5V6"/><path d="M4 12v6c0 1.4 3.6 2.5 8 2.5s8-1.1 8-2.5v-6"/></>,
    network: <><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></>,
    shield: <><path d="M12 3l8 3v5c0 5-4 9-8 10-4-1-8-5-8-10V6z"/></>,
    bolt: <path d="M13 3L4 14h7l-1 7 9-11h-7z"/>,
    eye: <><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></>,
    play: <path d="M6 4l14 8-14 8z"/>,
    pause: <><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></>,
    check: <path d="M5 12l4 4 10-10"/>,
    x: <><path d="M6 6l12 12M18 6L6 18"/></>,
    warn: <><path d="M12 3l10 18H2z"/><path d="M12 10v5"/><circle cx="12" cy="18" r="0.6" fill={stroke}/></>,
    info: <><circle cx="12" cy="12" r="9"/><path d="M12 8v0M12 11v5"/></>,
    arrowUp: <><path d="M12 19V5M5 12l7-7 7 7"/></>,
    arrowDown: <><path d="M12 5v14M5 12l7 7 7-7"/></>,
    arrowRight: <><path d="M5 12h14M12 5l7 7-7 7"/></>,
    dot: <circle cx="12" cy="12" r="3" fill={stroke}/>,
    log: <><rect x="4" y="4" width="16" height="16" rx="1.6"/><path d="M8 9h8M8 13h8M8 17h5"/></>,
    code: <><path d="M16 6l5 6-5 6M8 6l-5 6 5 6"/></>,
    db: <><ellipse cx="12" cy="5" rx="8" ry="2.5"/><path d="M4 5v6c0 1.4 3.6 2.5 8 2.5s8-1.1 8-2.5V5"/><path d="M4 11v6c0 1.4 3.6 2.5 8 2.5s8-1.1 8-2.5v-6"/></>,
  };
  return <svg {...props}>{paths[name] || paths.dot}</svg>;
};

// ─── Sparkline ─────────────────────────────────────────
const Sparkline = ({ data, color = 'var(--rust)', fill = true, width = 120, height = 24, strokeWidth = 1.2 }) => {
  const values = (data || []).filter(v => typeof v === 'number' && Number.isFinite(v));
  if (!values.length) return <span className="metric-na">N/A</span>;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const range = Math.max(max - min, 1);
  const pad = 2;
  const w = width - pad * 2;
  const h = height - pad * 2;
  const pts = values.map((v, i) => {
    const x = pad + (i / Math.max(values.length - 1, 1)) * w;
    const y = pad + h - ((v - min) / range) * h;
    return [x, y];
  });
  const path = pts.map((p, i) => (i === 0 ? `M${p[0]},${p[1]}` : `L${p[0]},${p[1]}`)).join(' ');
  const areaPath = path + ` L${pts[pts.length - 1][0]},${height} L${pts[0][0]},${height} Z`;
  const gid = 'sg' + Math.random().toString(36).slice(2, 8);
  return (
    <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" style={{ display: 'block' }}>
      {fill && (
        <>
          <defs>
            <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity="0.28"/>
              <stop offset="100%" stopColor={color} stopOpacity="0"/>
            </linearGradient>
          </defs>
          <path d={areaPath} fill={`url(#${gid})`}/>
        </>
      )}
      <path d={path} stroke={color} strokeWidth={strokeWidth} fill="none" strokeLinejoin="round"/>
    </svg>
  );
};

// ─── Risk badge ────────────────────────────────────────
const RISK_LABEL = { critical: 'Critical', high: 'High', medium: 'Medium', low: 'Low', info: 'Info' };
const RiskBadge = ({ level, size = 'sm' }) => (
  <span className={`risk risk-${level}`} style={size === 'lg' ? { padding: '3px 8px', fontSize: 10.5 } : {}}>
    {RISK_LABEL[level] || level}
  </span>
);

const PermBadge = ({ mode }) => {
  const label = { safe: 'Safe', ops: 'Ops', danger: 'Blocked' }[mode] || mode;
  return <span className={`permission-badge pm-${mode}`}>{mode === 'danger' && 'Blocked · '}{label}</span>;
};

const DryRunBadge = () => (
  <span className="dryrun-badge">DRY-RUN</span>
);

const StatusPill = ({ tone = 'success', children }) => (
  <span className="status-pill">
    <span className={`dot dot-${tone} dot-pulse`}/>
    {children}
  </span>
);

const isMetricNumber = (value) => typeof value === 'number' && Number.isFinite(value);
const metricText = (value, digits = 0, fallback = 'N/A') => (
  isMetricNumber(value) ? value.toFixed(digits) : fallback
);

// ─── Meter ─────────────────────────────────────────────
const Meter = ({ value, tone, label, suffix = '%', width = 'auto' }) => {
  if (!isMetricNumber(value)) {
    return (
      <div className="meter-with-val" title="等待 Agent 上报最新指标" style={width !== 'auto' ? { width } : {}}>
        <div className="meter">
          <div className="fill" style={{ width: 0 }}/>
        </div>
        <div className="val">N/A</div>
      </div>
    );
  }
  const v = Math.min(100, Math.max(0, value));
  const auto = tone || (v >= 85 ? 'crit' : v >= 70 ? 'warn' : '');
  return (
    <div className="meter-with-val" style={width !== 'auto' ? { width } : {}}>
      <div className="meter">
        <div className={`fill ${auto}`} style={{ width: v + '%' }}/>
      </div>
      <div className="val">{value.toFixed ? value.toFixed(value < 10 ? 1 : 0) : value}{suffix}</div>
    </div>
  );
};

// ─── Drawer ────────────────────────────────────────────
const Drawer = ({ open, onClose, title, subtitle, children, headExtra }) => {
  if (!open) return null;
  return (
    <>
      <div className="drawer-overlay" onClick={onClose}/>
      <div className="drawer">
        <div className="drawer-head">
          <div style={{ flex: 1 }}>
            <div className="drawer-title">{title}</div>
            {subtitle && <div className="card-sub" style={{ marginTop: 2 }}>{subtitle}</div>}
          </div>
          {headExtra}
          <button className="icon-btn" onClick={onClose}><Icon name="close" size={14}/></button>
        </div>
        <div className="drawer-body">{children}</div>
      </div>
    </>
  );
};

// ─── Distribution chart (stacked area, used for CPU/Mem dist) ──
const StackedArea = ({ data, keys, colors, height = 120 }) => {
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
      stacks[ki].push({ x: i * stepX, yTop: h - (top / max) * h, yBot: h - (acc / max) * h });
      acc = top;
    });
  });
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{ width: '100%', height, display: 'block' }}>
      {/* grid */}
      {[0.25, 0.5, 0.75].map(p => (
        <line key={p} x1="0" x2={w} y1={h*p} y2={h*p} stroke="var(--border-1)" strokeWidth="0.3" strokeDasharray="1 1.5"/>
      ))}
      {stacks.map((pts, ki) => {
        const top = pts.map(p => `${p.x},${p.yTop}`).join(' L');
        const bot = [...pts].reverse().map(p => `${p.x},${p.yBot}`).join(' L');
        return (
          <path key={ki} d={`M${top} L${bot} Z`} fill={colors[ki]} opacity="0.85"/>
        );
      })}
    </svg>
  );
};

// ─── Bar chart (horizontal, used for disk usage by node) ──
const HBarChart = ({ items, max = 100 }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
    {items.map((it, i) => {
      const valid = isMetricNumber(it.value);
      const tone = valid && it.value >= 85 ? 'crit' : valid && it.value >= 70 ? 'warn' : '';
      return (
        <div key={i} style={{ display: 'grid', gridTemplateColumns: '92px 1fr 50px', gap: 10, alignItems: 'center' }}>
          <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-2)' }}>{it.label}</div>
          <div className="meter" style={{ height: 6 }}>
            <div className={`fill ${tone}`} style={{ width: valid ? (it.value / max * 100) + '%' : 0 }}/>
          </div>
          <div className="mono" style={{ fontSize: 11.5, color: tone === 'crit' ? '#ff8a80' : tone === 'warn' ? '#fbcb73' : 'var(--text-1)', textAlign: 'right' }}>
            {valid ? `${it.value.toFixed(it.value < 10 ? 1 : it.value < 100 ? 1 : 0)}%` : 'N/A'}
          </div>
        </div>
      );
    })}
  </div>
);

// ─── Line chart with multiple series ───────────────────
const LineChart = ({ data, series, height = 160, xLabels, yMax }) => {
  const w = 600;
  const h = height;
  const padL = 36, padR = 12, padT = 14, padB = 22;
  const ww = w - padL - padR;
  const hh = h - padT - padB;
  const all = series.flatMap(s => data.map(d => d[s.key]));
  const max = yMax || Math.max(...all, 1);
  const stepX = ww / Math.max(data.length - 1, 1);
  const yScale = v => padT + hh - (v / max) * hh;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{ width: '100%', height, display: 'block' }}>
      {/* y grid */}
      {[0, 0.25, 0.5, 0.75, 1].map(p => {
        const y = padT + hh * p;
        return (
          <g key={p}>
            <line x1={padL} x2={w - padR} y1={y} y2={y} stroke="var(--border-1)" strokeWidth="0.6" strokeDasharray={p === 1 ? '' : '2 3'}/>
            <text x={padL - 6} y={y + 3} textAnchor="end" fill="var(--text-4)" fontSize="9" fontFamily="var(--font-mono)">
              {Math.round(max * (1 - p))}
            </text>
          </g>
        );
      })}
      {/* x labels */}
      {data.map((d, i) => {
        if (i % Math.ceil(data.length / 8) !== 0 && i !== data.length - 1) return null;
        const x = padL + i * stepX;
        return (
          <text key={i} x={x} y={h - 6} textAnchor="middle" fill="var(--text-4)" fontSize="9" fontFamily="var(--font-mono)">
            {xLabels ? xLabels[i] : d.t || i}
          </text>
        );
      })}
      {series.map((s, si) => {
        const pts = data.map((d, i) => [padL + i * stepX, yScale(d[s.key])]);
        const path = pts.map((p, i) => (i === 0 ? `M${p[0]},${p[1]}` : `L${p[0]},${p[1]}`)).join(' ');
        const areaPath = path + ` L${pts[pts.length - 1][0]},${padT + hh} L${pts[0][0]},${padT + hh} Z`;
        const gid = 'lg' + si + Math.random().toString(36).slice(2, 6);
        return (
          <g key={si}>
            {s.fill && (
              <>
                <defs>
                  <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor={s.color} stopOpacity="0.25"/>
                    <stop offset="100%" stopColor={s.color} stopOpacity="0"/>
                  </linearGradient>
                </defs>
                <path d={areaPath} fill={`url(#${gid})`}/>
              </>
            )}
            <path d={path} stroke={s.color} strokeWidth="1.4" fill="none" strokeLinejoin="round"/>
          </g>
        );
      })}
    </svg>
  );
};

// ─── Donut ─────────────────────────────────────────────
const Donut = ({ segments, size = 100, thickness = 14, centerLabel, centerValue }) => {
  const r = size / 2 - thickness / 2 - 2;
  const c = size / 2;
  const total = segments.reduce((s, x) => s + (isMetricNumber(x.value) ? x.value : 0), 0);
  let offset = 0;
  const circumference = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <circle cx={c} cy={c} r={r} stroke="var(--bg-3)" strokeWidth={thickness} fill="none"/>
      {segments.map((seg, i) => {
        if (!total) return null;
        const len = (seg.value / total) * circumference;
        const dashOffset = -offset;
        offset += len;
        return (
          <circle
            key={i}
            cx={c} cy={c} r={r}
            stroke={seg.color}
            strokeWidth={thickness}
            fill="none"
            strokeDasharray={`${len} ${circumference}`}
            strokeDashoffset={dashOffset}
            transform={`rotate(-90 ${c} ${c})`}
            strokeLinecap="butt"
          />
        );
      })}
      {centerValue && (
        <text x={c} y={c - 2} textAnchor="middle" fill="var(--text-1)" fontSize="18" fontFamily="var(--font-mono)" fontWeight="500">
          {centerValue}
        </text>
      )}
      {centerLabel && (
        <text x={c} y={c + 13} textAnchor="middle" fill="var(--text-3)" fontSize="9.5" fontFamily="var(--font-mono)">
          {centerLabel}
        </text>
      )}
    </svg>
  );
};

// ─── Topology Node ─────────────────────────────────────
const TopologyNode = ({ host, selected, onClick }) => {
  const sparkColor =
    host.risk === 'critical' ? 'var(--danger)'
    : host.risk === 'high' ? 'var(--amber)'
    : host.risk === 'medium' ? '#fbcb73'
    : 'var(--success)';

  return (
    <div className={`node-card tone-${host.risk}` + (selected ? ' sel' : '')} onClick={onClick}>
      <div className="nc-head">
        <span className={`dot dot-${host.risk === 'critical' || host.risk === 'high' ? (host.risk === 'critical' ? 'danger' : 'amber') : 'success'} dot-pulse`} style={{ width: 6, height: 6, borderRadius: 999 }}/>
        <span className="nc-name">{host.hostname}</span>
      </div>
      <div className="nc-ip">{host.ip}</div>
      <Sparkline data={host.spark} color={sparkColor} height={18} width={120} strokeWidth={1.1}/>
      <div className="nc-meta">
        <span>cpu <span style={{ color: 'var(--text-1)' }}>{isMetricNumber(host.cpu) ? `${host.cpu.toFixed(0)}%` : 'N/A'}</span></span>
        <span>disk <span style={{ color: host.disk >= 85 ? '#ff8a80' : host.disk >= 70 ? '#fbcb73' : 'var(--text-1)' }}>{isMetricNumber(host.disk) ? `${host.disk.toFixed(0)}%` : 'N/A'}</span></span>
      </div>
    </div>
  );
};

// ─── Empty / Loading ───────────────────────────────────
const Empty = ({ icon = 'info', label }) => (
  <div className="empty">
    <Icon name={icon} size={20}/>
    <div>{label}</div>
  </div>
);

Object.assign(window, {
  Icon, Sparkline, RiskBadge, PermBadge, DryRunBadge, StatusPill, Meter,
  Drawer, StackedArea, HBarChart, LineChart, Donut, TopologyNode, Empty,
  isMetricNumber, metricText, RISK_LABEL,
});
