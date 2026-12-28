import * as d3 from "d3";
import { consensusLabel, labelEntropy, labelTallies, rankLabels } from "./Consensus";

function alphabeticalSort (a, b) {
  return a.localeCompare(b);
}
function sourceAlphabeticalSort (a, b) {
  return alphabeticalSort(a.key, b.key);
}
function sourceQualitySort (a, b) {
  return d3.ascending(
        a.values[0].original.user_quality_score,
        b.values[0].original.user_quality_score
  );
}
function freqs (xs) {
    const counts = {};
    for (const x of xs) {
      counts[x] = counts[x] ? counts[x] + 1 : 1;
    }
    return counts
}
// Groups statements by consensus label (see Consensus.consensusLabel), then by id
function makeTargetLabelSort (weighted) {
  const cache = new WeakMap();
  const consensus = node => {
    if (!cache.has(node)) cache.set(node, consensusLabel(node.values, weighted));
    return cache.get(node);
  };
  return (a, b) => consensus(a).localeCompare(consensus(b)) || targetNumericalIdSort(a, b);
}
const targetLabelSort = makeTargetLabelSort(false);
const targetWeightedLabelSort = makeTargetLabelSort(true);
function targetNumericalIdSort (a, b) {
  return d3.ascending(parseInt(a.key), parseInt(b.key));
}
function reverseSortResult (a, b, cmp) {
    return cmp(a, b) * -1;
}

function targetAritySort (a, b) {

  const aLabels = a.values.map(d => (d.original.label ? d.original.label : 'ERROR NO LABEL DATA').toString());
  const bLabels = b.values.map(d => (d.original.label ? d.original.label : 'ERROR NO LABEL DATA').toString());
  const aFreqs = freqs(aLabels);
  const bFreqs = freqs(bLabels);
  // https://www.30secondsofcode.org/js/s/most-frequent-array-element/#:~:text=1%20Use%20Array.prototype.reduce%20%28%29%20to%20map%20unique%20values,get%20the%20most%20frequent%20value%20in%20the%20array.
  const aTotal = Object.values(aFreqs).reduce(
      (acc, count) => acc + count,
      0
  );
  const bTotal = Object.values(bFreqs).reduce(
      (acc, count) => acc + count,
      0
  );
  return aTotal - bTotal;
}

// Skips are only counted when present, i.e. when "Omit Skips" is off in the configuration panel.
const dominantLabelCache = new WeakMap();
export function dominantLabel (node) {
  if (dominantLabelCache.has(node)) return dominantLabelCache.get(node);
  const tallies = labelTallies(node.values);
  const label = rankLabels(tallies)[0] || '';
  const total = node.values.length;
  const result = { label, share: total ? tallies.get(label) / total : 0 };
  dominantLabelCache.set(node, result);
  return result;
}

function sourceDominantLabelSort (a, b) {
  return dominantLabel(a).label.localeCompare(dominantLabel(b).label)
    || sourceAlphabeticalSort(a, b);
}

function sourceDominantLabelShareSort (a, b) {
  return dominantLabel(a).label.localeCompare(dominantLabel(b).label)
    || d3.descending(dominantLabel(a).share, dominantLabel(b).share)
    || sourceAlphabeticalSort(a, b);
}

const avgTimeCache = new WeakMap();
export function averageLabelTime (node) {
  if (avgTimeCache.has(node)) return avgTimeCache.get(node);
  const times = node.values
    .map(d => Date.parse(String(d.original.time).replace(' ', 'T')))
    .filter(t => !Number.isNaN(t));
  const avg = times.length ? d3.mean(times) : Infinity;
  avgTimeCache.set(node, avg);
  return avg;
}

function targetAverageTimeSort (a, b) {
  return d3.ascending(averageLabelTime(a), averageLabelTime(b))
    || targetNumericalIdSort(a, b);
}

// Entropy is proportional to the normalized label diversity shown in the tooltip, so it orders the same way.
const entropyCache = new WeakMap();
function targetDiversitySort (a, b) {
  const h = node => {
    if (!entropyCache.has(node)) entropyCache.set(node, labelEntropy(node.values));
    return entropyCache.get(node);
  };
  return d3.ascending(h(a), h(b)) || targetNumericalIdSort(a, b);
}

