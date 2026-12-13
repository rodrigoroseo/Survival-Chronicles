const pinWindows = [17, 14, 11];
const periods = [2.5, 2.22, 1.98];
const feedbackTimes = { set: .36, jammed: .46, broken: 1.02, opened: 1.04 };
const swing = 108;
const fullTurn = Math.PI * 2;

export function createLockAttempt(random = Math.random) {
  let phase = "picking";
  let elapsed = 0;
  let sweep = 0;
  let pins = 0;
  let misses = 0;
  let target;
  let width;
  let previousPins = 0;

  function selectPin() {
    target = (pins % 2 ? -1 : 1) * (29 + random() * 35);
    width = pinWindows[pins];
  }

  function beginFeedback(next) {
    phase = next;
    elapsed = 0;
  }

  selectPin();
  return {
    get phase() { return phase; },
    get pins() { return pins; },
    get misses() { return misses; },
    get angle() { return -Math.cos(sweep) * swing; },
    get target() { return target; },
    get width() { return width; },
    get feedback() { return phase === "picking" ? 0 : Math.min(1, elapsed / feedbackTimes[phase]); },
    get turnFrom() { return previousPins; },
    get velocity() { return phase === "picking" ? Math.sin(sweep) * swing * fullTurn / periods[pins] : 0; },

    strike() {
      if (phase !== "picking") return null;
      if (Math.abs(this.angle - target) <= width) {
        previousPins = pins++;
        beginFeedback(pins === pinWindows.length ? "opened" : "set");
      } else {
        previousPins = pins;
        misses++;
        beginFeedback(misses === pinWindows.length ? "broken" : "jammed");
      }
      return phase;
    },

    open() {
      if (phase === "opened") return;
      previousPins = pins;
      pins = pinWindows.length;
      beginFeedback("opened");
    },

    update(delta) {
      if (phase === "picking") {
        sweep = (sweep + delta * fullTurn / periods[pins]) % fullTurn;
        return null;
      }
      elapsed += delta;
      if (elapsed < feedbackTimes[phase]) return null;
      if (phase === "opened" || phase === "broken") return phase;
      if (phase === "set") selectPin();
      phase = "picking";
      return phase;
    },
  };
}
