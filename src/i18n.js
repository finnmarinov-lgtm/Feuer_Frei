// Sprache der Oberfläche: Deutsch oder Englisch, in den Einstellungen wählbar. Ohne Wahl richtet
// sie sich nach dem Browser (Deutsch zuerst -> Deutsch, sonst Englisch).
//
// So funktioniert es: Die Seite ist auf Deutsch geschrieben, das bleibt die Quelle.
// Beim Start werden die Texte im Dokument gegen die englischen getauscht - auch bei
// allem, was später dazukommt (Kaufmenü, Lobby, Meldungen), dafür sorgt der
// MutationObserver. Steht die Sprache auf Deutsch, passiert schlicht nichts.
//
// Vorteil: Es müssen keine 300 Stellen im Quelltext umgebaut werden, und im
// HTML bleibt der deutsche Text stehen, den Google liest.

const KEY = 'feuer-frei-sprache';

export function sprache() {
  try {
    const s = localStorage.getItem(KEY);
    if (s === 'de' || s === 'en') return s;
  } catch {}
  // noch nichts gewählt: Deutsch, wenn der Browser zuerst Deutsch möchte, sonst Englisch. Früher
  // immer Englisch; auf deutschen Handys ließen viele dann den Browser übersetzen, und die Texte
  // sprangen hin und her (das Spiel übersetzte zurück). Das Übersetzen ist jetzt abgeschaltet.
  const first = (navigator.languages?.[0] || navigator.language || '').toLowerCase();
  return first.startsWith('de') ? 'de' : 'en';
}

export function setSprache(code) {
  try { localStorage.setItem(KEY, code === 'de' ? 'de' : 'en'); } catch {}
  location.reload();
}

