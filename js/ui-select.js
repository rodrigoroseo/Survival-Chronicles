/* ==========================================================
   Dropdown no estilo do jogo.
   Mantém o <select> nativo escondido (valor, evento "change" e acessibilidade) e desenha por cima
   um botão e uma lista. A lista usa a camada superior do navegador (popover), por isso não é
   cortada pelas bordas do painel, e tem exatamente a largura do botão, com reticências nos
   nomes longos, de modo que o menu nunca cresce com o texto das opções.
   ========================================================== */

(function () {
  "use strict";

  const hasPopover = typeof HTMLElement !== "undefined" && "showPopover" in HTMLElement.prototype;
  let counter = 0;

  function enhance(select) {
    if (select._scSelect) return select._scSelect;
    const id = `game-select-${++counter}`;
    const wrapper = document.createElement("div");
    wrapper.className = "game-select";
    select.before(wrapper);
    wrapper.append(select);
    select.classList.add("game-select-native");
    select.tabIndex = -1;
    select.setAttribute("aria-hidden", "true");

    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "game-select-trigger";
    trigger.setAttribute("aria-haspopup", "listbox");
    trigger.setAttribute("aria-expanded", "false");
    trigger.setAttribute("aria-controls", `${id}-list`);
    trigger.innerHTML = '<span class="game-select-value"></span><i class="game-select-chevron" aria-hidden="true"></i>';
    const valueEl = trigger.querySelector(".game-select-value");
    const label = select.labels?.[0];
    if (label) {
      label.id ||= `${id}-label`;
      trigger.setAttribute("aria-labelledby", `${label.id} ${id}-value`);
      valueEl.id = `${id}-value`;
    }

    const list = document.createElement("ul");
    list.id = `${id}-list`;
    list.className = "game-select-list";
    list.setAttribute("role", "listbox");
    list.tabIndex = -1;
    if (label) list.setAttribute("aria-labelledby", label.id);
    if (hasPopover) list.setAttribute("popover", "auto");
    else list.hidden = true;
    wrapper.append(trigger, list);

    let options = [];
    let active = -1;
    let open = false;

    function selectedIndex() {
      return Math.max(0, [...select.options].findIndex(option => option.value === select.value));
    }

    function syncValue() {
      const selected = select.selectedOptions[0];
      valueEl.textContent = selected ? selected.textContent : "";
      valueEl.title = valueEl.textContent;
      trigger.disabled = select.disabled;
      options.forEach(item => item.setAttribute("aria-selected", String(item.dataset.value === select.value)));
    }

    function render() {
      options = [...select.options].map((option, index) => {
        const item = document.createElement("li");
        item.id = `${id}-option-${index}`;
        item.className = "game-select-option";
        item.setAttribute("role", "option");
        item.dataset.value = option.value;
        item.dataset.index = String(index);
        item.textContent = option.textContent;
        item.title = option.textContent;
        if (option.disabled) item.setAttribute("aria-disabled", "true");
        return item;
      });
      list.replaceChildren(...options);
      active = Math.min(active, options.length - 1);
      syncValue();
    }

    function highlight(index, scroll = true) {
      if (!options.length) return;
      active = Math.max(0, Math.min(options.length - 1, index));
      options.forEach((item, position) => item.classList.toggle("is-active", position === active));
      list.setAttribute("aria-activedescendant", options[active].id);
      if (scroll) options[active].scrollIntoView({ block: "nearest" });
    }

    function place() {
      const rect = trigger.getBoundingClientRect();
      const limit = 14 * 16;
      const below = window.innerHeight - rect.bottom - 14;
      const flip = below < 150 && rect.top > below;
      list.style.width = rect.width + "px";
      list.style.left = rect.left + "px";
      list.style.maxHeight = Math.max(96, Math.min(limit, flip ? rect.top - 14 : below)) + "px";
      if (flip) {
        list.style.top = "auto";
        list.style.bottom = window.innerHeight - rect.top + 4 + "px";
      } else {
        list.style.bottom = "auto";
        list.style.top = rect.bottom + 4 + "px";
      }
    }

    function show() {
      if (open || select.disabled || !options.length) return;
      open = true;
      trigger.setAttribute("aria-expanded", "true");
      if (hasPopover) {
        place();
        list.showPopover();
      } else {
        list.hidden = false;
        list.style.cssText = "position:absolute;inset:calc(100% + 4px) 0 auto 0;z-index:20;max-height:14rem";
      }
      highlight(selectedIndex());
      list.focus({ preventScroll: true });
    }

    function hide(restoreFocus = true) {
      if (!open) return;
      open = false;
      trigger.setAttribute("aria-expanded", "false");
      if (hasPopover) {
        if (list.matches(":popover-open")) list.hidePopover();
      } else {
        list.hidden = true;
      }
      if (restoreFocus) trigger.focus({ preventScroll: true });
    }

    function choose(index) {
      const option = select.options[index];
      if (!option || option.disabled) return;
      const changed = select.value !== option.value;
      select.value = option.value;
      syncValue();
      hide();
      if (changed) {
        select.dispatchEvent(new Event("input", { bubbles: true }));
        select.dispatchEvent(new Event("change", { bubbles: true }));
      }
    }

    trigger.addEventListener("click", () => (open ? hide() : show()));
    trigger.addEventListener("keydown", (event) => {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) {
        event.preventDefault();
        show();
      }
    });

    list.addEventListener("keydown", (event) => {
      switch (event.key) {
        case "ArrowDown": highlight(active + 1); break;
        case "ArrowUp": highlight(active - 1); break;
        case "Home": highlight(0); break;
        case "End": highlight(options.length - 1); break;
        case "Enter":
        case " ":
          choose(active);
          break;
        case "Escape":
          // Fecha só a lista. A janela de opções continua aberta.
          event.stopPropagation();
          hide();
          break;
        case "Tab":
          hide(false);
          return;
        default:
          return;
      }
      event.preventDefault();
    });
    list.addEventListener("pointermove", (event) => {
      const item = event.target.closest(".game-select-option");
      if (item && Number(item.dataset.index) !== active) highlight(Number(item.dataset.index), false);
    });
    list.addEventListener("click", (event) => {
      const item = event.target.closest(".game-select-option");
      if (item) choose(Number(item.dataset.index));
    });
    list.addEventListener("toggle", (event) => {
      if (event.newState === "closed" && open) {
        open = false;
        trigger.setAttribute("aria-expanded", "false");
      }
    });
    if (!hasPopover) {
      document.addEventListener("pointerdown", (event) => {
        if (open && !wrapper.contains(event.target)) hide(false);
      });
    }

    select.addEventListener("focus", () => trigger.focus({ preventScroll: true }));
    select.closest("dialog")?.addEventListener("close", () => hide(false));
    select.closest(".game-panel")?.addEventListener("scroll", () => {
      if (open && hasPopover) place();
    }, { passive: true });
    window.addEventListener("resize", () => hide(false));

    new MutationObserver(render).observe(select, { childList: true, subtree: true, characterData: true });
    new MutationObserver(syncValue).observe(select, { attributes: true, attributeFilter: ["disabled"] });

    render();
    select._scSelect = { trigger, list, sync: syncValue, refresh: render };
    return select._scSelect;
  }

  window.SCUISelect = {
    enhance,
    // Chame depois de alterar select.value por código para atualizar o texto exibido.
    sync(select) { select._scSelect?.sync(); },
  };
})();
