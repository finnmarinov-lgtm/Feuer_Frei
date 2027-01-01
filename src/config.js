// Alle Spielwerte an einem Ort. Längen in Metern, Zeiten in Sekunden, Winkel in Grad (Rückstoß)
// bzw. Milliradiant (Streuung).

export const TICK = 1 / 120;

export const MOVE = {
  gravity: 20.3,
  jumpHeight: 1.2,
  accelerate: 5.5,
  airAccelerate: 12,
  airWishCap: 0.76,
  friction: 5.2,
  stopSpeed: 2.0,
  walkMul: 0.52,
  crouchMul: 0.34,
  radius: 0.35,
  standHeight: 1.83,
  crouchHeight: 1.37,
  eyeStand: 1.64,
  eyeCrouch: 1.18,
  duckTime: 0.16,
  // unter diesem Anteil der Höchstgeschwindigkeit gibt es keine Bewegungsstreuung (wie in CS)
  accurateSpeed: 0.34,
  // Sprinten (Shift): Tempo je Waffe steht bei den Waffen (sprint), dazu etwas mehr Sichtfeld
  sprintFov: 6,
  // Rutschen: beim Sprinten ducken. Schub auf slideBoost × Tempo (höchstens slideMax), dann bremst
  // es ab; nach slideTime oder unter slideEnd ist man normal geduckt. Danach slideCooldown Pause.
  slideBoost: 1.3,
  slideMax: 10.5,
  slideTime: 0.8,
  slideDrag: 0.75,
  slideEnd: 3.2,
  slideCooldown: 1.0,
  // Hochziehen (seit 23.12.2026): Springen vor einer Kante bis mantleMax über dem Boden, auf dem man abgesprungen
  // ist; unter mantleMin springt man einfach. In der Luft zieht man sich mit gehaltener Sprungtaste hoch.
  mantleMin: 1.12,
  mantleMax: 2.15,
};

export const ECONOMY = {
  startMoney: 800,
  maxMoney: 16000,
  roundWin: 2000,
  lossBase: 1400,
  lossStep: 500,
  lossMax: 3400,
};

// Freies Training: so viele Klappziele (davon bewegen sich einige), nach so vielen Sekunden am
// Boden klappen sie wieder hoch; wer sich selbst erwischt, ist nach respawn Sekunden zurück
export const TRAINING = {
  targets: 10,
  moving: 3,
  targetRespawn: 2,
  respawn: 2,
};

// 1 gegen 1 über die Lobby. Die Rundenzeit wächst mit der Zahl der Leben.
export const DUEL = {
  freezeTime: 12,
  firstFreezeTime: 15,
  buyWindow: 20,
  // gegen die KI: „Bereit“ kürzt die Kaufzeit auf so viele Sekunden (der kurze Countdown bleibt)
  readyTime: 3,
  // gegen die KI: so lange ohne Gegner gesucht, dann grobe Ortung auf dem Radar: nach after Sekunden, danach alle every,
  // höchstens off Meter daneben (der Kreis ist radius groß, der Gegner steht also immer darin)
  locate: { after: 6, every: 4, off: 7, radius: 8 },
  roundTimeBase: 60,
  roundTimePerLife: 30,
  roundEndTime: 5,
  // Wiedereinstieg nach dem Tod (bei mehreren Leben); in der Zeit laufen Kill-Cam und Gegner-Sicht
  respawnTime: 4,
  // Spawn-Schutz nach Rundenstart und Wiedereinstieg, endet früher beim ersten eigenen Angriff
  spawnProtect: 2,
  // so lange wird auf einen Gegner ohne Verbindung gewartet (Neuladen, WLAN weg), dann gewinnt man kampflos
  forfeitAfter: 60,
  legMul: 0.75,
};

// Bombenmodus im 1 gegen 1: Die Rollen wechseln jede Runde. Wer angreift, legt die Bombe auf dem
// Bombenplatz des anderen (E halten), wer verteidigt, entschärft sie (E halten).
export const BOMB = {
  plantTime: 3.2,
  // lange genug, dass das angreifende Team nach einem Tod am Platz noch zurückkommen kann
  defuseTime: 10,
  // so lange tickt die gelegte Bombe
  timer: 35,
  // Bombenplatz: Kreis um die Mitte, Entschärfen nur direkt an der Bombe
  siteRadius: 3.4,
  defuseRange: 1.5,
  // Rundenzeit bis zum Legen (danach zählt nur noch die Bombe)
  roundTimeBase: 45,
  roundTimePerLife: 25,
  plantReward: 300,
  defuseReward: 300,
  // Explosion: bis etwa 10 m tödlich, danach schnell schwächer (ab 20 m nichts mehr)
  blastRadius: 20,
  blastDamage: 400,
};

// Goldene Banane (Wunsch aus den YouTube-Kommentaren): In jeder Runde würfelt der Host alle every
// Sekunden mit der Chance chance, ob sie auftaucht (höchstens eine pro Runde, nicht mehr kurz vor
// Schluss). Wer sie zuerst berührt (Abstand reach), bekommt den goldenen Spieler-Skin.
// Munitionskisten (Finn 11.12.2026): reach = so nah (waagerecht, Meter) muss man an die Kiste, cooldown =
// Sekunden bis zur nächsten Kiste in einer Partie (training: im Training); Stellen pro Karte in MAP.ammo
export const AMMO = { reach: 1.7, cooldown: 30, training: 10 };

