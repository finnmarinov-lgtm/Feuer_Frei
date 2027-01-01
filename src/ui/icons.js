// Waffen-Symbole für den Kill-Feed: einfache Umrisse, Mündung nach rechts (zum Opfer hin).
// viewBox 48 x 20, Füllung in der Textfarbe.

const PATHS = {
  pistol: 'M12 4h26v5H26l-1 2h-4l-2 8h-6l2-8h-2l-1-2h-2z',
  // Zone (Battle Royale): Ring mit Punkt
  zone: 'M24 1a9 9 0 1 1-.1 0zm0 3a6 6 0 1 0 .1 0zM24 7.5a2.5 2.5 0 1 1-.1 0z',
  // Panzer: Turm mit Rohr nach rechts, darunter die Wanne
  tank: 'M12 6h14l1.5 2H45v2H28.8L30 12H10zM4 12h33l4 3.5-2.5 2.5H8.5z',
  heavy: 'M8 3h33v6H27l-1 3h-5l-2 8h-7l2-8h-2l-1-3H8z',
  smg: 'M5 6h31l5 1v4H30l-2 2h-3l-1 6h-4l1-6h-3l-2 3h-6l2-5H5zM26 13h4v6h-4z',
  rifle: 'M2 8h9l2-2h24V5h3v1h6v4H34l-2 2h-6l-2 7h-4l2-7h-3l-3 5H9l3-5H2z',
  shotgun: 'M2 8h11l2-2h31v4H31v2h-9v-2h-5l-3 6H7l3-6H2z',
  sniper: 'M2 9h9l2-2h26V6h8v3h-8v2H33l-2 2h-5l-2 6h-4l2-6h-3l-3 4H9l3-4H2zM16 2h14v3H16z',
  // Messer (seit 14.12.2026 kräftiger, vorher in der Waffenleiste nur ein dünner Strich): Karambit mit Fingerring
  // und Klauenklinge, Butterfly mit geteiltem Griff, Klinge mit Spitze und kleinem Sporn
  karambit: 'M6 6a5 5 0 1 0 .01 0zM6 8.4a2.6 2.6 0 1 0 .01 0zM10.5 8.6 22.5 8.2 23 14.2 10.5 13.4zM22.5 8.2C31 6.2 41 8.6 45.8 18.6 40 14.6 31.5 13.4 23 14.2z',
  butterfly: 'M1.5 8.2H21v5.6H1.5zM3.5 10.4H19v1.2H3.5zM21 7.4h17.2L47 10.6C42 12.9 34 14 26.5 14H21zM21 14h3.2l-1 1.8H21z',
  grenade: 'M24 7a7 7 0 1 1-.1 0zM21 3h7v3h-7zM28 4l5 3-1 2-5-3z',
  // Blendgranate wie die M84 (runde Dose mit Löchern, Bügel an der Seite, Ring) mit Lichtstrahlen,
  // Rauchgranate wie die M18 (Dose mit Farbring oben) mit Rauchwolken. Die erste Fassung (eckige Dose mit vier
  // Löchern) sah in der Waffenleiste aus wie ein Häuschen mit Fenstern, die zweite mit Schlitzen wie ein Blatt
  // mit Textzeilen (Finn, 14.12.2026)
  stun: 'M14.9 2.2a2.2 2.2 0 1 0 .01 0zM14.9 3.3a1.1 1.1 0 1 0 .01 0zM17.6 3.6h4.8V7h-4.8zM22.4 3.6h2.5c1.4 0 2.4 1 2.4 2.4V15.4h-1.3V6c0-.6-.5-1.1-1.1-1.1h-2.5zM16.1 7h7.8a1.6 1.6 0 0 1 1.6 1.6V18a1.6 1.6 0 0 1-1.6 1.6h-7.8a1.6 1.6 0 0 1-1.6-1.6V8.6a1.6 1.6 0 0 1 1.6-1.6zM17.6 9.4a1.4 1.4 0 1 0 .01 0zM22.4 9.4a1.4 1.4 0 1 0 .01 0zM17.6 14a1.4 1.4 0 1 0 .01 0zM22.4 14a1.4 1.4 0 1 0 .01 0zM30 9.5l5.6-3.4 1 1.6-5.6 3.4zM30.6 12.1h7V14h-7zM30 16.6l5.6 3.4 1-1.6-5.6-3.4z',
  smokecan: 'M14.9 2.2a2.2 2.2 0 1 0 .01 0zM14.9 3.3a1.1 1.1 0 1 0 .01 0zM17.6 3.6h4.8V7h-4.8zM22.4 3.6h2.5c1.4 0 2.4 1 2.4 2.4V15.4h-1.3V6c0-.6-.5-1.1-1.1-1.1h-2.5zM16.1 7h7.8a1.6 1.6 0 0 1 1.6 1.6V18a1.6 1.6 0 0 1-1.6 1.6h-7.8a1.6 1.6 0 0 1-1.6-1.6V8.6a1.6 1.6 0 0 1 1.6-1.6zM16 9h8v1.5h-8zM31.5 6.1a2.4 2.4 0 1 0 .01 0zM37.5 7.8a3.2 3.2 0 1 0 .01 0zM31.8 12.6a2.6 2.6 0 1 0 .01 0z',
  plane: 'M3 10l9-1 6-7h3l-2 7h13l4-4h3l-2 5 2 5h-3l-4-4H19l2 7h-3l-6-7-9-1z',
  // Heilitems und Schutzplatte (Battle Royale): Verbandpäckchen und Erste-Hilfe-Tasche mit ausgespartem Kreuz
  // (das Erste-Hilfe-Zeichen), die Platte mit den schrägen oberen Ecken und dem Etikett
  bandage: 'M17 5h14a1.5 1.5 0 0 1 1.5 1.5v7a1.5 1.5 0 0 1-1.5 1.5H17a1.5 1.5 0 0 1-1.5-1.5v-7A1.5 1.5 0 0 1 17 5zM22.6 6.8h2.8v2.3h2.3v2.8h-2.3v2.3h-2.8v-2.3h-2.3V9.1h2.3z',
  ifak: 'M14 4h20a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H14a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM21.5 1h5v3h-1.4V2.4h-2.2V4h-1.4zM22.4 7.4h3.2v2.7h2.7v3.2h-2.7V16h-3.2v-2.7h-2.7v-3.2h2.7z',
  plate: 'M18.5 1h11l4 4v12.2c-3 1.2-6.3 1.8-9.5 1.8s-6.5-.6-9.5-1.8V5zM19.5 11.5h9v1.4h-9zM19.5 14h6v1.2h-6z',
  // mobile Deckung: drei Paneele mit Sichtfenster in der Mitte
  barrier: 'M17.500 2h13v16h-13zM20 4.500h8v2.600h-8zM8 4l8.300-1.800v15.600L8 16.500zM40 4l-8.300-1.800v15.600L40 16.500z',
  bomb: 'M7 7h34v10H7zM11 4h7v3h-7zM36 9h3v2h-3z',
  hornet: 'M6 4h27l5 1v4H29l-1 2h-4l-1 8h-5l1-8h-3l-3 6H9l3-6H7zM36 6h7v2h-7z',
  flame: 'M24 1c1 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-4 2-7 2 1 3 2 3 4 1-2 1-5 1-8z',
  launcher: 'M2 7h4l1 1h26V6.5h7l6 3.5-6 3.5h-7V12H7l-1 1H2zM14 12h4l-1 6h-4zM22 12h3v4h-3z',
  missile: 'M2 8h41l3 1v2l-3 1H2zM18 12h4l-1 6h-4zM27 3h7v5h-1.5V4.5h-4V8H27zM29 12h6v3h-6z',
  drone: 'M20 8h8l2 2h6v2h-6l-2 3h-8l-2-3h-6v-2h6zM6 5h14v2H6zM28 5h14v2H28zM12 7h2v3h-2zM34 7h2v3h-2zM22 15h4v3h-4z',
  heli: 'M8 2h34v1.6H8zM24.2 3.6h1.6v2h-1.6zM16 5.6h14c4 0 7.4 2.4 8.4 6l.8 3H16zM3 7.4h13v2.4H3zM2 2.6h2.4v4.8H2zM19 14.6h1.6v2.6H19zM31 14.6h1.6v2.6H31zM15 17.2h22v1.6H15zM37 14.6h7v1.4h-7z',
  nuke: 'M24 8.2a2 2 0 1 1-.1 0zM22.4 6.4l-3-5.2a10 10 0 0 1 9.2 0l-3 5.2a4 4 0 0 0-3.2 0zM28 10h6a10 10 0 0 1-4.600 8l-3-5.200A4 4 0 0 0 28 10zM20 10h-6a10 10 0 0 0 4.600 8l3-5.200A4 4 0 0 1 20 10z',
};

