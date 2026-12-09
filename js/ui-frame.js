(function () {
  "use strict";

  function notched(w, h, c, a) {
    return "M" + (a + c) + " " + a + "H" + (w - a - c) + "L" + (w - a) + " " + (a + c) +
      "V" + (h - a - c) + "L" + (w - a - c) + " " + (h - a) + "H" + (a + c) +
      "L" + a + " " + (h - a - c) + "V" + (a + c) + "Z";
  }

  /* Painel de salas: moldura desgastada com friso interno e cantoneiras. */
  function panelSVG(w, h, seed, fill = "#100b0c") {
    const a = 2.5, c = 7;
    const P = notched(w, h, c, a);
    const inner = notched(w, h, 4, 6.5);
    const corner = '<path d="M3 21V9L9 3H24L20 6H11L6 11V18Z" fill="#302323" stroke="#9a7f6a" stroke-width="0.9"/>' +
      '<path d="M8 22V13L13 8H23M3 14H6M14 3V6" fill="none" stroke="#806555" stroke-width="0.8"/>' +
      '<circle cx="11" cy="11" r="1.1" fill="#ae8e74"/>';
    const corners = [
      "translate(0 0)",
      "translate(" + w + " 0) scale(-1 1)",
      "translate(0 " + h + ") scale(1 -1)",
      "translate(" + w + " " + h + ") scale(-1 -1)",
    ].map((transform) => '<g transform="' + transform + '">' + corner + '</g>').join("");
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + " " + h + '">' +
      '<defs><filter id="wear" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.09" numOctaves="2" seed="' + seed + '" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 8 0 0 0 -1.7" result="m"/><feComposite in="SourceGraphic" in2="m" operator="in"/></filter></defs>' +
      '<path d="' + P + '" fill="' + fill + '" fill-opacity="0.87"/>' +
      '<path d="' + inner + '" fill="none" stroke="#776158" stroke-opacity="0.32" stroke-width="1"/>' +
      '<g filter="url(#wear)"><path d="' + P + '" fill="none" stroke="#827068" stroke-width="1.3" stroke-linejoin="round"/>' +
      corners + "</g>" +
      "</svg>"
    );
  }

  const frames = new ResizeObserver((entries) => {
    for (const { target } of entries) {
      const { offsetWidth: width, offsetHeight: height } = target;
      if (!width || !height) continue;
      const svg = panelSVG(width, height, 36, "none");
      target.style.setProperty("--game-frame", `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")`);
    }
  });
  document.querySelectorAll("[data-game-frame]").forEach((element) => frames.observe(element));
  window.SCUIFrame = { notched, panelSVG, observe: (element) => frames.observe(element) };
})();
