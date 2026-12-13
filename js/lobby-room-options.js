import "./audio-options.js";
import { bindRoomSecret } from "./room-secret.js";

export function addRoomOptions(rooms, signal) {
  const optionsMenu = window.SCOptionsMenu;
  const dialog = optionsMenu.dialog;
  const roomPane = document.createElement("form");
  roomPane.id = "room-settings-pane";
  roomPane.autocomplete = "off";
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
            <input id="room-password" name="roomSecret" type="text" data-masked maxlength="64" autocomplete="off" spellcheck="false" autocapitalize="none" disabled>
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

  const roomTab = optionsMenu.addTab({ id: "room-settings", label: "Sala", pane: roomPane, prepend: true, onOpen: loadPassword });
  const fieldset = roomPane.querySelector("fieldset");
  const status = roomPane.querySelector("[role=status]");
  const confirm = roomPane.querySelector("[type=submit]");
  const showPassword = roomPane.querySelector(".visibility-toggle");
  const fields = roomPane.elements;
  const passCode = fields.roomSecret;
  const revealPassword = bindRoomSecret(passCode, showPassword, "senha da sala");
  let wasHost = false;
  let dirty = false;
  let saving = false;
  let editedPassword = false;
  let loadedPassword = false;
  let passwordRequest;
  let lastConfirmedPassword;
  let roomCode;

  function resetPassword() {
    passwordRequest = null;
    editedPassword = loadedPassword = false;
    passCode.value = "";
    revealPassword(false);
  }

  async function loadPassword() {
    if (!dialog.open || roomPane.hidden || !rooms.connected) return;
    const room = rooms.room;
    if (!room?.settings.password || room.host !== rooms.playerId || !fields.locked.checked
      || editedPassword || loadedPassword || passwordRequest) return;
    const request = passwordRequest = { code: room.code };
    const stillOpen = () => passwordRequest === request && dialog.open && rooms.connected && rooms.room?.code === request.code
      && rooms.room.host === rooms.playerId && !editedPassword && fields.locked.checked;
    if (lastConfirmedPassword?.code === room.code) {
      passCode.value = lastConfirmedPassword.value;
      loadedPassword = true;
      passwordRequest = null;
      return;
    }
    try {
      const { password } = await rooms.action("settings", { readPassword: true });
      if (stillOpen()) {
        passCode.value = password;
        loadedPassword = true;
      }
    } catch (error) {
      if (stillOpen()) {
        status.textContent = error.code === "INVALID"
          ? "Este servidor ainda precisa de uma atualização para mostrar a senha existente."
          : error.message;
      }
    } finally {
      if (passwordRequest === request) passwordRequest = null;
    }
  }

  function sync() {
    const state = rooms.room?.settings;
    const host = Boolean(state) && rooms.room.host === rooms.playerId;
    if (roomCode !== rooms.room?.code || !host || !state?.password) lastConfirmedPassword = null;
    roomCode = rooms.room?.code;
    if (!dirty || !host || !wasHost) {
      fields.public.checked = Boolean(state?.public);
      fields.locked.checked = Boolean(state?.password);
      fields.waitlist.checked = Boolean(state?.waitlist);
    }
    if (!host || !rooms.connected) {
      dirty = false;
      resetPassword();
    }
    if (!state?.password && loadedPassword && !editedPassword) resetPassword();
    if (host !== wasHost || !dirty) status.textContent = host ? "" : "Apenas o líder pode alterar as opções da sala.";
    wasHost = host;
    fieldset.disabled = confirm.disabled = !host || !rooms.connected || saving;
    roomPane.classList.toggle("room-settings-readonly", !host);
    roomTab.classList.toggle("room-tab-readonly", !host);
    passCode.disabled = showPassword.disabled = !fields.locked.checked;
    if (passCode.disabled || !host) revealPassword(false);
    passCode.required = fields.locked.checked && !state?.password;
    passCode.placeholder = !fields.locked.checked ? "Sem senha" : state?.password
      ? (host ? "Preencha para trocar a senha" : "Senha configurada") : "Digite uma senha";
    if (host && !saving) loadPassword();
  }

  dialog.addEventListener("close", () => {
    dirty = false;
    resetPassword();
    sync();
  });
  roomPane.addEventListener("input", event => {
    dirty = true;
    if (event.target === passCode) editedPassword = true;
    if (event.target === fields.locked && !fields.locked.checked) resetPassword();
    status.textContent = "";
    sync();
  });
  roomPane.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (confirm.disabled) return;
    const data = {
      public: fields.public.checked, locked: fields.locked.checked,
      password: fields.locked.checked && editedPassword ? passCode.value : "", waitlist: fields.waitlist.checked,
    };
    const submittedRoom = roomCode;
    const submittedPassword = data.locked && editedPassword;
    saving = true;
    sync();
    try {
      await rooms.action("settings", data);
      if (submittedPassword && rooms.room?.code === submittedRoom && rooms.room?.host === rooms.playerId) {
        lastConfirmedPassword = { code: submittedRoom, value: data.password };
      }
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
  document.getElementById("settings").addEventListener("click", () => {
    dirty = false;
    resetPassword();
    optionsMenu.chooseTab(0, true);
    sync();
  });
  rooms.events.addEventListener("change", sync, { signal });
  optionsMenu.chooseTab(0);
  sync();
}
