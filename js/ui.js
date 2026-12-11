(function () {
  "use strict";

  const selector = "button, a[href], input:not([type=hidden]), select, textarea, label";
  const ownClick = ".inventory-item, .inventory-sort-latch";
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
    if (control.matches(".visibility-toggle, .lobby-option-tabs button, .voice-mode-group button")) return "select";
    if (control.matches("#room-settings-pane [type=submit]")) return "confirm";
    if (control.matches("#btn-exit, #back-to-title, #exit-screen a, dialog button:not([value=exit])")) return "back";
    if (control.matches("#btn-create, #ready[aria-pressed=false], #chat-form button, dialog button[value=exit]")) return "confirm";
    if (control.matches(".portrait, .picker-arrow, [data-channel], input[type=checkbox]")) return "select";
    if (control.matches(".camp-hotspot, [data-camp-shortcut], #go-to-camp, #stage-details, [data-audio-options], [data-fullscreen]")) return "open";
    return "click";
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
      }
      return;
    }
    const control = shortcuts.get(event.key.toLowerCase());
    if (!control || control.matches(":disabled, [aria-disabled=true]") || control.closest("[hidden]")) return;
    if (event.key !== "Escape" && event.target?.closest?.("input, textarea, select, [contenteditable]")) return;
    event.preventDefault();
    control.click();
  });
})();
