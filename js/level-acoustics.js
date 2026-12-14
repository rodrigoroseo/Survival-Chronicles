// Interior e exterior compartilham o eixo X. Entre os dois, o som percorre
// a distância da fonte até a porta e da porta até quem escuta.
export function doorAcoustics(sourceX, listenerX, doorX, reach, listenerDoorX = doorX) {
  if (!Number.isFinite(doorX)) return { closeness: 0, volume: 0, pan: 0, cutoff: 1050 };
  const distance = Math.abs(sourceX - doorX) + Math.abs(doorX - listenerDoorX) + Math.abs(listenerX - listenerDoorX);
  const closeness = Math.max(0, 1 - distance / Math.min(reach, 650));
  const pan = Math.max(-.85, Math.min(.85, (listenerDoorX - listenerX) / 760));
  return { closeness, volume: .42 * closeness ** 1.7, pan, cutoff: 850 + 650 * closeness };
}

export function proximityVoice(sourceX, listenerX) {
  const distance = Math.abs(sourceX - listenerX);
  const falloff = Math.min(1, Math.max(0, (distance - 140) / (1100 - 140)));
  return {
    volume: (1 - falloff) ** 1.45,
    pan: Math.max(-.88, Math.min(.88, (sourceX - listenerX) / 680)),
    cutoff: 18000 - falloff * 13800,
    falloff,
  };
}
