import { labelBarSegments, screeningSummaryHtml } from './LabelBar';
import { lhsAvailibleSorting, rhsAvailibleSorting, rhsSortFor } from './Sorting';
import { consensusLabel, labelTallies, rankLabels, isLabelOrderReversed, barLabelOrder, labelDiversity } from './Consensus';

const edge = (label, time = '2020-01-01 00:00:00', score = -1) => ({ original: { label, time, user_quality_score: score } });
const node = (key, labels, times = []) => ({
  key,
  values: labels.map((l, i) => edge(l, times[i])),
});
const scored = pairs => pairs.map(([label, score]) => edge(label, undefined, score));

describe('labelBarSegments', () => {
  it('orders segments most to least chosen, reversed on request', () => {
    const tallies = labelTallies([edge('NFS'), edge('CFS'), edge('CFS'), edge('skip')]);
    const asc = labelBarSegments(tallies, rankLabels(tallies), 60);
    expect(asc.map(s => [s.label, s.count, s.x, s.width])).toEqual([
      ['CFS', 2, 0, 30],
      ['NFS', 1, 30, 15],
      ['skip', 1, 45, 15],
    ]);
    expect(labelBarSegments(tallies, rankLabels(tallies, true), 60).map(s => s.label)).toEqual(['skip', 'NFS', 'CFS']);
  });

  it('appends labels missing from the order', () => {
    const segs = labelBarSegments(labelTallies([edge('UFS'), edge('X')]), ['UFS'], 60);
    expect(segs.map(s => s.label)).toEqual(['UFS', 'X']);
    expect(segs.reduce((acc, s) => acc + s.width, 0)).toBeCloseTo(60);
  });
});

describe('consensus', () => {
  const edges = scored([['NFS', 0.1], ['NFS', -1], ['CFS', 0.9]]);

  it('breaks unweighted ties alphabetically', () => {
    expect(consensusLabel(scored([['UFS', 1], ['CFS', 1]]))).toBe('CFS');
  });

  it('weights by quality and ignores -1 voters', () => {
    expect(consensusLabel(edges)).toBe('NFS');
    expect(consensusLabel(edges, true)).toBe('CFS');
    expect(labelTallies(edges, true).get('NFS')).toBeCloseTo(0.1);
  });

  it('falls back to unweighted when no voter has a quality score', () => {
    expect(consensusLabel(scored([['NFS', -1], ['NFS', -1], ['CFS', -1]]), true)).toBe('NFS');
  });

  it('drives the label consensus sort in the configured mode', () => {
    const items = [{ key: '2', values: edges }, { key: '1', values: scored([['NFS', 1]]) }];
    expect([...items].sort(rhsSortFor('label consensus', false)).map(n => n.key)).toEqual(['1', '2']);
    expect([...items].sort(rhsSortFor('label consensus', true)).map(n => n.key)).toEqual(['2', '1']);
  });

  it('only flips label order for the reverse most chosen label sorts', () => {
    expect(isLabelOrderReversed('reverse most chosen label')).toBe(true);
    expect(isLabelOrderReversed('reverse most chosen label, then share')).toBe(true);
    expect(isLabelOrderReversed('reverse alphabetical labeler')).toBe(false);
  });
});

describe('most chosen label sorts', () => {
  const users = [
    node('zed', ['NFS', 'NFS', 'CFS']),      // NFS, 67%
    node('amy', ['NFS', 'UFS', 'CFS', 'NFS']), // NFS, 50%
    node('bob', ['CFS', 'CFS']),             // CFS, 100%
    node('cat', ['UFS', 'CFS']),             // tie -> CFS, 50%
  ];
  const order = name => [...users].sort(lhsAvailibleSorting[name]).map(n => n.key);

  it('groups by most chosen label, then name', () => {
    expect(order('most chosen label')).toEqual(['bob', 'cat', 'amy', 'zed']);
    expect(order('reverse most chosen label')).toEqual(['zed', 'amy', 'cat', 'bob']);
  });

  it('groups by most chosen label, then by share descending', () => {
    expect(order('most chosen label, then share')).toEqual(['bob', 'cat', 'zed', 'amy']);
    expect(order('reverse most chosen label, then share')).toEqual(['amy', 'zed', 'cat', 'bob']);
  });
});