// Battle Royale auf der Insel (Finns Wunsch vom 11.12.2026): jeder gegen jeden mit der KI, ein Leben, Beute aus
// Kisten statt Kaufen und eine Zone, die immer kleiner wird. bots: wählbare Zahl der Gegner. freeze: Sekunden
// bis zum Start. start: Radius (m) des ersten Kreises, er umfasst die ganze Insel. Je Phase: so lange (s) steht
// der Kreis, dann zieht er sich in shrink Sekunden auf den Radius r zusammen (Mitte zufällig, immer im alten
// Kreis); wer draußen steht, verliert dps Lebenspunkte pro Sekunde (Weste und Helm helfen nicht).
// outTime: so lange schaut man nach dem eigenen Aus noch zu, dann kommt die Auswertung.
// again: Zweite Chance (seit 23.12.2026), einmal pro Partie und nur für den Menschen: Wer ausscheidet, bevor die
// Zone zum phases-ten Mal fertig geschrumpft ist und solange noch mindestens left Gegner leben, springt nach time
// Sekunden noch einmal ab, mit Pistole und Messer, alt Meter über dem sicheren Kreis. Die eigenen Sachen liegen
// noch dort, wo man lag.
export const ROYALE = {
  bots: [5, 9, 14],
  freeze: 6,
  start: 112,
  outTime: 7,
  again: { phases: 2, left: 2, time: 5, alt: 220 },
  phases: [
    { wait: 50, shrink: 40, r: 70, dps: 2 },
    { wait: 40, shrink: 35, r: 45, dps: 4 },
    { wait: 35, shrink: 30, r: 26, dps: 6 },
    { wait: 30, shrink: 25, r: 13, dps: 9 },
    { wait: 25, shrink: 25, r: 0, dps: 14 },
  ],
  // Beutekisten: so nah (waagerecht, m) muss man heran; was drin sein kann, mit Gewicht (je höher, desto öfter)
  reach: 1.7,
  weapons: [['falke', 5], ['keiler', 4], ['wolf', 5], ['luchs', 3], ['adler', 2], ['nashorn', 1], ['habicht', 1]],
  pistols: [['kobra', 1], ['hornisse', 1]],
  grenades: [['he', 3], ['flash', 2], ['smoke', 2], ['brand', 2]],
  // Heilitems und Schutzplatten (ITEMS, seit 14.12.2026), mit Gewicht
  // Heilitems für die Lebenspunkte; Schutzplatten würfelt jede Kiste extra (chance.plate). Seit 14.12.2026 getrennt
  // (Finn: „Heilgegenstände … für die normalen Leben und nicht nur fürs Schild“), vorher Verband, Platte oder
  // Erste-Hilfe-Set aus einem Topf
  heals: [['verband', 3], ['ifak', 1]],
  // Wahrscheinlichkeiten: Pistole, Weste, Helm (zur Weste), Granate, Heilitem, Schutzplatte, mobile Deckung
  chance: { pistol: 0.35, vest: 0.6, helmet: 0.35, grenade: 0.6, heal: 0.7, plate: 0.45, cover: 0.3 },
  // Beute am Boden (drops.js, seit 14.12.2026): so nah (waagerecht, m) hebt man etwas auf; so viele gleiche
  // Granaten passen auf einen Platz
  pick: 2.2,
  stack: 3,
  // Versorgungsabwurf (supply.js, seit 22.12.2026): at = Sekunden nach dem Start der Zone; das Flugzeug kommt in alt
  // Metern Höhe mit speed m/s, taucht lead Meter vor dem Ziel auf und verschwindet after Meter dahinter; die Last fällt
  // carry Meter vorher heraus und sinkt mit sink m/s; der Rauch hält smoke Sekunden
  supply: { at: [38, 150], alt: 105, speed: 55, lead: 420, after: 480, carry: 46, sink: 7.5, smoke: 60 },
};

// Seltenheit der Beute im Battle Royale (14.12.2026, Finns Wunsch: mehr wie Warzone und Fortnite): Farbe des
// Leuchtrings am Boden, des Hinweises und des Platzes in der Waffenleiste. beam: dazu ein Lichtstrahl, den man
// von weitem sieht. Grob nach dem Preis: je teurer, desto seltener.
export const RARITY = {
  grau: { name: 'Gewöhnlich', color: '#b0b3b8' },
  gruen: { name: 'Ungewöhnlich', color: '#5fc94a' },
  blau: { name: 'Selten', color: '#3d9bf2', beam: true },
  lila: { name: 'Episch', color: '#b45cf0', beam: true },
  gold: { name: 'Legendär', color: '#f2b336', beam: true },
};
const RARITY_OF = {
  natter: 'grau', smoke: 'grau', ammo: 'grau',
  hornisse: 'gruen', kobra: 'gruen', flash: 'gruen', he: 'gruen', vest: 'gruen',
  falke: 'blau', keiler: 'blau', brand: 'blau', helmet: 'blau',
  wolf: 'lila', luchs: 'lila', habicht: 'lila',
  adler: 'gold', nashorn: 'gold',
  verband: 'grau', platte: 'gruen', ifak: 'blau', barriere: 'blau',
};
/** Seltenheit eines Stücks (Waffe, Granate, 'ammo', 'vest' oder 'helmet') */
export const rarityOf = (id) => RARITY_OF[id] || 'grau';

export const BANANA = {
  chance: 1 / 350,
  every: 5,
  minLeft: 20,
  reach: 1.1,
};

// Abschussserien: so viele Abschüsse hintereinander, ohne selbst zu sterben (auch Klappziele im
// Training). In einer Partie nimmt man eine davon mit (Ausrüstung beim Charakter, siehe LOADOUT), X setzt sie
// sofort ein. Im Training verdient man alle nebeneinander und wählt mit X aus (Finns Wunsch vom 11.12.2026).
// Verdient bleibt sie über den Tod und die Runden, bis man sie einsetzt. Einsetzen kostet die ganze Serie:
// Wer 4 Abschüsse hat und den Luftschlag für 3 nimmt, fängt wieder bei 0 an (Finns Wunsch vom 02.12.2026).
// Bei der Atombombe hängt die Zahl davon ab, wie viele Gegner es gibt. unlock: gibt es erst aus einer Kiste,
// danach für immer (Finn, 11.12.2026; vorher gab es Serien in Kisten als Gutschein zum einmaligen Einsetzen).
export const STREAKS = {
  drohne: { id: 'drohne', name: 'Spähdrohne', kills: 2, info: 'Zeigt deinem Team 20 Sekunden lang alle Gegner auf der Karte' },
  luftschlag: { id: 'luftschlag', name: 'Luftschlag', kills: 3, info: 'Eine F-22 feuert auf dein Ziel, Gegner sehen nicht wohin' },
  hubschrauber: {
    id: 'hubschrauber', name: 'Kampfhubschrauber', kills: 4,
    info: 'Du fliegst ihn selbst und schießt mit MG und Raketen genau dorthin, wohin du zielst',
  },
  atombombe: {
    id: 'atombombe', name: 'Atombombe', kills: { training: 5, duel: 5, team: 7 }, unlock: true,
    info: 'Du fliegst den Bomber selbst. Wer getroffen wird, verliert die Runde',
  },
};
export const STREAK_IDS = Object.keys(STREAKS);

// Ausrüstung (Charakter): zwei Pistolen, die man im Kaufmenü kaufen kann, und eine Abschussserie.
// Die Natter bekommt man zu jeder Runde ohnehin (Standardpistole).
export const LOADOUT = { pistols: ['natter', 'kobra'], streak: 'luftschlag' };

// Spähdrohne: fliegt time Sekunden über der Karte und sucht alle every Sekunden nach Gegnern. Wer sie
// sieht, kann sie abschießen (hp), dafür gibt es reward.
export const DRONE = { time: 20, every: 2.4, hp: 70, rise: 1.7, radius: 0.75, reward: 200 };

