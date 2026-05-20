# AI Chat Model API Integration

## Goal

The Control Center AI 问答 page is backed by a FleetOps AI Agent workflow in the Rust Controller. The browser only calls `/api/ai-chat` and `/api/ai-chat/status`; it never calls the model API and never sees the API key.

## Endpoints

```text
GET  /api/ai-chat/status
POST /api/ai-chat
```

`/api/ai-chat/status` returns:

```json
{
  "enabled": true,
  "model_configured": false,
  "base_url": "http://218.28.9.108:50053/v1",
  "model": "xfusion/DeepSeek-V4-Flash",
  "mode": "fallback_no_api_key"
}
```

No key, key prefix, key suffix or Authorization header is returned.

## Model API

OpenAI-compatible Chat Completions:

```text
POST ${XFORGE_MODEL_BASE_URL}/chat/completions
```

Default values:

```text
XFORGE_MODEL_BASE_URL=http://218.28.9.108:50053/v1
XFORGE_MODEL_NAME=xfusion/DeepSeek-V4-Flash
```

Supported environment variables:

```text
XFORGE_MODEL_BASE_URL / MODEL_BASE_URL
XFORGE_MODEL_NAME / MODEL_NAME
XFORGE_MODEL_API_KEY / MODEL_API_KEY
```

Only runtime environment variables may contain the real API key. `.env.example` contains only placeholders, and `.env*` files are ignored except `.env.example`.

The Controller uses a server-side `reqwest` client with proxy disabled, HTTP/1, a 30 second per-request timeout, three short retries, `stream=false`, and a bounded `max_tokens` request. If the external model endpoint times out or returns a non-success status, `/api/ai-chat` returns `fallback_api_error` with the local FleetOps answer instead of failing the page.

## Workflow

1. Gather fleet summary, hosts, recent events, incidents and AI-lite reports.
2. Classify the user question intent.
3. Build local preanalysis and evidence.
4. If an API key exists and `use_llm=true`, call the model.
5. If no key exists, return `fallback_no_api_key`.
6. If the model request fails, return `fallback_api_error` with the local answer.
7. Run safety review and return structured `safety_notes`.

## Response

```json
{
  "ok": true,
  "mode": "llm",
  "model": "xfusion/DeepSeek-V4-Flash",
  "answer": "...",
  "evidence": ["..."],
  "reasoning_steps_public": ["..."],
  "used_context": {
    "hosts": 15,
    "events": 50,
    "incidents": 10,
    "ai_reports": 0,
    "source": "15vm-live-proxy"
  },
  "suggested_actions": ["..."],
  "safety_notes": ["..."],
  "error": null
}
```

## Safety Boundary

The system prompt requires Chinese answers based only on Controller data. AI cannot execute commands, cannot SSH, cannot bypass allowlist, and can only suggest remediation dry-run or manual confirmation.
