// Lage eines Bombers im Zustand, den jeder Spieler schickt (Feld "pl"): Ort in Zehntelmetern, Drehung
// (Richtung, Neigung, Querlage) in Tausendstel Radiant, Trefferpunkte

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function packPlane(pos, yaw, pitch, roll, hp) {
  return [
    Math.round(pos.x * 10), Math.round(pos.y * 10), Math.round(pos.z * 10),
    Math.round(yaw * 1000), Math.round(pitch * 1000), Math.round(roll * 1000), Math.max(0, Math.ceil(hp)),
  ];
}

export function unpackPlane(a) {
  if (!Array.isArray(a) || a.length < 7 || !a.every(Number.isFinite)) return null;
  return { x: a[0] / 10, y: a[1] / 10, z: a[2] / 10, yaw: a[3] / 1000, pitch: a[4] / 1000, roll: a[5] / 1000, hp: a[6] };
}

/** zwischen zwei Lagen überblenden */
export function mixPlane(a, b, k) {
  if (!a || !b) return b || null;
  const l = (u, v) => u + (v - u) * k;
  return {
    x: l(a.x, b.x), y: l(a.y, b.y), z: l(a.z, b.z), yaw: a.yaw + wrap(b.yaw - a.yaw) * k,
    pitch: l(a.pitch, b.pitch), roll: l(a.roll, b.roll), hp: b.hp,
  };
}

// Kampfhubschrauber (Feld "hc"): dieselbe Lage, dazu die Zielrichtung des MG-Turms (Tausendstel Radiant)
export function packHeli(pos, yaw, pitch, roll, hp, aimYaw, aimPitch) {
  return [...packPlane(pos, yaw, pitch, roll, hp), Math.round(aimYaw * 1000), Math.round(aimPitch * 1000)];
}

export function unpackHeli(a) {
  const p = unpackPlane(a);
  if (!p || a.length < 9 || !Number.isFinite(a[7]) || !Number.isFinite(a[8])) return null;
  p.aimYaw = a[7] / 1000;
  p.aimPitch = a[8] / 1000;
  return p;
}

export function mixHeli(a, b, k) {
  const m = mixPlane(a, b, k);
  if (!m || !a || !b) return m;
  m.aimYaw = a.aimYaw + wrap(b.aimYaw - a.aimYaw) * k;
  m.aimPitch = a.aimPitch + (b.aimPitch - a.aimPitch) * k;
  return m;
}
