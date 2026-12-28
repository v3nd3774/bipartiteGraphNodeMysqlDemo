
import { renderToString } from 'react-dom/server'
import Button from 'react-bootstrap/Button'; // Add this import
import Offcanvas from 'react-bootstrap/Offcanvas';
import Form from 'react-bootstrap/Form';
import OverlayTrigger from 'react-bootstrap/OverlayTrigger';
import Popover from 'react-bootstrap/Popover';
import GraphConfig from './GraphConfig';
import TimeRanges from './TimeRanges';
import DateTimeRanges from './DateTimeRanges';
import Download from './Download';
import Upload from './Upload';
import { clearSavedSettings, defaultConfig, pickConfigSettings, readSavedSettings, saveSettings } from './SavedSettings';
import React, {useContext, useState, useEffect, useRef} from 'react';
import * as d3 from "d3";
import ShowModal from './ShowModal'
import axios from 'axios';
import { GraphContext } from './GraphContext';
import { Loading } from './Loading';
import { d3Bipartite } from './d3Bipartite';
import { updateConfig } from './Utility.js';
import { lhsAvailibleSorting, rhsSortFor, dominantLabel } from './Sorting';
import Legend from './Legend';
import { labelBarSegments, consensusSummaryHtml, screeningSummaryHtml, escapeHtml, LABEL_BAR_WIDTH, LABEL_BAR_HEIGHT, LABEL_BAR_GAP } from './LabelBar';
import { barLabelOrder, consensusLabel, labelTallies } from './Consensus';
import { columnMaxWidth, tooltipPosition } from './TooltipPosition';
import { genTRFilter, genDTRFilter } from './TimeFilters';
import './Graph.css';

const TOOLTIP_MAX_WIDTH = "300px";

// http://www.d3noob.org/2013/01/using-multiple-axes-for-d3js-graph.html
// https://github.com/ilyabo/d3-bipartite/blob/master/src/index.js#L46
// will need to create module to perform the zoom shown below with above resources totally redo viz
// https://observablehq.com/@d3/zoomable-area-chart?collection=@d3/d3-zoom
// above example has static y axis; will need this to be a static x axis with y axis being the zoomable part

function getWindowDimensions() {
  const { innerWidth: width, innerHeight: height } = window;
  return { height, width };
}

