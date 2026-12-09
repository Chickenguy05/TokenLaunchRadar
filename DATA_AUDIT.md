# Eligibility and source reconciliation

The sealed input has 758 unique slugs, a $50 million watchlist floor and 40 official watchlist slugs. The capture timestamp is 2026-11-14T01:18:33.201Z. Its SHA-256 is `42a71213519479f3a180cc5010cbbf6bd18a2447fa0ad29e4c5122b6c9184393`. The radar writes one auditable primary state per slug in `audit.json`, with scope flags, watchlist membership and a reason. The program also records whether the slug is ranked.

| Primary state | Records |
| --- | ---: |
| Candidate | 167 |
| Recorded token with cap | 86 |
| Token signal, cap unavailable | 20 |
| Ambiguous ticker only | 127 |
| Wrapped asset | 16 |
| Staking product | 101 |
| Bridge | 90 |
| Exchange | 56 |
| Versioned product | 74 |
| Documented product scope | 19 |
| Family review | 2 |
| **Total** | **758** |

Empty text and the ticker dash normalize to null. Finite zero growth and zero tracking days are valid observations. A reported cap of zero is flagged and supplies no positive-cap evidence. A negative cap normalizes to missing. After normalization, cap is missing on 615 records, CoinGecko ID on 600, ticker on 342, tracking date on 113 and 7d movement on 4. Category/name product markers take priority, with token evidence retained as a flag on scoped products. A standalone ticker leads to ambiguity. A related brand or shared ID supports conservative grouping and review. The snapshot omits `parentProtocol`.

All 40 watchlist rows survive. Nine scope conflicts are visible: Bittensor dTAO, Hive Protocol, Lightning Network, Mezo Earn, OnRe, Plume Vaults, Réti Pooling, Saturn and USDD. For Saturn, USDat and sUSDat are documented product assets. Réti is an Algorand consensus staking pool product. Plume's vault shares and the chain's native PLUME token have distinct scopes. These rows remain auditable and are tagged Skip for research triage. WBTC, Binance staked ETH and USDT0 stay off the board. [Saturn](https://saturncredit.gitbook.io/saturn-docs) · [Réti](https://nodely.io/docs/public/reti/) · [Plume Vaults](https://www.plume.org/vaults) · [PLUME](https://docs.plume.org/plume/tokens)

## All 18 previously ranked non-watchlist rows at or above $50 million

There are 279 above-floor non-watchlist snapshot records overall. The table reviews the 18 among the prior 190 ranked rows. Public research distinguishes product scope and research procedure. Snapshot TVL and match inputs remain frozen.

| Slug | Decision | Reproducible basis |
| --- | --- | --- |
| sentora-curator | Retain | Morpho lists Sentora-managed vaults. The apparent TVL is a curator activity footprint. Any distinct token remains unverified. [Host directory](https://app.morpho.org/curator/sentora) |
| polymarket-international | Exclude | Scope is the international prediction-market venue. Access and settlement are venue terms. [Terms](https://polymarket.com/tos) |
| bitfi-basis | Exclude | Documented BTC-backed product/strategy exposure. [BitFi](https://docs.bitfi.one/developer/bfbtc-overview/) |
| defi-saver-asset-management | Retain | Review the manager interface and separate underlying markets from issuer economics. [DeFi Saver](https://help.defisaver.com/features/smart-savings) |
| theo-network-thusd | Exclude | Existing named stable-value product. [Theo](https://docs.theo.xyz/products/thusd.md) |
| cian-yield-layer | Retain | Vault-specific scope. Check gross versus net TVL and avoid inferring a distinct issuance. [CIAN](https://docs.cian.app/yieldlayer/for-builders-developer-documentation/cian-yield-layer-tech-docs) |
| extended-perps | Retain | Public quote and unified-margin product documented. Separate token status remains unverified. [Extended](https://api.docs.extended.exchange/) |
| mellow-core | Retain | Core vaults and withdrawal limits are documented. Scope of independent issuance remains unverified. [Mellow](https://docs.mellow.finance/mellow-permissionless-vaults/architecture) |
| figure-markets-exchange | Exclude | Product documentation identifies an exchange and a separate settlement layer. [Figure Markets](https://www.figuremarkets.dev/api-docs/public-api/assets/) |
| figure-markets-prime | Retain | Figure identifies a distinct credit funding venue. A launch at that scope remains unverified. [Figure](https://www.figure.com/about/) |
| arcus-perps | Retain / wait | Snapshot has no ID, ticker or positive cap. Exact primary deployment and token scope remain unverified. |
| azverse-perps | Retain / wait | Snapshot has no ID, ticker or positive cap. Exact primary deployment and token scope remain unverified. |
| stellar-defi-hub | Retain | Product lists Stellar vaults. Require evidence for any independently valued token. [Stellar DeFi Hub](https://stellardefihub.com/) |
| nado-spot | Exclude | The operator identifies spot and perpetuals as parts of a unified venue. [Nado](https://nado.finance/) |
| avant-avusd | Exclude | Existing stable token product. [Avant](https://docs.avantprotocol.com/overview/core-tokens) |
| loopscale-lending | Retain | The order-book lending scope is documented and has no token evidence in the snapshot. [Loopscale](https://docs.loopscale.com/using-loopscale/advanced-lend) |
| ipor-fusion | Exclude | Fusion is vault infrastructure under the IPOR product portfolio. Documentation independently identifies IPOR governance. [IPOR](https://ipor.io/docs) |
| solv-strategies | Exclude | Solv strategy product scope and existing SOLV governance. [Solv Foundation](https://solv.foundation/) |

Below the watchlist floor, six prior rows were removed. Kava Mint and Flying Tulip ftUSD have priced or identified same-family signals and unresolved separate scope. Katana DEX and Katana Pre-Launch are documented Katana product scopes alongside KAT. Theo thBILL is a named tokenized Treasury product. Valantis stHYPE Restaking concerns an identified liquid staking asset. No rows were added. The resulting set has 176 rows, of which 136 are outside the watchlist. [Katana](https://docs.katana.network/katana/core-concepts/what-is-kat/) · [Theo thBILL](https://docs.theo.xyz/products/thbill.md) · [Valantis](https://app.valantis.xyz/terms_and_services.pdf)

Product documentation was reviewed on 2026-12-09 for all 40 watchlist and all 20 final top-ranked entries. A product reference may establish only product identity or a workflow. Network labels distinguish snapshot-only, documented matches and unconfirmed deployments. No campaign, points conversion, live fee, contract or award is inferred from these references.
