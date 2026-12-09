// The rendered video and its edited audio tracks share the same 60-second timeline.
const duration = 60;

window.SCCutsceneIntro = {
  duration,
  video: "src/cutscene/intro-jornal.mp4",
  voice: "assets/audio/cutscene/intro-jornal-sincronizada.wav",
  effects: "assets/audio/cutscene/intro-jornal-efeitos.m4a",
  music: "src/cutscene/tense-suspense-ambience.mp3",
};

window.SCCutscene = {
  dante: {
    duration,
    name: "Dante Ribeiro",
    role: "Armeiro",
    video: "src/cutscene/Armeiro-animacao.mp4",
    voice: "assets/audio/cutscene/armeiro-fase1-sincronizada.wav",
    effects: "assets/audio/cutscene/armeiro-fase1-efeitos.m4a",
  },
  elisa: {
    duration,
    name: "Elisa Kazami",
    role: "Química",
    video: "src/cutscene/Quimica-animacao.mp4",
    voice: "assets/audio/cutscene/quimica-fase1-sincronizada.wav",
    effects: "assets/audio/cutscene/quimica-fase1-efeitos.m4a",
  },
  marcos: {
    duration,
    name: "Marcos Almeida",
    role: "Engenheiro",
    video: "src/cutscene/Engenheiro-animacao.mp4",
    voice: "assets/audio/cutscene/engenheiro-fase1-sincronizada.wav",
    effects: "assets/audio/cutscene/engenheiro-fase1-efeitos.m4a",
  },
  julia: {
    duration,
    name: "Julia Vargas",
    role: "Pesquisadora",
    video: "src/cutscene/Pesquisadora-animacao.mp4",
    voice: "assets/audio/cutscene/pesquisadora-fase1-sincronizada.wav",
    effects: "assets/audio/cutscene/pesquisadora-fase1-efeitos.m4a",
  },
};
