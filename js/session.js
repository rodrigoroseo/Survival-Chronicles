import "./audio-settings.js";
import "./cutscene-scenes.js";
import "./rooms.js";

(function () {
  "use strict";

  const embedded = window.parent !== window && new URLSearchParams(location.search).has("embedded");
  const fullscreenButton = document.querySelector("[data-fullscreen]");
  let lobbyView = document.getElementById("lobby-view");
  let campView = document.getElementById("camp-view");
  let cutsceneView = document.getElementById("cutscene-view");
  let levelOneView = document.getElementById("level-1-view");
  const titleScreen = document.getElementById("title-screen");
  const backLink = document.getElementById("back-to-title");
  const campLink = document.getElementById("go-to-camp");
  const audioSettings = window.SCAudioSettings;
  const rooms = window.SCRooms;
  const fullscreenDisplay = window.matchMedia("(display-mode: fullscreen)");
  const requestFullscreen = document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen;
  const exitFullscreen = document.exitFullscreen || document.webkitExitFullscreen;
  let fullscreen = false;
  let fullscreenNative = false;
  let autoFullscreen = true;
  let pendingFullscreen = false;
  let keyboardLockMode = "";
  let leaving = false;
  let notice;
  let noticeTimer;
  try { autoFullscreen = sessionStorage.getItem("sc_fullscreen") !== "off"; } catch {}

  function send(target, action, value) {
    // O arquivo também pode ser aberto via file:, cuja origem é opaca.
    target.postMessage({ survivalChronicles: action, value }, "*");
  }

  function fullscreenState() {
    const element = document.fullscreenElement || document.webkitFullscreenElement;
    const native = !element && (window.fullScreen === true || fullscreenDisplay.matches === true);
    return { active: Boolean(element) || native, native, busy: pendingFullscreen };
  }

  function setFullscreenState(state) {
    fullscreen = state.active;
    fullscreenNative = state.native;
    const label = state.native ? "Sair da tela cheia do navegador (F11)"
      : state.active ? "Sair da tela cheia" : "Entrar em tela cheia";
    fullscreenButton.title = label;
    fullscreenButton.setAttribute("aria-label", label);
    fullscreenButton.setAttribute("aria-pressed", String(state.active));
    fullscreenButton.setAttribute("aria-busy", String(state.busy));
    document.documentElement.classList.toggle("is-fullscreen", state.active);
  }

  function syncFullscreen() {
    const state = fullscreenState();
    if (state.active) autoFullscreen = false;
    const keyboard = navigator.keyboard;
    const appFullscreen = state.active && !state.native;
    const inLevel = document.getElementById("level-scene") || (levelOneView && !levelOneView.hidden);
    const lockMode = appFullscreen ? (inLevel ? "level" : "escape") : "";
    if (keyboard?.lock && keyboardLockMode !== lockMode) {
      keyboardLockMode = lockMode;
      if (lockMode) {
        const keys = lockMode === "level"
          ? ["Escape", "ControlLeft", "ControlRight", "ShiftLeft", "ShiftRight", "KeyA", "KeyD"]
          : ["Escape"];
        keyboard.lock(keys).catch(() => {});
      } else keyboard.unlock();
    }
    setFullscreenState(state);
    const view = activeView();
    if (view?.contentWindow) send(view.contentWindow, "fullscreen-state", state);
  }

  function showNotice(message) {
    const view = activeView();
    if (view?.contentWindow) {
      send(view.contentWindow, "notice", message);
      return;
    }
    if (!notice) {
      notice = document.createElement("p");
      notice.className = "ui-notice";
      notice.setAttribute("role", "status");
      document.body.append(notice);
    }
    notice.hidden = false;
    notice.textContent = message;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => { notice.hidden = true; }, 2500);
  }

  function activeView() {
    if (levelOneView && !levelOneView.hidden) return levelOneView;
    if (cutsceneView && !cutsceneView.hidden) return cutsceneView;
    if (campView && !campView.hidden) return campView;
    if (lobbyView && !lobbyView.hidden) return lobbyView;
    return null;
  }

  async function changeFullscreen(enter, manual = false) {
    if (pendingFullscreen) return;
    const state = fullscreenState();
    if (state.native) {
      if (manual) showNotice("Use F11 para sair da tela cheia do navegador.");
      return;
    }
    if (state.active === enter) return;
    const enabled = document.fullscreenEnabled ?? document.webkitFullscreenEnabled;
    if (enter ? !requestFullscreen || enabled === false : !exitFullscreen) {
      if (manual) showNotice("Use F11 para alternar a tela cheia do navegador.");
      return;
    }
    pendingFullscreen = true;
    syncFullscreen();
    try {
      if (enter) {
        const options = requestFullscreen === document.documentElement.requestFullscreen && !navigator.keyboard?.lock
          ? { keyboardLock: "browser" }
          : undefined;
        await requestFullscreen.call(document.documentElement, options);
      } else {
        await exitFullscreen.call(document);
      }
      if (manual) {
        try { sessionStorage.setItem("sc_fullscreen", enter ? "on" : "off"); } catch {}
      }
    } catch {
      if (manual) showNotice("A tela cheia foi bloqueada pelo navegador. Você também pode usar F11.");
    } finally {
      pendingFullscreen = false;
      syncFullscreen();
    }
  }

  function toggleFullscreen(caller) {
    if (embedded) {
      try {
        const owner = window.parent.SCSession;
        if (owner) {
          owner.toggleFullscreen(window);
          return;
        }
      } catch {
        // Ao abrir arquivos locais, o navegador pode separar a origem dos documentos.
      }
      send(window.parent, "toggle-fullscreen");
      return;
    }
    if (caller && caller !== activeView()?.contentWindow) return;
    autoFullscreen = false;
    changeFullscreen(!fullscreenState().active, true);
  }

  fullscreenButton.addEventListener("click", () => toggleFullscreen());
  if (!embedded) {
    document.addEventListener("fullscreenchange", syncFullscreen);
    document.addEventListener("webkitfullscreenchange", syncFullscreen);
    fullscreenDisplay.addEventListener("change", syncFullscreen);
    window.addEventListener("focus", syncFullscreen);
    window.addEventListener("pageshow", syncFullscreen);
    window.addEventListener("resize", () => {
      const state = fullscreenState();
      if (state.active !== fullscreen || state.native !== fullscreenNative) syncFullscreen();
    });
    function tryAutoFullscreen(event) {
      if (event.type === "keydown" && (event.key === "Escape" || event.key === "F11" || event.ctrlKey || event.altKey || event.metaKey)) return;
      if (leaving || !autoFullscreen || event.target.closest?.("[data-fullscreen], #btn-exit, #exit-dialog, #back-to-title, #go-to-camp")) return;
      if (navigator.userActivation?.isActive !== false) changeFullscreen(true);
    }
    document.addEventListener("click", tryAutoFullscreen, true);
    document.addEventListener("keydown", tryAutoFullscreen, true);
    syncFullscreen();
    if (autoFullscreen && navigator.userActivation?.isActive) changeFullscreen(true);
  }

  function clearFrame(view) {
    if (!view?.hasAttribute("src")) return view;
    const empty = view.cloneNode(false);
    empty.removeAttribute("src");
    view.replaceWith(empty);
    return empty;
  }

  function cutscenePath(character) {
    const scenes = window.SCCutscene;
    if (!scenes || typeof character !== "string" || !Object.hasOwn(scenes, character) || !scenes[character].video) return null;
    return `cutscene.html?character=${encodeURIComponent(character)}`;
  }

  function showCurrentScreen() {
    if (!lobbyView || leaving) return;
    const wantsRoom = ["#lobby", "#camp", "#level-1"].includes(location.hash) || location.hash.startsWith("#cutscene/");
    if (wantsRoom && !rooms.hasSession) history.replaceState(null, "", "#title");
    const inLobby = location.hash === "#lobby";
    const inCamp = Boolean(campView && location.hash === "#camp");
    const inLevel = Boolean(levelOneView && location.hash === "#level-1");
    const cutscene = cutsceneView && location.hash.startsWith("#cutscene/") ? cutscenePath(location.hash.slice(10)) : null;
    if (!inLobby && !inCamp && !cutscene && !inLevel && rooms.hasSession) rooms.leave();
    window.SCCampSound?.setActive(inCamp);
    window.SCAudio?.pauseMenuMusic(Boolean(cutscene) || inLevel);
    const lobbyWasVisible = !lobbyView.hidden;
    titleScreen.hidden = inLobby || inCamp || Boolean(cutscene) || inLevel;
    lobbyView.hidden = !inLobby;
    if (campView) campView.hidden = !inCamp;
    if (cutsceneView) cutsceneView.hidden = !cutscene;
    if (levelOneView) levelOneView.hidden = !inLevel;
    if (lobbyWasVisible !== inLobby && lobbyView.hasAttribute("src") && lobbyView.contentWindow) {
      send(lobbyView.contentWindow, "frame-visibility", inLobby);
      if (inLobby) send(lobbyView.contentWindow, "audio-state", audioSettings.get());
    }
    if (inLevel) {
      campView = clearFrame(campView);
      cutsceneView = clearFrame(cutsceneView);
      if (!levelOneView.hasAttribute("src")) {
        const character = history.state?.levelCharacter;
        levelOneView.src = "level-1.html?embedded=1" + (cutscenePath(character) ? `&character=${encodeURIComponent(character)}` : "");
      }
      syncFullscreen();
      levelOneView.focus();
      return;
    }
    levelOneView = clearFrame(levelOneView);
    if (cutscene) {
      campView = clearFrame(campView);
      const src = cutscene + "&embedded=1";
      if (cutsceneView.getAttribute("src") !== src) cutsceneView.src = src;
      syncFullscreen();
      cutsceneView.focus();
      return;
    }
    cutsceneView = clearFrame(cutsceneView);
    if (inCamp) {
      if (!campView.hasAttribute("src")) campView.src = "camp.html?embedded=1";
      campView.focus();
      return;
    }
    campView = clearFrame(campView);
    if (inLobby) {
      if (!lobbyView.hasAttribute("src")) lobbyView.src = "lobby.html?embedded=1";
      syncFullscreen();
      lobbyView.focus();
      return;
    }
    lobbyView = clearFrame(lobbyView);
    window.dispatchEvent(new Event("sc-title-shown"));
    document.getElementById("btn-create").focus({ preventScroll: true });
  }

  function returnToLobby() {
    if (location.hash === "#lobby" && rooms.connected && rooms.room?.players.some((player) => player.id === rooms.playerId && player.inGame)) {
      rooms.action("return").catch(() => {});
    }
  }

  if (lobbyView) {
    rooms.events.addEventListener("notice", ({ detail }) => showNotice(detail));
    rooms.events.addEventListener("change", returnToLobby);
    rooms.events.addEventListener("lost", (event) => {
      history.replaceState(null, "", "#title");
      showCurrentScreen();
      showNotice(event.detail);
    });
    rooms.events.addEventListener("start", ({ detail }) => {
      if (!cutscenePath(detail)) return;
      const hash = "#cutscene/" + detail;
      if (location.hash === "#camp") history.replaceState({ fromLobby: true }, "", hash);
      else if (location.hash === "#lobby") history.pushState({ fromLobby: true }, "", hash);
      else return;
      showCurrentScreen();
    });
    function routeChanged() {
      showCurrentScreen();
      returnToLobby();
    }
    window.addEventListener("popstate", routeChanged);
    window.addEventListener("hashchange", routeChanged);
    document.addEventListener("DOMContentLoaded", () => {
      showCurrentScreen();
      rooms.restore();
    }, { once: true });
  }

  window.addEventListener("message", (event) => {
    const message = event.data;
    if (embedded && event.source === window.parent) {
      if (message?.survivalChronicles === "fullscreen-state") setFullscreenState(message.value);
      if (message?.survivalChronicles === "notice") showNotice(message.value);
      if (message?.survivalChronicles === "audio-state") audioSettings.update(message.value, false);
      if (message?.survivalChronicles === "frame-visibility") window.dispatchEvent(new CustomEvent("sc-frame-visibility", { detail: message.value }));
    }
    const view = activeView();
    if (!view || event.source !== view.contentWindow || !message) return;
    switch (message.survivalChronicles) {
      case "mounted":
        syncFullscreen();
        send(view.contentWindow, "audio-state", audioSettings.get());
        break;
      case "toggle-fullscreen":
        toggleFullscreen();
        break;
      case "interaction":
        window.SCAudio?.startMusic();
        if (view === campView) window.SCCampSound?.unlock();
        if (autoFullscreen && navigator.userActivation?.isActive !== false) changeFullscreen(true);
        break;
      case "audio-setting":
        audioSettings.update(message.value);
        break;
      case "inventory-sound":
        if (message.value === "hover" || message.value === "click") window.SCAudio?.playInventory(message.value);
        break;
      case "ui-sound":
        window.SCSession.playUI(message.value, view.contentWindow);
        break;
      case "camp-hover":
        if (view === campView) window.SCSession.previewCamp(message.value, view.contentWindow);
        break;
      case "camp":
        if (view === lobbyView && campView) {
          history.pushState({ fromLobby: true }, "", "#camp");
          showCurrentScreen();
        }
        break;
      case "level-1":
        if (view === cutsceneView && levelOneView && rooms.hasSession) {
          const levelCharacter = location.hash.slice("#cutscene/".length);
          history.replaceState({ ...history.state, levelCharacter }, "", "#level-1");
          showCurrentScreen();
        }
        break;
      case "back": {
        const fromSideScreen = view === campView || view === cutsceneView || view === levelOneView;
        if (fromSideScreen && history.state?.fromLobby) history.back();
        else if (fromSideScreen) {
          history.replaceState(null, "", "#lobby");
          showCurrentScreen();
          returnToLobby();
        } else if (history.state?.fromTitle) history.back();
        else {
          history.replaceState(null, "", "#title");
          showCurrentScreen();
        }
        break;
      }
    }
  });

  function updateAudio(changes) {
    audioSettings.update(changes);
    if (embedded) send(window.parent, "audio-setting", changes);
  }

  window.SCSession = {
    enterLevelOne(character) {
      if (embedded) send(window.parent, "level-1");
      else {
        leaving = true;
        location.href = "level-1.html" + (cutscenePath(character) ? `?character=${encodeURIComponent(character)}` : "");
      }
    },
    enterLobby() {
      if (!lobbyView || !rooms.hasSession) return;
      history.pushState({ fromTitle: true }, "", "#lobby");
      showCurrentScreen();
    },
    goBack() {
      if (embedded) send(window.parent, "back");
      else {
        leaving = true;
        location.href = backLink?.dataset.backPage === "lobby" ? "lobby.html" : "index.html";
      }
    },
    toggleFullscreen,
    updateAudio,
    playInventory(action) {
      if (embedded) send(window.parent, "inventory-sound", action);
      else window.SCAudio?.playInventory(action);
    },
    previewCamp(building, caller) {
      if (embedded) {
        try {
          const owner = window.parent.SCSession;
          if (owner) {
            owner.previewCamp(building, window);
            return;
          }
        } catch {
          // Arquivos locais podem ser tratados como origens separadas.
        }
        send(window.parent, "camp-hover", building);
      } else if (!caller || (caller === campView?.contentWindow && !campView.hidden)) {
        window.SCCampSound?.preview(building);
      }
    },
    playUI(action, caller) {
      if (!["hover", "click", "confirm", "back", "select", "open"].includes(action)) return;
      if (embedded) {
        try {
          const owner = window.parent.SCSession;
          if (owner) {
            owner.playUI(action, window);
            return;
          }
        } catch {
          // Arquivos locais podem ser tratados como origens separadas.
        }
        send(window.parent, "ui-sound", action);
      } else if (!caller || caller === activeView()?.contentWindow) {
        window.SCAudio?.playUI(action);
      }
    },
  };
  backLink?.addEventListener("click", (event) => {
    if (!backLink.matches("a") || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    window.SCSession.goBack();
  });
  campLink?.addEventListener("click", (event) => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    if (embedded) send(window.parent, "camp");
    else {
      leaving = true;
      location.href = "camp.html";
    }
  });

  window.addEventListener("keydown", (event) => {
    if (event.key.toLowerCase() !== "m" || event.repeat || event.ctrlKey || event.metaKey || event.altKey
      || event.target?.closest?.("input, textarea, [contenteditable]")) return;
    const { music, effects } = audioSettings.get();
    const muted = !(music.muted && effects.muted);
    updateAudio({ music: { muted }, effects: { muted } });
    showNotice(muted ? "Som: desligado (M)" : "Som: ligado (M)");
  });

  if (embedded) {
    send(window.parent, "mounted");
    function reportInteraction(event) {
      if (event.type === "keydown" && (event.key === "Escape" || event.key === "F11" || event.ctrlKey || event.altKey || event.metaKey)) return;
      if (!event.target.closest?.("[data-fullscreen], #back-to-title, #go-to-camp")) send(window.parent, "interaction");
    }
    document.addEventListener("click", reportInteraction, true);
    document.addEventListener("keydown", reportInteraction, true);
    return;
  }

  window.addEventListener("sc-audio-state", (event) => {
    const view = activeView();
    if (view?.contentWindow) send(view.contentWindow, "audio-state", event.detail);
  });

  window.addEventListener("beforeunload", (event) => {
    if (leaving) return;
    event.preventDefault();
    event.returnValue = "";
  });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted && backLink) leaving = false;
  });

  const exitDialog = document.getElementById("exit-dialog");
  document.getElementById("btn-exit")?.addEventListener("click", () => {
    exitDialog.showModal();
  });
  exitDialog?.addEventListener("submit", (event) => {
    if (event.submitter?.value !== "exit") return;
    event.preventDefault();
    leaving = true;
    window.SCCampSound?.setActive(false);
    window.SCAudio?.stop();
    window.close();
    if (window.closed) return;
    exitDialog.close();
    if (fullscreenState().active && !fullscreenState().native) changeFullscreen(false);
    titleScreen.hidden = true;
    const exitScreen = document.getElementById("exit-screen");
    exitScreen.hidden = false;
    exitScreen.querySelector("h2").focus({ preventScroll: true });
  });
})();
