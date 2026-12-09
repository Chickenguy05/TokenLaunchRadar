# Token Launch Radar review

## Open the product

- Offline dashboard: `out/dashboard/index.html`
- Ranked board and audit: `out/board.json` and `out/audit.json`
- Official helper output: `out/dossier.json`
- Real browser views: `screenshots/1-board.png`, `screenshots/2-detail.png`, `screenshots/3-filtered.png`
- Reproduce: `node main.ts --input .work/token-radar-01-kit/input --output out`

The project is a standalone TypeScript and static HTML dashboard. The exact published input contains 758 protocols and the candidate set contains 190, including 40/40 watchlist records. Every protocol has an auditable eligibility decision. Every ranked row has a conditional USD estimate, peer evidence, an empirical band and a research plan. Data is frozen at 2026-11-14 UTC. Ranking uses only snapshot fields. A few primary-source product notes give follow-up context without affecting eligibility or rank.

## Valuation and testing

Five variants were compared on 101 priced token records across grouped folds. The robust size curve with shrunk category residuals beat the global cap/TVL baseline (3.19× versus 5.04× median fold error). Independent nested holdout yielded 3.41× median multiplicative error, 12.36× P80, Spearman 0.275 and 85.1% empirical scenario coverage. The robust curve was selected in four of five outer folds. Removing the largest priced comparator retained nine of the top ten. Dropping category effects retained sixteen of the top twenty. See EXPERIMENTS.md for full results and outlier checks.

The estimate proxies a possible token market cap under conditions comparable to the sealed records. It does not establish token issuance, FDV, token ownership, a reward or a future price. Governance rights, fees, revenue, primary token contract, eligibility programs and launch history are absent from the snapshot. The wide model bands and modest rank correlation remain material.

Node.js 22.18 ran two write-restricted builds that produced the same ten output files byte for byte. Measured Windows wall time was 0.56–2.56 s and peak RSS 69.8–71.9 MiB. These measurements are local rather than a run under a server-enforced 1 CPU limit. Every unit test passed. Chrome verified offline navigation, search, filters, zero state, ordering, saved list, comparison, audit, CSV and narrow viewport behavior, with zero page/console errors and no remote requests.

The dashboard source totals 39,725 bytes. The 499,931-byte dossier is well below 1.5 MiB and exactly matches a rebuild from the vendor helper. The three unedited PNG captures are 1440×900 and all below 129 KB.

## Entrant approval and open checks

- Local code, output, screenshots, reproducibility and published artifact constraints are complete.
- The public kit deliberately omits its scorer/reference directory. Its local grading command confirms that full grading runs server-side. No leaderboard score or success at intake is claimed.
- Official local intake check passed the competition window, repository snapshot, MIT license, root entrypoint and dossier size. Its remaining reported failure was transcripts_present because no transcript bundle was passed.
- A native local Codex rollout was detected. The transcript gate has not been run on a shareable bundle. Agree the disclosure scope and authentic log redaction with the entrant first. Private system instructions are excluded and a permissible official gap can be declared if appropriate.
- The proposed route is a new public GitHub repository owned by the entrant. Fill in the three live badges and required GitHub About fields after identifying it. The submission, publication/signature, linked Solana wallet and authorized transcript sharing are pending. No repository has been published, no wallet created, and no submission slot consumed.
- The local review ZIP is a handoff for inspection. It is not a keypair-bound official git source bundle and contains no transcript or account data.

Official deadline: 2026-12-14 10:00 UTC, or 17:00 Vietnam. Source: https://make.fun/bounty/token-radar-01 and https://make.fun/api/competitions/token-radar-01/requirements.
