import workletUrl from "@sapphi-red/web-noise-suppressor/rnnoiseWorklet.js?url";
import wasmUrl from "@sapphi-red/web-noise-suppressor/rnnoise.wasm?url";
import simdUrl from "@sapphi-red/web-noise-suppressor/rnnoise_simd.wasm?url";
import { micRmsDb } from "./mic-dynamics.js";

const unit = value => Math.max(0, Math.min(1, value));

function voiceBandConfidence(spectrum, binHz) {
  const first = Math.ceil(85 / binHz);
  const last = Math.min(spectrum.length, Math.ceil(1900 / binHz));
  let peak = 0;
  let energy = 0;
  for (let bin = first; bin < last; bin++) {
    const power = 10 ** (spectrum[bin] / 10);
    energy += power;
    peak = Math.max(peak, power);
  }
  if (peak < 10 ** -9.4) return 0;
  const contrast = 10 * Math.log10(peak * (last - first) / energy);
  return unit((contrast - 10) / 9);
}

export function findWhistle(spectrum, binHz, around = null) {
  const first = Math.max(8, Math.ceil((around === null ? 1000 : around - 30) / binHz));
  const last = Math.min(spectrum.length - 8, Math.floor((around === null ? 14000 : around + 30) / binHz));
  let best = null;
  let prominence = around === null ? 22 : 13;
  for (let bin = first; bin <= last; bin++) {
    const level = spectrum[bin];
    if (level < -97 || level <= spectrum[bin - 1] || level <= spectrum[bin + 1]) continue;
    let side = -Infinity;
    for (let offset = 3; offset <= 7; offset++) {
      side = Math.max(side, spectrum[bin - offset], spectrum[bin + offset], -110);
    }
    if (level - side <= prominence) continue;
    const left = Math.max(-120, spectrum[bin - 1]);
    const right = Math.max(-120, spectrum[bin + 1]);
    const fraction = .5 * (left - right) / (left - 2 * level + right);
    best = (bin + fraction) * binHz;
    prominence = level - side;
  }
  return best;
}

