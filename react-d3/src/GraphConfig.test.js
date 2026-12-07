import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import GraphConfig, { validateNumericFields } from './GraphConfig';
import { GraphContext, defaults } from './GraphContext';

global.IS_REACT_ACT_ENVIRONMENT = true;

let latestConfig;
function Provider({ children }) {
  const state = useState(defaults);
  [latestConfig] = state;
  return <GraphContext.Provider value={state}>{children}</GraphContext.Provider>;
}

let container;
let root;
beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

// React tracks input values itself, so set it through the native setter before dispatching
function typeInto(input, value) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  act(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

test('numeric fields accept any text while typing and are validated when applied', () => {
  const onApply = jest.fn();
  act(() => { root.render(<Provider><GraphConfig onApply={onApply} /></Provider>); });
  const lhs = container.querySelector('input[name="leftRenderThreshold"]');
  const form = container.querySelector('form');

  typeInto(lhs, '');
  expect(lhs.value).toBe('');
  typeInto(lhs, '1x');
  act(() => { form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });

  expect(onApply).not.toHaveBeenCalled();
  expect(lhs.classList).toContain('is-invalid');
  expect(lhs.parentElement.querySelector('.invalid-feedback').textContent)
    .toBe('"1x" is not a whole number; enter a whole number 0 or more.');
  expect(document.activeElement).toBe(lhs);

  typeInto(lhs, ' 12 ');
  expect(lhs.classList).not.toContain('is-invalid');
  act(() => { form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });

  expect(onApply).toHaveBeenCalledTimes(1);
  expect(latestConfig.filterConf.leftRenderThreshold).toBe(12);
  expect(latestConfig.drafts).toBeUndefined();
});

test('validateNumericFields reports missing, non-numeric and out-of-range values per field', () => {
  expect(validateNumericFields({ leftRenderThreshold: '0', rightRenderThreshold: '6', port: '443' })).toEqual({});
  expect(validateNumericFields({ leftRenderThreshold: ' ', rightRenderThreshold: '-1', port: '70000' })).toEqual({
    leftRenderThreshold: 'LHS Threshold is required: enter a whole number 0 or more.',
    rightRenderThreshold: 'RHS Threshold must be 0 or more.',
    port: 'Port must be between 1 and 65535.',
  });
});
