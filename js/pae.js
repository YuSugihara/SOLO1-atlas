/* Interactive AF3-Server-style PAE viewer + all 3 seeds selector */
(function () {
  "use strict";

  const PAE_SIZE = 420;
  const PAE_VMAX = 31.0;
  const PAE_STOPS_HEX = ["#087f3a", "#2fa24f", "#74c476", "#c7e9c0", "#f7fcf5"];
  const CHAINS = ["A", "B", "C", "D", "E", "F"];
  const DEFAULT_READOUT = "Hover or drag PAE to inspect / highlight 3D";

  // Build exact 255-level RGB LUT matching build_dataset.py
  const LUT = (() => {
    const stops = PAE_STOPS_HEX.map((h) => [
      parseInt(h.slice(1, 3), 16),
      parseInt(h.slice(3, 5), 16),
      parseInt(h.slice(5, 7), 16),
    ]);
    const out = new Array(255);
    for (let i = 0; i < 255; i++) {
      const t = i / 254.0;
      const seg = Math.min(3, Math.floor(t * 4));
      const u = t * 4 - seg;
      out[i] = [
        Math.round(stops[seg][0] * (1 - u) + stops[seg + 1][0] * u),
        Math.round(stops[seg][1] * (1 - u) + stops[seg + 1][1] * u),
        Math.round(stops[seg][2] * (1 - u) + stops[seg + 1][2] * u),
      ];
    }
    return out;
  })();

  let currentCandidate = null;
  let currentRep = 1;
  let onSeedChangeCb = null;
  let onPaeSelectCb = null;

  let pixelBuffer = null; // Uint8ClampedArray (420*420*4)
  const offCanvas = document.createElement("canvas");
  offCanvas.width = PAE_SIZE;
  offCanvas.height = PAE_SIZE;
  const offCtx = offCanvas.getContext("2d", { willReadFrequently: true });

  let activeBox = null; // { fxMin, fxMax, fyMin, fyMax }
  let isHoveringPae = false;
  let dragState = null;

  function syncPixelBuffer() {
    const img = document.getElementById("pae-img");
    if (!img || !img.complete || img.naturalWidth === 0) return;
    offCtx.clearRect(0, 0, PAE_SIZE, PAE_SIZE);
    offCtx.drawImage(img, 0, 0, PAE_SIZE, PAE_SIZE);
    pixelBuffer = offCtx.getImageData(0, 0, PAE_SIZE, PAE_SIZE).data;
    if (activeBox) {
      applyBoxSelection(activeBox, true);
    }
  }

  function decodePaeAtPixel(px, py) {
    if (!pixelBuffer) return null;
    const clamp = (v) => Math.min(PAE_SIZE - 1, Math.max(0, v));
    const sample = (x, y) => {
      const off = (clamp(y) * PAE_SIZE + clamp(x)) * 4;
      return [pixelBuffer[off], pixelBuffer[off + 1], pixelBuffer[off + 2]];
    };

    let [r, g, b] = sample(px, py);
    // Avoid 1px #222222 chain separator lines by stepping 1px off the border
    if (r < 55 && g < 55 && b < 55) {
      const candidates = [
        sample(px + 1, py + 1),
        sample(px - 1, py - 1),
        sample(px + 1, py),
        sample(px, py + 1),
      ];
      for (const c of candidates) {
        if (!(c[0] < 55 && c[1] < 55 && c[2] < 55)) {
          [r, g, b] = c;
          break;
        }
      }
    }

    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < 255; i++) {
      const dr = r - LUT[i][0];
      const dg = g - LUT[i][1];
      const db = b - LUT[i][2];
      const d = dr * dr + dg * dg + db * db;
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return (bestIdx / 254.0) * PAE_VMAX;
  }

  function meanPaeInBox(box) {
    if (!pixelBuffer) return null;
    const x0 = Math.floor(box.fxMin * PAE_SIZE);
    const x1 = Math.min(PAE_SIZE - 1, Math.ceil(box.fxMax * PAE_SIZE));
    const y0 = Math.floor(box.fyMin * PAE_SIZE);
    const y1 = Math.min(PAE_SIZE - 1, Math.ceil(box.fyMax * PAE_SIZE));
    const stepX = Math.max(1, Math.floor((x1 - x0) / 24));
    const stepY = Math.max(1, Math.floor((y1 - y0) / 24));
    let sum = 0;
    let cnt = 0;
    for (let py = y0; py <= y1; py += stepY) {
      for (let px = x0; px <= x1; px += stepX) {
        const val = decodePaeAtPixel(px, py);
        if (val !== null) {
          sum += val;
          cnt++;
        }
      }
    }
    return cnt ? sum / cnt : null;
  }

  function tokenToBlock(tok, tb) {
    for (let i = 0; i < 6; i++) {
      if (tok < tb[i]) return i;
    }
    return 6;
  }

  function fracToTokenInfo(f, tb) {
    const total = tb[6];
    const tok = Math.min(total - 1, Math.max(0, Math.floor(f * total)));
    const blockIdx = tokenToBlock(tok, tb);
    if (blockIdx < 6) {
      const start = blockIdx === 0 ? 0 : tb[blockIdx - 1];
      return {
        tok,
        blockIdx,
        chainNum: blockIdx + 1,
        chainLetter: CHAINS[blockIdx],
        resi: tok - start + 1,
        isLigand: false,
      };
    }
    return {
      tok,
      blockIdx: 6,
      chainNum: null,
      chainLetter: null,
      resi: null,
      isLigand: true,
    };
  }

  function tokenSpanToIntervals(tok0, tok1, tb) {
    const intervals = [];
    let includesOleic = false;
    let prev = 0;
    for (let i = 0; i < 6; i++) {
      const cStart = prev;
      const cEnd = tb[i] - 1;
      const lo = Math.max(tok0, cStart);
      const hi = Math.min(tok1, cEnd);
      if (lo <= hi) {
        intervals.push({
          chain: CHAINS[i],
          chainNum: i + 1,
          startRes: lo - cStart + 1,
          endRes: hi - cStart + 1,
        });
      }
      prev = tb[i];
    }
    if (tok1 >= tb[5]) includesOleic = true;
    return { intervals, includesOleic };
  }

  function formatIntervals(span) {
    const parts = span.intervals.map((iv) => `Ch${iv.chainNum}:${iv.startRes}-${iv.endRes}`);
    if (span.includesOleic) parts.push("OLA");
    return parts.join(", ");
  }

  function blockRangePct(idx, tb) {
    const total = tb[6];
    const start = idx === 0 ? 0 : tb[idx - 1];
    const end = idx < 6 ? tb[idx] : total;
    return {
      startPct: (start / total) * 100,
      sizePct: ((end - start) / total) * 100,
    };
  }

  function renderTopHeaders(seedObj) {
    const hdr = document.getElementById("pae-top-headers");
    if (!hdr || !seedObj || !seedObj.token_bounds) return;
    const tb = seedObj.token_bounds;
    const total = tb[6];
    let html = "";
    let prev = 0;
    for (let i = 0; i < 6; i++) {
      const mid = ((prev + tb[i]) / 2 / total) * 100;
      html += `<span class="pae-hdr-lbl" style="left:${mid.toFixed(2)}%">${i + 1}</span>`;
      prev = tb[i];
    }
    if (tb[5] < total) {
      const midLig = ((tb[5] + total) / 2 / total) * 100;
      html += `<span class="pae-hdr-lbl" style="left:${midLig.toFixed(2)}%">oleic acids</span>`;
    }
    hdr.innerHTML = html;
  }

  function applyBoxSelection(box, silent3D) {
    if (!currentCandidate) return;
    const seedObj = currentCandidate.seeds[currentRep - 1];
    if (!seedObj || !seedObj.token_bounds) return;
    const tb = seedObj.token_bounds;
    const total = tb[6];

    activeBox = box;
    const selBoxEl = document.getElementById("pae-select-box");
    const selBar = document.getElementById("pae-sel-bar");
    const selSum = document.getElementById("pae-sel-summary");

    if (selBoxEl) {
      selBoxEl.style.left = `${(box.fxMin * 100).toFixed(2)}%`;
      selBoxEl.style.top = `${(box.fyMin * 100).toFixed(2)}%`;
      selBoxEl.style.width = `${((box.fxMax - box.fxMin) * 100).toFixed(2)}%`;
      selBoxEl.style.height = `${((box.fyMax - box.fyMin) * 100).toFixed(2)}%`;
      selBoxEl.hidden = false;
    }

    const tokX0 = Math.min(total - 1, Math.max(0, Math.floor(box.fxMin * total)));
    const tokX1 = Math.min(total - 1, Math.max(tokX0, Math.floor(box.fxMax * total)));
    const tokY0 = Math.min(total - 1, Math.max(0, Math.floor(box.fyMin * total)));
    const tokY1 = Math.min(total - 1, Math.max(tokY0, Math.floor(box.fyMax * total)));

    const aligned = tokenSpanToIntervals(tokY0, tokY1, tb);
    const scored = tokenSpanToIntervals(tokX0, tokX1, tb);
    const meanPae = meanPaeInBox(box);
    const meanTxt = meanPae !== null ? ` · Mean PAE ${meanPae.toFixed(1)} Å` : "";

    if (selSum) {
      selSum.textContent = `${formatIntervals(aligned)} × ${formatIntervals(scored)}${meanTxt}`;
    }
    if (selBar) selBar.hidden = false;

    if (!silent3D && onPaeSelectCb) {
      onPaeSelectCb({
        aligned: aligned.intervals,
        scored: scored.intervals,
        includesOleic: aligned.includesOleic || scored.includesOleic,
        box,
      });
    }
  }

  function clearSelection(silent3D) {
    activeBox = null;
    const selBoxEl = document.getElementById("pae-select-box");
    const selBar = document.getElementById("pae-sel-bar");
    if (selBoxEl) selBoxEl.hidden = true;
    if (selBar) selBar.hidden = true;
    if (!silent3D && onPaeSelectCb) {
      onPaeSelectCb(null);
    }
  }

  function updateHoverReadout(fx, fy) {
    if (!currentCandidate) return;
    const seedObj = currentCandidate.seeds[currentRep - 1];
    if (!seedObj || !seedObj.token_bounds) return;

    const tb = seedObj.token_bounds;
    const box = document.getElementById("pae-hover-box");
    const cxEl = document.getElementById("pae-cross-x");
    const cyEl = document.getElementById("pae-cross-y");
    const readout = document.getElementById("pae-readout");

    const infoY = fracToTokenInfo(fy, tb);
    const infoX = fracToTokenInfo(fx, tb);

    if (cxEl) {
      cxEl.style.left = `${(fx * 100).toFixed(2)}%`;
      cxEl.hidden = false;
    }
    if (cyEl) {
      cyEl.style.top = `${(fy * 100).toFixed(2)}%`;
      cyEl.hidden = false;
    }
    if (box) {
      const rx = blockRangePct(infoX.blockIdx, tb);
      const ry = blockRangePct(infoY.blockIdx, tb);
      box.style.left = `${rx.startPct}%`;
      box.style.top = `${ry.startPct}%`;
      box.style.width = `${rx.sizePct}%`;
      box.style.height = `${ry.sizePct}%`;
      box.hidden = false;
    }

    const px = Math.floor(fx * PAE_SIZE);
    const py = Math.floor(fy * PAE_SIZE);
    const paeVal = decodePaeAtPixel(px, py);
    const paeTxt = paeVal !== null ? `PAE ≈ ${paeVal.toFixed(1)} Å` : "";

    if (readout) {
      if (!infoY.isLigand && !infoX.isLigand) {
        const pairIptm = seedObj.chain_pair_iptm[infoY.blockIdx][infoX.blockIdx];
        readout.textContent = `Ch${infoY.chainNum}:${infoY.resi} ↔ Ch${infoX.chainNum}:${infoX.resi} · ${paeTxt} · ipTM ${pairIptm.toFixed(2)}`;
      } else if (infoY.isLigand && infoX.isLigand) {
        readout.textContent = `Oleic acids ↔ Oleic acids · ${paeTxt}`;
      } else {
        const prot = infoY.isLigand ? infoX : infoY;
        readout.textContent = `Ch${prot.chainNum}:${prot.resi} ↔ Oleic acids · ${paeTxt}`;
      }
    }
  }

  function hideHoverGuides() {
    const box = document.getElementById("pae-hover-box");
    const cxEl = document.getElementById("pae-cross-x");
    const cyEl = document.getElementById("pae-cross-y");
    const readout = document.getElementById("pae-readout");
    if (box) box.hidden = true;
    if (cxEl) cxEl.hidden = true;
    if (cyEl) cyEl.hidden = true;
    if (readout) readout.textContent = DEFAULT_READOUT;
  }

  function setupPaePointer() {
    const wrap = document.getElementById("pae-wrap");
    const img = document.getElementById("pae-img");
    const clearBtn = document.getElementById("btn-clear-pae-sel");
    if (!wrap) return;

    if (img) {
      img.addEventListener("load", syncPixelBuffer);
      if (img.complete && img.naturalWidth > 0) syncPixelBuffer();
    }
    if (clearBtn) {
      clearBtn.addEventListener("click", () => clearSelection(false));
    }

    const getFrac = (e) => {
      const rect = wrap.getBoundingClientRect();
      return {
        fx: Math.min(0.9999, Math.max(0, (e.clientX - rect.left) / rect.width)),
        fy: Math.min(0.9999, Math.max(0, (e.clientY - rect.top) / rect.height)),
        pxW: rect.width,
        pxH: rect.height,
      };
    };

    wrap.addEventListener("pointerdown", (e) => {
      if (e.button !== undefined && e.button !== 0 && e.pointerType === "mouse") return;
      wrap.setPointerCapture?.(e.pointerId);
      const { fx, fy } = getFrac(e);
      dragState = { fx0: fx, fy0: fy, clientX0: e.clientX, clientY0: e.clientY };
      isHoveringPae = true;
    });

    wrap.addEventListener("pointermove", (e) => {
      const { fx, fy } = getFrac(e);
      isHoveringPae = true;
      const gx = document.getElementById("pae-3d-x");
      const gy = document.getElementById("pae-3d-y");
      if (gx) gx.hidden = true;
      if (gy) gy.hidden = true;
      updateHoverReadout(fx, fy);
      if (dragState) {
        const selBoxEl = document.getElementById("pae-select-box");
        const fxMin = Math.min(dragState.fx0, fx);
        const fxMax = Math.max(dragState.fx0, fx);
        const fyMin = Math.min(dragState.fy0, fy);
        const fyMax = Math.max(dragState.fy0, fy);
        if (selBoxEl) {
          selBoxEl.style.left = `${(fxMin * 100).toFixed(2)}%`;
          selBoxEl.style.top = `${(fyMin * 100).toFixed(2)}%`;
          selBoxEl.style.width = `${((fxMax - fxMin) * 100).toFixed(2)}%`;
          selBoxEl.style.height = `${((fyMax - fyMin) * 100).toFixed(2)}%`;
          selBoxEl.hidden = false;
        }
      }
    });

    const endDrag = (e) => {
      if (!dragState) return;
      const { fx, fy } = getFrac(e);
      const dx = Math.abs(e.clientX - dragState.clientX0);
      const dy = Math.abs(e.clientY - dragState.clientY0);
      const fxMin = Math.min(dragState.fx0, fx);
      const fxMax = Math.max(dragState.fx0, fx);
      const fyMin = Math.min(dragState.fy0, fy);
      const fyMax = Math.max(dragState.fy0, fy);
      dragState = null;

      if (dx < 5 && dy < 5) {
        if (activeBox) clearSelection(false);
        updateHoverReadout(fx, fy);
      } else {
        applyBoxSelection({ fxMin, fxMax, fyMin, fyMax }, false);
      }
    };

    wrap.addEventListener("pointerup", endDrag);
    wrap.addEventListener("pointercancel", () => { dragState = null; });
    wrap.addEventListener("dblclick", () => clearSelection(false));
    wrap.addEventListener("pointerleave", () => {
      isHoveringPae = false;
      if (!dragState) hideHoverGuides();
    });
  }

  function highlightFrom3D(chainLetter, resi) {
    if (!currentCandidate) return;
    const seedObj = currentCandidate.seeds[currentRep - 1];
    if (!seedObj || !seedObj.token_bounds) return;
    const idx = CHAINS.indexOf(chainLetter);
    if (idx < 0) return;

    const tb = seedObj.token_bounds;
    const cStart = idx === 0 ? 0 : tb[idx - 1];
    const cEnd = tb[idx];
    const tok = Math.min(cEnd - 1, cStart + Math.max(0, resi - 1));
    const f = (tok + 0.5) / tb[6];
    const pct = `${(f * 100).toFixed(2)}%`;

    const gx = document.getElementById("pae-3d-x");
    const gy = document.getElementById("pae-3d-y");
    if (gx) { gx.style.left = pct; gx.hidden = false; }
    if (gy) { gy.style.top = pct; gy.hidden = false; }

    if (!isHoveringPae) {
      const px = Math.floor(f * PAE_SIZE);
      const selfPae = decodePaeAtPixel(px, px);
      const readout = document.getElementById("pae-readout");
      if (readout) {
        const paeTxt = selfPae !== null ? ` · self PAE ≈ ${selfPae.toFixed(1)} Å` : "";
        readout.textContent = `3D → PAE: Ch${idx + 1} (${chainLetter}) res ${resi}${paeTxt}`;
      }
    }
  }

  function clearFrom3D() {
    const gx = document.getElementById("pae-3d-x");
    const gy = document.getElementById("pae-3d-y");
    if (gx) gx.hidden = true;
    if (gy) gy.hidden = true;
    if (!isHoveringPae) {
      const readout = document.getElementById("pae-readout");
      if (readout) readout.textContent = DEFAULT_READOUT;
    }
  }

  function render(candidate, rep, callbacks) {
    const sameProtein = currentCandidate && currentCandidate.id === candidate.id;
    currentCandidate = candidate;
    currentRep = rep;
    onSeedChangeCb = typeof callbacks === "function" ? callbacks : callbacks?.onSeedChange;
    onPaeSelectCb = typeof callbacks === "object" ? callbacks?.onPaeSelect : null;

    if (!sameProtein) {
      clearSelection(true);
    }
    clearFrom3D();
    hideHoverGuides();

    const tabsEl = document.getElementById("seed-tabs");
    const thumbsEl = document.getElementById("seed-thumbs");
    const paeImg = document.getElementById("pae-img");
    const paeSub = document.getElementById("ins-pae-sub");

    const activeSeed = candidate.seeds[rep - 1];
    pixelBuffer = null;
    if (paeImg) {
      paeImg.src = activeSeed.pae_png;
      paeImg.alt = `${candidate.protein_ID} Rep ${rep} (seed ${activeSeed.seed}) PAE matrix`;
    }
    if (paeSub) {
      paeSub.textContent = `Rep ${rep} · seed ${activeSeed.seed} · ipTM ${activeSeed.iptm.toFixed(2)} · pTM ${activeSeed.ptm.toFixed(2)}`;
    }
    renderTopHeaders(activeSeed);

    if (tabsEl) {
      tabsEl.innerHTML = candidate.seeds
        .map((s) => {
          const active = s.rep === rep ? " is-active" : "";
          return `
            <button type="button" class="seed-tab${active}" data-rep="${s.rep}" role="tab" aria-selected="${s.rep === rep}" title="Replicate ${s.rep} (AF3 random seed: ${s.seed})">
              <div class="seed-tab-top">
                <span>Rep ${s.rep}</span>
                <span>ipTM ${s.iptm.toFixed(2)}</span>
              </div>
              <div class="seed-tab-sub">pTM ${s.ptm.toFixed(2)}${s.has_clash ? " · clash" : ""}</div>
            </button>`;
        })
        .join("");

      tabsEl.querySelectorAll(".seed-tab").forEach((btn) => {
        btn.addEventListener("click", () => {
          const r = Number(btn.dataset.rep);
          if (onSeedChangeCb) onSeedChangeCb(r);
        });
      });
    }

    if (thumbsEl) {
      thumbsEl.innerHTML = candidate.seeds
        .map((s) => {
          const active = s.rep === rep ? " is-active" : "";
          const clash = s.has_clash ? " · clash" : "";
          return `
            <button type="button" class="seed-thumb${active}" data-rep="${s.rep}">
              <img src="${s.pae_png}" alt="Rep ${s.rep} PAE thumbnail" loading="lazy">
              <div class="seed-thumb-cap">Rep ${s.rep} · ipTM ${s.iptm.toFixed(2)}${clash}</div>
            </button>`;
        })
        .join("");

      thumbsEl.querySelectorAll(".seed-thumb").forEach((btn) => {
        btn.addEventListener("click", () => {
          const r = Number(btn.dataset.rep);
          if (onSeedChangeCb) onSeedChangeCb(r);
        });
      });
    }
  }

  window.PaeViewer = {
    init: setupPaePointer,
    render,
    highlightFrom3D,
    clearFrom3D,
    clearSelection: () => clearSelection(false),
  };
})();
