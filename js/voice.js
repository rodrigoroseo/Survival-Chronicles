const STORAGE_KEY = "sc_voice_settings";
const ICE_SERVERS = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];
const VALID_MODES = new Set(["off", "ptt", "always"]);
const embedded = window.parent !== window && new URLSearchParams(location.search).has("embedded");

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

function sanitizeSettings(raw) {
  const mode = VALID_MODES.has(raw?.mode) ? raw.mode : "always";
  const deviceId = typeof raw?.deviceId === "string" && raw.deviceId ? raw.deviceId : "default";
  const micVolume = Number.isFinite(raw?.micVolume) ? clamp(Math.round(raw.micVolume), 0, 100) : 100;
  return { mode, deviceId, micVolume };
}

function readSettings() {
  try {
    return sanitizeSettings(JSON.parse(localStorage.getItem(STORAGE_KEY)));
  } catch {
    return sanitizeSettings(null);
  }
}

function makeImpulse(ctx, duration, decay, preDelay, darkness) {
  const rate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(rate * duration));
  const pre = Math.floor(rate * preDelay);
  const buffer = ctx.createBuffer(2, length, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let lp = 0;
    for (let i = pre; i < length; i++) {
      const t = (i - pre) / Math.max(1, length - pre);
      const env = Math.pow(1 - t, decay);
      const white = Math.random() * 2 - 1;
      lp += (white - lp) * darkness;
      data[i] = lp * env * 0.48;
    }
  }
  return buffer;
}

function makeRadioCurve() {
  const samples = 256;
  const curve = new Float32Array(samples);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = Math.tanh(x * 2.15);
  }
  return curve;
}

function isPttEvent(event) {
  return event.key === "'";
}

