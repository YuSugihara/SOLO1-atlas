# SOLO1 Structural Screening Atlas

**Live Atlas:** https://yusugihara.github.io/SOLO1-atlas/  
**Preprint:** [bioRxiv doi:10.64898/2026.12.01.770624](https://doi.org/10.64898/2026.12.01.770624)

[![SOLO1 Structural Screening Atlas demo](assets/demo.gif)](https://yusugihara.github.io/SOLO1-atlas/)

A 100% static, browser-based interactive website (HTML / CSS / JavaScript + WebGL via 3Dmol.js) for GitHub Pages. No server, Python, or installation is required by visitors — it runs directly in laptop and smartphone browsers.

Companion to **[Single-gene immune receptors confer made-to-order plant disease resistance](https://doi.org/10.64898/2026.12.01.770624)** (*bioRxiv*, 2026; The Sainsbury Laboratory) by Juan Martin Azcue, Andres Posbeyikian, AmirAli Toghani, Bing-Jen Chiang, Mark Youles, Daniel Lüdke, Yuxuan Xi, Sophien Kamoun*, and Yu Sugihara*.

## Features

- **Fig. 1B & 1C — Structural Ranking & 3D Explorer:** Interactive ranking of 296 plant CC-NLR-IDs and the *Nb*NRC2a cryo-EM benchmark (`0.70 × ipTM rank + 0.30 × D_APEX rank`), synced with an interactive 3D hexamer viewer (`Top` / `Side` views, pLDDT / Chain / Domain coloring, 50 oleic acid membrane-proxy ligands toggle, Met1 apex toggle, and lossless `.cif` download).
- **All 3 AlphaFold 3 Seeds & Interactive PAE Matrix:** Switch seamlessly across all 3 independent AF3 replicate seeds (`891` models total), compare PAE thumbnails side-by-side, inspect residue-level PAE (Å) and chain-pair ipTM via hover crosshairs, and drag on the PAE matrix to highlight corresponding residues in 3D (decoded directly from the 420×420 PAE PNGs).
- **Fig. S2 & Fig. 2A — NB-ARC Phylogeny & Six Structural Metrics:** Interactive midpoint-rooted maximum-likelihood phylogeny aligned with `D_APEX`, `σ_θ ROT`, `S_PROTO`, `Σ_CONTACTS`, `BSA_INTER-PROTO`, `ipTM`, 3-class *in planta* cell-death screening outcomes, clade quick-zoom (`Pii-2`, `NRC-S`, `SOLO1`, `Pia-2/MIC1`), and WT vs. DV *N. benthamiana* leaf assay images (Fig. S3).
- **Table S1:** Searchable, sortable table of all 297 proteins.

## Deploying on GitHub Pages

1. Create a GitHub repository (or push the contents of this `SOLO1-atlas/` folder as the repository root).
2. In GitHub **Settings → Pages**, choose **Deploy from a branch** (`main` / `(root)`).
3. The included `.nojekyll` file ensures all `assets/` and `data/` files are served directly to desktop and mobile browsers.

## Related Resources

- Preprint: [bioRxiv doi:10.64898/2026.12.01.770624](https://doi.org/10.64898/2026.12.01.770624)
- Analysis code & processed tables: [YuSugihara/SOLO1](https://github.com/YuSugihara/SOLO1)
- Full AlphaFold 3 archive: [Zenodo doi:10.5281/zenodo.24540207](https://doi.org/10.5281/zenodo.24540207)
