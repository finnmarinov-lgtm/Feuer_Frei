/** kleiner Zufallsgenerator mit festem Startwert: auf jedem Rechner dieselbe Insel */
export function seeded(seed) {
  let s = Math.floor(seed) % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

export const clamp01 = (v) => Math.max(0, Math.min(1, v));