// Deutsch -> Englisch. Schlüssel ist der Text, wie er im Dokument steht.
const EN = {
  // Laden und Hauptmenü
  'Lade Arena …': 'Loading arena …',
  'Mit Freunden online (1 gegen 1 bis 4 gegen 4), gegen die KI, Battle Royale oder Training':
    'Play online with friends (1v1 up to 4v4), against the AI, Battle Royale, or practise',
  'Mehrspieler': 'Multiplayer',
  'Gegen KI': 'Vs AI',
  'Training': 'Training',
  'Skins & Aufgaben': 'Skins & challenges',
  // Charakter: Ausrüstung (zwei Pistolen, eine Serie) und Skins
  'Charakter': 'Character',
  'Ausrüstung': 'Loadout',
  'Zwei davon gibt es im Kaufmenü. Die Natter hast du jede Runde ohnehin.': 'Two of them are in your buy menu. You get the Natter every round anyway.',
  'Eine nimmst du mit. Einsetzen kostet die ganze Serie, danach zählt es von vorne.': 'You take one along. Using it costs your whole streak, then the count starts over.',
  'Aussehen': 'Looks',
  'Figur': 'Soldier',
  'Gesperrt: aus Kisten oder': 'Locked: from cases or',
  'Gesperrt': 'Locked',
  'aus Kisten oder': 'from cases or',
  'Nicht in deiner Ausrüstung': 'Not in your loadout',
  'Auswahl: Charakter im Hauptmenü': 'Pick yours under Character in the main menu',
  'Ab jetzt für immer in deiner Ausrüstung (Charakter)': 'Yours for good, now in your loadout (Character)',
  'Kisten': 'Cases',
  'Einstellungen': 'Settings',
  'Steuerung': 'Controls',
  'Allgemein': 'General',
  'Karte': 'Map',
  'Hof': 'Yard',
  'Lagerhalle': 'Warehouse',
  'Hafen': 'Harbour',
  'Insel': 'Island',

  // Beschreibungstext unter dem Menü
  'Feuer Frei – 3D-Shooter im Browser': 'Feuer Frei – a 3D shooter in your browser',
  'Ein kostenloses Browserspiel: Der Shooter läuft ohne Installation und ohne Konto direkt im Browser, am PC mit Maus und Tastatur, am Handy und Tablet mit Touch-Steuerung.':
    'A free browser game: the shooter runs without any install and without an account, on desktop with mouse and keyboard, on phones and tablets with touch controls.',
  'Lobby erstellen, Link verschicken – zu zweit 1 gegen 1, mit mehr Leuten Team-Spiel bis 4 gegen 4.':
    'Create a lobby, send the link – two players make it 1v1, more turn it into a team match up to 4v4.',
  '1 gegen 1 gegen einen Computer-Gegner in vier Stärken.': '1v1 against a computer opponent in four difficulty levels.',
  'jeder gegen jeden auf der Insel gegen bis zu 14 KI-Spieler, Waffen aus Kisten, die Zone wird immer kleiner.':
    'everyone against everyone on the island with up to 14 AI players, weapons from crates, and a shrinking zone.',
  'freies Üben an Klappzielen, ohne Zeitgrenze.': 'free practice on flip targets, no time limit.',
  'Hof, Lagerhalle, Hafen und die große Insel.': 'Yard, Warehouse, Harbour and the big Island.',
  'alle Waffen, nur Pistolen oder Scharfschützen, dazu Messer und Granaten aus dem Kaufmenü.':
    'all weapons, pistols only or snipers, plus knife and grenades from the buy menu.',
  'Abschussserien:': 'Killstreaks:',
  'Spähdrohne, Luftschlag mit der F-22 und die Atombombe, bei der du den Bomber selbst fliegst.':
    'recon drone, air strike with the F-22, and the nuke where you fly the bomber yourself.',
  'für Waffen, Messer und Figur, freigeschaltet über Aufgaben und Kisten (Erkennungsmarken gibt es fürs Spielen, kein echtes Geld).':
    'for weapons, knife and character, unlocked through challenges and cases (you earn dog tags by playing, no real money).',
  'Gebaut mit Three.js und der Physik-Engine Rapier.': 'Built with Three.js and the Rapier physics engine.',
  'Mehrspieler:': 'Multiplayer:',
  'Gegen KI:': 'Vs AI:',
  'Training:': 'Training:',
  'Karten:': 'Maps:',
  'Waffen:': 'Weapons:',
  'Skins': 'Skins',

  // Lobby
  'Dein Name': 'Your name',
  'Lobby erstellen': 'Create lobby',
  'Du bekommst einen Code und einen Link für deine Freunde. Zu zweit wird es ein 1 gegen 1, mit mehr Leuten ein Team-Spiel bis 4 gegen 4.':
    'You get a code and a link for your friends. Two players make it 1v1, more turn it into a team match up to 4v4.',
  'Beitreten': 'Join',
  'Code oder Link von deinem Freund:': 'Code or link from your friend:',
  'z. B. K7P2QX': 'e.g. K7P2QX',
  'Lobby-Code': 'Lobby code',
  'Link kopieren': 'Copy link',
  'Teilen': 'Share',
  'Mit KI auffüllen': 'Fill with bots',
  'Das kleinere Team bekommt KI-Spieler, bis beide gleich groß sind': 'The smaller team gets bots until both sides are equal',
  'Starten': 'Start',
  'Modus': 'Mode',
  'Kampf': 'Deathmatch',
  'Bombe': 'Bomb',
  'Waffen': 'Weapons',
  'Alle': 'All',
  'Nur Pistolen': 'Pistols only',
  'Scharfschützen': 'Snipers',
  'Leben pro Runde': 'Lives per round',
  'Gewonnen hat, wer zuerst': 'Winner is whoever first wins',
  'Runden gewinnt': 'rounds',
  'KI-Stärke': 'Bot difficulty',
  'Anfänger': 'Beginner',
  'Leicht': 'Easy',
  'Mittel': 'Medium',
  'Schwer': 'Hard',
  'Zurück': 'Back',

  // Gegen KI
  'Ein Computer-Gegner spielt nach denselben Regeln wie ein Freund im 1 gegen 1.':
    'A computer opponent plays by the same rules as a friend would in a 1v1.',
  'Schwierigkeit': 'Difficulty',
  'Los geht’s': 'Start',

  // Pause
  'Pause': 'Pause',
  'Das Spiel läuft weiter – du stehst gerade still.': 'The match keeps running – you are standing still right now.',
  'Weiter': 'Resume',
  'Training beenden': 'End training',
  'Klicken zum Weiterspielen': 'Click to resume',

  // Einstellungen
  'Mausempfindlichkeit': 'Mouse sensitivity',
  '(wie in CS)': '(as in CS)',
  'Sichtfeld': 'Field of view',
  'Lautstärke': 'Volume',
  'Grafik': 'Graphics',
  '(automatisch passt sie zu deinem Rechner)': '(automatic picks what fits your computer)',
  'Sehr niedrig': 'Very low',
  'Niedrig': 'Low',
  'Hoch': 'High',
  'Ultra': 'Ultra',
  'Auflösung': 'Resolution',
  '(weniger = flüssiger, aber unschärfer)': '(less = smoother, but blurrier)',
  'Fadenkreuzfarbe': 'Crosshair colour',
  'Grün': 'Green',
  'Weiß': 'White',
  'Gelb': 'Yellow',
  'Türkis': 'Cyan',
  'Pink': 'Pink',
  'Notizblock-Taste': 'Notepad key',
  '(wechselt sofort zum weißen Notizblatt)': '(switches instantly to a blank white page)',
  'Touch-Steuerung': 'Touch controls',
  '(Handy und Tablet)': '(phone and tablet)',
  'Automatisch': 'Automatic',
  'An': 'On',
  'Aus': 'Off',
  'Touch-Empfindlichkeit': 'Touch sensitivity',
  '(Umsehen per Wischen)': '(looking around by swiping)',
  'Zielen per Klick umschalten (statt Taste halten)': 'Toggle aiming with a click (instead of holding)',
  'Zeiger in der Mitte halten': 'Keep the cursor centred',
  '(falls beim Spielen der Mauszeiger auftaucht; das Zielen fühlt sich dann etwas anders an)': '(if the cursor shows up while playing; aiming will feel slightly different)',
  'Vollbild beim Start (schützt Strg+W)': 'Fullscreen on start (protects Ctrl+W)',
  'Radar anzeigen (kleine Karte oben links)': 'Show radar (small map, top left)',
  'Schnee im Hof (von Dezember bis Februar)': 'Snow in the Yard (December to February)',
  'Geräusche anzeigen (Schüsse, Schritte und Explosionen als Zeichen um das Fadenkreuz)': 'Show sounds (gunshots, footsteps and explosions as icons around the crosshair)',
  'Bilder pro Sekunde anzeigen': 'Show frames per second',
  'Sprache': 'Language',

  // Steuerung
  'Zum Ändern auf eine Taste klicken und die neue drücken (auch Maustaste 3 bis 5).':
    'To change a key, click it and press the new one (mouse buttons 3 to 5 work too).',
  'löscht die Belegung,': 'clears the binding,',
  'bricht ab. Mit': 'cancels. With',
  'kommt eine zweite Taste dazu.': 'you add a second key.',
  'Auf dem Handy': 'On a phone',
  'Linker Daumen: Stick zum Laufen (ganz nach vorne schieben = Sprinten). Rechter Daumen: wischen zum Umsehen. Roter Knopf: schießen, beim Halten weiter wischen und zielen. Kreis-Knopf: Zielen an/aus. Pfeile: springen und ducken (beim Sprinten ducken = rutschen). Unten tippst du die Waffe an. Runder Knopf über dem Feuerknopf: Abschussserie (Drohne, Luftschlag, Atombombe), sobald der Ring voll ist. Stecknadel oben rechts: die Stelle in der Bildmitte fürs Team markieren (Team-Spiel).':
    'Left thumb: stick to move (push it all the way forward to sprint). Right thumb: swipe to look around. Red button: shoot, keep swiping while holding to aim. Circle button: aiming on/off. Arrows: jump and crouch (crouch while sprinting = slide). Tap a weapon at the bottom. Round button above the fire button: killstreak (drone, air strike, nuke) once the ring is full. Pin at the top right: mark the spot in the middle of the screen for your team (team match).',
  'Tipp wie in CS: Im Stehen treffen die Waffen am besten. Kurz vor dem Schuss stoppen, und bei langen Salven die Maus nach unten ziehen.':
    'Tip, same as in CS: weapons are most accurate standing still. Stop just before you shoot, and pull the mouse down during long bursts.',
  'Standard wiederherstellen': 'Reset to default',

  // Ergebnis
  'Training beendet': 'Training finished',
  'Neuer Skin freigeschaltet!': 'New skin unlocked!',
  'Nochmal': 'Play again',
  'Nochmal auf Anfänger': 'Play again on Beginner',
  'Nochmal auf Leicht': 'Play again on Easy',
  'Nochmal auf Mittel': 'Play again on Medium',
  'Hauptmenü': 'Main menu',

  // Kaufmenü und Anzeige im Spiel
  'Kaufmenü': 'Buy menu',
  'Schließen (B)': 'Close (B)',
  'Linksklick kaufen': 'Left click to buy',
  'Rechtsklick zurückgeben (nur in der Kaufzeit)': 'Right click to refund (only during buy time)',
  'schließen': 'to close',
  'Kaufzeit': 'Buy time',
  'Du': 'You',
  'Gegner': 'Opponent',
  'Bombe legen': 'Plant bomb',
  'Kaufen': 'Buy',

  // Kartenbeschreibungen im Menü
  'Sandiger Innenhof: zwei Gassen, Tunnel durch das Haus in der Mitte, Balkon, Uhrturm.':
    'Sandy courtyard: two alleys, a tunnel through the building in the middle, balcony, clock tower.',
  'Halle mit Hochregalen, Büro in der Mitte, Laufsteg und Rolltoren. Enger, mehr Nahkampf.':
    'Warehouse with tall shelves, an office in the middle, a catwalk and roller doors. Tighter, more close combat.',
  'Groß und offen: Containerhafen auf einer Mole mit Wasser zu beiden Seiten, Kran in der Mitte. Für 3 gegen 3 und 4 gegen 4.':
    'Big and open: a container harbour on a pier with water on both sides and a crane in the middle. Made for 3v3 and 4v4.',
  'Große Mittelmeerinsel fürs Battle Royale: Dorf mit Kirche, Hafen, Militärbasis, Burgruine, Leuchtturm und viele Büsche zum Verstecken.':
    'A big Mediterranean island for battle royale: a village with a church, a harbour, a military base, castle ruins, a lighthouse and lots of bushes to hide in.',

  // KI-Stärken
  'Reagiert sehr langsam, trifft kaum, kauft keine Gewehre und fordert keine Luftschläge an. Zum Üben.':
    'Reacts very slowly, rarely hits, buys no rifles and calls no air strikes. For practice.',
  'Reagiert langsam, trifft selten und läuft beim Schießen herum. Gut zum Reinkommen.':
    'Reacts slowly, rarely hits and keeps moving while shooting. Good for getting started.',
  'Solider Gegner: bleibt zum Schießen stehen, hört deine Schritte, fordert Luftschläge an.':
    'A solid opponent: stops to shoot, hears your footsteps, calls air strikes.',
  'Reagiert blitzschnell, trifft oft den Kopf und spielt die Bombe klug. Wer sie besiegt, bekommt eine Überraschung.':
    'Reacts in a flash, often hits the head and plays the bomb smartly. Beat it and you get a surprise.',

  // Waffen-Modi
  'Alle Waffen': 'All weapons',
  'Alles darf gekauft werden.': 'Everything can be bought.',
  'Nur Natter, Kobra und Hornisse, dazu Granaten und Weste. Wer trifft, gewinnt.':
    'Natter, Kobra and Hornisse only, plus grenades and vest. Whoever hits, wins.',
  'Jede Runde gibt es ein Adler geschenkt, sonst nur Pistolen, Granaten und Weste.':
    'Every round you get an Adler for free, otherwise pistols, grenades and vest only.',

  // Touch-Knöpfe (Vorlesehilfe)
  'Schießen': 'Shoot',
  'Zielen': 'Aim',
  'Springen': 'Jump',
  'Ducken': 'Crouch',
  'Nachladen': 'Reload',
  'Luftschlag': 'Air strike',
  'Schnellnachricht': 'Quick message',
  'Statistik': 'Scoreboard',
  'Bitte dreh dein Gerät quer': 'Please turn your device sideways',
  'Das Spiel läuft im Querformat.': 'The game runs in landscape.',

  // ---------- Anzeige im Spiel ----------
  'Runde gewonnen': 'Round won',
  'Runde verloren': 'Round lost',
  'Siegprämie': 'win bonus',
  'Niederlagenbonus': 'loss bonus',
  'Runde läuft': 'Round running',
  'Rundenende': 'Round over',
  'Bombe wird gelegt …': 'Planting bomb …',
  'Bombe wird entschärft …': 'Defusing bomb …',
  'Bombe entschärfen': 'Defuse bomb',
  'Bombe tickt': 'Bomb ticking',
  'Bombenplatz': 'Bomb site',
  'Bombe gelegt!': 'Bomb planted!',
  'Du hast die Bombe entschärft': 'You defused the bomb',
  'Du hast keine Leben mehr': 'You are out of lives',
  'Zurück im Duell': 'Back in the duel',
  'Zurück im Spiel': 'Back in the match',
  'Abschüsse': 'Kills',
  // Abschussserien
  'Abschussserie': 'Killstreak',
  'Abschussserie wählen': 'Pick a killstreak',
  'Abschussserien: Abschüsse hintereinander, ohne zu sterben': 'Killstreaks: kills in a row without dying',
  'aus Kiste': 'from a case',
  'Spähdrohne': 'Recon drone',
  'Atombombe': 'Nuke',
  'Zeigt deinem Team 20 Sekunden lang alle Gegner auf der Karte': 'Shows your team every enemy on the map for 20 seconds',
  'Eine F-22 feuert mit der Bordkanone in den Kreis': 'An F-22 rakes the circle with its cannon',
  'Runden zum Sieg': 'Rounds to win',
  'Modell der F-22:': 'F-22 model:',
  'Du fliegst den Bomber selbst. Wer getroffen wird, verliert die Runde': 'You fly the bomber yourself. Whoever gets hit loses the round',
  'Noch keine Abschussserie': 'No killstreak yet',
  'Gerade nicht möglich': 'Not possible right now',
  'Tippe auf den Serien-Knopf': 'Tap the killstreak button',
  'Spähdrohne ist in der Luft': 'Recon drone is up',
  'Gegner erscheinen auf dem Radar': 'Enemies show up on the radar',
  'Spähdrohne deines Teams': 'Your team’s recon drone',
  'Feindliche Spähdrohne!': 'Enemy recon drone!',
  'Schieß sie ab, sonst sieht sie dich': 'Shoot it down or it will see you',
  'Deine Spähdrohne wurde abgeschossen': 'Your recon drone was shot down',
  'Spähdrohne abgeschossen': 'Recon drone shot down',
  'Zieldrohne abgeschossen': 'Target drone down',
  'Munition aufnehmen': 'Pick up ammo',
  'Munition ist voll': 'Ammo is full',
  'Munition': 'Ammo',
  'Sie kommt gleich wieder': 'It will be back in a moment',
  'Eine Spähdrohne sieht dich': 'A recon drone can see you',
  'Einschlag in': 'Impact in',
  'Du sitzt im Bomber': 'You are in the bomber',
  'Maus lenkt': 'Mouse steers',
  'Wischen lenkt': 'Swipe to steer',
  'Linksklick wirft die Bombe ab': 'left click drops the bomb',
  'roter Knopf wirft die Bombe ab': 'red button drops the bomb',
  'roter Knopf wirft ab': 'red button drops',
  'Stick: Schub und Kurve': 'Stick: throttle and turn',
  'Schub': 'throttle',
  'Abwurf': 'drop',
  'Visier': 'bombsight',
  'Tempo': 'Speed',
  'Höhe': 'Altitude',
  'Kampfhubschrauber': 'Attack helicopter',
  'Du fliegst ihn selbst und schießt mit MG und Raketen genau dorthin, wohin du zielst': 'You fly it yourself, and its machine gun and rockets hit exactly where you aim',
  'Du fliegst den Kampfhubschrauber': 'You are flying the attack helicopter',
  'Wischen zielt · Feuerknopf schießt': 'Swipe to aim · fire button shoots',
  'Maus zielt · Linksklick schießt': 'Mouse aims · left click fires',
  'Der Sprit ist alle': 'Out of fuel',
  'Der Hubschrauber fliegt allein zurück': 'The helicopter flies back on its own',
  'Dein Hubschrauber wurde abgeschossen': 'Your helicopter was shot down',
  'Feindlicher Kampfhubschrauber!': 'Enemy attack helicopter!',
  'Schieß ihn ab, bevor er dich erwischt': 'Shoot it down before it gets you',
  'Noch ein Treffer, und der Hubschrauber stürzt ab': 'One more hit and the helicopter goes down',
  'Ein Treffer kostet viele Trefferpunkte': 'One hit costs a lot of hit points',
  'Hubschrauber': 'Helicopter',
  'Sprit': 'Fuel',
  'MG überhitzt': 'Gun overheated',
  'Zu weit draußen, kehr um': 'Too far out, turn back',
  'Sprit fast alle': 'Almost out of fuel',
  'Maus zielt': 'Mouse aims',
  'fliegen': 'fly',
  'hoch, runter': 'up, down',
  'schießen': 'fire',
  'heranholen': 'zoom in',
  'Wischen zielt': 'Swipe to aim',
  'Stick fliegt': 'Stick flies',
  'Pfeile: hoch und runter': 'Arrows: up and down',
  'Feuerknopf schießt': 'Fire button shoots',
  'Kampfhubschrauber im Anflug': 'Attack helicopter inbound',
  'Gleich übernimmst du das Steuer': 'You take the controls in a moment',
  'Keine Raketen mehr': 'Out of rockets',
  'Raketen': 'Rockets',
  'Raketen-Knopf feuert Raketen': 'Rocket button fires rockets',
  'Flare-Knopf wirft Täuschkörper': 'Flare button drops decoys',
  'Keine Flares mehr': 'Out of flares',
  'Kanone am Anschlag': 'Gun at its limit',
  'Rotes Licht': 'Red light',
  'Grünes Licht': 'Green light',
  'Freifall': 'Free fall',
  'Fallschirm ziehen!': 'Pull the parachute!',
  'Fallschirm offen': 'Parachute open',
  'Fallen': 'Falling',
  'Noch rotes Licht': 'Still red light',
  'Bei grünem Licht darfst du springen': 'You may jump at the green light',
  'Raus mit dir!': 'Out you go!',
  'Das Flugzeug ist über die Insel hinweg': 'The plane has passed the island',
  'Noch zu hoch': 'Still too high',
  'Zu weit draußen, der Wind treibt dich zurück': 'Too far out, the wind pushes you back',
  'Springen erst bei grünem Licht': 'Jump only at the green light',
  'umsehen': 'look around',
  'springen': 'jump',
  'Wischen': 'Swipe',
  'Stick': 'Stick',
  'gleiten': 'glide',
  'Sprung-Knopf': 'Jump button',
  'Blickrichtung': 'view direction',
  'nach unten schauen': 'look down',
  'Sturzflug': 'dive',
  'bremsen': 'brake',
  'seitwärts': 'sideways',
  'schneller': 'faster',
  'langsamer': 'slower',
  'drehen': 'turn',
  'dem Sprung-Knopf': 'the jump button',
  'Schnell Flares werfen': 'Drop flares now',
  'Nachladen · im Hubschrauber: Raketen': 'Reload · in the helicopter: rockets',
  'Waffe begutachten · im Hubschrauber: Flares': 'Inspect weapon · in the helicopter: flares',
  'Schaltet auf alles auf, was fliegt': 'Locks onto anything that flies',
  'Bomber': 'Bomber',
  'Zeit': 'Time',
  'Jetzt abwerfen!': 'Drop it now!',
  'Flieg über das Ziel': 'Fly over the target',
  'Kehr um, das Ziel liegt hinter dir': 'Turn back, the target is behind you',
  'Noch zu weit weg': 'Still too far away',
  'Der gelbe Ring muss im roten Kreis sein': 'The yellow ring must be inside the red circle',
  'Der Autopilot übernimmt': 'The autopilot takes over',
  'Die Bombe fällt von selbst': 'The bomb drops by itself',
  'Bombe abgeworfen': 'Bomb away',
  'Es fällt schon eine Atombombe': 'A nuke is already falling',
  'Zurück am Boden': 'Back on the ground',
  'Die Atombombe behältst du': 'You keep the nuke',
  'Dein Bomber wurde abgeschossen': 'Your bomber was shot down',
  'Abgestürzt': 'Crashed',
  'Dein Bomber ist zerschellt, die Bombe mit ihm': 'Your bomber hit the ground, and the bomb with it',
  'Zu tief! Zieh hoch': 'Too low! Pull up',
  'Atombombe deines Teams': 'Your team’s nuke',
  'Atombombe!': 'Nuke!',
  'Dagegen hilft nichts mehr': 'Nothing can stop it now',
  'Bomber deines Teams': 'Your team’s bomber',
  'Feindlicher Bomber im Anflug!': 'Enemy bomber incoming!',
  'Schieß ihn ab, bevor er die Atombombe abwirft': 'Shoot it down before it drops the nuke',
  'Deine Atombombe hat alles ausgelöscht': 'Your nuke wiped everything out',
  'Du standest im eigenen Feuer': 'You stood in your own fire',
  'Luftschlag: Ziel auf der Karte antippen · roter Knopf bestätigt · Flugzeug bricht ab':
    'Air strike: tap the target on the map · red button confirms · plane cancels',
  'Luftschlag: Ziel mit der Maus auf der Karte wählen': 'Air strike: pick the target on the map with the mouse',
  'bestätigen': 'confirms',
  'abbrechen': 'cancels',
  'oder': 'or',
  'Linksklick': 'Left click',
  'Rechtsklick': 'Right click',
  'Bomben-Knopf halten': 'Hold the bomb button',
  'Entschärfen …': 'Defusing …',
  'Entschärfen': 'Defuse',

  // Kaufmenü
  'Standardpistole, genau im Stand': 'Standard pistol, accurate when standing still',
  'Kopftreffer sind tödlich': 'Headshots are lethal',
  'Genau auch im Laufen': 'Accurate even while moving',
  'Nah ein Treffer, weit schwach': 'One hit up close, weak at range',
  'Stark, aber mit Rückstoß': 'Strong, but with recoil',
  'Rotpunktvisier, ruhiger Rückstoß': 'Red dot sight, calm recoil',
  'Ein Kopftreffer reicht': 'One headshot is enough',
  'Weniger Schaden am Körper': 'Less damage to the body',
  'Schützt auch den Kopf': 'Protects the head as well',
  'Schaden im Umkreis': 'Damage in a radius',
  'Blendet, wer hinsieht': 'Blinds whoever looks at it',
  'Ausrüstung': 'Equipment',
  'Kaufen gerade nicht möglich': 'Can’t buy right now',
  'Kaufen jederzeit': 'Buy any time',
  'Kaufen nicht möglich': 'Can’t buy',
  'Nur im Spawn während der Kaufzeit': 'Only at spawn during buy time',
  'Schon ausgerüstet': 'Already equipped',

  // Waffen und Ausrüstung
  'Schutzweste': 'Vest',
  'Weste + Helm': 'Vest + helmet',
  'Messer': 'Knife',
  'Granate': 'Grenade',
  'Granaten': 'Grenades',
  'Splittergranate': 'Frag grenade',
  // Kurznamen in der Waffenleiste
  'Splitter': 'Frag',
  'Blend': 'Flash',
  'Rauch': 'Smoke',
  'Brand': 'Fire',
  // Raketenwerfer
  'Werfer': 'Launchers',
  'Raketenwerfer': 'Rocket launcher',
  'Lenkrakete': 'Guided missile',
  'Explodiert beim Aufschlag': 'Explodes on impact',
  'Schaltet auf Bomber und Drohnen auf': 'Locks onto bombers and drones',
  'Rakete im Anflug!': 'Missile incoming!',
  'Schnell Flares werfen, ein Treffer holt dich herunter': 'Drop flares now, one hit brings you down',
  'Ein Treffer, und der Hubschrauber stürzt ab': 'One hit and the helicopter goes down',
  'Raketenwarnung!': 'Missile lock!',
  'Ein Gegner zielt auf dich': 'An enemy is locking on to you',
  'keine Flares mehr': 'no flares left',
  'dem Flare-Knopf': 'the flare button',
  'Noch ein Treffer, und der Bomber stürzt ab': 'One more hit and the bomber goes down',
  'Ein Treffer kostet mehr als die Hälfte deiner Trefferpunkte': 'One hit costs more than half your health',
  'Aufschalten …': 'Locking on …',
  'Aufgeschaltet': 'Locked on',
  'Rakete folgt': 'Missile tracking',
  'Deine eigene Rakete war zu nah': 'Your own rocket was too close',
  'Brandgranate': 'Fire grenade',
  '7 Sekunden Feuer am Boden': 'Burns on the ground for 7 seconds',
  'Kleine Maschinenpistole': 'Machine pistol',
  'Feuert schnell, passt in den Pistolenplatz': 'Fires fast, fits the pistol slot',
  '25 Abschüsse mit Pistolen': '25 pistol kills',
  'Blendgranate': 'Flashbang',
  'Rauchgranate': 'Smoke grenade',
  'Scharfschützengewehr': 'Sniper rifle',
  'Spieler': 'Player',

  // Schnellnachrichten
  'Glück gehabt!': 'Lucky!',
  'Warte kurz': 'One sec',

  // Aufgaben bei den Skins
  'Gewinne eine Partie bei „Nur Pistolen“': 'Win a match in “Pistols only”',
  'Gewinne eine Partie bei „Scharfschützen“': 'Win a match in “Snipers”',
  'Besiege die KI auf „Schwer“': 'Beat the AI on “Hard”',
  'Gewinne 3 Partien im 1 gegen 1 (KI oder Freund)': 'Win 3 matches in 1v1 (AI or friend)',
  'Lege 5 Bomben': 'Plant 5 bombs',
  'Entschärfe 3 Bomben': 'Defuse 3 bombs',
  'Lege im Training 100 Klappziele um': 'Knock down 100 flip targets in training',
  'Schalte 3 Gegner mit dem Luftschlag aus': 'Take out 3 opponents with the air strike',
  'Schieße 3 feindliche Spähdrohnen ab': 'Shoot down 3 enemy recon drones',
  'Zünde eine Atombombe': 'Set off a nuke',
  'Schnapp dir die goldene Banane (taucht ganz selten mitten in einer Runde auf)': 'Grab the golden banana (it very rarely shows up mid-round)',
  // goldene Banane
  'Eine goldene Banane ist aufgetaucht!': 'A golden banana has spawned!',
  'Wer sie zuerst berührt, bekommt den goldenen Spieler-Skin': 'Whoever touches it first gets the golden player skin',
  'Goldene Banane!': 'Golden banana!',
  'Goldener Spieler-Skin freigeschaltet': 'Golden player skin unlocked',
  'Den goldenen Spieler-Skin hast du schon': 'You already have the golden player skin',
  'Du hast die goldene Banane!': 'You got the golden banana!',
  'Sie taucht nur ganz selten auf': 'It only shows up very rarely',
  'Gewinne 3 Partien online gegen einen Freund': 'Win 3 online matches against a friend',

  // Tastenbelegung
  'Vorwärts': 'Forward',
  'Rückwärts': 'Backward',
  'Links': 'Left',
  'Rechts': 'Right',
  'Ducken (genauer, leiser)': 'Crouch (more accurate, quieter)',
  'Ducken (genauer, leiser) · im Bomber halten: umsehen': 'Crouch (more accurate, quieter) · in the bomber, hold: look around',
  'umsehen (halten)': 'look around (hold)',
  'Sprinten (nur vorwärts, dabei ducken = rutschen)': 'Sprint (forward only, crouch while sprinting = slide)',
  'Schleichen (lautlos, genauer)': 'Walk (silent, more accurate)',
  'Hauptwaffe': 'Primary',
  'Pistole': 'Pistol',
  'Extra 1 (Granate)': 'Extra 1 (grenade)',
  'Extra 2 (Granate)': 'Extra 2 (grenade)',
  'Letzte Waffe': 'Last weapon',
  'Bereit: Runde sofort starten (gegen KI)': 'Ready: start the round now (against AI)',
  'Bereit': 'Ready',
  'Bereit, Runde sofort starten': 'Ready, start the round now',
  'Gleich geht’s los': 'Starting now',
  'Gegner geortet': 'Enemy located',
  'Kaufmenü (im Spawn, in der Kaufzeit)': 'Buy menu (at spawn, during buy time)',
  'Bombe legen / entschärfen (halten)': 'Plant / defuse bomb (hold)',
  'Abschussserie (Drohne, Luftschlag, Atombombe)': 'Killstreak (drone, air strike, nuke)',
  'Waffe begutachten': 'Inspect weapon',
  'Statistik (halten)': 'Scoreboard (hold)',
  'Schnellnachrichten öffnen (1 gegen 1)': 'Open quick messages (1v1)',
  '6. Schnellnachricht (bei offener Liste)': '6th quick message (while the list is open)',
  'Rücktaste': 'Backspace',

  // Lobby und Verbindung
  'Dort läuft gerade schon ein Spiel. Warte, bis es vorbei ist, oder erstelle eine eigene Lobby.':
    'A match is already running there. Wait until it is over, or create your own lobby.',
  'lädt neu …': 'reloading …',
  'Zurück ins laufende Duell …': 'Back into the running duel …',
  'Zurück ins laufende Spiel …': 'Back into the running match …',
  'Direktverbindung nicht möglich:': 'Direct connection not possible:',
  'Server-Verbindung nicht möglich:': 'Server connection not possible:',

  // ---------- Ergänzt am 29.09.2026 (alles, was noch deutsch war) ----------
  // Seite, Laden, Pause
  'Feuer Frei – 3D-Shooter im Browser, kostenlos und ohne Installation': 'Feuer Frei – free 3D shooter in your browser, no install',
  'Baue Arena …': 'Building arena …',
  'Bereite Grafik vor …': 'Preparing graphics …',
  'Fehler beim Laden': 'Error while loading',
  'Spiel verlassen': 'Leave match',
  'Duell verlassen': 'Leave duel',
  'Spiel beenden': 'End match',
  'Vollbild': 'Fullscreen',
  'Esc verlässt das Vollbild, zurück geht es hier oder mit „Weiter“': 'Esc leaves fullscreen, get it back here or with “Resume”',
  'Klicken': 'Click',
  'Tippen': 'Tap',
  'Klicken zum Spielen': 'Click to play',
  'Tippen zum Spielen': 'Tap to play',
  'Tippen zum Weiterspielen': 'Tap to resume',
  'Notizen': 'Notes',

  // Spielstart (Klicken zum Spielen)
  '1 gegen 1': '1v1',
  'Kaufzeit läuft': 'Buy time is running',
  'Du greifst an und legst die Bombe': 'You attack and plant the bomb',
  'Du verteidigst deinen Bombenplatz': 'You defend your bomb site',
  'Ihr greift an': 'Your team attacks',
  'Ihr verteidigt': 'Your team defends',
  'Team Rot': 'Team Red',
  'Team Blau': 'Team Blue',
  'Rot': 'Red',
  'Blau': 'Blue',
  'Freies Training': 'Free training',
  'Team-Spiel': 'Team match',
  'KI-Gegner': 'AI opponent',

  // Kaufmenü
  'Du trägst die Bombe': 'You are carrying the bomb',
  'Abschussserie: 3 Abschüsse hintereinander, ohne zu sterben': 'Kill streak: 3 kills in a row without dying',
  'Schwere Pistole': 'Heavy pistol',
  'Maschinenpistole': 'SMG',
  'Sturmgewehr': 'Assault rifle',
  'Schrotflinte': 'Shotgun',
  'Sturmgewehr mit Rotpunkt': 'Assault rifle with red dot',
  'Pistolen': 'Pistols',
  'Gewehre': 'Rifles',
  '16 Sekunden Sichtschutz': '16 seconds of cover',
  'Kaufzeit vorbei': 'Buy time is over',
  'Nur im Spawn': 'Only at spawn',
  'Extra-Slots voll': 'Extra slots full',
  'Schon im Besitz': 'Already owned',
  'Zu wenig Geld': 'Not enough money',
  'gekauft': 'bought',
  'Haupt': 'Primary',
  'Extra': 'Extra',

  // Steuerung
  'Entf': 'Delete',
  'Maus': 'Mouse',
  'Umsehen': 'Look around',
  'Schießen / Messerhieb / Granate weit werfen': 'Shoot / knife slash / throw grenade far',
  'Zielen (Kimme und Korn, Zielfernrohr) / Messerstich / Granate kurz werfen': 'Aim (iron sights, scope) / knife stab / throw grenade short',
  'Mausrad': 'Mouse wheel',
  'Waffe wechseln': 'Switch weapon',
  'Taste drücken …': 'Press a key …',
  'Klicken zum Ändern': 'Click to change',
  'Klicken zum Belegen': 'Click to assign',
  'Zweite Taste hinzufügen': 'Add a second key',
  'Notizblock: sofort weißes Blatt, Spiel pausiert, Ton aus (Taste unter „Allgemein“)':
    'Notepad: instant blank page, game paused, sound off (key under “General”)',
  'Alle Tasten sind wieder wie am Anfang.': 'All keys are back to their defaults.',

  // Nach der Partie
  'Der Host hat das Spiel verlassen.': 'The host left the match.',
  'Es sind zu wenige Spieler für eine neue Partie übrig.': 'There are not enough players left for a new match.',
  'Mit „Nochmal“ startest du die nächste Partie für alle.': 'Press “Play again” to start the next match for everyone.',
  'Neue Partie startet …': 'New match starting …',
  'Ausgeschaltet': 'Eliminated',
  'ausgeschaltet': 'eliminated',
  'Doppelschlag': 'Double',
  'Dreifachschlag': 'Triple',
  'Vierfachschlag': 'Quad',
  'Unaufhaltsam': 'Unstoppable',
  'Erster Abschuss': 'First elimination',
  'Rache': 'Payback',
  'Auf der Kippe': 'Close call',
  'Letzte Kugel': 'Last round',
  'Weitschuss': 'Long shot',
  'Lautlos': 'Silent',
  'Mit Schwung': 'On the move',
  'Tode': 'Deaths',
  'Treffergenauigkeit': 'Accuracy',
  'Kopfschüsse': 'Headshots',
  'Kopfschuss': 'Headshot',
  'Schaden': 'Damage',
  'Geld verdient': 'Money earned',
  'Geld ausgegeben': 'Money spent',
  'Bomben gelegt': 'Bombs planted',
  'Entschärft': 'Defused',
  'Keine Leben mehr': 'No lives left',
  'Zeit': 'Time',
  'mehr Leben': 'more lives',
  'mehr Lebenspunkte': 'more health',
  'Gleichstand': 'Draw',
  'Bombe explodiert': 'Bomb exploded',
  'Bombe entschärft': 'Bomb defused',
  'keine Bombe': 'no bomb',
  'Team ausgeschaltet': 'Team eliminated',
  'Runde': 'Round',
  'Ergebnis': 'Result',
  'Wie': 'How',
  'Gewonnen': 'Won',
  'Unentschieden': 'Draw',
  'Verloren': 'Lost',
  'Der Host ist weg – Spiel vorbei': 'The host is gone – match over',
  'Die Gegner sind weg – dein Team gewinnt': 'The opponents are gone – your team wins',
  'Dein Team ist nicht mehr da': 'Your team is gone',
  'weg': 'gone',

  // Anzeige im Spiel
  'Nur mit KI': 'Bots only',
  'Direkt verbunden': 'Connected directly',
  'Teils über Server': 'Partly via server',
  'Über Server': 'Via server',
  'Verbindung unterbrochen …': 'Connection interrupted …',
  'Skin freigeschaltet!': 'Skin unlocked!',
  'selbst erwischt': 'got yourself',
  'hat sich selbst erwischt': 'got themselves',
  'Ziel': 'Target',
  'Waffe freigeschaltet!': 'Weapon unlocked!',
  'Neue Waffe freigeschaltet!': 'New weapon unlocked!',
  'Neue Waffe': 'New weapon',
  'Waffe noch gesperrt: aus Kisten oder': 'Weapon still locked: from cases or',
  'Gleich kommt die Auswertung': 'Results coming up',
  'Rundensiege': 'Rounds won',
  'Ausgeschaltet / Tode': 'Kills / deaths',
  'Treffergenauigkeit / Kopfschüsse': 'Accuracy / headshots',
  'Verbindung': 'Connection',
  'Ziele umgelegt': 'Targets knocked down',
  'Granaten geworfen': 'Grenades thrown',
  'Luftschläge': 'Air strikes',
  'Spawn-Schutz': 'Spawn protection',
  'Dein Platz': 'Your site',
  'Angriff': 'Attack',
  'Verteidigung': 'Defence',
  'Keine Zeitgrenze': 'No time limit',
  'jederzeit': 'any time',
  'alles gratis': 'everything free',
  'Ziele klappen wieder hoch': 'targets pop back up',
  'Deine Waffen hast du noch': 'You still have your weapons',
  'Legen …': 'Planting …',
  'Weiter geht’s': 'Back in action',
  'Los!': 'Go!',
  'Zeit abgelaufen': 'Time is up',
  'du hast mehr Leben übrig': 'you have more lives left',
  'du hast mehr Lebenspunkte': 'you have more health left',
  'dein Team hat mehr Leben übrig': 'your team has more lives left',
  'dein Team hat mehr Lebenspunkte': 'your team has more health left',
  'Deine Bombe ist explodiert': 'Your bomb exploded',
  'Eure Bombe ist explodiert': 'Your bomb exploded',
  'Die Bombe ist explodiert': 'The bomb exploded',
  'keine Bombe gelegt': 'no bomb planted',
  'Die Bombe wurde gelegt!': 'The bomb has been planted!',
  'Selbst erwischt': 'You got yourself',
  'Verbindung weg': 'Connection lost',
  'Dein Team ist ausgeschaltet': 'Your team is eliminated',
  'Jetzt ist dein Team dran': 'It’s up to your team now',
  'Ein Gegner kommt von der anderen Seite': 'One opponent is coming from the other side',
  'verteidige deinen Platz': 'defend your site',
  'verteidigt euren Platz': 'defend your site',
  'tippe auf „Kaufen“': 'tap “Buy”',
  'Dein eigener Luftschlag war zu nah': 'Your own air strike was too close',
  'Deine eigene Granate war zu nah': 'Your own grenade was too close',
  'Erst wenn die Runde läuft': 'Only once the round is running',
  'Kein Ziel': 'No target',
  'Wähl Boden unter freiem Himmel, nicht auf einem Dach': 'Pick open ground under the sky, not a roof',
  'Schnellnachrichten': 'Quick messages',
  'Gibt es im Mehrspieler': 'Available in multiplayer',
  'Luftschlag angefordert': 'Air strike called in',
  'Luftschlag deines Teams': 'Your team’s air strike',
  'Luftschlag!': 'Air strike!',
  'Raus aus dem roten Kreis!': 'Get out of the red circle!',
  'Achte auf den roten Rauch': 'Watch out for the red smoke',
  'Feuerknopf': 'Fire button',
  'Klick': 'click',
  'Mitspieler': 'Teammate',
  'Zuschauen': 'Spectating',
  'Gegner-Sicht': 'Opponent view',
  'nächster Mitspieler': 'next teammate',
  'eigene Sicht': 'own view',
  'Keine Leben mehr in dieser Runde': 'No lives left this round',
  'Kaufzeit noch': 'Buy time left',

  // Skins und Aufgaben
  'Standard': 'Default',
  'Standard (Teamfarbe)': 'Default (team colour)',
  'Wüstentarn': 'Desert camo',
  'Waldtarn': 'Woodland camo',
  'Arktis': 'Arctic',
  'Nachttarn': 'Night camo',
  'Chrom': 'Chrome',
  'Kupfer': 'Copper',
  'Kirschrot': 'Cherry red',
  'Ozeanblau': 'Ocean blue',
  'Regenbogen': 'Rainbow',
  'Galaxie': 'Galaxy',
  '✓ Ausgerüstet': '✓ Equipped',
  'Anklicken zum Ausrüsten': 'Click to equip',
  '✓ geschafft': '✓ done',
  'noch gesperrt': 'still locked',

  // Kisten
  'Marken': 'dog tags',
  'Marken für Kisten': 'Dog tags for cases',
  'Waffenkiste': 'Weapon case',
  'Ein Skin, eine Abschussserie oder sogar eine neue Waffe. Mit etwas Glück der Jackpot: ein Diamant-Skin und 1.000 Marken.':
    'A skin, a killstreak or even a new weapon. With some luck the jackpot: a diamond skin and 1,000 dog tags.',
  'Ab jetzt für immer: unter Charakter › Ausrüstung auswählen': 'Yours for good: pick it under Character › Loadout',
  'Schon freigeschaltet': 'Already unlocked',
  'Gesperrt: nur aus Kisten': 'Locked: only from cases',
  'Ab jetzt für immer im Kaufmenü': 'In the buy menu from now on, forever',
  'Spezial': 'Special',
  'Strahlung': 'Radiation',
  'Waffe freischalten': 'Unlock weapon',
  'Kiste öffnen': 'Open case',
  'Erkennungsmarken gibt es fürs Spielen: Abschuss 10, Kopfschuss +5, Bombe legen oder entschärfen 15, Spähdrohne abschießen 15, Atombombe 250, Sieg 100. Je stärker der Gegner, desto mehr: KI Anfänger die Hälfte, Mittel das 1,5-Fache, Schwer das 2,5-Fache, gegen Menschen das Doppelte. Die goldene Banane bringt 100.000. Doppelte Skins geben Marken zurück. Fürs Konto gibt es 1.000 Marken geschenkt. Kein echtes Geld.':
    'You earn dog tags by playing: kill 10, headshot +5, planting or defusing the bomb 15, shooting down a recon drone 15, nuke 250, win 100. The stronger the opponent, the more you get: beginner AI half, medium 1.5x, hard 2.5x, against humans double. The golden banana is worth 100,000. Duplicate skins give dog tags back. Creating an account gives you 1,000 dog tags. No real money.',
  'Marken:': 'Dog tags:',
  'Abschuss': 'Kill',
  'Sieg': 'Win',
  'Marken geschenkt, wenn du ein Konto erstellst': 'dog tags as a gift when you create an account',
  'Geschenk fürs Konto: 1.000 Marken für Kisten.': 'Account gift: 1,000 dog tags for cases.',
  'Geschenk fürs Konto: 1.000 Marken für Kisten sind gutgeschrieben.': 'Account gift: 1,000 dog tags for cases have been added.',
  'Inhalt': 'Contents',
  'Geöffnet:': 'Opened:',
  'Klicken': 'Click',
  'Tippen': 'Tap',
  'zum Überspringen': 'to skip',
  'Ausrüsten': 'Equip',
  'Noch eine öffnen': 'Open another',
  'Fertig': 'Done',
  'Neuer Skin!': 'New skin!',
  'Schon in deiner Sammlung': 'Already in your collection',
  'Nur aus Kisten': 'Only from cases',
  'Marken verdient': 'dog tags earned',
  'Das reicht für eine Kiste!': 'Enough for a case!',
  'Selten': 'Rare',
  'Episch': 'Epic',
  'Legendär': 'Legendary',
  'Minze': 'Mint',
  'Violett': 'Violet',
  'Signalorange': 'Signal orange',
  'Mattschwarz': 'Matte black',
  'Titan': 'Titanium',
  'Stadttarn': 'Urban camo',
  'Bonbon': 'Candy',
  'Smaragd': 'Emerald',
  'Rubin': 'Ruby',
  'Karbon': 'Carbon',
  'Giftgrün': 'Toxic',
  'Blutmond': 'Blood moon',
  'Diamant': 'Diamond',
  'der Hornisse': 'the Hornisse',
  'der Natter': 'the Natter',
  'der Kobra': 'the Kobra',
  'der Falke': 'the Falke',
  'der Keiler': 'the Keiler',
  'dem Wolf': 'the Wolf',
  'dem Luchs': 'the Luchs',
  'dem Adler': 'the Adler',
  'dem Messer': 'the knife',

  // Lobby
  'Ihr habt verschiedene Versionen des Spiels. Bitte alle die Seite neu laden (Strg + F5).':
    'You have different versions of the game. Everyone please reload the page (Ctrl + F5).',
  'Eine Runde gewinnt, wer alle Gegner ausschaltet (mit 3 Leben muss jeder dreimal fallen).':
    'A round is won by eliminating all opponents (with 3 lives everyone has to fall three times).',
  'Code hat 6 Zeichen': 'The code has 6 characters',
  'Das Spiel ist schon vorbei oder der Host ist weg.': 'The match is already over or the host is gone.',
  'Jemand mit einer anderen Version des Spiels will mitspielen. Bitte alle neu laden (Strg + F5).':
    'Someone with a different version of the game wants to join. Everyone please reload (Ctrl + F5).',
  'Diese Lobby ist schon voll (4 gegen 4).': 'This lobby is already full (4v4).',
  'Der Host hat die Lobby verlassen.': 'The host left the lobby.',
  'Kopiert!': 'Copied!',
  'Markiert – Strg+C': 'Selected – Ctrl+C',
  'Feuer Frei – Mehrspieler': 'Feuer Frei – multiplayer',
  'KI entfernen': 'Remove bot',
  'frei': 'free',
  'Hierher wechseln': 'Switch here',
  '+ KI': '+ Bot',
  'gegen': 'vs',
  'der Host': 'the host',
  'Verbinde mit der Lobby …': 'Connecting to the lobby …',
  'Warte auf deine Freunde …': 'Waiting for your friends …',
  'Alle da? Dann starte das Spiel.': 'Everyone here? Then start the match.',
  'Im anderen Team fehlt noch jemand.': 'The other team still needs a player.',
  'Noch keine Lobby gefunden. Stimmt der Code, und ist der Host noch in der Lobby?':
    'No lobby found yet. Is the code right, and is the host still in the lobby?',
  'Schick deinen Freunden den Code oder den Link. Bis zu 8 Spieler (4 gegen 4), zu zweit wird es ein 1 gegen 1.':
    'Send your friends the code or the link. Up to 8 players (4v4); with two players it becomes a 1v1.',
  'Der Server antwortet noch nicht, versuche es direkt …': 'The server is not answering yet, trying directly …',

  // offene Lobbys, Rauswerfen
  'Öffentlich': 'Public',
  '(steht in der Liste, Fremde können beitreten)': '(listed, strangers can join)',
  'Offene Lobbys': 'Open lobbies',
  'Suche offene Lobbys …': 'Looking for open lobbies …',
  'Die Liste ist gerade nicht erreichbar.': 'The list cannot be reached right now.',
  'Gerade ist keine Lobby offen. Erstelle eine mit Häkchen bei „Öffentlich“.': 'No lobby is open right now. Create one with “Public” ticked.',
  // feste offene Räume (06.11.2026)
  'Offener Raum 1': 'Open room 1',
  'Offener Raum 2': 'Open room 2',
  'immer offen': 'always open',
  'Offener Raum: steht immer in der Liste. Geht der Host, übernimmt ein anderer Spieler.': 'Open room: always in the list. If the host leaves, another player takes over.',
  'Noch niemand da. Gleich bist du Host …': 'Nobody here yet. You will be the host in a moment …',
  'Der Host ist weg. Gleich übernimmt ein anderer Spieler …': 'The host is gone. Another player takes over in a moment …',
  'Du bist Host im offenen Raum. Ab zwei Spielern startet die Partie von selbst, allein kannst du mit KI starten.': 'You are the host of the open room. With two players the match starts by itself; alone you can start with AI.',
  // Bewertung
  'Spiel bewerten': 'Rate the game',
  'Wie gefällt dir Feuer Frei?': 'How do you like Feuer Frei?',
  'Was gefällt dir, was fehlt dir? (freiwillig)': 'What do you like, what is missing? (optional)',
  'Dein Name (freiwillig)': 'Your name (optional)',
  'Dein Kommentar kann in einem meiner Videos vorkommen. Gib keinen echten Namen an, wenn du das nicht möchtest.': 'Your comment may show up in one of my videos. Don’t use your real name if you don’t want that.',
  'Absenden': 'Send',
  'Zurück zum Menü': 'Back to menu',
  'Bitte wähle erst 1 bis 5 Sterne.': 'Please pick 1 to 5 stars first.',
  'Das hat gerade nicht geklappt. Versuch es später noch einmal.': 'That didn’t work right now. Please try again later.',
  'Danke für deine Bewertung!': 'Thanks for your rating!',
  'Ich lese jede Bewertung. Vielleicht baue ich deine Idee als Nächstes ein.': 'I read every rating. Maybe your idea is the next thing I build.',
  'Voll': 'Full',
  'Spieler in der Lobby': 'Players in the lobby',
  'Sichtbarkeit': 'Visibility',
  'Nur mit Code': 'Code only',
  'Nur wer den Code oder den Link hat, kommt rein.': 'Only people with the code or the link can join.',
  'Steht in der Liste im Mehrspieler-Menü, jeder kann beitreten. Mit ✕ wirfst du jemanden raus.':
    'Listed in the multiplayer menu, anyone can join. Use ✕ to kick someone.',
  'Steht in der Liste im Mehrspieler-Menü, jeder kann beitreten.': 'Listed in the multiplayer menu, anyone can join.',
  'Warte auf Mitspieler …': 'Waiting for players …',
  'Deine Lobby steht jetzt in der Liste der offenen Lobbys. Bis zu 8 Spieler (4 gegen 4), zu zweit wird es ein 1 gegen 1.':
    'Your lobby is now in the list of open lobbies. Up to 8 players (4v4); with two players it becomes a 1v1.',
  '1 Mitspieler verbunden': '1 player connected',
  'Aus der Lobby werfen': 'Kick from the lobby',
  'Der Host hat dich aus der Lobby geworfen.': 'The host kicked you from the lobby.',

  // zurück in die Lobby, Zuschauer
  'Zur Lobby': 'Back to lobby',
  'Mit „Zur Lobby“ kommen alle mit zurück in die Lobby. Dort kannst du alles neu einstellen, und neue Leute können dazukommen.':
    'With “Back to lobby” everyone returns to the lobby. There you can change the settings, and new people can join.',
  'Geht der Host zurück in die Lobby, kommst du automatisch mit.': 'When the host goes back to the lobby, you follow automatically.',
  'Zuschauer': 'Spectator',
  'Zuschauen': 'Watch',
  'Spiel läuft': 'Match running',
  'Du schaust zu': 'You are spectating',
  'Gerade lebt niemand': 'Nobody is alive right now',
  'Team Rot gegen Team Blau': 'Team Red vs Team Blue',
  'Leertaste oder Klick': 'Space or click',
  'Hier läuft schon eine Partie: Du schaust zu, bis sie vorbei ist, danach geht es in der Lobby weiter':
    'A match is already running here: you spectate until it is over, then it continues in the lobby',

  // beim Durchspielen noch gefunden
  '+ Helm': '+ helmet',
  'gratis': 'free',
  'KI': 'bot',
  'MP & Schrot': 'SMG & shotgun',
  'Alle Aufgaben': 'All challenges',
  'Titel': 'Title',
  'Leg die Bombe auf dem Platz des Gegners': 'Plant the bomb on the opponent’s site',
  'Legt die Bombe auf dem Platz der Gegner': 'Plant the bomb on the opponents’ site',
  'Halte deinen Bombenplatz': 'Hold your bomb site',
  'Haltet euren Bombenplatz': 'Hold your bomb site',

  // Konto
  'Konto': 'Account',
  'Mit einem Konto werden deine Skins, dein Aufgaben-Fortschritt und deine Notizen gespeichert. Meldest du dich auf einem anderen Gerät an, ist alles da.':
    'An account saves your skins, your challenge progress and your notes. Sign in on another device and everything is there.',
  'Anmelden': 'Sign in',
  'Konto erstellen': 'Create account',
  'Benutzername': 'Username',
  'Passwort': 'Password',
  'Passwort wiederholen': 'Repeat password',
  'Es gibt keine E-Mail: Ein vergessenes Passwort lässt sich nicht zurücksetzen. Nimm ein Passwort, das du sonst nirgends benutzt.':
    'There is no e-mail: a forgotten password cannot be reset. Use a password you do not use anywhere else.',
  'Angemeldet als': 'Signed in as',
  'Jetzt abgleichen': 'Sync now',
  'Abmelden': 'Sign out',
  'Beim Abmelden verschwinden Skins, Fortschritt und Notizen von diesem Gerät, im Konto bleiben sie.':
    'Signing out removes skins, progress and notes from this device; they stay in your account.',
  'Passwort ändern': 'Change password',
  'Altes Passwort': 'Old password',
  'Neues Passwort': 'New password',
  'Konto löschen': 'Delete account',
  'Löscht das Konto mit Skins, Fortschritt und Notizen auf dem Server. Auf diesem Gerät bleibt alles, bis du es selbst änderst.':
    'Deletes the account with its skins, progress and notes on the server. Everything stays on this device until you change it.',
  'Name oder Passwort stimmt nicht.': 'Wrong username or password.',
  'Diesen Namen gibt es schon.': 'That name is already taken.',
  'Name: 3 bis 20 Zeichen, nur Buchstaben, Ziffern, Punkt, Strich und Unterstrich.':
    'Name: 3 to 20 characters, only letters, digits, dot, dash and underscore.',
  'Passwort: mindestens 6 Zeichen.': 'Password: at least 6 characters.',
  'Keine Verbindung zum Server. Bist du online?': 'No connection to the server. Are you online?',
  'Konten sind noch nicht eingerichtet.': 'Accounts are not set up yet.',
  'Das hat nicht geklappt. Versuch es nochmal.': 'That did not work. Please try again.',
  'Bitte nimm einen anderen Namen.': 'Please choose a different name.',
  'Die beiden Passwörter sind nicht gleich.': 'The two passwords do not match.',
  'Passwort geändert. Andere Geräte sind jetzt abgemeldet.': 'Password changed. Other devices are now signed out.',
  'Konto wirklich löschen? Skins, Fortschritt und Notizen im Konto sind dann weg.':
    'Really delete the account? Skins, progress and notes in the account will be gone.',
  'Wird gespeichert …': 'Saving …',
  'Gerade keine Verbindung, wird später gespeichert': 'No connection right now, will save later',
  'Datenschutz': 'Privacy',
  'Nutzungsbedingungen': 'Terms of use',
  'Mit dem Anlegen eines Kontos stimmst du den Nutzungsbedingungen zu.': 'By creating an account you agree to the terms of use.',

  // Markieren fürs Team
  'Markieren (fürs Team, im Battle Royale eigenes Ziel)': 'Mark (for your team, own waypoint in Battle Royale)',
  'Dein Ziel': 'Your waypoint',
  'Große Karte mit Zielwahl (Battle Royale)': 'Large map with waypoint (Battle Royale)',
  'Karte: Ziel antippen · daneben tippen schließt': 'Map: tap a spot to set your waypoint · tap outside to close',
  'Ziel setzen': 'set waypoint',
  'Ziel löschen': 'remove waypoint',
  'Dorf': 'Village',
  'Militärbasis': 'Military base',
  'Funkstation': 'Radio station',
  'Leuchtturm': 'Lighthouse',
  'Kontrollposten': 'Checkpoint',
  'Bauernhof': 'Farm',
  'Burgruine': 'Castle ruins',
  'Markieren': 'Mark',
  'Geht im Team-Spiel': 'Works in team matches',
  'Gegner gesichtet!': 'Opponent spotted!',
  'Hier hin!': 'Over here!',

  // Fehleranzeige
  'Da ist etwas schiefgelaufen': 'Something went wrong',
  'Ein Bildschirmfoto hiervon hilft beim Beheben.': 'A screenshot of this helps to fix it.',
  'Die Grafik ist ausgefallen': 'The graphics stopped working',
  'Das Gerät hat den Grafikchip zurückgesetzt. Gleich geht es weiter …': 'The device reset its graphics chip. It will continue in a moment …',
  'Sie kommt nicht von selbst zurück. Bitte die Seite neu laden.': 'It is not coming back on its own. Please reload the page.',
  'Neu laden': 'Reload',
  'Schließen': 'Close',
  // Battle Royale (game/royale.js, game/loot.js)
  'Jeder gegen jeden auf der Insel. Waffen und Westen findest du in Kisten, die Zone wird immer kleiner. Erwischt es dich früh, springst du einmal neu ab. Wer zuletzt steht, gewinnt.':
    'Everyone against everyone on the island. Weapons and vests are in crates, and the zone keeps shrinking. If you go down early, you get to jump once more. Last one standing wins.',
  'KI-Gegner': 'AI opponents',
  'braucht einen schnellen Rechner': 'needs a fast computer',
  'Battle Royale auf der Insel': 'Battle Royale on the island',
  'Beutekiste öffnen': 'Open loot crate',
  'Gewöhnlich': 'Common',
  'Ungewöhnlich': 'Uncommon',
  'Selten': 'Rare',
  'Episch': 'Epic',
  'Legendär': 'Legendary',
  'Aufheben': 'Pick up',
  'Verbandpäckchen': 'Field dressing',
  'Verband': 'Bandage',
  'Erste-Hilfe-Set': 'First aid kit',
  'Erste Hilfe': 'First aid',
  'Schutzplatte': 'Armor plate',
  'Platte': 'Plate',
  'Verband wird angelegt …': 'Applying bandage …',
  'Wunden werden versorgt …': 'Treating wounds …',
  'Schutzplatte wird eingeschoben …': 'Inserting armor plate …',
  'Mobile Deckung': 'Mobile cover',
  'Deckung': 'Cover',
  'Deckung wird aufgestellt …': 'Setting up cover …',
  'Hier ist kein Platz für die Deckung': 'No room for the cover here',
  'Zweite Chance': 'Second chance',
  'Du springst gleich noch einmal ab': 'You are about to jump again',
  'Such dir einen Landeplatz': 'Pick a landing spot',
  'Letztes Leben': 'Last life',
  'Ab jetzt gibt es keine Zweite Chance mehr': 'No second chance from now on',
  'Die Weste ist schon voll': 'Your armor is already full',
  'Lebenspunkte sind schon voll': 'Your health is already full',
  'Kiste': 'Crate',
  'dem Knopf „Kiste“': 'the “Crate” button',
  'Beute': 'Loot',
  'Weste': 'Vest',
  'Nur Munition': 'Only ammo',
  'du hast schon Besseres': 'you already have better',
  'bleib in der Zone': 'stay in the zone',
  'Waffen findest du in den Kisten': 'Weapons are in the crates',
  // Tagesaufgaben (game/tagesaufgaben.js)
  'Tagesaufgaben': 'Daily challenges',
  'Tagesaufgabe': 'Daily challenge',
  'Tagesaufgabe geschafft!': 'Daily challenge done!',
  'Alle drei zusammen: eine Kiste': 'All three together: one case',
  'Alle geschafft, morgen gibt es neue': 'All done, new ones tomorrow',
  'Schalte 8 Gegner aus': 'Take out 8 enemies',
  'Schaffe 3 Kopfschüsse': 'Get 3 headshot kills',
  'Schalte 4 Gegner mit Pistolen aus': 'Take out 4 enemies with pistols',
  'Lege im Training 30 Klappziele um': 'Knock down 30 flip targets in training',
  'Öffne 5 Beutekisten im Battle Royale': 'Open 5 loot crates in Battle Royale',
  'Schalte 5 Gegner mit dem Falken aus': 'Take out 5 enemies with the Falke',
  'Schalte 4 Gegner mit dem Keiler aus': 'Take out 4 enemies with the Keiler',
  'Schalte 15 Gegner aus': 'Take out 15 enemies',
  'Schalte 8 Gegner mit dem Wolf aus': 'Take out 8 enemies with the Wolf',
  'Schaffe 7 Kopfschüsse': 'Get 7 headshot kills',
  'Komm im Battle Royale unter die besten 3': 'Finish in the top 3 in Battle Royale',
  'Schalte 2 Gegner mit dem Messer aus': 'Take out 2 enemies with the knife',
  'Schalte 8 Gegner mit dem Luchs aus': 'Take out 8 enemies with the Luchs',
  'Lege oder entschärfe 2 Bomben': 'Plant or defuse 2 bombs',
  'Gewinne eine Partie': 'Win a match',
  'Schalte 25 Gegner aus': 'Take out 25 enemies',
  'Hol dir im Battle Royale einen Versorgungsabwurf': 'Grab a supply drop in Battle Royale',
  'Gewinne 2 Partien': 'Win 2 matches',
  'Schalte 5 Gegner mit dem Adler aus': 'Take out 5 enemies with the Adler',
  'Schaffe 12 Kopfschüsse': 'Get 12 headshot kills',
  'Versorgungsabwurf': 'Supply drop',
  'Ein Flugzeug bringt die besten Waffen': 'A plane brings the best weapons',
  'oranger Rauch': 'orange smoke',
  'Versorgung': 'Supplies',
  'Versorgung gesichert': 'Supplies secured',
  'Nimm dir, was du brauchst': 'Take what you need',
  'Versorgung geplündert': 'Supplies looted',
  'Die Zone wird kleiner': 'The zone is shrinking',
  'Ab in den neuen Kreis (weiß auf dem Radar)': 'Get into the new circle (white on the radar)',
  'Gleich geht’s los': 'Get ready',
  'Zone schließt in': 'Zone closes in',
  'Zone wird kleiner': 'Zone shrinking',
  'Letzte Zone': 'Final zone',
  'Sichere Zone': 'Safe zone',
  'Außerhalb der Zone': 'Outside the zone',
  'zurück in den Kreis!': 'get back into the circle!',
  'Sieg!': 'Victory!',
  'Du bist der Letzte auf der Insel': 'You are the last one on the island',
  'Sieg! Du bist der Letzte auf der Insel': 'Victory! You are the last one on the island',
  'Deine Atombombe hat alle ausgelöscht': 'Your nuke wiped out everyone',
  'Alle anderen sind raus': 'Everyone else is out',
  'Niemand hat überlebt': 'Nobody survived',
  'Gleich kommt die Auswertung': 'Results are coming up',
  // Panzer (game/tank.js)
  'Panzer': 'Tank',
  'Panzer fahren': 'Drive tank',
  'Aussteigen': 'Get out',
  'Du fährst den Panzer': 'You are driving the tank',
  'Stick fährt · Wischen zielt · Feuerknopf schießt': 'Stick drives · swipe to aim · fire button shoots',
  'Maus zielt · Linksklick feuert': 'Mouse aims · left click fires',
  'Erst anhalten': 'Stop first',
  'Aussteigen geht nur, wenn der Panzer fast steht': 'You can only get out once the tank has almost stopped',
  'Panzer zerstört': 'Tank destroyed',
  'Du bist herausgeschleudert worden': 'You were thrown out',
  'Panzer schwer beschädigt': 'Tank badly damaged',
  'Kanone': 'Gun',
  'bereit': 'ready',
  'fahren': 'drive',
  'lenken': 'steer',
  'aussteigen': 'get out',
  'Stick fährt': 'Stick drives',
  'Knopf „Aussteigen“': '“Get out” button',
  'Die Zone hat dich erwischt': 'The zone got you',
  'Platz': 'Place',
  'Kisten geöffnet': 'Crates opened',
  'Übrig': 'Left',
  'Überlebt': 'Survived',
};

