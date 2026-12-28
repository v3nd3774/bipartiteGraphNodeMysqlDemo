// Places a graph tooltip beside the hovered node, on the side away from its edges, so the edge ends stay visible.
// Labelers (LHS) have their edges on the right, so the tooltip goes to the left of the label; statements (RHS)
// have their edges on the left, so it goes to the right. When that side lacks room, the tooltip moves above or
// below the node instead, pushed as far as it fits toward the side without edges.
// All coordinates are viewport (client) pixels.
export const TOOLTIP_GAP = 12;
export const VIEWPORT_MARGIN = 8;

export function tooltipPosition(nodeRect, tipSize, viewport, side) {
  const { width: w, height: h } = tipSize;
  const minLeft = VIEWPORT_MARGIN;
  const maxLeft = Math.max(minLeft, viewport.width - w - VIEWPORT_MARGIN);
  const maxTop = Math.max(VIEWPORT_MARGIN, viewport.height - h - VIEWPORT_MARGIN);
  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
  const centeredTop = clamp(nodeRect.top + nodeRect.height / 2 - h / 2, VIEWPORT_MARGIN, maxTop);

  const besideLeft = side === 'lhs'
    ? nodeRect.left - TOOLTIP_GAP - w
    : nodeRect.right + TOOLTIP_GAP;
  if (besideLeft >= minLeft && besideLeft <= maxLeft) {
    return { left: besideLeft, top: centeredTop, placement: side === 'lhs' ? 'left' : 'right' };
  }

  // Not enough room beside the node: stack vertically, below if it fits, otherwise above.
  const left = side === 'lhs' ? minLeft : maxLeft;
  const below = nodeRect.bottom + TOOLTIP_GAP;
  if (below + h <= viewport.height - VIEWPORT_MARGIN) return { left, top: below, placement: 'below' };
  const above = nodeRect.top - TOOLTIP_GAP - h;
  if (above >= VIEWPORT_MARGIN) return { left, top: above, placement: 'above' };
  return { left, top: centeredTop, placement: 'overlap' };
}

// Narrower max width for a tooltip that has no room beside the node, so that, stacked above or below it, the
// tooltip stays within the node's column instead of reaching over the edges. Undefined when the column is too
// narrow (under minWidth) to hold a readable tooltip.
export function columnMaxWidth(nodeRect, viewport, side, minWidth = 200) {
  const width = side === 'lhs'
    ? nodeRect.right - VIEWPORT_MARGIN
    : viewport.width - nodeRect.left - VIEWPORT_MARGIN;
  return width >= minWidth ? width : undefined;
}