// Symbole der Abschussserien (viewBox 24 x 24)
const STREAK_PATHS = {
  hubschrauber: 'M2 4.5h20v1.6H2zM11.2 6.1h1.6v2.2h-1.6zM7 8.3h8.4c2.4 0 4.4 1.6 4.9 3.9l.5 2.5H7zM1 9.6h6v1.8H1zM1 6.6h1.8v3H1zM9 14.7h1.3v3H9zM16 14.7h1.3v3H16zM6.5 17.7h14v1.4h-14zM18.6 14.7h3.4v1.1h-3.4z',
  drohne: 'M9.500 10h5l1.500 1.500-1.500 3h-5L8 11.500zM2 6h7v1.500H2zM15 6h7v1.500h-7zM4.800 7.500h1.400V10l2 1.500-.8 1.200-2.600-2zM19.200 7.500h-1.400V10l-2 1.500.8 1.200 2.600-2zM11 15h2v2.500h-2z',
  luftschlag: 'M12 2c.8 0 1.4.7 1.4 1.6V9l7.6 4.600v2.100l-7.600-2.200v4.900l2.200 1.600V22L12 21l-3.600 1v-2l2.200-1.600v-4.900L3 15.700v-2.100L10.600 9V3.600C10.600 2.700 11.200 2 12 2z',
  atombombe: 'M12 10.200a1.800 1.800 0 1 1-.1 0zM10.300 8.800 6.900 2.900a10.500 10.500 0 0 1 10.200 0l-3.400 5.900a3.700 3.700 0 0 0-3.400 0zM15.700 12h6.800a10.500 10.500 0 0 1-5.100 9l-3.400-5.900a3.700 3.700 0 0 0 1.700-3.100zM8.300 12H1.500a10.500 10.500 0 0 0 5.100 9l3.400-5.900A3.700 3.700 0 0 1 8.300 12z',
};
export const streakIcon = (id) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${STREAK_PATHS[id]}" fill-rule="evenodd"/></svg>`;

