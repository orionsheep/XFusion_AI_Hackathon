# AI Chat Agent Workflow

## Goal

The AI 问答 page is a FleetOps Agent Chat for the 15 VM Rust SysMonitor AI fleet. It is designed to look and behave like a Claude Agent SDK style workflow while preserving the project safety boundary: read Controller data, analyze, explain, and suggest dry-run remediation only.

## Claude Agent SDK Strategy

The official Claude Agent SDK npm package is available as `@anthropic-ai/claude-agent-sdk`, but the competition model endpoint is OpenAI-compatible:

```text
http://218.28.9.108:50053/v1/chat/completions
```

Reference: Anthropic's official Agent SDK overview documents installation as `@anthropic-ai/claude-agent-sdk` and describes API-key based authentication for SDK usage.

The Controller therefore uses an SDK-compatible `agent_workflow_adapter` as the stable main path. This adapter models the same public workflow shape expected from an agent system:

```text
intent -> context gathering -> tool calls -> local preanalysis -> LLM reasoning -> safety review -> final answer
```

This avoids introducing a brittle sidecar that depends on Anthropic credentials or SDK tools that can execute local workflows. If an official SDK sidecar is added later, it must remain read-only and may only call Controller API tools.

## Model API

The backend reads model settings only from environment variables:

```text
XFORGE_MODEL_BASE_URL / MODEL_BASE_URL
XFORGE_MODEL_NAME / MODEL_NAME
XFORGE_MODEL_API_KEY / MODEL_API_KEY
XFORGE_MODEL_API_STYLE / MODEL_API_STYLE
```

Defaults:

```text
base_url=http://218.28.9.108:50053/v1
model=xfusion/DeepSeek-V4-Flash
api_style=chat_completions
```

The browser never sees the API key. `/api/ai-chat/status` only reports whether a key is configured.

The model client now supports two OpenAI-compatible wire styles:

- `chat_completions`: `POST {base_url}/chat/completions`
- `responses`: `POST {base_url}/responses`

The public 18080 demo is currently configured through the user systemd environment to use:

```text
base_url=https://jmrai.net/v1
model=gpt-5.5
api_style=responses
```

The key is imported from runtime environment only and is not written into the repository.

## Controller Context Gathering

For every question, `/api/ai-chat` collects:

- fleet summary
- hosts
- recent events, limited to 50
- incidents, limited to 10
- AI-lite reports attached to events
- selected host, if `host_id` is provided
- selected incident, if `incident_id` is provided

If the local Controller state is empty, the existing fixed live adapter can read the 15 VM Controller context. It is not an arbitrary proxy.

## Tool Calls

The response includes `tool_calls` and `agent_trace.tool_calls`. These are internal read-only tools:

- `get_fleet_summary`
- `list_hosts`
- `get_recent_events`
- `get_incidents`
- `get_ai_lite_reports`
- `local_preanalysis`
- `safety_review`

Each tool call has:

- `tool_name`
- `input_summary`
- `output_summary`
- `evidence`

## Local Preanalysis

Before any LLM call, Rust rules rank and summarize:

- fleet health
- highest-risk host
- recent Critical/Warning events
- latest incident
- suggested priority
- dry-run and allowlist boundary

This makes fallback answers useful even when no API key is present.

## LLM Reasoning

If `use_llm=true` and an API key is configured, the Controller calls:

```text
POST {base_url}/chat/completions
```

with `stream=false` and a 60 second timeout.

The system prompt requires Chinese answers grounded in Controller evidence and forbids command execution, SSH, bypassing allowlists, or direct dangerous remediation.

## Safety Review

The final answer is scanned for unsafe suggestions including:

- `rm -rf`
- `kill -9`
- `pkill`
- `systemctl restart`
- `ssh`
- `ip link`
- `mount`
- `umount`
- `curl | bash`
- bypassing allowlist
- disabling safety checks

If detected, the response adds a safety note and reminds the operator that all remediation must go through dry-run, allowlist, and manual confirmation.

## Response Shape

`POST /api/ai-chat` returns:

```json
{
  "ok": true,
  "mode": "llm | fallback_no_api_key | fallback_api_error",
  "agent_mode": "agent_workflow_adapter",
  "model": "xfusion/DeepSeek-V4-Flash",
  "answer": "...",
  "intent": "highest_risk_host",
  "reasoning_steps_public": [
    {
      "name": "Intent Classification",
      "summary": "classified user intent as highest_risk_host",
      "status": "done",
      "evidence_count": 1,
      "evidence": ["intent=highest_risk_host"]
    }
  ],
  "tool_calls": [
    {
      "tool_name": "get_fleet_summary",
      "input_summary": "read fleet summary from Controller state or fixed 15 VM live proxy",
      "output_summary": "total_hosts=15, online_hosts=15",
      "evidence": ["context_source=15vm-live-proxy"]
    }
  ],
  "agent_trace": {
    "steps": [],
    "tool_calls": [],
    "safety_review": "checked command/SSH/allowlist boundary"
  },
  "evidence": [],
  "suggested_actions": [],
  "safety_notes": [],
  "used_context": {
    "hosts": 15,
    "events": 50,
    "incidents": 3,
    "ai_reports": 6
  },
  "error": null
}
```

## Frontend Display

`/control-center/ai-chat` renders:

- status bar
- question composer
- preset questions
- answer card
- Agent Trace
- Tool Calls
- Evidence
- Suggested Actions
- Safety Notes
- Used Context
- Raw JSON

No SSH terminal, arbitrary command input, or danger mode is exposed.
