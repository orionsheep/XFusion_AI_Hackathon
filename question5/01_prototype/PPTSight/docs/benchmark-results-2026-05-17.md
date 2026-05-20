# Benchmark Results 2026-05-17

This run used the local official evaluator with `question_set.json` for answer generation and `answer_set.json` only for scoring.

## Summary

| Metric | Before | After | Change |
| --- | ---: | ---: | ---: |
| normalizedScore | 46.3027 | 52.9530 | +6.6503 |
| objectiveScore | 25.4665 / 55.0 | 29.1242 / 55.0 | +3.6577 |
| answerMean | 0.409330 | 0.482483 | +0.073153 |

`retrieval` is excluded from the effective max score because the provided answer set has no `goldEvidence`.

## Exact Match By Type

| Question type | Before | After | Change |
| --- | ---: | ---: | ---: |
| true_false | 168 / 228, 73.68% | 168 / 228, 73.68% | 0 |
| single_choice | 102 / 245, 41.63% | 141 / 245, 57.55% | +39 exact |
| multiple_choice | 24 / 233, 10.30% | 45 / 233, 19.31% | +21 exact |
| short_answer | 19 / 218, 8.72% | 32 / 218, 14.68% | +13 exact |
| open_ended | 0 / 192, 0.00% | 0 / 192, 0.00% | 0 |

## What Changed

- Added local legacy `.ppt` binary text fallback, including UTF-16LE text recovery, noise filtering, and support for repeated slide markers.
- Improved choice questions by retrieving evidence per option and scoring options against all relevant hits.
- Improved short answers by ranking all numeric candidates, preserving comparators and currency values such as `>85%` and `<$500`.

## Verification

- `python -m pytest tests -v`: 19 passed.
- `npm --prefix frontend run build`: passed.
- Official evaluator output: `normalizedScore = 52.9530`.
