# CLAUDE.md

All agent instructions for this repo are in [AGENTS.md](AGENTS.md). Read it first, then the doc for your workstream in `docs/`.

Key rules in one line each:

- `web/public/data/*.json` must follow `docs/02_data_contract.md`; change it only as AGENTS.md rule 1 describes.
- Use `web/src/lib/model.js` (economics) and `web/src/lib/scoring.js` (ranking) as they are; do not re-implement them.
- Never invent coordinates; unverified sites keep `coord_verified: false`.
- Run `node --test "web/tests/*.test.mjs"` and `python pipeline/validate_contract.py` before saying you are done.
