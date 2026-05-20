from __future__ import annotations

import json
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

from .metrics import clamp, open_answer_score


DEFAULT_SYSTEM_PROMPT = """你是PPT问答Benchmark的客观评审器。请只根据题目、标准答案、要点和参赛答案判断准确率。
评分必须客观、一致、严格：事实错误、遗漏关键点、引入文档外臆断都要扣分。
只输出JSON，不要输出Markdown。"""


class LLMJudge:
    def __init__(self, config: dict[str, Any]):
        self.config = config or {}
        self.enabled = bool(self.config.get("enabled", False))
        self.method = self.config.get("method", "llm")
        self.fallback_on_error = bool(self.config.get("fallbackOnError", True))
        self.url = str(self.config.get("url", "")).strip()
        self.model = str(self.config.get("model", "")).strip()
        self.api_key = str(self.config.get("apiKey", "")).strip()
        self.timeout_seconds = float(self.config.get("timeoutSeconds", 60))
        self.max_retries = int(self.config.get("maxRetries", 1))
        self.temperature = float(self.config.get("temperature", 0))
        self.system_prompt = self.config.get("systemPrompt") or DEFAULT_SYSTEM_PROMPT

    def score_open_answer(self, task: dict[str, Any], prediction: Any, gold_item: dict[str, Any]) -> dict[str, float | str]:
        local_score = open_answer_score(prediction, gold_item)
        if not self.enabled or self.method == "key_points":
            return local_score
        if not self.url or not self.model or not self.api_key:
            return self._handle_error("LLM judge config requires url, model and apiKey.", local_score)

        try:
            llm_score = self._request_score(task, prediction, gold_item)
        except (OSError, ValueError, KeyError, urllib.error.URLError) as exc:
            return self._handle_error(str(exc), local_score)

        if self.method == "hybrid":
            weight = clamp(float(self.config.get("llmWeight", 0.7)))
            final_score = weight * llm_score["llmScore"] + (1 - weight) * local_score["answerScore"]
        else:
            final_score = llm_score["llmScore"]

        return {
            "answerScore": clamp(final_score),
            "llmScore": llm_score["llmScore"],
            "llmReason": llm_score["llmReason"],
            "localKeyPointScore": local_score.get("keyPointScore", local_score.get("answerScore", 0.0)),
            "localForbiddenPenalty": local_score.get("forbiddenPenalty", 0.0),
            "judgeMethod": self.method,
        }

    def _request_score(self, task: dict[str, Any], prediction: Any, gold_item: dict[str, Any]) -> dict[str, Any]:
        payload = self._build_payload(task, prediction, gold_item)
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        headers = self._build_headers()
        last_error = None
        for attempt in range(self.max_retries + 1):
            try:
                request = urllib.request.Request(self._completion_url(), data=body, headers=headers, method="POST")
                with urllib.request.urlopen(request, timeout=self.timeout_seconds) as response:
                    data = json.loads(response.read().decode("utf-8"))
                return self._parse_response(data)
            except (OSError, ValueError, KeyError, urllib.error.URLError) as exc:
                last_error = exc
                if attempt < self.max_retries:
                    time.sleep(0.5 * (attempt + 1))
        raise ValueError(f"LLM judge request failed: {last_error}")

    def _build_payload(self, task: dict[str, Any], prediction: Any, gold_item: dict[str, Any]) -> dict[str, Any]:
        user_prompt = self._build_prompt(task, prediction, gold_item)
        if self._uses_anthropic_messages():
            return {
                "model": self.model,
                "max_tokens": int(self.config.get("maxTokens", 512)),
                "temperature": self.temperature,
                "system": self.system_prompt,
                "messages": [{"role": "user", "content": user_prompt}],
            }
        return {
            "model": self.model,
            "temperature": self.temperature,
            "messages": [
                {"role": "system", "content": self.system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "response_format": {"type": "json_object"},
        }

    def _build_headers(self) -> dict[str, str]:
        if self._uses_anthropic_messages():
            return {
                "x-api-key": self.api_key,
                "anthropic-version": str(self.config.get("anthropicVersion", "2023-06-01")),
                "Content-Type": "application/json",
            }
        return {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }

    def _build_prompt(self, task: dict[str, Any], prediction: Any, gold_item: dict[str, Any]) -> str:
        key_points = [
            {
                "point": point.get("point", ""),
                "weight": point.get("weight", 0),
                "aliases": point.get("aliases", []),
            }
            for point in gold_item.get("keyPoints", [])
        ]
        rubric = {
            "scoreRange": "0到1之间的小数，1表示完全正确，0表示完全错误",
            "mainCriteria": [
                "是否覆盖标准答案中的核心事实和推理关系",
                "是否覆盖给定keyPoints中的关键要点",
                "是否存在与标准答案矛盾的内容",
                "是否引入文档外臆断或无依据结论",
                "表达顺序和措辞不同不扣分，语义等价即可",
            ],
            "outputJson": {
                "score": 0.0,
                "reason": "不超过80字的中文理由",
                "matchedKeyPoints": ["命中的要点"],
                "missingKeyPoints": ["遗漏的要点"],
            },
        }
        prompt = {
            "questionId": task.get("id"),
            "question": task.get("question", ""),
            "referenceAnswer": gold_item.get("correctAnswer", ""),
            "keyPoints": key_points,
            "forbiddenPatterns": gold_item.get("forbiddenPatterns", []),
            "participantAnswer": prediction,
            "rubric": rubric,
        }
        return json.dumps(prompt, ensure_ascii=False, indent=2)

    def _completion_url(self) -> str:
        url = self.url.rstrip("/")
        if self._uses_anthropic_messages():
            if url.endswith("/messages"):
                return url
            return f"{url}/messages"
        if url.endswith("/chat/completions"):
            return url
        parsed = urllib.parse.urlparse(url)
        if parsed.path in ("", "/"):
            return f"{url}/v1/chat/completions"
        return f"{url}/chat/completions"

    def _parse_response(self, data: dict[str, Any]) -> dict[str, Any]:
        content = self._response_content(data)
        parsed = self._loads_json_object(content)
        score = parsed.get("score", parsed.get("accuracy", parsed.get("answerScore")))
        if score is None:
            raise ValueError("LLM judge response missing score.")
        return {
            "llmScore": clamp(float(score)),
            "llmReason": str(parsed.get("reason", ""))[:300],
        }

    def _response_content(self, data: dict[str, Any]) -> str:
        if "choices" in data:
            return data["choices"][0]["message"]["content"]
        if "content" in data:
            parts = data.get("content") or []
            if isinstance(parts, str):
                return parts
            return "".join(str(part.get("text", "")) for part in parts if isinstance(part, dict))
        raise KeyError("LLM judge response missing content.")

    def _uses_anthropic_messages(self) -> bool:
        return "/anthropic/" in self.url or self.url.rstrip("/").endswith("/anthropic/v1")

    def _loads_json_object(self, content: str) -> dict[str, Any]:
        try:
            return json.loads(content)
        except json.JSONDecodeError:
            start = content.find("{")
            end = content.rfind("}")
            if start == -1 or end == -1 or end <= start:
                raise
            return json.loads(content[start : end + 1])

    def _handle_error(self, message: str, local_score: dict[str, float]) -> dict[str, float | str]:
        if not self.fallback_on_error:
            return {
                "answerScore": 0.0,
                "llmScore": 0.0,
                "llmReason": "",
                "judgeMethod": self.method,
                "judgeError": message,
            }
        result = dict(local_score)
        result["judgeMethod"] = "key_points_fallback"
        result["judgeError"] = message
        return result
