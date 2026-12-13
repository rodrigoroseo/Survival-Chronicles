import "./edge-cursor.js";

(function () {
  "use strict";

  const selector = "button, a[href], input:not([type=hidden]), select, textarea, label";
  const ownClick = ".inventory-item, .inventory-sort-latch, .inventory-rotate-latch";
  const existingMotion = ".btn, .link, .join, .see-all, .camp-hotspot, [data-camp-shortcut], [data-fullscreen]";
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const pulses = new WeakMap();
  const shortcuts = new Map();
  for (const control of document.querySelectorAll("[data-game-shortcut]")) {
    for (const key of control.dataset.gameShortcut.toLowerCase().split(/\s+/)) {
      shortcuts.set(key, control);
    }
  }

  function controlAt(target, includeLabel = true) {
    const hit = target?.closest?.(selector);
    const control = hit?.localName === "label" ? (includeLabel ? hit.control : null) : hit;
    if (!control || control.matches(":disabled, [aria-disabled=true], .inventory-cell")) return null;
    return control;
  }

  function activationSound(control) {
    if (control.matches(".visibility-toggle, .lobby-option-tabs button, .voice-mode-group button, .game-select-trigger")) return "select";
    if (control.matches("#room-settings-pane [type=submit]")) return "confirm";
    if (control.matches("#btn-exit, #back-to-title, #exit-screen a, dialog button:not([value=exit])")) return "back";
    if (control.matches("#btn-create, #ready[aria-pressed=false], #chat-form button, dialog button[value=exit]")) return "confirm";
    if (control.matches(".portrait, .picker-arrow, [data-channel], input[type=checkbox]")) return "select";
    if (control.matches(".camp-hotspot, [data-camp-shortcut], #go-to-camp, #stage-details, [data-audio-options], [data-fullscreen]")) return "open";
    return "click";
  }

  /* ---------- Atalhos: a mesma tecla que abre uma janela também a fecha ---------- */
  const nonTextInputs = new Set(["checkbox", "radio", "range", "button", "submit", "reset", "color", "file", "image"]);

  // Campos em que o jogador digita. Controles como sliders e caixas de seleção não contam,
  // senão um atalho deixaria de funcionar depois de mexer neles.
  function typing(target) {
    const field = target?.closest?.("input, textarea, select, [contenteditable]");
    if (!field) return false;
    if (field.matches("input")) return !nonTextInputs.has(field.type);
    return !field.matches("[contenteditable=false]");
  }

  function opens(control, dialog) {
    if (control.getAttribute("aria-controls") === dialog.id) return true;
    return control.matches("[data-audio-options]") && dialog.id === "audio-options";
  }

  /* ---------- Botão de fechar padronizado: sempre no canto superior direito do cabeçalho ---------- */
  const closeIcon = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="m6 6 12 12M18 6 6 18"/></svg>';

  function enhanceDialog(dialog) {
    const header = dialog.querySelector(".game-dialog-header");
    if (!header) return;
    if (header.querySelector(".game-dialog-close")) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "game-icon game-dialog-close";
    button.setAttribute("aria-label", "Fechar");
    button.title = "Fechar (Esc)";
    button.innerHTML = closeIcon;
    button.addEventListener("click", () => dialog.close());
    header.append(button);
  }

  function enhanceTree(root) {
    if (root.nodeType !== 1) return;
    if (root.matches("dialog.game-dialog")) enhanceDialog(root);
    root.querySelectorAll?.("dialog.game-dialog").forEach(enhanceDialog);
  }

  enhanceTree(document.documentElement);
  new MutationObserver((changes) => {
    for (const change of changes) change.addedNodes.forEach(enhanceTree);
  }).observe(document.documentElement, { childList: true, subtree: true });
  window.SCUI = { enhanceDialog };

  /* ---------- Botões laterais do mouse: não voltam nem avançam a página do navegador ---------- */
  const blockSideButtons = (event) => {
    if (event.button !== 3 && event.button !== 4 && event.key !== "BrowserBack" && event.key !== "BrowserForward") return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  for (const type of ["pointerdown", "pointerup", "mousedown", "mouseup", "auxclick", "keydown"]) {
    window.addEventListener(type, blockSideButtons, { capture: true, passive: false });
  }

  document.addEventListener("pointerover", (event) => {
    if (event.pointerType === "touch") return;
    const control = controlAt(event.target);
    if (control && control !== controlAt(event.relatedTarget) && !control.matches(".camp-hotspot, [data-camp-shortcut]")) window.SCSession.playUI("hover");
  });

  document.addEventListener("focusin", (event) => {
    const control = controlAt(event.target);
    if (control?.matches(":focus-visible") && !control.matches(".camp-hotspot, [data-camp-shortcut]")) window.SCSession.playUI("hover");
  });

  document.addEventListener("click", (event) => {
    const control = controlAt(event.target, false);
    if (!control || control.matches(ownClick)) return;
    window.SCSession.playUI(activationSound(control));
    if (reducedMotion.matches || control.matches(existingMotion) || !control.animate) return;
    pulses.get(control)?.cancel();
    const pulse = control.animate([{ opacity: .78 }, { opacity: 1 }], { duration: 180, easing: "ease-out" });
    pulses.set(control, pulse);
  }, true);

  document.addEventListener("change", (event) => {
    if (event.target.matches("select") && event.target.value) window.SCSession.playUI("select");
  }, true);

  document.addEventListener("cancel", (event) => {
    if (event.target.matches("dialog")) window.SCSession.playUI("back");
  }, true);

  document.addEventListener("keydown", (event) => {
    if (event.repeat || event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    const dialog = document.querySelector("dialog[open]");
    if (dialog) {
      if (event.key === "Escape") {
        event.preventDefault();
        window.SCSession.playUI("back");
        dialog.close();
        return;
      }
      // A tecla de atalho que abriu esta janela também a fecha.
      const control = shortcuts.get(event.key.toLowerCase());
      if (control && opens(control, dialog) && !typing(event.target)) {
        event.preventDefault();
        window.SCSession.playUI("back");
        dialog.close();
      }
      return;
    }
    const control = shortcuts.get(event.key.toLowerCase());
    if (!control || control.matches(":disabled, [aria-disabled=true]") || control.closest("[hidden]")) return;
    if (event.key !== "Escape" && typing(event.target)) return;
    event.preventDefault();
    control.click();
  });
})();
