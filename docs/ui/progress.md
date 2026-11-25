# UI rebuild — progress

One entry per phase of `docs/ui/brief.md`, newest last. Each entry: branch, done, left, needs owner, needs backend.

## Needs backend
(nothing yet)

## Needs owner
(nothing yet)

## Known before phase 0
- `npm run lint` has 6 `react-hooks/refs` errors in the old case drawing (`CaseBlueprint.tsx`). Phase 2 deletes the drawing (see the brief), and lint must be green after that phase.
- The orange accent in `globals.css` is from the old design; phase 0 replaces all tokens.
