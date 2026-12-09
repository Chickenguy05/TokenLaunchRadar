# Token Launch Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Chickenguy05/TokenLaunchRadar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Chickenguy05/TokenLaunchRadar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

An offline research dashboard for the sealed DefiLlama snapshot dated 2026-11-14. It reconciles all 758 records and retains all 40 watchlist entries. A ranked value is a conditional market-cap proxy for a distinct issuance at snapshot fundamentals. The dashboard shows the supporting data, scope conflicts, held-out errors, rank stability and the cost of read-only research.

The project follows the [Token Launch Radar challenge brief](https://make.fun/bounty/token-radar-01). The [project license](LICENSE) covers the source code.

## Run locally

Use Node 22.18.0 or later and the input from the [public competition kit](https://make.fun/c/token-radar-01/kit). No runtime dependencies are required.

```powershell
node main.ts --input .work/token-radar-01-kit/input --output out
node --test tests/radar.test.ts
node scripts/browser-check.mjs out
./scripts/verify.ps1 -Node node
```

Open `out/dashboard/index.html` directly from disk. The page refits and recomputes the ledger and board before comparing them with the build projection. Rankings, a detail route for every row, the ledger and the evidence view are available offline. Comparison and hypothetical scenario sorting preserve the original rank. Saved rows use local storage when the browser supports it.

The grader paths are `/input/snapshot.json` and `/output`. Use flags or `MAKEFUN_INPUT_DIR` and `MAKEFUN_OUTPUT_DIR` to override them. The browser verifier uses the local Chrome executable. Set `RADAR_CHROME` for another Chromium path. The tool launches a separate temporary profile under `.work` and blocks remote browser requests.

```powershell
node main.ts --input .work/token-radar-01-kit/input --output .work/preview --preview
node scripts/browser-check.mjs .work/preview --capture
node scripts/evidence-check.mjs .work/baseline-d516c83/output
```

Capture uses an unmodified Chrome viewport at 1440 × 900. The baseline tooling can regenerate its input from commit `d516c83` in a separate checkout using the same kit. See [Experiments](EXPERIMENTS.md), [Data audit](DATA_AUDIT.md), [Validation](VALIDATION.md) and [Local review](FINAL_REPORT.md).

## Outputs

| Path | Contents |
| --- | --- |
| `board.json` | Ranked eligible and watchlist rows, underlying evidence, uncertainty and plans |
| `audit.json` | One primary state per snapshot slug, flags, reasons, model metrics and missingness |
| `data.js` | Sealed inputs and a compact projection of the finalized board and ledger |
| `evidence.js` | Reviewed product material and read-only research questions |
| `dashboard/` | Shared fitting, validation, eligibility, plan and scenario logic and the offline interface |
| `dossier.json` | Dashboard source and browser captures assembled with the kit helper |

The official scorer and pairwise grading are server-side. This is a local research build. See [competition requirements](COMPETITION_RULES.md) for the status of external steps.
