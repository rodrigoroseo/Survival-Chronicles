import { lowPower } from "./render-budget.js";

export { openingMapSeconds as mapOpeningDuration } from "../shared/cinematic.js";
export const mapClosingDuration = 8.4;

const portraitFocus = { dante: [127, 229], elisa: [219, 425], marcos: [600, 405], julia: [618, 165] };
const paths = {
  dante: "M128 279 L126 315 C163 344 197 339 243 311 S325 265 383 260 S454 283 495 312 C557 363 606 375 681 381 C751 387 784 288 833 250 S893 166 920 96",
  elisa: "M233 463 L251 503 C302 517 341 509 386 475 S473 438 538 466 C574 488 633 517 703 516 S818 503 858 467 C901 430 925 409 933 361 S899 278 881 241 S901 161 920 96",
  marcos: "M619 449 L636 484 C684 508 744 525 805 507 S861 464 914 434 C954 411 974 373 967 339 S915 293 895 268 S884 192 913 140 L920 96",
  julia: "M627 208 L643 237 C671 266 712 246 749 224 S818 219 842 195 C856 180 856 156 889 146 L920 96",
};
const svgNS = "http://www.w3.org/2000/svg";
const motion = matchMedia("(prefers-reduced-motion: reduce)");

function svg(tag, properties) {
  const node = document.createElementNS(svgNS, tag);
  for (const [name, value] of Object.entries(properties)) node.setAttribute(name, value);
  return node;
}

function camera(x, y, scale) {
  const limit = (scale - 1) * 50;
  const offset = pixel => Math.min(limit, Math.max(-limit, (50 - pixel) * scale));
  return `translate(${offset(x / 10.5)}%, ${offset(y / 5.91)}%) scale(${scale})`;
}

export function createCinematicMap(character, name) {
  const root = document.getElementById("cinematic-map");
  const frame = root.querySelector(".cinematic-map-frame");
  const signal = root.querySelector(".cinematic-signal");
  const alarm = root.querySelector(".cinematic-alarm");
  const beam = root.querySelector(".cinematic-beam");
  const caption = root.querySelector(".cinematic-caption");
  const title = caption.querySelector("strong");
  const status = caption.querySelector("p");
  const routes = root.querySelector(".cinematic-routes");
  const lines = Object.entries(paths).map(([id, d]) => svg("path", {
    d, pathLength: "1", class: id === character ? "route is-local" : "route",
  }));
  const origins = Object.values(paths).map(d => {
    const [cx, cy] = d.slice(1).split(" ");
    return svg("circle", { cx, cy, r: 3.4, class: "route-origin" });
  });
  const target = svg("circle", { cx: 920, cy: 96, r: 5, class: "route-target" });
  const ring = svg("circle", { cx: 920, cy: 96, r: 18, class: "route-ring" });
  routes.append(...lines, ...origins, target, ring);
  const embers = root.querySelector(".cinematic-embers");
  for (let i = 0; i < (lowPower ? 7 : 17); i++) {
    const mote = document.createElement("i");
    mote.style.left = `${(13 + i * 37) % 97}%`;
    mote.style.top = `${34 + (i * 19) % 62}%`;
    mote.style.setProperty("--ember-time", `${3.1 + i % 5}s`);
    mote.style.animationDelay = `-${i * .63}s`;
    embers.append(mote);
  }

  const focus = camera(...portraitFocus[character], 2.85);
  let animations = [];
  const run = (element, frames, duration, at, delay = 0) => {
    const animation = element.animate(frames, { duration, delay, fill: "both" });
    animation.currentTime = at * 1000;
    animations.push(animation);
  };
  function reset() {
    animations.forEach(animation => animation.cancel());
    animations = [];
    frame.style.transform = "";
  }
  function setText(heading, text) {
    if (title.textContent !== heading) title.textContent = heading;
    if (status.textContent !== text) status.textContent = text;
  }
  return {
    ready: frame.querySelector("img").decode(),
    setText,
    hide() {
      reset();
      root.hidden = true;
    },
    wait(text) {
      if (root.dataset.segment !== "waiting") reset();
      root.hidden = false;
      root.dataset.segment = "waiting";
      frame.style.transform = motion.matches ? "none" : focus;
      setText(name, text);
    },
    start(kind, at) {
      reset();
      root.hidden = false;
      root.dataset.segment = kind;
      if (kind === "entry") {
        setText("Cidade em quarentena", `${name} · Último sinal registrado`);
        if (!motion.matches) {
          run(frame, [{ transform: focus, easing: "cubic-bezier(.14,.7,.3,1)" }, { transform: "none" }], 3100, at);
          run(alarm, [{ opacity: 0 }, { opacity: .77 }, { opacity: .05 }, { opacity: .65 },
            { opacity: .03 }, { opacity: .7 }, { opacity: 0 }], 3650, at, 3700);
          run(signal, [{ transform: "scale(1)", opacity: 1 }, { transform: "scale(1,.014)", opacity: .94, offset: .48 },
            { transform: "scale(.02,.003)", opacity: 0 }], 510, at, 7980);
          run(beam, [{ opacity: 0, transform: "scaleX(1)" }, { opacity: .92, offset: .38 },
            { opacity: 0, transform: "scaleX(0)" }], 510, at, 8030);
        } else run(signal, [{ opacity: 1 }, { opacity: 0 }], 550, at, 8000);
        run(caption, [{ opacity: 1 }, { opacity: 0 }], 550, at, 7800);
        return;
      }
      setText("Igreja da vila", "Rotas dos sobreviventes");
      lines.forEach((line, index) => run(line, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }],
        motion.matches ? 1800 : 3870 - index * 155, at, 420 + index * 290));
      run(target, [{ opacity: 0 }, { opacity: 1 }], 380, at, 4500);
      if (!motion.matches) {
        run(ring, [{ opacity: 0, r: "6px" }, { opacity: .85, r: "13px", offset: .24 },
          { opacity: 0, r: "39px" }], 1350, at, 4550);
        run(frame, [{ transform: "none", easing: "cubic-bezier(.35,.02,.55,1)" },
          { transform: camera(920, 96, 4.7) }], 2250, at, 5540);
      }
      run(signal, [{ opacity: 1 }, { opacity: 0 }], 650, at, 7750);
      run(caption, [{ opacity: 1 }, { opacity: 0 }], 650, at, 7600);
    },
  };
}
