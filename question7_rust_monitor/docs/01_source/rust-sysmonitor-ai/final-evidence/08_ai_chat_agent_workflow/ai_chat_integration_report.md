# AI Chat FleetOps Agent Workflow Evidence

- `/api/ai-chat/status` is available.
- Current Controller process is running with a runtime-only model API key from process environment, so `model_configured=true` and mode is `llm_available`.
- `/api/ai-chat` successfully returned `mode=llm` with model `xfusion/DeepSeek-V4-Flash`.
- Model API calls use a server-side reqwest client with no proxy, HTTP/1, three short retries and a bounded `max_tokens` request to reduce intermittent endpoint timeouts.
- `/api/ai-chat` reads 15 VM live Controller context through the fixed live context path when local 18080 has no direct agents.
- Runtime context used by AI Chat contains 15 hosts, 50 recent events and 10 incidents.
- Live hosts validation reports 15/15 latest metrics for CPU, memory, disk, FD and zombie count; role unknown count is 0.
- Fallback response includes answer, evidence, used_context, reasoning_steps_public, suggested_actions and safety_notes.
- Model API integration is implemented through server-side reqwest POST to `{base_url}/chat/completions` with `Authorization: Bearer <env key>`.
- Frontend only calls `/api/ai-chat` and `/api/ai-chat/status`; it does not call the model endpoint directly.
- API key is not returned in status, response, docs or evidence.
- API key safety scan result: `api_key_like_files=0`.
- Public endpoint validation returned `mode=llm_available` from `http://39.107.221.247:18080/api/ai-chat/status`.

To enable LLM mode, start Controller with:

```bash
export XFORGE_MODEL_BASE_URL="http://218.28.9.108:50053/v1"
export XFORGE_MODEL_NAME="xfusion/DeepSeek-V4-Flash"
export XFORGE_MODEL_API_KEY="<runtime key>"
```