// Absprung im Battle Royale (game/drop.js, seit 13.12.2026): Alle sitzen in einer C-130 Hercules, die in alt Metern
// Höhe mit speed m/s über die Insel fliegt (180 km/h, etwas langsamer als beim echten Absetzen mit gut 200 km/h,
// damit man Zeit zum Aussuchen hat), höchstens offset Meter neben der Mitte. Springen darf man von lead Metern vor
// bis after Meter hinter der Mitte, danach wird man hinausgeschickt. fall: Freifall in m/s (senkrecht base, im
// Sturzflug bis dive, gebremst slow; vorwärts gleiten bis glide, seitwärts side, ohne Taste drift; ease: wie schnell
// der Fahrtwind des Flugzeugs nachlässt). Echte Springer fallen in Bauchlage gut 50 m/s, im Spiel ist es langsamer,
// damit Zeit zum Lenken bleibt. chute: Fallschirm (ziehen ab manual Metern über dem Boden, von selbst bei auto;
// open: Sekunden bis er offen ist; sinken und vorwärts in m/s wie bei einem echten Flächenfallschirm, mit W schneller
// und steiler, mit S langsamer; turn: Grad pro Sekunde). edge: so weit vom Mittelpunkt landet man höchstens.
export const DROP = {
  alt: 300, speed: 50, offset: 35, lead: 250, after: 280,
  fall: { base: 32, dive: 50, slow: 26, glide: 15, side: 6, drift: 3, ease: 1.4 },
  chute: { manual: 180, auto: 55, open: 0.9, sink: 6, sinkFast: 7.5, sinkSlow: 4.5, fwd: 8, fast: 12, slow: 3.5, turn: 70 },
  edge: 100,
};

// Kampfhubschrauber (Abschussserie, Finns Wunsch vom 11.12.2026): Man fliegt ihn selbst, langsam und auch im
// Schwebeflug, und schießt mit dem MG unter der Nase genau dorthin, wohin man zielt (siehe game/heli.js). Er hat
// hp Trefferpunkte; wird er abgeschossen, ist man ausgeschaltet. Nach time Sekunden ist der Sprit alle: Er fliegt
// allein davon, und man steht wieder am Boden.
export const HELI = {
  time: 40,
  // seit 14.12.2026 400 statt 600 (Finn: „ein bisschen weniger Leben, sodass er nicht so viel aushält“): Mit dem Gewehr
  // braucht es jetzt gut 40 statt gut 65 Treffer
  hp: 400,
  // Panzerung: Kugeln richten nur diesen Anteil aus (Raketen voll). Seit 13.12.2026 0.3 statt 0.45: Die Panzerung des
  // echten Apache hält Gewehrkugeln weitgehend ab, und vier KI-Spieler auf Schwer holten ihn sonst in gut 2 Sekunden herunter
  armor: 0.3,
  // Start: so hoch über der Stelle, an der man ihn ruft (Meter)
  height: 24,
  // Tempo in Metern pro Sekunde: vorwärts, seitwärts, rückwärts, hoch und runter; Beschleunigung (m/s²); so schnell
  // dreht sich die Nase dem Ziel hinterher (Grad pro Sekunde, seit 13.12.2026 wie eine kräftige Drehung auf der Stelle
  // beim echten Apache, vorher bis 137): Schnelle Schwenks übernimmt erst der MG-Turm
  speed: { forward: 34, side: 16, back: 12, climb: 10, accel: 15, yaw: 90 },
  // höchstens so hoch über dem Boden (Meter), so weit weg von der Kartenmitte; ab warn kommt der Hinweis
  ceiling: 110, far: 700, warn: 560,
  // MG: Schuss pro Minute, Streuung (Grad) bei kaltem MG und so viel mehr bei voller Hitze (kurze Feuerstöße
  // treffen genau, Dauerfeuer streut), Hitze pro Schuss, Abkühlen pro Sekunde (bei 1 überhitzt, weiter geht es
  // erst unter cool), so weit reichen die Kugeln (Meter). Der Turm schwenkt wie beim echten M230 des Apache
  // höchstens side Grad nach links und rechts, up Grad hoch und down Grad runter (gegenüber dem Rumpf), und das
  // mit slew Grad pro Sekunde: Schnelle Schwenks holt er erst nach (seit 13.12.2026)
  gun: { rpm: 700, spread: 0.25, bloom: 0.45, heat: 0.04, cooling: 0.2, cool: 0.3, range: 420, side: 100, up: 11, down: 60, slew: 150 },
  // Wackeln in der Luft (seit 13.12.2026): So weit wandert das MG um den Zielpunkt (Grad, im Schwebeflug; bei
  // voller Fahrt fast-mal so weit), jeder Schuss stößt es um bis zu kick Grad weg; der Rumpf schwankt um bis zu
  // move Meter und tilt Grad
  wobble: { gun: 0.55, fast: 2, kick: 0.14, move: 0.16, tilt: 1.3 },
  // Täuschkörper (Taste F, seit 13.12.2026): so viele Salven, je so viele Fackeln, so lange brennen sie
  // (Sekunden), so lange dauert es bis zur nächsten Salve. Lenkraketen, die auf den Hubschrauber zufliegen, folgen
  // den Fackeln, und solange sie brennen, lässt er sich nicht aufschalten
  flares: { count: 4, per: 6, burn: 3.2, wait: 1.2 },
  // Anflug (game/heli.js): so lange fliegt er von allein heran (Sekunden), aus dieser Entfernung (Meter), so viel
  // höher startet er und so weit schwingt er unterwegs zur Seite aus (Meter)
  intro: { time: 5, dist: 150, climb: 22, swing: 18 },
  // Raketen (Taste R): so viele, Abstand zwischen zwei (Sekunden), Streuung (Grad); Flug und Wirkung: ROCKETS.hydra
  rockets: { count: 16, interval: 0.22, spread: 0.5 },
  // Diese Waffen holen ihn mit einem Treffer herunter (seit 14.12.2026, Finns Wunsch: „mit einem Schuss wegkriegen,
  // von dem Lenkraketenwerfer und von dem normalen Raketenwerfer“); dazu die Kanone des Panzers. Habicht zählt auch
  // für die Fliegerfaust der KI
  oneShot: ['nashorn', 'habicht', 'panzer'],
  // Absturz nach dem Abschuss (seit 14.12.2026, Finns Wunsch: „eine Absturzanimation“): Ohne Heckrotor dreht sich der
  // Rumpf gegen den Hauptrotor, bis zu spin (Bogenmaß pro Sekunde, gut 0,8 Umdrehungen), jede Sekunde um spinUp
  // schneller; die Nase kippt auf pitch, er fällt mit fall mal der Erdbeschleunigung (der Rotor trägt noch etwas),
  // höchstens max Sekunden lang, drag bremst das Tempo zur Seite. Das Wrack liegt rest Meter hoch (Fahrwerk
  // eingeknickt), brennt burn Sekunden, qualmt danach und versinkt nach keep Sekunden. Die eigene Kamera schaut nach
  // dem Aufschlag noch watch Sekunden hin
  crash: { spin: 5.2, spinUp: 4, fall: 0.6, drag: 0.35, pitch: -0.45, max: 9, rest: 0.8, burn: 14, keep: 45, watch: 2 },
  // Warnung beim Zielen: Hält ein Gegner den Habicht (die KI ihre Fliegerfaust) im Anschlag und zielt in diesem Kegel
  // (Grad) auf den Hubschrauber, warnt die Anzeige schon vor dem Abschuss (der echte Apache meldet erst den Abschuss
  // selbst; hier früher, weil ein Treffer reicht). again: so lange gilt eine Warnung, dann kommt sie erneut
  warn: { cone: 10, again: 1.6 },
};