// Waffe (Id) -> Symbol; Messer je nach Ausführung
const WEAPON_ICON = {
  natter: 'pistol', kobra: 'heavy', falke: 'smg', keiler: 'shotgun', wolf: 'rifle', luchs: 'rifle',
  adler: 'sniper', he: 'grenade', flash: 'stun', smoke: 'smokecan', luftschlag: 'plane', bombe: 'bomb', hornisse: 'hornet', brand: 'flame', drohne: 'drone', atombombe: 'nuke', hubschrauber: 'heli',
  nashorn: 'launcher', habicht: 'missile', zone: 'zone', panzer: 'tank', verband: 'bandage', ifak: 'ifak', platte: 'plate', barriere: 'barrier',
  karambit: 'karambit', butterfly: 'butterfly',
};

/** Bildchen für die Waffenleiste (PC und Handy): beim Messer das der eigenen Ausführung */
export function slotIcon(w, knifeSkin) {
  return weaponIcon(w.def.slot === 'knife' ? knifeSkin : w.id, w.def.name);
}

export function weaponIcon(key, title = '') {
  const d = PATHS[WEAPON_ICON[key] || key] || PATHS.pistol;
  return `<svg class="wicon" viewBox="0 0 48 20" aria-label="${title}"><title>${title}</title><path d="${d}" fill-rule="evenodd"/></svg>`;
}

// Kaufmenü: Plattenträger mit Magazintaschen und Gefechtshelm mit Schienen, in den Farben der Spielfigur
const SHOP_BILD = {
  vest: '<path fill="#4b4832" d="M34 33h52v19c-8 3-44 3-52 0z"/><path fill="#5a563c" d="M43 5h9l3 17H40zM77 5h-9l-3 17h15z"/>'
    + '<path fill="#77724f" d="M41 17c5 3 9 4 12 4h14c3 0 7-1 12-4l4 15v27c-8 4-38 4-46 0V32z"/><path fill="#8a855f" d="M41 17c5 3 9 4 12 4h14c3 0 7-1 12-4l1.500 5.500c-9 4.500-32 4.500-41 0z"/>'
    + '<path stroke="#565238" stroke-width="2" d="M39.500 27.500h41M38.500 32.500h43"/><path fill="#23231c" d="M42 36h9v4h-9zM55.500 36h9v4h-9zM69 36h9v4h-9z"/>'
    + '<path fill="#67633f" d="M40.500 39h12v18h-12zM54 39h12v19H54zM67.500 39h12v18h-12z"/><path fill="#817c57" d="M40.500 39h12v6h-12zM54 39h12v6H54zM67.500 39h12v6h-12z"/>',
  helmet: '<path fill="none" stroke="#3b3a29" stroke-width="2.600" d="M45 41c3 9 9 15 17 17M76 41c-1 8-5 14-14 17"/><path fill="#77724f" d="M33 41C30 20 43 6 62 6c17 0 28 10 29 25l1 7c0 2-1 3-3 3h-9l-5-9H56l-6 11H37c-3 0-4-1-4-2z"/>'
    + '<path fill="#8f8a63" d="M38 25C42 13 51 8 62 8c11 0 19 4 23 12-13-6-32-6-47 5z"/><path fill="#33332a" d="M46 29l28-4 5 6H57l-7 10-6-1zM85 17h6v13h-6z"/><path fill="#5a563c" d="M50 30.500l21-3 2 2H55l-5 7z"/>',
};
export const shopIcon = (id) => `<svg class="shop" viewBox="0 0 124 64" aria-hidden="true">${SHOP_BILD[id]}</svg>`;

// Kopfschuss: Kopf mit Fadenkreuz
export const HEADSHOT_ICON = '<svg class="hs" viewBox="0 0 20 20" aria-label="Kopfschuss"><title>Kopfschuss</title>'
  + '<path d="M10 4a6 6 0 1 1-.1 0zm0 3a3 3 0 1 0 .1 0z" fill-rule="evenodd"/><path d="M9 0h2v5H9zM9 15h2v5H9zM0 9h5v2H0zM15 9h5v2h-5z"/></svg>';
