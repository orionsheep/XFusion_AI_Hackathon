# AI Chat FleetOps Fix

## Current Implementation

- Handler: `src/controller/ai_chat.rs`.
- Routes:
  - `GET /api/ai-chat/status`
  - `POST /api/ai-chat`
- Frontend page: `src/controller/static/control-center/source/page-ai-chat.jsx`.
- Frontend bundle: `src/controller/static/control-center/assets/control_center_app.js`.

## Why It Was Fallback

The previous page showed `fallback_no_api_key` because the running Controller process did not have `XFORGE_MODEL_API_KEY` or `MODEL_API_KEY` in its environment. That is the correct safe behavior: the API key is not stored in frontend code, docs, evidence or git.

## Model Configuration

The backend reads configuration in this order:

```text
api_key: XFORGE_MODEL_API_KEY -> MODEL_API_KEY
base_url: XFORGE_MODEL_BASE_URL -> MODEL_BASE_URL -> http://218.28.9.108:50053/v1
model: XFORGE_MODEL_NAME -> MODEL_NAME -> xfusion/DeepSeek-V4-Flash
```

`GET /api/ai-chat/status` returns only whether the key is configured. It never returns the key or key fragments.

## FleetOps Workflow

`POST /api/ai-chat` performs:

1. `classify_user_intent` for fleet status, highest-risk host, incident summary, root cause, remediation suggestion, host detail, recent events, safety question or unknown.
2. `gather_context` from local Controller state; if local 18080 has no direct agents, it uses the fixed 15 VM Controller context.
3. `build_evidence` from fleet summary, hosts, events, incidents and AI-lite reports.
4. `local_preanalysis` ranks hosts/events/incidents and builds a Chinese fallback answer.
5. `build_llm_prompt` with compact context, avoiding API keys and raw secrets.
6. `call_model_if_available` using OpenAI-compatible Chat Completions.
7. `safety_review` for dangerous command suggestions.
8. Structured response with `answer`, `evidence`, `reasoning_steps_public`, `used_context`, `suggested_actions`, `safety_notes` and `mode`.

## Model API Call

```text
POST {base_url}/chat/completions
Authorization: Bearer <api_key>
Content-Type: application/json
```

Body:

```json
{
  "model": "xfusion/DeepSeek-V4-Flash",
  "messages": [
    { "role": "system", "content": "..." },
    { "role": "user", "content": "..." }
  ],
  "stream": false
}
```

The parser reads `choices[0].message.content`.

## Safety

- AI Chat only reads Controller data.
- It does not SSH.
- It does not execute shell commands.
- It cannot bypass allowlist.
- Any remediation is described as dry-run or manual confirmation only.
- Dangerous model suggestions are flagged in `safety_notes` and the answer is annotated.

## Current Validation

On the current 18080 process, no API key is configured, so:

```text
/api/ai-chat/status -> mode=fallback_no_api_key, model_configured=false
/api/ai-chat -> mode=fallback_no_api_key
```

The fallback response still uses live 15 VM context and returns structured evidence and safety notes.