// Atombombe: Anflug im Bomber (siehe game/flight.js). Wirkung: Das gegnerische Team ist ausgelöscht,
// die Runde ist gewonnen. Der Bomber hat hp Trefferpunkte; wird er abgeschossen, ist es vorbei.
export const NUKE = {
  // so lange darf man fliegen (Sekunden), dann fällt die Bombe von selbst über dem Ziel
  flyTime: 45,
  // Start: Abstand von der Kartenmitte und Höhe (Meter). So weit draußen, dass man mindestens 7 s Anflug hat
  // und die anderen Zeit haben, ihn abzuschießen
  start: 1250,
  height: 300,
  // Abwurf erlaubt, wenn der Einschlag höchstens so weit von der Kartenmitte entfernt ist
  zone: 90,
  // Fallzeit der Bombe und wie weit sie vom Schwung des Bombers getragen wird (Sekunden)
  fall: 6.5,
  carry: 2.1,
  hp: 420,
  // am Bomber lässt der Schaden nur bis zu dieser Entfernung nach (er fliegt ohnehin weit weg)
  falloff: 160,
  // so weit (Meter) reichen Kugeln, solange ein feindlicher Bomber in der Luft ist
  reach: 800,
  // so lange dauert das Rundenende mit der Explosion
  endTime: 11,
  // Kamera von weitem: so lange nach dem Einschlag
  cine: 7.5,
  // im Training: so lange, bis es weitergeht
  trainTime: 8,
};

// Luftschlag (Abschussserie): Ziel wählen, nach kurzer Warnung feuert eine F-22 mit der Bordkanone auf
// diese Stelle. In der Mitte tödlich, am Rand kaum noch Schaden.
export const SPECIAL = {
  maxRange: 90,
  // Ziel auf der Karte: höher als das gibt es kein Ziel (Hausdächer, Mauerkronen, Containerstapel);
  // begehbar sind höchstens das Dach der Hafenmeisterei (3,6 m) und die Podeste im Hof (2,4 m)
  maxHeight: 4,
  // Warnzeit bis zu den ersten Einschlägen. Die Gegner hören nur den Alarm, wohin es geht, sehen sie nicht
  delay: 3.2,
  radius: 6,
  // Feuerstoß: so viele Granaten in so vielen Sekunden, gestreut um die Mitte (Anteil des Radius)
  rounds: 48,
  burst: 1.2,
  scatter: 0.42,
  // jede Granate explodiert klein: Radius und Schaden direkt am Einschlag
  blastRadius: 2.2,
  damage: 48,
  armorPen: 0.6,
};

// Waffen-Modus im 1 gegen 1 (Lobby bzw. Gegen KI): was man kaufen darf. allow = erlaubte Dinge
// (fehlt es, ist alles erlaubt), free = gibt es zu jeder Runde geschenkt.
const UTILITY = ['messer', 'he', 'flash', 'smoke', 'brand', 'vest', 'helmet'];
export const ARMS = {
  alle: { name: 'Alle Waffen', info: 'Alles darf gekauft werden.' },
  pistolen: {
    name: 'Nur Pistolen', allow: ['natter', 'kobra', 'hornisse', ...UTILITY],
    info: 'Nur Natter, Kobra und Hornisse, dazu Granaten und Weste. Wer trifft, gewinnt.',
  },
  adler: {
    name: 'Scharfschützen', allow: ['natter', 'kobra', 'hornisse', 'adler', ...UTILITY], free: 'adler',
    info: 'Jede Runde gibt es ein Adler geschenkt, sonst nur Pistolen, Granaten und Weste.',
  },
};

// Was außer Waffen noch jemanden ausschalten kann (für Abschussliste und Prämie)
// Panzer auf der Insel (game/tank.js): Tempo in m/s, Drehen in rad/s, Kanone in Grad, Zeiten in Sekunden.
// bullet: Anteil, den Kugeln ausrichten (Explosionen voll); eject: Schaden beim Herausschleudern; crush: ab
// diesem Tempo überrollt er; respawn: neuer Panzer im Training
export const TANK = {
  hp: 900, speed: 10, reverse: 4.5, accel: 4.5, brake: 12, turn: 0.85, turretSpeed: 1.4, gunSpeed: 0.5,
  gunMin: -8, gunMax: 18, reload: 3.2, bullet: 0.3, eject: 40, crush: 1.5, respawn: 25,
};

export const KILLERS = {
  luftschlag: { id: 'luftschlag', name: 'Luftschlag', reward: 300 },
  // MG des Kampfhubschraubers: Schaden je Kugel wie ein Gewehr
  hubschrauber: { id: 'hubschrauber', name: 'Kampfhubschrauber', reward: 150, damage: 24, headMul: 1.6, armorPen: 0.8, rangeMod: 0.985 },
  bombe: { id: 'bombe', name: 'Bombe', reward: 0 },
  atombombe: { id: 'atombombe', name: 'Atombombe', reward: 0 },
  // Battle Royale: außerhalb der Zone erwischt
  zone: { id: 'zone', name: 'Zone', reward: 0 },
  // Kanone des Panzers (game/tank.js); zählt für die Abschussserien wie eine Waffe (streak), er ist keine Serie
  panzer: { id: 'panzer', name: 'Panzer', reward: 150, armorPen: 0.9, streak: true },
};

// Schnellnachrichten im 1 gegen 1 (T, dann 1 bis 6). Übertragen wird nur die Nummer.
export const QUICK_CHAT = ['gg', 'Nice!', 'Sorry!', 'Glück gehabt!', 'Hahaha', 'Warte kurz'];

export const PLAYER = {
  health: 100,
  helmetHeadMul: 0.5,
};

