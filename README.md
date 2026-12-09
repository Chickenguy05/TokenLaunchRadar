# Token Launch Radar

An offline research board for [make.fun's token-radar-01 bounty](https://make.fun/bounty/token-radar-01). It reconciles 758 frozen DefiLlama records, ranks 190 candidates and covers all 40 watchlist slugs. Rank is a conditional market-cap proxy, separate from TVL, FDV, launch probability and any reward. The static dashboard includes peer evidence, ranges, a research plan for each row, filtering, saved protocols, comparison, CSV and an eligibility ledger.

## Run locally

Install Node.js 22.18 or newer and obtain the public [competition kit](https://make.fun/c/token-radar-01/kit). Use its `input/snapshot.json`.

```powershell
node main.ts --input .work/token-radar-01-kit/input --output out
node --test tests/radar.test.ts
```

Open `out/dashboard/index.html` in Chrome or Edge. It works directly from disk. The built-in server path defaults are `/input/snapshot.json` and `/output`. `MAKEFUN_INPUT_DIR`, `MAKEFUN_OUTPUT_DIR`, `--input` and `--output` override them. No npm install is needed for the submission runtime.

`--preview` produces a board and a dashboard before screenshots exist. `scripts/browser-check.mjs out --capture` is the developer check and capture workflow. It requires Playwright and either its installed Chromium or `RADAR_CHROME` set to a local Chrome executable. If Playwright is installed elsewhere, set `RADAR_PLAYWRIGHT` to its absolute package path.

On Windows, `scripts/verify.ps1 -Node node` runs two independent builds with write permission only inside their respective output directories and checks both trees. The verifier covers the published artifact constraints and uses the unchanged make.fun helper to rebuild the dossier byte for byte. The server-only scorer is not part of the dev kit.

## Read the results

- `board.json` contains the ranked rows and their supporting evidence.
- `audit.json` accounts for every snapshot slug, including exclusions and manual review.
- `data.js` delivers the same ranked rows to the offline page.
- `dossier.json` combines the source and three captured views using the official library.
- `EXPERIMENTS.md` explains the five candidate models, nested holdout, ablations and limitations.

Numbers are USD. Coverage for the scenario band is a held-out observation from one snapshot, not assurance of the future. Where available, primary documentation is for due diligence, separate from model data. No wallet connection or transaction is needed for this tool.

## Entrant review

This local repository has no public GitHub URL. The owner's two repository-specific live badges and the bounty badge need to be inserted using the final approved owner/repository, and the GitHub About fields need to be set before submission. See `COMPETITION_RULES.md` and `FINAL_REPORT.md`. Credentials, original transcripts, the downloaded kit and generated output are excluded from source packaging by design.
