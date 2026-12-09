import type { Protocol } from './model.ts';

type Playbook = { experiment: string; costs: string; stop: string; evidence: string; risk: 'Elevated' | 'Structural' };
const playbooks: Record<string, Playbook> = {
  lending: {
    experiment: 'Preview a supply-and-withdraw cycle in one liquid market. Compare it with a read-only borrow quote and chart health factor after a 20% collateral drawdown.',
    costs: 'Record supply and exit gas, borrow APR if applicable, oracle delays and available withdrawal liquidity. Track one market rather than duplicating exposure.',
    stop: 'Stop if the market has a withdrawal cap, the borrower position falls near liquidation under stress, or the asset needs an unverified bridge.',
    evidence: 'Market addresses, oracle source, utilization, withdrawal liquidity and official points rules.', risk: 'Elevated'
  },
  dex: {
    experiment: 'Preview a two-way swap in a deep pool. Compare quotes, pool fees and price impact; if evaluating LP activity, model an exit after the price leaves the range.',
    costs: 'Estimate both legs’ gas and slippage plus loss versus holding. Keep a quote and pool identifier so an apparent reward can be compared with real cost.',
    stop: 'Stop if the pool or router cannot be verified, the round-trip cost exceeds your budget, or the only strategy left is wash trading.',
    evidence: 'Canonical router, pair identifier, fee tier, liquidity and any documented qualifying activity.', risk: 'Elevated'
  },
  vault: {
    experiment: 'Inspect a vault’s deposit preview, share conversion and redeem preview. Compare its underlying exposures with an equivalent direct position.',
    costs: 'Budget deposit, withdraw and bridge gas plus management fees. Check share-price behavior, withdrawal queue and downstream protocol dependencies.',
    stop: 'Stop if you cannot identify the strategy owner, exit timing, actual underlying positions or the terms of a documented campaign.',
    evidence: 'Vault contract, strategy allocation, checkpoint/share value, fees, admin and redemption terms.', risk: 'Elevated'
  },
  curator: {
    experiment: 'Identify a vault the curator actually manages rather than a similarly named pool. Inspect the lending host, collateral caps and curator permissions before considering a deposit.',
    costs: 'Estimate vault fees and a complete withdrawal. Distinguish activity in the lending host from activity that a curator campaign might count.',
    stop: 'Stop if the curator–vault link is unverified, exit liquidity cannot be estimated, or there is no public eligibility documentation.',
    evidence: 'Curator address, permission scope, host vault, collateral concentration and excluded markets.', risk: 'Structural'
  },
  derivatives: {
    experiment: 'Use the official test environment or a read-only quote. Model opening and closing a small position with leverage disabled, including an adverse funding scenario.',
    costs: 'Record maker/taker fees, funding, spread, collateral risk and gas. For a leveraged product, quantify liquidation distance before any consideration.',
    stop: 'Stop if access is restricted, the margin model is unclear, or repeated volume would be needed to justify a speculative reward.',
    evidence: 'Sandbox availability, funding history if published, fees, position limits and liquidation rules.', risk: 'Structural'
  },
  rwa: {
    experiment: 'Check jurisdiction and investor eligibility before opening the onboarding flow. Inspect a read-only subscription and redemption estimate where one is available.',
    costs: 'Write down minimum subscription, KYC requirements, settlement time, issuer fees and redemption windows. Avoid submitting identity data during discovery.',
    stop: 'Stop if the product is restricted in your region, custody is opaque, or the expected exit date is incompatible with your own liquidity needs.',
    evidence: 'Issuer documents, legal entity, custody, redemptions, restrictions and availability of a demo.', risk: 'Structural'
  },
  staking: {
    experiment: 'Identify the asset you would stake and the receipt you would get. Inspect exit and slashing conditions and whether a read-only delegation estimate is available.',
    costs: 'Estimate lockup, unbonding time, slashing exposure and lost liquidity. Separate existing reward emissions from any hypothetical governance token.',
    stop: 'Stop if the underlying token and receipt are unclear, or the operator and its exit conditions cannot be verified.',
    evidence: 'Underlying asset, delegated operators, receipt contract, exit queue, slashing and fees.', risk: 'Structural'
  },
  stable: {
    experiment: 'Compare a mint and redeem preview or a collateral position with a simulated price shock. Check whether the product is a wrapper or has a distinct governance design.',
    costs: 'Track peg deviation, collateral composition, mint/redeem fees and exit liquidity. Log debt or lockup separately from any prospective points.',
    stop: 'Stop if redemption requires a restricted route, collateral falls below your policy or the product depends on leverage to justify a campaign.',
    evidence: 'Redeem mechanics, peg source, reserve composition, liquidation rules and admin controls.', risk: 'Structural'
  },
  chain: {
    experiment: 'Open the official explorer or testnet if offered. Use read-only addresses to check canonical network ID, transaction types and expected asset routes.',
    costs: 'Compare round-trip transfer and bridge costs, network finality and native gas requirements. Keep ordinary usage separate from any points campaign.',
    stop: 'Stop if the network endpoint is unofficial, the asset route is irreversible or risk cannot be bounded without bridging real value.',
    evidence: 'Canonical chain ID, explorer, fee currency, withdrawal path and official activity rules.', risk: 'Structural'
  },
  basis: {
    experiment: 'Review how the strategy holds collateral and hedges its derivative exposure. Stress an adverse funding regime and a venue outage before using any position preview.',
    costs: 'Track spread, funding, custody, management fees, capacity and withdrawal delay. Compare expected yield to the simplest passive alternative.',
    stop: 'Stop if hedge venue, collateral segregation or withdrawal terms cannot be established.',
    evidence: 'Hedge venue, leverage limits, reserves, funding methodology and custody arrangements.', risk: 'Structural'
  },
  general: {
    experiment: 'Find one native product action in the official documentation. Use a public read-only preview or test environment if one exists, then trace the expected exit.',
    costs: 'Record minimum size, network and exit costs, access limits and ongoing risks. Set a maximum budget before considering real interaction.',
    stop: 'Stop if the action, eligibility rules or return path are ambiguous; retain as research only.',
    evidence: 'Verified app, core mechanism, supported assets, operations and public eligibility rules.', risk: 'Elevated'
  }
};