// Schutzweste: 50 Punkte (vorher 100, die hat in einem Leben nie jemand aufgebraucht). Jeder Treffer
// kostet die Weste die Hälfte des Schadens, den sie abhält; leer schützt sie nicht mehr.
export const ARMOR = {
  points: 50,
  vest: { name: 'Schutzweste', price: 650 },
  helmet: { name: 'Weste + Helm', price: 1000, upgrade: 350 },
};

// speed = Lauftempo, sprint = Tempo beim Sprinten (Messer am schnellsten, dann Pistolen, das
// Scharfschützengewehr am langsamsten), sprintOut = Sekunden nach dem Sprint, bis man schießen kann.
// Zielen über Kimme und Korn (rechte Maustaste, "ads"): eye = Abstand Auge -> hinteres Visier,
// zoom = Vergrößerung, time = Sekunden bis voll im Anschlag, speed/spread = Faktoren für Tempo und Streuung.
// mag = Schuss pro Magazin, reserve = Ersatzmunition pro Leben: bei den Hauptwaffen knapp (zwei
// Magazine), wer viel schießt, muss zwischendurch zur Pistole greifen.

// Rückstoßmuster: [hoch, rechts] in Grad pro Schuss
const WOLF_PATTERN = [
  [0, 0], [0.6, 0.0], [0.8, 0.06], [0.9, -0.05], [0.95, 0.1], [0.9, 0.16], [0.8, 0.22], [0.55, -0.35],
  [0.4, -0.55], [0.3, -0.6], [0.15, -0.42], [0.1, 0.5], [0.1, 0.7], [0.05, 0.6], [0.05, 0.3],
  [0.1, -0.5], [0.05, -0.7], [0.05, -0.5], [0.0, 0.4], [0.05, 0.62], [0.05, 0.5], [0.0, -0.3],
  [0.05, -0.62], [0.05, -0.45], [0.0, 0.3], [0.05, 0.55], [0.0, 0.4], [0.05, -0.4], [0.0, -0.55], [0.0, 0.2],
];
const FALKE_PATTERN = [
  [0, 0], [0.35, 0.02], [0.4, -0.03], [0.4, 0.05], [0.35, 0.08], [0.3, -0.1], [0.25, -0.2], [0.2, 0.2],
  [0.15, 0.26], [0.1, -0.25], [0.08, -0.3], [0.05, 0.3], [0.05, 0.28], [0.03, -0.26],
];
// ruhiger als der Wolf: erst hoch, dann nach rechts und links
const LUCHS_PATTERN = [
  [0, 0], [0.5, 0], [0.6, 0.04], [0.7, -0.03], [0.72, 0.05], [0.65, 0.1], [0.55, 0.15], [0.45, 0.22],
  [0.3, 0.3], [0.2, 0.25], [0.15, -0.2], [0.1, -0.45], [0.08, -0.5], [0.05, -0.4], [0.05, -0.2],
  [0.05, 0.3], [0.03, 0.45], [0.03, 0.4], [0, 0.2], [0.03, -0.3], [0.03, -0.45], [0, -0.35], [0.03, 0.25],
  [0.03, 0.4], [0, 0.3], [0.03, -0.2], [0, -0.35], [0.03, -0.2], [0, 0.25], [0, 0.3],
];

// Hornisse: steigt schnell und reißt dann nach beiden Seiten aus, nur kurze Feuerstöße sitzen
const HORNISSE_PATTERN = [
  [0, 0], [0.45, 0.04], [0.55, -0.06], [0.6, 0.1], [0.55, 0.2], [0.45, 0.3], [0.35, -0.2], [0.25, -0.5], [0.18, -0.55],
  [0.12, 0.3], [0.1, 0.6], [0.08, 0.55], [0.06, -0.2], [0.05, -0.6], [0.05, -0.55], [0.05, 0.35], [0.05, 0.6],
];

// Aus der Hüfte geschossen schlägt die Waffe stärker aus als im Anschlag (rechte Maustaste): aim gilt
// für die Trefferlage (Muster bzw. Hochschlagen), view für das Wackeln der Ansicht. Im Anschlag
// bleibt alles wie gehabt (Ansicht 0,65), dazwischen wird überblendet.
export const HIP_RECOIL = { aim: 1.6, view: 1.3 };

// Raketenwerfer (Finns Wunsch vom 02.12.2026). gerade (Nashorn): Die Rakete fliegt geradeaus, sinkt
// kaum und explodiert beim Aufschlag. lenk (Habicht): Lenkrakete gegen Bomber und Spähdrohnen. Zum
// Aufschalten die rechte Maustaste halten und das Ziel lockTime Sekunden im Kreis (lockCone Grad) halten:
// erst schnelles Piepen, dann Dauerton. Ohne Aufschaltung fliegt sie geradeaus, mit kleiner Sprengladung.
// speed in m/s (start: Ausstoß, accel: bis dahin wird sie schneller), life: so lange fliegt sie
// höchstens (dann zerlegt sie sich). Explosion: damage in der Mitte, nimmt bis radius ab wie bei der
// Splittergranate, eine Weste hält (1 - armorPen) davon ab. Direkte Treffer am Bomber (420 Trefferpunkte)
// ziehen plane ab, an einer Spähdrohne drone. near: Abstandszünder am aufgeschalteten Ziel (Meter).
export const ROCKETS = {
  gerade: { start: 38, speed: 62, accel: 120, gravity: 1.6, life: 6, radius: 6, damage: 175, armorPen: 0.8, plane: 140, drone: 200, size: 1 },
  lenk: {
    start: 30, speed: 175, accel: 260, gravity: 0, life: 7, radius: 3.2, damage: 70, armorPen: 0.6, plane: 230, drone: 200, size: 0.8,
    turn: 2.8, near: { plane: 9, drone: 2.2, flare: 4 }, lockTime: 1.1, lockCone: 6, lockRange: 1100,
  },
  // Granate der Panzerkanone (game/tank.js): fliegt schnell und fast gerade, kein Raketenmotor
  panzer: { start: 190, speed: 190, accel: 0, gravity: 3, life: 3.5, radius: 5.5, damage: 165, armorPen: 0.9, plane: 260, drone: 200, size: 0.7 },
  // Raketen des Kampfhubschraubers (Taste R, game/heli.js): ungelenkt, schnell, je Behälter acht
  hydra: { start: 80, speed: 230, accel: 450, gravity: 1.5, life: 4, radius: 5, damage: 140, armorPen: 0.8, plane: 180, drone: 200, size: 1 },
};

