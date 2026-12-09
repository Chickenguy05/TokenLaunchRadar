# Valuation experiments

## Upgrade against the scored 88.9809% dossier

Compared three additional candidates using the same 87 priced records, family partition, nested selection rule and 17-record later-tracking cohort. The selection threshold remained an objective gain of at least 0.04 log units with at most 0.02 log units of deterioration at the median or P80. The selector kept the deployed robust curve with sector pooling.

- Fixed robust sector curve: 3.17× median and 10.80× P80 on grouped folds. On the later cohort, 4.37× median and 12.40× P80.
- Wider sector pooling: 3.24× and 10.73× grouped, 4.46× and 11.02× later. Rejected because the tail gain came with weaker central performance on both splits.
- Shrunk local peer residuals: 3.49× and 9.96× grouped, 4.29× and 12.17× later. Rejected because grouped median error rose appreciably.
- Huber with bounded growth and age plus missingness indicators: 3.32× and 10.44× grouped, 3.70× and 19.21× later. Rejected because of weaker grouped median and a much worse later tail.

The combined candidate retains the original point estimate, rank and interval. It counts distinct nearby families, checks the priced TVL range, and uses weak support as a reason to pause research. The range is a diagnostic based on the priced cohort, not a calibration claim. The dashboard distinguishes its existing rank resamples from peer support. The board exposes the matched median and tail metrics. Detail shows the first decision gate, zero-reward review cost and joint break-even percentage before the full plan. The plan keeps costs and steps within the public-read-only scope and reflects the protocol's first unresolved evidence gate.

## Design and target

The target is the natural log of the positive, whole-dollar market cap recorded in the sealed 2026-11-14 snapshot. Training retains one row per CoinGecko ID, choosing the highest TVL. The broad cohort has 101 records. The clean cohort excludes wrapped assets, staking products and exchanges in addition to bridges, giving 87 records. Token identifiers and displayed prices are absent from the held-out feature vectors. Names and slugs are used for identity and fold partitioning. Fitting uses snapshot TVL, sector and, in the experimental fits, the three candidate features.

Five outer family-grouped folds measure generalization. Family keys merge selected named scopes, version variants and shared CoinGecko identities. Every inner fit gets only its training partitions. For every outer fold, the same inner records are used to select a model by median absolute log error plus 0.25 × P80 absolute log error. The robust sector curve is the reference. A challenger must improve the inner objective by ≥0.04 log units with neither median nor P80 increasing by more than 0.02 log units. Placement on the board never enters selection. Residual quantiles at P25/P75 and P10/P90 come from inner out-of-fold predictions. Coverage is evaluated on untouched outer-fold records. Training for the final board uses all 87 clean records.

The later-tracking cohort holds out the newest quarter of known start dates by count, with a cutoff of 2025-06-04 including ties. It uses 49 earlier records for training and 17 later records for testing, excludes 21 missing start dates and purges 0 earlier records from families also present in the later test. This is a separate split of the same cross-section. It measures transfer across DefiLlama tracking cohorts. TGE dates, listing-date prices, launch timing and issuance probabilities are absent.

## Comparison

| Split and cohort | n | Median | P80 | Log RMSE | Spearman | 50% cover | 80% cover |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Historical nested selector, original folds | 101 | 3.41× | 12.36× | 2.074 | 0.275 | — | 85.1%¹ |
| New nested selector, same 101 rows and exact original folds | 101 | 3.36× | 12.78× | 2.049 | 0.316 | 47.5% | 78.2% |
| New nested selector, broad cohort with stricter family keys | 101 | 3.55× | 12.33× | 2.025 | 0.320 | 49.5% | 78.2% |
| New nested selector, clean cohort with stricter family keys | 87 | 3.23× | 10.80× | 2.022 | 0.360 | 49.4% | 78.2% |
| New nested selector, later-tracking cohort | 17 | 4.37× | 12.40× | 2.425 | 0.010 | 41.2% | 58.8% |