const categoryPlaybook = [
  [/lending|collateral markets/, 'lending'], [/dexs|liquidity manager/, 'dex'], [/risk curators/, 'curator'],
  [/rwa|crypto card|cedefi|otc marketplace/, 'rwa'], [/basis trading|leveraged/, 'basis'],
  [/derivatives|options|prediction market/, 'derivatives'], [/stake|staking|restaking|insurance/, 'staking'],
  [/cdp|stablecoin|reserve currency/, 'stable'], [/^chain$|payments/, 'chain'],
  [/yield|allocator|farm|indexes/, 'vault'],
] as const;

const focus: Record<string,string> = {
  'armitage-by-wintermute': 'Confirm which market and risk tasks belong to Armitage versus the lending host.',
  'axis': 'Read which venues the strategy relies on and how the short hedge is closed under stress.',
  'b14g': 'Compare delegation exposure and the advertised exit procedure against a plain underlying holding.',
  'bittensor-dtao': 'Inspect one subnet’s liquidity and cooldown, separating subnet assets from independent governance.',
  'clearstar': 'Check whether caps, collateral mixes and curator permissions differ between available markets.',
  'curvance': 'Compare one collateral market and a second chain deployment without combining their risks.',
  'doppler-finance': 'Identify the legal custodian and the mechanism for redemption if withdrawals stop at a venue.',
  'ember': 'Identify product-level minimums and whether tokenized shares can actually be redeemed by your jurisdiction.',
  'firelight': 'Separate insurance coverage conditions from returns and read the operator’s loss waterfall.',
  'galaxy-curation': 'Verify the curate/delegate role in the host protocol and trace one withdrawal quote.',
  'gami-labs': 'Check whether the public product is operated directly by the curator and verify allocation limits.',
  'gauntlet': 'Separate managed vault TVL and any potential token’s economic rights. Look up the vault’s actual role and fee split.',
  'hive-protocol': 'Verify the exact snapshot project and its chain identity before drawing conclusions from its name.',
  'hyperithm': 'Read the strategy’s leverage and counterparty boundaries before linking any activity to a campaign.',
  'infinifi': 'Compare immediate liquidity against any duration-matched assets in the vault.',
  'k3-capital': 'Verify host vault and curator, caps, collateral choices and who can pause the market.',
  'keyrock': 'Separate market-making activity from the specific curated market in the snapshot.',
  'lagoon': 'Compare share accounting and asynchronous withdrawal terms across two vaults with distinct managers.',
  'lightning-network': 'Separate network usage and routing from Bitcoin ownership. Do not assume a separate token exists.',
  'lofty': 'Review property issuer and redemption structure instead of valuing real-estate assets as token equity.',
  'mezo-earn': 'Check the boundary between an earn product, its base ecosystem and any independently documented campaign.',
  'noble': 'Check canonical issuance and transfer routes; distinguish chain usage from ownership of issued assets.',
  'nonce-capital': 'Verify vault delegation and collateral limits and inspect how withdrawals behave when utilization rises.',
  'onre': 'Inspect the underlying redemption terms and counterparties, including delayed eligibility restrictions.',
  'opentrade': 'Compare redemption timing and issuer disclosures for one product before comparing headline yields.',
  'plume-vaults': 'The watchlist requires this row. Verify whether a vault activity campaign is distinct from the broader Plume ecosystem.',
  'r25': 'Confirm issuer, maturity and redemption eligibility. Discount the importance of headline TVL if liquidity is gated.',
  'reti-pooling': 'Model pool withdrawal and operator concentration. Reti’s stake and any separate token proposal are distinct.',
  'rockawayx': 'Identify a vault controlled by the relevant curator and check the underlying borrower and exit concentration.',
  'saturn': 'The watchlist requires this row. Check the wrapper’s base asset and any independent governance rights.',
  'steakhouse-financial': 'Trace one curated vault’s positions. Compare its withdrawable liquidity, curator controls and fee share with the reported TVL.',
  'symbiotic': 'Inspect the collateral and slashing path; verify whether operators, depositors and delegators have distinct terms.',
  'tori-finance': 'Read the hedge venue’s funding behavior and the consequences of a collateral freeze.',
  'tulipa-capital': 'Identify the curator’s market and independently verify the loan collateral and emergency controls.',
  'tydro': 'Review collateral/borrow caps and withdrawal liquidity for a single market.',
  'upshift': 'Verify the strategy owner and permitted underlying exposures. Compare deposit and redeem previews.',
  'usdd': 'Separate the stable asset’s circulation from potential value of unrelated governance rights. Inspect reserves and redemption.',
  'valos': 'Validate eligible counterparties and exit windows against the issuer’s own disclosures.',
  'veda': 'Track which vault and chain an interaction belongs to. Check manager permissions and actual exit timing.',
  'yuzu-money': 'Inspect share conversion and underlying exposures, then compare redemption liquidity across products.'
};
const primary: Record<string, { url: string; note: string }> = {
  'sentora-curator': { url: 'https://vaults.sentora.com/',
    note: 'Sentora’s product index distinguishes curated vaults from the host markets. Match the vault and chain before comparing costs.' },
  'steakhouse-financial': { url: 'https://www.steakhouse.financial/docs',
    note: 'Steakhouse publishes collateral selection, vault types and risk controls. Compare a specific vault’s timelock and redeem conditions.' },
  'onre': { url: 'https://docs.onre.finance/technical-resources/frequently-asked-questions',
    note: 'OnRe documents the ONyc yield-bearing asset and redemption limits. The model does not value ONyc itself or assert a distinct governance launch.' },
  'veda': { url: 'https://docs.veda.tech/architecture-and-flow-of-funds',
    note: 'Veda describes instant and queued redemption paths. Determine which path applies to the specific vault.' },
  'usdd': { url: 'https://docs.usdd.io/system-architecture/system-architecture',
    note: 'The docs describe an existing USDD stable asset and its Peg Stability Module. The sealed watchlist requires this row; the estimate is not the stablecoin price.' },
};

export function research(p: Protocol) {
  const name = p.name.slice(0, 120);
  const chain = (p.chains[0] ?? 'the officially supported chain').slice(0, 80);
  const family = categoryPlaybook.find(([pattern]) => pattern.test((p.category ?? '').toLowerCase()))?.[1] ?? 'general';
  const play = playbooks[family];
  const source = primary[p.slug] ?? null;
  const focusLine = source?.note ?? focus[p.slug];
  const steps = [
    'Start with ' + name + ' (' + p.slug.slice(0, 128) + ') on ' + chain + '. Verify the canonical app and contract through official docs and an explorer. Check token listings and campaign terms with the same sources.',
    ...(focusLine ? [focusLine] : []),
    play.experiment,
    play.costs,
    'Log the links, dates, actions that would qualify and an exit path in a local research note. Recheck primary sources before assigning any points or potential reward; the sealed snapshot does not contain them.',
    play.stop
  ];
  return { steps, risk: play.risk, evidence: play.evidence, reference: source,
    upside: 'If a distinct token were launched with durable value capture and similar economics to its peers, the upper scenario illustrates peer dispersion.',
    downside: 'Thin peers, poor token value capture, different supply or a weak market could drive realized value well outside this range.' };
}
