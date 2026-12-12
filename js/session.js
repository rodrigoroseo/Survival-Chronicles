import "./audio-settings.js";
import "./cutscene-scenes.js";
import "./rooms.js";
import "./voice.js";
import { loadScene, releaseScene, warmLobbyEntrance } from "./preload.js";

(function () {
  "use strict";

  const embedded = window.parent !== window && new URLSearchParams(location.search).has("embedded");
  const fullscreenButton = document.querySelector("[data-fullscreen]");
  let lobbyView = document.getElementById("lobby-view");
  let campView = document.getElementById("camp-view");
  let cutsceneView = document.getElementById("cutscene-view");
  let levelOneView = document.getElementById("level-1-view");
  const titleScreen = document.getElementById("title-screen");
  const loader = document.getElementById("game-loader");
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
  let microphonePrompt = false;
  let offerFullscreenRestore = false;
  let fullscreenRestore = false;
  let keyboardLockMode = "";
  let leaving = false;
  let notice;
  let noticeTimer;
  let booting = Boolean(loader);
  let lobbyReady = false;
  let campReady = false;
  let lobbyWaitUntil = 0;
  let levelReady = null;
  let openingRound;
  try { autoFullscreen = sessionStorage.getItem("sc_fullscreen") !== "off"; } catch {}

  function send(target, action, value) {
    // O arquivo também pode ser aberto via file:, cuja origem é opaca.
    target.postMessage({ survivalChronicles: action, value }, "*");
  }

  function fullscreenState() {
    const element = document.fullscreenElement || document.webkitFullscreenElement;
    const native = !element && (window.fullScreen === true || fullscreenDisplay.matches === true);
    const active = Boolean(element) || native;
    return { active, native, busy: pendingFullscreen, restore: !active && offerFullscreenRestore };
  }

  function setFullscreenState(state) {
    const changed = fullscreen !== state.active || fullscreenNative !== state.native || fullscreenRestore !== state.restore;
    fullscreen = state.active;
    fullscreenNative = state.native;
    fullscreenRestore = Boolean(state.restore);
    const label = state.native ? "Sair da tela cheia do navegador (F11)"
      : state.active ? "Sair da tela cheia" : "Entrar em tela cheia";
    fullscreenButton.title = label;
    fullscreenButton.setAttribute("aria-label", label);
    fullscreenButton.setAttribute("aria-pressed", String(state.active));
    fullscreenButton.setAttribute("aria-busy", String(state.busy));
    document.documentElement.classList.toggle("is-fullscreen", state.active);
    if (changed) window.dispatchEvent(new Event("sc-fullscreen-change"));
  }

  function syncFullscreen() {
    const state = fullscreenState();
    if (state.active) {
      autoFullscreen = false;
      offerFullscreenRestore = false;
    }
    const keyboard = navigator.keyboard;
    const appFullscreen = state.active && !state.native;
    const inLevel = document.getElementById("level-scene") || (levelOneView && !levelOneView.hidden);
    const lockMode = appFullscreen && !microphonePrompt ? (inLevel ? "level" : "escape") : "";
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
    if (pendingFullscreen || microphonePrompt) return;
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

  async function withMicrophonePrompt(request) {
    const wasFullscreen = fullscreenState().active;
    microphonePrompt = true;
    syncFullscreen();
    try {
      return await request();
    } finally {
      microphonePrompt = false;
      if (wasFullscreen && !fullscreenState().active && navigator.userActivation?.isActive) {
        await changeFullscreen(true);
      }
      if (wasFullscreen && !fullscreenState().active) offerFullscreenRestore = true;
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
      if (leaving || !autoFullscreen || event.target.closest?.("[data-mic-permission], [data-fullscreen], #btn-exit, #exit-dialog, #back-to-title, #go-to-camp")) return;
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

  function updateLoader() {
    if (!loader) return;
    const lobbyWaiting = location.hash === "#lobby" && (!lobbyReady || !campReady) && Date.now() < lobbyWaitUntil;
    const campWaiting = location.hash === "#camp" && !campReady;
    const reconnecting = location.hash.startsWith("#cutscene/") && !openingRound;
    loader.hidden = !booting && !lobbyWaiting && !campWaiting && !reconnecting;
    loader.querySelector("p").textContent = booting ? "Preparando o jogo…"
      : reconnecting ? "Reconectando à sala…" : campWaiting ? "Preparando o acampamento…" : "Preparando o lobby e o acampamento…";
  }

  function prepareCamp() {
    if (!campView || campView.hasAttribute("src")) return;
    campReady = false;
    campView.src = "camp.html?embedded=1&preload=1";
    window.SCCampSound?.preload();
  }

  function prepareLevel(character, retry = false) {
    if (!levelOneView || !cutscenePath(character)) return;
    if (retry) levelOneView = clearFrame(levelOneView);
    if (levelOneView.hasAttribute("src")) return;
    levelReady = null;
    const view = levelOneView;
    view.src = `level-1.html?embedded=1&preload=1&character=${encodeURIComponent(character)}`;
    // Um iframe nunca iniciado ou interrompido também precisa oferecer uma tentativa nova.
    setTimeout(() => {
      if (view !== levelOneView || levelReady !== null || cutsceneView?.hidden) return;
      levelReady = false;
      sendCinematic();
    }, 45_000);
  }

  function warmCommonScene() {
    loadScene(window.SCCutsceneIntro, "low").catch(() => {});
  }

  function notifyView(view, visible) {
    if (view?.hasAttribute("src")) send(view.contentWindow, "frame-visibility", visible);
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
    if (levelOneView) {
      levelOneView.hidden = !inLevel;
      levelOneView.inert = !inLevel;
      if (inLevel) levelOneView.removeAttribute("aria-hidden");
      else levelOneView.setAttribute("aria-hidden", "true");
    }
    if (lobbyWasVisible !== inLobby && lobbyView.hasAttribute("src") && lobbyView.contentWindow) {
      send(lobbyView.contentWindow, "frame-visibility", inLobby);
      if (inLobby) send(lobbyView.contentWindow, "audio-state", audioSettings.get());
    }
    if (inLevel) {
      campView = clearFrame(campView);
      cutsceneView = clearFrame(cutsceneView);
      if (openingRound) {
        releaseScene(window.SCCutsceneIntro);
        releaseScene(window.SCCutscene[openingRound.character]);
      }
      if (!levelOneView.hasAttribute("src")) {
        const character = history.state?.levelCharacter;
        levelOneView.src = "level-1.html?embedded=1" + (cutscenePath(character) ? `&character=${encodeURIComponent(character)}` : "");
      }
      notifyView(levelOneView, true);
      send(levelOneView.contentWindow, "audio-state", audioSettings.get());
      syncFullscreen();
      levelOneView.focus();
      updateLoader();
      return;
    }
    if (cutscene) {
      if (!openingRound) {
        updateLoader();
        return;
      }
      campView = clearFrame(campView);
      campReady = false;
      const src = cutscene + "&embedded=1" + (openingRound ? `&round=${encodeURIComponent(openingRound.id)}` : "");
      if (cutsceneView.getAttribute("src") !== src) cutsceneView.src = src;
      syncFullscreen();
      cutsceneView.focus();
      updateLoader();
      return;
    }
    levelOneView = clearFrame(levelOneView);
    levelReady = null;
    cutsceneView = clearFrame(cutsceneView);
    if (inCamp) {
      prepareCamp();
      notifyView(campView, true);
      campView.focus();
      updateLoader();
      return;
    }
    if (inLobby) {
      if (!lobbyView.hasAttribute("src")) {
        lobbyReady = false;
        lobbyView.src = "lobby.html?embedded=1";
      }
      if (!campView.hasAttribute("src")) {
        lobbyWaitUntil = Date.now() + 2500;
        setTimeout(updateLoader, 2520);
        prepareCamp();
      }
      if (!lobbyWasVisible) setTimeout(() => { if (location.hash === "#lobby") warmCommonScene(); }, 350);
      notifyView(campView, false);
      syncFullscreen();
      lobbyView.focus();
      updateLoader();
      return;
    }
    campView = clearFrame(campView);
    campReady = false;
    lobbyView = clearFrame(lobbyView);
    releaseScene(window.SCCutsceneIntro);
    if (openingRound) releaseScene(window.SCCutscene[openingRound.character]);
    updateLoader();
    window.dispatchEvent(new Event("sc-title-shown"));
    document.getElementById("btn-create").focus({ preventScroll: true });
  }

  function returnToLobby() {
    if (location.hash === "#lobby" && rooms.connected && openingRound
      && rooms.room?.players.some(player => player.id === rooms.playerId && player.inGame)) {
      releaseScene(window.SCCutscene[openingRound.character]);
      openingRound = null;
      rooms.action("return").catch(() => {});
    }
  }

  function sendCinematic() {
    if (!openingRound || cutsceneView?.hidden || !cutsceneView?.contentWindow) return;
    const round = rooms.room?.cinematic;
    if (round?.id !== openingRound.id) return;
    const startsAt = round.startAt && openingRound.offset !== undefined ? round.startAt - openingRound.offset : null;
    const phaseStartsAt = round.vote?.levelAt && openingRound.offset !== undefined
      ? round.vote.levelAt - openingRound.offset : null;
    send(cutsceneView.contentWindow, "cinematic-state", {
      ...round, startsAt, phaseStartsAt, levelReady, connected: rooms.connected, votePending: openingRound.votePending,
    });
  }

  function reportReady() {
    const round = openingRound;
    if (!round?.loaded || round.reported || !rooms.connected || rooms.room?.cinematic?.startAt) return;
    round.reported = true;
    rooms.action("cinematic-ready", { roundId: round.id }).catch(() => {
      round.reported = false;
      if (openingRound === round && rooms.connected) setTimeout(reportReady, 750);
    });
  }

  function reportLevelReady() {
    const round = openingRound;
    if (!round || levelReady !== true || round.levelReported || !rooms.connected
      || !location.hash.startsWith("#cutscene/") || rooms.room?.cinematic?.id !== round.id) return;
    round.levelReported = true;
    rooms.action("cinematic-level-ready", { roundId: round.id }).catch(() => {
      round.levelReported = false;
      if (openingRound === round && rooms.connected) setTimeout(reportLevelReady, 750);
    });
  }

  function voteCinematic(value) {
    const round = openingRound;
    if (!round || value?.roundId !== round.id || typeof value.vote !== "boolean" || round.votePending) return;
    round.votePending = true;
    sendCinematic();
    rooms.action("cinematic-vote", value).catch(error => {
      if (openingRound === round) showNotice(error.message);
    }).finally(() => {
      round.votePending = false;
      if (openingRound === round) sendCinematic();
    });
  }

  function syncCinematic() {
    if (!rooms.connected) {
      if (openingRound) {
        openingRound.reported = false;
        openingRound.levelReported = false;
        sendCinematic();
      }
      return;
    }
    const round = rooms.room?.cinematic;
    const player = rooms.room?.players.find(member => member.id === rooms.playerId);
    if (!round || !player?.inGame) {
      if (location.hash.startsWith("#cutscene/")) {
        if (openingRound) releaseScene(window.SCCutscene[openingRound.character]);
        history.replaceState(null, "", "#lobby");
        showCurrentScreen();
      }
      openingRound = null;
      return;
    }
    if (!openingRound && location.hash !== "#level-1" && cutscenePath(player.character)) {
      const next = openingRound = { id: round.id, character: player.character };
      const hash = "#cutscene/" + player.character;
      if (location.hash === "#lobby") history.pushState({ fromLobby: true }, "", hash);
      else history.replaceState({ fromLobby: true }, "", hash);
      showCurrentScreen();
      rooms.clockOffset().then(offset => { next.offset = offset; }, () => { next.offset = 0; })
        .then(sendCinematic);
    }
    sendCinematic();
    reportReady();
    reportLevelReady();
  }

  if (lobbyView) {
    rooms.events.addEventListener("notice", ({ detail }) => showNotice(detail));
    rooms.events.addEventListener("change", syncCinematic);
    rooms.events.addEventListener("lost", (event) => {
      history.replaceState(null, "", "#title");
      showCurrentScreen();
      showNotice(event.detail);
    });
    function routeChanged() {
      showCurrentScreen();
      returnToLobby();
      if (!openingRound && location.hash.startsWith("#cutscene/")) syncCinematic();
    }
    window.addEventListener("popstate", routeChanged);
    window.addEventListener("hashchange", routeChanged);
    document.addEventListener("DOMContentLoaded", () => {
      showCurrentScreen();
      rooms.restore();
      Promise.race([warmLobbyEntrance(), new Promise(resolve => setTimeout(resolve, 1900))]).finally(() => {
        booting = false;
        updateLoader();
        window.dispatchEvent(new CustomEvent("sc-frame-visibility", { detail: true }));
      });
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
    if (message?.survivalChronicles === "stage-ready" && message.value) {
      if (event.source === campView?.contentWindow && message.value.kind === "camp") campReady = true;
      if (event.source === lobbyView?.contentWindow && message.value.kind === "lobby") lobbyReady = true;
      if (event.source === levelOneView?.contentWindow && message.value.kind === "level") {
        levelReady = message.value.success;
        reportLevelReady();
        sendCinematic();
      }
      updateLoader();
      return;
    }
    const view = activeView();
    if (!view || event.source !== view.contentWindow || !message) return;
    switch (message.survivalChronicles) {
      case "mounted":
        syncFullscreen();
        notifyView(view, true);
        send(view.contentWindow, "audio-state", audioSettings.get());
        if (view === cutsceneView) sendCinematic();
        break;
      case "cinematic-loaded":
        if (view === cutsceneView && openingRound?.id === message.value) {
          openingRound.loaded = true;
          reportReady();
        }
        break;
      case "cinematic-vote":
        if (view === cutsceneView) voteCinematic(message.value);
        break;
      case "preload-level":
        if (view === cutsceneView && openingRound) prepareLevel(openingRound.character, message.value === "retry");
        break;
      case "toggle-fullscreen":
        toggleFullscreen();
        break;
      case "interaction":
        window.SCAudio?.startMusic();
        window.SCVoice?.unlockAudio?.();
        if (view === campView) window.SCCampSound?.unlock();
        if (autoFullscreen && !message.value?.microphone && navigator.userActivation?.isActive !== false) changeFullscreen(true);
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
          const { vote } = rooms.room?.cinematic ?? {};
          if (vote?.passed && (levelReady !== true || !vote.levelAt
            || Date.now() + (openingRound?.offset ?? 0) < vote.levelAt)) {
            sendCinematic();
            break;
          }
          const levelCharacter = location.hash.slice("#cutscene/".length);
          history.replaceState({ ...history.state, levelCharacter }, "", "#level-1");
          showCurrentScreen();
        }
        break;
      case "back": {
        const fromSideScreen = view === campView || view === cutsceneView || view === levelOneView;
        if ((view === cutsceneView || view === levelOneView) && rooms.room?.cinematic) {
          returnToLobbyAfterGame();
        } else if (fromSideScreen && history.state?.fromLobby) history.back();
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

  function returnToLobbyAfterGame() {
    history.replaceState(null, "", "#lobby");
    returnToLobby();
    showCurrentScreen();
  }

  function updateAudio(changes) {
    audioSettings.update(changes);
    if (embedded) send(window.parent, "audio-setting", changes);
  }

  window.SCSession = {
    sceneMedia: loadScene,
    stageReady(kind, success = true) {
      if (embedded) send(window.parent, "stage-ready", { kind, success });
    },
    cinematicLoaded(roundId) {
      if (embedded) send(window.parent, "cinematic-loaded", roundId);
    },
    voteCinematic(roundId, vote) {
      if (embedded) send(window.parent, "cinematic-vote", { roundId, vote });
    },
    preloadLevel(retry = false) {
      if (embedded) send(window.parent, "preload-level", retry ? "retry" : null);
    },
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
    withMicrophonePrompt,
    canRestoreFullscreen: () => fullscreenRestore,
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
    const muted = !audioSettings.get().master.muted;
    updateAudio({ master: { muted } });
    showNotice(muted ? "Som: desligado (M)" : "Som: ligado (M)");
  });

  if (embedded) {
    send(window.parent, "mounted");
    function reportInteraction(event) {
      if (event.type === "keydown" && (event.key === "Escape" || event.key === "F11" || event.ctrlKey || event.altKey || event.metaKey)) return;
      if (!event.target.closest?.("[data-fullscreen], #back-to-title, #go-to-camp")) {
        send(window.parent, "interaction", { microphone: Boolean(event.target.closest?.("[data-mic-permission]")) });
      }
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
