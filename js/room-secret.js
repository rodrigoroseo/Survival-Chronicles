const canMaskText = CSS.supports("-webkit-text-security", "disc");

export function bindRoomSecret(input, button, label) {
  function reveal(visible) {
    if (canMaskText) input.toggleAttribute("data-masked", !visible);
    else input.type = visible ? "text" : "password";
    const text = `${visible ? "Ocultar" : "Mostrar"} ${label}`;
    button.setAttribute("aria-pressed", String(visible));
    button.setAttribute("aria-label", text);
    button.title = text;
  }

  button.addEventListener("click", () => reveal(button.getAttribute("aria-pressed") !== "true"));
  reveal(false);
  return reveal;
}