¹ The historical method widened its bands for weak or distant peers and model disagreement. Its coverage corresponds to that procedure.

The matched 101-record comparison keeps the original target and fold sizes (23/22/18/19/19). The fixed original robust sector curve reproduces 3.19× median and 12.36× P80 on those folds. The replacement selector's P80 is worse on the matched split, and the stricter-family broad run has a higher median. The clean cohort's lower errors describe a different sample. The later-cohort rank correlation is near zero. These results support keeping the robust sector curve and exposing uncertainty, with no claim of a broadly better predictor.

## Ablation and placebo on the 87 clean records

| Fixed candidate | Median | P80 | Spearman |
| --- | ---: | ---: | ---: |
| Median cap / TVL | 4.73× | 12.20× | 0.37 |
| Ratio + sector shrinkage | 5.02× | 10.45× | 0.40 |
| Robust size curve | 3.30× | 9.68× | 0.33 |
| Robust curve + sector | 3.17× | 10.80× | 0.34 |
| Huber log-cap | 3.32× | 9.69× | 0.34 |
| Huber + sector | 3.14× | 10.77× | 0.35 |
| Huber + stronger sector pooling | 3.41× | 10.48× | 0.35 |
| Huber + 7d TVL change | 3.30× | 10.74× | 0.34 |
| Huber + tracking age | 3.57× | 11.28× | 0.37 |
| Huber + network breadth | 3.49× | 12.29× | 0.36 |
| Huber + all three | 3.48× | 11.57× | 0.35 |
| All except change | 3.48× | 11.00× | 0.36 |
| All except age | 3.50× | 12.27× | 0.35 |
| All except breadth | 3.56× | 11.84× | 0.36 |
| Change placebo | 3.24× | 12.85× | 0.33 |
| Age placebo | 3.13× | 11.70× | 0.34 |
| Breadth placebo | 3.34× | 10.76× | 0.35 |

Full log RMSE, Spearman and coverage by fit are in the dashboard and `audit.json`. The placebo independently shuffles the indicated field in each train and test partition with deterministic seeds (base 82747 for grouped CV) and cannot be selected. Robust size fits a bounded median pair slope. Sector shrinkage pulls the sector's median residual toward zero using n/(n+k), with k=8 or 20 where applicable. Huber fits weighted log-cap with training residual scale and a slope on log-TVL. The optional feature transforms are clipped to training P5/P95, centered at the training median, scaled with training IQR and median-imputed. Tracking age and chain count use log1p. Seven-day growth, age and breadth performed inconsistently against both base and placebo fits, so the deployed fit omits their coefficients. They remain visible as snapshot context.

Rebuilding after replacing just one field globally with zero 7d change, same-day tracking starts, or a single fixed chain leaves the deployed model, every value and every rank unchanged. The actual experimental coefficients do respond. For Sentora, perturbing only its input changed the 7d model from $110,551,731 to $110,729,259, the age model from $132,711,724 to $177,940,613 and the breadth model from $97,349,706 to $119,679,092 when its chain list was made missing. Its deployed value stays $107,119,777.

## Stability and formula

`implied_value_usd = round(clamp(exp(alpha + beta × ln(TVL) + sector adjustment), 1, 100 trillion))`. Descending values determine ranks. Slug order breaks exact dollar ties. Nearest peers expose size, sector and network overlap. They explain support and supply the largest-nearby-family sensitivity test. The board refits on 240 family resamples with seed 20261114, reporting P10–P90 ranks and empirical top-10 frequency. These capture price-model stability given the candidate set and model form.

The Compare view recomputes both values while the sector term is weighted from 0× to 2×. USDD and Veda reverse near 0.860×, with confirmed recomputed values of $49,670,887 and $49,682,570, respectively. Sentora and Steakhouse use the same sector contribution and retain their order within this range. Scenario net comparisons use the reader’s separate allocation and cost inputs. The snapshot cannot validate a probability of launch or a personal reward, so no optional classifier was deployed.
