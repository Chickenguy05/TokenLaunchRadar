# Experiments

One comparable per CoinGecko ID; keep the record with the highest TVL, excluding bridges and exchanges. This leaves 101 independent priced records. Group related names into one split where there is known name evidence. Fit on four groups of folds and mask all direct token fields for each predicted record. Folds contained 23, 22, 18, 19 and 19 records.

| Approach | Median multiplicative error | P80 error |
|---|---:|---:|
| Global cap/TVL median | 5.04× | 13.85× |
| Category median with shrinkage | 5.02× | 12.53× |
| Ten nearest peers, robust weighted cap/TVL | 4.92× | 21.18× |
| Robust log size curve with category shrinkage | 3.19× | 12.36× |
| Geometric mean of peer and curve | 4.10× | 14.26× |

The robust curve uses a median pair slope on log-TVl and robust intercept, then a shrunken category residual. The selection objective is median absolute log error plus 0.25 times its 80th percentile. With a nested outer holdout, it was chosen four of five times, and the blend was chosen once. Independent selection-adjusted results: median 3.41×, P80 12.36×, mean absolute natural-log error 1.588, RMS log error 2.074, Spearman 0.275, within 2× 32.7%, within 3× 45.5%, empirical band coverage 85.1%. The scenario uses residual P10/P90 and is widened for peer distance, weak peer support and model disagreement.

Nested median error by TVL: under $50M 3.73× (64), $50–500M 3.83× (27), above $500M 1.97× (10). Optional fields available 3.00× (77), some missing 6.43× (24). Full category results including sample sizes live in `out/audit.json`. One-record bins are diagnostic only.

| Sensitivity test | Top 10 overlap | Top 20 overlap |
|---|---:|---:|
| Remove highest-cap training record | 9 | 19 |
| Remove nearest peer of rank 1 | 10 | 20 |
| Disable category contribution | 9 | 16 |

Model selection is deliberately based on held-out errors, not on which candidates look best. The snapshot contains contemporaneous market caps only. This is cross-sectional validation and cannot show accuracy at the moment of a real launch. Spearman near 0.27 and the wide bounds justify using the order for research triage only.

The first board used a taller overview and a narrow Lending/Ethereum filter. Browser review showed only three full ranking rows and an underpopulated filter chart. The final overview is shorter, and its filtered capture uses Ethereum plus High evidence so the remaining categories can be compared. Capture uses a fresh page and an unstarred initial board.
