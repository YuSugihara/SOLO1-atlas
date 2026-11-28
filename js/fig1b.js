/* Interactive Fig. 1B: Composite Structural Ranking (297 proteins) */
(function () {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";
  const COLORS = {
    D_APEX: "#C45B47",
    ipTM: "#15415C",
    "Pia-2/MIC1": "#2A8C82",
    "NRC-S": "#6B5AA6",
    "Pii-2": "#D69F2D",
    SOLO1: "#111827",
    DV: "#D0242A",
    AUTO: "#009E73",
    NOCD: "#64748B",
    BASELINE: "#D2D6DC",
  };

  let allCandidates = [];
  let selectedId = null;
  let rangeMode = "all"; // 'all' | 'top100' | 'top50'
  let zoomScale = 1.0;
  let overlayHits = true;
  let onSelectCb = null;
  let showTooltipCb = null;
  let hideTooltipCb = null;

  function el(tag, attrs, text) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      node.setAttribute(k, String(v));
    }
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function render() {
    const host = document.getElementById("fig1b-container");
    if (!host || !allCandidates.length) return;

    const maxRank = rangeMode === "top50" ? 50 : rangeMode === "top100" ? 100 : allCandidates.length;
    const subset = allCandidates.filter((c) => c.rank <= maxRank);

    const x0 = 108;
    const basePlotW = 886;
    const plotW = basePlotW * zoomScale;
    const x1 = x0 + plotW;
    const W = Math.round(x1 + 126);
    const barW = plotW / maxRank;
    const rankToX = (r) => x0 + (r - 0.5) * barW;

    const yAxis = 26;
    const yApexTop = 34;
    const hApex = 52;
    const yIptmTop = 94;
    const hIptm = 52;
    const yCladeHdr = 158;
    const laneYs = [174, 193, 212];
    const yHitsTop = 232;
    const H = overlayHits ? 276 : 230;

    const svg = el("svg", {
      viewBox: `0 0 ${W} ${H}`,
      role: "img",
      "aria-label": "Interactive Fig. 1B composite structural ranking",
    });
    if (zoomScale > 1.0) {
      svg.style.width = `${W}px`;
      svg.style.height = `${H}px`;
    } else {
      svg.style.width = "100%";
      svg.style.height = "auto";
    }

    // Top spine & ticks
    svg.appendChild(el("line", { x1: x0, y1: yAxis, x2: x1, y2: yAxis, stroke: "#1A1A1A", "stroke-width": 0.9 }));
    const baseTicks =
      maxRank === 50
        ? [1, 10, 20, 30, 40, 50]
        : maxRank === 100
        ? [1, 25, 50, 75, 100]
        : [1, 50, 100, 150, 200, 250, 297];

    for (const t of baseTicks) {
      const tx = rankToX(t);
      svg.appendChild(el("line", { x1: tx, y1: yAxis - 4, x2: tx, y2: yAxis, stroke: "#4B5563", "stroke-width": 0.8 }));
      svg.appendChild(
        el(
          "text",
          {
            x: tx,
            y: yAxis - 7,
            "text-anchor": "middle",
            "font-size": 10,
            "font-weight": "500",
            fill: "#374151",
          },
          String(t)
        )
      );
    }

    // Track labels
    svg.appendChild(el("text", { x: x0 - 10, y: yApexTop + hApex / 2 + 4, "text-anchor": "end", "font-size": 12, "font-weight": "600", fill: "#111827" }, "D_APEX (Å)"));
    svg.appendChild(el("text", { x: x0 - 10, y: yIptmTop + hIptm / 2 + 4, "text-anchor": "end", "font-size": 12, "font-weight": "600", fill: "#111827" }, "ipTM"));

    const maxApex = Math.max(...allCandidates.map((c) => c.metrics.D_APEX)) * 1.06;
    const maxIptm = Math.max(...allCandidates.map((c) => c.metrics.ipTM)) * 1.04;

    // D_APEX & ipTM bars
    const gBars = el("g", {});
    for (const c of subset) {
      const bx = x0 + (c.rank - 1) * barW;
      const bw = Math.max(barW + 0.15, 1.2);
      const hA = (c.metrics.D_APEX / maxApex) * hApex;
      gBars.appendChild(el("rect", { x: bx, y: yApexTop + hApex - hA, width: bw, height: hA, fill: COLORS.D_APEX }));

      const hI = (c.metrics.ipTM / maxIptm) * hIptm;
      gBars.appendChild(el("rect", { x: bx, y: yIptmTop + hIptm - hI, width: bw, height: hI, fill: COLORS.ipTM }));
    }
    svg.appendChild(gBars);

    // Sensor clade lanes
    svg.appendChild(el("text", { x: x1 + 10, y: yCladeHdr, "font-size": 11.5, "font-weight": "700", fill: "#111827" }, "Sensor clades"));
    const cladeDefs = ["Pia-2/MIC1", "NRC-S", "Pii-2"];
    cladeDefs.forEach((cname, idx) => {
      const ly = laneYs[idx];
      svg.appendChild(el("line", { x1: x0, y1: ly, x2: x1, y2: ly, stroke: COLORS.BASELINE, "stroke-width": 0.9 }));
      svg.appendChild(el("text", { x: x1 + 10, y: ly + 4, "font-size": 11, "font-weight": "600", fill: COLORS[cname] }, cname));
      for (const c of subset) {
        if (c.sensor_clade === cname) {
          const bx = x0 + (c.rank - 1) * barW;
          svg.appendChild(el("rect", { x: bx, y: ly - 6, width: Math.max(barW + 0.25, 2.2), height: 12, fill: COLORS[cname] }));
        }
      }
    });

    // Optional overlay: SOLO1 + Screening hits
    if (overlayHits) {
      const ySolo = yHitsTop + 8;
      const yScr = yHitsTop + 26;
      svg.appendChild(el("line", { x1: x0, y1: ySolo, x2: x1, y2: ySolo, stroke: "#E5E7EB", "stroke-width": 0.9 }));
      svg.appendChild(el("line", { x1: x0, y1: yScr, x2: x1, y2: yScr, stroke: "#E5E7EB", "stroke-width": 0.9 }));
      svg.appendChild(el("text", { x: x0 - 10, y: ySolo + 4, "text-anchor": "end", "font-size": 10.5, "font-weight": "700", fill: COLORS.SOLO1 }, "SOLO1 clade"));
      svg.appendChild(el("text", { x: x0 - 10, y: yScr + 4, "text-anchor": "end", "font-size": 10.5, "font-weight": "600", fill: "#4B5563" }, "In planta screen"));
      svg.appendChild(el("text", { x: x1 + 10, y: ySolo + 4, "font-size": 10.5, "font-weight": "700", fill: COLORS.SOLO1 }, "SOLO1 (6)"));
      svg.appendChild(el("text", { x: x1 + 10, y: yScr + 4, "font-size": 10.5, fill: "#4B5563" }, "Screened (38)"));

      for (const c of subset) {
        const cx = rankToX(c.rank);
        if (c.is_solo1) {
          svg.appendChild(el("rect", { x: cx - Math.max(barW * 0.6, 2), y: ySolo - 6, width: Math.max(barW * 1.2, 4), height: 12, fill: COLORS.SOLO1 }));
        }
        if (c.screening_class === "DV-dependent cell death") {
          svg.appendChild(el("polygon", {
            points: `${cx - 4},${yScr - 4} ${cx + 4},${yScr - 4} ${cx},${yScr + 4}`,
            fill: COLORS.DV,
            stroke: c.rank <= 2 ? "#111827" : "#FFFFFF",
            "stroke-width": c.rank <= 2 ? 1.1 : 0.6,
          }));
        } else if (c.screening_class === "Autoactive") {
          svg.appendChild(el("circle", { cx, cy: yScr, r: 3.6, fill: COLORS.AUTO, stroke: "#FFFFFF", "stroke-width": 0.6 }));
        } else if (c.screening_class === "No cell death") {
          svg.appendChild(el("circle", { cx, cy: yScr, r: 2.5, fill: "#FFFFFF", stroke: COLORS.NOCD, "stroke-width": 1.0 }));
        }
      }
    }

    // Selection highlight band (drawn above bars & clade lanes)
    const selBand = el("rect", {
      id: "fig1b-sel-band",
      x: 0,
      y: yApexTop - 2,
      width: Math.max(barW, 3),
      height: H - yApexTop - 4,
      fill: "rgba(21, 65, 92, 0.15)",
      stroke: "#15415C",
      "stroke-width": 1.3,
      "pointer-events": "none",
      visibility: "hidden",
    });
    svg.appendChild(selBand);

    // Hover indicator line
    const hoverLine = el("line", {
      id: "fig1b-hover-line",
      x1: 0,
      y1: yAxis,
      x2: 0,
      y2: H - 6,
      stroke: "#111827",
      "stroke-width": 1.1,
      visibility: "hidden",
    });
    svg.appendChild(hoverLine);

    // Interactive overlay rect covering plot region
    const hitRect = el("rect", {
      x: x0,
      y: yAxis - 14,
      width: plotW,
      height: H - yAxis + 14,
      fill: "transparent",
      cursor: "pointer",
    });

    const clientToCandidate = (clientX) => {
      const rect = svg.getBoundingClientRect();
      const svgX = ((clientX - rect.left) / rect.width) * W;
      const idx = Math.min(subset.length - 1, Math.max(0, Math.floor((svgX - x0) / barW)));
      return subset[idx];
    };

    hitRect.addEventListener("mousemove", (e) => {
      const c = clientToCandidate(e.clientX);
      if (!c) return;
      const hx = rankToX(c.rank);
      hoverLine.setAttribute("x1", hx);
      hoverLine.setAttribute("x2", hx);
      hoverLine.setAttribute("visibility", "visible");
      if (showTooltipCb) showTooltipCb(e.clientX, e.clientY, c);
    });

    hitRect.addEventListener("mouseleave", () => {
      hoverLine.setAttribute("visibility", "hidden");
      if (hideTooltipCb) hideTooltipCb();
    });

    hitRect.addEventListener("click", (e) => {
      const c = clientToCandidate(e.clientX);
      if (c && onSelectCb) onSelectCb(c.id);
    });

    svg.appendChild(hitRect);
    host.innerHTML = "";
    host.appendChild(svg);
    updateSelectionHighlight();
    renderLegend();
  }

  function renderLegend() {
    const leg = document.getElementById("fig1b-legend");
    if (!leg) return;
    leg.hidden = !overlayHits;
    leg.style.display = overlayHits ? "" : "none";
    if (!overlayHits) return;

    const dvCount = allCandidates.filter((c) => c.screening_class === "DV-dependent cell death").length;
    const autoCount = allCandidates.filter((c) => c.screening_class === "Autoactive").length;
    const nocdCount = allCandidates.filter((c) => c.screening_class === "No cell death").length;

    const symTri = `<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><polygon points="1,1.5 9,1.5 5,8.8" fill="${COLORS.DV}"/></svg>`;
    const symAuto = `<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><circle cx="5" cy="5" r="3.8" fill="${COLORS.AUTO}"/></svg>`;
    const symNocd = `<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><circle cx="5" cy="5" r="3.1" fill="#FFFFFF" stroke="${COLORS.NOCD}" stroke-width="1.4"/></svg>`;

    leg.innerHTML =
      `<span class="leg-group">` +
      `<strong>In planta screen:</strong>` +
      `<span class="leg-item">${symTri}DV-dependent cell death (${dvCount})</span>` +
      `<span class="leg-item">${symAuto}Autoactive (${autoCount})</span>` +
      `<span class="leg-item">${symNocd}No cell death (${nocdCount})</span>` +
      `</span>`;
  }

  function updateSelectionHighlight() {
    const band = document.getElementById("fig1b-sel-band");
    if (!band || !allCandidates.length) return;
    const maxRank = rangeMode === "top50" ? 50 : rangeMode === "top100" ? 100 : allCandidates.length;
    const c = allCandidates.find((d) => d.id === selectedId);
    if (!c || c.rank > maxRank) {
      band.setAttribute("visibility", "hidden");
      return;
    }
    const x0 = 108;
    const plotW = 886 * zoomScale;
    const barW = plotW / maxRank;
    const w = Math.max(barW, 4);
    const cx = x0 + (c.rank - 0.5) * barW;
    band.setAttribute("x", cx - w / 2);
    band.setAttribute("width", w);
    band.setAttribute("visibility", "visible");
  }

  function init(candidates, callbacks) {
    allCandidates = candidates;
    onSelectCb = callbacks.onSelect;
    showTooltipCb = callbacks.showTooltip;
    hideTooltipCb = callbacks.hideTooltip;

    const chk = document.getElementById("fig1b-overlay-hits");
    if (chk) {
      overlayHits = chk.checked;
      chk.addEventListener("change", () => {
        overlayHits = chk.checked;
        render();
      });
    }

    const frame = document.getElementById("fig1b-frame");

    document.querySelectorAll("[data-range]").forEach((btn) => {
      btn.addEventListener("click", () => {
        rangeMode = btn.dataset.range;
        document.querySelectorAll("[data-range]").forEach((b) => b.classList.toggle("is-active", b === btn));
        render();
        if (frame) frame.scrollLeft = 0;
      });
    });

    document.getElementById("fig1b-zoom-in")?.addEventListener("click", () => {
      zoomScale = Math.min(4.0, +(zoomScale + 0.5).toFixed(1));
      render();
    });
    document.getElementById("fig1b-zoom-out")?.addEventListener("click", () => {
      zoomScale = Math.max(1.0, +(zoomScale - 0.5).toFixed(1));
      render();
    });
    document.getElementById("fig1b-zoom-reset")?.addEventListener("click", () => {
      zoomScale = 1.0;
      rangeMode = "all";
      document.querySelectorAll("[data-range]").forEach((b) => b.classList.toggle("is-active", b.dataset.range === "all"));
      render();
      if (frame) frame.scrollLeft = 0;
    });

    render();
  }

  function setSelected(id) {
    selectedId = id;
    updateSelectionHighlight();
  }

  window.Fig1B = { init, setSelected, render };
})();
