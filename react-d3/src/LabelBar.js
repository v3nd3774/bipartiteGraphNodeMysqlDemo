import { consensusLabel, labelTallies, rankLabels, tallyTotal } from './Consensus';

export const LABEL_BAR_WIDTH = 60;
export const LABEL_BAR_HEIGHT = 20;
export const LABEL_BAR_GAP = 10;

// Splits a fixed-width bar into one segment per label, sized by its tally (see Consensus.labelTallies).
// Segments follow `order` (e.g. Consensus.rankLabels); tallied labels missing from it are appended alphabetically.
export function labelBarSegments(tallies, order = [], width = LABEL_BAR_WIDTH) {
  let total = 0;
  tallies.forEach(v => { total += v; });
  const ordered = order.map(String).filter(l => tallies.has(l));
  const extra = [...tallies.keys()].filter(l => !ordered.includes(l)).sort();
  let x = 0;
  return [...ordered, ...extra].map(label => {
    const count = tallies.get(label);
    const share = total ? count / total : 0;
    const segment = { label, count, share, x, width: width * share };
    x += segment.width;
    return segment;
  });
}

export function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// HTML version of the bar for tooltips, followed by one summary row per segment in the same order.
export function labelBarHtml(segments, colorScale, formatCount = c => String(c), width = 120) {
  const bar = segments.map(s =>
    `<span style="display:inline-block;width:${(100 * s.share).toFixed(3)}%;height:100%;background:${colorScale(s.label)}"></span>`
  ).join('');
  const rows = segments.map(s =>
    `<span style="color:${colorScale(s.label)}">&#9632;</span> ${escapeHtml(s.label)}: ${formatCount(s.count)} (${(100 * s.share).toFixed(1)}%)`
  ).join('<br/>');
  return `<div style="display:flex;width:${width}px;height:12px;border:1px solid #ccc;margin:2px 0">${bar}</div>${rows}`;
}

// Label bars (plain + quality-weighted) and both consensus rows for a statement's edges; shared by the
// Graph RHS tooltip and the Summary Statistics tooltip so they always agree.
export function consensusSummaryHtml(edges, colorScale, { reversed = false, useWeighted = false } = {}) {
  const plain = labelTallies(edges);
  const weighted = labelTallies(edges, true);
  const order = rankLabels(plain, reversed);
  const hasQuality = tallyTotal(weighted) > 0;
  const consensusRow = (name, label, active) =>
    `<br/>${name} consensus: <span style="color:${colorScale(label)}">&#9632;</span> ${escapeHtml(label)}` +
    (active ? " <em>(square)</em>" : "");
  return `<strong>Labels</strong> (${edges.length})` +
    labelBarHtml(labelBarSegments(plain, order), colorScale) +
    `<br/><strong>Quality-weighted</strong>` +
    (hasQuality ? labelBarHtml(labelBarSegments(weighted, order), colorScale, c => c.toFixed(2)) : "<em>no quality data</em>") +
    consensusRow("Unweighted", consensusLabel(edges, false), !useWeighted) +
    consensusRow("Quality-weighted", consensusLabel(edges, true), useWeighted) +
    (hasQuality ? "" : " <em>(no quality data, uses unweighted)</em>");
}
