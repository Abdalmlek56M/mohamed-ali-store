# Instructions for Gemini

Follow `AGENTS.md` (single source of truth for this repository) alongside `docs/ui/design-system.md`, `docs/01-business.md`, `docs/04-engineering-standards.md`, and `apps/web/AGENTS.md`.

- The UI rebuild is complete and live on `apps/web/src/components/ds/`. Extend and maintain existing screens using `components/ds/` tokens and primitives — do not rewrite finished screens or introduce legacy styles.
- Keep `en.json` and `ar.json` in 100% parity (English default at `/`, clear formal Arabic at `/ar`), check `360px` & `1440px` in both light and dark themes, run typecheck/lint/tests/build before merging, and log completed work in `docs/ui/progress.md`.

Before resuming delivery work, read [Neon's acceptance feedback](docs/neon-review.md), the [active checkpoint](docs/delivery-checkpoint.md) and [delivery plan](docs/07-delivery-plan.md). Record observed browser outcomes separately from build and unit test results.
