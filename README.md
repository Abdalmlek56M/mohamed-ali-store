# Mohamed Ali Computer Store

Online store + back-office for Mohamed Ali — new/used PC hardware, PC builds and services in Egypt.

| | |
|---|---|
| Backend | .NET 10 modular monolith · PostgreSQL 17 · EF Core |
| Frontend | Next.js 16 (App Router, React 19, Tailwind CSS v4, English at `/`, Formal Arabic at `/ar`) |
| Design System | [docs/ui/design-system.md](docs/ui/design-system.md) (Navy + Brand Blue, Inter + Montserrat + Noto Kufi Arabic) |

## Docs (read in this order)
1. [Business & rules](docs/01-business.md) — what the store does and the rules code must follow
2. [Architecture](docs/02-architecture.md) — modules, layers, cross-cutting, decisions
3. [Security](docs/03-security.md) — controls in place, rules, open gaps
4. [Engineering standards](docs/04-engineering-standards.md) — code, tests, git, docs
5. [Roadmap](docs/05-roadmap.md) — phases and current status
6. [Operations](docs/06-operations.md) — run, migrate, test, deploy
7. [Launch Runbook](docs/11-launch-runbook.md) — step-by-step owner launch guide

## Repository layout
```
apps/web                     Next.js 16 storefront, account, cashier POS & admin ERP
packages/api-client          OpenAPI 3.1 contract (openapi.v1.json) + typed fetch client
src/Host/HardwareStore.Api   API host (composition root)
src/Modules/*                feature modules
src/Common/*                 shared building blocks (audit, exports, backup, reset)
tests/HardwareStore.Api.Tests integration tests (real PostgreSQL)
deploy/                      production Docker Compose, nginx & offsite backup scripts
docker/postgres              database init scripts
docs/                        the only documentation
```
