const STORAGE_KEY = "sc_voice_settings";
const SETTINGS_VERSION = 2;
const NORMAL_VOLUME = 50;
const MIC_REFERENCE_GAIN = 2.8;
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
  const micVolume = Number.isFinite(raw?.micVolume)
    ? clamp(Math.round(raw.micVolume / (raw.version === SETTINGS_VERSION ? 1 : 2)), 0, 100)
    : NORMAL_VOLUME;
  return { mode, deviceId, micVolume, noiseSuppression: raw?.noiseSuppression === true };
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
  let rawTrack = null;
  let micCtx = null;
  let micSource = null;
  let micHighPass = null;
  let micGain = null;
  let transmitGain = null;
  let monitorGain = null;
  let monitorRequest = null;
  let monitoring = false;
  let micAnalyser = null;
  let micDest = null;
  let outgoingTrack = null;
  let outgoingStream = null;
  let capturePromise = null;
  let captureSequence = 0;
  let captureDeviceAttempt = null;
  let meterTimer = null;

  let playCtx = null;
  let outdoorConv = null;
  let indoorConv = null;
  let radioCurve = null;
  let radioNoise = null;
  let radioNoiseGain = null;
  let sinkContainer = null;

  const pttCodes = new Set();
  const peers = new Map();
  const peerPrefs = new Map();
  const remoteTx = new Map();
  const activeRadios = new Map();
  const pendingSignals = new Map();
  let lastTx = { speaking: false, radio: false };
  let levelState = { active: false, cameraX: 0, sceneWidth: 1280, listenerX: 0, indoors: false, remotes: [] };

  const emit = (name, detail) => events.dispatchEvent(new CustomEvent(name, { detail }));
  const emitState = () => emit("change", getState());

  function saveSettings(next) {
    settings = next;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...settings, version: SETTINGS_VERSION })); } catch {}
    emitState();
  }

  function getPeerPref(id) {
    let pref = peerPrefs.get(id);
    if (!pref) {
      pref = { volume: NORMAL_VOLUME, muted: false };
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
      connection: peers.get(p.id)?.status?.() || (p.online ? "connecting" : "offline"),
    }));
    return {
      ...settings,
      permission,
      devices,
      pttHeld: pttCodes.size > 0,
      micActive,
      micLevel,
      monitorEnabled: Boolean(monitorRequest),
      monitoring,
      canMonitor: Boolean(AudioContextType),
      canSuppressNoise: Boolean(navigator.mediaDevices?.getSupportedConstraints?.().noiseSuppression),
      peers: others,
    };
  }

  function ensureSinkContainer() {
    if (!sinkContainer && document.body) {
      sinkContainer = document.createElement("div");
      sinkContainer.id = "sc-voice-sinks";
      sinkContainer.hidden = true;
      sinkContainer.setAttribute("aria-hidden", "true");
      document.body.append(sinkContainer);
    }
    return sinkContainer;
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

      playCtx.addEventListener("statechange", () => updateRouting());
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
      devices = inputs.filter(device => device.deviceId).map(d => ({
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

  async function watchPermission() {
    if (permission === "unavailable") return;
    try {
      const status = await navigator.permissions.query({ name: "microphone" });
      function sync() {
        permission = status.state;
        if (permission !== "granted") monitorRequest = null;
        applyOutgoingGate();
        refreshDevices();
        if (permission === "granted" && rooms?.connected && settings.mode !== "off") ensureMicPermission();
      }
      status.addEventListener("change", sync);
      sync();
    } catch {
      // A captura informa a permissão nos navegadores sem consulta de microfone.
      refreshDevices();
    }
  }

  async function syncOutgoingTrack() {
    if (!rawTrack) {
      outgoingTrack = null;
      outgoingStream = null;
      return;
    }
    const nextTrack = micDest?.stream.getAudioTracks()[0] ?? rawTrack;
    const nextStream = nextTrack === rawTrack ? micStream : micDest.stream;
    if (nextTrack === outgoingTrack) return;
    outgoingTrack = nextTrack;
    outgoingStream = nextStream;
    for (const peer of peers.values()) await peer.setTrack(outgoingTrack, outgoingStream);
    applyOutgoingGate();
  }

  function applyOutgoingGate() {
    const pttHeld = pttCodes.size > 0;
    const canCapture = Boolean(rawTrack) && permission === "granted";
    const transmitting = canCapture && settings.micVolume > 0 && (settings.mode === "always" || (settings.mode === "ptt" && pttHeld));
    const radio = canCapture && settings.micVolume > 0 && settings.mode !== "off" && pttHeld;
    micActive = transmitting;
    monitoring = Boolean(monitorRequest && canCapture && outgoingTrack && outgoingTrack !== rawTrack
      && micCtx?.state === "running");
    if (rawTrack) rawTrack.enabled = transmitting || monitoring;
    if (outgoingTrack && outgoingTrack !== rawTrack) outgoingTrack.enabled = transmitting;
    if (micGain && micCtx) {
      micGain.gain.setTargetAtTime(MIC_REFERENCE_GAIN * settings.micVolume / NORMAL_VOLUME, micCtx.currentTime, 0.018);
      transmitGain.gain.setTargetAtTime(Number(transmitting), micCtx.currentTime, 0.018);
      applyMonitorVolume();
    }
    if (rooms?.connected && (lastTx.speaking !== transmitting || lastTx.radio !== radio)) {
      lastTx = { speaking: transmitting, radio };
      rooms.sendVoice({ k: "tx", speaking: transmitting, radio });
    }
    if (!transmitting && !monitoring && micLevel !== 0) micLevel = 0;
    emitState();
  }

  function applyMonitorVolume() {
    if (!monitorGain) return;
    const outputGain = window.SCAudioSettings?.gain("master") ?? 1;
    monitorGain.gain.setTargetAtTime(monitoring ? outputGain * .35 : 0, micCtx.currentTime, .025);
  }

  function setMicMonitor(owner, enabled) {
    if (!enabled) {
      if (monitorRequest?.owner !== owner) return;
      monitorRequest = null;
      applyOutgoingGate();
      return;
    }
    if (permission !== "granted" || !AudioContextType) return;
    const request = monitorRequest = { owner };
    unlockAudio();
    applyOutgoingGate();
    ensureMicPermission().then(ready => {
      if (monitorRequest !== request) return;
      if (!ready) setMicMonitor(owner, false);
      else unlockAudio();
    });
  }

  async function attachStream(stream) {
    if (micStream) {
      for (const track of micStream.getTracks()) track.stop();
    }
    micStream = stream;
    const track = rawTrack = stream.getAudioTracks()[0] ?? null;
    track?.addEventListener("ended", () => {
      if (rawTrack !== track) return;
      rawTrack = null;
      monitorRequest = null;
      applyOutgoingGate();
    }, { once: true });
    if (!micCtx && AudioContextType) {
      micCtx = new AudioContextType();
      micHighPass = micCtx.createBiquadFilter();
      micHighPass.type = "highpass";
      micHighPass.frequency.value = 75;
      micHighPass.Q.value = .707;
      micGain = micCtx.createGain();
      const limiter = micCtx.createDynamicsCompressor();
      limiter.threshold.value = -12;
      limiter.knee.value = 8;
      limiter.ratio.value = 10;
      limiter.attack.value = .003;
      limiter.release.value = .15;
      transmitGain = micCtx.createGain();
      transmitGain.gain.value = 0;
      monitorGain = micCtx.createGain();
      monitorGain.gain.value = 0;
      micAnalyser = micCtx.createAnalyser();
      micAnalyser.fftSize = 256;
      micDest = micCtx.createMediaStreamDestination();
      const silent = micCtx.createGain();
      silent.gain.value = 0;
      micHighPass.connect(micGain).connect(limiter);
      limiter.connect(micAnalyser);
      limiter.connect(transmitGain).connect(micDest);
      limiter.connect(monitorGain).connect(micCtx.destination);
      micAnalyser.connect(silent);
      silent.connect(micCtx.destination);
      micCtx.addEventListener("statechange", applyOutgoingGate);
    }
    if (micSource) micSource.disconnect();
    if (micCtx && micGain) {
      if (micCtx.state === "suspended") micCtx.resume().catch(() => {});
      micSource = micCtx.createMediaStreamSource(stream);
      micSource.connect(micHighPass);
    }
    outgoingTrack = null;
    applyOutgoingGate();
    await syncOutgoingTrack();
    applyOutgoingGate();
    startMeterLoop();
  }

  function startMeterLoop() {
    if (meterTimer || !micAnalyser) return;
    const samples = new Float32Array(micAnalyser.fftSize);
    meterTimer = setInterval(() => {
      if (!micAnalyser || (!micActive && !monitoring) || micCtx?.state !== "running") {
        if (micLevel !== 0) {
          micLevel = 0;
          emit("level", 0);
        }
        return;
      }
      micAnalyser.getFloatTimeDomainData(samples);
      let energy = 0;
      for (const sample of samples) energy += sample * sample;
      const db = 20 * Math.log10(Math.max(.00001, Math.sqrt(energy / samples.length)));
      const target = clamp((db + 54) * 100 / 48, 0, 100);
      const next = Math.round(Math.max(target, micLevel * .73));
      if (next !== micLevel) {
        micLevel = next;
        emit("level", next);
      }
    }, 90);
  }

  async function requestPermission(force = false, allowPrompt = false) {
    if (!navigator.mediaDevices?.getUserMedia) {
      permission = "unavailable";
      emitState();
      return false;
    }
    if (!allowPrompt && permission !== "granted") return false;
    if (!force && rawTrack?.readyState === "live" && permission === "granted") return true;
    if (capturePromise && captureDeviceAttempt === settings.deviceId) return capturePromise;
    const targetDevice = settings.deviceId;
    const attempt = ++captureSequence;
    captureDeviceAttempt = targetDevice;
    const audioConstraints = {
      echoCancellation: true,
      noiseSuppression: settings.noiseSuppression,
      autoGainControl: !AudioContextType,
      channelCount: { ideal: 1 },
    };
    const capture = async () => {
      const device = targetDevice !== "default" ? { deviceId: { exact: targetDevice } } : {};
      try {
        return await navigator.mediaDevices.getUserMedia({ audio: { ...audioConstraints, ...device } });
      } catch (error) {
        if (!device.deviceId || !["OverconstrainedError", "NotFoundError"].includes(error.name)) throw error;
        saveSettings({ ...settings, deviceId: "default" });
        return navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
      }
    };
    const withPrompt = allowPrompt && permission !== "granted" && window.SCSession?.withMicrophonePrompt;
    capturePromise = (async () => {
      try {
        const stream = await (withPrompt ? withPrompt(capture) : capture());
        if (attempt !== captureSequence) {
          for (const track of stream.getTracks()) track.stop();
          return false;
        }
        permission = "granted";
        await attachStream(stream);
        await refreshDevices();
        return true;
      } catch (err) {
        if (attempt !== captureSequence) return false;
        permission = err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError" ? "denied" : "unavailable";
        await refreshDevices();
        emitState();
        return false;
      } finally {
        if (attempt === captureSequence) capturePromise = null;
      }
    })();
    return capturePromise;
  }

  function ensureMicPermission() {
    if (permission === "granted" && rawTrack) return Promise.resolve(true);
    return requestPermission(false);
  }

  function buildPeerGraph(stream) {
    const ctx = ensurePlayContext();
    const el = document.createElement("audio");
    el.autoplay = true;
    el.muted = true;
    el.playsInline = true;
    el.srcObject = stream;
    (ensureSinkContainer() || document.body)?.append(el);
    el.play().catch(() => {});

    if (!ctx) {
      el.muted = false;
      return {
        pokeAudio: () => el.play().catch(() => {}),
        apply: ({ masterGain, lobby, radio }) => {
          el.volume = clamp(masterGain * Math.max(lobby, radio), 0, 1);
        },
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
        const running = ctx.state === "running";
        el.muted = running;
        if (!running) {
          el.volume = clamp(masterGain * Math.max(lobby, prox, radio), 0, 1);
          if (el.paused && el.volume > 0) el.play().catch(() => {});
        }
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
    let isSettingRemoteAnswerPending = false;
    let graph = null;

    if (outgoingTrack && outgoingStream) {
      pc.addTrack(outgoingTrack, outgoingStream);
    } else if (rooms.playerId < id) {
      pc.addTransceiver("audio", { direction: "recvonly" });
    }

    function audioTransceiver() {
      const all = pc.getTransceivers();
      return all.find(t => t.mid !== null && (t.receiver.track?.kind === "audio" || t.sender.track?.kind === "audio"))
        || all.find(t => t.receiver.track?.kind === "audio" || t.sender.track?.kind === "audio")
        || null;
    }

    pc.onicecandidate = ({ candidate }) => {
      if (candidate) rooms.sendVoice({ k: "sig", to: id, kind: "ice", payload: candidate.toJSON() });
    };

    pc.onnegotiationneeded = async () => {
      try {
        makingOffer = true;
        await pc.setLocalDescription();
        rooms.sendVoice({ k: "sig", to: id, kind: "offer", payload: pc.localDescription.toJSON() });
      } catch {} finally {
        makingOffer = false;
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === "failed") {
        try { pc.restartIce(); } catch {}
      }
      emitState();
    };

    pc.onconnectionstatechange = () => emitState();

    pc.ontrack = (event) => {
      const stream = event.streams?.[0] || new MediaStream([event.track]);
      event.track.addEventListener("unmute", () => {
        graph?.pokeAudio();
        updateRouting();
      });
      graph?.destroy();
      graph = buildPeerGraph(stream);
      updateRouting();
      emitState();
    };

    async function setTrack(track, stream) {
      if (!track) return;
      const t = audioTransceiver();
      if (t) {
        try {
          if (t.direction !== "sendrecv") t.direction = "sendrecv";
          await t.sender.replaceTrack(track);
        } catch {}
      } else if (stream) {
        pc.addTrack(track, stream);
      }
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
      const readyForOffer = !makingOffer && (pc.signalingState === "stable" || isSettingRemoteAnswerPending);
      const offerCollision = kind === "offer" && !readyForOffer;
      ignoreOffer = !polite && offerCollision;
      if (ignoreOffer) return;
      try {
        isSettingRemoteAnswerPending = kind === "answer";
        await pc.setRemoteDescription(payload);
        isSettingRemoteAnswerPending = false;
        while (pendingCandidates.length) {
          const cand = pendingCandidates.shift();
          try { await pc.addIceCandidate(cand); } catch {}
        }
        if (kind === "offer") {
          // Se já possuímos microfone ao responder pela primeira vez, garanta envio bidirecional.
          const t = audioTransceiver();
          if (t && outgoingTrack) {
            if (t.direction !== "sendrecv") t.direction = "sendrecv";
            if (t.sender.track !== outgoingTrack) {
              try { await t.sender.replaceTrack(outgoingTrack); } catch {}
            }
          }
          await pc.setLocalDescription();
          rooms.sendVoice({ k: "sig", to: id, kind: "answer", payload: pc.localDescription.toJSON() });
        }
      } catch (err) {
        isSettingRemoteAnswerPending = false;
        console.warn("WebRTC signal error", err);
      }
    }

    function applyAudio(params) {
      graph?.apply(params);
    }

    function pokeAudio() {
      graph?.pokeAudio();
    }

    function status() {
      const ice = pc.iceConnectionState;
      const conn = pc.connectionState;
      if (conn === "connected" || ice === "connected" || ice === "completed") return "connected";
      if (conn === "failed" || ice === "failed") return "failed";
      return "connecting";
    }

    function destroy() {
      graph?.destroy();
      graph = null;
      pc.onicecandidate = null;
      pc.onnegotiationneeded = null;
      pc.oniceconnectionstatechange = null;
      pc.onconnectionstatechange = null;
      pc.ontrack = null;
      pc.close();
    }

    // Drena sinais que chegaram antes de este par existir localmente.
    const queued = pendingSignals.get(id);
    if (queued?.length) {
      pendingSignals.delete(id);
      queueMicrotask(async () => {
        for (const msg of queued) await handleSignal(msg.kind, msg.payload);
      });
    }

    return { id, setTrack, handleSignal, applyAudio, pokeAudio, status, destroy };
  }

  function reconcilePeers() {
    if (!rooms?.connected || !rooms.room) {
      for (const peer of peers.values()) peer.destroy();
      peers.clear();
      remoteTx.clear();
      pendingSignals.clear();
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
        pendingSignals.delete(id);
      }
    }
    for (const [id, player] of activeOnline) {
      if (player.voice && !remoteTx.has(id)) remoteTx.set(id, { ...player.voice });
      if (!peers.has(id)) peers.set(id, createPeer(player));
    }
    if (lastTx.speaking || lastTx.radio) rooms.sendVoice({ k: "tx", ...lastTx });
    updateRouting();
    emitState();
  }

  function updateRouting() {
    const rosterMap = new Map((rooms?.room?.players || []).map(p => [p.id, p]));
    const remoteMap = new Map((levelState.remotes || []).map(r => [r.id, r]));
    const effectsGain = window.SCAudioSettings?.gain("effects") ?? 1;
    const overallGain = window.SCAudioSettings?.gain("master") ?? 1;
    const prevRadios = new Set(activeRadios.keys());
    let newBeep = false;
    const nextRadios = new Map();

    for (const [id, peer] of peers) {
      const pref = getPeerPref(id);
      const muted = pref.muted || pref.volume <= 0;
      const masterGain = muted ? 0 : (pref.volume / NORMAL_VOLUME) * 1.25 * overallGain;
      if (!levelState.active) {
        peer.applyAudio({ masterGain, lobby: 1, prox: 0, cutoff: 18000, pan: 0, outdoorWet: 0, indoorWet: 0, radio: 0 });
        continue;
      }
      const remote = remoteMap.get(id);
      const tx = remoteTx.get(id) || { speaking: false, radio: false };
      if (!remote) {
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
        const peer = peers.get(detail.from);
        if (peer) peer.handleSignal(detail.kind, detail.payload);
        else {
          let list = pendingSignals.get(detail.from);
          if (!list) {
            list = [];
            pendingSignals.set(detail.from, list);
          }
          if (list.length < 40) list.push(detail);
        }
      } else if (detail.k === "tx") {
        remoteTx.set(detail.id, { speaking: detail.speaking, radio: detail.radio });
        updateRouting();
        emitState();
      }
    });
  }

  navigator.mediaDevices?.addEventListener?.("devicechange", refreshDevices);
  watchPermission();

  window.addEventListener("pointerdown", unlockAudio, true);
  window.addEventListener("keydown", unlockAudio, true);
  window.addEventListener("sc-audio-state", () => {
    updateRouting();
    applyMonitorVolume();
  });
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
    unlockAudio,
    ensureMicPermission,
    requestPermission: () => requestPermission(true, true),
    refreshDevices,
    setMicMonitor,
    setPttKey,
    clearPtt,
    setMode(mode) {
      if (!VALID_MODES.has(mode) || mode === settings.mode) return;
      saveSettings({ ...settings, mode });
      if (mode !== "off") ensureMicPermission();
      applyOutgoingGate();
    },
    setDevice(deviceId) {
      const next = typeof deviceId === "string" && deviceId ? deviceId : "default";
      if (next === settings.deviceId) return;
      saveSettings({ ...settings, deviceId: next });
      if (permission === "granted") requestPermission(true);
    },
    setNoiseSuppression(enabled) {
      if (settings.noiseSuppression === enabled) return;
      saveSettings({ ...settings, noiseSuppression: enabled });
      if (rawTrack?.applyConstraints) {
        rawTrack.applyConstraints({ ...rawTrack.getConstraints(), noiseSuppression: enabled }).catch(() => requestPermission(true));
      }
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
    const unlock = () => parentVoice.unlockAudio?.();
    const onKeyDown = (event) => {
      unlock();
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
    window.addEventListener("pointerdown", unlock, true);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", releaseAll);
    window.addEventListener("pagehide", () => {
      releaseAll();
      window.removeEventListener("pointerdown", unlock, true);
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
