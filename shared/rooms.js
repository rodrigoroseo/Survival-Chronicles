export const ROOM_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
export const PLAYER_LIMIT = 4;
export const FIRST_STAGE = "Fase 1 · Village Survivors";

export function pingLevel(ping) {
  if (ping === null) return 0;
  if (ping <= 60) return 4;
  if (ping <= 120) return 3;
  if (ping <= 220) return 2;
  return 1;
}

export function normalizeRoomCode(value) {
  if (typeof value !== "string" || value.length > 32) return null;
  const raw = value.toUpperCase().replace(/[\s-]/g, "");
  if (raw.length !== 8 || [...raw].some((symbol) => !ROOM_ALPHABET.includes(symbol))) return null;
  return raw.slice(0, 4) + "-" + raw.slice(4);
}
