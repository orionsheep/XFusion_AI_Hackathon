# Events Per Minute Validation

- Source: `/api/control-center/live/events?limit=100`
- Events sampled: 100
- Parseable timestamps: 100
- Current computed events/min: 100
- Rule: count only events whose timestamp is within the last 60 seconds; do not use cumulative host event_count.
- The previous 115xxx-style value was caused by treating cumulative event counters like a rate; the frontend now only counts recent event timestamps.
