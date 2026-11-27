/* Interactive sortable & filterable Table S1 */
(function () {
  "use strict";

  let allCandidates = [];
  let selectedId = null;
  let sortCol = "rank";
  let sortAsc = true;
  let onSelectCb = null;

  const COLUMNS = [
    { key: "rank", label: "Rank", num: true },
    { key: "protein_ID", label: "Protein ID", num: false },
    { key: "species", label: "Species", num: false },
    { key: "plant_order", label: "Order", num: false },
    { key: "clade_disp", label: "Clade", num: false },
    { key: "integrated_domain", label: "Integrated domain", num: false },
    { key: "ipr_disp", label: "InterPro", num: false },
    { key: "bifrost_disp", label: "Bifrost", num: false },
    { key: "ipTM", label: "ipTM", num: true },
    { key: "D_APEX", label: "D_APEX (Å)", num: true },
    { key: "SD_THETA_ROT", label: "σ_θ ROT (°)", num: true },
    { key: "S_PROTO", label: "S_PROTO (Å)", num: true },
    { key: "Sum_CONTACTS", label: "Σ_CONTACTS", num: true },
    { key: "BSA_INT_PROTO", label: "BSA (Å²)", num: true },
    { key: "screening_class", label: "Screen", num: false },
  ];

  function getVal(c, key) {
    if (key === "clade_disp") {
      if (c.is_reference) return "Benchmark";
      if (c.is_solo1) return "SOLO1";
      return c.sensor_clade || "—";
    }
    if (key === "ipr_disp") {
      return c.iprs && c.iprs.length ? c.iprs.join(", ") : "—";
    }
    if (key === "bifrost_disp") {
      if (!c.bifrost || !c.bifrost.length) return "—";
      return c.bifrost.length === 1 ? "Bifrost" : `Bifrost (${c.bifrost.length})`;
    }
    if (key in c.metrics) return c.metrics[key];
    return c[key] ?? "";
  }

  function passesFilters(c) {
    const fc = document.getElementById("tbl-filter-clade")?.value || "all";
    const fo = document.getElementById("tbl-filter-order")?.value || "all";
    const fcd = document.getElementById("tbl-filter-cd")?.value || "all";

    if (fc !== "all") {
      if (fc === "SOLO1" && !c.is_solo1) return false;
      else if (fc === "Benchmark" && !c.is_reference) return false;
      else if (fc === "Unassigned" && (c.is_solo1 || c.is_reference || c.sensor_clade)) return false;
      else if (["Pii-2", "NRC-S", "Pia-2/MIC1"].includes(fc) && c.sensor_clade !== fc) return false;
    }

    if (fo !== "all" && c.plant_order_group !== fo) return false;

    if (fcd !== "all") {
      if (fcd === "screened" && !c.screening_class) return false;
      else if (fcd !== "screened" && c.screening_class !== fcd) return false;
    }
    return true;
  }

  let lastVisibleIds = [];

  function esc(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function render() {
    const host = document.getElementById("table-container");
    if (!host) return;

    const filtered = allCandidates.filter(passesFilters);
    filtered.sort((a, b) => {
      const va = getVal(a, sortCol);
      const vb = getVal(b, sortCol);
      let cmp;
      if (typeof va === "number" && typeof vb === "number") {
        cmp = va - vb;
      } else {
        cmp = String(va).localeCompare(String(vb));
      }
      return sortAsc ? cmp : -cmp;
    });
    lastVisibleIds = filtered.map((c) => c.id);

    const ths = COLUMNS.map((col) => {
      const arrow = sortCol === col.key ? (sortAsc ? " ▲" : " ▼") : "";
      const ariaSort = sortCol === col.key ? (sortAsc ? "ascending" : "descending") : "none";
      return `<th class="${col.num ? "num" : ""}" data-col="${col.key}" tabindex="0" role="button" aria-sort="${ariaSort}">${col.label}${arrow}</th>`;
    }).join("");

    const rows =
      filtered.length === 0
        ? `<tr class="tbl-empty"><td colspan="15">No matching candidates for the current filters.</td></tr>`
        : filtered
            .map((c) => {
              const sel = c.id === selectedId ? " is-selected" : "";
              const aliasTxt = c.alias && c.alias !== c.protein_ID ? ` <strong>(${esc(c.alias)})</strong>` : "";
              const cladeTxt = esc(getVal(c, "clade_disp"));
              const sc = esc(c.screening_class || "—");
              const iprCell =
                c.iprs && c.iprs.length
                  ? `<span class="tbl-chips">${c.iprs
                      .map(
                        (ipr) =>
                          `<a class="tbl-ext-link db-chip db-chip-ipr" href="https://www.ebi.ac.uk/interpro/entry/InterPro/${encodeURIComponent(ipr)}/" target="_blank" rel="noopener">${esc(ipr)} ↗</a>`
                      )
                      .join("")}</span>`
                  : "—";
              const bifs = c.bifrost || [];
              const bifCell =
                bifs.length === 1
                  ? `<a class="tbl-ext-link db-chip db-chip-bifrost" href="https://amiralito.github.io/bifrost/#/id/${encodeURIComponent(bifs[0].id)}" target="_blank" rel="noopener" title="Open in Bifrost (${esc(bifs[0].label)})">Bifrost ↗</a>`
                  : bifs.length > 1
                    ? `<span class="tbl-chips">${bifs
                        .map(
                          (b, i) =>
                            `<a class="tbl-ext-link db-chip db-chip-bifrost" href="https://amiralito.github.io/bifrost/#/id/${encodeURIComponent(b.id)}" target="_blank" rel="noopener" title="Open in Bifrost (${esc(b.label)})">Bifrost #${i + 1} ↗</a>`
                        )
                        .join("")}</span>`
                    : "—";
              return `<tr class="${sel}" data-id="${esc(c.id)}" tabindex="0">
                <td class="num">${c.rank}</td>
                <td><code>${esc(c.protein_ID)}</code>${aliasTxt}</td>
                <td><em>${esc(c.species)}</em></td>
                <td>${esc(c.plant_order)}</td>
                <td>${cladeTxt}</td>
                <td class="td-domain"><div class="td-domain-text">${esc(c.integrated_domain)}</div></td>
                <td>${iprCell}</td>
                <td>${bifCell}</td>
                <td class="num">${c.metrics.ipTM.toFixed(3)}</td>
                <td class="num">${c.metrics.D_APEX.toFixed(2)}</td>
                <td class="num">${c.metrics.SD_THETA_ROT.toFixed(2)}</td>
                <td class="num">${c.metrics.S_PROTO.toFixed(3)}</td>
                <td class="num">${c.metrics.Sum_CONTACTS.toFixed(1)}</td>
                <td class="num">${c.metrics.BSA_INT_PROTO.toFixed(1)}</td>
                <td>${sc}</td>
              </tr>`;
            })
            .join("");

    host.innerHTML = `<table class="s1-table"><thead><tr>${ths}</tr></thead><tbody>${rows}</tbody></table>`;

    host.querySelectorAll("th[data-col]").forEach((th) => {
      const toggleSort = () => {
        const col = th.dataset.col;
        if (sortCol === col) sortAsc = !sortAsc;
        else {
          sortCol = col;
          sortAsc = col !== "ipTM" && col !== "Sum_CONTACTS" && col !== "BSA_INT_PROTO";
        }
        render();
      };
      th.addEventListener("click", toggleSort);
      th.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          toggleSort();
        }
      });
    });

    host.querySelectorAll("a.tbl-ext-link").forEach((a) => {
      a.addEventListener("click", (e) => e.stopPropagation());
    });

    host.querySelectorAll("tbody tr[data-id]").forEach((tr) => {
      tr.addEventListener("click", () => {
        if (onSelectCb) onSelectCb(tr.dataset.id);
      });
      tr.addEventListener("keydown", (e) => {
        if (e.target.closest("a.tbl-ext-link")) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          if (onSelectCb) onSelectCb(tr.dataset.id);
        }
      });
    });
  }

  function init(candidates, onSelect) {
    allCandidates = candidates;
    onSelectCb = onSelect;
    ["tbl-filter-clade", "tbl-filter-order", "tbl-filter-cd"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener("change", render);
    });
    render();
  }

  function setSelected(id) {
    selectedId = id;
    const host = document.getElementById("table-container");
    if (!host) return;
    let activeTr = null;
    host.querySelectorAll("tbody tr[data-id]").forEach((tr) => {
      const match = tr.dataset.id === id;
      tr.classList.toggle("is-selected", match);
      if (match) activeTr = tr;
    });
    const pane = document.getElementById("pane-table");
    if (activeTr && pane && !pane.hidden) {
      activeTr.scrollIntoView({ block: "nearest" });
    }
  }

  window.TableS1 = { init, setSelected, render, getOrderIds: () => lastVisibleIds };
})();
