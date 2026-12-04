# Copilot instructions

All agent instructions for this repo are in `AGENTS.md` at the repo root. Read it first, then the doc for your workstream in `docs/`.

- `web/public/data/*.json` must follow `docs/02_data_contract.md`.
- Use `web/src/lib/model.js` (economics) and `web/src/lib/scoring.js` (ranking) as they are.
- Web app: Vite + React + TypeScript, Tailwind + shadcn/ui, react-map-gl/maplibre, data from `web/public/data/`. No Next.js, no backend.
- Never invent coordinates; unverified sites keep `coord_verified: false`.
- Run `node --test "web/tests/*.test.mjs"` and `python pipeline/validate_contract.py` before saying you are done.
