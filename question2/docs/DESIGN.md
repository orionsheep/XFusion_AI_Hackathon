# Design

## Source of truth
- Status: Active
- Last refreshed: 2026-05-18
- Primary product surfaces: local Web workbench, plan review, execution history, settings, help.
- Evidence reviewed: `README.md`, `src/safefile_agent/webapp.py`, `tests/test_webapp.py`, `variant_clone/index.html`, `variant_clone/styles.css`, `variant_clone/source-design-fullpage.png`.

## Brand
- Personality: precise, local-first, operational, safety-minded.
- Trust signals: explicit review/safe grouping, dry-run before execution, undo logs, report paths, no-delete policy.
- Avoid: decorative gradients, marketing hero copy, soft SaaS cards, hidden destructive actions.

## Product goals
- Goals: make scan, plan, preview, apply, undo, history, settings, OCR, and LLM status easy to find.
- Non-goals: changing filesystem behavior, adding new automation, introducing remote-first workflows.
- Success signals: users can identify the current root, current state, next action, risk groups, and last run id at a glance.

## Personas and jobs
- Primary personas: local users cleaning messy folders; judges reviewing the hackathon demo.
- User jobs: choose a root directory, scan, generate an explainable plan, inspect risk, preview/apply, undo, learn preferences.
- Key contexts of use: local browser, Windows paths, mixed Chinese and technical English labels.

## Information architecture
- Primary navigation: Workbench, Plan, History, Settings, Help.
- Core routes/screens: single embedded Web UI with page sections switched client-side.
- Content hierarchy: top system status; left command console; right operational workspace; review items before safe items.

## Design principles
- Principle 1: safety state must be more visible than visual polish.
- Principle 2: actions should read like an operator console: short labels, clear sequence, strong boundaries.
- Tradeoffs: dense grid layouts are acceptable because this is an operational tool, but mobile collapses to one column.

## Visual language
- Color: SYSTEMA-inspired black, white, and gray grid; sparse semantic fills for safe and review states.
- Typography: heavy sans display for product/system headings; monospace uppercase labels for operational metadata.
- Spacing/layout rhythm: 1px grid borders, full-width sections, no nested decorative cards.
- Shape/radius/elevation: square edges, no shadows, no rounded card stacks.
- Motion: minimal loading spinner and stepped progress bar only.
- Imagery/iconography: project-owned SafeFile logo in favicon/header only; UI uses text commands rather than illustrative art.

## Components
- Existing components to reuse: embedded IDs/data-testids in `INDEX_HTML`; existing JavaScript functions and API endpoints.
- New/changed components: SYSTEMA-style header grid, command panel, hero sequence, module grid, squared risk/history/settings panels.
- Variants and states: primary, secondary, warning buttons; review/safe pills; hidden/revealed workflow actions; loading progress.
- Token/component ownership: tokens live in the embedded CSS variables in `src/safefile_agent/webapp.py`.

## Accessibility
- Target standard: practical WCAG AA contrast and keyboard-reachable native controls.
- Keyboard/focus behavior: retain native buttons, inputs, textarea, select, details/summary controls.
- Contrast/readability: black on white or white on black for core text; semantic fills remain light with black text.
- Screen-reader semantics: keep landmarks, `aria-label`, `aria-live`, and status roles.
- Reduced motion and sensory considerations: motion is limited to progress/loading affordances.

## Responsive behavior
- Supported breakpoints/devices: desktop-first operator view; tablet and mobile collapse to one column.
- Layout adaptations: nav stacks, command panel moves above workspace, module/metric grids reduce to two then one column.
- Touch/hover differences: hover inversion is decorative; all actions remain visible and tappable without hover.

## Interaction states
- Loading: operation progress block plus loading button spinner.
- Empty: explicit empty blocks for plan groups and history.
- Error: chat bubble receives error text and status changes to error.
- Success: status changes to complete and metrics/workflow actions reveal.
- Disabled: action buttons dim while quick actions are busy.
- Offline/slow network, if applicable: API timeout message directs users to smaller folders or deep scan.

## Content voice
- Tone: concise, command-oriented, local-first.
- Terminology: use "scan", "plan", "preview", "apply", "undo", "review", "safe", and "run id" consistently.
- Microcopy rules: prefer one-line operational labels over explanatory paragraphs.

## Implementation constraints
- Framework/styling system: single Python-served HTML string in `src/safefile_agent/webapp.py`; no frontend build step.
- Design-token constraints: keep CSS variables local to `INDEX_HTML`; do not add dependencies.
- Performance constraints: static HTML/CSS/JS only; avoid large assets.
- Compatibility constraints: preserve existing element IDs, `data-testid`s, and API paths used by tests.
- Test/screenshot expectations: run `python -m unittest tests.test_webapp` and inspect a local browser screenshot after UI changes.

## Open questions
- [ ] Whether to add a dedicated visual regression artifact for the Web UI / owner: project maintainer / impact: future visual drift.
