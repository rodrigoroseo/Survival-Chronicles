const MAX_BOOST_DB = 20;
const SPEECH_TARGET_DB = -23;
export const PEAK_HEADROOM = 4;
const db = amplitude => 20 * Math.log10(Math.max(.00001, amplitude));

export function micRmsDb(samples) {
  let energy = 0;
  for (const sample of samples) energy += sample * sample;
  return db(Math.sqrt(energy / samples.length));
}

export function micMeterPosition(rms, baseGain) {
  return baseGain > 0 ? Math.max(0, Math.min(100, (rms + db(baseGain) + 77) * 100 / 71)) : 0;
}

export function createMicDynamics() {
  let boost = 0;
  let envelope = -100;
  let floor = -88;
  let quiet = 0;
  let gateEnvelope = 0;
  let gateHold = 0;
  const follow = (value, target, seconds, elapsed) => value + (target - value) * -Math.expm1(-elapsed / seconds);

  return (samples, baseGain, elapsed, threshold = 0, confidence = 1) => {
    const rms = samples ? micRmsDb(samples) : -100;
    const level = micMeterPosition(rms, baseGain);
    gateEnvelope = follow(gateEnvelope, level, level > gateEnvelope ? .005 : .04, elapsed);
    if (threshold === 0) gateHold = 0;
    else if (gateEnvelope >= threshold) gateHold = .44;
    else gateHold = Math.max(0, gateHold - elapsed);
    const transmitting = threshold === 0 || gateHold > 0;

    if (samples && rms < floor + 7) {
      floor = follow(floor, Math.max(-96, rms), rms < floor ? .18 : 1.8, elapsed);
    }
    if (transmitting && rms > Math.max(-89, floor + 4) && baseGain > 0) {
      let peak = 0;
      for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
      const resumed = quiet > .28 || envelope === -100;
      envelope = resumed ? rms : follow(envelope, rms, rms > envelope ? .022 : .046, elapsed);
      quiet = 0;
      const fromSpeech = SPEECH_TARGET_DB - envelope - db(baseGain);
      const fromPeak = -3 - db(peak) - db(baseGain);
      const target = Math.max(0, Math.min(MAX_BOOST_DB, fromSpeech, fromPeak)) * confidence;
      boost = follow(boost, target, target > boost ? .044 : .017, elapsed);
    } else {
      quiet += elapsed;
      if (quiet > .45 || baseGain <= 0) boost = follow(boost, 0, .34, elapsed);
    }
    if (boost < .015) boost = 0;
    return { gain: baseGain * 10 ** (boost / 20), transmitting, level };
  };
}

// Este módulo também roda no AudioWorklet, sem depender dos timers da interface.
if (typeof registerProcessor === "function") {
  class MicDynamicsProcessor extends AudioWorkletProcessor {
    static get parameterDescriptors() {
      return [
        { name: "baseGain", defaultValue: 8.4, minValue: 0, maxValue: 16.8, automationRate: "k-rate" },
        { name: "threshold", defaultValue: 0, minValue: 0, maxValue: 100, automationRate: "k-rate" },
        { name: "confidence", defaultValue: 1, minValue: 0, maxValue: 1, automationRate: "k-rate" },
      ];
    }

    constructor() {
      super();
      this.dynamics = createMicDynamics();
      this.delay = new Float32Array(Math.ceil(sampleRate * .014));
      this.position = 0;
      this.appliedBoost = 1;
      this.gate = 0;
      this.meter = 0;
      this.untilMeter = 0;
      this.port.onmessage = () => {
        this.dynamics = createMicDynamics();
        this.delay.fill(0);
        this.gate = 0;
        this.appliedBoost = 1;
      };
    }

    process([input], [output], { baseGain, threshold, confidence }) {
      const samples = input[0];
      const out = output[0];
      const elapsed = out.length / sampleRate;
      const base = baseGain[0];
      const { gain, transmitting, level } = this.dynamics(samples, base, elapsed, threshold[0], confidence[0]);
      const boost = base > 0 ? gain / base : 1;
      const gainStep = -Math.expm1(-1 / (.008 * sampleRate));
      const gateStep = -Math.expm1(-1 / ((transmitting ? .003 : .045) * sampleRate));
      for (let i = 0; i < out.length; i++) {
        const sample = this.delay[this.position];
        this.delay[this.position] = samples?.[i] ?? 0;
        if (++this.position === this.delay.length) this.position = 0;
        this.appliedBoost += (boost - this.appliedBoost) * gainStep;
        this.gate += (Number(transmitting) - this.gate) * gateStep;
        out[i] = sample * base * this.appliedBoost * this.gate;
      }
      this.meter = Math.max(level, this.meter * Math.exp(-elapsed / .13));
      this.untilMeter -= out.length;
      if (this.untilMeter <= 0) {
        this.untilMeter = Math.round(sampleRate * .045);
        const reading = Math.round(this.meter);
        if (reading !== this.lastMeter) {
          this.lastMeter = reading;
          this.port.postMessage(reading);
        }
      }
      return true;
    }
  }
  registerProcessor("sc-mic-dynamics", MicDynamicsProcessor);
}

// A faixa útil passa intacta. Apenas os picos perto do limite digital são arredondados.
export function micPeakCurve() {
  const knee = .8;
  const headroom = .99 - knee;
  return Float32Array.from({ length: 2049 }, (_, i) => {
    const sample = (i / 1024 - 1) * PEAK_HEADROOM;
    const magnitude = Math.abs(sample);
    const peak = magnitude <= knee ? magnitude : knee - headroom * Math.expm1(-(magnitude - knee) / headroom);
    return Math.sign(sample) * peak;
  });
}
