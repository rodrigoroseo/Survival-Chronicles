// Coordenadas das portas nos recortes originais da vila, antes da escala da fase.
export const houseEntrances = [
  { id: "front", part: 0, x: 1687, y: 483, width: 56, height: 145, surface: "porch", layout: "smallTwo" },
  { id: "road", part: 1, x: 930, y: 394, width: 66, height: 172, surface: "ground", layout: "largeOne", square: true },
  { id: "courtyard", part: 2, x: 1278, y: 301, width: 65, height: 105, surface: "courtyard", layout: "smallOne", square: true },
  { id: "bridge-house", part: 2, x: 1724, y: 474, width: 97, height: 159, surface: "ground", layout: "largeTwo" },
  { id: "terrace-west", part: 3, x: 438, y: 299, width: 65, height: 101, surface: "lastTerrace", layout: "smallOne", square: true },
  { id: "terrace-east", part: 3, x: 1329, y: 300, width: 76, height: 98, surface: "lastTerrace", layout: "smallOne" },
  { id: "tower-house", part: 3, x: 1548, y: 474, width: 115, height: 157, surface: "ground", layout: "largeTwo" },
];

// As cotas são medidas no PNG: limites horizontais e altura de cada piso,
// seguidos pelos encaixes das duas escadas no patamar.
export const houseLayouts = {
  smallOne: {
    art: "house-small-one-floor", scale: .47, floor: [176, 1730, 713], entry: [455, 408],
    lights: [[310, 463], [601, 463], [1154, 467]],
  },
  largeOne: {
    art: "house-large-one-floor", scale: .58, floor: [149, 1628, 741], entry: [350, 491],
    lights: [[229, 544], [476, 543], [871, 542], [1249, 542], [1622, 576]],
  },
  smallTwo: {
    art: "house-small-two-floor", scale: .49, floor: [183, 1338, 946], entry: [438, 687],
    upper: [186, 1009, 592], landing: [1148, 1338, 712], stairs: [[937, 1200], [1165, 1009]],
    lights: [[300, 748], [578, 746], [783, 389], [1323, 465]],
    rails: [
      [[191, 495], [1013, 495], [1013, 510], [191, 510]],
      [[1003, 498], [1178, 642], [1173, 655], [998, 511]],
      [[987, 802], [1200, 633], [1207, 646], [992, 816]],
      [[1200, 620], [1346, 620], [1346, 634], [1200, 634]],
    ],
  },
  largeTwo: {
    art: "house-large-two-floor", scale: .54, floor: [146, 1618, 823], entry: [341, 578],
    upper: [139, 1191, 481], landing: [1390, 1635, 594], stairs: [[1197, 1468], [1415, 1191]],
    lights: [[220, 631], [457, 630], [852, 625], [640, 298], [1080, 298], [1646, 392]],
    rails: [
      [[121, 395], [1194, 395], [1194, 410], [121, 410]],
      [[1180, 397], [1397, 522], [1390, 536], [1174, 411]],
      [[1241, 688], [1481, 505], [1488, 519], [1248, 701]],
      [[1478, 508], [1655, 516], [1655, 529], [1478, 522]],
    ],
  },
};
