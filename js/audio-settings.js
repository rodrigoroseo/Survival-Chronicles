(function () {
  "use strict";

  const storageKey = "sc_audio_settings";
  const version = 2;
  const referenceVolume = 50;
  const embedded = window.parent !== window && new URLSearchParams(location.search).has("embedded");
  const channels = ["master", "music", "effects", "cutscene"];

  function channel(change, current) {
    return {
      volume: Number.isFinite(change?.volume) ? Math.max(0, Math.min(100, Math.round(change.volume))) : current.volume,
      muted: typeof change?.muted === "boolean" ? change.muted : current.muted,
    };
  }

  function read() {
    let saved;
    let legacyMuted = false;
    try {
      saved = JSON.parse(localStorage.getItem(storageKey));
      legacyMuted = localStorage.getItem("sc_muted") === "1";
    } catch {}
    // Os canais que usavam 100 como volume normal passam para a escala centrada em 50.
    if (saved && typeof saved === "object" && saved.version !== version) {
      for (const name of ["master", "cutscene"]) {
        const entry = saved[name];
        if (Number.isFinite(entry?.volume)) entry.volume /= 2;
      }
    }
    return Object.fromEntries(channels.map(name =>
      [name, channel(saved?.[name], { volume: referenceVolume, muted: name !== "master" && legacyMuted })]));
  }

  let state = read();

  function update(changes, persist = !embedded) {
    const next = Object.fromEntries(channels.map(name => [name, channel(changes?.[name], state[name])]));
    if (channels.every(name => next[name].volume === state[name].volume && next[name].muted === state[name].muted)) return;
    state = next;
    if (persist) {
      try { localStorage.setItem(storageKey, JSON.stringify({ ...state, version })); } catch {}
    }
    window.dispatchEvent(new CustomEvent("sc-audio-state", { detail: state }));
  }

  if (!embedded) {
    window.addEventListener("storage", (event) => {
      if (event.key === storageKey || event.key === null) update(read(), false);
    });
  }

  function gain(name) {
    const master = state.master.muted ? 0 : state.master.volume / referenceVolume;
    if (name === "master") return master;
    const settings = state[name];
    return settings.muted ? 0 : settings.volume / referenceVolume * master;
  }

  window.SCAudioSettings = { get: () => state, update, gain };
})();
