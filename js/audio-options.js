import "./audio-settings.js";
import "./ui-frame.js";
import "./voice.js";

(function () {
  "use strict";

  const settings = window.SCAudioSettings;
  const voice = window.SCVoice;
  const labels = { music: "Música de fundo", effects: "Efeitos sonoros" };
  const characterNames = {
    dante: "Dante Ribeiro",
    elisa: "Elisa Kazami",
    marcos: "Marcos Almeida",
    julia: "Julia Vargas",
  };
  const permissionText = {
    prompt: "Permissão do microfone pendente.",
    denied: "Microfone bloqueado pelo navegador. Libere nas permissões do site.",
    unavailable: "Microfone indisponível neste endereço (use localhost ou HTTPS).",
  };

  const dialog = document.createElement("dialog");
  dialog.id = "audio-options";
  dialog.className = "game-dialog audio-options";
  dialog.setAttribute("aria-labelledby", "audio-options-title");
  dialog.innerHTML = `
    <div class="game-panel">
      <header class="game-dialog-header">
        <h2 id="audio-options-title">Opções</h2>
        <span class="audio-options-emblem" aria-hidden="true"></span>
      </header>
      <div class="lobby-option-tabs" role="tablist" aria-label="Opções">
        <button type="button" role="tab" id="tab-audio-settings" aria-controls="audio-settings-pane">Áudio</button>
        <button type="button" role="tab" id="tab-voice-settings" aria-controls="voice-settings-pane">Voz</button>
      </div>
      <form method="dialog" id="audio-settings-pane" role="tabpanel" aria-labelledby="tab-audio-settings">
        <div class="audio-options-channels">
          ${Object.entries(labels).map(([name, label]) => `
            <div class="settings-card audio-channel" data-channel-name="${name}">
              <label class="settings-card-title" for="audio-volume-${name}">${label}</label>
              <output for="audio-volume-${name}" aria-hidden="true">50%</output>
              <input type="range" id="audio-volume-${name}" min="0" max="100" value="50">
              <label class="audio-channel-mute">
                <input type="checkbox" aria-label="Silenciar ${label.toLowerCase()}">
                <span>Mudo</span>
              </label>
            </div>
          `).join("")}
        </div>
        <footer class="game-dialog-actions">
          <button type="submit" autofocus>Concluir</button>
        </footer>
      </form>
      <form method="dialog" id="voice-settings-pane" role="tabpanel" aria-labelledby="tab-voice-settings" hidden>
        <div class="audio-options-channels">
          <div class="settings-card voice-card-stack">
            <div class="voice-card-head">
              <label class="settings-card-title" for="voice-input-device">Dispositivo de entrada</label>
              <small>Microfone usado para falar.</small>
            </div>
            <select id="voice-input-device" class="voice-select"></select>
            <div class="voice-permission-row" id="voice-permission-row" hidden>
              <span class="voice-permission-status" id="voice-permission-status" role="status"></span>
              <button type="button" id="voice-permission-btn">Permitir microfone</button>
            </div>
          </div>
          <div class="settings-card voice-card-stack">
            <div class="voice-card-head">
              <span class="settings-card-title">Modo do microfone</span>
              <small>Rádio à distância sempre usa <kbd>'</kbd> (Push to talk).</small>
            </div>
            <div class="voice-mode-group" role="group" aria-label="Modo do microfone">
              <button type="button" data-voice-mode="off" aria-pressed="false">Desligado</button>
              <button type="button" data-voice-mode="ptt" aria-pressed="false">Push to talk</button>
              <button type="button" data-voice-mode="always" aria-pressed="true">Sempre ligado</button>
            </div>
          </div>
          <div class="settings-card audio-channel voice-mic-channel" id="voice-mic-card">
            <label class="settings-card-title" for="voice-mic-volume">Volume do microfone</label>
            <output for="voice-mic-volume" aria-hidden="true">100%</output>
            <input type="range" id="voice-mic-volume" min="0" max="100" value="100">
            <div class="voice-mic-meter" aria-hidden="true"><i id="voice-mic-meter-fill"></i></div>
          </div>
          <h3 class="voice-peers-heading">Outros jogadores</h3>
          <div class="voice-peers-list" id="voice-peers-list"></div>
          <p class="voice-peers-empty" id="voice-peers-empty">Nenhum outro jogador na sala no momento.</p>
        </div>
        <footer class="game-dialog-actions">
          <button type="submit">Concluir</button>
        </footer>
      </form>
    </div>`;
  document.body.append(dialog);

  const tabBar = dialog.querySelector(".lobby-option-tabs");
  const audioPane = dialog.querySelector("#audio-settings-pane");
  const voicePane = dialog.querySelector("#voice-settings-pane");
  const tabEntries = [
    { button: dialog.querySelector("#tab-audio-settings"), pane: audioPane, onOpen: () => {} },
    { button: dialog.querySelector("#tab-voice-settings"), pane: voicePane, onOpen: () => { voice?.refreshDevices(); renderVoice(); } },
  ];
  let selectedTab = 0;

  function chooseTab(index, focus = false) {
    selectedTab = Math.max(0, Math.min(tabEntries.length - 1, index));
    tabEntries.forEach(({ button, pane, onOpen }, pos) => {
      const active = pos === selectedTab;
      button.setAttribute("aria-selected", String(active));
      button.tabIndex = active ? 0 : -1;
      pane.hidden = !active;
      if (active) onOpen?.();
    });
    if (focus) tabEntries[selectedTab].button.focus();
  }

  tabBar.addEventListener("click", (event) => {
    const button = event.target.closest("[role=tab]");
    const index = tabEntries.findIndex(entry => entry.button === button);
    if (index >= 0) chooseTab(index);
  });

  tabBar.addEventListener("keydown", (event) => {
    const index = tabEntries.findIndex(entry => entry.button === event.target);
    if (index < 0) return;
    let next;
    if (event.key === "ArrowLeft") next = (index - 1 + tabEntries.length) % tabEntries.length;
    else if (event.key === "ArrowRight") next = (index + 1) % tabEntries.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabEntries.length - 1;
    if (next === undefined) return;
    event.preventDefault();
    chooseTab(next, true);
  });

  window.SCOptionsMenu = {
    dialog,
    tabBar,
    chooseTab,
    addTab({ id, label, pane, prepend = false, onOpen }) {
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute("role", "tab");
      button.id = `tab-${id}`;
      button.setAttribute("aria-controls", pane.id);
      button.textContent = label;
      const entry = { button, pane, onOpen };
      if (prepend) {
        tabBar.prepend(button);
        audioPane.before(pane);
        tabEntries.unshift(entry);
      } else {
        tabBar.append(button);
        voicePane.after(pane);
        tabEntries.push(entry);
      }
      chooseTab(0);
      return button;
    },
  };

  /* ---------- Aba Áudio ---------- */
  const channels = [...audioPane.querySelectorAll(".audio-channel")].map((row) => ({
    name: row.dataset.channelName,
    row,
    range: row.querySelector("[type=range]"),
    checkbox: row.querySelector("[type=checkbox]"),
    percent: row.querySelector("output"),
  }));

  function renderAudio() {
    const state = settings.get();
    for (const { name, row, range, checkbox, percent } of channels) {
      const { volume, muted } = state[name];
      range.value = volume;
      range.setAttribute("aria-valuetext", `${volume}%`);
      checkbox.checked = muted;
      percent.value = `${volume}%`;
      row.style.setProperty("--audio-level", `${volume}%`);
      row.classList.toggle("audio-channel-muted", muted);
    }
  }

  for (const { name, range, checkbox } of channels) {
    range.addEventListener("input", () => window.SCSession.updateAudio({ [name]: { volume: range.valueAsNumber } }));
    checkbox.addEventListener("change", () => window.SCSession.updateAudio({ [name]: { muted: checkbox.checked } }));
  }

  /* ---------- Aba Voz ---------- */
  const deviceSelect = voicePane.querySelector("#voice-input-device");
  const permRow = voicePane.querySelector("#voice-permission-row");
  const permStatus = voicePane.querySelector("#voice-permission-status");
  const permButton = voicePane.querySelector("#voice-permission-btn");
  const modeButtons = [...voicePane.querySelectorAll("[data-voice-mode]")];
  const micCard = voicePane.querySelector("#voice-mic-card");
  const micRange = voicePane.querySelector("#voice-mic-volume");
  const micOut = micCard.querySelector("output");
  const micMeterFill = voicePane.querySelector("#voice-mic-meter-fill");
  const peersList = voicePane.querySelector("#voice-peers-list");
  const peersEmpty = voicePane.querySelector("#voice-peers-empty");
  const peerRows = new Map();

  function renderPeers(peers) {
    peersEmpty.hidden = peers.length > 0;
    const ids = new Set(peers.map(p => p.id));
    for (const [id, row] of peerRows) {
      if (ids.has(id)) continue;
      row.el.remove();
      peerRows.delete(id);
    }
    for (const peer of peers) {
      let row = peerRows.get(peer.id);
      if (!row) {
        const el = document.createElement("div");
        el.className = "settings-card audio-channel voice-peer-card";
        const safeId = peer.id.replace(/[^a-zA-Z0-9_-]/g, "");
        el.innerHTML = `
          <label class="settings-card-title" for="voice-peer-${safeId}"><strong class="voice-peer-name"></strong><span class="voice-peer-meta"></span></label>
          <output for="voice-peer-${safeId}" aria-hidden="true">100%</output>
          <input type="range" id="voice-peer-${safeId}" min="0" max="100" value="100">
          <label class="audio-channel-mute">
            <input type="checkbox">
            <span>Mudo</span>
          </label>`;
        const range = el.querySelector("[type=range]");
        const checkbox = el.querySelector("[type=checkbox]");
        range.addEventListener("input", () => voice?.setPeerVolume(peer.id, range.valueAsNumber));
        checkbox.addEventListener("change", () => voice?.setPeerMuted(peer.id, checkbox.checked));
        row = {
          el,
          name: el.querySelector(".voice-peer-name"),
          meta: el.querySelector(".voice-peer-meta"),
          output: el.querySelector("output"),
          range,
          checkbox,
        };
        peerRows.set(peer.id, row);
        peersList.append(el);
      }
      row.name.textContent = peer.name;
      row.meta.textContent = characterNames[peer.character] ? `· ${characterNames[peer.character]}` : "";
      row.range.setAttribute("aria-label", `Volume de ${peer.name}`);
      row.checkbox.setAttribute("aria-label", `Silenciar ${peer.name}`);
      if (document.activeElement !== row.range) row.range.value = peer.volume;
      row.range.setAttribute("aria-valuetext", `${peer.volume}%`);
      row.output.value = `${peer.volume}%`;
      row.checkbox.checked = peer.muted;
      row.el.style.setProperty("--audio-level", `${peer.volume}%`);
      row.el.classList.toggle("audio-channel-muted", peer.muted);
      row.el.classList.toggle("voice-peer-speaking", peer.speaking && !peer.muted);
    }
  }

  function renderVoice() {
    if (!voice) return;
    const state = voice.getState();

    const sig = state.devices.map(d => `${d.deviceId}:${d.label}`).join("|");
    if (deviceSelect.dataset.sig !== sig) {
      deviceSelect.dataset.sig = sig;
      deviceSelect.replaceChildren();
      const def = document.createElement("option");
      def.value = "default";
      def.textContent = "Dispositivo padrão do sistema";
      deviceSelect.append(def);
      for (const dev of state.devices) {
        if (dev.deviceId === "default") continue;
        const opt = document.createElement("option");
        opt.value = dev.deviceId;
        opt.textContent = dev.label;
        deviceSelect.append(opt);
      }
    }
    deviceSelect.value = state.deviceId;

    const showPerm = state.permission !== "granted";
    permRow.hidden = !showPerm;
    if (showPerm) {
      permStatus.textContent = permissionText[state.permission] || "";
      permButton.hidden = state.permission === "unavailable";
    }

    for (const btn of modeButtons) {
      btn.setAttribute("aria-pressed", String(btn.dataset.voiceMode === state.mode));
    }

    if (document.activeElement !== micRange) micRange.value = state.micVolume;
    micRange.setAttribute("aria-valuetext", `${state.micVolume}%`);
    micOut.value = `${state.micVolume}%`;
    micCard.style.setProperty("--audio-level", `${state.micVolume}%`);
    micCard.classList.toggle("audio-channel-muted", state.mode === "off");
    micMeterFill.style.setProperty("--mic-level", `${state.micLevel}%`);

    renderPeers(state.peers);
  }

  deviceSelect.addEventListener("change", () => voice?.setDevice(deviceSelect.value));
  permButton.addEventListener("click", () => voice?.requestPermission(true));
  for (const btn of modeButtons) {
    btn.addEventListener("click", () => voice?.setMode(btn.dataset.voiceMode));
  }
  micRange.addEventListener("input", () => voice?.setMicVolume(micRange.valueAsNumber));

  if (voice) {
    voice.events.addEventListener("change", () => {
      if (dialog.open && !voicePane.hidden) renderVoice();
    });
    voice.events.addEventListener("level", ({ detail }) => {
      if (dialog.open && !voicePane.hidden) micMeterFill.style.setProperty("--mic-level", `${detail}%`);
    });
  }

  window.addEventListener("sc-audio-state", renderAudio);
  window.SCUIFrame.observe(dialog);
  chooseTab(0);

  for (const trigger of document.querySelectorAll("[data-audio-options]")) {
    trigger.setAttribute("aria-haspopup", "dialog");
    trigger.setAttribute("aria-controls", dialog.id);
    trigger.addEventListener("click", () => {
      if (dialog.open) return;
      renderAudio();
      renderVoice();
      chooseTab(0);
      dialog.showModal();
    });
  }
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
})();