export const WEAPONS = {
  natter: {
    name: 'Natter', type: 'Pistole', slot: 'secondary', price: 200, reward: 150, model: 'natter',
    auto: false, rpm: 400, damage: 30, headMul: 2.4, armorPen: 0.5, rangeMod: 0.9,
    mag: 20, reserve: 120, reload: 2.2, draw: 0.45, speed: 6.0, sprint: 8.0, sprintOut: 0.12,
    spread: { base: 4.5, move: 22, air: 80, fire: 14, recovery: 0.28 },
    recoil: { up: 0.85, side: 0.15, decay: 8, viewKick: 1.4 },
    ads: { eye: 0.4, zoom: 1.15, time: 0.14, speed: 0.72, spread: 0.45 },
    view: { pos: [0.125, -0.15, -0.44], rot: [0.03, 0.12, -0.04] },
    sound: 'pistol', tracer: 0, anim: 'pistol', slide: 0.024,
  },
  kobra: {
    name: 'Kobra', type: 'Schwere Pistole', slot: 'secondary', price: 700, reward: 150, model: 'kobra',
    auto: false, rpm: 267, damage: 45, headMul: 2.4, armorPen: 0.93, rangeMod: 0.81,
    mag: 7, reserve: 35, reload: 2.2, draw: 0.55, speed: 5.8, sprint: 7.8, sprintOut: 0.14,
    spread: { base: 3, move: 45, air: 110, fire: 45, recovery: 0.45 },
    recoil: { up: 2.8, side: 0.4, decay: 4, viewKick: 3.2 },
    ads: { eye: 0.42, zoom: 1.15, time: 0.16, speed: 0.72, spread: 0.45 },
    view: { pos: [0.13, -0.16, -0.47], rot: [0.03, 0.12, -0.04] },
    sound: 'heavy', tracer: 0, anim: 'pistol', slide: 0.03,
  },
  // kleine Maschinenpistole, passt in den Platz der Pistole; gibt es erst, wenn man sie freigeschaltet hat
  // (aus einer Kiste oder über die Aufgabe, siehe cosmetics.js), im Training immer
  hornisse: {
    name: 'Hornisse', type: 'Kleine Maschinenpistole', slot: 'secondary', price: 500, reward: 250, model: 'hornisse',
    auto: true, rpm: 950, damage: 16, headMul: 2.4, armorPen: 0.5, rangeMod: 0.76,
    mag: 25, reserve: 75, reload: 2.1, draw: 0.5, speed: 6.0, sprint: 8.0, sprintOut: 0.12,
    spread: { base: 10, move: 15, air: 60, fire: 6, recovery: 0.24 },
    recoil: { pattern: HORNISSE_PATTERN, up: 0.05, side: 0.45, decay: 12, viewKick: 0.5 },
    ads: { eye: 0.3, zoom: 1.15, time: 0.14, speed: 0.78, spread: 0.55 },
    view: { pos: [0.13, -0.155, -0.42], rot: [0.03, 0.12, -0.04] },
    sound: 'hornet', tracer: 3, anim: 'pistol', kick: [0.018, 0.024], slide: 0.024, unlock: true,
  },
  falke: {
    name: 'Falke', type: 'Maschinenpistole', slot: 'primary', price: 1250, reward: 300, model: 'falke',
    auto: true, rpm: 750, damage: 18, headMul: 2.4, armorPen: 0.6, rangeMod: 0.85,
    mag: 30, reserve: 60, reload: 2.6, draw: 0.7, speed: 5.8, sprint: 7.6, sprintOut: 0.16,
    spread: { base: 9, move: 14, air: 55, fire: 5, recovery: 0.22 },
    recoil: { pattern: FALKE_PATTERN, up: 0.05, side: 0.3, decay: 12, viewKick: 0.5 },
    ads: { eye: 0.07, zoom: 1.3, time: 0.18, speed: 0.7, spread: 0.5 },
    view: { pos: [0.15, -0.18, -0.44], rot: [0.03, 0.1, -0.03] },
    sound: 'smg', tracer: 2, anim: 'rifle',
  },
  wolf: {
    name: 'Wolf', type: 'Sturmgewehr', slot: 'primary', price: 2700, reward: 150, model: 'wolf',
    auto: true, rpm: 600, damage: 25, headMul: 2.4, armorPen: 0.775, rangeMod: 0.98,
    mag: 30, reserve: 60, reload: 2.45, draw: 0.9, speed: 5.5, sprint: 7.1, sprintOut: 0.2,
    spread: { base: 3.5, move: 45, air: 90, fire: 7, recovery: 0.3 },
    recoil: { pattern: WOLF_PATTERN, up: 0.05, side: 0.5, decay: 10, viewKick: 0.7 },
    ads: { eye: 0.13, zoom: 1.3, time: 0.24, speed: 0.6, spread: 0.4 },
    view: { pos: [0.16, -0.19, -0.48], rot: [0.03, 0.1, -0.03] },
    sound: 'rifle', tracer: 2, anim: 'rifle',
  },
  keiler: {
    name: 'Keiler', type: 'Schrotflinte', slot: 'primary', price: 1050, reward: 450, model: 'keiler',
    auto: false, rpm: 68, damage: 26, pellets: 9, pelletSpread: 45, headMul: 2.0, armorPen: 0.5, rangeMod: 0.55,
    mag: 8, reserve: 16, reloadStart: 0.35, reload: 0.5, shellReload: true, draw: 0.8, speed: 5.5, sprint: 7.1, sprintOut: 0.2,
    spread: { base: 5, move: 25, air: 70, fire: 0, recovery: 0.3 },
    recoil: { up: 4.5, side: 0.6, decay: 3, viewKick: 5.5 },
    ads: { eye: 0.2, zoom: 1.12, time: 0.2, speed: 0.75, spread: 0.8 },
    view: { pos: [0.16, -0.19, -0.47], rot: [0.03, 0.1, -0.03] },
    sound: 'shotgun', tracer: 0, anim: 'shotgun',
  },
  luchs: {
    name: 'Luchs', type: 'Sturmgewehr mit Rotpunkt', slot: 'primary', price: 3100, reward: 150, model: 'luchs',
    auto: true, rpm: 666, damage: 23, headMul: 2.4, armorPen: 0.7, rangeMod: 0.97,
    mag: 30, reserve: 60, reload: 3.0, draw: 0.9, speed: 5.5, sprint: 7.1, sprintOut: 0.2,
    spread: { base: 3, move: 40, air: 90, fire: 6, recovery: 0.28 },
    recoil: { pattern: LUCHS_PATTERN, up: 0.04, side: 0.4, decay: 11, viewKick: 0.6 },
    ads: { eye: 0.14, zoom: 1.45, time: 0.22, speed: 0.6, spread: 0.35 },
    view: { pos: [0.16, -0.2, -0.48], rot: [0.03, 0.1, -0.03] },
    sound: 'rifle2', tracer: 2, anim: 'rifle', reddot: true,
  },
  adler: {
    // Schaden 88 (wie die Scout in CS): sofort tödlich ist nur ein Kopftreffer, auch mit Helm auf 100 m.
    // Am Körper bleiben je nach Entfernung und Weste 12 bis 22 Lebenspunkte übrig (vorher 115, da
    // reichte jeder Körpertreffer). Preis 4.500 (vorher 4.750)
    name: 'Adler', type: 'Scharfschützengewehr', slot: 'primary', price: 4500, reward: 50, model: 'adler',
    auto: false, rpm: 41, damage: 88, headMul: 2.4, armorPen: 0.975, rangeMod: 0.99,
    mag: 5, reserve: 15, reload: 3.6, draw: 1.1, speed: 5.0, sprint: 6.3, sprintOut: 0.3,
    spread: { base: 70, scoped: 0.6, move: 90, air: 150, fire: 0, recovery: 0.3 },
    recoil: { up: 2.0, side: 0.2, decay: 3, viewKick: 4.5 },
    // eine Zoomstufe, nur solange die rechte Maustaste gehalten wird
    scope: true,
    ads: { eye: 0.05, zoom: 2.75, time: 0.15, speed: 0.51, spread: 1 },
    view: { pos: [0.17, -0.235, -0.56], rot: [0.04, 0.1, -0.04] },
    sound: 'sniper', tracer: 1, anim: 'sniper',
  },
  messer: {
    name: 'Messer', type: 'Messer', slot: 'knife', price: 0, reward: 750, model: 'karambit',
    draw: 0.4, speed: 6.2, sprint: 8.8, sprintOut: 0, armorPen: 0.85,
    // ein Treffer tötet immer, auch mit Weste und Helm (Finns Wunsch: sonst kommt man damit nie durch)
    slash: { damage: 500, range: 1.7, rate: 0.42 },
    stab: { damage: 500, range: 1.45, rate: 1.0 },
    view: { pos: [0.15, -0.13, -0.3], rot: [0.45, 0.45, -0.2] },
    anim: 'knife',
  },
  he: {
    name: 'Splittergranate', short: 'Splitter', type: 'Granate', slot: 'utility', price: 300, reward: 150, model: 'he',
    grenade: 'he', draw: 0.5, speed: 6.0, sprint: 8.0, sprintOut: 0.1,
    view: { pos: [0.15, -0.125, -0.33], rot: [0.15, 0.25, -0.1] }, anim: 'grenade',
  },
  flash: {
    name: 'Blendgranate', short: 'Blend', type: 'Granate', slot: 'utility', price: 200, reward: 0, model: 'flash',
    grenade: 'flash', draw: 0.5, speed: 6.0, sprint: 8.0, sprintOut: 0.1,
    view: { pos: [0.15, -0.125, -0.33], rot: [0.15, 0.25, -0.1] }, anim: 'grenade',
  },
  smoke: {
    name: 'Rauchgranate', short: 'Rauch', type: 'Granate', slot: 'utility', price: 300, reward: 0, model: 'smoke',
    grenade: 'smoke', draw: 0.5, speed: 6.0, sprint: 8.0, sprintOut: 0.1,
    view: { pos: [0.15, -0.125, -0.33], rot: [0.15, 0.25, -0.1] }, anim: 'grenade',
  },
  brand: {
    name: 'Brandgranate', short: 'Brand', type: 'Granate', slot: 'utility', price: 400, reward: 150, model: 'brand',
    grenade: 'brand', draw: 0.5, speed: 6.0, sprint: 8.0, sprintOut: 0.1,
    view: { pos: [0.15, -0.125, -0.33], rot: [0.15, 0.25, -0.1] }, anim: 'grenade',
  },
  // Raketenwerfer (siehe ROCKETS): eine Rakete im Rohr, Nachschub für die Runde in reserve.
  // Eigener Platz (launcher, Taste 6) seit 13.12.2026, vorher teilten sie sich den Platz der Hauptwaffe.
  // optic: im Anschlag Blick durch die Optik, das Bild leicht orange (ui/optik.js, effects/toenung.js)
  nashorn: {
    name: 'Nashorn', type: 'Raketenwerfer', slot: 'launcher', price: 3800, reward: 100, model: 'nashorn',
    auto: false, rpm: 20, damage: ROCKETS.gerade.damage, headMul: 1, armorPen: ROCKETS.gerade.armorPen, rangeMod: 1,
    mag: 1, reserve: 2, reload: 2.9, draw: 1.1, speed: 4.9, sprint: 6.3, sprintOut: 0.3,
    spread: { base: 5, move: 25, air: 70, fire: 0, recovery: 0.3 },
    recoil: { up: 3.5, side: 0.6, decay: 3, viewKick: 5 },
    ads: { eye: 0.05, zoom: 2, time: 0.26, speed: 0.6, spread: 0.3 },
    view: { pos: [0.245, -0.255, -0.52], rot: [0.035, 0.055, -0.03] },
    sound: 'rocket', tracer: 0, anim: 'launcher', rocket: 'gerade', optic: true,
  },
  habicht: {
    name: 'Habicht', type: 'Lenkrakete', slot: 'launcher', price: 2600, reward: 100, model: 'habicht',
    auto: false, rpm: 20, damage: ROCKETS.lenk.damage, headMul: 1, armorPen: ROCKETS.lenk.armorPen, rangeMod: 1,
    mag: 1, reserve: 1, reload: 3.2, draw: 1.1, speed: 5.0, sprint: 6.4, sprintOut: 0.3,
    spread: { base: 5, move: 25, air: 70, fire: 0, recovery: 0.3 },
    recoil: { up: 3, side: 0.5, decay: 3, viewKick: 4 },
    ads: { eye: 0.05, zoom: 2.5, time: 0.26, speed: 0.6, spread: 0.3 },
    view: { pos: [0.245, -0.255, -0.52], rot: [0.035, 0.055, -0.03] },
    sound: 'rocket', tracer: 0, anim: 'launcher', rocket: 'lenk', lock: true, optic: true,
  },
};

