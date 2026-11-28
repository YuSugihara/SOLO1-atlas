/* Interactive Fig. S2 & Fig. 2A: Midpoint-rooted NB-ARC phylogeny + 6 structural metrics */
(function () {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";
  const METRIC_RED = "#B8252A";
  const METRIC_NAVY = "#15415C";
  const CD_DV_COL = "#D0242A";
  const CD_AUTO_COL = "#009E73";
  const NOCD_COL = "#525252";
  const NOCD_LINE = "#94A3B8";

  const TRACKS_S2 = [
    { key: "D_APEX", label: "D_APEX (Å)", color: METRIC_RED, max: 138, ticks: [0, 50, 100] },
    { key: "SD_THETA_ROT", label: "σ_θ ROT (°)", color: METRIC_RED, max: 63, ticks: [0, 30, 60] },
    { key: "S_PROTO", label: "S_PROTO (Å)", color: METRIC_RED, max: 6.2, ticks: [0, 3, 6] },
    { key: "Sum_CONTACTS", label: "Σ_CONTACTS", color: METRIC_NAVY, max: 400, ticks: [0, 200, 400] },
    { key: "BSA_INT_PROTO", label: "BSA (Å²)", color: METRIC_NAVY, max: 3500, ticks: [0, 1500, 3000] },
    { key: "ipTM", label: "ipTM", color: METRIC_NAVY, max: 1.0, ticks: [0, 0.5, 1], refLine: 0.5 },
  ];

  let treeData = null;
  let byPid = new Map();
  let nrc2a = null;
  let selectedId = null;
  let phyloMode = "figs2"; // 'figs2' | 'fig2a'
  let filterMode = "all"; // 'all' | 'screened' | 'hits' | 'solo1' | 'iptm05'
  let zoomScale = 1.0;
  let callbacks = {};
  let tipOrderIds = [];
  let lastTreeGeom = { treeBottom: 493, treeH: 195 };

  function el(tag, attrs, text) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      node.setAttribute(k, String(v));
    }
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function passesHighlightFilter(cand) {
    if (!cand) return true;
    if (filterMode === "all") return true;
    if (filterMode === "screened") return cand.screening_stage === "structural ranking";
    if (filterMode === "hits") return cand.screening_stage === "structural ranking" && cand.cell_death === "Yes";
    if (filterMode === "solo1") return cand.is_solo1;
    if (filterMode === "iptm05") return cand.metrics.ipTM > 0.5;
    return true;
  }

  function renderLegend() {
    const leg = document.getElementById("figs2-legend");
    if (!leg || !treeData) return;
    const oc = treeData.order_counts || {};
    const cols = treeData.order_colors || {};
    const items = [
      ["Poales", `Poales (${oc.Poales || 192})`, cols.Poales],
      ["Solanales", `Solanales (${oc.Solanales || 25})`, cols.Solanales],
      ["Lamiales", `Lamiales (${oc.Lamiales || 22})`, cols.Lamiales],
      ["Caryophyllales", `Caryophyllales (${oc.Caryophyllales || 10})`, cols.Caryophyllales],
      ["Other", `Other (${oc.Other || 47})`, cols.Other],
      ["Mixed", "Mixed clades", cols.Mixed],
    ];
    const symTri = `<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><polygon points="1,1.5 9,1.5 5,8.8" fill="${CD_DV_COL}"/></svg>`;
    const symAuto = `<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><circle cx="5" cy="5" r="3.8" fill="${CD_AUTO_COL}"/></svg>`;
    const symNocd = `<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><circle cx="5" cy="5" r="3.1" fill="#FFFFFF" stroke="${NOCD_COL}" stroke-width="1.4"/></svg>`;

    leg.innerHTML =
      `<span class="leg-group">` +
      `<strong>Plant order (branch color):</strong>` +
      items
        .map(
          ([, lbl, col]) =>
            `<span class="leg-item"><i class="sw-line" style="background:${col}"></i>${lbl}</span>`
        )
        .join("") +
      `</span>` +
      `<span class="leg-group">` +
      `<strong>Cell death:</strong>` +
      `<span class="leg-item">${symTri}DV-dependent (8)</span>` +
      `<span class="leg-item">${symAuto}Autoactive (3)</span>` +
      `<span class="leg-item">${symNocd}No cell death (23)</span>` +
      `</span>`;
  }

  function render() {
    const host = document.getElementById("figs2-container");
    if (!host || !treeData) return;

    const x0 = 138;
    const basePlotW = 948;
    const plotW = basePlotW * zoomScale;
    const x1 = x0 + plotW;
    const sepX = x1 + 9;
    const nrcX0 = sepX + 7;
    const nrcW = 18;
    const nrcXC = nrcX0 + nrcW / 2;
    const W = Math.round(nrcX0 + nrcW + 14);
    const colW = plotW / treeData.n_tips;
    const posToX = (pos) => x0 + (pos - 0.5) * colW;

    const tracks = phyloMode === "fig2a" ? [TRACKS_S2[5]] : TRACKS_S2;
    const trackH = phyloMode === "fig2a" ? 84 : 44;
    const trackGap = 10;

    let curY = 14;
    const trackLayouts = tracks.map((t) => {
      const layout = { ...t, top: curY, height: trackH };
      curY += trackH + trackGap;
      return layout;
    });

    const cdTop = curY + 2;
    const cdH = 44;
    const treeTop = cdTop + cdH + 10;
    const treeH = phyloMode === "fig2a" ? 210 : 195;
    const treeBottom = treeTop + treeH;
    const H = treeBottom + 28;
    lastTreeGeom = { treeBottom, treeH };

    const svg = el("svg", {
      viewBox: `0 0 ${W} ${H}`,
      role: "img",
      "aria-label": "Interactive Fig. S2 structural metrics across NB-ARC phylogeny",
    });
    if (zoomScale > 1.0) {
      svg.style.width = `${W}px`;
      svg.style.height = `${H}px`;
    } else {
      svg.style.width = "100%";
      svg.style.height = "auto";
    }

    // 1. Metric bar tracks
    for (const trk of trackLayouts) {
      const baseLineY = trk.top + trk.height;
      // Baselines
      svg.appendChild(el("line", { x1: x0, y1: baseLineY, x2: x1, y2: baseLineY, stroke: "#CBD5E1", "stroke-width": 0.7 }));
      svg.appendChild(el("line", { x1: nrcX0, y1: baseLineY, x2: nrcX0 + nrcW, y2: baseLineY, stroke: "#CBD5E1", "stroke-width": 0.7 }));

      // Left y-axis spine & ticks
      svg.appendChild(el("line", { x1: x0 - 4, y1: trk.top, x2: x0 - 4, y2: baseLineY, stroke: "#333333", "stroke-width": 0.8 }));
      for (const tk of trk.ticks) {
        const ty = baseLineY - (tk / trk.max) * trk.height;
        svg.appendChild(el("line", { x1: x0 - 8, y1: ty, x2: x0 - 4, y2: ty, stroke: "#333333", "stroke-width": 0.8 }));
        svg.appendChild(el("text", { x: x0 - 11, y: ty + 3, "text-anchor": "end", "font-size": 8.5, fill: "#333333" }, String(tk)));
      }
      svg.appendChild(el("text", { x: x0 - 46, y: trk.top + trk.height / 2 + 4, "text-anchor": "end", "font-size": 10.5, "font-weight": "600", fill: "#111827" }, trk.label));

      // Bars for 296 tips
      const gBars = el("g", {});
      for (const tip of treeData.tips) {
        const cand = byPid.get(tip.protein_ID);
        if (!cand) continue;
        const val = cand.metrics[trk.key];
        const bh = Math.min(trk.height, (val / trk.max) * trk.height);
        const bx = x0 + (tip.pos - 1) * colW;
        const keep = passesHighlightFilter(cand);
        let fill = trk.color;
        if (phyloMode === "fig2a" && trk.key === "ipTM" && val <= 0.5) {
          fill = "#CBD0D6";
        }
        gBars.appendChild(el("rect", {
          x: bx,
          y: baseLineY - bh,
          width: Math.max(colW - 0.15, 1.0),
          height: bh,
          fill,
          opacity: keep ? 1.0 : 0.18,
        }));
      }
      // NbNRC2a benchmark bar
      if (nrc2a) {
        const nVal = nrc2a.metrics[trk.key];
        const nH = Math.min(trk.height, (nVal / trk.max) * trk.height);
        gBars.appendChild(el("rect", { x: nrcX0, y: baseLineY - nH, width: nrcW, height: nH, fill: trk.color }));
      }
      svg.appendChild(gBars);

      if (trk.refLine !== undefined) {
        const ry = baseLineY - (trk.refLine / trk.max) * trk.height;
        svg.appendChild(el("line", { x1: x0, y1: ry, x2: x1, y2: ry, stroke: "#4B5563", "stroke-width": 0.9, "stroke-dasharray": "4 3" }));
      }
      // Benchmark separator
      svg.appendChild(el("line", { x1: sepX, y1: trk.top, x2: sepX, y2: baseLineY, stroke: "#94A3B8", "stroke-width": 0.9 }));
    }

    // 2. Cell death 3-class track
    const yDv = cdTop + 8;
    const yAuto = cdTop + 22;
    const yNocd = cdTop + 36;
    [yDv, yAuto, yNocd].forEach((ly) => {
      svg.appendChild(el("line", { x1: x0, y1: ly, x2: x1, y2: ly, stroke: "#ECEEF0", "stroke-width": 0.9 }));
    });
    svg.appendChild(el("line", { x1: sepX, y1: cdTop, x2: sepX, y2: cdTop + cdH, stroke: "#94A3B8", "stroke-width": 0.9 }));

    svg.appendChild(el("text", { x: x0 - 11, y: yDv + 3.5, "text-anchor": "end", "font-size": 8.8, fill: "#333333" }, "DV-dependent (8)"));
    svg.appendChild(el("text", { x: x0 - 11, y: yAuto + 3.5, "text-anchor": "end", "font-size": 8.8, fill: "#333333" }, "Autoactive (3)"));
    svg.appendChild(el("text", { x: x0 - 11, y: yNocd + 3.5, "text-anchor": "end", "font-size": 8.8, fill: "#333333" }, "No cell death (23)"));
    svg.appendChild(el("text", { x: 6, y: yAuto + 3.5, "text-anchor": "start", "font-size": 10.5, "font-weight": "600", fill: "#111827" }, "Cell death"));

    const gCdLines = el("g", {});
    const gCdMarkers = el("g", {});
    for (const tip of treeData.tips) {
      const cand = byPid.get(tip.protein_ID);
      if (!cand || cand.screening_stage !== "structural ranking") continue;
      const cx = posToX(tip.pos);
      const keep = passesHighlightFilter(cand);
      const op = keep ? 1.0 : 0.22;
      const tipY = treeBottom - (tip.tip_depth / treeData.max_depth) * treeH;
      const isRank12 = cand.rank === 1 || cand.rank === 2;

      let cy = yNocd;
      let connCol = NOCD_LINE;
      if (cand.screening_class === "DV-dependent cell death") {
        cy = yDv;
        connCol = CD_DV_COL;
      } else if (cand.screening_class === "Autoactive") {
        cy = yAuto;
        connCol = CD_AUTO_COL;
      }

      // Connector line down to tree tip
      gCdLines.appendChild(el("line", {
        x1: cx,
        y1: cy,
        x2: cx,
        y2: tipY,
        stroke: connCol,
        "stroke-width": isRank12 ? 1.2 : 0.75,
        "stroke-dasharray": isRank12 ? "3 2" : "1.5 2",
        opacity: keep ? 0.7 : 0.18,
      }));

      // Marker on lane
      const py = cy;
      if (cand.screening_class === "DV-dependent cell death") {
        const sz = isRank12 ? 5.2 : 3.7;
        gCdMarkers.appendChild(el("polygon", {
          points: `${cx - sz},${py - sz * 0.85} ${cx + sz},${py - sz * 0.85} ${cx},${py + sz * 0.95}`,
          fill: CD_DV_COL,
          stroke: isRank12 ? "#111111" : "#FFFFFF",
          "stroke-width": isRank12 ? 1.2 : 0.6,
          opacity: op,
        }));
      } else if (cand.screening_class === "Autoactive") {
        gCdMarkers.appendChild(el("circle", {
          cx,
          cy: py,
          r: 3.7,
          fill: CD_AUTO_COL,
          stroke: "#FFFFFF",
          "stroke-width": 0.6,
          opacity: op,
        }));
      } else {
        gCdMarkers.appendChild(el("circle", {
          cx,
          cy: py,
          r: 2.3,
          fill: "#FFFFFF",
          stroke: NOCD_COL,
          "stroke-width": 1.0,
          opacity: op,
        }));
      }
    }

    // 3. Clade background washes (bottommost layer behind connectors, branches & markers)
    for (const cl of treeData.clades) {
      const cx0 = x0 + (cl.xmin - 1) * colW;
      const cw = (cl.xmax - cl.xmin + 1) * colW;
      svg.appendChild(el("rect", {
        x: cx0,
        y: treeTop - 2,
        width: cw,
        height: treeH + 8,
        fill: cl.fill,
      }));
      svg.appendChild(el("text", {
        x: cx0 + cw / 2,
        y: treeBottom + 19,
        "text-anchor": "middle",
        "font-size": 11.5,
        "font-weight": cl.clade === "SOLO1" ? "700" : "500",
        fill: "#222222",
      }, cl.clade));
    }

    svg.appendChild(gCdLines);

    // 4. Upward phylogeny branches
    const nodeById = new Map(treeData.nodes.map((n) => [n.node, n]));
    const depthToY = (d) => treeBottom - (d / treeData.max_depth) * treeH;
    const gTree = el("g", { fill: "none", "stroke-linecap": "square" });

    for (const nd of treeData.nodes) {
      if (nd.node === nd.parent) continue;
      const par = nodeById.get(nd.parent);
      if (!par) continue;
      const xP = posToX(par.y);
      const yP = depthToY(par.x);
      const xN = posToX(nd.y);
      const yN = depthToY(nd.x);
      gTree.appendChild(el("path", {
        d: `M${xP.toFixed(2)},${yP.toFixed(2)} H${xN.toFixed(2)} V${yN.toFixed(2)}`,
        stroke: nd.branch_col,
        "stroke-width": 1.1,
      }));
    }
    svg.appendChild(gTree);
    svg.appendChild(gCdMarkers);

    // 5. Bootstrap squares & labels + internal node hover targets
    const gBs = el("g", {});
    for (const nd of treeData.nodes) {
      if (nd.isTip || nd.bs === null || nd.bs === undefined) continue;
      const bx = posToX(nd.y);
      const by = depthToY(nd.x);
      if (nd.is_major_bs) {
        gBs.appendChild(el("rect", { x: bx - 2.3, y: by - 2.3, width: 4.6, height: 4.6, fill: "#111111" }));
        gBs.appendChild(el("text", { x: bx + 4, y: by + 8, "font-size": 8.5, fill: "#111111" }, String(Math.round(nd.bs))));
      }
      const hitNode = el("circle", { cx: bx, cy: by, r: 4.5, fill: "transparent", cursor: "help" });
      hitNode.addEventListener("mousemove", (e) => {
        if (callbacks.showNodeTooltip) {
          callbacks.showNodeTooltip(e.clientX, e.clientY, nd);
        }
      });
      hitNode.addEventListener("mouseleave", () => {
        if (callbacks.hideTooltip) callbacks.hideTooltip();
      });
      gBs.appendChild(hitNode);
    }
    svg.appendChild(gBs);

    // Scale bar (0.5 substitutions/site)
    const sbX = x0 - 18;
    const sbY1 = treeBottom - 4;
    const sbY0 = sbY1 - (0.5 / treeData.max_depth) * treeH;
    svg.appendChild(el("line", { x1: sbX, y1: sbY0, x2: sbX, y2: sbY1, stroke: "#222222", "stroke-width": 1.5 }));
    svg.appendChild(el("text", { x: sbX - 5, y: (sbY0 + sbY1) / 2 + 3.5, "text-anchor": "end", "font-size": 10, fill: "#222222" }, "0.5"));

    // NbNRC2a divider & vertical label
    svg.appendChild(el("line", { x1: sepX, y1: treeTop - 2, x2: sepX, y2: treeBottom + 6, stroke: "#94A3B8", "stroke-width": 0.9 }));
    svg.appendChild(el("text", {
      x: nrcXC,
      y: treeTop + treeH * 0.5,
      "text-anchor": "middle",
      "font-size": 11,
      "font-weight": "700",
      fill: "#222222",
      transform: `rotate(-90 ${nrcXC} ${treeTop + treeH * 0.5})`,
    }, "NbNRC2a"));

    // Selection highlight band + tip marker (drawn ABOVE clade background washes & branches)
    const selBand = el("rect", {
      id: "figs2-sel-band",
      x: 0,
      y: 8,
      width: Math.max(colW, 4),
      height: treeBottom - 4,
      fill: "rgba(21, 65, 92, 0.14)",
      stroke: "#15415C",
      "stroke-width": 1.35,
      "pointer-events": "none",
      visibility: "hidden",
    });
    svg.appendChild(selBand);

    const selTip = el("circle", {
      id: "figs2-sel-tip",
      cx: 0,
      cy: 0,
      r: 3.8,
      fill: "#15415C",
      stroke: "#FFFFFF",
      "stroke-width": 1.2,
      "pointer-events": "none",
      visibility: "hidden",
    });
    svg.appendChild(selTip);

    // Hover indicator line
    const hoverLine = el("line", {
      id: "figs2-hover-line",
      x1: 0,
      y1: 8,
      x2: 0,
      y2: treeBottom + 2,
      stroke: "#111827",
      "stroke-width": 1.1,
      "pointer-events": "none",
      visibility: "hidden",
    });
    svg.appendChild(hoverLine);

    // Interactive column hit area for 296 tips
    const hitRect = el("rect", {
      x: x0,
      y: 8,
      width: plotW,
      height: treeBottom - 8,
      fill: "transparent",
      cursor: "pointer",
    });

    const clientToTipCand = (clientX) => {
      const rect = svg.getBoundingClientRect();
      const svgX = ((clientX - rect.left) / rect.width) * W;
      const idx = Math.min(treeData.n_tips - 1, Math.max(0, Math.floor((svgX - x0) / colW)));
      const tip = treeData.tips[idx];
      return { tip, cand: tip ? byPid.get(tip.protein_ID) : null };
    };

    hitRect.addEventListener("mousemove", (e) => {
      const { tip, cand } = clientToTipCand(e.clientX);
      if (!cand) return;
      const hx = posToX(tip.pos);
      hoverLine.setAttribute("x1", hx);
      hoverLine.setAttribute("x2", hx);
      hoverLine.setAttribute("visibility", "visible");
      if (callbacks.showTooltip) callbacks.showTooltip(e.clientX, e.clientY, cand);
    });
    hitRect.addEventListener("mouseleave", () => {
      hoverLine.setAttribute("visibility", "hidden");
      if (callbacks.hideTooltip) callbacks.hideTooltip();
    });
    hitRect.addEventListener("click", (e) => {
      const { cand } = clientToTipCand(e.clientX);
      if (cand && callbacks.onSelect) callbacks.onSelect(cand.id);
    });
    // Put hitRect BEFORE gBs internal node circles so hovering BS nodes still works cleanly
    svg.insertBefore(hitRect, gBs);

    // Hit rect for NbNRC2a column
    const nrcHit = el("rect", {
      x: nrcX0 - 3,
      y: 8,
      width: nrcW + 6,
      height: treeBottom - 8,
      fill: "transparent",
      cursor: "pointer",
    });
    nrcHit.addEventListener("mousemove", (e) => {
      if (nrc2a && callbacks.showTooltip) callbacks.showTooltip(e.clientX, e.clientY, nrc2a);
    });
    nrcHit.addEventListener("mouseleave", () => {
      if (callbacks.hideTooltip) callbacks.hideTooltip();
    });
    nrcHit.addEventListener("click", () => {
      if (nrc2a && callbacks.onSelect) callbacks.onSelect(nrc2a.id);
    });
    svg.appendChild(nrcHit);

    host.innerHTML = "";
    host.appendChild(svg);
    updateSelectionHighlight();
    renderLegend();
  }

  function updateSelectionHighlight() {
    const band = document.getElementById("figs2-sel-band");
    const tipDot = document.getElementById("figs2-sel-tip");
    if (!band || !treeData) return;

    const x0 = 138;
    const plotW = 948 * zoomScale;
    const colW = plotW / treeData.n_tips;

    if (nrc2a && selectedId === nrc2a.id) {
      band.setAttribute("x", x0 + plotW + 16);
      band.setAttribute("width", 18);
      band.setAttribute("visibility", "visible");
      if (tipDot) tipDot.setAttribute("visibility", "hidden");
      return;
    }

    const cand = Array.from(byPid.values()).find((c) => c.id === selectedId);
    const tip = cand ? treeData.tips.find((t) => t.protein_ID === cand.protein_ID) : null;
    if (!tip) {
      band.setAttribute("visibility", "hidden");
      if (tipDot) tipDot.setAttribute("visibility", "hidden");
      return;
    }
    const w = Math.max(colW, 4);
    const cx = x0 + (tip.pos - 0.5) * colW;
    band.setAttribute("x", cx - w / 2);
    band.setAttribute("width", w);
    band.setAttribute("visibility", "visible");
    if (tipDot) {
      const cy = lastTreeGeom.treeBottom - (tip.tip_depth / treeData.max_depth) * lastTreeGeom.treeH;
      tipDot.setAttribute("cx", cx);
      tipDot.setAttribute("cy", cy);
      tipDot.setAttribute("visibility", "visible");
    }
  }

  function focusClade(cladeName) {
    const frame = document.getElementById("figs2-frame");
    if (!frame || !treeData) return;
    if (cladeName === "all") {
      zoomScale = 1.0;
      render();
      frame.scrollLeft = 0;
      return;
    }
    const cl = treeData.clades.find((c) => c.clade === cladeName);
    if (!cl) return;

    const span = cl.xmax - cl.xmin + 1;
    zoomScale = Math.min(5.0, Math.max(1.8, Math.round((296 / Math.max(span, 24)) * 2) / 2));
    render();

    const midPos = (cl.xmin + cl.xmax) / 2;
    const plotW = 948 * zoomScale;
    const W = 138 + plotW + 48;
    const frac = (138 + ((midPos - 0.5) / 296) * plotW) / W;
    const svgEl = frame.querySelector("svg");
    if (svgEl) {
      const targetX = frac * svgEl.getBoundingClientRect().width - frame.clientWidth / 2;
      frame.scrollTo({ left: Math.max(0, targetX), behavior: "smooth" });
    }
  }

  function init(candidates, tData, cbs) {
    treeData = tData;
    callbacks = cbs;
    byPid = new Map();
    for (const c of candidates) {
      if (c.id === "NbNRC2a") nrc2a = c;
      else byPid.set(c.protein_ID, c);
    }
    tipOrderIds = treeData.tips.map((t) => byPid.get(t.protein_ID)?.id).filter(Boolean);
    if (nrc2a) tipOrderIds.push(nrc2a.id);

    document.querySelectorAll("[data-phylo-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        phyloMode = btn.dataset.phyloMode;
        document.querySelectorAll("[data-phylo-mode]").forEach((b) => b.classList.toggle("is-active", b === btn));
        const h = document.getElementById("figs2-heading");
        if (h) {
          h.textContent =
            phyloMode === "fig2a"
              ? "NB-ARC Phylogeny & ipTM"
              : "NB-ARC Phylogeny & Six Structural Metrics";
        }
        render();
      });
    });

    document.querySelectorAll("[data-clade]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-clade]").forEach((b) => b.classList.toggle("is-active", b === btn));
        focusClade(btn.dataset.clade);
      });
    });

    const flt = document.getElementById("figs2-filter");
    if (flt) {
      flt.addEventListener("change", () => {
        filterMode = flt.value;
        render();
      });
    }

    document.getElementById("figs2-zoom-in")?.addEventListener("click", () => {
      zoomScale = Math.min(5.0, +(zoomScale + 0.5).toFixed(1));
      render();
    });
    document.getElementById("figs2-zoom-out")?.addEventListener("click", () => {
      zoomScale = Math.max(1.0, +(zoomScale - 0.5).toFixed(1));
      render();
    });
    document.getElementById("figs2-zoom-reset")?.addEventListener("click", () => {
      document.querySelector('[data-clade="all"]')?.click();
    });

    render();
  }

  function setSelected(id) {
    selectedId = id;
    updateSelectionHighlight();
  }

  function getTipOrderIds() {
    return tipOrderIds;
  }

  window.FigS2 = { init, setSelected, render, getTipOrderIds };
})();