// Trennzeichen, über die ein Platzhalter nur greifen darf, wenn die Vorlage sie selbst enthält
const GRENZEN = [' · ', ' – ', ': '];

// Zusammengesetzte Texte als Vorlagen: {} steht für beliebigen Text, {n} für eine Zahl. Im
// Englischen verweisen {1}, {2} … auf die Platzhalter in ihrer Reihenfolge (bloßes {} = der Reihe
// nach). Was in einem Platzhalter steht, wird selbst wieder übersetzt (Kartennamen, "E halten" …).
// Wird nur geprüft, wenn oben nichts genau passt.
const VORLAGEN = [
  ['Automatisch ({})', 'Automatic ({1})'],
  ['Gespeichert um {}', 'Saved at {1}'],
  ['Zu viele falsche Versuche. In {n} Minuten geht es wieder.', 'Too many wrong attempts. Try again in {1} minutes.'],
  ['Runde {n}', 'Round {1}'],
  ['{}: alle Plätze voll, zum Tauschen etwas in die Hand nehmen', '{1}: all slots full, hold an item to swap it'],
  ['{} gegen {} tauschen', 'Swap {2} for {1}'],
  ['Ein {} heilt nur bis {n} Lebenspunkte', '{1} only heals up to {2} health'],
  ['Munition aus {} nehmen', 'Take ammo from {1}'],
  ['Munition für {} ist voll', '{1} ammo is full'],
  ['{} hast du schon', 'You already have {1}'],
  ['{} anziehen', 'Put on {1}'],
  ['{} aufheben', 'Pick up {1}'],
  ['Runde {n}/{n}', 'Round {1}/{2}'],
  ['Runde {n}, Sieg bei {n}', 'Round {1}, first to {2}'],
  ['Runde {n}: Du greifst an', 'Round {1}: you attack'],
  ['Runde {n}: Du verteidigst', 'Round {1}: you defend'],
  ['Runde {n}: Ihr greift an', 'Round {1}: your team attacks'],
  ['Runde {n}: Ihr verteidigt', 'Round {1}: your team defends'],
  ['Runde {n} · {} hat gewartet', 'Round {1} · {2} waited'],
  ['Runde {n}: {}', 'Round {1}: {2}'],
  ['Runde {n} gegen {}', 'Round {1} against {2}'],
  ['+{} Siegprämie', '+{1} win bonus'],
  ['+{} Niederlagenbonus', '+{1} loss bonus'],
  ['{} hat die Bombe entschärft', '{1} defused the bomb'],
  ['{} ist zurück', '{1} is back'],
  ['Noch {n} Abschuss ohne zu sterben bis zur nächsten: {}', '{1} more kill without dying until the next one: {2}'],
  ['Noch {n} Abschüsse ohne zu sterben bis zur nächsten: {}', '{1} more kills without dying until the next one: {2}'],
  ['{} bereit!', '{1} ready!'],
  ['{} drücken zum Einsetzen', 'Press {1} to use it'],
  ['{} halten und Maus bewegen: umsehen', 'Hold {1} and move the mouse: look around'],
  ['{} hat sie gestartet', '{1} launched it'],
  ['{} hat die Spähdrohne abgeschossen', '{1} shot down the recon drone'],
  ['{} hat dich vom Himmel geholt', '{1} brought you down'],
  ['{} hat sie abgeworfen', '{1} dropped it'],
  ['{} fliegt die Atombombe', '{1} is flying the nuke'],
  ['Die Atombombe von {} hat alles ausgelöscht', '{1}’s nuke wiped everything out'],
  ['Die Atombombe hat {n} Ziele umgelegt', 'The nuke knocked down {1} targets'],
  ['Aus Kisten oder {} ({}/{n})', 'From cases or {1} ({2}/{3})'],
  ['{}. Du findest sie ab jetzt im Kaufmenü.', '{1}. You will find it in the buy menu from now on.'],
  ['{}. Sie ist jetzt in deiner Ausrüstung (Charakter) und damit im Kaufmenü.', '{1}. It is now in your loadout (Character), so it is in your buy menu.'],
  ['{n} Abschüsse', '{1} kills'],
  ['im Team {n}', 'in teams {1}'],
  ['{n} Abschüsse mit {}', '{1} kills with {2}'],
  ['{n} Kopfschüsse (Abschüsse) mit {}', '{1} headshot kills with {2}'],
  ['mit {} öffnest du das Kaufmenü', 'press {1} to open the buy menu'],
  ['Entschärfe sie: hingehen und {} ({})', 'Defuse it: walk over and {1} ({2})'],
  // Spielstart
  ['{} zum Spielen', '{1} to play'],
  ['{} zum Zuschauen', '{1} to spectate'],
  ['{}: nächster Spieler', '{1}: next player'],
  ['{} schaut zu', '{1} is spectating'],
  ['{} gewinnt', '{1} wins'],
  ['Zurück im Duell – {} zum Weiterspielen', 'Back in the duel – {1} to resume'],
  ['Zurück im Spiel – {} zum Weiterspielen', 'Back in the match – {1} to resume'],
  ['1 gegen 1 gegen {}', '1v1 against {1}'],
  ['Bombenmodus gegen {}', 'Bomb mode against {1}'],
  ['{n} gegen {n}', '{1}v{2}'],
  ['{} im Bombenmodus', '{1} bomb mode'],
  ['Du bist in {}', 'You are in {1}'],
  ['{n} neue Skins freigeschaltet!', '{1} new skins unlocked!'],
  ['Noch {n} Marken bis zur nächsten Kiste', '{1} more dog tags until the next case'],
  ['Noch {n} Marke bis zur nächsten Kiste', '{1} more dog tag until the next case'],
  ['+{} Marken', '+{1} dog tags'],
  ['{}. Auswählen kannst du alle Skins unter „Skins & Aufgaben“.', '{1}. You can pick all skins under “Skins & challenges”.'],
  ['{} Auf dem Handy spielt die KI in jeder Stufe schwächer als am PC.', '{1} On phones the AI plays weaker at every level than on a PC.'],
  // Steuerung
  ['Schließen ({})', 'Close ({1})'],
  ['{} ist die Notizblock-Taste. Bitte eine andere wählen.', '{1} is the notepad key. Please pick another one.'],
  ['„{}“ hat jetzt keine Taste.', '“{1}” has no key now.'],
  ['{} war vorher bei „{}“ – dort ist sie jetzt frei.', '{1} was assigned to “{2}” before – it is free there now.'],
  ['{} braucht das Spiel selbst, bitte eine andere Taste wählen.', 'The game needs {1} itself, please pick another key.'],
  // Nach der Partie
  ['{} möchte nochmal spielen!', '{1} wants to play again!'],
  ['{} möchten nochmal spielen!', '{1} want to play again!'],
  ['Warte auf {} (Host) …', 'Waiting for {1} (host) …'],
  ['{} (Host) startet die nächste Partie.', '{1} (host) starts the next match.'],
  ['{} hat die goldene Banane!', '{1} got the golden banana!'],
  ['{} hat das Spiel verlassen.', '{1} left the match.'],
  ['{} hat das Spiel verlassen', '{1} left the match'],
  ['Warte auf {} …', 'Waiting for {1} …'],
  ['{} ist nicht mehr da – du gewinnst', '{1} is gone – you win'],
  ['Sieg gegen {}!', 'Victory against {1}!'],
  ['Niederlage gegen {}', 'Defeat against {1}'],
  ['Sieg für {}!', 'Victory for {1}!'],
  ['Niederlage für {}', 'Defeat for {1}'],
  ['{} (Du)', '{1} (you)'],
  ['{} (KI)', '{1} (bot)'],
  ['{} (KI):', '{1} (bot):'],
  // Anzeige im Spiel
  ['{n} Mitspieler ohne Verbindung', '{1} players disconnected'],
  ['Kaufzeit noch {n} s', 'Buy time: {1} s left'],
  ['Dir fehlen {}', 'You need {1} more'],
  ['{} Schaden', '{1} damage'],
  ['{n} Schuss', '{1} rounds'],
  ['Knopf halten', 'Hold button'],
  ['halten: {}', '(hold): {1}'],
  ['{} halten', 'hold {1}'],
  ['Umgelegt: {n}', 'Knocked down: {1}'],
  ['Ziele: {n} / {n}', 'Targets: {1} / {2}'],
  ['jederzeit, alles gratis', 'any time, everything free'],
  ['{n},{n} s', '{1}.{2} s'],
  ['{n} Leben', '{1} lives'],
  ['Noch {n} Leben', '{1} lives left'],
  ['in {n} s geht es weiter', 'back in {1} s'],
  ['{n} s Spawn-Schutz', '{1} s spawn protection'],
  ['Nicht bei „{}“', 'Not in “{1}”'],
  ['Kaufzeit – {}', 'Buy time – {1}'],
  ['Leg die Bombe auf dem roten Platz ({})', 'Plant the bomb on the red site ({1})'],
  ['Legt die Bombe auf dem roten Platz ({})', 'Plant the bomb on the red site ({1})'],
  ['{} greift an', '{1} attacks'],
  ['{} kommt von der anderen Seite', '{1} is coming from the other side'],
  ['{n} Gegner kommen von der anderen Seite', '{1} opponents are coming from the other side'],
  ['Verteidige sie {n} Sekunden lang', 'Defend it for {1} seconds'],
  ['{} hat keine Leben mehr', '{1} has no lives left'],
  ['{} hat mehr Leben übrig', '{1} has more lives left'],
  ['{} hat mehr Lebenspunkte', '{1} has more health left'],
  ['{} hat die Bombe nicht gelegt', '{1} did not plant the bomb'],
  ['{} ist ausgeschaltet', '{1} is eliminated'],
  ['Die Bombe tickt weiter – schafft {} es noch?', 'The bomb keeps ticking – can {1} make it?'],
  ['{} hat dich erwischt', '{1} got you'],
  ['in {n} s gewinnst du kampflos', 'you win by forfeit in {1} s'],
  ['in {n} s endet das Spiel', 'the match ends in {1} s'],
  ['Der Jet feuert in {n} Sekunden', 'The jet fires in {1} seconds'],
  ['{} hat den Jet gerufen', '{1} called the jet'],
  ['{} / Klick', '{1} / click'],
  ['Zurück in {n} s', 'Back in {1} s'],
  ['Neue Kiste in {n} s', 'New crate in {1} s'],
  // Lobby
  ['Die Seiten wechseln jede Runde: Wer angreift, legt die Bombe auf dem Platz der anderen ({} halten), wer verteidigt, entschärft sie.',
    'Sides switch every round: attackers plant the bomb on the other side’s site (hold {1}), defenders defuse it.'],
  ['Spieler {n}', 'Player {1}'],
  ['Spiel mit mir! Code {}', 'Play with me! Code {1}'],
  ['{} starten', 'Start {1}'],
  ['{} startet in {n} …', '{1} starts in {2} …'],
  ['Startet automatisch in {n} s', 'Starts automatically in {1} s'],
  ['Warte, bis {} startet …', 'Waiting for {1} to start …'],
  ['{n} Freund verbunden', '{1} friend connected'],
  ['{n} Freunde verbunden', '{1} friends connected'],
  ['{n} über Server', '{1} via server'],
  ['{n} Mitspieler verbunden', '{1} players connected'],
  ['Dieser Name ist nicht erlaubt. Die anderen sehen dich als „{}“.', 'This name is not allowed. Others will see you as “{1}”.'],
  // Battle Royale
  ['{n} Spieler', '{1} players'],
  ['{n} Spieler auf der Insel', '{1} players on the island'],
  ['{n} Gegner auf der Insel', '{1} opponents on the island'],
  ['Abspringen mit {}', 'Jump with {1}'],
  ['Flares mit {}', 'Flares with {1}'],
  ['noch {n} s', '{1} s left'],
  ['Fallschirm unter {n} m', 'Parachute below {1} m'],
  ['Den Fallschirm kannst du unter {n} m ziehen', 'You can pull the parachute below {1} m'],
  ['Kisten öffnen mit {}', 'Open crates with {1}'],
  ['Platz {n}', 'Place {1}'],
  ['Platz {n} von {n}', 'Place {1} of {2}'],
  ['Auswertung in {n} s', 'Results in {1} s'],
  ['Absprung in {n} s', 'Jumping in {1} s'],
  ['Fallschirm mit {}', 'Parachute with {1}'],
  ['noch {n} von {n}', '{1} of {2} left'],
  ['{} war schneller', '{1} was faster'],
  ['+{n} Marken', '+{1} dog tags'],
  ['{} hat als Letzter überlebt', '{1} survived as the last one'],
  ['Die Atombombe von {} hat alle ausgelöscht', 'The nuke from {1} wiped out everyone'],
].map(([de, en]) => vorlage(de, en));

