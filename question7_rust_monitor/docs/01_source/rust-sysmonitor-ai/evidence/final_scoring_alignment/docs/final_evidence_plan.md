# Final Evidence Plan

## Evidence Sources

Use existing stage evidence and summaries:

```text
docs/stage3a_summary.md
docs/stage3b_summary.md
docs/stage3c_summary.md
docs/stage4_summary.md
docs/stage5_summary.md
docs/stage5_5_summary.md
docs/stage6_scoring_alignment.md
```

Use captured evidence directories:

```text
evidence/stage5_5_15vm/
evidence/stage6_remote_task_ssh_deployment/
```

## Required Final Evidence

Collect or verify:

- `cargo fmt --check`
- `cargo build`
- `cargo test`
- 15 VM Fleet summary
- 15 VM hosts list
- recent events
- incidents
- dashboard HTML
- Stage 6 task list
- Stage 6 audit log
- Stage 6 dangerous command rejection

## Final Validation Command

Run:

```bash
scripts/run_final_validation.sh --controller http://192.168.150.10:8080
```

This creates:

```text
evidence/final_validation/
```

## Evidence Package

Recommended final package contents:

```text
docs/
evidence/stage5_5_15vm/
evidence/stage6_remote_task_ssh_deployment/
evidence/final_validation/
scripts/run_final_validation.sh
```

## Safety Notes

Final validation must not:

- execute real remediation
- run Danger Mode
- run arbitrary SSH commands
- modify network interfaces
- kill processes
- delete unknown paths

All Stage 6 validation remains Safe Mode dry-run only.