export function createMicNoiseFilter(context, output, onState) {
  const input = context.createAnalyser();
  input.fftSize = 4096;
  input.smoothingTimeConstant = .35;
  const spectrum = new Float32Array(input.frequencyBinCount);
  const notch = context.createBiquadFilter();
  notch.type = "peaking";
  notch.gain.value = 0;
  const reject = context.createBiquadFilter();
  reject.type = "peaking";
  reject.gain.value = 0;
  const dry = context.createGain();
  const inputBoost = context.createGain();
  inputBoost.gain.value = 2;
  const delay = context.createDelay(.08);
  // Alinha o sinal de segurança à fila do worklet e à janela de 480 amostras do RNNoise.
  delay.delayTime.value = 992 / 48000;
  const delayedDry = context.createGain();
  delayedDry.gain.value = 0;
  const safetyTone = context.createBiquadFilter();
  safetyTone.type = "lowpass";
  safetyTone.frequency.value = 21000;
  safetyTone.Q.value = .7;
  const wet = context.createGain();
  wet.gain.value = 0;
  const controlledMix = context.createGain();
  const wetMonitor = context.createAnalyser();
  wetMonitor.fftSize = 256;
  const wetSamples = new Float32Array(wetMonitor.fftSize);
  input.connect(notch).connect(reject);
  reject.connect(dry).connect(output);
  reject.connect(delay).connect(safetyTone).connect(delayedDry).connect(controlledMix);
  wet.connect(controlledMix).connect(output);

  let enabled = false;
  let node;
  let packageReady;
  let neural = false;
  let wetReady = false;
  let dryShare = .20;
  let strength = .5;
  let protection = 0;
  let bed = null;
  let generation = 0;
  let whistle = null;
  let pitch = null;
  let stable = 0;
  let absent = 0;
  const supportsNeural = context.sampleRate === 48000 && Boolean(context.audioWorklet && window.AudioWorkletNode);
  const gain = (param, value) => param.setTargetAtTime(value, context.currentTime, .035);
  const intensity = () => 1 - (1 - strength) ** 3.4;

  async function setEnabled(next) {
    if (next === enabled) return;
    enabled = next;
    neural = false;
    wetReady = false;
    const current = ++generation;
    resetTone();
    if (!enabled) {
      gain(dry.gain, 1);
      gain(wet.gain, 0);
      gain(delayedDry.gain, 0);
      if (node) {
        reject.disconnect(inputBoost);
        inputBoost.disconnect(node);
        node.disconnect();
        node.destroy();
        node = null;
      }
      onState("off");
      return;
    }
    if (!supportsNeural) {
      onState("tonal");
      return;
    }
    onState("loading");
    try {
      packageReady ??= import("@sapphi-red/web-noise-suppressor").then(async lib => {
        const [binary] = await Promise.all([
          lib.loadRnnoise({ url: wasmUrl, simdUrl }),
          context.audioWorklet.addModule(workletUrl),
        ]);
        return { Node: lib.RnnoiseWorkletNode, binary };
      });
      const { Node, binary } = await packageReady;
      if (!enabled || generation !== current) return;
      node = new Node(context, { maxChannels: 1, wasmBinary: binary });
      node.channelCount = 1;
      node.channelCountMode = "explicit";
      node.addEventListener("processorerror", () => {
        if (!enabled || generation !== current) return;
        ++generation;
        neural = false;
        wetReady = false;
        gain(dry.gain, 1);
        gain(wet.gain, 0);
        gain(delayedDry.gain, 0);
        onState("tonal");
      });
      reject.connect(inputBoost).connect(node).connect(wetMonitor).connect(wet);
      neural = true;
      dryShare = 1;
      onState("neural");
    } catch {
      packageReady = null;
      if (enabled && generation === current) onState("tonal");
    }
  }

  function resetTone() {
    whistle = pitch = null;
    stable = absent = 0;
    gain(notch.gain, 0);
    gain(reject.gain, 0);
    protection = 0;
    bed = null;
  }

  function applyTone() {
    if (whistle === null) return;
    gain(notch.frequency, whistle);
    gain(reject.frequency, whistle);
    gain(notch.Q, Math.max(10, whistle / 90));
    gain(reject.Q, Math.max(14, whistle / 55));
    gain(notch.gain, -intensity() * 58);
    gain(reject.gain, -intensity() * 42);
  }

  function update(elapsed, inputDb) {
    if (!enabled) return;
    input.getFloatFrequencyData(spectrum);
    const binHz = context.sampleRate / input.fftSize;
    if (neural) {
      wetMonitor.getFloatTimeDomainData(wetSamples);
      if (!wetReady && wetSamples.some(sample => Math.abs(sample) > .00001)) {
        wetReady = true;
        gain(dry.gain, 0);
      }
    }
    if (neural && wetReady) {
      // Um pico de chiado não abre a proteção sozinho. A nota sustentada
      // permanece no caminho de segurança mesmo se o RNNoise perder a voz.
      const voiced = voiceBandConfidence(spectrum, binHz);
      const wetDb = micRmsDb(wetSamples);
      bed ??= inputDb;
      const motion = unit((inputDb - bed - 2) / 9);
      bed += (inputDb - bed) * -Math.expm1(-elapsed / (inputDb > bed ? 1.3 : .23));
      const wetPassed = wetDb > -95 && inputDb > -94 ? unit((wetDb - inputDb + 7) / 11) : 0;
      const evidence = Math.max(voiced, motion * Math.max(.45, wetPassed));
      protection += (evidence - protection) * -Math.expm1(-elapsed / (evidence > protection ? .015 : .64));
      const amount = intensity();
      const cleanShare = .012 + .988 * (1 - amount) ** 2.8;
      const speechShare = (.87 - .08 * amount) * Math.max(voiced, protection);
      const share = Math.max(cleanShare, speechShare);
      if (Math.abs(dryShare - share) > .006) {
        dryShare = share;
        gain(delayedDry.gain, dryShare);
        gain(wet.gain, (1 - dryShare) / 2);
      }
      gain(safetyTone.frequency, 21000 - amount * (12500 - 10200 * protection));
      // Retira o fundo estável dos dois caminhos antes que o ganho flexível o reamplifique.
      gain(controlledMix.gain, 1 - amount * .94 * (1 - protection) ** 2);
    }
    if (whistle !== null) {
      const tracked = findWhistle(spectrum, binHz, whistle);
      if (tracked !== null) {
        whistle += (tracked - whistle) * .22;
        absent = 0;
        applyTone();
      } else {
        if (inputDb < -38) absent += elapsed;
        if (absent > 1.8) resetTone();
      }
      return;
    }
    const next = findWhistle(spectrum, binHz);
    const steady = next !== null && pitch !== null && Math.abs(next - pitch) < binHz * .85;
    stable = steady ? stable + elapsed : 0;
    pitch = steady ? pitch + (next - pitch) * .25 : next;
    if (stable < .38) return;
    whistle = pitch;
    applyTone();
  }

  return {
    input, filteredInput: reject, setEnabled, update, resetTone,
    get speechConfidence() {
      return neural && wetReady ? 1 - intensity() * (1 - protection) : 1;
    },
    setStrength(value) {
      strength = value;
      if (enabled) applyTone();
    },
  };
}