function vorlage(de, en) {
  let quelle = '';
  for (const teil of de.split(/(\{n?\})/)) {
    if (teil === '{}') quelle += '(.+?)';
    else if (teil === '{n}') quelle += '(\\d+(?:[.,]\\d+)?)';
    else quelle += teil.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  let n = 0;
  // Trennzeichen, über die ein Platzhalter hinweg greifen darf (nur die, die in der Vorlage stehen)
  const erlaubt = GRENZEN.filter((x) => de.includes(x));
  return [new RegExp(`^${quelle}$`), en.replace(/\{(\d*)\}/g, (_, k) => `{${k || ++n}}`), erlaubt];
}

// Trennzeichen, an denen ein Text in Teile zerfällt, die einzeln übersetzt werden
// ("Hof · Nur Pistolen", "Zurück im Duell – Klicken …", "Runde 1: Ihr greift an")
const TRENNER = [' · ', ' – ', ': ', ', '];

const merker = new Map();

/** Englisch zu einem deutschen Text oder null, wenn es keins gibt */
function englisch(text, tiefe = 0) {
  const t = text.replace(/\s+/g, ' ').trim();
  if (!t || !/[A-Za-zÄÖÜäöüß]/.test(t)) return null;
  if (tiefe === 0 && merker.has(t)) return merker.get(t);
  let r = EN[t] ?? null;
  if (r === null) {
    for (const [muster, ziel, erlaubt] of VORLAGEN) {
      const m = muster.exec(t);
      // "{} greift an" soll nicht "… · Runde 1: Ihr greift an" im Ganzen schlucken: Solche Texte
      // werden erst an den Trennzeichen zerlegt
      if (!m || m.slice(1).some((g) => GRENZEN.some((x) => g.includes(x) && !erlaubt.includes(x)))) continue;
      r = ziel.replace(/\{(\d+)\}/g, (_, k) => teil(m[+k], tiefe));
      break;
    }
  }
  if (r === null && tiefe < 4) {
    const trenner = TRENNER.find((x) => t.includes(x));
    if (trenner) {
      const stuecke = t.split(trenner);
      const neu = stuecke.map((s) => teil(s, tiefe));
      if (neu.some((s, i) => s !== stuecke[i])) r = neu.join(trenner);
    }
  }
  if (tiefe === 0) {
    if (merker.size > 4000) merker.clear();
    merker.set(t, r);
  }
  return r;
}

function teil(s, tiefe) {
  const r = englisch(s, tiefe + 1);
  return r === null ? s : r;
}

/** Text für Stellen, die nicht im Dokument landen (Teilen, Namen im Eingabefeld) */
export function t(text) {
  if (sprache() === 'de') return text;
  return englisch(text) ?? text;
}

/** Zahlenformat der gewählten Sprache */
export function locale() {
  return sprache() === 'de' ? 'de-DE' : 'en-GB';
}

/** Geldbetrag: auf Deutsch "2.200 $", auf Englisch "$2,200" */
export function geld(v) {
  const n = Math.round(v).toLocaleString(locale());
  return sprache() === 'de' ? `${n} $` : `$${n}`;
}

/**
 * Kurze Angaben nebeneinander, z. B. "Hof · Nur Pistolen · Kaufzeit läuft": je ein Stück mit Abstand statt einer Kette
 * mit Punkten (Klasse angaben in menues.css). Übersetzt wird vorher im Ganzen, weil manche Vorlagen über den Punkt gehen
 */
export function angaben(text) {
  return t(String(text ?? '')).split(' · ')
    .map((s) => `<span data-roh>${s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)}</span>`).join('');
}

const ATTRIBUTE = ['aria-label', 'title', 'placeholder'];

// Nur schreiben, wenn sich wirklich etwas ändert: Jedes Setzen meldet der MutationObserver erneut,
// auch mit demselben Wert. Sonst übersetzt sich ein Text wie "Pause" endlos selbst, und die Seite
// friert ein (so geschehen in der Steuerung).
function uebersetzeText(knoten) {
  const roh = knoten.nodeValue;
  if (!roh || roh.length > 600) return;
  // Namen (data-roh) bleiben, wie sie sind, auch wenn sie wie ein Wort im Spiel lauten
  if (knoten.parentElement?.closest('[data-roh]')) return;
  const text = roh.trim();
  const neu = englisch(text);
  if (neu === null || neu === text) return;
  const wert = roh.replace(text, neu);
  if (wert !== roh) knoten.nodeValue = wert;
}

function uebersetzeElement(el) {
  if (!el.getAttribute) return;
  for (const a of ATTRIBUTE) {
    const wert = el.getAttribute(a);
    if (!wert) continue;
    const neu = englisch(wert);
    if (neu !== null && neu !== wert) el.setAttribute(a, neu);
  }
}

function uebersetze(wurzel) {
  if (wurzel.nodeType === Node.TEXT_NODE) { uebersetzeText(wurzel); return; }
  if (wurzel.nodeType !== Node.ELEMENT_NODE) return;
  uebersetzeElement(wurzel);
  const lauf = document.createTreeWalker(wurzel, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let n = lauf.nextNode();
  while (n) {
    if (n.nodeType === Node.TEXT_NODE) uebersetzeText(n);
    else uebersetzeElement(n);
    n = lauf.nextNode();
  }
}

export function starteUebersetzung() {
  const code = sprache();
  document.documentElement.lang = code;
  if (code === 'de') return;
  const titel = englisch(document.title);
  if (titel) document.title = titel;

  const los = () => {
    uebersetze(document.body);
    // Alles, was das Spiel später einbaut oder ändert, ebenfalls übersetzen
    new MutationObserver((eintraege) => {
      for (const e of eintraege) {
        if (e.type === 'characterData') uebersetzeText(e.target);
        else if (e.type === 'attributes') uebersetzeElement(e.target);
        else for (const n of e.addedNodes) uebersetze(n);
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTE });
  };

  if (document.body) los();
  else document.addEventListener('DOMContentLoaded', los, { once: true });
}
