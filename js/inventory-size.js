const storageKey = "sc_lobby_case_size";

export function rememberLobbyCaseSize(element, scale) {
  const width = Number.parseFloat(getComputedStyle(element).width);
  const font = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
  if (!(width > 0 && font > 0 && scale > 0 && innerWidth > 0 && innerHeight > 0)
    || !element.getClientRects().length) return;
  try {
    sessionStorage.setItem(storageKey, JSON.stringify({ width, font, scale, viewport: [innerWidth, innerHeight] }));
  } catch {}
}

export function sizeCaseLikeLobby(element) {
  const lobbyFont = Number.parseFloat(getComputedStyle(element).fontSize);
  const phaseFont = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
  let scale = lobbyFont / phaseFont;
  element.style.removeProperty("--case-viewport-width");
  try {
    const size = JSON.parse(sessionStorage.getItem(storageKey));
    if (size?.width > 0 && size.font > 0 && size.scale > 0
      && Math.abs(size.viewport[0] - innerWidth) < innerWidth * .12) {
      const sameViewport = size.viewport[0] === innerWidth && size.viewport[1] === innerHeight;
      if (sameViewport) scale *= size.scale;
      const padding = element.parentElement.getBoundingClientRect().left + 4;
      const width = Math.min(size.width * phaseFont / size.font, (innerWidth - padding) / scale);
      element.style.setProperty("--case-viewport-width", `${width}px`);
    }
  } catch {}
  element.style.setProperty("--case-viewport-scale", scale);
}
