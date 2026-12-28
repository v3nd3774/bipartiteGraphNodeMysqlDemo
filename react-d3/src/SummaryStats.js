
import React, {useContext, useEffect, useMemo} from 'react';
import { GraphContext } from './GraphContext';
import { isEmpty } from './DataTable'
import ShowModal from './ShowModal';
import { Loading } from './Loading';
import { renderToString } from 'react-dom/server'
import './SummaryStats.css';

import * as d3 from "d3";
import { barLabelOrder, labelTallies, rankLabels } from './Consensus';
import { labelBarSegments, labelBarHtml, consensusSummaryHtml, escapeHtml } from './LabelBar';

const MAX_TOOLTIP_TEXT = 300;
const truncate = (text, n = MAX_TOOLTIP_TEXT) => (text.length > n ? text.slice(0, n) + '\u2026' : text);


export default function SummaryStats () {
    var [config, _] = useContext(GraphContext)

    function drawSummary() {

        const hasResponse = (! isEmpty(config.response)) && (! isEmpty(config.response.summary_stats))
        // Base this on the data itself, not the modal flag, so an empty response is never drawn
        let isLoading = !(hasResponse && config.response.summary_stats.edge_cnt > 0)

        let stringToInject = hasResponse
            ? renderToString(<p>No data to display.</p>)
            : renderToString(<Loading/>)

        var data = !isLoading ? config.response.summary_stats : {
            "edge_cnt": 1,
            "unique_node_set_size": {"LHS": 1, "RHS":1},
            "unique_node_cnts": {
                "LHS": [
                    {
                        "label": "a",
                        "cnt": 1
                    },
                ],
                "RHS": [
                    {
                        "label": "b",
                        "cnt": 1
                    }
                ]
            }
        }
        // One shared tooltip for the page (help icons, bar segments and % badges)
        const tooltip = d3.select("body").selectAll("div.summary-tooltip").data([null]).join("div")
            .attr("class", "summary-tooltip")
            .style("visibility", "hidden")
        const moveTooltip = (event) => {
            const box = tooltip.node().getBoundingClientRect()
            // Flip to the left of the cursor near the right edge of the window
            const left = event.pageX + 15 + box.width > window.scrollX + window.innerWidth
                ? event.pageX - 15 - box.width
                : event.pageX + 15
            tooltip.style("top", (event.pageY + 10) + "px").style("left", Math.max(0, left) + "px")
        }
        const showTooltip = (event, html) => {
            tooltip.html(html).style("visibility", "visible")
            moveTooltip(event)
        }
        const hideTooltip = () => tooltip.style("visibility", "hidden")
        const withTooltip = (selection, htmlFor) => selection
            .on("mouseover.tip focus.tip", function (event, d) { showTooltip(event, htmlFor.call(this, d)) })
            .on("mousemove.tip", moveTooltip)
            .on("mouseout.tip blur.tip", hideTooltip)
        const helpIcon = (selection, label, html) => withTooltip(
            selection.append("span")
                .attr("class", "help-icon summary-help")
                .attr("role", "img")
                .attr("tabindex", 0)
                .attr("aria-label", `Help: ${label}`)
                .text("?"),
            () => html)
        hideTooltip()

        const filters = config.filterConf || {}
        const lhsThresh = Number(filters.leftRenderThreshold) || 0
        const rhsThresh = Number(filters.rightRenderThreshold) || 0
        const filterHtml = "<br/><br/><strong>Active filters</strong><br/>" +
            `Omit Skip: ${filters.omitSkip ? "on (skip labels removed)" : "off"}<br/>` +
            `LHS threshold: ${lhsThresh} &middot; RHS threshold: ${rhsThresh}<br/>` +
            `Time-of-day ranges: ${(filters.timeRanges || []).length} &middot; Date-time ranges: ${(filters.datetimeRanges || []).length}<br/>` +
            "<em>Thresholds are applied to label counts before the time and Omit Skip filters, so a node can show " +
            "fewer edges than its threshold.</em>"

        const pct = (cnt) => `${(100 * cnt / data.edge_cnt).toFixed(2)}%`
        const rankMap = (rows) => new Map(
            Array.from(rows).sort((a, b) => b.cnt - a.cnt).map((d, i) => [String(d.label), i + 1])
        )
        const countRowHtml = (cnt, rank, total) =>
            `${cnt} of ${data.edge_cnt} edges (${pct(cnt)}) &middot; rank ${rank} of ${total}`

        // Edges grouped per node, shaped like the Graph's nodes so the shared consensus helpers apply
        const colorScale = config.colorScale || d3.scaleOrdinal(d3.schemeCategory10)
        const bySource = new Map()
        const byTarget = new Map()
        if (!isLoading) {
            (config.response.data || []).forEach(row => {
                const edge = { original: row }
                const src = String(row.source), tgt = String(row.target)
                if (!bySource.has(src)) bySource.set(src, [])
                if (!byTarget.has(tgt)) byTarget.set(tgt, [])
                bySource.get(src).push(edge)
                byTarget.get(tgt).push(edge)
            })
        }
        const sortingConf = config.sortingConf || {}
        const labelCount = new Set((config.response.data || []).map(row => String(row.label))).size
        function lhsNodeHtml(id, cnt, rank, total) {
            const edges = bySource.get(String(id)) || []
            const score = Number(edges[0]?.original.user_quality_score)
            const quality = Number.isFinite(score) && score >= 0
                ? score.toFixed(3)
                : "none (not enough gold-standard answers; excluded from the weighted consensus)"
            const tallies = labelTallies(edges)
            const order = barLabelOrder(tallies, sortingConf)
            const dominant = rankLabels(tallies)[0]
            return `<strong>Labeler ${escapeHtml(id)}</strong><br/>${countRowHtml(cnt, rank, total)}` +
                `<br/>Quality score: ${quality}` +
                (dominant === undefined ? "" :
                    `<br/>Dominant label: <span style="color:${colorScale(dominant)}">&#9632;</span> ${escapeHtml(dominant)}` +
                    `<hr style="margin:4px 0"/><strong>Labels given</strong> (${edges.length})` +
                    labelBarHtml(labelBarSegments(tallies, order), colorScale))
        }
        function rhsNodeHtml(id, cnt, rank, total) {
            const edges = byTarget.get(String(id)) || []
            const text = edges[0]?.original.content
            return `<strong>Statement ${escapeHtml(id)}</strong><br/>${countRowHtml(cnt, rank, total)}` +
                (text ? `<br/>${escapeHtml(truncate(String(text)))}` : "") +
                (edges.length ? "<hr style=\"margin:4px 0\"/>" + consensusSummaryHtml(edges, colorScale, {
                    sortingConf, labelCount, useWeighted: Boolean(config.consensusConf?.weighted),
                }) : "")
        }

        // Static Counts
        const edgeCnt = d3.select("div.edge-cnt")
        edgeCnt.html("")
        if (!isLoading) {
            edgeCnt.attr("class", "edge-cnt activated");
            edgeCnt
                .append('p')
                .text(`Total Edges: ${data.edge_cnt}`)
            helpIcon(edgeCnt, "Total Edges",
                "<strong>Total Edges</strong><br/>Number of labels (one labeler labeling one statement once) " +
                "left after all filters; each is one edge in the Graph tab." + filterHtml)
        } else {
            edgeCnt.attr("class", "edge-cnt");
        }

        const lhsCntUnique = d3.select("div.lhs-node-set-cnt")
        lhsCntUnique.html("")
        if (!isLoading) {
            lhsCntUnique.attr("class", "lhs-node-set-cnt activated");
            lhsCntUnique
                .append('p')
                .text(`Total originating nodes (LHS): ${data.unique_node_set_size.LHS}`);
            helpIcon(lhsCntUnique, "originating nodes",
                "<strong>Originating nodes (LHS)</strong><br/>Distinct labelers with at least one edge after the filters. " +
                `Labelers with fewer than ${lhsThresh} labels are removed by the LHS threshold.` + filterHtml)
        } else {
            lhsCntUnique.attr("class", "lhs-node-set-cnt");
        }
        const rhsCntUnique = d3.select("div.rhs-node-set-cnt")
        rhsCntUnique.html("")
        if (!isLoading) {
            rhsCntUnique.attr("class", "rhs-node-set-cnt activated");
            rhsCntUnique
                .append('p')
                .text(`Total terminal nodes (RHS): ${data.unique_node_set_size.RHS}`);
            helpIcon(rhsCntUnique, "terminal nodes",
                "<strong>Terminal nodes (RHS)</strong><br/>Distinct statements with at least one edge after the filters. " +
                `Statements with fewer than ${rhsThresh} labels are removed by the RHS threshold.` + filterHtml)
        } else {
            rhsCntUnique.attr("class", "rhs-node-set-cnt");
        }
        // Bar Charts
        // https://stackoverflow.com/a/70536279
        // Viewport Details
        // https://stackoverflow.com/a/8876069
        let vw = Math.max(document.documentElement.clientWidth || 0, window.innerWidth || 0)
        let vh = Math.max(document.documentElement.clientHeight || 0, window.innerHeight || 0)
        const margin = { top: 10, right: 10, bottom: 20, left: 40 };
        const width = vw - margin.left - margin.right;
        const height = (vh / 4) - margin.top - margin.bottom;

        const lhsUniqueCnts = d3.select("div.lhs-node-unique-cnts")
        if (isLoading) {
            lhsUniqueCnts.html(stringToInject)
        } else {

            lhsUniqueCnts.html(renderToString(<div className="lhs-node-unique-cnts-dropdown"> </div>))
            lhsUniqueCnts
                .append('svg')
                    .attr('width', width + margin.left + margin.right)
                    .attr('height', height + margin.top + margin.bottom)
            const lhsUniqueCntsSvg = d3.select("div.lhs-node-unique-cnts > svg")
            lhsUniqueCntsSvg.append('g')
                    .attr('transform', `translate(${margin.left},${margin.top})`);

            lhsUniqueCntsSvg.append("text")
                .attr("class", "x label")
                .attr("text-anchor", "end")
                .attr("x", width)
                .attr("y", 18)
                .text("Edge count by originating node (LHS)")
            var lhsNodes = d3.union(data.unique_node_cnts.LHS.map(d => d.label))
            //.value(d => d.cnt)
            const lhsStackedData = d3.stack()
                .keys(lhsNodes)
                .value(([, D], key) => D.get(key).cnt)
                .order(d3.stackOrderAscending)
                (d3.index(data.unique_node_cnts.LHS, d => "LHS", d => d.label))
            //const lhsXMax = d3.max(
            //    lhsStackedData[lhsStackedData.length - 1],
            //    d => d[1]
            //)
            const lhsXMax = d3.max(
                lhsStackedData,
                d => d3.max(d, d => d[1])
            )
            //const lhsXMax = data.edge_cnt
            const lhsX = d3.scaleLinear()
                .domain([0, lhsXMax]).nice()
                .range([0, width])
            const lhsY = d3.scaleBand()
                .domain(["LHS"])
                .range([0, height])
                .padding(0.25)
            const lhsColor = d3.scaleOrdinal()
                .domain(lhsNodes)
                .range(d3.schemeSpectral[11])
            const lhsXAxis = d3.axisBottom(lhsX).ticks(6, '~s');
            const lhsYAxis = d3.axisLeft(lhsY);
            lhsUniqueCntsSvg.append('g')
                .attr('transform', `translate(0,${height})`)
                .call(lhsXAxis)
                .call(g => g.select('.domain').remove());
            lhsUniqueCntsSvg.append("g")
                .call(lhsYAxis)
                .call(g => g.select('.domain').remove());
            const lhsLayers = lhsUniqueCntsSvg.append('g')
                .selectAll('g')
                .data(lhsStackedData)
                .join('g')
                .attr('fill', d => lhsColor(d.key));
            const duration = 128;
            lhsLayers.each(function(_, __) {
                d3.select(this)
                    .selectAll('rect')
                    .data(D => D.map(d => (d.key = D.key, d)))
                    .join('rect')
                        .attr('x', d => lhsX(d[0]))
                        .attr('y', d => lhsY("LHS"))
                        .attr('height', lhsY.bandwidth())
                        .attr('width', d => lhsX(d[1]) - lhsX(d[0]));
              });
            const lhsRank = rankMap(data.unique_node_cnts.LHS)
            withTooltip(lhsLayers.selectAll('rect').attr('class', 'summary-segment'),
                d => lhsNodeHtml(d.key, d[1] - d[0], lhsRank.get(String(d.key)), lhsRank.size))
            // Populate dropdown
            d3.select("div.lhs-node-unique-cnts-dropdown")
                .selectAll("select")
                .remove()
            d3.select("div.lhs-node-unique-cnts-dropdown")
                .selectAll("p")
                .remove()
            d3.select("div.lhs-node-unique-cnts-dropdown")
                .append("p")
                .attr("class", "lhs-unique-percentage")
            const lhsSorted = Array.from(data.unique_node_cnts.LHS).toSorted(function _(a, b){
                const aCnt = data.unique_node_cnts.LHS.filter(d => d.label == a.label)[0].cnt
                const bCnt = data.unique_node_cnts.LHS.filter(d => d.label == b.label)[0].cnt
                return bCnt - aCnt;
            })
            function handleDropDownLhs(e) {
                const label = lhsSorted[this.selectedIndex].label;
                const ratio = lhsSorted.filter(d => d.label == label)[0].cnt / data.edge_cnt;
                d3.select("div.lhs-node-unique-cnts-dropdown")
                    .selectAll("p")
                    .text(`${(ratio * 100).toFixed(2)}%`)
                d3.select("div.lhs-node-unique-cnts-dropdown")
                    .selectAll("p")
                    .attr("style", `background-color: ${lhsColor(label)};`)
            }
            const lhsUniqueCntsDropdown = d3.select("div.lhs-node-unique-cnts-dropdown")
                .append("select")
                .attr("class", "selection")
                .attr("name", "lhs-summary-selector")
                .on("change", handleDropDownLhs)
            const lhsOptions = lhsUniqueCntsDropdown.selectAll("option")
                .data(lhsSorted)
                .enter()
                .append("option")
            lhsOptions
                .text(d => d.label)
                .attr("id", d => d.label)
            d3.select("div.lhs-node-unique-cnts-dropdown")
                .selectAll("p")
                .text(`${(100 * lhsSorted[0].cnt / data.edge_cnt).toFixed(2)}%`)
            d3.select("div.lhs-node-unique-cnts-dropdown")
                .selectAll("p")
                .attr("style", `background-color: ${lhsColor(lhsSorted[0].label)};`)
            withTooltip(d3.select("div.lhs-node-unique-cnts-dropdown > p"), () => {
                const d = lhsSorted[lhsUniqueCntsDropdown.property("selectedIndex")]
                return `<strong>${escapeHtml(d.label)}</strong><br/>` +
                    countRowHtml(d.cnt, lhsRank.get(String(d.label)), lhsRank.size) +
                    "<br/><em>Badge colour = this labeler's segment colour.</em>"
            })
            helpIcon(d3.select("div.lhs-node-unique-cnts-dropdown"), "labeler chart",
                "<strong>Edge count by originating node (LHS)</strong><br/>" +
                "Each coloured segment is one labeler; its width is the number of edges (labels) it has after the filters. " +
                "Segments are stacked from fewest edges (left) to most (right). Colours repeat every 11 labelers, " +
                "so hover a segment to identify it.<br/><br/>The dropdown lists labelers from most to fewest edges; " +
                "the coloured badge shows the selected labeler's share of all edges.")
        }

        const rhsUniqueCnts = d3.select("div.rhs-node-unique-cnts")

        if (isLoading) {
            rhsUniqueCnts.html(stringToInject)
        } else {
            rhsUniqueCnts.html(renderToString(<div className="rhs-node-unique-cnts-dropdown"> </div>))
            rhsUniqueCnts
                .append('svg')
                    .attr('width', width + margin.left + margin.right)
                    .attr('height', height + margin.top + margin.bottom)
            const rhsUniqueCntsSvg = d3.select("div.rhs-node-unique-cnts > svg")
            const rhsContentById = new Map(
                (config.response.data || []).map(d => [String(d.target), d.content])
            )
            const rhsContent = rhsUniqueCnts.append("p").attr("class", "rhs-content")
            function showRhsContent(id) {
                rhsContent.html("")
                rhsContent.append("strong").text(`Statement ${id}: `)
                rhsContent.append("span").text(rhsContentById.get(String(id)) ?? "(text unavailable)")
            }
            rhsUniqueCntsSvg.append('g')
                    .attr('transform', `translate(${margin.left},${margin.top})`);

            rhsUniqueCntsSvg.append("text")
                .attr("class", "x label")
                .attr("text-anchor", "end")
                .attr("x", width)
                .attr("y", 18)
                .text("Edge count by terminal node (RHS)")
            var rhsNodes = d3.union(data.unique_node_cnts.RHS.map(d => d.label))
            //.value(d => d.cnt)
            const rhsStackedData = d3.stack()
                .keys(rhsNodes)
                .value(([, D], key) => D.get(key).cnt)
                .order(d3.stackOrderAscending)
                (d3.index(data.unique_node_cnts.RHS, d => "rhs", d => d.label))
            const rhsXMax = d3.max(
                rhsStackedData,
                d => d3.max(d, d => d[1])
            )
            //const rhsXMax = data.edge_cnt
            const rhsX = d3.scaleLinear()
                .domain([0, rhsXMax]).nice()
                .range([0, width])
            const rhsY = d3.scaleBand()
                .domain(["rhs"])
                .range([0, height])
                .padding(0.25)
            const rhsColor = d3.scaleOrdinal()
                .domain(rhsNodes)
                .range(d3.schemeSpectral[11])
            const rhsXAxis = d3.axisBottom(rhsX).ticks(6, '~s');
            const rhsYAxis = d3.axisLeft(rhsY);
            rhsUniqueCntsSvg.append('g')
                .attr('transform', `translate(0,${height})`)
                .call(rhsXAxis)
                .call(g => g.select('.domain').remove());
            rhsUniqueCntsSvg.append("g")
                .call(rhsYAxis)
                .call(g => g.select('.domain').remove());
            const rhsLayers = rhsUniqueCntsSvg.append('g')
                .selectAll('g')
                .data(rhsStackedData)
                .join('g')
                .attr('fill', d => rhsColor(d.key));
            rhsLayers.each(function(_, i) {
                d3.select(this)
                    .selectAll('rect')
                    .data(D => D.map(d => (d.key = D.key, d)))
                    .join('rect')
                        .attr('x', d => rhsX(d[0]))
                        .attr('y', d => rhsY("rhs"))
                        .attr('height', rhsY.bandwidth())
                        .attr('width', d => rhsX(d[1]) - rhsX(d[0]));
              });
            const rhsRank = rankMap(data.unique_node_cnts.RHS)
            withTooltip(rhsLayers.selectAll('rect').attr('class', 'summary-segment'),
                d => rhsNodeHtml(d.key, d[1] - d[0], rhsRank.get(String(d.key)), rhsRank.size))
            // Populate dropdown
            d3.select("div.rhs-node-unique-cnts-dropdown")
                .selectAll("select")
                .remove()
            d3.select("div.rhs-node-unique-cnts-dropdown")
                .selectAll("p")
                .remove()
            d3.select("div.rhs-node-unique-cnts-dropdown")
                .append("p")
                .attr("class", "rhs-unique-percentage")
            const rhsSorted = Array.from(data.unique_node_cnts.RHS).toSorted(function _(a, b){
                const aCnt = data.unique_node_cnts.RHS.filter(d => d.label == a.label)[0].cnt
                const bCnt = data.unique_node_cnts.RHS.filter(d => d.label == b.label)[0].cnt
                return bCnt - aCnt;
            })
            function handleDropDownRhs(e) {
                const label = rhsSorted[this.selectedIndex].label;
                const ratio = rhsSorted.filter(d => d.label == label)[0].cnt / data.edge_cnt;
                d3.select("div.rhs-node-unique-cnts-dropdown")
                    .selectAll("p")
                    .text(`${(ratio * 100).toFixed(2)}%`)
                d3.select("div.rhs-node-unique-cnts-dropdown")
                    .selectAll("p")
                    .attr("style", `background-color: ${rhsColor(label)};`)
                showRhsContent(label)
            }
            const rhsUniqueCntsDropdown = d3.select("div.rhs-node-unique-cnts-dropdown")
                .append("select")
                .attr("class", "selection")
                .attr("name", "rhs-summary-selector")
                .on("change", handleDropDownRhs)
            const rhsOptions = rhsUniqueCntsDropdown.selectAll("option")
                .data(rhsSorted)
                .enter()
                .append("option")
            rhsOptions
                .text(d => d.label)
                .attr("id", d => d.label)
            d3.select("div.rhs-node-unique-cnts-dropdown")
                .selectAll("p")
                .text(`${(100 * rhsSorted[0].cnt / data.edge_cnt).toFixed(2)}%`)
            d3.select("div.rhs-node-unique-cnts-dropdown")
                .selectAll("p")
                .attr("style", `background-color: ${rhsColor(rhsSorted[0].label)};`)
            withTooltip(d3.select("div.rhs-node-unique-cnts-dropdown > p"), () => {
                const d = rhsSorted[rhsUniqueCntsDropdown.property("selectedIndex")]
                return `<strong>${escapeHtml(d.label)}</strong><br/>` +
                    countRowHtml(d.cnt, rhsRank.get(String(d.label)), rhsRank.size) +
                    "<br/><em>Badge colour = this statement's segment colour.</em>"
            })
            helpIcon(d3.select("div.rhs-node-unique-cnts-dropdown"), "statement chart",
                "<strong>Edge count by terminal node (RHS)</strong><br/>" +
                "Each coloured segment is one statement; its width is the number of edges (labels) it has after the filters. " +
                "Segments are stacked from fewest edges (left) to most (right). Colours repeat every 11 statements, " +
                "so hover a segment to identify it.<br/><br/>The dropdown lists statements from most to fewest edges; " +
                "the coloured badge shows the selected statement's share of all edges.")
            showRhsContent(rhsSorted[0].label)
        }
    }


    useEffect(()=>{
      drawSummary()
    }, [
        config.response,
        config.response.summary_stats,
        config.filterConf.omitSkip,
        config.colorScale,
        config.consensusConf?.weighted,
        config.sortingConf?.lhs,
        config.sortingConf?.barOrder,
    ])


    return (
        <>
            <ShowModal
              title={"No Data"}
              body={"No data to display."}
              setShow={
                  ((cfg, sConf, show) => {
                      var newData = Object.assign({}, cfg.data, { noDataModalSummary: show })
                      var newConfig = Object.assign({}, cfg, {data: newData})
                      sConf(newConfig)
                  })}
              configPath={["data", "noDataModalSummary"]} />
            <div className="edge-cnt"> </div>
            <div className="summary-container">
                <div className="lhs-node-set-cnt"> </div>
                <div className="rhs-node-set-cnt"> </div>
                <div className="lhs-node-unique-cnts"> </div>
                <div className="rhs-node-unique-cnts">
                    <div className="rhs-node-unique-cnts-dropdown"> </div>
                </div>
            </div>
        </>
    )
}
