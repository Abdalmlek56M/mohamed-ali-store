# Instructions for AI agents working on Mohamed Ali Computer Store

Read first: `docs/01-business.md`, `docs/02-architecture.md`, `docs/04-engineering-standards.md`, `docs/05-roadmap.md`.

- Work on the next unchecked roadmap step only; tick it and update docs in the same commit.
- Follow the standards: vertical slices inside modules, rules in Domain, `Result` errors, no duplication, no dead code.
- Customer-facing text follows `docs/01-business.md §2` (only "جديد"/"مستعمل", no grades, no "final price" explanations).
- Auth is email OTP + Google only. No passwords, no SMS.
- Cost discipline: read big files once; no polling loops; don't re-run builds/tests without a change; run module tests while working and the full suite before committing shared changes.
- Never commit secrets, archives, logs, screenshots, or generated output.
- Missing business decision → ask the owner; don't invent one.
- Reply to the owner in Egyptian Arabic, short and clear.

## Who does what
- **Claude (lead engineer):** backend, API contract, architecture, reviews and merges every branch.
- **Gemini (UI agent):** the UI rebuild in `apps/web`, by the rules in `GEMINI.md` and the spec in `docs/ui/brief.md`, one phase per branch `ui/phase-N-*`.
- **Review of a UI branch:** diff against `main`; reject changes to logic files, API contract, backend or routes; run typecheck, lint, unit tests and build; look at the phase's pages at 360 / 1440 px in both themes; then merge.
