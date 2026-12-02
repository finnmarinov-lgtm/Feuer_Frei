import { ROCKETS } from '../config.js';

// Raketenwerfer voll im Anschlag: Blick durch die Optik (Wunsch von Finn, 02.12.2026). Hier der dunkle
// Rand und das Fadenkreuz, die orange Tönung des Bilds kommt aus der Szene (effects/toenung.js).
// Gezeichnet in Bildschirmpunkten, damit die Marken zum Sichtfeld passen:
// - Nashorn: Die Spitze des Winkels in der Mitte ist der Zielpunkt. Die Rakete sinkt im Flug ein wenig,
//   die kleinen Winkel darunter zeigen, wohin man bei 50, 100, 150 und 200 m zielt. Die Striche auf der
//   waagerechten Linie helfen beim Vorhalten (alle 25 Milliradiant).
// - Habicht: Der Kreis zeigt, wie weit um die Mitte herum der Suchkopf Ziele findet.

const INK = '#170b02';
// heller Saum um die Striche: so sieht man sie auch vor dunklen Wänden
const GLOW = 'rgba(255, 200, 130, 0.45)';
const RANGES = [50, 100, 150, 200];

/** wie weit die Rakete des Nashorns bis d Meter unter die Ziellinie sinkt, als Winkel (Rechnung wie in rockets.js) */
function dropAngle(d) {
  const c = ROCKETS.gerade;
  const dt = 1 / 120;
  let x = 0;
  let y = 0;
  let vx = c.start;
  let vy = 0;
  while (x < d) {
    const s = Math.hypot(vx, vy);
    if (s < c.speed) {
      const k = Math.min(c.speed, s + c.accel * dt) / s;
      vx *= k;
      vy *= k;
    }
    vy -= c.gravity * dt;
    x += vx * dt;
    y += vy * dt;
  }
  return Math.atan2(-y, x);
}
const DROPS = RANGES.map(dropAngle);

const r1 = (v) => Math.round(v * 10) / 10;

/** Optik für die Rakete kind ('gerade' oder 'lenk') bei w × h Bildpunkten und senkrechtem Sichtfeld fov (Radiant) */
export function opticSvg(kind, w, h, fov) {
  const R = Math.round(Math.min(w, h) * 0.47);
  // Winkel neben der Mitte -> Bildpunkte
  const px = (rad) => (Math.tan(rad) / Math.tan(fov / 2)) * (h / 2);
  const L = R * 0.86;
  let d = '';
  let extra = '';
  if (kind === 'lenk') {
    const rc = Math.min(px((ROCKETS.lenk.lockCone * Math.PI) / 180), R * 0.6);
    d += `M${r1(rc)} 0A${r1(rc)} ${r1(rc)} 0 1 0 ${r1(-rc)} 0A${r1(rc)} ${r1(rc)} 0 1 0 ${r1(rc)} 0`;
    d += 'M-15 0H-5M5 0H15M0 -15V-5M0 5V15';
    // Ecken um den Suchkreis
    const b = rc + 16;
    const c = Math.min(24, rc * 0.4);
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      d += `M${r1(sx * b)} ${r1(sy * (b - c))}V${r1(sy * b)}H${r1(sx * (b - c))}`;
    }
    if (b + 12 < L) d += `M${r1(-L)} 0H${r1(-(b + 12))}M${r1(b + 12)} 0H${r1(L)}`;
    extra += '<circle r="1.6"/>';
  } else {
    const s = 9;
    d += `M${-s} ${r1(s * 0.8)}L0 0L${s} ${r1(s * 0.8)}`;
    d += `M${r1(-L)} 0H${-(s + 8)}M${s + 8} 0H${r1(L)}`;
    for (let i = 1; ; i++) {
      const x = px(i * 0.025);
      if (x > L - 4) break;
      const t = i % 2 ? 3.5 : 7;
      d += `M${r1(x)} ${-t}V${t}M${r1(-x)} ${-t}V${t}`;
    }
    // Entfernungsmarken; stehen sie eng (großes Sichtfeld), nur jede zweite beschriften
    const ys = DROPS.map(px);
    const tight = ys.some((y, i) => i > 0 && y - ys[i - 1] < 14);
    ys.forEach((y, i) => {
      d += `M-5 ${r1(y + 4)}L0 ${r1(y)}L5 ${r1(y + 4)}`;
      if (!tight || i % 2) extra += `<text x="10" y="${r1(y + 5)}">${RANGES[i]}</text>`;
    });
    d += `M0 ${r1(ys[ys.length - 1] + 12)}V${r1(L)}`;
  }
  return `<svg width="${w}" height="${h}" viewBox="${-w / 2} ${-h / 2} ${w} ${h}">`
    + `<defs><radialGradient id="optik-rand" cx="0" cy="0" r="${R}" gradientUnits="userSpaceOnUse">`
    + '<stop offset="0.6" stop-color="#140800" stop-opacity="0"/>'
    + '<stop offset="0.88" stop-color="#140800" stop-opacity="0.3"/>'
    + '<stop offset="1" stop-color="#000" stop-opacity="0.95"/></radialGradient></defs>'
    + `<circle r="${R}" fill="url(#optik-rand)"/>`
    + `<path fill="#000" fill-rule="evenodd" d="M${-w} ${-h}H${w}V${h}H${-w}ZM${R} 0A${R} ${R} 0 1 0 ${-R} 0A${R} ${R} 0 1 0 ${R} 0Z"/>`
    + `<g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${d}" stroke="${GLOW}" stroke-width="3.5"/>`
    + `<path d="${d}" stroke="${INK}" stroke-width="1.5"/></g>`
    + `<g fill="${INK}" stroke="${GLOW}" stroke-width="3" paint-order="stroke" font-size="11" font-weight="700">${extra}</g></svg>`;
}
