(function () {
  "use strict";

  const storageKey = "sc_audio_settings";
  const embedded = window.parent !== window && new URLSearchParams(location.search).has("embedded");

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
    const defaults = { volume: 50, muted: legacyMuted };
    return { music: channel(saved?.music, defaults), effects: channel(saved?.effects, defaults) };
  }

  let state = read();

  function update(changes, persist = !embedded) {
    const music = channel(changes?.music, state.music);
    const effects = channel(changes?.effects, state.effects);
    if (music.volume === state.music.volume && music.muted === state.music.muted
      && effects.volume === state.effects.volume && effects.muted === state.effects.muted) return;
    state = { music, effects };
    if (persist) {
      try { localStorage.setItem(storageKey, JSON.stringify(state)); } catch {}
    }
    window.dispatchEvent(new CustomEvent("sc-audio-state", { detail: state }));
  }

  if (!embedded) {
    window.addEventListener("storage", (event) => {
      if (event.key === storageKey || event.key === null) update(read(), false);
    });
  }

  window.SCAudioSettings = {
    get: () => state,
    update,
    gain(name) {
      const settings = state[name];
      return settings.muted ? 0 : settings.volume / 50;
    },
  };
})();
