(() => {
  const { workflows, general } = globalThis.RadarWorkflows;

  function buildPlan(p, decision, valuation) {
    const selected = workflows.find(([pattern]) => pattern.test(p.category ?? ''));
    const [kind, action, exit, baseMinutes] = selected ? selected.slice(1) : general;
    const source = globalThis.RadarSources[p.slug] ?? null;
    const verifiedChain = source?.network && p.chains.includes(source.network) ? source.network : null;
    const singleChain = p.chains.length === 1 ? p.chains[0] : null;
    const network = verifiedChain ?? singleChain;
    const chainStatus = verifiedChain ? 'documented + snapshot' : singleChain ? 'snapshot only' : 'deployment unconfirmed';
    const alternatives = p.chains.slice(0, 5).join(', ') + (p.chains.length > 5 ? ' and other listed networks' : '');
    const multi = p.chains.length > 1 && !verifiedChain;
    const conflict = decision.flags.includes('Watchlist conflict');
    const change = p.change;
    const gap = valuation.rankBand.p90 - valuation.rankBand.p10;
    const cadence = change !== null && Math.abs(change) >= 10 ? 7 : 14;
    const blocker = conflict || decision.state !== 'Candidate';
    const reviewMinutes = baseMinutes + (source ? 0 : 7) + (multi ? 5 : 0) + (blocker ? 5 : 0);
    const peer = valuation.peers.find(peer => peer.same) ?? valuation.peers[0];
    const evidence = source ? 'Product source reviewed' : 'Primary source unverified';
    const direction = change === null ? 'Missing seven-day movement: find published period-end totals or leave the comparison open.'
      : Math.abs(change) >= 10 ? 'Check whether the large weekly TVL move came from flows, pricing, or a reporting change.'
      : 'Check reported TVL against one comparable position and document any overlap or scope mismatch.';
    const steps = [
      'Identify ' + p.name + ' in its official docs and confirm the exact product. ' +
        (network ? 'Review ' + network + ' (' + chainStatus + '). ' : 'Match the product to a supported deployment. Snapshot candidates: ' + (alternatives || 'none recorded') + '. ') +
        (source ? 'Use the cited public product material.' : 'Primary material is unverified. Use a free documentation check.') + ' Review cap: $0 and 8 minutes.',
      (source?.action ?? globalThis.RadarFocus[p.slug] ?? action) + ' Budget ' + (reviewMinutes - 12) + ' minutes and $0 for the public read-only review.',
      direction + ' Use ' + peer.name + ' as a ' + (peer.same ? 'same-sector' : 'cross-sector') +
        ' comparison and record one way the exposures differ. Leave campaign eligibility open without official terms.',
      exit + ' Allow 4 minutes and $0 for an exit sketch. Actual waiting time and fees require a product quote.',
      'Recheck in ' + cadence + ' days, 5 minutes for each follow-up. Stop if scope, eligibility or exit stays unresolved after two checks, if a review exceeds budget, or if no legitimate public source can support the next step.'
    ];
    return { steps, evidence, source, chainStatus, network, kind, reviewMinutes, cadence, cash: 0,
      decision: blocker ? 'Skip' : !source || gap > 65 ? 'Wait' : 'Research next' };
  }

  const scenarioDefaults = minutes => ({ capital: 0, entry: 0, exit: 0, minutes, wait: 0, apr: 0, hourly: 20,
    allocation: null, share: null });
  function scenarioValue(cap, data, decision) {
    const fields = Object.keys(scenarioDefaults(0));
    const missing = fields.filter(key => typeof data[key] !== 'number' || !Number.isFinite(data[key]) || data[key] < 0);
    for (const key of ['allocation', 'share']) if (data[key] > 100) missing.push(key);
    const costFields = missing.filter(key => key !== 'allocation' && key !== 'share');
    if (costFields.length) return { missing, decision: decision === 'Skip' ? 'Skip' : 'Wait' };
    const fees = data.entry + data.exit;
    const capitalCost = data.capital * data.apr / 100 * data.wait / 365;
    const hours = data.minutes / 60;
    const cost = fees + capitalCost + data.hourly * hours;
    if (!Number.isFinite(cost)) return { missing: ['finite total cost'], decision: 'Wait' };
    const breakEven = cap > 0 ? 100 * cost / cap : null;
    const zeroReward = cost === 0 ? 0 : -cost;
    if (missing.length) return { missing, fees, capitalCost, hours, cost, breakEven, zeroReward,
      decision: decision === 'Skip' ? 'Skip' : 'Wait' };
    const gross = cap * (data.allocation / 100) * (data.share / 100);
    const net = gross - cost;
    return { missing, gross, fees, capitalCost, hours, cost, breakEven, zeroReward, net,
      perHour: hours > 0 ? net / hours : null,
      decision: decision === 'Skip' || net < 0 ? 'Skip' : decision === 'Wait' || net === 0 ? 'Wait' : 'Research next' };
  }

  globalThis.RadarPlanning = { buildPlan, scenarioDefaults, scenarioValue };
})();
