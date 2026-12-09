import "./audio-settings.js";
import "./ui-frame.js";

(function () {
  "use strict";

  const settings = window.SCAudioSettings;
  const labels = { music: "Música de fundo", effects: "Efeitos sonoros" };
  const dialog = document.createElement("dialog");
  dialog.id = "audio-options";
  dialog.className = "game-dialog audio-options";
  dialog.setAttribute("aria-labelledby", "audio-options-title");
  dialog.innerHTML = `
    <form method="dialog" class="game-panel">
      <header class="game-dialog-header">
        <h2 id="audio-options-title">Configurações</h2>
        <span class="audio-options-emblem" aria-hidden="true"></span>
      </header>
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
    </form>`;
  document.body.append(dialog);

  const channels = [...dialog.querySelectorAll(".audio-channel")].map((row) => ({
    name: row.dataset.channelName,
    row,
    range: row.querySelector("[type=range]"),
    checkbox: row.querySelector("[type=checkbox]"),
    percent: row.querySelector("output"),
  }));

  function render() {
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
  window.addEventListener("sc-audio-state", render);
  window.SCUIFrame.observe(dialog);
  for (const trigger of document.querySelectorAll("[data-audio-options]")) {
    trigger.setAttribute("aria-haspopup", "dialog");
    trigger.setAttribute("aria-controls", dialog.id);
    trigger.addEventListener("click", () => {
      if (dialog.open) return;
      render();
      dialog.showModal();
    });
  }
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
})();
