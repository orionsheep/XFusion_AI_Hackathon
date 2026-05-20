// Shared widgets: MetricCard, RunStepper, LogConsole, AbilityRadar, Badge, JsonViewer, etc.

function MetricCard({ label, value, unit, delta, deltaKind = "neutral", corner }) {
  return (
    <div className="metric">
      {corner && <div className="metric-corner">{corner}</div>}
      <div className="metric-label">{label}</div>
      <div className="metric-value">
        {value}{unit && <span className="unit">{unit}</span>}
      </div>
      {delta && <div className={`metric-delta ${deltaKind}`}>{delta}</div>}
    </div>
  );
}

function Badge({ kind, children }) {
  return <span className={`badge ${kind || ""}`}>{children}</span>;
}

function Bar({ value, max = 100, kind = "" }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div className="bar">
      <div className={`bar-fill ${kind}`} style={{ width: pct + "%" }}></div>
    </div>
  );
}

function Stepper({ steps, runningIdx, doneIdx }) {
  return (
    <div className="stepper">
      {steps.map((s, i) => {
        let state = "pending";
        if (i < doneIdx) state = "done";
        else if (i === runningIdx) state = "running";
        else if (i === doneIdx && doneIdx === steps.length) state = "done";
        return (
          <div className={`step ${state}`} key={s.id || i}>
            <div className="step-dot">
              {state === "done" ? "✓" : (s.id ?? i + 1)}
            </div>
            <div>
              <div className="step-name">{s.name}</div>
              <div className="step-meta">{s.file} → <span style={{color:"#64748B"}}>{s.artifact}</span></div>
            </div>
            <div className="step-time">
              {state === "done" ? (s.time || "0.0s") : state === "running" ? "运行中..." : "待处理"}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function LogConsole({ lines, cursor }) {
  const ref = React.useRef(null);
  const tagName = tag => ({ info: "信息", warn: "提醒", error: "错误", ok: "完成" }[tag] || tag);
  React.useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [lines.length]);
  return (
    <div className="log" ref={ref}>
      {lines.map((l, i) => (
        <div className="log-line" key={i}>
          <span className="log-time">{l.t}</span>
          <span className={`log-tag ${l.tag}`}>[{tagName(l.tag)}]</span> {l.msg}
        </div>
      ))}
      {cursor && <div className="log-line log-cursor"><span className="log-time">··:··:··</span><span className="log-tag info">[信息]</span> </div>}
    </div>
  );
}

// Radar chart in SVG
function AbilityRadar({ abilities, size = 260 }) {
  const cx = size / 2, cy = size / 2;
  const R = size * 0.36;
  const N = abilities.length;
  const angleFor = (i) => (-Math.PI / 2) + (i * 2 * Math.PI / N);
  const point = (r, i) => {
    const a = angleFor(i);
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  };
  // grid rings
  const rings = [0.25, 0.5, 0.75, 1].map(f => {
    const pts = Array.from({length: N}, (_, i) => point(R * f, i).join(",")).join(" ");
    return <polygon key={f} points={pts} fill="none" stroke="#E2E8F0" strokeWidth={1} />;
  });
  // axes
  const axes = abilities.map((_, i) => {
    const [x, y] = point(R, i);
    return <line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke="#E2E8F0" strokeWidth={1} />;
  });
  // data polygon
  const dataPts = abilities.map((a, i) => point(R * (a.score / 100), i).join(",")).join(" ");
  // labels
  const labels = abilities.map((a, i) => {
    const [x, y] = point(R + 26, i);
    return (
      <g key={i}>
        <text x={x} y={y} textAnchor="middle" dominantBaseline="middle" fontSize="11" fontFamily="Inter, sans-serif" fontWeight="600" fill="#0F172A">
          {a.name}
        </text>
        <text x={x} y={y + 13} textAnchor="middle" dominantBaseline="middle" fontSize="10" fontFamily="JetBrains Mono, monospace" fill="#64748B">
          {a.score.toFixed(1)}
        </text>
      </g>
    );
  });
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      {rings}
      {axes}
      <polygon points={dataPts} fill="rgba(37,99,235,0.18)" stroke="#2563EB" strokeWidth={1.5} />
      {abilities.map((a, i) => {
        const [x, y] = point(R * (a.score / 100), i);
        return <circle key={i} cx={x} cy={y} r={3.5} fill="#2563EB" stroke="#fff" strokeWidth={1.5} />;
      })}
      {labels}
    </svg>
  );
}

function JsonView({ obj }) {
  function render(v, indent = 0) {
    const pad = "  ".repeat(indent);
    if (v === null) return <span className="v-null">null</span>;
    if (typeof v === "string") return <span className="v-str">"{v}"</span>;
    if (typeof v === "number") return <span className="v-num">{v}</span>;
    if (typeof v === "boolean") return <span className="v-bool">{String(v)}</span>;
    if (Array.isArray(v)) {
      if (v.length === 0) return "[]";
      return (
        <>{"[\n"}
          {v.map((item, i) => (
            <React.Fragment key={i}>
              {"  ".repeat(indent + 1)}{render(item, indent + 1)}{i < v.length - 1 ? "," : ""}{"\n"}
            </React.Fragment>
          ))}
          {pad}{"]"}
        </>
      );
    }
    if (typeof v === "object") {
      const entries = Object.entries(v);
      if (entries.length === 0) return "{}";
      return (
        <>{"{\n"}
          {entries.map(([k, val], i) => (
            <React.Fragment key={k}>
              {"  ".repeat(indent + 1)}<span className="k-str">"{k}"</span>: {render(val, indent + 1)}{i < entries.length - 1 ? "," : ""}{"\n"}
            </React.Fragment>
          ))}
          {pad}{"}"}
        </>
      );
    }
    return String(v);
  }
  return <pre className="json">{render(obj)}</pre>;
}

function Callout({ kind = "info", icon = "i", children }) {
  return (
    <div className={`callout ${kind}`}>
      <span className="callout-icon">{icon}</span>
      <div>{children}</div>
    </div>
  );
}

function Seg({ items, value, onChange }) {
  return (
    <div className="seg">
      {items.map(it => (
        <div
          key={it.value}
          className={`seg-item ${value === it.value ? "active" : ""}`}
          onClick={() => onChange(it.value)}
        >{it.label}</div>
      ))}
    </div>
  );
}

function PageHead({ kicker, title, sub, actions }) {
  return (
    <div className="page-head">
      <div>
        {kicker && <div className="page-kicker">{kicker}</div>}
        <div className="page-title">{title}</div>
        {sub && <div className="page-sub">{sub}</div>}
      </div>
      {actions && <div style={{display:"flex", gap:8, alignItems:"center"}}>{actions}</div>}
    </div>
  );
}

Object.assign(window, {
  MetricCard, Badge, Bar, Stepper, LogConsole, AbilityRadar,
  JsonView, Callout, Seg, PageHead,
});
