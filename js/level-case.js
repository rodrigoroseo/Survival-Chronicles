import { sizeCaseLikeLobby } from "./inventory-size.js";

export function bindLevelCaseDrag(element) {
  const handleHeight = 21;
  let offsetX = 0;
  let offsetY = 0;
  let drag;

  function place(x, y) {
    if (element.hidden) return;
    const rect = element.getBoundingClientRect();
    const left = rect.left - offsetX;
    const top = rect.top - offsetY;
    offsetX = Math.min(Math.max(3 - left, x), Math.max(3 - left, innerWidth - rect.width - left - 3));
    offsetY = Math.min(Math.max(3 - top, y), Math.max(3 - top, innerHeight - rect.height - top - handleHeight));
    element.style.setProperty("--case-x", `${offsetX}px`);
    element.style.setProperty("--case-y", `${offsetY}px`);
  }

  element.addEventListener("pointerdown", event => {
    if (event.button !== 0 || drag || event.target !== element) return;
    drag = { id: event.pointerId, x: event.clientX - offsetX, y: event.clientY - offsetY };
    element.setPointerCapture(event.pointerId);
    element.classList.add("is-moving");
    event.preventDefault();
  });
  element.addEventListener("pointermove", event => {
    if (event.pointerId === drag?.id) place(event.clientX - drag.x, event.clientY - drag.y);
  });
  function stop() {
    if (!drag) return;
    const { id } = drag;
    drag = null;
    element.classList.remove("is-moving");
    if (element.hasPointerCapture(id)) element.releasePointerCapture(id);
  }
  element.addEventListener("lostpointercapture", stop);
  function fit() {
    if (element.hidden) return;
    sizeCaseLikeLobby(element);
    place(offsetX, offsetY);
  }
  window.addEventListener("resize", fit);
  window.addEventListener("sc-fullscreen-change", fit);
  return { stop, fit };
}