// Messer: Team Rot (im 1 gegen 1 der Host) hat ein Karambit, Team Blau (Gast) ein Butterflymesser, im
// Training entscheidet der Zufall. Gleiche Werte, nur Aussehen, Haltung und die Bewegung beim Ziehen sind anders.
export const KNIFE_SKINS = {
  karambit: { name: 'Karambit', model: 'karambit', view: { pos: [0.12, -0.07, -0.29], rot: [0.85, 1.05, -0.05] } },
  butterfly: { name: 'Butterfly', model: 'butterfly', view: { pos: [0.15, -0.13, -0.3], rot: [0.45, 0.45, -0.2] } },
};
export const TEAM_KNIFE = { host: 'karambit', guest: 'butterfly', rot: 'karambit', blau: 'butterfly' };

// feste Reihenfolge, damit die Waffe im Netz als kleine Zahl übertragen werden kann
export const WEAPON_IDS = Object.keys(WEAPONS);
for (const id of WEAPON_IDS) WEAPONS[id].id = id;
// alle Pistolen (für die Ausrüstung: zwei davon kommen ins Kaufmenü)
export const PISTOLS = WEAPON_IDS.filter((id) => WEAPONS[id].slot === 'secondary');

export const GRENADES = {
  // Splittergranate: 130 direkt daneben (vorher 100), nimmt mit dem Abstand ab: 1 m 105, 2 m 82,
  // 3 m 60, 4 m 41; eine Weste hält die Hälfte ab
  he: { fuse: 1.6, radius: 7.5, damage: 130, armorPen: 0.5 },
  // Blendgranate: bis "full" Meter blendet sie voll, danach weniger, ab "radius" gar nicht mehr;
  // maxBlind = längste Blendung in Sekunden (die erste Hälfte davon ganz weiß)
  flash: { fuse: 1.6, radius: 40, full: 10, maxBlind: 6.5 },
  smoke: { fuse: 1.8, radius: 3.6, duration: 16, stopSpeed: 0.25 },
  // Brandgranate: zündet beim ersten Aufschlag am Boden (spätestens nach fuse), brennt duration Sekunden
  // im Umkreis radius; alle tick Sekunden damage Schaden, Westen helfen nicht. Rauch löscht das Feuer.
  brand: { fuse: 2.6, radius: 3.1, duration: 7, spread: 0.7, tick: 0.25, damage: 8, height: 1.7 },
  throwSpeed: 15.5,
  lobSpeed: 7.0,
  bodyRadius: 0.04,
};

