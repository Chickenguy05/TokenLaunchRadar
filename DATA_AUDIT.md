# Frozen data audit

The public dev input, dated 2026-11-14 UTC, is the only model input. All 758 slugs are distinct; there are 303 unique chain labels and 53 categories. Raw TVL across rows sums to $465.70B, an additive snapshot total that may double-count protocols with overlapping exposures. There are 342 rows with no positive cap, ticker or CoinGecko ID.

| Outcome | Rows |
|---|---:|
| Eligible, including mandatory exceptions | 190 |
| Review (for example ticker-only or derivative ambiguity) | 308 |
| Token record | 158 |
| Related/versioned product | 11 |
| Bridge/exchange out of scope | 91 |

After validation, market cap is missing/invalid in 615 rows (614 null and 1 negative). CoinGecko ID is missing in 600, ticker 342, listing date 113 and 7-day TVL change 4. Positive cap is an observation, not launch valuation. Zero observations are preserved. No fees, protocol revenue, FDV, contract addresses, parent field, trade record or time series exist. Candidate status outside the watchlist is a reasoned screening decision, not proof. Matching a slug to a verifiable live product does not establish token status.

Source fields and classification reasons are retained per slug in the audit. Product notes from primary sources are clearly separated from the frozen evidence and do not enter model scoring. The five reviewed primary references are linked in the private generated board as plain text, so the dashboard can still run fully offline.
