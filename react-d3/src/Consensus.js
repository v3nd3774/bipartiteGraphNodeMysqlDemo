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
