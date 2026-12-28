import { columnMaxWidth, tooltipPosition, TOOLTIP_GAP, VIEWPORT_MARGIN } from './TooltipPosition';

const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });
const viewport = { width: 1200, height: 800 };
const tip = { width: 300, height: 200 };

describe('tooltipPosition', () => {
  it('puts a statement tooltip to the right of the node, away from its edges, vertically centered', () => {
    const pos = tooltipPosition(rect(700, 300, 120, 20), tip, viewport, 'rhs');
    expect(pos).toEqual({ left: 820 + TOOLTIP_GAP, top: 210, placement: 'right' });
  });

  it('puts a labeler tooltip to the left of the node', () => {
    const pos = tooltipPosition(rect(400, 300, 200, 20), tip, viewport, 'lhs');
    expect(pos).toEqual({ left: 400 - TOOLTIP_GAP - 300, top: 210, placement: 'left' });
  });

  it('moves below the node, pushed toward the side without edges, when there is no room beside it', () => {
    const pos = tooltipPosition(rect(1000, 100, 150, 20), tip, viewport, 'rhs');
    expect(pos).toEqual({ left: 1200 - 300 - VIEWPORT_MARGIN, top: 120 + TOOLTIP_GAP, placement: 'below' });
    expect(tooltipPosition(rect(50, 100, 150, 20), tip, viewport, 'lhs').left).toBe(VIEWPORT_MARGIN);
  });

  it('flips above the node near the bottom of the viewport', () => {
    const pos = tooltipPosition(rect(1000, 700, 150, 20), tip, viewport, 'rhs');
    expect(pos.placement).toBe('above');
    expect(pos.top).toBe(700 - TOOLTIP_GAP - 200);
  });

  it('keeps a centered tooltip inside the viewport', () => {
    expect(tooltipPosition(rect(700, 5, 120, 20), tip, viewport, 'rhs').top).toBe(VIEWPORT_MARGIN);
  });
});

describe('columnMaxWidth', () => {
  it('limits a stacked tooltip to the node column, or leaves it alone when the column is too narrow', () => {
    expect(columnMaxWidth(rect(150, 100, 63, 10), viewport, 'lhs')).toBe(213 - VIEWPORT_MARGIN);
    expect(columnMaxWidth(rect(100, 100, 50, 10), viewport, 'lhs')).toBeUndefined();
    expect(columnMaxWidth(rect(900, 100, 50, 10), viewport, 'rhs')).toBe(1200 - 900 - VIEWPORT_MARGIN);
    expect(columnMaxWidth(rect(1414, 100, 8, 10), viewport, 'rhs')).toBeUndefined();
  });
});