function labelerAritySort (a, b) {

  const aSources = a.values.map(d => (d.original.source ? d.original.source : 'ERROR NO SOURCE DATA').toString());
  const bSources = b.values.map(d => (d.original.source ? d.original.source : 'ERROR NO SOURCE DATA').toString());
  const aFreqs = freqs(aSources);
  const bFreqs = freqs(bSources);
  // https://www.30secondsofcode.org/js/s/most-frequent-array-element/#:~:text=1%20Use%20Array.prototype.reduce%20%28%29%20to%20map%20unique%20values,get%20the%20most%20frequent%20value%20in%20the%20array.
  const aTotal = Object.values(aFreqs).reduce(
      (acc, count) => acc + count,
      0
  );
  const bTotal = Object.values(bFreqs).reduce(
      (acc, count) => acc + count,
      0
  );
  return aTotal - bTotal;
}

export const lhsAvailibleSorting = {
    "alphabetical labeler": sourceAlphabeticalSort,
    "reverse alphabetical labeler": (a, b) => reverseSortResult(a, b, sourceAlphabeticalSort),
    "ascending labeler quality score": sourceQualitySort,
    "descending labeler quality score": (a, b) => reverseSortResult(a, b, sourceQualitySort),
    "labeler arity": labelerAritySort,
    "reverse labeler arity": (a, b) => reverseSortResult(a,b,labelerAritySort),
    "most chosen label": sourceDominantLabelSort,
    "reverse most chosen label": (a, b) => reverseSortResult(a, b, sourceDominantLabelSort),
    "most chosen label, then share": sourceDominantLabelShareSort,
    "reverse most chosen label, then share": (a, b) => reverseSortResult(a, b, sourceDominantLabelShareSort),
}
export const rhsAvailibleSorting = {
    "numerical id": targetNumericalIdSort,
    "reverse numerical id": (a, b) => reverseSortResult(a, b, targetNumericalIdSort),
    "label consensus": targetLabelSort,
    "label arity": targetAritySort,
    "reverse label arity": (a, b) => reverseSortResult(a,b,targetAritySort),
    "reverse label consensus":  (a, b) => reverseSortResult(a, b, targetLabelSort),
    "average label time": targetAverageTimeSort,
    "reverse average label time": (a, b) => reverseSortResult(a, b, targetAverageTimeSort),
    "label diversity": targetDiversitySort,
    "reverse label diversity": (a, b) => reverseSortResult(a, b, targetDiversitySort),
}

// How each sort orders the nodes, top to bottom; shown in the Configuration drawer.
export const lhsSortDescriptions = {
    "alphabetical labeler": "Labelers by name, A to Z.",
    "reverse alphabetical labeler": "Labelers by name, Z to A.",
    "ascending labeler quality score": "Lowest quality score first (labelers without a score, -1, come first).",
    "descending labeler quality score": "Highest quality score first; labelers without a score come last.",
    "labeler arity": "Fewest labels first.",
    "reverse labeler arity": "Most labels first.",
    "most chosen label": "Grouped by each labeler's most chosen label (alphabetical groups), then by name within a group.",
    "reverse most chosen label": "Same groups as \"most chosen label\", with groups and names in reverse order.",
    "most chosen label, then share": "Grouped by each labeler's most chosen label, then by how much of their labeling that label makes up, highest first. Labelers who nearly always give the same label rise to the top of their group.",
    "reverse most chosen label, then share": "Reverse of \"most chosen label, then share\": groups in reverse order, lowest share first within a group.",
};
export const rhsSortDescriptions = {
    "numerical id": "Statements by id, smallest first.",
    "reverse numerical id": "Statements by id, largest first.",
    "label consensus": "Grouped by consensus label (the color of the square, unweighted or quality-weighted as configured), then by id.",
    "reverse label consensus": "Same groups as \"label consensus\" in reverse order.",
    "label arity": "Fewest labels first.",
    "reverse label arity": "Most labels first.",
    "average label time": "Earliest mean labeling time first, so statements labeled early in the effort are at the top.",
    "reverse average label time": "Latest mean labeling time first.",
    "label diversity": "Most consistently labeled first: statements where everyone chose the same label are at the top, evenly split statements at the bottom.",
    "reverse label diversity": "Most contested first: statements whose labels are most evenly split are at the top.",
}

// RHS comparator for the chosen sort; "label consensus" follows the configured consensus mode.
export function rhsSortFor (name, weightedConsensus = false) {
  if (!weightedConsensus) return rhsAvailibleSorting[name];
  if (name === "label consensus") return targetWeightedLabelSort;
  if (name === "reverse label consensus") return (a, b) => reverseSortResult(a, b, targetWeightedLabelSort);
  return rhsAvailibleSorting[name];
}
