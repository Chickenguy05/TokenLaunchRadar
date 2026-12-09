# Validation

## Sealed inputs and reproducibility

The saved manifest and unpacked manifest are byte-identical. All 20 manifest members match their sizes and SHA-256. The checked-in vendor helper matches the kit starter helper (`9ca51b6e5cd84fe46cb0efa61e2ea99365a1fb0e21f2b75e6007f977f0dc326e`). Node reports 22.18.0 and its executable matches the published Windows SHA-256 saved with the kit inputs.

The baseline `d516c83` passed 8 unit tests and produced 10 identical files across two runs (356 and 443 ms; 72.3 and 72.7 MiB). The saved baseline dossier is 499,931 bytes and contains app.css, app.js and index.html. Baseline test logs, run manifest and output are under `.work/baseline-d516c83`.

The upgrade passed 14 tests and emitted 15 byte-identical outputs in two clean Node 22.18.0 runs. Windows PowerShell was pinned to one logical CPU (affinity mask 1). Node's permission model allowed writes only to each independent output directory. Elapsed times were 1,549 and 1,881 ms, with measured peak RSS of 83.1 and 86.1 MiB. Exact Linux sandbox isolation and a hard 1 GiB cap were unavailable. Build time excludes browser capture and evidence tooling.

| Artifact | Result |
| --- | ---: |
| Dashboard | 7 files, 64,800 bytes |
| Board | 176 rows, 504,121 bytes |
| Dossier text | 65,380 UTF-8 bytes, all seven files whole |
| Dossier JSON | 539,671 bytes, exactly equal to the vendor rebuild |
| Screenshot 1 | 1440 × 900, 117,005 bytes |
| Screenshot 2 | 1440 × 900, 119,191 bytes |
| Screenshot 3 | 1440 × 900, 118,062 bytes |

Dossier SHA-256: `f41b7d4914197d6ef03cc27d727db4a5e0850dfe3370663db00cf1eb703b7c61`. The verifier checks every output hash, all board rows and farm-step limits, image bytes and SHA-256 inside the dossier, and the complete source of each dashboard file. Required functions include `classify`, `fitValuation`, `validateModels`, `rankBootstrap`, `buildPlan`, `scenarioValue` and `verifyProjection`. Text files use LF in Git to keep the smallest remaining byte budget reproducible. Full local output: `.work/final-verification.json`.

## Browser and screenshot evidence

The Chrome DevTools test executed from `file://` with remote requests blocked and observed zero attempts, script errors or console errors. It exercised search, empty state, category and watchlist filters, keyboard activation, sort, saved rows, comparison, the ledger, the evidence view, scenario and reset behavior, CSV, mobile width at 390 px and all 176 detail routes. A copy with Sentora's comparison projection changed by $1 displayed Verification failed. A separate disk test alters the actual parsed board and fails the board-to-projection comparison. The live page compares with the build projection because direct disk fetch is unavailable under file-origin restrictions.

Read the genuine screenshot values alongside the exact board values. The detail image shows Sentora's exact figure and the browser audit checks the first three records.

| Rank | Slug | Exact TVL | Cover TVL | Exact value | Cover value |
| ---: | --- | ---: | ---: | ---: | ---: |
| 1 | sentora-curator | $2,757,585,593 | $2.76B | $107,119,777 | $107.12M |
| 2 | steakhouse-financial | $2,753,981,495 | $2.75B | $107,047,545 | $107.05M |
| 3 | gauntlet | $1,577,685,462 | $1.58B | $80,314,001 | $80.31M |

The filtered view asks which candidates below $50M of TVL have P10–P90 rank width at most 40 and can be reviewed under a $10 time budget at $20/hour. It returns nine records. The screenshot capture uses real inputs and displays the live filter result.

The server-only scorer is absent from the public kit. The previous official preflight found the baseline's transcript gate pending. These results are local, and the new entry has no official grade.