// Reihenfolge im Kaufmenü
export const SHOP = [
  { title: 'Pistolen', items: ['natter', 'kobra', 'hornisse'] },
  { title: 'MP & Schrot', items: ['falke', 'keiler'] },
  { title: 'Gewehre', items: ['wolf', 'luchs', 'adler'] },
  { title: 'Ausrüstung', items: ['vest', 'helmet'] },
  { title: 'Granaten', items: ['he', 'flash', 'smoke', 'brand'] },
  { title: 'Werfer', items: ['nashorn', 'habicht'] },
];

// Plätze in der Waffenleiste, der Reihe nach auf den Tasten 1 bis 6
export const SLOT_KEYS = ['primary', 'secondary', 'knife', 'util1', 'util2', 'launcher'];
// im Battle Royale stattdessen fünf freie Plätze für alles und das Messer auf der 6 (inventory.js)
export const ROYALE_KEYS = ['b1', 'b2', 'b3', 'b4', 'b5', 'knife'];

// Heilitems und Schutzplatten im Battle Royale (seit 14.12.2026, Finns Wunsch: „Außerdem muss es dann auch Heal
// Items geben“; Modelle nach echten Vorbildern in src/weapons/items.js). Sie liegen auf den fünf Plätzen wie Waffen.
// Linke Maustaste halten, bis der Balken voll ist; loslassen, Wechseln oder Sprinten bricht ab, dabei geht man
// langsamer (ITEM_USE.slow). heal: so viele Lebenspunkte, höchstens bis max; armor: so viele Westenpunkte (bis
// ARMOR.points); time: Sekunden; stack: so viele auf einem Platz; doing: Text am Balken; hold: Lage in der Hand.
export const ITEMS = {
  verband: {
    id: 'verband', item: true, name: 'Verbandpäckchen', short: 'Verband', slot: 'item', use: 'heal',
    heal: 25, max: 75, time: 3, stack: 5, doing: 'Verband wird angelegt …',
    draw: 0.35, speed: 6.0, sprint: 8.0, sprintOut: 0.1,
    view: { pos: [0.15, -0.12, -0.38], rot: [0.2, 0.65, -0.15] }, hold: { pos: [0, 0.045, 0.005], rot: [0, 0, 0.1] },
  },
  ifak: {
    id: 'ifak', item: true, name: 'Erste-Hilfe-Set', short: 'Erste Hilfe', slot: 'item', use: 'heal',
    heal: 100, max: 100, time: 6, stack: 2, doing: 'Wunden werden versorgt …',
    draw: 0.45, speed: 6.0, sprint: 8.0, sprintOut: 0.1,
    view: { pos: [0.2, -0.165, -0.5], rot: [0.15, 0.45, -0.1] }, hold: { pos: [0, 0.07, -0.01], rot: [0, 0, 0] },
  },
  platte: {
    id: 'platte', item: true, name: 'Schutzplatte', short: 'Platte', slot: 'item', use: 'armor',
    armor: 25, time: 1.8, stack: 4, doing: 'Schutzplatte wird eingeschoben …',
    draw: 0.4, speed: 6.0, sprint: 8.0, sprintOut: 0.1,
    view: { pos: [0.27, -0.27, -0.62], rot: [-0.45, 0.8, 0.2] }, hold: { pos: [0, 0.15, 0], rot: [0, 0, 0] },
  },
  barriere: {
    id: 'barriere', item: true, name: 'Mobile Deckung', short: 'Deckung', slot: 'item', use: 'cover',
    time: 0.9, stack: 2, doing: 'Deckung wird aufgestellt …',
    draw: 0.45, speed: 5.6, sprint: 7.4, sprintOut: 0.12,
    view: { pos: [0.3, -0.36, -0.68], rot: [-0.2, 0.75, 0.1] }, hold: { pos: [0, 0.17, 0], rot: [0, 0, 0] },
  },
};
export const ITEM_USE = { slow: 0.55 };

// Mobile Deckung (game/deckung.js): so hoch (m; geduckt ist man 1,37 m groß, stehend schaut man aus 1,64 m darüber),
// so weit vor einem, so viele Trefferpunkte (gut 20 Treffer mit dem Wolf), höchstens so viele gleichzeitig
export const COVER = { height: 1.3, ahead: 1.15, hp: 520, most: 5 };

/** Waffe oder Gegenstand (Heilitem, Schutzplatte) zu einer Id */
export const itemDef = (id) => WEAPONS[id] || ITEMS[id];
/** so viele gleiche Stücke passen im Battle Royale auf einen Platz (Granaten ROYALE.stack, Waffen eins) */
export const stackOf = (def) => def.stack ?? (def.slot === 'utility' ? ROYALE.stack : 1);
