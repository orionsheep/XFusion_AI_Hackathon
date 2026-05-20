#!/usr/bin/env bash
set -euo pipefail
python3 -m ppt_benchmark_evaluator.cli \
  --gold ../json/answer_set.json \
  --submission ../json/question_set.json \
  --output quick_test_report.json >/dev/null
python3 - <<'INNERPY'
import json
r=json.load(open('quick_test_report.json',encoding='utf-8'))
print({'itemCount': len(r['items']), 'objectiveScore': r['objectiveScore'], 'maxObjectiveScore': r.get('maxObjectiveScore'), 'normalizedScore': r.get('normalizedScore'), 'teamId': r['teamId']})
INNERPY