export default function Graph () {

  var [config, setConfig] = useContext(GraphContext)
  const [selectedNodes, setSelectedNodes] = useState(() => readSavedSettings().selectedNodes || []);
  const selectedNodesRef = useRef(selectedNodes);
  const [hideUnselected, setHideUnselected] = useState(() => Boolean(readSavedSettings().hideUnselected));
  const [showConfig, setShowConfig] = useState(false);
  const zoomRef = useRef(null);
  // Legend toggles: labels whose nodes were selected from the legend
  const [legendLabels, setLegendLabels] = useState(() => readSavedSettings().legendLabels || []);
  const [legendIncludesLabelers, setLegendIncludesLabelers] = useState(() => readSavedSettings().legendIncludesLabelers ?? true);
  const legendLabelsRef = useRef(legendLabels);
  const legendIncludesLabelersRef = useRef(legendIncludesLabelers);
  // label -> { targets: statements whose consensus square has the label, sources: labelers who chose it most }
  const labelNodesRef = useRef({});
  // "either": an edge counts as selected when either end is selected.
  // "both": when labelers are selected the edge's labeler must be one of them, and likewise for statements.
  const [selectionRule, setSelectionRule] = useState(() => readSavedSettings().selectionRule || 'either');
  const selectionRuleRef = useRef(selectionRule);
  selectionRuleRef.current = selectionRule;
  const sourceIdsRef = useRef(new Set());
  // Per-labeler screening answers from the API ({ labeler: { knownLabel: { chosenLabel: count } } }); absent when
  // the API has no screening query configured.
  const screeningRef = useRef(undefined);
  const selectionCacheRef = useRef({});

  function isEdgeSelected(edge, selected) {
    const cache = selectionCacheRef.current;
    if (cache.selected !== selected || cache.sourceIds !== sourceIdsRef.current) {
      const all = new Set(selected);
      const sources = new Set(selected.filter(n => sourceIdsRef.current.has(n)));
      const targets = new Set(selected.filter(n => !sourceIdsRef.current.has(n)));
      selectionCacheRef.current = { selected, sourceIds: sourceIdsRef.current, all, sources, targets };
    }
    const { all, sources, targets } = selectionCacheRef.current;
    const src = String(edge.source);
    const tgt = String(edge.target);
    if (selectionRuleRef.current !== 'both') return all.has(src) || all.has(tgt);
    if (all.size === 0) return false;
    return (sources.size === 0 || sources.has(src)) && (targets.size === 0 || targets.has(tgt));
  }
  legendLabelsRef.current = legendLabels;
  legendIncludesLabelersRef.current = legendIncludesLabelers;

  // Only hand-picked nodes are stored; nodes selected through the legend are rebuilt from the legend toggles
  // after each draw, which keeps the cookie small however many nodes a label selects.
  useEffect(() => {
    const fromLegend = legendNodes(legendLabels, legendIncludesLabelers);
    saveSettings({
      hideUnselected,
      selectionRule,
      selectedNodes: selectedNodes.filter(n => !fromLegend.has(n)),
      legendLabels,
      legendIncludesLabelers,
    });
  }, [hideUnselected, selectedNodes, legendLabels, legendIncludesLabelers, selectionRule]);

  function legendNodes(labels, includeLabelers, sides = includeLabelers ? ['targets', 'sources'] : ['targets']) {
    const nodes = new Set();
    labels.forEach(label => sides.forEach(side => {
      (labelNodesRef.current[label]?.[side] || []).forEach(n => nodes.add(n));
    }));
    return nodes;
  }

  function toggleLegendLabel(label) {
    const nodes = legendNodes([label], legendIncludesLabelers);
    if (legendLabels.includes(label)) {
      setLegendLabels(prev => prev.filter(l => l !== label));
      setSelectedNodes(prev => prev.filter(n => !nodes.has(n)));
    } else {
      setLegendLabels(prev => [...prev, label]);
      setSelectedNodes(prev => [...new Set([...prev, ...nodes])]);
    }
  }

  function changeLegendIncludesLabelers(include) {
    setLegendIncludesLabelers(include);
    const labelers = legendNodes(legendLabels, true, ['sources']);
    setSelectedNodes(prev => include
      ? [...new Set([...prev, ...labelers])]
      : prev.filter(n => !labelers.has(n)));
  }
  const hideUnselectedRef = useRef(hideUnselected);

  useEffect(() => {
    selectedNodesRef.current = selectedNodes;
  }, [selectedNodes]);
  useEffect(() => {
    hideUnselectedRef.current = hideUnselected;
  }, [hideUnselected]);


  var { detectedHeight, detectedWidth } = getWindowDimensions();
  var result;

  function updatePathStyles(selectedNodes, colorScale) {
    const allPaths = d3.select("svg").selectAll("g path");
    const shouldHideUnselected = hideUnselectedRef.current;
    allPaths
      .transition()
      .style("stroke", d => colorScale(d.original.label))
      .style("stroke-width", d => {
        const isSelected = isEdgeSelected(d.original, selectedNodes);
        if (shouldHideUnselected && !isSelected) {
          return 0; // Hide unselected edges in hide mode
        }
        return isSelected ? d.thickness * 2 : d.thickness;
      })
      .style("opacity", d => {
        const isSelected = isEdgeSelected(d.original, selectedNodes);
        if (shouldHideUnselected && !isSelected) {
          return 0; // Hide unselected edges in hide mode
        }
        return isSelected ? 1.0 : 0.5;
      });
  }

  function doSth(event, i, rawData, svg, colorScale) {
    // If hide mode is enabled, don't apply hover effects
    if (hideUnselectedRef.current) return;
    const hoveredNodeId = String(i.key);
    // Use the ref to get the latest selectedNodes
    const currentSelectedNodes = selectedNodesRef.current;

    d3.select("svg").selectAll("g path")
      .filter(d => String(d.original.source) !== hoveredNodeId)
      .transition()
      .style("stroke", d => {
        // If this edge is connected to a selected node, keep its color
        if (isEdgeSelected(d.original, currentSelectedNodes)) {
          return colorScale(d.original.label);
        }
        // Otherwise, make it white (translucent)
        return "white";
      })
      .style("stroke-width", d => {
        // If this edge is connected to a selected node, keep it visible
        if (isEdgeSelected(d.original, currentSelectedNodes)) {
          return d.thickness * 2;
        }
        return 0;
      })
      .style("opacity", d => {
        if (isEdgeSelected(d.original, currentSelectedNodes)) {
          return 0.5;
        }
        return 0;
      });

    d3.select("svg").selectAll("g path")
      .filter(d => String(d.original.source) === hoveredNodeId)
      .transition()
      .style("stroke", d => colorScale(d.original.label))
      .style("stroke-width", d => d.thickness * 2)
      .style("opacity", 0.5);
  }
  function stopDoSthTgt(event, d, rawData, svg, colorScale) {
    tooltip.style("visibility", "hidden");
    // If hide mode is enabled, don't reset to normal opacity
    if (hideUnselectedRef.current) return;
    const currentSelectedNodes = selectedNodesRef.current;

    // --- 2. Reset Paths ---
    d3.select("svg").selectAll("g path")
      .transition()
      .style("stroke", p => colorScale(p.original.label))
      .style("stroke-width", p => {
        // If connected to selected node, make it thicker
        if (isEdgeSelected(p.original, currentSelectedNodes)) {
          return p.thickness * 2;
        }
        return p.thickness;
      })
      .style("opacity", p => {
        // If connected to selected node, make it more opaque
        if (isEdgeSelected(p.original, currentSelectedNodes)) {
          return 1.0; // Full opacity for selected nodes
        }
        return 0.5; // Normal opacity for others
      });
  }
  // Shows the shared tooltip beside `element`, on the side away from its edges (see TooltipPosition)
  function showTooltipBeside(html, element, side) {
    tooltip.html(html).style("max-width", TOOLTIP_MAX_WIDTH).style("left", "0px").style("top", "0px").style("visibility", "visible");
    const nodeRect = element.getBoundingClientRect();
    const viewport = { width: document.documentElement.clientWidth, height: window.innerHeight };
    let tip = tooltip.node().getBoundingClientRect();
    let { left, top, placement } = tooltipPosition(nodeRect, tip, viewport, side);
    const narrow = columnMaxWidth(nodeRect, viewport, side);
    // Stacked above/below the node: keep it within the node's column, off the edges, when the column allows
    if (placement !== 'left' && placement !== 'right' && narrow && narrow < tip.width) {
      tooltip.style("max-width", `${narrow}px`);
      tip = tooltip.node().getBoundingClientRect();
      ({ left, top } = tooltipPosition(nodeRect, tip, viewport, side));
    }
    tooltip
      .style("left", `${left + window.scrollX}px`)
      .style("top", `${top + window.scrollY}px`);
  }

  function doSthTgt(event, d, rawData, svg, colorScale, labelCount) {
    const currentSelectedNodes = selectedNodesRef.current;
    // If hide mode is enabled, still show tooltip but don't apply hover effects
    const shouldHideUnselected = hideUnselectedRef.current;
    // --- 1. Tooltip Logic ---
    const textContent = d.values[0]?.original?.content || "No additional info available.";
    showTooltipBeside(
      `<strong>${escapeHtml(d.key)}</strong><br/>${escapeHtml(textContent)}` +
      `<hr style="margin:4px 0"/>` +
      consensusSummaryHtml(d.values, colorScale, {
        sortingConf: config.sortingConf,
        useWeighted: Boolean(config.consensusConf?.weighted),
        labelCount,
      }),
      event.currentTarget,
      'rhs'
    );

    // If hide mode is enabled, don't apply hover effects
    if (shouldHideUnselected) return;

    // --- 2. Path Filtering Logic ---
    const all = d3.select("svg").selectAll("g path");
    const hoveredNodeId = String(d.key);

    // Filter out paths NOT connected to the hovered node
    all.filter(p => String(p.original.target) !== hoveredNodeId)
      .transition()
      .style("stroke", p => {
        // If this edge is connected to a selected node, keep its color
        if (isEdgeSelected(p.original, currentSelectedNodes)) {
          return colorScale(p.original.label);
        }
        // Otherwise, make it white (translucent)
        return "white";
      })
      .style("stroke-width", p => {
        // If this edge is connected to a selected node, keep it visible
        if (isEdgeSelected(p.original, currentSelectedNodes)) {
          return p.thickness * 2; // Thicker for selected nodes
        }
        // Otherwise, hide it
        return 0;
      })
      .style("opacity", p => {
        // If this edge is connected to a selected node, keep it visible
        if (isEdgeSelected(p.original, currentSelectedNodes)) {
          return 0.5; // Or 1.0 if you want them fully opaque
        }
        // Otherwise, hide it
        return 0;
      });

    // Always highlight edges connected to the hovered node
    all.filter(p => String(p.original.target) === hoveredNodeId)
      .transition()
      .style("stroke", p => colorScale(p.original.label))
      .style("stroke-width", p => p.thickness * 2) // Make hovered edges prominent
      .style("opacity", 0.5);
  }


  while (typeof detectedHeight === "undefined") {
     result = getWindowDimensions();
     detectedHeight = result.height;
     detectedWidth = result.width;
  }

  // One shared tooltip; re-renders reuse it so stale tooltips from earlier draws can't stay visible
  const tooltip = d3.select("body").selectAll("div.svg-tooltip").data([null]).join("div")
    .attr("class", "svg-tooltip")
    .style("position", "absolute")
    .style("visibility", "hidden")
    .style("background-color", "rgba(0, 0, 0, 0.8)")
    .style("color", "#fff")
    .style("padding", "10px")
    .style("border-radius", "4px")
    .style("font-family", "arial")
    .style("font-size", "14px")
    .style("max-width", TOOLTIP_MAX_WIDTH) // Good for 1-3 sentences
    .style("pointer-events", "none")
    .style("z-index", "1000");

  function createLayoutData (filteredData, summary_data, filtered = false, rawHeight=detectedHeight * 2, width=detectedWidth * 1.5, padding=config.canvas.padding) {
    function onlyUnique(value, index, array) {
      return array.indexOf(value) === index;
    }
    let edge_cnt = summary_data.edge_cnt
    let gamma = Math.log(edge_cnt + 1) / 2
    let height = rawHeight * gamma
    let theta = (1 + (1 / Math.log(edge_cnt)) - 1/2) / (Math.E - .832)
    let padding_value = height / (edge_cnt * theta)
    let currentScale = config.zoomLevel
    const layout = d3Bipartite(
            lhsAvailibleSorting[config.sortingConf.lhs],
            rhsSortFor(config.sortingConf.rhs, config.consensusConf?.weighted),
            currentScale
    )
      .width(width * gamma)
      .height(height)
      .padding(height/edge_cnt)
      .source(d => d.source)
      .target(d => d.target)
      .value(d => d.value);
    return layout(filteredData);
  }

  function getColorScheme(originLabels) {
    const uniqueLabels = [...new Set(originLabels)];
    const colorScheme = d3.schemeTableau10;
    const colorScale = d3.scaleOrdinal()
        .domain(uniqueLabels)
        .range(colorScheme);
    return colorScale;
  }

  function drawReact(layoutData, filterKey, rawData, summaryData, margin = {left: 0, right: 0}) {
    // clear the svg
    d3.select("div.container").selectAll("*").remove()
    d3.select("div.container").append("svg")

    const svg = d3.select("div.container > svg")
    let min_x = Math.min(...layoutData.flows.map(d => d.start.x)) - 15
    let min_y = Math.min(...layoutData.flows.map(d => d.end.y)) - 15
    let max_x = Math.max(...layoutData.flows.map(d => d.end.x)) + 15
    let max_y = Math.max(...layoutData.flows.map(d => d.end.y)) + 15
    svg.attr("viewBox", [
        min_x,
        min_y,
        min_x + max_x,
        min_y + max_y
      ])
    svg.attr("width", `${detectedWidth}px`)
    svg.attr("height", `${detectedHeight}px`)
    d3.select("svg").selectAll("g").remove();
    const container = d3.select("svg").append('g')
       .attr('transform', 'translate(' + margin.left + ',' + margin.top + ')');
    const nodeWidth = 1;
    let { flows, sources, targets } = createLayoutData(
      rawData,
      summaryData,
      false
    );

    const originLabels = flows.map(flow => flow.original.label)
    const colorScale = getColorScheme(originLabels);
    const uniqueLabels = [...new Set(originLabels)];

    // Functional update: `config` here is the stale pre-fetch closure and would overwrite `response`
    setConfig(prev => Object.assign({}, prev, {colorScale: colorScale}, {uniqueLabels: uniqueLabels}))

    const currentSelectedNodes = selectedNodesRef.current;
    // flow lines
    let lines = container.append('g')
      .selectAll('path')
      .data(flows)
      .enter().append('path')
      .attr('d', d => d.path)
      .attr('fill', 'none')
      .attr('stroke', d =>
             colorScale(d.original.label)
      )
      .attr('stroke-width', d => d.thickness)
      // Apply initial styles based on selection and hide mode
      .style("opacity", d => {
        const isSelected = isEdgeSelected(d.original, currentSelectedNodes);
        if (hideUnselectedRef.current && !isSelected) {
          return 0; // Hide unselected edges
        }
        return isSelected ? 1.0 : 0.5;
      })
      .style("stroke-width", d => {
        const isSelected = isEdgeSelected(d.original, currentSelectedNodes);
        if (hideUnselectedRef.current && !isSelected) {
          return 0; // Hide unselected edges
        }
        return isSelected ? d.thickness * 2 : d.thickness;
      });
      // Apply initial styles based on selection
    // source node rectangles
    let source_nodes = container.append('g')
      .selectAll('rect')
      .data(flows)
      .enter().append('rect')
      .attr('x', d => d.start.x - nodeWidth/2)
      .attr('y', d => d.start.y)
      .attr('width', nodeWidth)
      .attr('height', d => d.start.height)
      .attr('fill', d =>
             colorScale(d.original.label)
      )
      .attr('stroke', 'none');
    // target node rectangles
    let target_nodes = container.append('g')
      .selectAll('rect')
      .data(flows)
      .enter().append('rect')
      .attr('x', d => d.end.x - nodeWidth/2)
      .attr('y', d => d.end.y)
      .attr('width', nodeWidth)
      .attr('height', d => d.end.height)
      .attr('fill', d =>
             colorScale(d.original.label)
      )
      .attr('stroke', 'none');

// 1. Create a group for source labels to match the target label structure
const srclabelGroups = container.append('g')
  .selectAll('g.src-label-group')
  .data(sources)
  .enter().append('g')
  .attr('class', 'src-label-group')
  // This centers the group exactly at the node's vertical midpoint
  .attr('transform', d => `translate(${d.x - 15}, ${d.y + d.height / 2})`);

// 2. Append text to the groups
srclabelGroups.append('text')
  .attr('font-family', 'arial')
  .attr('font-size', 20)
  .attr('alignment-baseline', 'middle')
  .attr('text-anchor', 'end') // Changed to 'end' so text flows left, away from the node
  .attr('fill', 'black')
  .text(d => d.key);

// 2b. Stacked label-share bar to the left of each username; lives in the label group so it zooms with the text.
// Offset by the widest username so all bars line up in one column.
const maxSrcTextWidth = d3.max(srclabelGroups.select('text').nodes(), n => n.getComputedTextLength()) || 0;
const barX = -(maxSrcTextWidth + LABEL_BAR_GAP + LABEL_BAR_WIDTH);
// Segment order follows the configured bar order: the same fixed label order for everyone by default
const lhsSegments = new Map();
srclabelGroups.each(function (d) {
  const group = d3.select(this);
  const tallies = labelTallies(d.values);
  const segments = labelBarSegments(tallies, barLabelOrder(tallies, config.sortingConf));
  lhsSegments.set(d.key, segments);
  const bar = group.append('g')
    .attr('class', 'lhs-label-bar')
    .attr('transform', `translate(${barX}, ${-LABEL_BAR_HEIGHT / 2})`);
  bar.selectAll('rect.lhs-label-bar-segment')
    .data(segments)
    .enter().append('rect')
    .attr('class', 'lhs-label-bar-segment')
    .attr('x', s => s.x)
    .attr('y', 0)
    .attr('width', s => s.width)
    .attr('height', LABEL_BAR_HEIGHT)
    .attr('fill', s => colorScale(s.label));
  bar.append('rect')
    .attr('width', LABEL_BAR_WIDTH)
    .attr('height', LABEL_BAR_HEIGHT)
    .attr('fill', 'none')
    .attr('stroke', '#333')
    .attr('stroke-width', 0.5);
});

function lhsTooltipHtml(d) {
  const segments = lhsSegments.get(d.key) || [];
  const score = Number(d.values[0]?.original?.user_quality_score);
  const quality = Number.isFinite(score) && score >= 0 ? score.toFixed(3) : "none";
  const rows = segments.map(s =>
    `<span style="color:${colorScale(s.label)}">&#9632;</span> ${escapeHtml(s.label)}: ${s.count} (${(100 * s.share).toFixed(1)}%)`
  ).join('<br/>');
  const screening = screeningRef.current;
  return `<strong>${escapeHtml(d.key)}</strong> (${d.values.length} labels)<br/>Quality score: ${quality}<br/>${rows}` +
    (screening === undefined ? "" : screeningSummaryHtml(screening[d.key], colorScale, { sortingConf: config.sortingConf }));
}

// 3. Attach the events to the group; the tooltip covers the name and the bar
srclabelGroups
  .on("mouseenter", (event, d) => {
    showTooltipBeside(lhsTooltipHtml(d), event.currentTarget, 'lhs');
    doSth(event, d, rawData, svg, colorScale);
  })
  .on("mouseleave", (event, d) => {
    tooltip.style("visibility", "hidden");
    stopDoSthTgt(event, d, rawData, svg, colorScale);
  })
  .on("click.selection", (event, d) => {
    event.stopPropagation();
    const nodeId = String(d.key);
    const currentSelectedNodes = selectedNodesRef.current;  // <- Get from ref
    const newSelectedNodes = currentSelectedNodes.includes(nodeId)  // <- Use ref
      ? currentSelectedNodes.filter(id => id !== nodeId)  // <- Use ref
      : [...currentSelectedNodes, nodeId];  // <- Use ref
    setSelectedNodes(newSelectedNodes);
    updatePathStyles(newSelectedNodes, colorScale);
  });

// 1. Change selection to 'g' instead of 'text'
const tgtlabels = container.append('g')
  .selectAll('g.label-group')
  .data(targets)
  .enter().append('g')
  .attr('class', 'label-group')
  // Move the group to the target position
  .attr('transform', d => `translate(${d.x}, ${d.y + d.height/2})`);

const weightedConsensus = Boolean(config.consensusConf?.weighted);
var itemIdxToConcensus = {}
tgtlabels.each(d => {
    itemIdxToConcensus[d.key] = consensusLabel(d.values, weightedConsensus)
})

const labelNodes = {};
const addLabelNode = (label, id, side) => {
  labelNodes[label] = labelNodes[label] || { targets: new Set(), sources: new Set() };
  labelNodes[label][side].add(String(id));
};
targets.forEach(d => addLabelNode(itemIdxToConcensus[d.key], d.key, 'targets'));
sources.forEach(d => addLabelNode(dominantLabel(d).label, d.key, 'sources'));
labelNodesRef.current = labelNodes;
sourceIdsRef.current = new Set(sources.map(d => String(d.key)));
// Labels still toggled on in the legend also select matching nodes that appear after a redraw
if (legendLabelsRef.current.length > 0) {
  const legendSelected = legendNodes(legendLabelsRef.current, legendIncludesLabelersRef.current);
  setSelectedNodes(prev => [...new Set([...prev, ...legendSelected])]);
}

// 2. Append the text to the groups
const textElements = tgtlabels.append('text')
  .attr('font-family', 'arial')
  .attr('font-size', 20)
  .attr('alignment-baseline', 'middle')
  .attr('text-anchor', 'start') // Changed to start so the box follows the text
  .attr('fill', 'black')
  .text(d => d.key);

// 3. Append the consensus squares, offset by the widest statement id so they line up in one column
const maxTgtTextWidth = d3.max(textElements.nodes(), n => n.getComputedTextLength()) || 0;
tgtlabels.append('rect')
  .attr('x', maxTgtTextWidth + 10) // 10px gap
  .attr('y', -10) // Center vertically (half of height 20)
  .attr('width', 20)
  .attr('height', 20)
  .attr('fill', d => colorScale(itemIdxToConcensus[d.key]));

// 4. Re-attach events to the group so the whole area is interactive
const labelCount = new Set(rawData.map(row => String(row.label))).size;
tgtlabels
  .on("mouseenter", (event, d) => doSthTgt(event, d, rawData, svg, colorScale, labelCount))
  .on("mouseleave", (event, d) => stopDoSthTgt(event, d, rawData, svg, colorScale))
  .on("click", (event, d) => {
    event.stopPropagation();
    const nodeId = String(d.key);
    const currentSelectedNodes = selectedNodesRef.current;  // <- Get from ref
    const newSelectedNodes = currentSelectedNodes.includes(nodeId)  // <- Use ref
      ? currentSelectedNodes.filter(id => id !== nodeId)  // <- Use ref
      : [...currentSelectedNodes, nodeId];  // <- Use ref
    setSelectedNodes(newSelectedNodes);
    updatePathStyles(newSelectedNodes, colorScale);
  });

    let path_str = lines._groups[0][0].getAttribute("d")
    let path_parts = path_str.split(' ')
    let last_x = path_parts[2].split(',')[0]
    let last_x_int = parseInt(last_x)

    function handleZoom(e) {
      //const eventType = e.sourceEvent.type;
      //let cont = d3.select('svg g')
      //let old_transform = cont.attr('transform');
      //let old_scale = 1
      //if (old_transform.includes('scale')) {
      //  old_scale = parseFloat(old_transform.split(' ')[1].split(',')[0]);
      //}
      //if (eventType !== 'wheel') {
      //  e.transform.k = old_scale
      //}
      //function scaleAndMaintainOffset(domElement, _, __) {
      // let old_transform = domElement.getAttribute("transform")

      // let new_transform_to_apply_dict = {
      //  'scale': [e.transform.k, 1],
      // }

      // let merged_transform_dict = {}

      // if (!(old_transform == null || old_transform == "" || typeof old_transform == "undefined")) {
      //   let prev_transform_dict = old_transform.split(/[^,] [^,]/).reduce((acc, setting) => {
      //          let name = setting.split('(')[0]
      //          let value = setting.split('(')[1].slice(0,-1)
      //          let values = value.split(',')
      //          acc[name] = values.map(parseFloat)
      //          return acc
      //      }, {})
      //   merged_transform_dict = Object.assign(merged_transform_dict, prev_transform_dict)
      // }

      // merged_transform_dict = Object.assign(merged_transform_dict, new_transform_to_apply_dict)

      // if ('scale' in merged_transform_dict && 'translate' in merged_transform_dict) {
      //      let scale = merged_transform_dict['scale']
      //      let translate = merged_transform_dict['translate']
      //      let original_translate = parseFloat(d3.select(domElement).attr("data-original-translate-x"))
      //      translate[0] = original_translate
      //      let new_translate = translate.map((val, idx) => val * scale[idx])
      //      merged_transform_dict['translate'] = new_translate
      // }

      // let transform_str = Object.entries(merged_transform_dict).map(([name, values]) => {
      //      return `${name}(${values.join(',')})`
      //  }).join(' ')

      // d3.select(domElement).attr("transform", transform_str);
      //}

      //tgtlabels
      //  .attr('x', d => last_x_int / e.transform.k)

      //srclabels._groups[0].forEach(scaleAndMaintainOffset)
      //tgtlabels._groups[0].forEach(scaleAndMaintainOffset)

      //cont
      //    .attr("transform", `scale(1, ${e.transform.k}) translate(0, ${e.transform.y})`);
      //setConfig(updateConfig("zoomLevel", e.transform.k, newConfig))
            //

const currentK = e.transform.k;
  const cont = d3.select('svg g');

  // 1. Scale the main container
  cont.attr("transform", `translate(0, ${e.transform.y}) scale(1, ${currentK})`);

  // 2. Faster text growth math
  // We use currentK directly now.
  // If it's STILL too slow, you can use (currentK * 1.5)
  const labelScale = currentK;

  tgtlabels.attr('transform', d => {
    const centerY = d.y + d.height / 2;

    // Logic:
    // X scale = labelScale (Grows 1:1 with zoom)
    // Y scale = labelScale / currentK (Grows 1:1 with zoom, but cancels parent stretch)
    return `translate(${d.x}, ${centerY}) scale(${labelScale}, ${labelScale / currentK})`;
  });

  //srclabels.attr('transform', d => {
  //  return `translate(${d.x}, ${d.y + d.height / 2}) scale(${labelScale}, ${labelScale / currentK})`;
  //});
srclabelGroups.attr('transform', d => {
  const centerY = d.y + d.height / 2;
  // We include the -15 offset here so the labels stay pinned to the left of the nodes
  return `translate(${d.x - 15}, ${centerY}) scale(${labelScale}, ${labelScale / currentK})`;
});

  // Identity zoom is the default, so it is stored as "no zoom" and doesn't keep the cookie alive
  const zoomTransform = (currentK === 1 && e.transform.y === 0) ? undefined : { k: currentK, y: e.transform.y };
  setConfig(prev => ({ ...updateConfig("zoomLevel", currentK, prev), zoomTransform }));

    }
    let zoom = d3.zoom()
      .scaleExtent([0.1, 10])
      .on('zoom', handleZoom)

    zoomRef.current = zoom
    d3.select('svg')
        .call(zoom)
    // Restore the remembered zoom (from the cookie or from before this redraw)
    if (config.zoomTransform) {
      d3.select('svg').call(zoom.transform, d3.zoomIdentity.translate(0, config.zoomTransform.y).scale(config.zoomTransform.k))
    }
  }

  async function drawChart() {

    d3.select("div.container").selectAll("*").remove()
    let stringToInject = renderToString(<Loading/>)
    d3.select("div.container").html(stringToInject)
    var reactData;
    const endpoint = config.data.api.endpoint ? "environ" : "testingsample"
    var api_url = `${config.data.api.protocol}://${config.data.api.host}:${config.data.api.port}/${endpoint}`
    var filterObj = {
            "LHSThresh": config.filterConf.leftRenderThreshold,
            "RHSThresh": config.filterConf.rightRenderThreshold,
            "OmitSkip": config.filterConf.omitSkip,
            "DiversityMin": config.filterConf.diversityMin ?? 0,
            "DiversityMax": config.filterConf.diversityMax ?? 1,
            "TimeFilters": JSON.stringify({
                "time_filters": config.filterConf.timeRanges.map(
                    function (range) {
                        return {
                            "start": range[0],
                            "end": range[1]
                        }
                    }
                )
            }),
            "DateTimeFilters": JSON.stringify({
                "datetime_filters": config.filterConf.datetimeRanges.map(
                    function (range) {
                        return {
                            "start": range[0],
                            "end": range[1]
                        }
                    }
                )
            }),
        }

    var filterQueryStr = Object.entries(filterObj).map(([key, value]) => `${key}=${value}`).join('&')
    var targetSampleDatsetStr = `TargetDataset=${config.targetsampledataset}`
    var api_url = `${api_url}?${filterQueryStr}`
    if(endpoint == "testingsample") {
        api_url = `${api_url}&${targetSampleDatsetStr}`
    }
    if(config.data.api.getorPost) {
      reactData = await d3.json(api_url, function(error, data) {
        return data
      });

    } else {
      reactData = await axios.post(
        api_url,
        {
          MYSQL_HOST: config.data.api.host,
          MYSQL_PORT: config.data.api.port,
          MYSQL_DB: config.data.db.name,
          MYSQL_JOIN_QUERY: config.data.db.joinQuery,
          MYSQL_LABEL_COLUMN: config.data.db.labelCol,
          MYSQL_LABELER_COLUM: config.data.db.labelerCol ,
          MYSQL_LABELEE_ID_COLUMN: config.data.db.labeleeIdCol,
          MYSQL_LABELEE_CONTENT_COLUMN: config.data.db.labeleeContentCol ,
          MYSQL_TIME_COLUMN: config.data.db.timeCol,
          MYSQL_OUTPUT_TIME_FORMAT: config.data.db.timeOutFormat
        })
      reactData = reactData
    }
    console.log("rawReactData")
    console.log(reactData)
    // purge elements from being rendered that have less than 10 targets
    const svg = d3.select("div.container > svg")
    svg.selectAll("*").remove()
    if (reactData.data.length == 0) {
            console.log("No data to display")
            setConfig(prev => updateConfig("response", reactData, Object.assign({}, prev, {
                data: Object.assign({}, prev.data, { noDataModal: true, noDataModalTable: true, noDataModalSummary: true})
            })))
    } else {
        setConfig(prev => updateConfig("response", reactData, Object.assign({}, prev, {
            data: Object.assign({}, prev.data, { noDataModal: false, noDataModalTable: false, noDataModalSummary: false})
        })))
        //console.log("Storing data")
        //console.log(config)

        function parseTime( t ) {
           //https://stackoverflow.com/a/141504
           var d = new Date();
           var time = t.match( /(\d+)(?::(\d\d))?\s*(p?)/ );
           d.setHours( parseInt( time[1]) + (time[3] ? 12 : 0) );
           d.setMinutes( parseInt( time[2]) || 0 );
           return d;
        }
        const rawData = reactData.data
        screeningRef.current = reactData.screening
        const dataForConsideration = rawData.map(function (d) {
            var out = {}
            for(var k in d) out[k] = d[k]
            out['timeParsed'] = new Date(out['time'])
            return out
        })
        const summaryData =  reactData.summary_stats
        drawReact(
            createLayoutData(
                dataForConsideration,
                summaryData,
                false
            ),
            undefined,
            dataForConsideration,
            summaryData
        )
    }
  }

  // Refetch only when request/render settings change. Do not depend on config.response
  // (set by drawChart itself) or config.zoomLevel (set on every zoom tick).
  useEffect(()=>{
    drawChart()
  }, [config.canvas, config.canvas.viewBox, config.data.api, config.sortingConf.lhs, config.sortingConf.rhs, config.sortingConf.barOrder, config.consensusConf?.weighted, config.filterConf.omitSkip, config.filterConf.timeRanges, config.filterConf.datetimeRanges, config.filterConf.leftRenderThreshold, config.filterConf.rightRenderThreshold, config.filterConf.diversityMin, config.filterConf.diversityMax])

  useEffect(() => {
    // Update path styles whenever selectedNodes changes
    if (config.colorScale && selectedNodes.length > 0) {
      updatePathStyles(selectedNodes, config.colorScale);
    }
  }, [selectedNodes, config.colorScale])

  useEffect(() => {
    // Update path styles whenever hideUnselected changes
    if (config.colorScale) {
      updatePathStyles(selectedNodes, config.colorScale);
    }
  }, [hideUnselected, config.colorScale, selectedNodes, selectionRule]);

  return (
  <div>
    <Legend
      selectedLabels={legendLabels}
      onToggle={toggleLegendLabel}
      includeLabelers={legendIncludesLabelers}
      onIncludeLabelersChange={changeLegendIncludesLabelers}
    />
    <div style={{ marginBottom: '10px', display: 'flex', gap: '10px' }}>
      <Button
        variant={hideUnselected ? "primary" : "outline-primary"}
        onClick={() => {
          const newHideState = !hideUnselected;
          setHideUnselected(newHideState);
          // When toggling hide mode, update the visual styles
          if (config.colorScale) {
            updatePathStyles(selectedNodes, config.colorScale);
          }
        }}
      >
        {hideUnselected ? "\u2713 Hide Unselected" : "Hide Unselected"}
      </Button>
      <Button
        variant="outline-secondary"
        onClick={() => {
          setSelectedNodes([]);
          setLegendLabels([]);
          // Update visual styles immediately
          if (config.colorScale) {
            updatePathStyles([], config.colorScale);
          }
        }}
      >
        Reset Selections
      </Button>
      <Form.Select
        size="sm"
        style={{ width: 'auto' }}
        aria-label="Which edges count as selected"
        title="Which edges are highlighted, and kept by Hide Unselected"
        value={selectionRule}
        onChange={e => setSelectionRule(e.target.value)}
      >
        <option value="either">Edges: either end selected</option>
        <option value="both">Edges: both ends selected</option>
      </Form.Select>
      <OverlayTrigger
        trigger={['hover', 'focus']}
        placement="bottom-start"
        overlay={
          <Popover id="selection-help">
            <Popover.Header as="h6">What gets hidden?</Popover.Header>
            <Popover.Body>
      Click labelers (left) or statements (right) to select them; the legend buttons select by label.
      Edges counted as selected are drawn thicker; <strong>Hide Unselected</strong> hides every other edge
      (nothing is hidden from the data or the other tabs, and it has no effect until something is selected).{' '}
      {selectionRule === 'both'
        ? <>With <em>both ends selected</em>, an edge stays only if it leads to one of the selected statements
            (when any are selected) <em>and</em> comes from one of the selected labelers (when any are selected),
            e.g. NFS in the legend keeps just the NFS labelers' edges into NFS-consensus statements.</>
        : <>With <em>either end selected</em>, an edge stays if its labeler <em>or</em> its statement is selected,
            so a selected labeler keeps all of their edges, including those into statements that are not selected.</>}
            </Popover.Body>
          </Popover>
        }
      >
        <span
          role="img"
          tabIndex={0}
          aria-label="Help: what Hide Unselected hides"
          className="help-icon"
        >?</span>
      </OverlayTrigger>
      <Button variant="outline-dark" onClick={() => setShowConfig(true)}>
        &#9881; Configuration
      </Button>
    </div>
    <Offcanvas show={showConfig} onHide={() => setShowConfig(false)} placement="end" className="config-drawer">
      <Offcanvas.Header closeButton>
        <Offcanvas.Title>Configuration</Offcanvas.Title>
      </Offcanvas.Header>
      <Offcanvas.Body>
        <p className="text-muted small">
          Settings, selections and zoom are remembered in a browser cookie for this version of the app.
        </p>
        <Button
          variant="outline-danger"
          size="sm"
          className="mb-3"
          onClick={() => {
            clearSavedSettings();
            setSelectedNodes([]);
            setHideUnselected(false);
            setLegendLabels([]);
            setLegendIncludesLabelers(true);
            setSelectionRule('either');
            setConfig(prev => ({ ...prev, ...pickConfigSettings(defaultConfig()) }));
            if (zoomRef.current) d3.select('svg').call(zoomRef.current.transform, d3.zoomIdentity);
            setShowConfig(false);
          }}
        >
          Reset saved settings
        </Button>
        <GraphConfig onApply={() => setShowConfig(false)} />
        <TimeRanges />
        <DateTimeRanges />
        <Download />
        <Upload />
      </Offcanvas.Body>
    </Offcanvas>
    <div className="container">
      <ShowModal
        title={"No Data"}
        body={"No data to display."}
        setShow={
            ((cfg, sConf, show) => {
                var newData = Object.assign({}, cfg.data, { noDataModal: show })
                var newConfig = Object.assign({}, cfg, {data: newData})
                sConf(newConfig)
            })}
        configPath={["data", "noDataModal"]} />
      <svg />
    </div>
  </div>
  )
}
