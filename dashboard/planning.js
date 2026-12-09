(() => {
  const { workflows, general } = globalThis.RadarWorkflows;
  const sourceFor = slug => globalThis.RadarSources[slug] ?? null;
  const finite = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;
  const scenarioDefaults = minutes => ({ capital:0, entry:0, exit:0, minutes, wait:0, apr:0,
    hourly:20, allocation:null, share:null });

  function researchGates(p, decision, valuation) {
    const source = sourceFor(p.slug);
    const documented = source?.network && p.chains.includes(source.network) ? source.network : null;
    const network = documented ?? (p.chains.length === 1 ? p.chains[0] : null);
    const blocked = decision.state !== 'Candidate' || decision.flags.includes('Watchlist conflict');
    const missing = [];
    if (!source) missing.push('primary product material');
    if (!network) missing.push('exact deployment');
    if (valuation.confidence === 'Low') missing.push('independent valuation support');
    return { source, network, blocked, missing,
      chainStatus: documented ? 'documented + snapshot' : network ? 'snapshot only' : 'deployment unconfirmed',
      decision: blocked ? 'Skip' : missing.length ? 'Wait' : 'Research next' };
  }

  function buildPlan(p, decision, valuation) {
    const gate = researchGates(p, decision, valuation);
    const selected = workflows.find(([pattern])=>pattern.test(p.category ?? ''));
    const [kind, action, exit, base] = selected ? selected.slice(1) : general;
    const multi = p.chains.length > 1 && !gate.network;
    const minutes = base + (gate.source ? 0 : 7) + (multi ? 5 : 0) + (gate.blocked ? 5 : 0);
    const cadence = p.change !== null && Math.abs(p.change) >= 10 ? 7 : 14;
    const peer = valuation.peers.find(item=>item.same) ?? valuation.peers[0];
    const alternatives = p.chains.slice(0,5).join(', ') || 'none recorded';
    const deployment = gate.network ? `Review ${gate.network} (${gate.chainStatus}).`
      : `Confirm one deployment before proceeding. Snapshot networks: ${alternatives}.`;
    const movement = p.change === null ? 'Seven-day movement is missing; find public period-end totals or leave it unknown.'
      : Math.abs(p.change) >= 10 ? 'Distinguish flows, asset prices and reporting changes behind the large weekly move.'
      : 'Compare reported TVL with one comparable position and record scope overlap.';
    const stop = gate.blocked ? 'Resolve the recorded scope conflict before participation.'
      : !gate.source ? 'Stop if primary material cannot identify this product.'
      : !gate.network ? 'Stop if the exact deployment cannot be verified.'
      : 'Stop if published terms, custody or the exit route cannot be verified.';
    const steps = [
      `Identify ${p.name} in official product material. ${deployment} ${gate.source ? 'See evidence trail.' : 'Find a primary source first.'} Budget $0 and 8 minutes.`,
      `${gate.source?.action ?? globalThis.RadarFocus[p.slug] ?? action} Use public read-only information. Budget ${minutes-12} minutes and $0. ${stop}`,
      `${movement} Record one difference in exposure versus ${peer?.name ?? 'a documented peer'}.`,
      `${exit} Budget 4 minutes and $0. Verify fees, waiting time and custody from public terms before committing funds.`,
      `Recheck in ${cadence} days for 5 minutes. Stop after two unresolved checks or if the review exceeds its budget.`
    ];
    return { steps, kind, source:gate.source, network:gate.network, chainStatus:gate.chainStatus,
      evidence:gate.source ? 'Product source reviewed' : 'Primary source unverified',
      reviewMinutes:minutes, cadence, cash:0, decision:gate.decision, stop,
      gates:{ blocked:gate.blocked, missing:gate.missing, campaign:'Unverified' },
      budget:{ identify:8, product:minutes-12, exit:4, followUp:5, maxFollowUps:2 } };
  }

  function invalidScenario(data) {
    const missing = Object.keys(scenarioDefaults(0)).filter(key=>!finite(data?.[key]));
    for (const key of ['allocation','share']) {
      if (finite(data?.[key]) && data[key] > 100) missing.push(key);
    }
    return missing;
  }

  function decisionFor(original, net, missing) {
    if (original === 'Skip') return 'Skip';
    if (net != null && net < 0) return 'Skip';
    if (missing.length || original !== 'Research next' || net === 0) return 'Wait';
    return 'Research next';
  }

  function scenarioValue(cap, data, original) {
    const missing = invalidScenario(data);
    const costMissing = missing.filter(key=>!['allocation','share'].includes(key));
    if (costMissing.length) return { missing, decision:decisionFor(original,null,missing) };
    const fees = data.entry + data.exit;
    const capitalCost = data.capital * (data.apr/100) * (data.wait/365);
    const hours = data.minutes/60;
    const timeCost = data.hourly * hours;
    const cost = fees + capitalCost + timeCost;
    if (![fees,capitalCost,timeCost,cost].every(Number.isFinite)) {
      return { missing:['finite total cost'], decision:decisionFor(original,null,['cost']) };
    }
    if (!finite(cap) || cap <= 0) missing.push('positive valuation');
    const breakEven = finite(cap) && cap > 0 ? 100*cost/cap : null;
    const zeroReward = cost === 0 ? 0 : -cost;
    const base = { missing, fees, capitalCost, timeCost, hours, cost, breakEven, zeroReward };
    if (missing.length) return {...base,decision:decisionFor(original,null,missing)};
    const gross = cap * (data.allocation/100) * (data.share/100);
    const net = gross-cost;
    const perHour = hours > 0 ? net/hours : null;
    if (!Number.isFinite(gross) || !Number.isFinite(net) || (perHour !== null && !Number.isFinite(perHour))) {
      return {...base,missing:['finite reward and return'],decision:decisionFor(original,null,['reward'])};
    }
    return {...base,gross,net,perHour,decision:decisionFor(original,net,missing)};
  }

  // Same scenario applied to the conditional valuation band. This is sensitivity,
  // not a confidence interval for a reward, because allocation/share are assumed.
  function scenarioRange(row, assumptions) {
    const cases = [row.low,row.value,row.high].map(cap=>scenarioValue(cap,assumptions,row.plan.decision));
    const known = cases.every(result=>result.missing.length === 0);
    const summary = { known, low:cases[0], base:cases[1], high:cases[2] };
    if (!known) return {...summary,message:'Complete assumptions to test valuation sensitivity.'};
    const decisions = [...new Set(cases.map(result=>result.decision))];
    return {...summary,decisions,message:decisions.length > 1 ? 'Research triage changes across the valuation band.'
      : 'Research triage is unchanged across the valuation band.'};
  }

  globalThis.RadarPlanning = { buildPlan, researchGates, scenarioDefaults, scenarioValue, scenarioRange };
})();
