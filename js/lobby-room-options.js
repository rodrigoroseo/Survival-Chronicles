import "./audio-options.js";

export function addRoomOptions(rooms, signal) {
  const dialog = document.getElementById("audio-options");
  const audio = dialog.querySelector("form");
  const header = audio.querySelector("header");
  const panel = document.createElement("div");
  panel.className = "game-panel";
  panel.append(header);
  const tabs = document.createElement("div");
  tabs.className = "lobby-option-tabs";
  tabs.setAttribute("role", "tablist");
  tabs.setAttribute("aria-label", "Configurações");
  tabs.innerHTML = `
    <button type="button" role="tab" id="tab-room-settings" aria-controls="room-settings-pane">Sala</button>
    <button type="button" role="tab" id="tab-audio-settings" aria-controls="audio-settings-pane">Áudio</button>`;
  const roomPane = document.createElement("form");
  roomPane.id = "room-settings-pane";
  roomPane.setAttribute("role", "tabpanel");
  roomPane.setAttribute("aria-labelledby", "tab-room-settings");
  roomPane.innerHTML = `
    <fieldset class="lobby-room-settings">
      <label class="settings-card room-setting">
        <span class="settings-card-title">Sala pública <small>Mostrar a sala no diretório.</small></span>
        <input class="game-checkbox" name="public" type="checkbox">
      </label>
      <div class="settings-card room-setting-group">
        <label class="room-setting">
          <span class="settings-card-title">Adicionar senha <small>Exigir uma senha para entrar.</small></span>
          <input class="game-checkbox" name="locked" type="checkbox">
        </label>
        <div class="room-password">
          <label class="room-password-label" for="room-password">Senha da sala</label>
          <div class="room-password-field visibility-field">
            <input id="room-password" name="password" type="password" maxlength="64" autocomplete="new-password" disabled>
            <button class="visibility-toggle" type="button" aria-label="Mostrar senha" title="Mostrar senha" aria-pressed="false" aria-controls="room-password" disabled></button>
          </div>
        </div>
      </div>
      <label class="settings-card room-setting">
        <span class="settings-card-title">Lista de espera <small>Pedir aprovação do líder para entrar.</small></span>
        <input class="game-checkbox" name="waitlist" type="checkbox">
      </label>
    </fieldset>
    <p class="room-settings-status" role="status"></p>
    <div class="game-dialog-actions">
      <button type="button" class="game-button-secondary" data-close-options>Fechar</button>
      <button type="submit">Confirmar</button>
    </div>`;
  audio.classList.remove("game-panel");
  audio.id = "audio-settings-pane";
  audio.setAttribute("role", "tabpanel");
  audio.setAttribute("aria-labelledby", "tab-audio-settings");
  audio.querySelector("[autofocus]")?.removeAttribute("autofocus");
  panel.append(tabs, roomPane, audio);
  dialog.replaceChildren(panel);

  const choices = [...tabs.querySelectorAll("button")];
  const fieldset = roomPane.querySelector("fieldset");
  const status = roomPane.querySelector("[role=status]");
  const confirm = roomPane.querySelector("[type=submit]");
  const showPassword = roomPane.querySelector(".visibility-toggle");
  const fields = roomPane.elements;
  let wasHost = false;
  let dirty = false;
  let saving = false;

  function choose(index, focus = false) {
    choices.forEach((tab, position) => {
      tab.setAttribute("aria-selected", String(index === position));
      tab.tabIndex = position === index ? 0 : -1;
    });
    roomPane.hidden = index !== 0;
    audio.hidden = index !== 1;
    if (focus) choices[index].focus();
  }

  function revealPassword(show) {
    fields.password.type = show ? "text" : "password";
    showPassword.setAttribute("aria-pressed", String(show));
    showPassword.title = show ? "Ocultar senha" : "Mostrar senha";
  }

  function sync() {
    const state = rooms.room?.settings;
    const host = Boolean(state) && rooms.room.host === rooms.playerId;
    if (!dirty || !host || !wasHost) {
      fields.public.checked = Boolean(state?.public);
      fields.locked.checked = Boolean(state?.password);
      fields.waitlist.checked = Boolean(state?.waitlist);
      fields.password.value = "";
    }
    if (!host) dirty = false;
    if (host !== wasHost || !dirty) status.textContent = host ? "" : "Apenas o líder pode alterar as opções da sala.";
    wasHost = host;
    fieldset.disabled = confirm.disabled = !host || !rooms.connected || saving;
    roomPane.classList.toggle("room-settings-readonly", !host);
    choices[0].classList.toggle("room-tab-readonly", !host);
    fields.password.disabled = showPassword.disabled = !fields.locked.checked;
    if (fields.password.disabled || !host) revealPassword(false);
    fields.password.required = fields.locked.checked && !state?.password;
    fields.password.placeholder = !fields.locked.checked ? "Sem senha" : state?.password
      ? (host ? "Preencha para trocar a senha" : "Senha configurada") : "Digite uma senha";
  }

  showPassword.addEventListener("click", () => revealPassword(fields.password.type === "password"));
  dialog.addEventListener("close", () => {
    dirty = false;
    revealPassword(false);
    sync();
  });
  roomPane.addEventListener("input", () => {
    dirty = true;
    status.textContent = "";
    sync();
  });
  roomPane.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (confirm.disabled) return;
    const data = {
      public: fields.public.checked, locked: fields.locked.checked,
      password: fields.locked.checked ? fields.password.value : "", waitlist: fields.waitlist.checked,
    };
    saving = true;
    sync();
    try {
      await rooms.action("settings", data);
      dirty = false;
      dialog.close();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      saving = false;
      sync();
    }
  });
  roomPane.querySelector("[data-close-options]").addEventListener("click", () => dialog.close());
  choices.forEach((tab, index) => tab.addEventListener("click", () => choose(index)));
  tabs.addEventListener("keydown", (event) => {
    const index = choices.indexOf(event.target);
    if (index < 0) return;
    const next = { ArrowLeft: 1 - index, ArrowRight: 1 - index, Home: 0, End: 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    choose(next, true);
  });
  document.getElementById("settings").addEventListener("click", () => {
    dirty = false;
    revealPassword(false);
    choose(0, true);
    sync();
  });
  rooms.events.addEventListener("change", sync, { signal });
  choose(0);
  sync();
}
