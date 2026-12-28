// Shared label-consensus logic used by the RHS squares, the "label consensus" sort and the label bars,
// so every view agrees on the winning label (ties go to the alphabetically first label).

// Users with a negative quality score (-1 = not enough gold data) get no say in the weighted vote.
export function qualityWeight(edge) {
  const score = Number(edge.original.user_quality_score);
  return Number.isFinite(score) && score > 0 ? score : 0;
}

// Map of label -> number of edges (or summed quality weight when `weighted`).
export function labelTallies(edges, weighted = false) {
  const tallies = new Map();
  edges.forEach(e => {
    const label = String(e.original.label);
    tallies.set(label, (tallies.get(label) || 0) + (weighted ? qualityWeight(e) : 1));
  });
  return tallies;
}

export function tallyTotal(tallies) {
  let total = 0;
  tallies.forEach(v => { total += v; });
  return total;
}

// Labels from most to least chosen, ties alphabetical; `reverse` flips the whole order.
export function rankLabels(tallies, reverse = false) {
  const ranked = [...tallies.keys()]
    .sort((a, b) => (tallies.get(b) - tallies.get(a)) || a.localeCompare(b));
  return reverse ? ranked.reverse() : ranked;
}

// Winning label; the weighted vote falls back to the unweighted one when no voter has a quality score.
export function consensusLabel(edges, weighted = false) {
  const tallies = labelTallies(edges, weighted);
  if (weighted && tallyTotal(tallies) === 0) return consensusLabel(edges, false);
  return rankLabels(tallies)[0];
}

// Only the "most chosen label" reverse sorts flip the bar/tooltip order to least -> most chosen.
export function isLabelOrderReversed(lhsSortName = '') {
  return lhsSortName.startsWith('reverse most chosen label');
}

// Default label bar order, shared by every labeler and statement so bars can be compared at a glance.
// Labels outside this list follow alphabetically.
export const FIXED_LABEL_ORDER = ['CFS', 'NFS', 'UFS'];
export const BAR_ORDERS = {
  fixed: `fixed: ${FIXED_LABEL_ORDER.join(', ')}`,
  ranked: 'most chosen first',
};

export function fixedLabelOrder(labels) {
  const known = FIXED_LABEL_ORDER.filter(l => labels.includes(l));
  const rest = labels.filter(l => !FIXED_LABEL_ORDER.includes(l)).sort((a, b) => a.localeCompare(b));
  return [...known, ...rest];
}

// Segment order for a node's label bar under the configured bar order (default: fixed).
export function barLabelOrder(tallies, sortingConf = {}) {
  if (sortingConf.barOrder === 'ranked') return rankLabels(tallies, isLabelOrderReversed(sortingConf.lhs));
  return fixedLabelOrder([...tallies.keys()]);
}

// Shannon entropy (nats) of the label distribution on `edges`.
export function labelEntropy(edges) {
  const tallies = labelTallies(edges);
  const total = tallyTotal(tallies);
  let h = 0;
  tallies.forEach(c => { if (c > 0) h -= (c / total) * Math.log(c / total); });
  return h;
}

// Label diversity in [0, 1]: entropy divided by its maximum, log(labelCount), where labelCount is the number
// of distinct labels in the displayed data. 0 = every labeler chose the same label, 1 = labels evenly split.
export function labelDiversity(edges, labelCount) {
  if (!edges.length || labelCount < 2) return 0;
  return labelEntropy(edges) / Math.log(labelCount);
}
