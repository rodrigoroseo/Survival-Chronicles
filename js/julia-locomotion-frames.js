// Recortes inclusivos, eixo horizontal do quadril, olhos e altura na animação.
const idle = {
  idleRest: [[[49, 28, 225, 692], 132, [156, 73]], 168],
  idleLook: [[[321, 25, 499, 692], 404, [424, 67]], 169],
  idleLookUp: [[[592, 24, 776, 691], 675, [697, 56]], 169],
  idleRelax: [[[865, 28, 1041, 692], 946, [971, 75]], 167],
  idleBelt: [[[1120, 26, 1314, 692], 1218, [1243, 75]], 168],
};

const walk = {
  walk01: [[[16, 100, 278, 631], 145, [212, 145]], 166],
  walk02: [[[329, 100, 508, 628], 416, [481, 144]], 167],
  walk03: [[[556, 101, 796, 630], 679, [754, 147]], 167],
  walk04: [[[784, 103, 1127, 630], 942, [1038, 146]], 166],
  walk05: [[[1124, 106, 1364, 629], 1240, [1304, 150]], 166],
  walk06: [[[1429, 106, 1602, 632], 1504, [1581, 151]], 166],
  walk07: [[[1678, 104, 1880, 625], 1781, [1850, 150]], 167],
  walk08: [[[1906, 102, 2153, 630], 2031, [2097, 146]], 166],
};

const run = {
  runNearContact: [[[126, 16, 308, 340], 203, [285, 46]], 159, 0],
  runNearPass: [[[500, 19, 667, 339], 554, [639, 52]], 160, 0],
  runNearPush: [[[771, 22, 1032, 332], 889, [993, 53]], 160, 1],
  runNearFlight: [[[1422, 23, 1725, 311], 1589, [1672, 55]], 156, 6],
  runNearReach: [[[1763, 20, 2105, 323], 1951, [2032, 53]], 156, 5],
  runFarContact: [[[93, 382, 326, 708], 216, [291, 417]], 159, 0],
  runFarPass: [[[1861, 376, 2044, 708], 1936, [2029, 414]], 158, 0],
  runFarPush: [[[806, 376, 1018, 708], 900, [991, 415]], 159, 1],
  runFarFlight: [[[1112, 378, 1365, 707], 1232, [1333, 415]], 159, 3],
  runFarReach: [[[1087, 24, 1375, 333], 1232, [1332, 54]], 158, 5],
};

const crouch = {
  crouchRest: [[[27, 216, 258, 553], 100, [209, 267]], 109],
  crouchForward: [[[291, 225, 522, 552], 368, [470, 275]], 108],
  crouchCheck: [[[564, 213, 788, 551], 641, [728, 245]], 112],
  crouchPeak: [[[831, 199, 1055, 551], 903, [982, 231]], 115],
  crouchRelax: [[[1088, 220, 1313, 551], 1165, [1281, 268]], 109],
  crouchLow: [[[1351, 238, 1578, 552], 1429, [1550, 293]], 105],
  crouchDown: [[[1617, 240, 1850, 551], 1694, [1813, 304]], 105],
  crouchReturn: [[[1886, 233, 2122, 552], 1962, [2090, 285]], 106],
};

const creep = {
  creepPlant: [[[34, 236, 245, 515], 106, [222, 280]], 104],
  creepNearTransfer: [[[275, 231, 513, 514], 367, [486, 278]], 104],
  creepNearPush: [[[529, 229, 774, 514], 626, [750, 275]], 105],
  creepNearPass: [[[784, 229, 1043, 515], 887, [1019, 275]], 105],
  creepFarContact: [[[1076, 229, 1316, 518], 1174, [1287, 274]], 105],
  creepFarReach: [[[1283, 228, 1592, 518], 1433, [1565, 275]], 106],
  creepFarPush: [[[1609, 226, 1861, 514], 1712, [1838, 273]], 106],
  creepReturn: [[[1907, 229, 2119, 515], 1980, [2095, 274]], 105],
};

const skidForward = {
  skidForward01: [[[180, 24, 369, 332], 273, [343, 65]], 149, 3],
  skidForward02: [[[434, 42, 619, 339], 524, [590, 81]], 144],
  skidForward03: [[[677, 68, 886, 338], 766, [838, 106]], 133],
  skidForward04: [[[912, 96, 1158, 336], 1017, [1086, 132]], 122],
  skidForward05: [[[1199, 137, 1465, 344], 1314, [1352, 175]], 107],
  skidForward06: [[[1482, 134, 1688, 339], 1562, [1611, 170]], 107],
  skidForward07: [[[1720, 86, 1911, 336], 1811, [1846, 126]], 124],
  skidForward08: [[[1973, 55, 2153, 339], 2055, [2092, 95]], 138],
};

const skidBackward = {
  skidBackward01: [[[210, 367, 360, 687], 273, [272, 413]], 145, 1],
  skidBackward02: [[[381, 385, 639, 688], 527, [508, 433]], 143],
  skidBackward03: [[[659, 414, 877, 686], 757, [763, 456]], 131],
  skidBackward04: [[[914, 438, 1143, 687], 1019, [1019, 481]], 124],
  skidBackward05: [[[1173, 478, 1472, 688], 1321, [1280, 520]], 106],
  skidBackward06: [[[1498, 485, 1736, 688], 1593, [1576, 526]], 106],
  skidBackward07: [[[1755, 424, 1932, 687], 1843, [1828, 467]], 130],
  skidBackward08: [[[1990, 383, 2124, 699], 2049, [2042, 429]], 146],
};

