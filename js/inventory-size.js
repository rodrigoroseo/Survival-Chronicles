const storageKey = "sc_lobby_case_size";

export function rememberLobbyCaseSize(element, scale) {
  const width = Number.parseFloat(getComputedStyle(element).width) * scale;
  if (!(width > 0) || !(scale > 0)) return;
  try {
    sessionStorage.setItem(storageKey, JSON.stringify({ width, scale, viewport: [innerWidth, innerHeight] }));
  } catch {}
}

export function sizeCaseLikeLobby(element) {
  const lobbyFont = Number.parseFloat(getComputedStyle(element).fontSize);
  const phaseFont = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
  let scale = lobbyFont / phaseFont;
  element.style.removeProperty("--case-viewport-width");
  try {
    const size = JSON.parse(sessionStorage.getItem(storageKey));
    if (size?.viewport?.[0] === innerWidth && size.viewport[1] === innerHeight && size.width > 0 && size.scale > 0) {
      scale *= size.scale;
      element.style.setProperty("--case-viewport-width", `${size.width / scale}px`);
    }
  } catch {}
  element.style.setProperty("--case-viewport-scale", scale);
}
