/* Interactive 3Dmol.js hexamer viewer for lossless .cif.gz AlphaFold 3 models */
(function () {
  "use strict";

  const PLDDT_PALETTE = [
    { min: 90, color: "#0053D6", label: "> 90" },
    { min: 70, color: "#65CBF3", label: "70–90" },
    { min: 50, color: "#FFDB13", label: "50–70" },
    { min: -1, color: "#FF7D45", label: "< 50" },
  ];

  const CHAIN_COLORS = {
    A: "#15415C",
    B: "#2A8C82",
    C: "#6B5AA6",
    D: "#C45B47",
    E: "#D69F2D",
    F: "#4E9A47",
  };

  const DOMAIN_COLORS = {
    CC: "#155774",
    NBARC: "#D69F2D",
    OTHER: "#969EA8",
  };

  const cache = new Map(); // key -> Uint8Array (raw gzip-decompressed CIF bytes)
  const CACHE_LIMIT = 15;

  let viewer = null;
  let currentCandidate = null;
  let currentSeed = null;
  let currentColorMode = "plddt";
  let currentCamMode = "top";
  let showOleic = false;
  let showApex = false;
  let spinning = false;
  let paeSelection = null;
  let loadSeq = 0;

  const isCoarsePointer = () =>
    Boolean(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);

  function plddtColor(b) {
    if (b >= 90) return "#0053D6";
    if (b >= 70) return "#65CBF3";
    if (b >= 50) return "#FFDB13";
    return "#FF7D45";
  }

  function buildDomainColorFunc(cand) {
    let ccRange = null;
    let nbarcRange = null;
    for (const d of cand.domains || []) {
      if (d.name === "CC" && !ccRange) ccRange = [d.start, d.end];
      if (d.name === "NBARC" && !nbarcRange) nbarcRange = [d.start, d.end];
    }
    return (atom) => {
      const r = Number(atom.resi);
      if (ccRange && r >= ccRange[0] && r <= ccRange[1]) return DOMAIN_COLORS.CC;
      if (nbarcRange && r >= nbarcRange[0] && r <= nbarcRange[1]) return DOMAIN_COLORS.NBARC;
      return DOMAIN_COLORS.OTHER;
    };
  }

  async function gunzipToBytes(url) {
    if (cache.has(url)) {
      const val = cache.get(url);
      cache.delete(url);
      cache.set(url, val);
      return val;
    }
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`HTTP ${resp.status} loading ${url}`);
    let rawBytes;
    if (typeof DecompressionStream !== "undefined" && resp.body) {
      const ds = new DecompressionStream("gzip");
      const decompressed = resp.body.pipeThrough(ds);
      const ab = await new Response(decompressed).arrayBuffer();
      rawBytes = new Uint8Array(ab);
    } else {
      const gzAb = await resp.arrayBuffer();
      rawBytes = window.fflate.gunzipSync(new Uint8Array(gzAb));
    }
    const rawBytes_arr = rawBytes;
    cache.set(url, rawBytes_arr);
    if (cache.size > CACHE_LIMIT) {
      const oldestKey = cache.keys().next().value;
      cache.delete(oldestKey);
    }
    return rawBytes_arr;
  }

  // Convert 3x3 rotation matrix R (row-major, columns are mapped target axes) to quaternion [qx, qy, qz, qw]
  function matToQuat(m00, m01, m02, m10, m11, m12, m20, m21, m22) {
    const trace = m00 + m11 + m22;
    let x, y, z, w;
    if (trace > 0) {
      const s = 0.5 / Math.sqrt(trace + 1.0);
      w = 0.25 / s;
      x = (m21 - m12) * s;
      y = (m02 - m20) * s;
      z = (m10 - m01) * s;
    } else if (m00 > m11 && m00 > m22) {
      const s = 2.0 * Math.sqrt(1.0 + m00 - m11 - m22);
      w = (m21 - m12) / s;
      x = 0.25 * s;
      y = (m01 + m10) / s;
      z = (m02 + m20) / s;
    } else if (m11 > m22) {
      const s = 2.0 * Math.sqrt(1.0 + m11 - m00 - m22);
      w = (m02 - m20) / s;
      x = (m01 + m10) / s;
      y = 0.25 * s;
      z = (m12 + m21) / s;
    } else {
      const s = 2.0 * Math.sqrt(1.0 + m22 - m00 - m11);
      w = (m10 - m01) / s;
      x = (m02 + m20) / s;
      y = (m12 + m21) / s;
      z = 0.25 * s;
    }
    return [x, y, z, w];
  }

  function getSpinAxis() {
    const n = currentSeed && currentSeed.axes && currentSeed.axes.n;
    if (n && n.length === 3) {
      return { x: n[0], y: n[1], z: n[2] };
    }
    return "y";
  }

  function applyCameraOrientation(mode) {
    if (!viewer || !currentSeed || !currentSeed.axes) return;
    currentCamMode = mode;
    const { center, u, v, n } = currentSeed.axes;

    // Reset zoom around protein chains A-F (include ligands when oleic acids are visible)
    viewer.zoomTo(showOleic ? {} : { chain: ["A", "B", "C", "D", "E", "F"] });
    const baseView = viewer.getView();
    const zoom = baseView[3];
    const cx = baseView[0];
    const cy = baseView[1];
    const cz = baseView[2];

    // In 3Dmol, rotation matrix R^T maps local basis vectors to screen (X right, Y up, Z out-of-screen).
    // Top view: local u -> +X, v -> +Y, n (apex) -> +Z (facing camera)
    // Side view: local u -> +X, n (apex) -> +Y (pointing UP), -v -> +Z
    let q;
    if (mode === "side") {
      // R has rows = [u; n; -v]
      q = matToQuat(
        u[0], u[1], u[2],
        n[0], n[1], n[2],
        -v[0], -v[1], -v[2]
      );
    } else {
      // Top view: rows = [u; v; n]
      q = matToQuat(
        u[0], u[1], u[2],
        v[0], v[1], v[2],
        n[0], n[1], n[2]
      );
    }
    viewer.setView([cx, cy, cz, zoom * 1.04, q[0], q[1], q[2], q[3]]);
    viewer.render();
  }

  function updateLegend() {
    const leg = document.getElementById("viewer-legend");
    if (!leg) return;
    if (currentColorMode === "plddt") {
      leg.innerHTML =
        '<span class="leg-title">pLDDT:</span>' +
        PLDDT_PALETTE.map(
          (b) => `<span class="leg-item"><i class="sw" style="background:${b.color}"></i>${b.label}</span>`
        ).join("");
    } else if (currentColorMode === "chain") {
      leg.innerHTML =
        '<span class="leg-title">Chains:</span>' +
        Object.entries(CHAIN_COLORS)
          .map(
            ([ch, col], i) =>
              `<span class="leg-item"><i class="sw" style="background:${col}"></i>${i + 1} (${ch})</span>`
          )
          .join("");
    } else {
      leg.innerHTML =
        '<span class="leg-title">Modeled domains:</span>' +
        `<span class="leg-item"><i class="sw" style="background:${DOMAIN_COLORS.CC}"></i>CC</span>` +
        `<span class="leg-item"><i class="sw" style="background:${DOMAIN_COLORS.NBARC}"></i>NB-ARC</span>` +
        `<span class="leg-item"><i class="sw" style="background:${DOMAIN_COLORS.OTHER}"></i>Linker / N-term</span>`;
    }
  }

  function getColorSpec(opacity) {
    if (currentColorMode === "plddt") {
      return { cartoon: { colorfunc: (atom) => plddtColor(atom.b), opacity } };
    }
    if (currentColorMode === "chain") {
      return { cartoon: { colorfunc: (atom) => CHAIN_COLORS[atom.chain] || "#999999", opacity } };
    }
    const fn = buildDomainColorFunc(currentCandidate);
    return { cartoon: { colorfunc: fn, opacity } };
  }

  function applyStyles() {
    if (!viewer || !currentCandidate) return;
    viewer.removeAllShapes();
    viewer.setStyle({}, {}); // clear

    const protSel = { chain: ["A", "B", "C", "D", "E", "F"] };
    if (!paeSelection) {
      viewer.setStyle(protSel, getColorSpec(1.0));
    } else {
      // Dim non-selected regions; highlight PAE-selected residue intervals vividly
      viewer.setStyle(protSel, { cartoon: { color: "#CBD5E1", opacity: 0.22 } });

      const byChain = {};
      for (const iv of [...(paeSelection.aligned || []), ...(paeSelection.scored || [])]) {
        if (!byChain[iv.chain]) byChain[iv.chain] = new Set();
        for (let r = iv.startRes; r <= iv.endRes; r++) byChain[iv.chain].add(r);
      }
      const hiStyle = getColorSpec(1.0);
      for (const [chain, resSet] of Object.entries(byChain)) {
        if (resSet.size > 0) {
          viewer.setStyle({ chain, resi: Array.from(resSet) }, hiStyle);
        }
      }
    }

    const paeOleic = Boolean(paeSelection && paeSelection.includesOleic);
    if (showOleic || paeOleic) {
      viewer.setStyle({ resn: "OLA" }, {
        stick: { radius: 0.16, color: paeOleic ? "#15415C" : "#64748B", opacity: 0.88 },
      });
    }

    if (showApex) {
      const metSel = { chain: ["A", "B", "C", "D", "E", "F"], resi: 1, atom: "CA" };
      viewer.addStyle(metSel, {
        sphere: { radius: 1.5, color: "#C45B47" },
      });
      const model = viewer.getModel();
      if (model) {
        const metAtoms = model.selectedAtoms(metSel);
        for (let i = 0; i < metAtoms.length; i++) {
          for (let j = i + 1; j < metAtoms.length; j++) {
            viewer.addCylinder({
              start: { x: metAtoms[i].x, y: metAtoms[i].y, z: metAtoms[i].z },
              end: { x: metAtoms[j].x, y: metAtoms[j].y, z: metAtoms[j].z },
              radius: 0.22,
              color: "#C45B47",
              dashed: true,
              fromCap: 1,
              toCap: 1,
            });
          }
        }
      }
    }

    viewer.render();
    updateLegend();
  }

  function ensureViewer() {
    const el = document.getElementById("mol3d-canvas");
    if (!el) return null;
    if (!viewer) {
      viewer = window.$3Dmol.createViewer(el, {
        backgroundColor: "white",
        antialias: true,
        disableFog: true,
      });
    }
    return viewer;
  }

  function setupTouchGuard() {
    const guard = document.getElementById("touch-guard");
    const unlockBtn = document.getElementById("btn-touch-unlock");
    const lockBtn = document.getElementById("btn-touch-lock");
    if (!guard || !unlockBtn || !lockBtn) return;

    // Unlocked by default on all devices so drag/touch rotates immediately
    guard.hidden = true;
    lockBtn.hidden = !isCoarsePointer();

    unlockBtn.addEventListener("click", () => {
      guard.hidden = true;
      lockBtn.hidden = false;
    });
    lockBtn.addEventListener("click", () => {
      guard.hidden = false;
      lockBtn.hidden = true;
    });
  }

  async function loadModel(candidate, seedObj, preserveCam) {
    currentCandidate = candidate;
    currentSeed = seedObj;
    const mySeq = ++loadSeq;

    const status = document.getElementById("viewer-status");
    const readout = document.getElementById("atom-readout");
    if (status) {
      status.textContent = `Loading ${candidate.protein_ID} (Rep ${seedObj.rep})…`;
      status.hidden = false;
    }
    if (readout) readout.textContent = "Hover or tap residue for pLDDT";

    try {
      const rawBytes = await gunzipToBytes(seedObj.cif_gz);
      if (mySeq !== loadSeq) return; // superseded by newer click
      const text = new TextDecoder("utf-8").decode(rawBytes);

      const v = ensureViewer();
      if (!v) return;
      const prevView = preserveCam && viewer ? v.getView() : null;
      v.clear();
      v.addModel(text, "cif", { doAssembly: false });

      v.setHoverable(
        { chain: ["A", "B", "C", "D", "E", "F"] },
        true,
        (atom) => {
          if (readout && atom) {
            const chainIdx = "ABCDEF".indexOf(atom.chain) + 1;
            readout.textContent = `Chain ${chainIdx} (${atom.chain}) · ${atom.resn} ${atom.resi} · pLDDT ${atom.b.toFixed(1)}`;
            window.PaeViewer?.highlightFrom3D(atom.chain, Number(atom.resi));
          }
        },
        () => {
          if (readout) readout.textContent = "Hover or tap residue for pLDDT";
          window.PaeViewer?.clearFrom3D();
        }
      );
      v.setClickable(
        { chain: ["A", "B", "C", "D", "E", "F"] },
        true,
        (atom) => {
          if (readout && atom) {
            const chainIdx = "ABCDEF".indexOf(atom.chain) + 1;
            readout.textContent = `Chain ${chainIdx} (${atom.chain}) · ${atom.resn} ${atom.resi} · pLDDT ${atom.b.toFixed(1)}`;
            window.PaeViewer?.highlightFrom3D(atom.chain, Number(atom.resi));
          }
        }
      );

      applyStyles();
      if (preserveCam && prevView) {
        v.setView(prevView);
        v.render();
      } else {
        applyCameraOrientation(currentCamMode);
      }
      v.resize();
      if (spinning) v.spin(getSpinAxis(), 0.6);
    } catch (err) {
      if (mySeq !== loadSeq) return;
      console.error("3Dmol load error:", err);
      if (status) {
        status.textContent = `Failed to load 3D structure (${err.message})`;
        status.hidden = false;
      }
      return;
    }

    if (mySeq === loadSeq && status) status.hidden = true;
  }

  function initControls() {
    setupTouchGuard();

    document.querySelectorAll("[data-cam]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const mode = btn.dataset.cam;
        if (mode === "reset") {
          applyCameraOrientation(currentCamMode);
          return;
        }
        document.querySelectorAll("[data-cam]").forEach((b) => {
          if (b.dataset.cam !== "reset") b.classList.toggle("is-active", b === btn);
        });
        applyCameraOrientation(mode);
      });
    });

    document.querySelectorAll("[data-color]").forEach((btn) => {
      btn.addEventListener("click", () => {
        currentColorMode = btn.dataset.color;
        document.querySelectorAll("[data-color]").forEach((b) => b.classList.toggle("is-active", b === btn));
        applyStyles();
      });
    });

    const oleicBtn = document.getElementById("btn-toggle-oleic");
    if (oleicBtn) {
      oleicBtn.addEventListener("click", () => {
        showOleic = !showOleic;
        oleicBtn.classList.toggle("is-active", showOleic);
        oleicBtn.setAttribute("aria-pressed", String(showOleic));
        applyStyles();
      });
    }

    const apexBtn = document.getElementById("btn-toggle-apex");
    if (apexBtn) {
      apexBtn.addEventListener("click", () => {
        showApex = !showApex;
        apexBtn.classList.toggle("is-active", showApex);
        apexBtn.setAttribute("aria-pressed", String(showApex));
        applyStyles();
      });
    }

    const spinBtn = document.getElementById("btn-toggle-spin");
    if (spinBtn) {
      spinBtn.addEventListener("click", () => {
        spinning = !spinning;
        spinBtn.classList.toggle("is-active", spinning);
        spinBtn.setAttribute("aria-pressed", String(spinning));
        if (viewer) viewer.spin(spinning ? getSpinAxis() : false, 0.6);
      });
    }

    const dlBtn = document.getElementById("btn-download-cif");
    if (dlBtn) {
      dlBtn.addEventListener("click", async () => {
        if (!currentCandidate || !currentSeed) return;
        try {
          const rawBytes = await gunzipToBytes(currentSeed.cif_gz);
          const blob = new Blob([rawBytes], { type: "chemical/x-cif" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `${currentCandidate.protein_ID}_rep${currentSeed.rep}_model_0.cif`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1500);
        } catch (err) {
          alert(`Download failed: ${err.message}`);
        }
      });
    }

    window.addEventListener("resize", () => {
      if (viewer) viewer.resize();
    });
  }

  window.Viewer3D = {
    init: initControls,
    load: loadModel,
    setPaeSelection(sel) {
      paeSelection = sel || null;
      applyStyles();
    },
    setCamera(mode) {
      const btn = document.querySelector(`[data-cam="${mode}"]`);
      if (btn) btn.click();
    },
    getViewState() {
      return {
        view: viewer ? viewer.getView() : null,
        axes: currentSeed ? currentSeed.axes : null,
      };
    },
  };
})();
