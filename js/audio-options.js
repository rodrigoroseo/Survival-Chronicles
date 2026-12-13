import "./audio-settings.js";
import "./ui-frame.js";
import "./ui-select.js";
import "./voice.js";

(function () {
  "use strict";

  const settings = window.SCAudioSettings;
  const voice = window.SCVoice;
  // Ordem na tela. O volume geral vem primeiro porque vale para todos os outros sons.
  const channelInfo = {
    master: { label: "Volume geral", hint: "Ajusta tudo o que você escuta, incluindo as vozes dos outros jogadores." },
    music: { label: "Música de fundo" },
    effects: { label: "Efeitos sonoros" },
    cutscene: { label: "Cutscenes", hint: "Música, dublagem e efeitos dos vídeos. As transições usam os efeitos sonoros." },
  };
  const characterNames = {
    dante: "Dante Ribeiro",
    elisa: "Elisa Kazami",
    marcos: "Marcos Almeida",
    julia: "Julia Vargas",
  };
  const permissionText = {
    prompt: "Permita o acesso ao microfone para escolher o dispositivo de entrada.",
    denied: "O navegador bloqueou o microfone. Libere o acesso nas permissões do site para escolher o dispositivo.",
    unavailable: "Microfone indisponível neste endereço (use localhost ou HTTPS).",
  };
  const connectionText = {
    connected: "Conectado",
    connecting: "Conectando…",
    failed: "Falha P2P",
    offline: "Offline",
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
          ${Object.entries(channelInfo).map(([name, { label, hint }]) => `
            <div class="settings-card audio-channel" data-channel-name="${name}">
              <label class="settings-card-title" for="audio-volume-${name}">${label}${hint ? ` <small>${hint}</small>` : ""}</label>
              <output for="audio-volume-${name}" aria-hidden="true">50%</output>
              <input type="range" id="audio-volume-${name}" min="0" max="100" value="50">
              <label class="audio-channel-mute">
                <input type="checkbox" aria-label="Silenciar ${label.toLowerCase()}">
                <span>Mudo</span>
              </label>
            </div>
          `).join("")}
        </div>
      </form>
      <form method="dialog" id="voice-settings-pane" role="tabpanel" aria-labelledby="tab-voice-settings" hidden>
        <div class="audio-options-channels">
          <div class="settings-card voice-card-stack">
            <label class="settings-card-title" for="voice-input-device">Dispositivo de entrada</label>
            <select id="voice-input-device" disabled></select>
            <div class="voice-permission-row" id="voice-permission-row" hidden>
              <span class="voice-permission-status" id="voice-permission-status" role="status"></span>
              <button type="button" id="voice-permission-btn" data-mic-permission>Permitir microfone</button>
            </div>
            <div class="voice-permission-row" id="voice-fullscreen-restore" hidden>
              <span class="voice-permission-status">O navegador saiu da tela cheia ao exibir a permissão.</span>
              <button type="button">Voltar à tela cheia</button>
            </div>
            <label class="voice-monitor">
              <input class="game-checkbox" type="checkbox" id="voice-monitor" disabled>
              <span>Ouvir meu microfone</span>
              <small id="voice-monitor-status" role="status"></small>
            </label>
            <label class="voice-monitor">
              <input class="game-checkbox" type="checkbox" id="voice-noise-suppression">
              <span>Supressão de ruído</span>
              <small id="voice-noise-status" role="status"></small>
            </label>
          </div>
          <div class="settings-card audio-channel" id="voice-noise-card">
            <label class="settings-card-title" for="voice-noise-strength">Intensidade da supressão</label>
            <output for="voice-noise-strength" aria-hidden="true">50%</output>
            <input type="range" id="voice-noise-strength" min="0" max="100" value="50">
          </div>
          <div class="settings-card voice-card-stack">
            <div class="voice-card-head">
              <span class="settings-card-title">Modo do microfone</span>
              <small>Rádio à distância sempre usa <kbd>'</kbd> (Push to talk).</small>
            </div>
            <div class="voice-mode-group" role="group" aria-label="Modo do microfone">
              <button type="button" data-voice-mode="off" aria-pressed="false">Desligado</button>
              <button type="button" data-voice-mode="ptt" aria-pressed="true">Push to talk</button>
              <button type="button" data-voice-mode="always" aria-pressed="false">Sempre ligado</button>
            </div>
          </div>
          <div class="settings-card audio-channel voice-mic-channel" id="voice-mic-card">
            <label class="settings-card-title" for="voice-mic-volume">Volume do microfone</label>
            <output for="voice-mic-volume" aria-hidden="true">50%</output>
            <input type="range" id="voice-mic-volume" min="0" max="100" value="50">
            <div class="voice-mic-meter">
              <i id="voice-mic-meter-fill" aria-hidden="true"></i>
              <input class="voice-mic-threshold" id="voice-mic-threshold" type="range" min="0" max="100" value="0"
                aria-label="Nível mínimo de captação" title="Deslize para ignorar sons abaixo deste nível" disabled>
            </div>
          </div>
          <div id="voice-peers-slot"></div>
        </div>
      </form>
    </div>
    <aside class="voice-peers-panel" id="voice-peers-panel" data-game-frame aria-label="Volume dos outros jogadores" hidden>
      <div class="game-panel">
        <header class="game-dialog-header"><h3>Outros jogadores</h3></header>
        <div class="voice-peers-list" id="voice-peers-list"></div>
        <p class="voice-peers-empty" id="voice-peers-empty">Nenhum outro jogador na sala no momento.</p>
      </div>
    </aside>`;
  document.body.append(dialog);
  window.SCUI?.enhanceDialog(dialog);

  const tabBar = dialog.querySelector(".lobby-option-tabs");
  const audioPane = dialog.querySelector("#audio-settings-pane");
  const voicePane = dialog.querySelector("#voice-settings-pane");
  const peersPanel = dialog.querySelector("#voice-peers-panel");
  const peersSlot = dialog.querySelector("#voice-peers-slot");
  const tabEntries = [
    { button: dialog.querySelector("#tab-audio-settings"), pane: audioPane, onOpen: () => {} },
    { button: dialog.querySelector("#tab-voice-settings"), pane: voicePane, onOpen: () => { voice?.refreshDevices(); renderVoice(); } },
  ];
  let selectedTab = 0;

  // A lista de jogadores fica à direita da janela quando há espaço; em telas estreitas volta para a aba.
  const roomForSidePanel = window.matchMedia("(min-width: 65rem)");
  function placePeers() {
    const side = roomForSidePanel.matches;
    peersPanel.classList.toggle("is-inline", !side);
    (side ? dialog : peersSlot).append(peersPanel);
    peersPanel.hidden = side && voicePane.hidden;
  }
  roomForSidePanel.addEventListener("change", placePeers);

  function chooseTab(index, focus = false) {
    selectedTab = Math.max(0, Math.min(tabEntries.length - 1, index));
    tabEntries.forEach(({ button, pane, onOpen }, pos) => {
      const active = pos === selectedTab;
      button.setAttribute("aria-selected", String(active));
      button.tabIndex = active ? 0 : -1;
      button.autofocus = active;
      pane.hidden = !active;
      if (active) onOpen?.();
    });
    if (voicePane.hidden) voice?.setMicMonitor(monitorOwner, false);
    placePeers();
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
  const deviceMenu = window.SCUISelect.enhance(deviceSelect);
  const monitorOwner = Symbol("voice-options");
  const monitorToggle = voicePane.querySelector("#voice-monitor");
  const monitorStatus = voicePane.querySelector("#voice-monitor-status");
  const stopMonitor = () => voice?.setMicMonitor(monitorOwner, false);
  const permRow = voicePane.querySelector("#voice-permission-row");
  const permStatus = voicePane.querySelector("#voice-permission-status");
  const permButton = voicePane.querySelector("#voice-permission-btn");
  const restoreFullscreen = voicePane.querySelector("#voice-fullscreen-restore");
  const noiseSuppression = voicePane.querySelector("#voice-noise-suppression");
  const noiseStatus = voicePane.querySelector("#voice-noise-status");
  const noiseCard = voicePane.querySelector("#voice-noise-card");
  const noiseRange = noiseCard.querySelector("input");
  const noiseOut = noiseCard.querySelector("output");
  const modeButtons = [...voicePane.querySelectorAll("[data-voice-mode]")];
  const micCard = voicePane.querySelector("#voice-mic-card");
  const micRange = voicePane.querySelector("#voice-mic-volume");
  const micOut = micCard.querySelector("output");
  const micMeterFill = voicePane.querySelector("#voice-mic-meter-fill");
  const micThreshold = voicePane.querySelector("#voice-mic-threshold");
  const micMeter = micThreshold.parentElement;
  const peersList = dialog.querySelector("#voice-peers-list");
  const peersEmpty = dialog.querySelector("#voice-peers-empty");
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
          <label class="settings-card-title" for="voice-peer-${safeId}"><strong class="voice-peer-name"></strong><span class="voice-peer-meta"></span><span class="voice-peer-state"></span></label>
          <output for="voice-peer-${safeId}" aria-hidden="true">50%</output>
          <input type="range" id="voice-peer-${safeId}" min="0" max="100" value="50">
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
          conn: el.querySelector(".voice-peer-state"),
          output: el.querySelector("output"),
          range,
          checkbox,
        };
        peerRows.set(peer.id, row);
        peersList.append(el);
      }
      row.name.textContent = peer.name;
      row.meta.textContent = characterNames[peer.character] ? `· ${characterNames[peer.character]}` : "";
      row.conn.dataset.conn = peer.connection || "connecting";
      row.conn.textContent = connectionText[peer.connection] || "";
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

  function fillDevices(state, granted) {
    const sig = `${granted}|${state.devices.map(d => `${d.deviceId}:${d.label}`).join("|")}`;
    if (deviceSelect.dataset.sig !== sig) {
      deviceSelect.dataset.sig = sig;
      const options = [];
      const add = (value, text) => {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = text;
        options.push(option);
      };
      // Sem permissão o navegador não informa os dispositivos: o menu fica apagado.
      if (!granted) add("default", "Aguardando permissão do microfone");
      else {
        add("default", "Dispositivo padrão do sistema");
        for (const dev of state.devices) {
          if (dev.deviceId !== "default") add(dev.deviceId, dev.label);
        }
      }
      deviceSelect.replaceChildren(...options);
    }
    deviceSelect.disabled = !granted;
    deviceSelect.value = granted && state.devices.some(device => device.deviceId === state.deviceId) ? state.deviceId : "default";
    window.SCUISelect.sync(deviceSelect);
  }

  function renderVoice() {
    if (!voice) return;
    const state = voice.getState();
    const granted = state.permission === "granted";

    fillDevices(state, granted);
    restoreFullscreen.hidden = !window.SCSession.canRestoreFullscreen();
    noiseSuppression.checked = state.noiseSuppression;
    noiseSuppression.disabled = !state.canSuppressNoise;
    noiseRange.disabled = !state.canSuppressNoise || !state.noiseSuppression;
    noiseRange.value = state.noiseStrength;
    noiseRange.setAttribute("aria-valuetext", `${state.noiseStrength}%`);
    noiseOut.value = `${state.noiseStrength}%`;
    noiseCard.style.setProperty("--audio-level", `${state.noiseStrength}%`);
    noiseCard.classList.toggle("audio-channel-muted", noiseRange.disabled);
    const noiseMessage = state.noiseSuppression && state.canSuppressNoise && state.noiseStrength === 0
      ? "Intensidade em 0%"
      : ({ loading: "Carregando…", neural: "RNNoise ativo", tonal: "Filtro de apitos ativo" }[state.noiseStatus] ?? "");
    if (noiseStatus.textContent !== noiseMessage) noiseStatus.textContent = noiseMessage;
    monitorToggle.disabled = !granted || !state.canMonitor;
    monitorToggle.checked = state.monitorEnabled;
    const monitorMessage = state.monitoring ? "Retorno local ativo" : state.monitorEnabled ? "Abrindo microfone…" : "";
    if (monitorStatus.textContent !== monitorMessage) monitorStatus.textContent = monitorMessage;
    permRow.hidden = granted;
    if (granted) deviceMenu.trigger.removeAttribute("aria-describedby");
    if (!granted) {
      permStatus.textContent = permissionText[state.permission] || permissionText.prompt;
      permButton.hidden = state.permission === "unavailable";
      deviceMenu.trigger.setAttribute("aria-describedby", permStatus.id);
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
    micThreshold.disabled = !granted || !state.canMonitor;
    micThreshold.value = state.micThreshold;
    micThreshold.setAttribute("aria-valuetext", state.micThreshold === 0 ? "Sem nível mínimo" : `${state.micThreshold}%`);
    micMeter.style.setProperty("--mic-threshold", `${state.micThreshold}%`);

    renderPeers(state.peers);
  }

  deviceSelect.addEventListener("change", () => voice?.setDevice(deviceSelect.value));
  permButton.addEventListener("click", async () => {
    permButton.disabled = true;
    try { await voice?.requestPermission(); } finally { permButton.disabled = false; }
  });
  restoreFullscreen.querySelector("button").addEventListener("click", () => window.SCSession.toggleFullscreen());
  noiseSuppression.addEventListener("change", () => voice?.setNoiseSuppression(noiseSuppression.checked));
  noiseRange.addEventListener("input", () => voice?.setNoiseStrength(noiseRange.valueAsNumber));
  monitorToggle.addEventListener("change", () => voice?.setMicMonitor(monitorOwner, monitorToggle.checked));
  dialog.addEventListener("close", stopMonitor);
  window.addEventListener("pagehide", stopMonitor);
  window.addEventListener("sc-frame-visibility", ({ detail }) => { if (!detail) stopMonitor(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) stopMonitor(); });
  for (const btn of modeButtons) {
    btn.addEventListener("click", () => voice?.setMode(btn.dataset.voiceMode));
  }
  micRange.addEventListener("input", () => voice?.setMicVolume(micRange.valueAsNumber));
  micThreshold.addEventListener("input", () => voice?.setMicThreshold(micThreshold.valueAsNumber));

  if (voice) {
    voice.events.addEventListener("change", () => {
      if (dialog.open && !voicePane.hidden) renderVoice();
    });
    voice.events.addEventListener("level", ({ detail }) => {
      if (dialog.open && !voicePane.hidden) micMeterFill.style.setProperty("--mic-level", `${detail}%`);
    });
  }

  window.addEventListener("sc-audio-state", renderAudio);
  window.addEventListener("sc-fullscreen-change", () => {
    if (dialog.open && !voicePane.hidden) renderVoice();
  });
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
