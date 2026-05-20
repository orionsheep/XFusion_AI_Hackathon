# AI Chat Page Upgrade

## Scope

This upgrade only touches the AI 问答 page and the necessary `/api/ai-chat` backend contract. It does not redesign Fleet Overview, Hosts, Incidents, Metrics, Remediation, Tasks, Audit, or Settings.

## Current File Locations

- Route: `/control-center/ai-chat`
- Static HTML entry: `src/controller/static/control-center/index.html`
- React source page: `src/controller/static/control-center/source/page-ai-chat.jsx`
- Served JavaScript bundle: `src/controller/static/control-center/assets/control_center_app.js`
- Source CSS: `src/controller/static/control-center/source/styles.css`
- Served CSS: `src/controller/static/control-center/assets/styles.css`
- Backend routes: `src/controller/api.rs`
- AI chat implementation: `src/controller/ai_chat.rs`

## Current API Calls

The browser only calls the Rust Controller:

- `GET /api/ai-chat/status`
- `POST /api/ai-chat`
- `GET /api/fleet/summary`
- `GET /api/hosts`
- `GET /api/events?limit=50`
- `GET /api/incidents`

The frontend never calls the model API and never receives an API key.

## Upgrade Summary

The AI 问答 page now presents the response as a FleetOps Agent Chat rather than a plain fallback text block:

- Top status bar: agent name, model mode, agent mode, context counts, safety boundary.
- Left composer: textarea, send, clear, refresh context, preset questions.
- Answer card: user question, answer, mode badge, agent mode badge, model, timestamp.
- Agent Trace: Intent Classification, Context Gathering, Tool Calls, Local Preanalysis, LLM Reasoning, Safety Review, Final Answer.
- Tool Calls: read-only Controller tools and local analysis tools.
- Evidence: host/event/incident/metric/AI-lite evidence tags.
- Suggested Actions: each action is marked dry-run only and manual-confirmation required.
- Safety Notes: fixed safety boundary plus backend safety review notes.
- Raw JSON: collapsible original `/api/ai-chat` response.

## Files Changed

- `src/controller/ai_chat.rs`
- `src/controller/api.rs`
- `src/controller/dashboard.rs`
- `src/controller/static/control-center/source/page-ai-chat.jsx`
- `src/controller/static/control-center/source/styles.css`
- `src/controller/static/control-center/assets/control_center_app.js`
- `src/controller/static/control-center/assets/styles.css`
- `docs/ai_chat_page_upgrade.md`
- `docs/ai_chat_agent_workflow.md`

## Build Note

After editing `source/page-ai-chat.jsx` or `source/styles.css`, regenerate the served static files:

```bash
CC=src/controller/static/control-center
TMP=/tmp/control-center-combined.jsx
: > "$TMP"
for f in data.js api-data.jsx components.jsx shell.jsx page-fleet.jsx page-host.jsx page-hosts.jsx page-incidents.jsx page-remediation.jsx page-tasks.jsx page-audit.jsx page-metrics.jsx demo-panel.jsx page-ai-chat.jsx app.jsx; do
  printf '\n/* ===== %s ===== */\n' "$f" >> "$TMP"
  cat "$CC/source/$f" >> "$TMP"
  printf '\n' >> "$TMP"
done
/tmp/control-center-build/node_modules/.bin/babel "$TMP" --presets @babel/preset-react --out-file "$CC/assets/control_center_app.js"
cp "$CC/source/styles.css" "$CC/assets/styles.css"
node --check "$CC/assets/control_center_app.js"
```
