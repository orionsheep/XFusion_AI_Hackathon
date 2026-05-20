from __future__ import annotations

import json

from memory_agent.hermes_client import HermesChatClient


def main() -> None:
    client = HermesChatClient()
    response = client.complete(
        [
            {
                "role": "system",
                "content": "Return strict JSON only.",
            },
            {
                "role": "user",
                "content": 'Reply with {"answer":["ok"]} if you can read this.',
            },
        ],
        response_format_json=True,
    )
    print(json.dumps({"config": client.config.public_dict(), "response": response}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
