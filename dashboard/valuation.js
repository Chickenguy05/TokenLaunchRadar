(() => {
  const E = globalThis.RadarEligibility;
  const { order } = E;
  const clip = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const logTvl = p => Math.log(Math.max(1, p.tvl));
  const logCap = p => Math.log(p.cap);
  const dollars = logValue => Math.round(clip(Math.exp(logValue), 1, 100_000_000_000_000));
  const mean = xs => xs.reduce((a, b) => a + b, 0) / xs.length;
  function quantile(xs, q) {
    if (!xs.length) throw new Error('Quantile requires a nonempty sample');
    const values = [...xs].sort((a, b) => a - b), k = (values.length - 1) * q;
    const first = Math.floor(k);
    return values[first] + (values[Math.ceil(k)] - values[first]) * (k - first);
  }
  const median = values => quantile(values, .5);
  function hash(value, seed = 2166136261) {
    for (const ch of String(value)) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619) >>> 0;
    return seed;
  }
  function random(seed) {
    return () => {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return (seed >>> 0) / 4294967296;
    };
  }

  const fields = [
    { key: 'change', label: '7d TVL change', read: p => p.change },
    { key: 'age', label: 'tracking age', read: p => p.age === null ? null : Math.log1p(p.age) },
    { key: 'width', label: 'network breadth', read: p => p.chains.length ? Math.log1p(p.chains.length) : null }
  ];
  const noFields = [];
  const models = [
    { name: 'Median cap / TVL', type: 'ratio', shrink: 0, features: noFields },
    { name: 'Ratio + sector shrinkage', type: 'ratio', shrink: 8, features: noFields },
    { name: 'Robust size curve', type: 'robust', shrink: 0, features: noFields },
    { name: 'Robust curve + sector', type: 'robust', shrink: 8, features: noFields },
    { name: 'Huber log-cap', type: 'huber', shrink: 0, features: noFields },
    { name: 'Huber + sector', type: 'huber', shrink: 8, features: noFields },
    { name: 'Huber + stronger sector pooling', type: 'huber', shrink: 20, features: noFields },
    ...fields.map(f => ({ name: 'Huber + ' + f.label, type: 'huber', shrink: 8, features: [f.key] })),
    { name: 'Huber + all three fields', type: 'huber', shrink: 8, features: fields.map(f => f.key) },
    ...fields.map(f => ({ name: 'All except ' + f.label, type: 'huber', shrink: 8,
      features: fields.filter(other => other !== f).map(other => other.key) })),
    ...fields.map(f => ({ name: 'Placebo: ' + f.label, type: 'huber', shrink: 8, features: [f.key], placebo: f.key }))
  ];
  const robustIndex = 3;

  function robustTrend(train) {
    const points = train.map(p => [logTvl(p), logCap(p)]);
    const slopes = [];
    for (let i = 0; i < points.length; i++) {
      for (let j = 0; j < i; j++) {
        const dx = points[i][0] - points[j][0];
        if (Math.abs(dx) >= .65) slopes.push((points[i][1] - points[j][1]) / dx);
      }
    }
    const beta = slopes.length ? clip(median(slopes), .15, 1.25) : 1;
    return [median(points.map(([x, y]) => y - beta * x)), beta];
  }

  function featureScale(train, read) {
    const xs = train.map(read).filter(x => x !== null);
    if (!xs.length) return { lo: 0, hi: 0, center: 0, scale: 1 };
    return { lo: quantile(xs, .05), hi: quantile(xs, .95), center: median(xs),
      scale: Math.max(1e-6, quantile(xs, .75) - quantile(xs, .25)) };
  }

  function huberFit(matrix, target) {
    // Huber weights use the training residual MAD. The intercept is unpenalized.
    const width = matrix[0].length;
    let beta = Array(width).fill(0);
    beta[0] = median(target);
    for (let iteration = 0; iteration < 24; iteration++) {
      const residuals = matrix.map((row, i) => target[i] - dot(row, beta));
      const center = median(residuals);
      const cutoff = 1.345 * Math.max(.08, 1.4826 * median(residuals.map(r => Math.abs(r - center))));
      const system = Array.from({ length: width }, (_, i) =>
        Array.from({ length: width + 1 }, (_, j) => i === j ? (i > 1 ? 2 : 0) : 0));
      matrix.forEach((row, k) => {
        const weight = Math.min(1, cutoff / Math.max(1e-8, Math.abs(residuals[k])));
        for (let i = 0; i < width; i++) {
          for (let j = 0; j < width; j++) system[i][j] += weight * row[i] * row[j];
          system[i][width] += weight * row[i] * target[k];
        }
      });
      for (let i = 0; i < width; i++) {
        const best = system.reduce((pivot, row, k) => k > i && Math.abs(row[i]) > Math.abs(system[pivot][i]) ? k : pivot, i);
        [system[i], system[best]] = [system[best], system[i]];
        const diagonal = system[i][i];
        if (Math.abs(diagonal) < 1e-10) continue;
        for (let j = i; j <= width; j++) system[i][j] /= diagonal;
        for (let k = 0; k < width; k++) {
          if (k === i) continue;
          const multiple = system[k][i];
          for (let j = i; j <= width; j++) system[k][j] -= multiple * system[i][j];
        }
      }
      const updated = system.map(row => row[width]);
      if (updated.every((value, i) => Math.abs(value - beta[i]) < 1e-6)) return updated;
      beta = updated;
    }
    return beta;
  }
  const dot = (a, b) => a.reduce((total, x, i) => total + x * b[i], 0);

  function fitValuation(train, spec) {
    if (train.length < 4) throw new Error('Valuation requires at least four priced comparables');
    const selected = fields.filter(f => spec.features.includes(f.key));
    const scales = selected.map(f => featureScale(train, f.read));
    const origin = median(train.map(logTvl));
    function features(p) {
      return selected.map((f, i) => {
        const { lo, hi, center, scale } = scales[i];
        return (clip(f.read(p) ?? center, lo, hi) - center) / scale;
      });
    }
    let alpha, slope, coefficients = [];
    if (spec.type === 'ratio') {
      alpha = median(train.map(p => logCap(p) - logTvl(p)));
      slope = 1;
    } else if (spec.type === 'robust') {
      [alpha, slope] = robustTrend(train);
    } else {
      const matrix = train.map(p => [1, logTvl(p) - origin, ...features(p)]);
      let intercept;
      [intercept, slope, ...coefficients] = huberFit(matrix, train.map(logCap));
      alpha = intercept - slope * origin;
    }
    const base = p => alpha + slope * logTvl(p) + dot(features(p), coefficients);
    const buckets = new Map();
    if (spec.shrink) {
      for (const p of train) {
        const cat = p.category ?? '';
        if (!buckets.has(cat)) buckets.set(cat, []);
        buckets.get(cat).push(logCap(p) - base(p));
      }
    }
    const sectors = new Map([...buckets].map(([cat, residuals]) =>
      [cat, { n: residuals.length, adjustment: median(residuals) * residuals.length / (residuals.length + spec.shrink) }]));
    const predict = (p, sectorWeight = 1) => base(p) + sectorWeight * (sectors.get(p.category ?? '')?.adjustment ?? 0);
    const explain = p => ({ alpha, slope, tvlTerm: slope * logTvl(p), features: selected.map((f, i) =>
      ({ label: f.label, term: features(p)[i] * coefficients[i], filled: f.read(p) === null })),
    sector: sectors.get(p.category ?? '')?.adjustment ?? 0 });
    return { predict, explain };
  }

  const collapse = p => ({ ...p, cap: null, gecko: null, symbol: null });
  function shuffleField(rows, key, seed) {
    const rng = random(hash(key, seed) || 1);
    const values = rows.map(p => key === 'width' ? p.chains : p[key]);
    for (let i = values.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [values[i], values[j]] = [values[j], values[i]];
    }
    return rows.map((p, i) => ({ ...p, [key === 'width' ? 'chains' : key]: values[i] }));
  }
  function scoreSplit(train, test, spec, seed) {
    const fit = fitValuation(spec.placebo ? shuffleField(train, spec.placebo, seed) : train, spec);
    const input = test.map(collapse);
    const masked = spec.placebo ? shuffleField(input, spec.placebo, seed ^ 377) : input;
    return masked.map((p, i) => ({ slug: p.slug, actual: logCap(test[i]), prediction: fit.predict(p) }));
  }
  const residuals = checks => checks.map(p => p.actual - p.prediction);
  const objective = checks => {
    const abs = residuals(checks).map(Math.abs);
    return median(abs) + .25 * quantile(abs, .8);
  };
  function chooseModel(experiments) {
    const reference = experiments[robustIndex], referenceErrors = residuals(reference).map(Math.abs);
    let chosen = robustIndex;
    for (let i = 0; i < models.length; i++) {
      if (models[i].placebo) continue;
      const errors = residuals(experiments[i]).map(Math.abs);
      if (objective(experiments[i]) > objective(reference) - .04 ||
        median(errors) > median(referenceErrors) + .02 || quantile(errors, .8) > quantile(referenceErrors, .8) + .02) continue;
      if (objective(experiments[i]) < objective(experiments[chosen])) chosen = i;
    }
    return chosen;
  }

  function ranks(xs) {
    const sorted = xs.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]);
    const out = [];
    for (let i = 0; i < sorted.length;) {
      let j = i + 1;
      while (j < sorted.length && sorted[i][0] === sorted[j][0]) j++;
      for (let k = i; k < j; k++) out[sorted[k][1]] = (i + j - 1) / 2;
      i = j;
    }
    return out;
  }
  function spearman(checks) {
    const mid = (checks.length - 1) / 2;
    const x = ranks(checks.map(p => p.actual)).map(r => r - mid);
    const y = ranks(checks.map(p => p.prediction)).map(r => r - mid);
    const norm = Math.sqrt(dot(x, x) * dot(y, y));
    return norm > 0 ? dot(x, y) / norm : null;
  }
  function calibrate(checks) {
    const values = residuals(checks);
    return [.25, .75, .1, .9].map(q => quantile(values, q));
  }
  function summarize(checks) {
    const errors = residuals(checks), abs = errors.map(Math.abs);
    return { n: errors.length, med: Math.exp(median(abs)), p80: Math.exp(quantile(abs, .8)),
      rmse: Math.sqrt(mean(errors.map(e => e ** 2))), rho: spearman(checks),
      cover50: mean(checks.map((p, i) => Number(errors[i] >= p.bands[0] && errors[i] <= p.bands[1]))),
      cover80: mean(checks.map((p, i) => Number(errors[i] >= p.bands[2] && errors[i] <= p.bands[3]))) };
  }

  const CV_SEED = 82747;
  function partition(rows, familyOf, folds, seed = CV_SEED) {
    return Array.from({ length: folds }, (_, f) => rows.filter(p => hash(familyOf.get(p.slug), seed) % folds === f))
      .filter(group => group.length);
  }
  function groupedPredictions(groups, seed) {
    const experiments = models.map(() => []);
    groups.forEach((test, f) => {
      const train = groups.filter((_, i) => i !== f).flat();
      models.forEach((model, i) => experiments[i].push(...scoreSplit(train, test, model, seed + f)));
    });
    return experiments;
  }
  function holdout(groups, test, seed) {
    const fits = groupedPredictions(groups, seed);
    const choice = chooseModel(fits);
    const train = groups.flat();
    const checked = models.map((model, i) => {
      const bands = calibrate(fits[i]);
      return scoreSplit(train, test, model, seed + 1103).map(p => ({ ...p, bands }));
    });
    return { checked, choice, selected: checked[choice] };
  }
  function validateModels(rows, familyOf, cohortCheck = true, outerGroups = partition(rows, familyOf, 5)) {
    const checked = models.map(() => []), selected = [], choices = models.map(() => 0);
    const outer = outerGroups.map((test, f) => {
      const rest = outerGroups.filter((_, i) => i !== f);
      const result = holdout(rest, test, CV_SEED + f * 101);
      result.checked.forEach((checks, i) => checked[i].push(...checks));
      selected.push(...result.selected);
      choices[result.choice]++;
      return { test: test.length, train: rest.flat().length, model: models[result.choice].name };
    });
    const full = groupedPredictions(outerGroups, CV_SEED);
    const choice = chooseModel(full);
    let cohort = null;
    if (cohortCheck) {
      const dates = rows.map(p => p.listed).filter(Boolean).sort(order);
      const cutoff = dates[Math.floor(dates.length * .75)];
      const test = rows.filter(p => p.listed && p.listed >= cutoff);
      const testFamilies = new Set(test.map(p => familyOf.get(p.slug)));
      const earlier = rows.filter(p => p.listed && p.listed < cutoff);
      const train = earlier.filter(p => !testFamilies.has(familyOf.get(p.slug)));
      if (train.length >= 12 && test.length >= 2) {
        const result = holdout(partition(train, familyOf, 4), test, 19463);
        cohort = { cutoff, train: train.length, test: test.length, purged: earlier.length - train.length,
          missing: rows.length - dates.length, selected: summarize(result.selected), model: models[result.choice].name,
          robust: summarize(result.checked[robustIndex]) };
      }
    }
    return { n: rows.length, families: new Set(rows.map(p => familyOf.get(p.slug))).size, outer,
      metrics: checked.map((checks, i) => ({ name: models[i].name, ...summarize(checks) })),
      selected: summarize(selected), choices, cohort, model: models[choice], bands: calibrate(full[choice]) };
  }

  function nearestPeers(p, train, families) {
    const sameFamily = families.get(p.slug);
    return train.filter(peer => families.get(peer.slug) !== sameFamily).map(peer => {
      const same = p.category !== null && p.category === peer.category;
      const overlap = p.chains.filter(c => peer.chains.includes(c)).length / Math.max(1, new Set([...p.chains, ...peer.chains]).size);
      const distance = Math.abs(logTvl(p) - logTvl(peer)) + (same ? 0 : 1.5) - .28 * overlap;
      return { slug: peer.slug, name: peer.name, category: peer.category, tvl: peer.tvl,
        cap: peer.cap, multiple: peer.cap / peer.tvl, same, distance };
    }).sort((a, b) => a.distance - b.distance || order(a.slug, b.slug));
  }

  function peerSupport(p, peers, families) {
    const nearby = peers.filter(peer => peer.same && peer.distance < 2);
    const independent = new Set(nearby.map(peer => families.get(peer.slug))).size;
    const sizes = peers.map(peer => peer.tvl);
    const low = Math.min(...sizes), high = Math.max(...sizes);
    const outside = p.tvl > high ? p.tvl / high : p.tvl < low ? low / Math.max(1, p.tvl) : 1;
    const closest = nearby[0]?.distance ?? Infinity;
    const confidence = outside > 1 ? 'Low' :
      independent >= 5 && closest < 1 ? 'High' : independent >= 2 ? 'Medium' : 'Low';
    return { independent, outside, confidence };
  }

  const BOOTSTRAPS = 240, BOOTSTRAP_SEED = 20261114;
  function rankBootstrap(rows, train, spec, familyOf) {
    const groups = new Map();
    for (const p of train) {
      const key = familyOf.get(p.slug);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(p);
    }
    const units = [...groups.values()], rng = random(BOOTSTRAP_SEED);
    const ranks = new Map(rows.map(p => [p.slug, []]));
    for (let i = 0; i < BOOTSTRAPS; i++) {
      const sample = units.flatMap(() => units[Math.floor(rng() * units.length)]);
      const fit = fitValuation(sample, spec);
      const ordered = rows.map(p => ({ slug: p.slug, value: dollars(fit.predict(p)) }))
        .sort((a, b) => b.value - a.value || order(a.slug, b.slug));
      ordered.forEach((r, at) => ranks.get(r.slug).push(at + 1));
    }
    return new Map([...ranks].map(([slug, xs]) => [slug, {
      p10: Math.floor(quantile(xs, .1)), p90: Math.ceil(quantile(xs, .9)), top10: xs.filter(r => r <= 10).length / BOOTSTRAPS
    }]));
  }

  function valueBoard(candidates, train, validation, families) {
    const { model, bands } = validation;
    const fit = fitValuation(train, model);
    const rankBands = rankBootstrap(candidates, train, model, families);
    const without = new Map();
    return candidates.map(p => {
      const predicted = fit.predict(p), value = dollars(predicted);
      const peers = nearestPeers(p, train, families), examples = peers.slice(0, 5);
      const large = examples.reduce((best, peer) => peer.cap > best.cap ? peer : best);
      const omitFamily = families.get(large.slug);
      if (!without.has(omitFamily)) {
        without.set(omitFamily, fitValuation(train.filter(peer => families.get(peer.slug) !== omitFamily), model));
      }
      const support = peerSupport(p, peers, families);
      return { slug: p.slug, value, low: dollars(predicted + bands[2]), high: dollars(predicted + bands[3]),
        innerLow: dollars(predicted + bands[0]), innerHigh: dollars(predicted + bands[1]), rankBand: rankBands.get(p.slug),
        terms: fit.explain(p), ...support, same: support.independent, peerCount: peers.length, peers: examples,
        omitted: { slug: large.slug, family: omitFamily, value: dollars(without.get(omitFamily).predict(p)) } };
    }).sort((a, b) => b.value - a.value || order(a.slug, b.slug));
  }

  function compareRanks(a, b) {
    const raw = (r, weight) => r.terms.alpha + r.terms.tvlTerm +
      r.terms.features.reduce((acc, feature) => acc + feature.term, 0) + weight * r.terms.sector;
    const sign = weight => Math.sign(dollars(raw(a, weight)) - dollars(raw(b, weight))) ||
      -Math.sign(order(a.slug, b.slug));
    const base = sign(1), zero = sign(0), twice = sign(2);
    const end = zero !== base ? 0 : twice !== base ? 2 : null;
    if (end === null) return { reversed: false, zero: [dollars(raw(a, 0)), dollars(raw(b, 0))],
      twice: [dollars(raw(a, 2)), dollars(raw(b, 2))] };
    let same = 1, flip = end;
    for (let i = 0; i < 26; i++) {
      const mid = (same + flip) / 2;
      if (sign(mid) === base) same = mid;
      else flip = mid;
    }
    const weight = Math.abs(end - flip) < .001 ? end : flip + Math.sign(end - 1) * .001;
    return { reversed: true, weight, values: [dollars(raw(a, weight)), dollars(raw(b, weight))] };
  }

  globalThis.RadarValuation = { fitValuation, validateModels, chooseModel, partition, valueBoard, compareRanks,
    quantile, models, fields, dollars, BOOTSTRAPS, BOOTSTRAP_SEED };
})();
