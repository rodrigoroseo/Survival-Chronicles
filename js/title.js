import "./ui-frame.js";

/* ==========================================================
   SURVIVAL CHRONICLES — Tela de título (comportamento visual)
   - Escala da interface conforme a janela
   - Ajuste de largura do logotipo
   - Molduras texturizadas (SVG gerado) para botões e painéis
   Sem lógica de jogo por enquanto.
   ========================================================== */

(function () {
  "use strict";

  const REF_W = 1672;
  const REF_H = 820;
  const root = document.documentElement;
  const narrowLayout = window.matchMedia("(max-width: 700px) and (orientation: portrait)");

  /* ---------- Escala da interface (fundo sempre ocupa a janela toda) ---------- */
  function getScale() {
    if (narrowLayout.matches) return Math.min(document.documentElement.clientWidth / 520, 1);
    return Math.min(window.innerWidth / REF_W, window.innerHeight / REF_H);
  }
  function applyScale() {
    const scale = getScale();
    const extra = narrowLayout.matches ? 0 : Math.min(121, Math.max(0, window.innerHeight / scale - REF_H));
    root.style.setProperty("--s", scale.toFixed(4));
    root.style.setProperty("--extra-height", extra.toFixed(2) + "px");
  }

  /* ---------- Logotipo: cada linha na largura do concept ---------- */
  function fitLogo() {
    if (document.getElementById("title-screen").hidden) return;
    const s = getScale() || 1;
    document.querySelectorAll("[data-fit]").forEach((el) => {
      const target = parseFloat(el.dataset.fit);
      el.style.transform = "none";
      const natural = el.getBoundingClientRect().width / s;
      if (natural > 0) el.style.transform = "scaleX(" + (target / natural).toFixed(4) + ")";
    });
  }

  /* ---------- Molduras texturizadas ---------- */
  const PALETTES = {
    dark:  { fill: ["#221718", "#130c0d"], stroke: "#8a766d", inner: "rgba(138,118,109,0.38)", cut: 9,  sw: 1.5, nibs: true,
             speck: [205, 175, 155], speckOp: 0.1, blot: [0, 0, 0], blotOp: 0.6 },
    red:   { fill: ["#7e1b1e", "#4a0a0d"], stroke: "#ff4538", inner: "rgba(255,135,115,0.55)", cut: 9,  sw: 2.1, nibs: true,
             speck: [255, 130, 105], speckOp: 0.1, blot: [22, 0, 2], blotOp: 0.65, light: [200, 55, 48], lightOp: 0.1 },
    panel: { fill: ["#181112", "#0d090a"], stroke: "#7d6b63", inner: "rgba(125,107,99,0.3)", cut: 12, sw: 1.4, nibs: true,
             speck: [190, 160, 140], speckOp: 0.07, blot: [0, 0, 0], blotOp: 0.55 },
    join:  { fill: ["#701d1e", "#3a0c0e"], stroke: "#e5463f", inner: "rgba(255,140,120,0.45)", cut: 5,  sw: 1.6, nibs: false,
             speck: [255, 150, 125], speckOp: 0.1, blot: [20, 0, 0], blotOp: 0.55 },
  };

  const { notched, panelSVG } = window.SCUIFrame;

  function matrix(rgb, alphaRow) {
    const r = (rgb[0] / 255).toFixed(3), g = (rgb[1] / 255).toFixed(3), b = (rgb[2] / 255).toFixed(3);
    return "0 0 0 0 " + r + " 0 0 0 0 " + g + " 0 0 0 0 " + b + " " + alphaRow;
  }

  function frameSVG(kind, w, h, seed) {
    if (kind === "bar") {
      return (
        '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '">' +
        '<defs>' +
        '<linearGradient id="f" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#1d1213" stop-opacity="0.95"/><stop offset="0.7" stop-color="#0f0809" stop-opacity="0.6"/><stop offset="1" stop-color="#0f0809" stop-opacity="0"/></linearGradient>' +
        '<linearGradient id="s" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#a38870"/><stop offset="0.75" stop-color="#a38870" stop-opacity="0.7"/><stop offset="1" stop-color="#7d6b63" stop-opacity="0"/></linearGradient>' +
        '<filter id="wear"><feTurbulence type="fractalNoise" baseFrequency="0.1" numOctaves="2" seed="' + seed + '" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 7 0 0 0 -1.6" result="m"/><feComposite in="SourceGraphic" in2="m" operator="in"/></filter>' +
        '<filter id="blot"><feTurbulence type="fractalNoise" baseFrequency="0.02 0.05" numOctaves="3" seed="' + seed + '"/><feColorMatrix type="matrix" values="' + matrix([0, 0, 0], "0 4 0 0 -1.9") + '"/></filter>' +
        '</defs>' +
        '<rect width="' + w + '" height="' + h + '" fill="url(#f)"/>' +
        '<rect width="' + w + '" height="' + h + '" fill="#000" filter="url(#blot)" opacity="0.5"/>' +
        '<g filter="url(#wear)" stroke="url(#s)" stroke-width="1.5" fill="none"><path d="M0 1H' + w + '"/><path d="M0 ' + (h - 1) + 'H' + w + '"/></g>' +
        '</svg>'
      );
    }

    const p = PALETTES[kind];
    const a = 3;
    const P = notched(w, h, p.cut, a);
    const I = notched(w, h, Math.max(2, p.cut - 3), a + 4);
    const mid = h / 2;
    const nibs = p.nibs
      ? "M" + a + " " + (mid - 6) + "H" + (a - 3) + "V" + (mid + 6) + "H" + a +
        "M" + (w - a) + " " + (mid - 6) + "H" + (w - a + 3) + "V" + (mid + 6) + "H" + (w - a)
      : "";

    return (
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + " " + h + '">' +
      "<defs>" +
      '<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + p.fill[0] + '"/><stop offset="1" stop-color="' + p.fill[1] + '"/></linearGradient>' +
      '<clipPath id="c"><path d="' + P + '"/></clipPath>' +
      '<filter id="wear" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.11" numOctaves="2" seed="' + seed + '" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 7 0 0 0 -1.7" result="m"/><feComposite in="SourceGraphic" in2="m" operator="in"/></filter>' +
      '<filter id="speck" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.32" numOctaves="2" seed="' + (seed + 3) + '"/><feColorMatrix type="matrix" values="' + matrix(p.speck, "8 0 0 0 -4.6") + '"/></filter>' +
      '<filter id="blot" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.016 0.035" numOctaves="3" seed="' + (seed + 7) + '"/><feColorMatrix type="matrix" values="' + matrix(p.blot, "0 4 0 0 -1.85") + '"/></filter>' +
      (p.light
        ? '<filter id="lite" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.05 0.09" numOctaves="3" seed="' + (seed + 11) + '"/><feColorMatrix type="matrix" values="' + matrix(p.light, "0 5 0 0 -2.6") + '"/></filter>'
        : "") +
      "</defs>" +
      '<path d="' + P + '" fill="url(#g)"/>' +
      '<g clip-path="url(#c)">' +
      (p.light ? '<rect width="' + w + '" height="' + h + '" fill="#000" filter="url(#lite)" opacity="' + p.lightOp + '"/>' : "") +
      '<rect width="' + w + '" height="' + h + '" fill="#000" filter="url(#blot)" opacity="' + p.blotOp + '"/>' +
      '<rect width="' + w + '" height="' + h + '" fill="#000" filter="url(#speck)" opacity="' + p.speckOp + '"/>' +
      "</g>" +
      '<path d="' + I + '" fill="none" stroke="' + p.inner + '" stroke-width="1" filter="url(#wear)"/>' +
      '<path d="' + P + nibs + '" fill="none" stroke="' + p.stroke + '" stroke-width="' + p.sw + '" stroke-linejoin="round" filter="url(#wear)"/>' +
      "</svg>"
    );
  }

  /* Botões do menu: moldura e cor de base sob a textura extraída do concept. */
  function buttonSVG(kind, w, h, seed) {
    const red = kind === "red";
    const a = 2.5, c = 6, mid = h / 2;
    const P = notched(w, h, c, a);
    const ticks = "M" + a + " " + mid + "H" + (a + 7) + "M" + (w - a) + " " + mid + "H" + (w - a - 7);
    const stroke = red ? "#ff624f" : "#837064";
    const sw = red ? 1.6 : 1.4;
    const fill = red
      ? '<radialGradient id="g" cx="0.45" cy="0.65" r="0.62"><stop offset="0" stop-color="#721c1e"/><stop offset="1" stop-color="#39090c"/></radialGradient>'
      : '<linearGradient id="g" x2="0" y2="1"><stop offset="0" stop-color="#211819"/><stop offset="1" stop-color="#100c0d"/></linearGradient>';

    return (
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + " " + h + '">' +
      "<defs>" + fill +
      '<clipPath id="c"><path d="' + P + '"/></clipPath>' +
      '<filter id="wear" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.09" numOctaves="2" seed="' + seed + '" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 8 0 0 0 -1.7" result="m"/><feComposite in="SourceGraphic" in2="m" operator="in"/></filter>' +
      '<filter id="glow" x="-10%" y="-30%" width="120%" height="160%"><feGaussianBlur stdDeviation="2.6"/></filter>' +
      "</defs>" +
      '<path d="' + P + '" fill="url(#g)"/>' +
      '<g clip-path="url(#c)">' +
      (red ? '<path d="' + P + '" fill="none" stroke="#ff3a2c" stroke-width="6" filter="url(#glow)" opacity="0.55"/>' : "") +
      "</g>" +
      '<path d="' + P + ticks + '" fill="none" stroke="' + stroke + '" stroke-width="' + sw + '" stroke-linejoin="round" filter="url(#wear)"/>' +
      "</svg>"
    );
  }

  /* Botão "Entrar": vermelho escuro, centro mais claro, borda fina vermelha */
  function joinSVG(w, h, seed) {
    const a = 2, c = 4;
    const P = notched(w, h, c, a);
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + " " + h + '">' +
      '<defs><radialGradient id="g" cx="0.5" cy="0.5" r="0.7"><stop offset="0" stop-color="#7e2427"/><stop offset="1" stop-color="#470e11"/></radialGradient>' +
      '<clipPath id="c"><path d="' + P + '"/></clipPath>' +
      '<filter id="wear" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.12" numOctaves="2" seed="' + seed + '" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 8 0 0 0 -1.4" result="m"/><feComposite in="SourceGraphic" in2="m" operator="in"/></filter>' +
      '<filter id="glow" x="-10%" y="-30%" width="120%" height="160%"><feGaussianBlur stdDeviation="1.8"/></filter></defs>' +
      '<path d="' + P + '" fill="url(#g)"/>' +
      '<g clip-path="url(#c)"><path d="' + P + '" fill="none" stroke="#ff4a3c" stroke-width="4" filter="url(#glow)" opacity="0.45"/></g>' +
      '<path d="' + P + '" fill="none" stroke="#e8493f" stroke-width="1.3" stroke-linejoin="round" filter="url(#wear)"/>' +
      "</svg>"
    );
  }

  /* Linha divisória com desgaste (falhas leves) */
  function lineSVG(w, seed) {
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="3" viewBox="0 0 ' + w + ' 3">' +
      '<defs><filter id="wear" filterUnits="userSpaceOnUse" x="0" y="0" width="' + w + '" height="3"><feTurbulence type="fractalNoise" baseFrequency="0.06 0.4" numOctaves="2" seed="' + seed + '" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 9 0 0 0 -2.6" result="m"/><feComposite in="SourceGraphic" in2="m" operator="in"/></filter></defs>' +
      '<rect x="0" y="1" width="' + w + '" height="1.2" fill="#a38870" fill-opacity="0.75" filter="url(#wear)"/>' +
      "</svg>"
    );
  }

  function buildLines() {
    const svg = lineSVG(880, 21);
    root.style.setProperty("--line-img", 'url("data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg) + '")');
  }

  function buildFrames() {
    buildLines();
    document.querySelectorAll("[data-frame]").forEach((el, i) => {
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      if (!w || !h) return;
      const kind = el.dataset.frame;
      let svg;
      if (kind === "dark" || kind === "red") svg = buttonSVG(kind, w, h, 2 + i * 5);
      else if (kind === "panel") svg = panelSVG(w, h, 2 + i * 5);
      else if (kind === "join") svg = joinSVG(w, h, 2 + i * 5);
      else svg = frameSVG(kind, w, h, 2 + i * 5);
      el.style.backgroundImage = 'url("data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg) + '")';
    });
  }

  window.addEventListener("resize", applyScale);

  function layoutPass() {
    applyScale();
    fitLogo();
    buildFrames();
  }
  layoutPass();
  narrowLayout.addEventListener("change", layoutPass);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(layoutPass);
  window.addEventListener("load", layoutPass);
  window.addEventListener("sc-title-shown", layoutPass);

})();
