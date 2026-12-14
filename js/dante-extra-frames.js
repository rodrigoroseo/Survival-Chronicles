import restrained from "../src/levels/sprite-sheets/dante/dante-restrained.png";
import damage from "../src/levels/sprite-sheets/dante/dante-damage.png";
import roll from "../src/levels/sprite-sheets/dante/dante-roll.png";
import die from "../src/levels/sprite-sheets/dante/dante-die.png";
import help from "../src/levels/sprite-sheets/dante/dante-help.png";
import lockPick from "../src/levels/sprite-sheets/dante/dante-lock-pick.png";
import radio from "../src/levels/sprite-sheets/dante/dante-radio.png";
import elevation from "../src/levels/sprite-sheets/dante/dante-elevation.png";
import depression from "../src/levels/sprite-sheets/dante/dante-depression.png";

// Recortes em ordem de leitura. O ganho dos realces aproxima a exposição da pose em repouso.
export const danteExtraSheets = [
  { source: restrained, scale: .45, highlightGain: .96, tracks: {
    restrained: [[20,97,187,480],[201,96,382,480],[402,103,578,480],[582,117,764,480],
      [780,132,957,480],[970,103,1147,481],[1164,125,1326,481],[1354,137,1521,482]],
    escape: [[14,625,188,972],[196,618,383,972],[384,585,575,972],[582,598,792,972],
      [780,606,954,972],[969,607,1147,972],[1164,596,1337,972],[1356,594,1521,972]],
  } },
  { source: damage, scale: .364, highlightGain: .92, tracks: {
    damage: [[460,18,708,487],[843,32,1086,487],[1193,51,1421,487],[1196,524,1440,1004]],
  } },
  { source: roll, scale: .415, highlightGain: .95, tracks: {
    rollForward: [[34,18,262,352],[280,85,572,352],[556,125,836,353],[859,112,1105,349],
      [1137,92,1372,349],[1407,125,1670,348],[1683,113,1893,352],[1942,40,2143,350]],
    rollBackward: [[47,381,262,693],[300,428,526,693],[563,479,803,691],[819,483,1036,693],
      [1079,450,1318,693],[1338,484,1589,694],[1619,504,1893,695],[1925,409,2141,695]],
  } },
  // Nestas duas poses, a escala acompanha a cabeça, os ombros e o tronco
  // das folhas de agachar e andar agachado, independentemente da altura da silhueta.
  { source: die, scale: .43, trackScales: { crawl: .45 }, highlightGain: .95, tracks: {
    crawl: [[17,163,199,407],[202,196,415,406],[428,190,635,405],[617,195,855,408],
      [857,220,1089,407],[1103,210,1293,406],[1301,205,1520,406],[1534,215,1751,408]],
    dying: [[15,569,180,817],[196,558,363,817],[396,565,599,817],[597,600,813,817],
      [787,646,1024,821],[1012,674,1245,822],[1255,694,1491,821],[1486,712,1758,821]],
  } },
  { source: help, scale: .57, trackScales: { downed: .49 }, highlightGain: .94, tracks: {
    downed: [[260,49,471,217],[505,41,709,217],[749,17,953,217],[994,25,1236,217],
      [1239,17,1482,217],[1488,23,1751,217],[1729,24,1937,217],[1965,33,2160,217]],
    helping: [[260,281,436,476],[499,290,715,476],[745,279,995,477],[1007,288,1226,477],
      [1268,273,1438,479],[1518,251,1690,478],[1764,246,1928,478],[1999,236,2143,479]],
    helped: [[257,565,455,719],[488,549,704,719],[730,528,981,718],[981,528,1218,718],
      [1236,522,1439,718],[1504,500,1670,719],[1751,491,1906,719],[2003,491,2135,719]],
  } },
  { source: lockPick, scale: .39, highlightGain: .97, tracks: {
    lockpick: [[26,29,240,345],[298,31,524,345],[569,38,798,344],[841,38,1069,345],
      [1112,29,1329,345],[1384,38,1612,345],[1655,36,1883,345],[1927,38,2156,345],
      [26,399,245,707],[298,399,516,707],[569,392,781,707],[841,381,1037,706],
      [1111,386,1307,707],[1384,401,1596,707],[1655,401,1873,707],[1927,400,2148,707]],
  } },
  { source: radio, scale: .34, highlightGain: .96, tracks: {
    radioRaise: [[41,126,237,633],[317,126,509,633]],
    radioTalk: [[588,122,779,633],[861,121,1053,633],[1133,124,1322,633],[1404,124,1593,633]],
    radioLower: [[1674,124,1864,633],[1946,126,2134,633]],
  } },
  { source: elevation, scale: .58, trackScales: { stairs: .55 }, highlightGain: .96, tracks: {
    ladder: [[89,27,233,309],[403,8,540,308],[714,27,857,307],[1028,6,1168,307],
      [90,322,228,611],[404,320,542,618],[717,318,858,620],[1031,318,1168,621]],
    stairs: [[89,649,220,935],[407,645,543,932],[720,642,858,925],[1037,633,1164,894],
      [97,952,219,1227],[419,954,525,1237],[722,952,838,1242],[1030,947,1156,1239]],
  } },
  { source: depression, scale: .52, highlightGain: .96, blackMatte: true, tracks: {
    stairsDown: [[17,701,155,1017],[172,716,311,1040],[327,727,463,1056],[481,736,618,1072],
      [635,744,769,1084],[792,753,924,1092],[945,763,1082,1098],[1098,771,1235,1123]],
  } },
];
