/* Main controller for SOLO1 Structural Screening Atlas */
(function () {
  "use strict";

  let candidates = [];
  let treeData = null;
  let sequences = null;
  let byAnyId = new Map();

  let activeView = "fig1b"; // 'fig1b' | 'figs2' | 'table'
  let selectedId = null;
  let activeRep = 1;

  function esc(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function showTooltip(clientX, clientY, c) {
    const tt = document.getElementById("chart-tooltip");
    if (!tt || !c) return;
    const alias = c.alias && c.alias !== c.protein_ID ? ` (${esc(c.alias)})` : "";
    const clade = c.is_reference ? "Benchmark" : c.is_solo1 ? "SOLO1 clade" : esc(c.sensor_clade || "—");
    const scr = esc(c.screening_class || "Not screened");
    tt.innerHTML = `
      <div class="tt-title">#${c.rank} · ${esc(c.protein_ID)}${alias}</div>
      <div><em>${esc(c.species)}</em> · ${esc(c.plant_order)}</div>
      <div class="tt-mono">ipTM: ${c.metrics.ipTM.toFixed(3)} · D_APEX: ${c.metrics.D_APEX.toFixed(1)} Å</div>
      <div>Clade: ${clade} · ID: ${esc(c.integrated_domain)}</div>
      <div>Screen: ${scr}</div>
    `;
    tt.hidden = false;
    positionTooltip(tt, clientX, clientY);
  }

  function showNodeTooltip(clientX, clientY, nd) {
    const tt = document.getElementById("chart-tooltip");
    if (!tt || !nd) return;
    tt.innerHTML = `
      <div class="tt-title">Internal Node · ${nd.n_desc} descendants</div>
      <div class="tt-mono">Ultrafast bootstrap: ${Math.round(nd.bs)}%</div>
      <div>Order consensus: ${esc(nd.order_group)}</div>
    `;
    tt.hidden = false;
    positionTooltip(tt, clientX, clientY);
  }

  function positionTooltip(tt, x, y) {
    const pad = 14;
    const rect = tt.getBoundingClientRect();
    let left = x + pad;
    let top = y + pad;
    if (left + rect.width > window.innerWidth - 8) left = x - rect.width - pad;
    if (top + rect.height > window.innerHeight - 8) top = y - rect.height - pad;
    tt.style.left = `${Math.max(8, left)}px`;
    tt.style.top = `${Math.max(8, top)}px`;
  }

  function hideTooltip() {
    const tt = document.getElementById("chart-tooltip");
    if (tt) tt.hidden = true;
  }

  function renderDomainSvg(c) {
    const host = document.getElementById("domain-svg-host");
    if (!host) return;

    const W = 440;
    const H = 68;
    const padL = 8;
    const padR = 54;
    const maxLen = Math.max(c.full_length, c.af3_end, 400);
    const barW = W - padL - padR;
    const toX = (aa) => padL + (aa / maxLen) * barW;

    const domColors = {
      CC: { fill: "#DCE8EF", stroke: "#155774" },
      NBARC: { fill: "#F6E7C8", stroke: "#9C6D12" },
      LRR: { fill: "#E5E7EB", stroke: "#4B5563" },
      DOMAIN: { fill: "#FBE5E3", stroke: "#C93B2B" },
    };

    let rects = "";
    // Backbone line
    rects += `<line x1="${padL}" y1="26" x2="${toX(c.full_length).toFixed(1)}" y2="26" stroke="#6B7280" stroke-width="2" />`;

    const zRank = (d) => {
      if (d.cat === "DOMAIN") return 2;
      if (d.name === "LRR") return 0; // draw LRR behind NBARC so overlapping MHD junction shows NBARC cleanly
      return 1;
    };
    const nbEnd = Math.max(
      0,
      ...(c.domains || []).filter((d) => d.name === "NBARC").map((d) => d.end)
    );
    const idDomains = (c.domains || [])
      .filter((d) => d.cat === "DOMAIN")
      .sort((a, b) => a.start - b.start);
    const bifDomains = idDomains.filter((d) => d.source === "Bifrost");
    const bifCount = bifDomains.length;
    const bifIndexMap = new Map(bifDomains.map((d, i) => [d, i + 1]));
    const narrowXs = idDomains
      .filter((d) => Math.max(4, toX(d.end) - toX(d.start)) < 15)
      .map((d) => toX(d.start) + Math.max(4, toX(d.end) - toX(d.start)) / 2);
    const hasTightAbove = narrowXs.some((nx, i) => i > 0 && nx - narrowXs[i - 1] < 14);
    const orderedDomains = [...(c.domains || [])].sort(
      (a, b) => zRank(a) - zRank(b) || a.start - b.start
    );

    for (const d of orderedDomains) {
      const x = toX(d.start);
      const w = Math.max(4, toX(d.end) - x);
      const isId = d.cat === "DOMAIN";
      const isBif = isId && d.source === "Bifrost";
      const isExtraNlrt = isId && !isBif && bifCount > 0;
      const style = isId ? domColors.DOMAIN : domColors[d.name] || domColors.LRR;
      const lbl = isId ? "ID" : d.name === "NBARC" ? "NB-ARC" : d.name;
      const idx = isBif ? bifIndexMap.get(d) || 1 : 0;
      const metaParts = [];
      if (isBif) {
        metaParts.push(bifCount > 1 ? `Bifrost #${idx}` : "Bifrost");
      } else if (isExtraNlrt) {
        metaParts.push("NLRtracker");
      }
      metaParts.push(`${d.start}–${d.end} aa`);
      if (d.sig) metaParts.push(d.sig);
      if (d.ipr) metaParts.push(d.ipr);
      if (isBif && d.bifrost_id) metaParts.push("Click to open in Bifrost ↗");
      const meta = metaParts.join(" · ");
      const cursor = isBif && d.bifrost_id ? "pointer" : "default";
      const bifAttr = isBif && d.bifrost_id ? ` data-bifrost-id="${esc(d.bifrost_id)}" tabindex="0" role="link" aria-label="${esc(d.name)} (${esc(meta)})"` : "";
      const rectExtra = isExtraNlrt ? ' fill-opacity="0.65" stroke-dasharray="3 2"' : "";

      rects += `<g class="dom-box" data-dom-name="${esc(d.name)}" data-dom-meta="${esc(meta)}"${bifAttr} style="cursor:${cursor}"><rect x="${x.toFixed(1)}" y="14" width="${w.toFixed(1)}" height="22" rx="2" fill="${style.fill}" stroke="${style.stroke}" stroke-width="1"${rectExtra} />`;

      if (isId) {
        if (!isBif || bifCount === 1) {
          if (w >= 16) {
            rects += `<text x="${(x + w / 2).toFixed(1)}" y="29" text-anchor="middle" font-size="9" font-weight="700" fill="#991B1B">ID</text>`;
          } else {
            rects += `<text x="${(x + w / 2).toFixed(1)}" y="10" text-anchor="middle" font-size="8.5" font-weight="700" fill="#991B1B">ID</text>`;
          }
        } else if (w >= 15) {
          rects += `<text x="${(x + w / 2).toFixed(1)}" y="29" text-anchor="middle" font-size="9" font-weight="700" fill="#991B1B">#${idx}</text>`;
        } else {
          const shortLbl = hasTightAbove ? `${idx}` : `#${idx}`;
          rects += `<text x="${(x + w / 2).toFixed(1)}" y="10" text-anchor="middle" font-size="8.5" font-weight="700" fill="#991B1B">${shortLbl}</text>`;
        }
      } else {
        const visStartX = d.name === "LRR" && nbEnd > d.start && nbEnd < d.end ? toX(nbEnd) : x;
        const visW = toX(d.end) - visStartX;
        if (visW >= 22) {
          rects += `<text x="${(visStartX + visW / 2).toFixed(1)}" y="29" text-anchor="middle" font-size="9.5" font-weight="700" fill="#111827">${lbl}</text>`;
        }
      }
      rects += `</g>`;
    }

    // AF3 modeled span bracket beneath
    const afX0 = toX(c.af3_start);
    const afX1 = toX(c.af3_end);
    const afMid = (afX0 + afX1) / 2;
    let afTxtX = afMid;
    let afAnchor = "middle";
    if (afMid < 86) {
      afTxtX = Math.max(padL, afX0);
      afAnchor = "start";
    } else if (afMid > W - 86) {
      afTxtX = Math.min(W - 4, afX1);
      afAnchor = "end";
    }
    rects += `<path d="M${afX0.toFixed(1)},41 V46 H${afX1.toFixed(1)} V41" fill="none" stroke="#15415C" stroke-width="1.3" />`;
    rects += `<text x="${afTxtX.toFixed(1)}" y="59" text-anchor="${afAnchor}" font-size="10" font-weight="600" fill="#15415C">AF3 hexamer modeled: ${c.af3_start}–${c.af3_end} aa</text>`;
    rects += `<text x="${(toX(c.full_length) + 6).toFixed(1)}" y="29" font-size="10.5" font-family="Menlo, monospace" fill="#4B5563">${c.full_length} aa</text>`;

    host.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Domain architecture">${rects}</svg>`;

    const tt = document.getElementById("chart-tooltip");
    host.querySelectorAll(".dom-box").forEach((g) => {
      const show = (e) => {
        if (!tt) return;
        tt.innerHTML = `<div class="tt-title">${esc(g.dataset.domName)}</div><div class="tt-mono">${esc(g.dataset.domMeta)}</div>`;
        tt.hidden = false;
        positionTooltip(tt, e.clientX, e.clientY);
      };
      g.addEventListener("mouseenter", show);
      g.addEventListener("mousemove", show);
      g.addEventListener("mouseleave", hideTooltip);
      if (g.dataset.bifrostId) {
        const openBif = () => {
          window.open(
            `https://amiralito.github.io/bifrost/#/id/${encodeURIComponent(g.dataset.bifrostId)}`,
            "_blank",
            "noopener"
          );
        };
        g.addEventListener("click", openBif);
        g.addEventListener("focus", () => {
          if (!tt) return;
          const r = g.getBoundingClientRect();
          tt.innerHTML = `<div class="tt-title">${esc(g.dataset.domName)}</div><div class="tt-mono">${esc(g.dataset.domMeta)}</div>`;
          tt.hidden = false;
          positionTooltip(tt, r.left + r.width / 2, r.bottom);
        });
        g.addEventListener("blur", hideTooltip);
        g.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openBif();
          }
        });
      }
    });
  }

  function renderMetricsTable(c) {
    const host = document.getElementById("metrics-table");
    if (!host) return;
    const scalePct = (val, max) => (val <= 0 ? 0 : Math.min(100, Math.max(2, (val / max) * 100)));
    const rows = [
      { label: "ipTM (↑)", val: c.metrics.ipTM.toFixed(3), rank: c.metric_ranks.ipTM, pct: scalePct(c.metrics.ipTM, 1.0), max: "1.0", col: "#15415C" },
      { label: "D_APEX (↓)", val: `${c.metrics.D_APEX.toFixed(2)} Å`, rank: c.metric_ranks.D_APEX, pct: scalePct(c.metrics.D_APEX, 138), max: "138 Å", col: "#C45B47" },
      { label: "σ_θ ROT (↓)", val: `${c.metrics.SD_THETA_ROT.toFixed(2)}°`, rank: c.metric_ranks.SD_THETA_ROT, pct: scalePct(c.metrics.SD_THETA_ROT, 63), max: "63°", col: "#C45B47" },
      { label: "S_PROTO (↓)", val: `${c.metrics.S_PROTO.toFixed(3)} Å`, rank: c.metric_ranks.S_PROTO, pct: scalePct(c.metrics.S_PROTO, 6.2), max: "6.2 Å", col: "#C45B47" },
      { label: "Σ_CONTACTS (↑)", val: c.metrics.Sum_CONTACTS.toFixed(1), rank: c.metric_ranks.Sum_CONTACTS, pct: scalePct(c.metrics.Sum_CONTACTS, 400), max: "400", col: "#15415C" },
      { label: "BSA_INTER-PROTO (↑)", val: `${c.metrics.BSA_INT_PROTO.toFixed(0)} Å²`, rank: c.metric_ranks.BSA_INT_PROTO, pct: scalePct(c.metrics.BSA_INT_PROTO, 3500), max: "3500 Å²", col: "#15415C" },
    ];

    host.innerHTML =
      rows
        .map(
          (r) => `
      <div class="metric-row">
        <span class="m-name">${r.label}</span>
        <div class="m-bar-bg" title="Scaled to 0–${r.max}"><div class="m-bar-fill" style="width:${r.pct.toFixed(1)}%;background:${r.col}"></div></div>
        <span class="m-val">${r.val}</span>
        <span class="m-rank">#${Number.isInteger(r.rank) ? r.rank : r.rank.toFixed(1)}</span>
      </div>`
        )
        .join("") +
      `<div class="metric-row is-composite">
        <span class="m-name">Priority score</span>
        <span style="font-size:11px;color:#4b5563">0.7×ipTM rank + 0.3×D_APEX rank</span>
        <span class="m-val">${c.weighted_score.toFixed(2)}</span>
        <span class="m-rank">#${c.rank}</span>
      </div>`;
  }

  function renderScreening(c) {
    const host = document.getElementById("screening-content");
    if (!host) return;
    if (!c.screening_class) {
      host.innerHTML = `<div class="screening-card">${
        c.is_reference
          ? "Reference cryo-EM resistosome benchmark (<em>N. benthamiana</em> NRC2a). Not part of the 34-candidate NLR-ID screen."
          : "Not selected for transient expression screening in <em>N. benthamiana</em>."
      }</div>`;
      return;
    }

    const stageTxt =
      c.screening_stage === "SOLO1 clade follow-up"
        ? "SOLO1 clade follow-up (Fig. 2B &amp; S7)"
        : "Structural ranking screen (Fig. 2A &amp; S3)";

    let leavesHtml = "";
    if (c.leaves && c.leaves.wt && c.leaves.dv) {
      const leafCap =
        c.screening_stage === "SOLO1 clade follow-up"
          ? "Representative <em>N. benthamiana</em> leaves (Fig. 2B)."
          : "Representative <em>N. benthamiana</em> leaves at 4 dpi (Fig. S3).";
      leavesHtml = `
        <div class="leaf-grid">
          <div class="leaf-tile"><img src="${esc(c.leaves.wt)}" alt="${esc(c.protein_ID)} WT leaf" loading="lazy"><span>WT</span></div>
          <div class="leaf-tile"><img src="${esc(c.leaves.dv)}" alt="${esc(c.protein_ID)} DV leaf" loading="lazy"><span>DV</span></div>
        </div>
        <div style="font-size:11px;color:#4b5563;margin-top:4px">${leafCap}</div>
      `;
    }

    host.innerHTML = `
      <div class="screening-card">
        <div><strong>Outcome:</strong> ${esc(c.screening_class)} (${esc(c.wt_autoactivity || "—")})</div>
        <div><strong>Stage:</strong> ${stageTxt}</div>
        ${leavesHtml}
      </div>
    `;
  }

  function renderHeader(c) {
    document.getElementById("ins-rank").textContent = `#${c.rank}`;
    document.getElementById("ins-accession").textContent = c.protein_ID;
    const aliasEl = document.getElementById("ins-alias");
    if (aliasEl) {
      aliasEl.textContent = c.alias && c.alias !== c.protein_ID ? c.alias : "";
    }

    const badges = [];
    if (c.is_reference) badges.push('<span class="pill pill-ref">Cryo-EM Benchmark</span>');
    if (c.is_solo1) badges.push('<span class="pill pill-solo1">SOLO1 clade</span>');
    if (c.sensor_clade === "Pii-2") badges.push('<span class="pill pill-pii2">Pii-2 sensor</span>');
    if (c.sensor_clade === "NRC-S") badges.push('<span class="pill pill-nrcs">NRC-S sensor</span>');
    if (c.sensor_clade === "Pia-2/MIC1") badges.push('<span class="pill pill-pia2">Pia-2/MIC1 sensor</span>');
    if (c.screening_class === "DV-dependent cell death") badges.push('<span class="pill pill-dv">DV-dependent CD</span>');
    else if (c.screening_class === "Autoactive") badges.push('<span class="pill pill-auto">Autoactive</span>');
    else if (c.screening_class === "No cell death") badges.push('<span class="pill pill-nocd">No cell death</span>');
    document.getElementById("ins-badges").innerHTML = badges.join("");

    const iprs = c.iprs || [];
    let iprHtml = "";
    if (iprs.length === 1) {
      const ipr = iprs[0];
      iprHtml = `<a class="ins-ext-link" href="https://www.ebi.ac.uk/interpro/entry/InterPro/${encodeURIComponent(ipr)}/" target="_blank" rel="noopener" title="View ${esc(ipr)} in EBI InterPro">InterPro <code>${esc(ipr)}</code> ↗</a>`;
    } else if (iprs.length > 1) {
      const iLinks = iprs.map(
        (ipr) =>
          `<a class="ins-ext-link" href="https://www.ebi.ac.uk/interpro/entry/InterPro/${encodeURIComponent(ipr)}/" target="_blank" rel="noopener" title="View ${esc(ipr)} in EBI InterPro"><code>${esc(ipr)}</code> ↗</a>`
      );
      iprHtml = `InterPro ${iLinks.join(", ")}`;
    }

    const bifs = c.bifrost || [];
    let bifHtml = "";
    if (bifs.length === 1) {
      bifHtml = `<a class="ins-ext-link" href="https://amiralito.github.io/bifrost/#/id/${encodeURIComponent(bifs[0].id)}" target="_blank" rel="noopener" title="View this NLR-ID in Bifrost">Bifrost ↗</a>`;
    } else if (bifs.length > 1) {
      const bLinks = bifs.map(
        (b, i) =>
          `<a class="ins-ext-link" href="https://amiralito.github.io/bifrost/#/id/${encodeURIComponent(b.id)}" target="_blank" rel="noopener" title="Open in Bifrost (${esc(b.label)})">#${i + 1} ↗</a>`
      );
      bifHtml = `Bifrost ${bLinks.join(", ")}`;
    }

    const dbLinks = [iprHtml, bifHtml].filter(Boolean).join(" · ");
    const dbWrap = dbLinks ? ` · <span class="ins-db-links">${dbLinks}</span>` : "";

    document.getElementById("ins-subtitle").innerHTML =
      `<span><em>${esc(c.species)}</em> · ${esc(c.plant_order)} · Integrated domain: ${esc(c.integrated_domain)}</span>${dbWrap}`;

    document.getElementById("ins-3d-sub").textContent =
      `Rep ${activeRep} · seed ${c.seeds[activeRep - 1].seed} · 6 chains + 50 oleic acids`;

    const seedsLine = document.getElementById("af3-seeds-line");
    if (seedsLine) {
      seedsLine.textContent = `AF3 random seeds: ${c.seeds.map((s) => `Rep ${s.rep}: ${s.seed}`).join(" · ")}`;
    }

    // External links
    const extEl = document.getElementById("ext-links");
    if (extEl) {
      const links = [];
      if (!c.is_reference) {
        links.push(`<a href="https://www.ncbi.nlm.nih.gov/protein/${encodeURIComponent(c.protein_ID)}" target="_blank" rel="noopener">NCBI Protein ↗</a>`);
      }
      if (c.assembly) {
        links.push(`<a href="https://www.ncbi.nlm.nih.gov/datasets/genome/${encodeURIComponent(c.assembly)}/" target="_blank" rel="noopener">${esc(c.assembly)} ↗</a>`);
      }
      for (const ipr of c.iprs || []) {
        links.push(`<a href="https://www.ebi.ac.uk/interpro/entry/InterPro/${encodeURIComponent(ipr)}/" target="_blank" rel="noopener">${esc(ipr)} ↗</a>`);
      }
      if (bifs.length === 1) {
        links.push(`<a href="https://amiralito.github.io/bifrost/#/id/${encodeURIComponent(bifs[0].id)}" target="_blank" rel="noopener">Bifrost ↗</a>`);
      } else {
        for (const b of bifs) {
          links.push(`<a href="https://amiralito.github.io/bifrost/#/id/${encodeURIComponent(b.id)}" target="_blank" rel="noopener">Bifrost ${esc(b.label)} ↗</a>`);
        }
      }
      extEl.innerHTML = links.join("");
    }
  }

  async function updateSequenceBox(c) {
    const det = document.getElementById("seq-details");
    const pre = document.getElementById("seq-pre");
    if (!det || !pre || !det.open) return;
    const reqId = c.id;
    try {
      if (!sequences) {
        pre.textContent = "Loading sequences…";
        const resp = await fetch("data/sequences.json?v=20261127n");
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        sequences = await resp.json();
      }
      if (selectedId !== reqId) return;
      const seq = sequences[c.protein_ID] || "";
      pre.textContent = `>${c.protein_ID} | ${c.species} | AF3_${c.af3_start}-${c.af3_end}\n${seq}`;
    } catch (err) {
      if (selectedId === reqId) {
        pre.textContent = `Failed to load sequence (${err.message})`;
      }
    }
  }

  function updateHash() {
    const cand = byAnyId.get(selectedId);
    if (!cand) return;
    const h = `#view=${activeView}&id=${encodeURIComponent(cand.protein_ID)}&rep=${activeRep}`;
    if (window.location.hash !== h) {
      history.replaceState(null, "", h);
    }
  }

  function selectCandidate(idOrPid, repOverride, preserveCam = false) {
    const c = byAnyId.get(idOrPid);
    if (!c) return;
    const sameProtein = selectedId === c.id;
    selectedId = c.id;
    if (repOverride) activeRep = repOverride;

    const seedObj = c.seeds[activeRep - 1] || c.seeds[0];
    activeRep = seedObj.rep;

    // Update featured chips, charts, table
    document.querySelectorAll("#featured-chips .chip").forEach((ch) => {
      const target = byAnyId.get(ch.dataset.pick);
      ch.classList.toggle("is-active", target && target.id === c.id);
    });
    window.Fig1B?.setSelected(c.id);
    window.FigS2?.setSelected(c.id);
    window.TableS1?.setSelected(c.id);

    renderHeader(c);
    renderDomainSvg(c);
    renderMetricsTable(c);
    renderScreening(c);
    updateSequenceBox(c);

    if (!sameProtein) {
      window.Viewer3D.setPaeSelection(null);
    }

    window.PaeViewer.render(c, activeRep, {
      onSeedChange: (newRep) => {
        if (newRep !== activeRep) {
          selectCandidate(c.id, newRep, true);
        }
      },
      onPaeSelect: (sel) => {
        window.Viewer3D.setPaeSelection(sel);
      },
    });

    window.Viewer3D.load(c, seedObj, preserveCam || sameProtein);
    updateHash();
  }

  function stepCandidate(delta) {
    let order;
    if (activeView === "figs2" && window.FigS2) {
      order = window.FigS2.getTipOrderIds();
    } else if (activeView === "table" && window.TableS1?.getOrderIds) {
      const tblIds = window.TableS1.getOrderIds();
      order = tblIds.length ? tblIds : candidates.map((c) => c.id);
    } else {
      order = candidates.map((c) => c.id);
    }
    const idx = order.indexOf(selectedId);
    const nextIdx = idx < 0 ? 0 : (idx + delta + order.length) % order.length;
    selectCandidate(order[nextIdx], activeRep, false);
  }

  function switchView(view) {
    activeView = view;
    document.querySelectorAll(".view-tabs .tab-btn").forEach((btn) => {
      const active = btn.dataset.view === view;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    });
    document.querySelectorAll(".view-pane").forEach((pane) => {
      const active = pane.id === `pane-${view}`;
      pane.classList.toggle("is-active", active);
      pane.hidden = !active;
    });
    updateHash();
  }

  function setupSearch() {
    const input = document.getElementById("global-search");
    const drop = document.getElementById("search-dropdown");
    if (!input || !drop) return;

    let hiIdx = -1;
    let suppressFocus = false;

    function updateHi() {
      const items = drop.querySelectorAll(".search-item[data-id]");
      items.forEach((el, i) => {
        el.classList.toggle("is-hi", i === hiIdx);
        if (i === hiIdx) el.scrollIntoView({ block: "nearest" });
      });
    }

    function pickItem(row) {
      if (!row) return;
      suppressFocus = true;
      drop.hidden = true;
      drop.innerHTML = "";
      hiIdx = -1;
      selectCandidate(row.dataset.id, activeRep, false);
      input.blur();
      setTimeout(() => {
        suppressFocus = false;
      }, 200);
    }

    function runQuery(q) {
      const term = q.trim().toLowerCase();
      hiIdx = -1;
      if (!term) {
        drop.hidden = true;
        drop.innerHTML = "";
        return;
      }
      const rankNum = term.startsWith("#") ? term.slice(1) : term;
      const allMatches = candidates.filter((c) => {
        if (String(c.rank) === rankNum) return true;
        const hay = `${c.rank} ${c.protein_ID} ${c.alias || ""} ${c.species} ${c.plant_order} ${c.sensor_clade || ""} ${c.is_solo1 ? "solo1" : ""} ${c.integrated_domain} ${(c.iprs || []).join(" ")} ${c.screening_class || ""}`.toLowerCase();
        return hay.includes(term);
      });
      const matches = allMatches.slice(0, 14);

      if (!matches.length) {
        drop.innerHTML = '<div class="search-item"><span>No matching protein found</span></div>';
        drop.hidden = false;
        return;
      }

      const moreHtml =
        allMatches.length > 14
          ? `<div class="search-more">Showing 14 of ${allMatches.length} matches — type more to narrow</div>`
          : "";

      drop.innerHTML =
        matches
          .map((c) => {
            const alias = c.alias && c.alias !== c.protein_ID ? ` <strong>${esc(c.alias)}</strong>` : "";
            const iprStr = c.iprs && c.iprs.length ? ` (${esc(c.iprs[0])})` : "";
            return `
              <div class="search-item" data-id="${esc(c.id)}">
                <div class="search-item-main">
                  <span class="chip-rank">#${c.rank}</span>
                  <code>${esc(c.protein_ID)}</code>${alias}
                  <span><em>${esc(c.species)}</em></span>
                </div>
                <span class="search-item-meta">${esc(c.integrated_domain)}${iprStr} · ipTM ${c.metrics.ipTM.toFixed(2)}</span>
              </div>`;
          })
          .join("") + moreHtml;
      drop.hidden = false;

      drop.querySelectorAll(".search-item[data-id]").forEach((row) => {
        row.addEventListener("click", () => pickItem(row));
      });
    }

    input.addEventListener("input", () => {
      suppressFocus = false;
      runQuery(input.value);
    });
    input.addEventListener("focus", () => {
      if (!suppressFocus && input.value.trim()) runQuery(input.value);
    });
    input.addEventListener("keydown", (e) => {
      const items = drop.querySelectorAll(".search-item[data-id]");
      if (e.key === "Escape") {
        drop.hidden = true;
        hiIdx = -1;
        input.blur();
        return;
      }
      if (drop.hidden || !items.length) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        hiIdx = (hiIdx + 1) % items.length;
        updateHi();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        hiIdx = hiIdx <= 0 ? items.length - 1 : hiIdx - 1;
        updateHi();
      } else if (e.key === "Enter") {
        e.preventDefault();
        pickItem(items[hiIdx >= 0 ? hiIdx : 0]);
      }
    });
    document.addEventListener("click", (e) => {
      if (!e.target.closest(".search-wrap")) {
        drop.hidden = true;
        hiIdx = -1;
      }
    });
  }

  function setupMiscUi() {
    document.querySelectorAll(".view-tabs .tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchView(btn.dataset.view));
    });

    document.querySelectorAll("#featured-chips .chip").forEach((btn) => {
      btn.addEventListener("click", () => selectCandidate(btn.dataset.pick, activeRep, false));
    });

    document.getElementById("btn-prev")?.addEventListener("click", () => stepCandidate(-1));
    document.getElementById("btn-next")?.addEventListener("click", () => stepCandidate(1));

    const aboutBtn = document.getElementById("btn-toggle-about");
    const aboutCloseBtn = document.getElementById("btn-close-about");
    const aboutDrawer = document.getElementById("about-drawer");
    const citeBtn = document.getElementById("btn-toggle-cite");
    const citeCloseBtn = document.getElementById("btn-close-cite");
    const citeDrawer = document.getElementById("cite-drawer");

    const setDrawerOpen = (drawer, btn, open) => {
      if (!drawer || !btn) return;
      drawer.hidden = !open;
      btn.setAttribute("aria-expanded", String(open));
      btn.classList.toggle("is-open", open);
    };

    if (aboutBtn && aboutDrawer) {
      aboutBtn.addEventListener("click", () => {
        const opening = aboutDrawer.hidden;
        if (opening) setDrawerOpen(citeDrawer, citeBtn, false);
        setDrawerOpen(aboutDrawer, aboutBtn, opening);
      });
      aboutCloseBtn?.addEventListener("click", () => setDrawerOpen(aboutDrawer, aboutBtn, false));
    }

    if (citeBtn && citeDrawer) {
      citeBtn.addEventListener("click", () => {
        const opening = citeDrawer.hidden;
        if (opening) setDrawerOpen(aboutDrawer, aboutBtn, false);
        setDrawerOpen(citeDrawer, citeBtn, opening);
      });
      citeCloseBtn?.addEventListener("click", () => setDrawerOpen(citeDrawer, citeBtn, false));
    }

    const seqDet = document.getElementById("seq-details");
    if (seqDet) {
      seqDet.addEventListener("toggle", () => {
        const c = byAnyId.get(selectedId);
        if (c && seqDet.open) updateSequenceBox(c);
      });
    }

    const bindCopyButton = (btnId, sourceId, idleLabel) => {
      document.getElementById(btnId)?.addEventListener("click", async () => {
        const src = document.getElementById(sourceId);
        const btn = document.getElementById(btnId);
        if (!src || !btn) return;
        try {
          await navigator.clipboard?.writeText(src.textContent);
          btn.textContent = "Copied ✓";
          setTimeout(() => { btn.textContent = idleLabel; }, 1200);
        } catch (_) {}
      });
    };
    bindCopyButton("btn-copy-fasta", "seq-pre", "Copy FASTA");
    bindCopyButton("btn-copy-cite", "cite-text-pre", "Copy citation");
    bindCopyButton("btn-copy-bibtex", "cite-bib-pre", "Copy BibTeX");

    // Keyboard shortcuts
    document.addEventListener("keydown", (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const ae = document.activeElement;
      if (["INPUT", "SELECT", "TEXTAREA"].includes(ae?.tagName)) {
        if (e.key === "Escape") ae.blur();
        return;
      }
      if (["BUTTON", "A"].includes(ae?.tagName) || ae?.getAttribute("role") === "tab") {
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") return;
      }
      if (e.key === "ArrowLeft") { e.preventDefault(); stepCandidate(-1); }
      else if (e.key === "ArrowRight") { e.preventDefault(); stepCandidate(1); }
      else if (["1", "2", "3"].includes(e.key)) {
        const c = byAnyId.get(selectedId);
        if (c) selectCandidate(c.id, Number(e.key), true);
      } else if (e.key.toLowerCase() === "t") {
        window.Viewer3D.setCamera("top");
      } else if (e.key.toLowerCase() === "s") {
        window.Viewer3D.setCamera("side");
      } else if (e.key === "/") {
        e.preventDefault();
        document.getElementById("global-search")?.focus();
      }
    });
  }

  function parseHash() {
    const raw = window.location.hash.replace(/^#/, "");
    const params = new URLSearchParams(raw);
    const view = params.get("view");
    const id = params.get("id");
    const rep = Number(params.get("rep"));
    return {
      view: ["fig1b", "figs2", "table"].includes(view) ? view : "fig1b",
      id: id || "XP_002449692.2",
      rep: [1, 2, 3].includes(rep) ? rep : 1,
    };
  }

  async function boot() {
    try {
      const [candResp, treeResp] = await Promise.all([
        fetch("data/candidates.json?v=20261127n"),
        fetch("data/tree.json?v=20261127n"),
      ]);
      if (!candResp.ok || !treeResp.ok) throw new Error("Failed to load dataset JSON");
      candidates = await candResp.json();
      treeData = await treeResp.json();

      byAnyId = new Map();
      for (const c of candidates) {
        byAnyId.set(c.id, c);
        byAnyId.set(c.protein_ID, c);
        if (c.alias) byAnyId.set(c.alias, c);
      }

      window.Viewer3D.init();
      window.PaeViewer.init();
      setupSearch();
      setupMiscUi();

      window.Fig1B.init(candidates, {
        onSelect: (id) => selectCandidate(id, activeRep, false),
        showTooltip,
        hideTooltip,
      });
      window.FigS2.init(candidates, treeData, {
        onSelect: (id) => selectCandidate(id, activeRep, false),
        showTooltip,
        showNodeTooltip,
        hideTooltip,
      });
      window.TableS1.init(candidates, (id) => selectCandidate(id, activeRep, false));

      const initial = parseHash();
      switchView(initial.view);
      selectCandidate(byAnyId.has(initial.id) ? initial.id : candidates[0].id, initial.rep, false);

      window.addEventListener("hashchange", () => {
        const next = parseHash();
        if (next.view !== activeView) switchView(next.view);
        const target = byAnyId.has(next.id) ? byAnyId.get(next.id) : candidates[0];
        if (target && (target.id !== selectedId || next.rep !== activeRep)) {
          selectCandidate(target.id, next.rep, false);
        }
      });
    } catch (err) {
      console.error(err);
      const st = document.getElementById("viewer-status");
      if (st) {
        st.textContent = `Initialization error: ${err.message}`;
        st.hidden = false;
      }
    }
  }

  document.addEventListener("DOMContentLoaded", boot);
})();
