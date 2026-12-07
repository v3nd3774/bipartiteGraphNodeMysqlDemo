import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import * as d3 from 'd3';
import Graph from './Graph';
import SummaryStats from './SummaryStats';
import { GraphContext, defaults } from './GraphContext';

jest.mock('d3', () => ({ ...jest.requireActual('d3'), json: jest.fn() }));
// The configuration drawer's time pickers import CSS from node_modules, which Jest can't parse
jest.mock('./TimeRanges', () => () => null);
jest.mock('./DateTimeRanges', () => () => null);

global.IS_REACT_ACT_ENVIRONMENT = true;

// jsdom does not implement SVG layout APIs used by Graph.js
window.SVGElement.prototype.getComputedTextLength = () => 10;
window.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 10, height: 10 });
// ...nor matchMedia, used by the react-bootstrap Offcanvas configuration drawer
window.matchMedia = window.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));

const rows = [
  { source: 'NFS', target: 1, label: 'NFS' },
  { source: 'NFS', target: 2, label: 'NFS' },
  { source: 'CFS', target: 2, label: 'CFS' },
].map((r, i) => ({
  ...r,
  time: `2019-08-1${i} 12:00:00`,
  content: `sentence ${r.target}`,
  user_quality_score: 0.5,
  value: 2,
}));

const populatedResponse = {
  data: rows,
  summary_stats: {
    edge_cnt: 3,
    unique_node_set_size: { LHS: 2, RHS: 2 },
    unique_node_cnts: {
      LHS: [{ label: 'NFS', cnt: 2 }, { label: 'CFS', cnt: 1 }],
      RHS: [{ label: 1, cnt: 1 }, { label: 2, cnt: 2 }],
    },
    min_date: '2019-08-09T00:00:00.000000Z',
    max_date: '2019-08-13T00:00:00.000000Z',
  },
};

// What the backend returns for the default filters (Omit Skips on, thresholds 10)
const emptyResponse = {
  data: [],
  summary_stats: {
    edge_cnt: 0,
    unique_node_set_size: { LHS: 0, RHS: 0 },
    unique_node_cnts: { LHS: [], RHS: [] },
    min_date: '2019-08-09T00:00:00.000000Z',
    max_date: '2019-08-09T00:00:00.000000Z',
  },
};

let latestConfig;
let setLatestConfig;
function Provider({ initial, children }) {
  const state = useState(initial);
  [latestConfig, setLatestConfig] = state;
  return <GraphContext.Provider value={state}>{children}</GraphContext.Provider>;
}

let container;
let root;
beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  jest.resetAllMocks();
  jest.restoreAllMocks();
});

test('response fetched by Graph is kept in config and rendered by SummaryStats', async () => {
  d3.json.mockResolvedValue(populatedResponse);
  const initial = {
    ...defaults,
    isLoaded: true,
    response: emptyResponse,
    data: { ...defaults.data, noDataModal: true, noDataModalTable: true, noDataModalSummary: true },
  };

  await act(async () => {
    root.render(<Provider initial={initial}><Graph /></Provider>);
  });

  expect(d3.json).toHaveBeenCalled();
  expect(latestConfig.response).toBe(populatedResponse);
  expect(latestConfig.data.noDataModalSummary).toBe(false);

  await act(async () => {
    root.render(<Provider initial={latestConfig}><SummaryStats /></Provider>);
  });

  expect(container.querySelector('.edge-cnt > p').textContent).toBe('Total Edges: 3');
  expect(container.querySelector('.lhs-node-set-cnt > p').textContent).toBe('Total originating nodes (LHS): 2');
  expect(container.querySelector('.rhs-node-set-cnt > p').textContent).toBe('Total terminal nodes (RHS): 2');
  expect(container.textContent).not.toContain('No data to display.');

  // Statement text for the dropdown's selected id (most edges first: statement 2)
  expect(container.querySelector('p.rhs-content').textContent).toBe('Statement 2: sentence 2');
  const select = container.querySelector('select[name="rhs-summary-selector"]');
  act(() => {
    select.selectedIndex = 1;
    select.dispatchEvent(new Event('change'));
  });
  expect(container.querySelector('p.rhs-content').textContent).toBe('Statement 1: sentence 1');

  // Hovering a statement segment explains it, including both consensus votes
  const tooltip = () => document.querySelector('div.summary-tooltip');
  const segment = [...container.querySelectorAll('div.rhs-node-unique-cnts rect.summary-segment')]
    .find(r => d3.select(r).datum().key === 2);
  act(() => { segment.dispatchEvent(new MouseEvent('mouseover')); });
  expect(tooltip().style.visibility).toBe('visible');
  expect(tooltip().textContent).toContain('Statement 2');
  expect(tooltip().textContent).toContain('2 of 3 edges (66.67%) · rank 1 of 2');
  expect(tooltip().textContent).toContain('Quality-weighted consensus');
  act(() => { segment.dispatchEvent(new MouseEvent('mouseout')); });
  expect(tooltip().style.visibility).toBe('hidden');

  // Help icons sit next to each headline count
  expect(container.querySelectorAll('span.summary-help').length).toBe(5);
});

test('SummaryStats shows a message instead of crashing on an empty response', async () => {
  const initial = { ...defaults, isLoaded: true, response: emptyResponse };

  await act(async () => {
    root.render(<Provider initial={initial}><SummaryStats /></Provider>);
  });

  expect(container.querySelector('.lhs-node-unique-cnts').textContent).toBe('No data to display.');
  expect(container.querySelector('.edge-cnt').textContent.trim()).toBe('');
});

test('Graph refetches on filter changes but not on zoom or its own response update', async () => {
  d3.json.mockResolvedValue(populatedResponse);
  const initial = { ...defaults, isLoaded: true, response: emptyResponse };

  await act(async () => {
    root.render(<Provider initial={initial}><Graph /></Provider>);
  });
  expect(d3.json).toHaveBeenCalledTimes(1);

  await act(async () => {
    setLatestConfig(prev => ({ ...prev, zoomLevel: 2 }));
  });
  expect(d3.json).toHaveBeenCalledTimes(1);
  expect(latestConfig.response).toBe(populatedResponse);

  await act(async () => {
    setLatestConfig(prev => ({ ...prev, filterConf: { ...prev.filterConf, leftRenderThreshold: 0 } }));
  });
  expect(d3.json).toHaveBeenCalledTimes(2);
});
