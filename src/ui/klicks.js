// Leiser Klick bei jedem Knopf in den Menüs (Hauptmenü, Lobby, Pause, Einstellungen ...), an einer Stelle für alle.
// Der erste Klick lädt nebenbei die Aufnahmen: Browser erlauben Ton erst nach einer Eingabe.
const KNOPF = 'button, select, summary, input[type="checkbox"], input[type="radio"], [role="button"]';
// diese haben einen eigenen Klang (Kiste öffnen)
const EIGEN = '#btn-kiste-open, #btn-roll-again';
const ZURUECK = /back|zurueck|close|zu$|quit|done/;

export function initKlicks(audio) {
  document.addEventListener('click', (e) => {
    if (!e.isTrusted) return;
    audio.init();
    // 'im-menue' steht am body, solange ein Menü offen ist: im Spiel klicken die Knöpfe am Handy nicht
    const b = document.body.classList.contains('im-menue') && e.target.closest?.(KNOPF);
    if (!b || b.disabled || b.matches(EIGEN)) return;
    audio.play(ZURUECK.test(b.id) || b.classList.contains('close') ? 'menuBack' : 'menuClick');
  }, true);
}