const timed = frames => Object.keys(frames).map((name, index, names) => [index / names.length, name]);

export const juliaLocomotion = [
  // A mão sai do cinto e volta à pose neutra em sequência. Os quadros com
  // caderno já aberto ficam fora do loop de respiração.
  { sheet: "idle", cycle: "idle", frames: idle, isolated: true, softenShadows: true,
    order: ["idleRest", "idleRest", "idleLook", "idleLookUp", "idleLook", "idleRest", "idleRelax", "idleBelt", "idleRelax"] },
  { sheet: "walk", cycle: "walk", frames: walk, order: Object.keys(walk), isolated: true, softenShadows: true },
  // A primeira metade recompõe a sequência com os quadros aéreos da fileira superior.
  // A segunda usa os apoios da fileira de baixo para alternar a perna portante.
  { sheet: "run", cycle: "run", frames: run, order: Object.keys(run), isolated: true, softenShadows: true },
  { sheet: "crouch-idle", cycle: "crouch", frames: crouch, isolated: true,
    order: ["crouchRest", "crouchForward", "crouchCheck", "crouchPeak",
      "crouchCheck", "crouchRelax", "crouchLow", "crouchDown", "crouchReturn"] },
  { sheet: "crouch-walk", cycle: "creep", frames: creep, isolated: true, softenShadows: true,
    order: ["creepPlant", "creepNearTransfer", "creepNearPass", "creepNearPush",
      "creepFarReach", "creepFarPush", "creepFarContact", "creepReturn"] },
  { sheet: "skid", frames: { ...skidForward, ...skidBackward }, blackMatte: true, softenShadows: true,
    tracks: { skid: timed(skidForward), skidBackward: timed(skidBackward) } },
];

// Os quadros da escada diagonal já estão separados por direção na mesma folha.
const stairs = [
  [[308, 30, 462, 351], 374, [430, 61], .504],
  [[571, 28, 688, 348], 627, [662, 57], .502],
  [[812, 27, 930, 346], 868, [908, 53], .499],
  [[1055, 21, 1181, 341], 1113, [1153, 49], .499],
  [[1287, 15, 1439, 335], 1356, [1403, 45], .501],
  [[1529, 11, 1685, 337], 1614, [1645, 38], .496],
  [[1795, 4, 1941, 330], 1870, [1905, 34], .497],
];

const stairsDown = [
  [[348, 373, 457, 707], 397, [428, 408], .490],
  [[582, 373, 699, 690], 640, [666, 404], .492],
  [[811, 384, 927, 687], 867, [894, 417], .497],
  [[1036, 394, 1180, 705], 1106, [1131, 430], .493],
  [[1271, 403, 1428, 697], 1350, [1374, 435], .501],
  [[1516, 414, 1672, 710], 1594, [1621, 448], .501],
  [[1781, 425, 1905, 721], 1843, [1868, 459], .500],
];

const ladder = [
  [[79, 184, 226, 650], 158, [155, 226], .321],
  [[349, 152, 496, 642], 424, [417, 219], .321],
  [[614, 125, 761, 625], 680, [681, 204], .319],
  [[884, 139, 1023, 615], 956, [950, 186], .321],
  [[1149, 109, 1289, 600], 1228, [1215, 172], .321],
  [[1419, 118, 1573, 588], 1496, [1495, 157], .320],
  [[1683, 78, 1822, 596], 1748, [1752, 159], .319],
  [[1950, 54, 2087, 553], 2025, [2024, 139], .321],
];

const rollForward = [
  [[46, 92, 243, 308], 139, [218, 138], .422],
  [[321, 120, 531, 305], 435, [490, 168], .423],
  [[583, 125, 833, 307], 721, [800, 222], .420],
  [[884, 117, 1070, 306], 991, [913, 275], .422],
  [[1146, 91, 1335, 306], 1246, [1174, 267], .421],
  [[1403, 137, 1593, 308], 1519, [1443, 274], .421],
  [[1642, 125, 1892, 305], 1759, [1846, 178], .421],
  [[1932, 54, 2138, 308], 2034, [2090, 92], .421],
];

const rollBackward = [
  [[66, 411, 242, 663], 166, [131, 444], .420],
  [[307, 465, 534, 661], 427, [401, 510], .419],
  [[581, 469, 833, 658], 722, [650, 569], .420],
  [[882, 436, 1071, 652], 996, [926, 630], .417],
  [[1151, 469, 1334, 658], 1270, [1219, 630], .422],
  [[1383, 481, 1594, 658], 1531, [1495, 533], .420],
  [[1655, 477, 1859, 665], 1758, [1820, 521], .421],
  [[1928, 397, 2115, 663], 2032, [2084, 444], .421],
];

export const juliaTraversal = {
  stairs,
  stairsDown,
  ladder: [ladder[0], ladder[1], ladder[2], ladder[3], ladder[4], ladder[6], ladder[7], ladder[5]],
  rollForward,
  rollBackward,
  // O último ponto marca a sola que recebe o peso no piso de destino.
  stepUp: [
    [...stairs[0], [444, 338]],
    [...stairs[1], [639, 298]],
    [...stairs[2], [880, 289]],
    [...stairs[4], [1393, 267]],
    [...stairs[5], [1640, 262]],
  ],
  stepDown: [
    [...stairsDown[0], [383, 702]],
    [...stairsDown[1], [614, 685]],
    [...stairsDown[2], [863, 683]],
    [...stairsDown[3], [1094, 697]],
    [...stairsDown[4], [1350, 687]],
  ],
};
