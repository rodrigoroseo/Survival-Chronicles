const edgeSize = 32;
const root = document.documentElement;
const pointer = document.createElement("div");

if (typeof pointer.showPopover === "function") {
  pointer.className = "edge-game-cursor";
  pointer.setAttribute("popover", "manual");
  pointer.setAttribute("aria-hidden", "true");
  pointer.inert = true;
  const image = document.createElement("img");
  image.alt = "";
  pointer.append(image);
  document.body.append(pointer);

  let position;
  let previousTarget;
  let previousButtons;
  let graphic;
  let hotspotX = 0;
  let hotspotY = 0;

  function hide() {
    root.removeAttribute("data-edge-cursor");
    if (pointer.matches(":popover-open")) pointer.hidePopover();
    position = previousTarget = null;
  }

  function paint() {
    if (!position || !image.complete || !image.naturalWidth) return;
    const { x, y } = position;
    pointer.style.transform = `translate(${x - hotspotX}px, ${y - hotspotY}px)`;
    if (!pointer.matches(":popover-open")) pointer.showPopover();
    if (!root.hasAttribute("data-edge-cursor")) root.setAttribute("data-edge-cursor", "");
  }

  function follow(event) {
    if (event.pointerType === "touch") return hide();
    const { clientX: x, clientY: y, target } = event;
    if (x < 0 || y < 0 || x >= root.clientWidth || y >= root.clientHeight
      || (x >= edgeSize && y >= edgeSize && x < root.clientWidth - edgeSize && y < root.clientHeight - edgeSize)) {
      if (position) hide();
      return;
    }
    position = { x, y };
    if (target !== previousTarget || event.buttons !== previousButtons) {
      root.removeAttribute("data-edge-cursor");
      const cursor = getComputedStyle(target).cursor.match(/^url\("([^"]+)"\)\s+(\d+)\s+(\d+)/);
      if (!cursor) return hide();
      previousTarget = target;
      previousButtons = event.buttons;
      if (pointer.matches(":popover-open")) pointer.hidePopover();
      hotspotX = Number(cursor[2]);
      hotspotY = Number(cursor[3]);
      if (graphic !== cursor[1]) {
        graphic = cursor[1];
        image.src = graphic;
      }
    }
    paint();
  }

  image.addEventListener("load", paint);
  document.addEventListener("pointermove", follow, { passive: true, capture: true });
  root.addEventListener("pointerleave", hide);
  window.addEventListener("blur", hide);
  document.addEventListener("fullscreenchange", hide);
  window.addEventListener("resize", hide);
}