function createVoiceEngine() {
  const rooms = window.SCRooms;
  const events = new EventTarget();
  const AudioContextType = window.AudioContext || window.webkitAudioContext;

  let settings = readSettings();
  let permission = navigator.mediaDevices?.getUserMedia ? "prompt" : "unavailable";
  let devices = [];
  let micLevel = 0;
  let micActive = false;
  let micStream = null;
  let micCtx = null;
  let micSource = null;
  let micGain = null;
  let micAnalyser = null;
  let micDest = null;
  let outgoingTrack = null;
  let capturePromise = null;
  let captureDeviceAttempt = null;
  let meterTimer = null;

  let playCtx = null;
  let outdoorConv = null;
  let indoorConv = null;
  let radioCurve = null;
  let radioNoise = null;
  let radioNoiseGain = null;

  const pttCodes = new Set();
  const peers = new Map();
  const peerPrefs = new Map();
  const remoteTx = new Map();
  const activeRadios = new Map();
  let lastTx = { speaking: false, radio: false };
  let levelState = { active: false, cameraX: 0, sceneWidth: 1280, listenerX: 0, indoors: false, remotes: [] };

  const emit = (name, detail) => events.dispatchEvent(new CustomEvent(name, { detail }));
  const emitState = () => emit("change", getState());

  function saveSettings(next) {
    settings = next;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)); } catch {}
    emitState();
  }

  function getPeerPref(id) {
    let pref = peerPrefs.get(id);
    if (!pref) {
      pref = { volume: 100, muted: false };
      peerPrefs.set(id, pref);
    }
    return pref;
  }

  function getState() {
    const roster = rooms?.room?.players || [];
    const others = roster.filter(p => p.id !== rooms.playerId).map(p => ({
      id: p.id,
      name: p.name,
      character: p.character,
      online: p.online,
      ...getPeerPref(p.id),
      speaking: Boolean(remoteTx.get(p.id)?.speaking),
      radio: activeRadios.has(p.id),
    }));
    return {
      ...settings,
      permission,
      devices,
      pttHeld: pttCodes.size > 0,
      micActive,
      micLevel,
      peers: others,
    };
  }

  function ensurePlayContext() {
    if (!playCtx && AudioContextType) {
      playCtx = new AudioContextType();
      outdoorConv = playCtx.createConvolver();
      outdoorConv.buffer = makeImpulse(playCtx, 0.72, 2.8, 0.024, 0.28);
      indoorConv = playCtx.createConvolver();
      indoorConv.buffer = makeImpulse(playCtx, 0.44, 2.2, 0.008, 0.42);
      const outWet = playCtx.createGain();
      outWet.gain.value = 0.65;
      const inWet = playCtx.createGain();
      inWet.gain.value = 0.72;
      outdoorConv.connect(outWet);
      indoorConv.connect(inWet);
      outWet.connect(playCtx.destination);
      inWet.connect(playCtx.destination);

      radioCurve = makeRadioCurve();

      const len = Math.floor(playCtx.sampleRate * 1.5);
      const noiseBuf = playCtx.createBuffer(1, len, playCtx.sampleRate);
      const ch = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
      radioNoise = playCtx.createBufferSource();
      radioNoise.buffer = noiseBuf;
      radioNoise.loop = true;
      const noiseFilter = playCtx.createBiquadFilter();
      noiseFilter.type = "bandpass";
      noiseFilter.frequency.value = 1550;
      noiseFilter.Q.value = 1.2;
      radioNoiseGain = playCtx.createGain();
      radioNoiseGain.gain.value = 0;
      radioNoise.connect(noiseFilter);
      noiseFilter.connect(radioNoiseGain);
      radioNoiseGain.connect(playCtx.destination);
      radioNoise.start();
    }
    if (playCtx?.state === "suspended") playCtx.resume().catch(() => {});
    return playCtx;
  }

  function unlockAudio() {
    ensurePlayContext();
    if (micCtx?.state === "suspended") micCtx.resume().catch(() => {});
    for (const peer of peers.values()) peer.pokeAudio?.();
  }

  async function refreshDevices() {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      const inputs = all.filter(d => d.kind === "audioinput");
      let unnamed = 0;
      devices = inputs.map(d => ({
        deviceId: d.deviceId,
        label: d.label || `Microfone ${++unnamed}`,
      }));
      if (settings.deviceId !== "default" && devices.length && !devices.some(d => d.deviceId === settings.deviceId)) {
        saveSettings({ ...settings, deviceId: "default" });
      } else {
        emitState();
      }
    } catch {}
  }

  function applyOutgoingGate() {
    const pttHeld = pttCodes.size > 0;
    const canCapture = Boolean(outgoingTrack) && permission === "granted";
    const transmitting = canCapture && (settings.mode === "always" || (settings.mode === "ptt" && pttHeld));
    const radio = canCapture && settings.mode !== "off" && pttHeld;
    micActive = transmitting;
    if (outgoingTrack) outgoingTrack.enabled = transmitting;
    if (micGain && micCtx) {
      const gain = transmitting ? (settings.micVolume / 100) * 1.25 : 0;
      micGain.gain.setTargetAtTime(gain, micCtx.currentTime, 0.018);
    }
    if (rooms?.connected && (lastTx.speaking !== transmitting || lastTx.radio !== radio)) {
      lastTx = { speaking: transmitting, radio };
      rooms.sendVoice({ k: "tx", speaking: transmitting, radio });
    }
    if (!transmitting && micLevel !== 0) micLevel = 0;
    emitState();
  }

  async function attachStream(stream) {
    if (micStream) {
      for (const track of micStream.getTracks()) track.stop();
    }
    micStream = stream;
    if (!micCtx && AudioContextType) {
      micCtx = new AudioContextType();
      micGain = micCtx.createGain();
      micAnalyser = micCtx.createAnalyser();
      micAnalyser.fftSize = 256;
      micDest = micCtx.createMediaStreamDestination();
      micGain.connect(micAnalyser);
      micGain.connect(micDest);
    }
    if (micSource) micSource.disconnect();
    if (micCtx && micGain && micDest) {
      if (micCtx.state === "suspended") micCtx.resume().catch(() => {});
      micSource = micCtx.createMediaStreamSource(stream);
      micSource.connect(micGain);
      outgoingTrack = micDest.stream.getAudioTracks()[0] || null;
    } else {
      outgoingTrack = stream.getAudioTracks()[0] || null;
    }
    for (const peer of peers.values()) await peer.setTrack(outgoingTrack);
    applyOutgoingGate();
    startMeterLoop();
  }

  function startMeterLoop() {
    if (meterTimer || !micAnalyser) return;
    const bins = new Uint8Array(micAnalyser.frequencyBinCount);
    meterTimer = setInterval(() => {
      if (!micAnalyser || !micActive) {
        if (micLevel !== 0) {
          micLevel = 0;
          emit("level", 0);
        }
        return;
      }
      micAnalyser.getByteTimeDomainData(bins);
      let peak = 0;
      for (let i = 0; i < bins.length; i++) {
        const v = Math.abs((bins[i] - 128) / 128);
        if (v > peak) peak = v;
      }
      const next = Math.min(100, Math.round(peak * 180));
      if (next !== micLevel) {
        micLevel = next;
        emit("level", next);
      }
    }, 90);
  }

  async function requestPermission(force = false) {
    if (!navigator.mediaDevices?.getUserMedia) {
      permission = "unavailable";
      emitState();
      return false;
    }
    if (capturePromise && !force && captureDeviceAttempt === settings.deviceId) return capturePromise;
    const targetDevice = settings.deviceId;
    captureDeviceAttempt = targetDevice;
    const constraints = {
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        ...(targetDevice && targetDevice !== "default" ? { deviceId: { exact: targetDevice } } : {}),
      },
    };
    capturePromise = (async () => {
      try {
        let stream;
        try {
          stream = await navigator.mediaDevices.getUserMedia(constraints);
        } catch (err) {
          if (targetDevice && targetDevice !== "default" && (err.name === "OverconstrainedError" || err.name === "NotFoundError")) {
            saveSettings({ ...settings, deviceId: "default" });
            stream = await navigator.mediaDevices.getUserMedia({
              audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
            });
          } else {
            throw err;
          }
        }
        permission = "granted";
        await attachStream(stream);
        await refreshDevices();
        return true;
      } catch (err) {
        permission = err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError" ? "denied" : "unavailable";
        await refreshDevices();
        emitState();
        return false;
      } finally {
        capturePromise = null;
      }
    })();
    return capturePromise;
  }

  function ensureMicPermission() {
    if (permission === "granted" && outgoingTrack) return Promise.resolve(true);
    return requestPermission(false);
  }

  function buildPeerGraph(stream) {
    const ctx = ensurePlayContext();
    const el = document.createElement("audio");
    el.autoplay = true;
    el.muted = true;
    el.playsInline = true;
    el.srcObject = stream;
    el.play().catch(() => {});

    if (!ctx) {
      el.muted = false;
      return {
        pokeAudio: () => el.play().catch(() => {}),
        apply: ({ userGain, muted }) => { el.volume = muted ? 0 : clamp(userGain, 0, 1); },
        destroy: () => { el.srcObject = null; el.remove(); },
      };
    }

    const source = ctx.createMediaStreamSource(stream);
    const userGain = ctx.createGain();
    userGain.gain.value = 1;

    // Lobby / normal direct branch
    const lobbyGain = ctx.createGain();
    lobbyGain.gain.value = levelState.active ? 0 : 1;

    // Proximity + environment branch
    const proxHP = ctx.createBiquadFilter();
    proxHP.type = "highpass";
    proxHP.frequency.value = 85;
    const proxLP = ctx.createBiquadFilter();
    proxLP.type = "lowpass";
    proxLP.frequency.value = 18000;
    const proxPanner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    const proxGain = ctx.createGain();
    proxGain.gain.value = 0;
    const outdoorSend = ctx.createGain();
    outdoorSend.gain.value = 0;
    const indoorSend = ctx.createGain();
    indoorSend.gain.value = 0;

    // Radio branch
    const radioHP = ctx.createBiquadFilter();
    radioHP.type = "highpass";
    radioHP.frequency.value = 430;
    radioHP.Q.value = 0.85;
    const radioBP = ctx.createBiquadFilter();
    radioBP.type = "bandpass";
    radioBP.frequency.value = 1480;
    radioBP.Q.value = 0.95;
    const radioLP = ctx.createBiquadFilter();
    radioLP.type = "lowpass";
    radioLP.frequency.value = 2850;
    const radioShaper = ctx.createWaveShaper();
    radioShaper.curve = radioCurve;
    radioShaper.oversample = "2x";
    const radioComp = ctx.createDynamicsCompressor();
    radioComp.threshold.value = -22;
    radioComp.ratio.value = 6;
    const radioGain = ctx.createGain();
    radioGain.gain.value = 0;

    source.connect(userGain);
    userGain.connect(lobbyGain);
    lobbyGain.connect(ctx.destination);

    userGain.connect(proxHP);
    proxHP.connect(proxLP);
    let proxTail = proxLP;
    if (proxPanner) {
      proxLP.connect(proxPanner);
      proxTail = proxPanner;
    }
    proxTail.connect(proxGain);
    proxGain.connect(ctx.destination);
    proxGain.connect(outdoorSend);
    proxGain.connect(indoorSend);
    outdoorSend.connect(outdoorConv);
    indoorSend.connect(indoorConv);

    userGain.connect(radioHP);
    radioHP.connect(radioBP);
    radioBP.connect(radioLP);
    radioLP.connect(radioShaper);
    radioShaper.connect(radioComp);
    radioComp.connect(radioGain);
    radioGain.connect(ctx.destination);

    return {
      pokeAudio: () => {
        if (el.paused) el.play().catch(() => {});
      },
      apply({ masterGain, lobby, prox, cutoff, pan, outdoorWet, indoorWet, radio }) {
        const now = ctx.currentTime;
        userGain.gain.setTargetAtTime(masterGain, now, 0.03);
        lobbyGain.gain.setTargetAtTime(lobby, now, 0.04);
        proxGain.gain.setTargetAtTime(prox, now, 0.04);
        proxLP.frequency.setTargetAtTime(cutoff, now, 0.05);
        if (proxPanner) proxPanner.pan.setTargetAtTime(pan, now, 0.04);
        outdoorSend.gain.setTargetAtTime(outdoorWet, now, 0.05);
        indoorSend.gain.setTargetAtTime(indoorWet, now, 0.05);
        radioGain.gain.setTargetAtTime(radio, now, 0.025);
      },
      destroy() {
        el.srcObject = null;
        el.remove();
        for (const node of [
          source, userGain, lobbyGain, proxHP, proxLP, proxPanner, proxGain,
          outdoorSend, indoorSend, radioHP, radioBP, radioLP, radioShaper, radioComp, radioGain,
        ]) {
          try { node?.disconnect(); } catch {}
        }
      },
    };
  }

  function createPeer(player) {
    const id = player.id;
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    const polite = rooms.playerId > id;
    const pendingCandidates = [];
    let makingOffer = false;
    let ignoreOffer = false;
    let transceiver = null;
    let graph = null;

    if (outgoingTrack) {
      const sender = pc.addTrack(outgoingTrack, micDest?.stream || micStream);
      transceiver = pc.getTransceivers().find(t => t.sender === sender) || null;
    } else {
      transceiver = pc.addTransceiver("audio", { direction: "sendrecv" });
    }

    pc.onicecandidate = ({ candidate }) => {
      if (candidate) rooms.sendVoice({ k: "sig", to: id, kind: "ice", payload: candidate.toJSON() });
    };

    pc.onnegotiationneeded = async () => {
      if (rooms.playerId >= id) return;
      try {
        makingOffer = true;
        await pc.setLocalDescription();
        rooms.sendVoice({ k: "sig", to: id, kind: "offer", payload: pc.localDescription.toJSON() });
      } catch {} finally {
        makingOffer = false;
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === "failed" && rooms.playerId < id) {
        try { pc.restartIce(); } catch {}
      }
    };

    pc.ontrack = (event) => {
      const stream = event.streams?.[0] || new MediaStream([event.track]);
      graph?.destroy();
      graph = buildPeerGraph(stream);
      updateRouting();
    };

    async function setTrack(track) {
      if (!transceiver?.sender) return;
      try { await transceiver.sender.replaceTrack(track); } catch {}
    }

    async function handleSignal(kind, payload) {
      if (kind === "ice") {
        if (!payload) return;
        if (!pc.remoteDescription) {
          pendingCandidates.push(payload);
          return;
        }
        try { await pc.addIceCandidate(payload); } catch (err) {
          if (!ignoreOffer) console.warn("ICE error", err);
        }
        return;
      }
      const offerCollision = kind === "offer" && (makingOffer || pc.signalingState !== "stable");
      ignoreOffer = !polite && offerCollision;
      if (ignoreOffer) return;
      try {
        await pc.setRemoteDescription(payload);
        while (pendingCandidates.length) {
          const cand = pendingCandidates.shift();
          try { await pc.addIceCandidate(cand); } catch {}
        }
        if (kind === "offer") {
          await pc.setLocalDescription();
          rooms.sendVoice({ k: "sig", to: id, kind: "answer", payload: pc.localDescription.toJSON() });
        }
      } catch (err) {
        console.warn("WebRTC signal error", err);
      }
    }

    function applyAudio(params) {
      graph?.apply(params);
    }

    function pokeAudio() {
      graph?.pokeAudio();
    }

    function destroy() {
      graph?.destroy();
      graph = null;
      pc.onicecandidate = null;
      pc.onnegotiationneeded = null;
      pc.ontrack = null;
      pc.close();
    }

    // Inicia negociação de forma determinística pelo menor ID.
    if (rooms.playerId < id) {
      queueMicrotask(async () => {
        if (pc.signalingState !== "stable" || pc.localDescription) return;
        try {
          makingOffer = true;
          await pc.setLocalDescription();
          rooms.sendVoice({ k: "sig", to: id, kind: "offer", payload: pc.localDescription.toJSON() });
        } catch {} finally {
          makingOffer = false;
        }
      });
    }

    return { id, setTrack, handleSignal, applyAudio, pokeAudio, destroy };
  }

  function reconcilePeers() {
    if (!rooms?.connected || !rooms.room) {
      for (const peer of peers.values()) peer.destroy();
      peers.clear();
      remoteTx.clear();
      if (activeRadios.size) {
        activeRadios.clear();
        emit("radio-change", []);
      }
      emitState();
      return;
    }
    const roster = rooms.room.players || [];
    const activeOnline = new Map(roster.filter(p => p.id !== rooms.playerId && p.online).map(p => [p.id, p]));
    for (const [id, peer] of peers) {
      if (!activeOnline.has(id)) {
        peer.destroy();
        peers.delete(id);
        remoteTx.delete(id);
      }
    }
    for (const [id, player] of activeOnline) {
      if (player.voice && !remoteTx.has(id)) remoteTx.set(id, { ...player.voice });
      if (!peers.has(id)) peers.set(id, createPeer(player));
    }
    // Reenvia estado atual de transmissão ao conectar/entrar na sala.
    if (lastTx.speaking || lastTx.radio) rooms.sendVoice({ k: "tx", ...lastTx });
    updateRouting();
    emitState();
  }

  function updateRouting() {
    const rosterMap = new Map((rooms?.room?.players || []).map(p => [p.id, p]));
    const remoteMap = new Map((levelState.remotes || []).map(r => [r.id, r]));
    const effectsGain = window.SCAudioSettings ? window.SCAudioSettings.gain("effects") : 1;
    const prevRadios = new Set(activeRadios.keys());
    let newBeep = false;
    const nextRadios = new Map();

    for (const [id, peer] of peers) {
      const pref = getPeerPref(id);
      const muted = pref.muted || pref.volume <= 0;
      const masterGain = muted ? 0 : (pref.volume / 100) * 1.25;
      if (!levelState.active) {
        peer.applyAudio({ masterGain, lobby: 1, prox: 0, cutoff: 18000, pan: 0, outdoorWet: 0, indoorWet: 0, radio: 0 });
        continue;
      }
      const remote = remoteMap.get(id);
      const tx = remoteTx.get(id) || { speaking: false, radio: false };
      if (!remote) {
        // Caso o jogador remoto ainda não tenha enviado pacote de fase, permite rádio se estiver pressionando PTT.
        if (tx.radio && !muted) {
          const info = rosterMap.get(id);
          nextRadios.set(id, { id, name: info?.name || "Aliado", character: info?.character || "dante" });
          if (!prevRadios.has(id)) newBeep = true;
          peer.applyAudio({ masterGain, lobby: 0, prox: 0, cutoff: 18000, pan: 0, outdoorWet: 0, indoorWet: 0, radio: 1 });
        } else {
          peer.applyAudio({ masterGain, lobby: 0, prox: 0, cutoff: 18000, pan: 0, outdoorWet: 0, indoorWet: 0, radio: 0 });
        }
        continue;
      }

      const sameSpace = Boolean(remote.inside) === Boolean(levelState.indoors);
      const onScreen = sameSpace && remote.x >= levelState.cameraX - 28 && remote.x <= levelState.cameraX + levelState.sceneWidth + 28;
      if (onScreen) {
        const dist = Math.abs(remote.x - levelState.listenerX);
        const maxHear = Math.max(levelState.sceneWidth * 0.72, 950);
        const norm = clamp((dist - 140) / Math.max(120, maxHear - 140), 0, 1);
        const prox = Math.pow(1 - norm, 1.45);
        const cutoff = 18000 - norm * 13800;
        const pan = clamp((remote.x - levelState.listenerX) / 680, -0.88, 0.88);
        const outdoorWet = levelState.indoors ? 0 : 0.14 + norm * 0.22;
        const indoorWet = levelState.indoors ? 0.30 : 0;
        peer.applyAudio({ masterGain, lobby: 0, prox, cutoff, pan, outdoorWet, indoorWet, radio: 0 });
      } else if (tx.radio && !muted) {
        nextRadios.set(id, { id, name: remote.name, character: remote.character });
        if (!prevRadios.has(id)) newBeep = true;
        peer.applyAudio({ masterGain, lobby: 0, prox: 0, cutoff: 18000, pan: 0, outdoorWet: 0, indoorWet: 0, radio: 1 });
      } else {
        peer.applyAudio({ masterGain, lobby: 0, prox: 0, cutoff: 18000, pan: 0, outdoorWet: 0, indoorWet: 0, radio: 0 });
      }
    }

    if (radioNoiseGain && playCtx) {
      const staticGain = levelState.active && nextRadios.size > 0 ? 0.012 * effectsGain : 0;
      radioNoiseGain.gain.setTargetAtTime(staticGain, playCtx.currentTime, 0.03);
    }

    // Mantém ordem de entrada; quem começou por último fica no final (destaque no HUD).
    let changed = activeRadios.size !== nextRadios.size;
    for (const key of activeRadios.keys()) {
      if (!nextRadios.has(key)) {
        activeRadios.delete(key);
        changed = true;
      }
    }
    for (const [key, value] of nextRadios) {
      const existing = activeRadios.get(key);
      if (!existing || existing.name !== value.name || existing.character !== value.character) {
        activeRadios.set(key, value);
        changed = true;
      }
    }

    if (changed) {
      emit("radio-change", [...activeRadios.values()]);
      emitState();
    }
    if (newBeep) emit("radio-beep");
  }

  function setPttKey(code, active) {
    const had = pttCodes.size > 0;
    if (active) pttCodes.add(code);
    else pttCodes.delete(code);
    if ((pttCodes.size > 0) !== had) applyOutgoingGate();
  }

  function clearPtt() {
    if (!pttCodes.size) return;
    pttCodes.clear();
    applyOutgoingGate();
  }

  if (rooms) {
    rooms.events.addEventListener("change", reconcilePeers);
    rooms.events.addEventListener("accepted", reconcilePeers);
    rooms.events.addEventListener("voice", ({ detail }) => {
      if (detail.k === "sig") {
        peers.get(detail.from)?.handleSignal(detail.kind, detail.payload);
      } else if (detail.k === "tx") {
        remoteTx.set(detail.id, { speaking: detail.speaking, radio: detail.radio });
        updateRouting();
        emitState();
      }
    });
  }

  navigator.mediaDevices?.addEventListener?.("devicechange", refreshDevices);
  refreshDevices();

  window.addEventListener("pointerdown", unlockAudio, true);
  window.addEventListener("keydown", unlockAudio, true);
  window.addEventListener("sc-audio-state", updateRouting);
  window.addEventListener("blur", clearPtt);
  document.addEventListener("visibilitychange", () => { if (document.hidden) clearPtt(); });

  window.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
    if (event.target?.closest?.("input, textarea, select, [contenteditable]")) return;
    if (document.querySelector("dialog[open]")) return;
    if (isPttEvent(event)) {
      event.preventDefault();
      if (!event.repeat) setPttKey(event.code, true);
    }
  }, true);

  window.addEventListener("keyup", (event) => {
    if (pttCodes.has(event.code)) setPttKey(event.code, false);
  });

  return {
    events,
    getState,
    ensureMicPermission,
    requestPermission,
    refreshDevices,
    setPttKey,
    clearPtt,
    setMode(mode) {
      if (!VALID_MODES.has(mode) || mode === settings.mode) return;
      saveSettings({ ...settings, mode });
      if (mode !== "off" && permission !== "granted") requestPermission(false);
      applyOutgoingGate();
    },
    setDevice(deviceId) {
      const next = typeof deviceId === "string" && deviceId ? deviceId : "default";
      if (next === settings.deviceId) return;
      saveSettings({ ...settings, deviceId: next });
      if (permission === "granted" || settings.mode !== "off") requestPermission(true);
    },
    setMicVolume(volume) {
      const next = clamp(Math.round(volume), 0, 100);
      if (next === settings.micVolume) return;
      saveSettings({ ...settings, micVolume: next });
      applyOutgoingGate();
    },
    setPeerVolume(id, volume) {
      const pref = getPeerPref(id);
      const next = clamp(Math.round(volume), 0, 100);
      if (pref.volume === next) return;
      pref.volume = next;
      updateRouting();
      emitState();
    },
    setPeerMuted(id, muted) {
      const pref = getPeerPref(id);
      const next = Boolean(muted);
      if (pref.muted === next) return;
      pref.muted = next;
      updateRouting();
      emitState();
    },
    setLevelState(next) {
      levelState = next?.active ? next : { active: false, cameraX: 0, sceneWidth: 1280, listenerX: 0, indoors: false, remotes: [] };
      updateRouting();
    },
  };
}

if (embedded) {
  let parentVoice = null;
  try { parentVoice = window.parent.SCVoice || null; } catch {}
  if (parentVoice) {
    const heldCodes = new Set();
    const onKeyDown = (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
      if (event.target?.closest?.("input, textarea, select, [contenteditable]")) return;
      if (document.querySelector("dialog[open]")) return;
      if (isPttEvent(event)) {
        event.preventDefault();
        if (!event.repeat) {
          heldCodes.add(event.code);
          parentVoice.setPttKey(event.code, true);
        }
      }
    };
    const releaseCode = (code) => {
      if (!heldCodes.delete(code)) return;
      parentVoice.setPttKey(code, false);
    };
    const onKeyUp = (event) => releaseCode(event.code);
    const releaseAll = () => {
      for (const code of [...heldCodes]) releaseCode(code);
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", releaseAll);
    window.addEventListener("pagehide", () => {
      releaseAll();
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", releaseAll);
    }, { once: true });
    window.SCVoice = parentVoice;
  } else {
    window.SCVoice = createVoiceEngine();
  }
} else {
  window.SCVoice = createVoiceEngine();
}
