# Mohamed Ali Computer Store — Single Source of Truth for AI Agents

Read before making changes:
1. `docs/01-business.md` — business rules (any code violating this is a bug).
2. `docs/02-architecture.md` — modular monolith layout, frontend stack, decisions log.
3. `docs/04-engineering-standards.md` — code quality, tests, git, docs rules.
4. `docs/ui/design-system.md` — approved visual tokens, typography, and `components/ds/` primitives.
5. `docs/05-roadmap.md` & `docs/ui/progress.md` — current status and changelog.
6. `apps/web/AGENTS.md` — Next.js 16 version-specific guidance.

## Core Rules (All Agents)
- **Language & copy:** English is the default locale at `/`; **clear formal Arabic** at `/ar`. Every UI string lives in `apps/web/messages/en.json` and `ar.json` (never hard-coded). Store name `"Mohamed Ali Computer Store"` is never translated. Condition is only `"New"` / `"Used"` (`"جديد"` / `"مستعمل"`) — no grades, no hype/filler, no emoji in UI labels, no invented reviews/numbers, no internal `MA-xxxx` codes shown to customers.
- **Auth & security:** Email 6-digit OTP + Google ID-token only (never add passwords or SMS). Sensitive owner actions require `X-Step-Up-Code`. Audit log tables (`audit_entries`, `audit_days`, `security_audit_events`) are append-only and never deletable or resettable.
- **Backend (.NET 10 / PostgreSQL 17 / EF Core):** Vertical slices inside modules, rules in Domain, expected failures via `AppException` subclasses (mapped globally to ProblemDetails — not `Result<T>`), typed endpoint results (`TypedResults`), `TimeProvider` (never `DateTime.UtcNow`), `decimal` for money. Keep `packages/api-client/openapi.v1.json` in sync (`UPDATE_API_CONTRACT=1`).
- **Frontend (Next.js 16 / React 19 / Tailwind CSS v4):** Build on `apps/web/src/components/ds/` semantic tokens only (no hard-coded hex colors). Logical CSS (`ms-`, `me-`, `start`, `end`) for LTR & RTL, mobile-first (`360px` and `1440px`), both light & dark themes, WCAG AA contrast. Pure logic lives in `*-rules.ts` with `node --test` unit tests next to it.
- **Git & quality bar:** Work on a short feature/fix branch, never commit directly to `main`, never force-push, never commit secrets/logs/screenshots/build output. Before merging, verify `dotnet build` (0 warnings/errors), `npm run typecheck -w @mas/web`, `npm run lint -w @mas/web`, `npm test -w @mas/web`, and `npm run build -w @mas/web`. Update matching `docs/` in the same commit when behavior changes.
- **Communication:** Reply to the owner in concise Egyptian Arabic. Ask when a business decision is missing; never invent one.