describe('average label time sort', () => {
  it('orders statements by mean label time', () => {
    const items = [
      node('3', ['CFS', 'NFS'], ['2020-01-01 00:00:00', '2020-01-03 00:00:00']), // mean Jan 2
      node('1', ['CFS'], ['2020-01-05 00:00:00']),
      node('2', ['CFS'], ['2019-12-31 00:00:00']),
    ];
    const order = name => [...items].sort(rhsAvailibleSorting[name]).map(n => n.key);
    expect(order('average label time')).toEqual(['2', '3', '1']);
    expect(order('reverse average label time')).toEqual(['1', '3', '2']);
  });
});

describe('barLabelOrder', () => {
  const tallies = labelTallies([edge('UFS'), edge('UFS'), edge('skip'), edge('NFS'), edge('CFS'), edge('UFS')]);

  it('uses the same fixed order for every labeler by default, whatever the LHS sort', () => {
    expect(barLabelOrder(tallies)).toEqual(['CFS', 'NFS', 'UFS', 'skip']);
    expect(barLabelOrder(tallies, { barOrder: 'fixed', lhs: 'reverse most chosen label' })).toEqual(['CFS', 'NFS', 'UFS', 'skip']);
    expect(barLabelOrder(labelTallies([edge('UFS'), edge('CFS')]))).toEqual(['CFS', 'UFS']);
  });

  it('ranks per labeler when configured, reversed by the reverse "most chosen label" sorts', () => {
    expect(barLabelOrder(tallies, { barOrder: 'ranked', lhs: 'alphabetical labeler' })[0]).toBe('UFS');
    expect(barLabelOrder(tallies, { barOrder: 'ranked', lhs: 'reverse most chosen label' }).at(-1)).toBe('UFS');
  });
});

describe('label diversity', () => {
  it('is 0 for unanimous labels and 1 for an even split over all labels', () => {
    expect(labelDiversity([edge('CFS'), edge('CFS')], 3)).toBe(0);
    expect(labelDiversity([edge('CFS'), edge('NFS'), edge('UFS')], 3)).toBeCloseTo(1);
    expect(labelDiversity([edge('CFS'), edge('NFS')], 3)).toBeCloseTo(Math.log(2) / Math.log(3));
    expect(labelDiversity([], 3)).toBe(0);
  });

  it('sorts statements from most consistent to most contested, ties by id, and reverses', () => {
    const nodes = [
      node('3', ['CFS', 'NFS', 'UFS']),
      node('10', ['CFS', 'CFS', 'CFS']),
      node('2', ['CFS', 'CFS', 'NFS']),
      node('1', ['NFS', 'NFS']),
    ];
    const asc = [...nodes].sort(rhsAvailibleSorting['label diversity']).map(n => n.key);
    expect(asc).toEqual(['1', '10', '2', '3']);
    expect([...nodes].sort(rhsAvailibleSorting['reverse label diversity']).map(n => n.key)[0]).toBe('3');
  });
});

describe('screeningSummaryHtml', () => {
  const color = () => '#000';

  it('reports correct answers per known label in the fixed order, leaving skips out of the score', () => {
    const html = screeningSummaryHtml(
      { UFS: { UFS: 1, CFS: 1 }, CFS: { CFS: 3, NFS: 1, skip: 2 } }, color
    );
    expect(html).toContain('(6 answered, 2 skipped)');
    expect(html).toContain('Correct: 4/6 (66.7%)');
    expect(html.indexOf('Known CFS: 3/4 correct (chose CFS 3, NFS 1), 2 skipped')).toBeLessThan(html.indexOf('Known UFS: 1/2'));
  });

  it('says so when the labeler answered no screening sentences', () => {
    expect(screeningSummaryHtml(undefined, color)).toContain('no screening answers');
  });
});
