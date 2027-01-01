# Feuer Frei

3D-Shooter im Browser im Stil von CS: Hauptwaffe, Pistole, Messer, zwei Extra-Slots für Granaten und ein Platz für Raketenwerfer, dazu ein Kaufmenü mit Budget zu Beginn jeder Runde. Gebaut mit Three.js, Physik mit Rapier.

**Spielen:** https://feuerfrei.fmcode.de/ (Übersicht aller Spiele: https://fmcode.de/) · auch auf itch.io: https://fm323.itch.io/feuer-frei

Vier Spielarten:

- **Mehrspieler** über eine Lobby: einer erstellt sie und schickt Code oder Link, die Freunde klicken drauf und sind drin. Kein Konto, keine Installation. Zu zweit wird es ein **1 gegen 1**, mit mehr Leuten ein **Team-Spiel** (Rot gegen Blau, bis 4 gegen 4). Freie Plätze füllt der Host nur auf Knopfdruck mit KI-Spielern auf. Wer mag, macht seine Lobby **öffentlich**: Dann steht sie in einer Liste, und auch Fremde können mit einem Klick beitreten.
- **Gegen KI**: das 1 gegen 1 gegen einen Computer-Gegner (Anfänger, Leicht, Mittel, Schwer), ohne dass ein Freund online sein muss.
- **Battle Royale** (seit 12.12.2026): jeder gegen jeden auf der Insel, man selbst gegen 5, 9 oder 14 KI-Spieler. Waffen, Westen und Granaten fallen aus Kisten und aus besiegten Gegnern, man hebt sie einzeln auf und trägt höchstens fünf Sachen. Eine Zone zieht sich zusammen, wer zuletzt steht, gewinnt.
- **Training**: freies Üben gegen Klappziele aus Stahl, ohne Zeitgrenze, alles gratis.

Dazu vier Karten (**Hof**, **Lagerhalle**, der große, offene **Hafen** für Team-Spiele und die große **Insel**), drei Waffen-Modi (**Alle Waffen**, **Nur Pistolen**, **Scharfschützen**) und **Skins** für alle Waffen, das Messer und die eigene Figur, die man über **Aufgaben** freischaltet (Menüpunkt **Charakter**, dort stellt man auch die **Ausrüstung** zusammen).

Es läuft am PC (Maus und Tastatur) und auf dem Handy oder Tablet (Touch-Steuerung, quer halten).

**Hauptmenü** (neu aufgebaut am 04.12.2026): In der Mitte steht groß die eigene Figur mit dem Skin, den man gerade trägt, und wiegt sich langsam hin und her; ein Klick auf sie öffnet **Charakter**. Über ihr stehen Titel und Untertitel, zu ihren Füßen, wie viele Spieler online sind. Links stehen **Mehrspieler**, **Gegen KI**, **Battle Royale** (goldener Rand), **Training**, **Charakter** und **Kisten**, darunter die Karte, rechts die Beschreibung des Spiels. Dahinter kreist die Kamera über der gewählten Karte. Oben rechts sind wie in anderen Spielen das Konto (abgemeldet „Anmelden“, angemeldet der Name mit dem Anfangsbuchstaben im Kreis; auf schmalen Bildschirmen nur der Kreis), das Zahnrad für die **Einstellungen** und **Spiel bewerten**. Die Einstellungen haben zwei Reiter: **Allgemein** und **Steuerung** (Tastenbelegung). Auf dem Tablet steht oben der Titel, darunter links das Spielmenü und rechts die Figur; am Handy hochkant steht alles untereinander (Titel, Figur, Spieler online, Spielmenü, Beschreibung), quer wie am PC in drei Spalten.

## Starten

```
npm install
npm run dev
```

Danach `http://localhost:5173` öffnen und auf **Mehrspieler**, **Gegen KI** oder **Training** klicken.

## Mehrspieler (1 gegen 1 bis 4 gegen 4)

1. **Mehrspieler → Lobby erstellen.** Es erscheinen ein Code (z. B. `K7P2QX`) und ein Link. Den Link mit **Link kopieren** oder **Teilen** an die Freunde schicken (bis zu 7, also höchstens 8 Spieler).
2. Wer den Link öffnet, ist sofort in der Lobby. Alternativ: **Mehrspieler → Beitreten** und den Code eintippen.
3. Die Lobby zeigt zwei Spalten, **Team Rot** und **Team Blau** (je bis zu 4 Plätze). Der Host ist in Rot, wer beitritt, kommt ins kleinere Team und kann mit **Hierher wechseln** tauschen.
4. **KI-Spieler nur auf Knopfdruck:** **Mit KI auffüllen** gibt dem kleineren Team so viele KI-Spieler, bis beide gleich groß sind. Mit **+ KI** kommt in ein bestimmtes Team ein KI-Spieler dazu, **✕** nimmt ihn wieder heraus (bei Menschen: siehe Rauswerfen unten). Tritt noch ein Freund bei, während ein Team voll ist, macht ein KI-Spieler Platz. Wie stark die KI-Spieler sind, stellt der Host unter **KI-Stärke** ein.
5. Der Host stellt ein: **Modus** (Kampf oder Bombe), **Karte** (Hof, Lagerhalle oder Hafen; der Hafen ist größer und passt am besten zu 3 gegen 3 und 4 gegen 4), **Waffen** (Alle, Nur Pistolen, Scharfschützen), **1 oder 3 Leben pro Runde** und **Sieg bei 2, 3 oder 5 Rundensiegen**.
6. Sind alle da, drückt der Host **Starten** (der Knopf zeigt, was es wird, z. B. „2 gegen 2 starten“). Nach 3 Sekunden geht es los. Einmal ins Bild klicken, damit die Maus gefangen wird.

**Zu zweit (ein Mensch pro Team, keine KI) wird daraus das 1 gegen 1**, genau wie bisher. Sonst ist es ein Team-Spiel (siehe unten).

**Nach der Partie zurück in die Lobby:** In der Auswertung führt **Zur Lobby** in dieselbe Lobby zurück (statt „Nochmal“). Die Verbindung bleibt dabei bestehen, alle sind sofort wieder da. Geht der Host zurück, kommen alle anderen automatisch mit, auch wer noch die Auswertung ansieht. Jeder landet in seinem alten Team, die KI-Spieler bleiben, und wer nicht zurückkommt, verliert seinen Platz nach einer Minute. Der Host kann dann alles neu einstellen und wieder starten; neue Leute können beitreten. Das Hauptmenü verlässt die Lobby ganz.

**Zuschauen:** Wer einer Lobby beitritt, während dort gespielt wird, schaut zu, bis die Partie vorbei ist, und spielt danach in der Lobby mit. Man sieht durch die Augen der Spieler (wie nach dem eigenen Tod), `Leertaste` oder Klick wechselt zum nächsten. Lebt gerade niemand, kreist die Kamera über der Karte. Geld, Leben, Munition, Luftschlag und Radar sind dabei ausgeblendet. Der Host meldet „… schaut zu“. Wer aus der Lobby geworfen wurde, darf nicht zuschauen.

### Offene Lobbys (mit Fremden spielen)

- **Öffentlich machen:** Beim Erstellen das Häkchen **Öffentlich** setzen. Im Raum lässt es sich unter **Sichtbarkeit** jederzeit umstellen (**Nur mit Code** oder **Öffentlich**).
- **Liste:** Unter **Mehrspieler** steht unten **Offene Lobbys** mit Host, Karte, Modus und Spielerzahl (z. B. „2/8“). **Beitreten** reicht, ein Code ist nicht nötig. Volle Lobbys stehen hinten mit **Voll**. Läuft dort gerade eine Partie, steht sie mit „Spiel läuft“ und **Zuschauen** weiter in der Liste: Wer dazukommt, schaut zu und spielt danach mit. Verlässt der Host die Lobby oder geht sein Tab zu, verschwindet sie aus der Liste.
- **Rauswerfen:** Der Host sieht bei jedem Mitspieler ein **✕**. Wer rausfliegt, landet wieder in der Auswahl mit dem Hinweis „Der Host hat dich aus der Lobby geworfen.“, sieht die Lobby nicht mehr in seiner Liste und kommt auch per Code nicht mehr hinein (solange der Host die Seite nicht neu lädt).
- **Namensfilter:** Namen mit groben Wörtern (Schimpfwörter, Beleidigungen, Nazi-Begriffe, auf Deutsch und Englisch) sehen alle anderen als „Spieler NN“. Getarnte Schreibweisen wie `F1ck`, `F.i.c.k` oder `Fiiick` fallen auch darunter. Wer so einen Namen eintippt, sieht unter dem Namensfeld, wie die anderen ihn sehen. Der Filter gilt immer, also auch in Lobbys nur mit Code. Er fängt das Gröbste, nicht alles; für den Rest gibt es das Rauswerfen.

Regeln im 1 gegen 1:

- Host startet im Westen, Gast im Osten. Jeder hat seine eigene Kaufzone am Startpunkt. Vor beiden Startpunkten stehen Kisten als Deckung, damit niemand direkt durch die Lücke in der Mitte beschossen werden kann.
- Pro Runde hat jeder so viele Leben wie eingestellt. Wer stirbt und noch Leben hat, ist nach 4 Sekunden am eigenen Startpunkt zurück (mit voller Gesundheit, eigener Ausrüstung und wieder voller Munition). Bei mehr als einem Leben zeigt unten links neben Lebenspunkten und Weste ein Herz mit Punkten, wie viele man noch hat (●●○ = noch 2 von 3), im 1 gegen 1 und im Team-Spiel.
- **Kill-Cam und Gegner-Sicht:** Nach dem eigenen Tod sinkt der Blick kurz zu Boden, dann zeigt die **Kill-Cam** die letzten zwei Sekunden noch einmal durch die Augen des Gegners: mit seiner Waffe in der Hand, seinen Schüssen und Leuchtspuren und der eigenen Figur so, wie er sie gesehen hat (Kinobalken oben und unten). Neben seinem Namen steht, wie viele Lebenspunkte er beim Abschuss noch hatte (♥ 37), bei mehreren Leben dazu seine Leben als Punkte. Danach sieht man bis zum Wiedereinstieg in der **Gegner-Sicht** live, was er gerade sieht. `Leertaste` oder ein Klick wechselt zwischen beiden (auf dem Handy der Feuer- oder Sprungknopf). Hat man keine Leben mehr, kann man dem Gegner bis zum Rundenende zuschauen, im Bombenmodus also auch beim Entschärfen.
- **Spawn-Schutz:** 2 Sekunden nach dem Rundenstart und nach jedem Wiedereinstieg zählen keine Treffer (auch keine Granaten). Der Schutz endet sofort, wenn man selbst schießt, sticht oder wirft. Den eigenen Schutz zeigt ein Hinweis unten in der Mitte, ein geschützter Gegner schimmert bläulich und Treffer auf ihn werden blau markiert.
- Die Runde gewinnt, wer dem anderen alle Leben nimmt. Läuft die Zeit ab, gewinnt, wer mehr Leben übrig hat, danach wer mehr Lebenspunkte hat.
- Geld wie in CS: 800 $ zum Start, Prämie pro Abschuss, Siegprämie 2.000 $, Niederlagenbonus ab 1.400 $ (steigt mit jeder Niederlage in Folge). Wer am Rundenende tot ist, verliert seine Ausrüstung.
- In der Pause (`Esc`) läuft das Duell weiter, man steht dann still. Wer das Duell über das Menü verlässt, verliert sofort.
- **Zurück ins laufende Duell:** Lädt jemand die Seite neu oder reißt die Verbindung ab, hält das Duell für beide an: Die Zeit steht, niemand kann getroffen werden, eine Anzeige zählt die Sekunden herunter. Nach dem Neuladen ist man automatisch wieder drin, mit Runde, Leben, Siegen, Geld, Waffen und Lebenspunkten, am eigenen Startpunkt und mit 2 Sekunden Spawn-Schutz. Kommt der andere nicht innerhalb von 60 Sekunden zurück (etwa weil er den Tab geschlossen hat), gewinnt man kampflos.
- **Schnellnachrichten:** `T` öffnet die Liste, `1` – `6` schickt „gg“, „Nice!“, „Sorry!“, „Glück gehabt!“, „Hahaha“ oder „Warte kurz“. Die Nachrichten erscheinen bei allen unten links und verschwinden nach ein paar Sekunden.

### Team-Spiel

Alles wie im 1 gegen 1 (Geld, Kaufen, Leben pro Runde, Kill-Cam, Bombenmodus, Abschussserien), nur mit Teams:

- **Team Rot startet im Westen, Team Blau im Osten**, jeder Spieler auf seinem eigenen Platz im Spawn. Team Rot hat Karambits, Team Blau Butterflymesser.
- **Kein Eigenbeschuss:** Kugeln fliegen an Mitspielern vorbei, Granaten und Luftschläge des eigenen Teams schaden einem nicht (die eigenen schon, wie bisher).
- **Runde gewonnen** hat das Team, das alle Gegner ausschaltet (jeder hat so viele Leben wie eingestellt). Läuft die Zeit ab, gewinnt das Team mit mehr Leben übrig, danach mit mehr Lebenspunkten.
- **Bombenmodus:** In ungeraden Runden greift Rot an, in geraden Blau. Jeder Angreifer kann die Bombe legen, jeder Verteidiger sie entschärfen (Geld und Aufgabe bekommt, wer es getan hat). Liegt die Bombe, tickt sie weiter, auch wenn alle Angreifer draußen sind.
- **Anzeige:** Oben stehen die Teams mit den Rundensiegen und darunter ein Punkt pro Spieler (voll = lebt). Über den Mitspielern schweben ihre Namen, auch durch Wände. `Tab` zeigt die Tabelle mit allen Spielern (Abschüsse, Tode, Ping).
- **Markieren** (Mausrad drücken oder `V`, am Handy die Stecknadel): markiert die Stelle im Fadenkreuz für das eigene Team.
  - Trifft der Strahl vor der Wand einen Gegner, heißt es „Gegner gesichtet!“ (rote Raute), sonst „Hier hin!“ (gelber Punkt).
  - Die Mitspieler sehen das Zeichen auch durch Wände, mit Name und Entfernung: eine Stelle 6 s lang, einen Gegner 4 s. Liegt es außerhalb des Bilds, steht es am Rand.
  - Dazu gibt es einen Ton, eine Zeile im Verlauf und einen pulsierenden Punkt auf dem Radar.
  - Pro Spieler steht eine Markierung, höchstens alle 0,5 s eine neue.
  - Die Markierung geht nur an Menschen im eigenen Team (Nachricht `pg`). Ältere Fassungen übergehen sie, deshalb blieb die Protokollnummer gleich.
- **Nach dem Tod:** Erst die Kill-Cam aus Sicht des Schützen (auch wenn es ein KI-Spieler war), danach schaut man den eigenen Mitspielern zu. `Leertaste` oder Klick wechselt zum nächsten Mitspieler und zurück zur Kill-Cam.
- **Nach dem letzten Leben** (keine Leben mehr in dieser Runde) läuft die Kill-Cam nur noch 2 Sekunden (bis zum Abschuss und dem Fallen) und ist danach weg: Man schaut nur noch den Mitspielern zu, `Leertaste` oder Klick wechselt reihum zwischen ihnen. Wer sie überspringt, kommt auch nicht mehr zurück.
- **KI-Spieler** spielen wie im Modus „Gegen KI“ (kaufen, hören Schritte, legen und entschärfen die Bombe, fordern Luftschläge an), nur mit mehreren Gegnern und Mitspielern. Sie laufen im Browser des Hosts mit.
- **Verbindung:** Lädt ein Spieler neu, ist er gleich wieder drin (mit Geld, Waffen und Tabelle). Wer länger als 20 Sekunden weg ist, zählt in der Runde als ausgeschieden. Lädt der Host neu, warten alle anderen auf ihn (die Zeit steht), danach geht es weiter. Ist der Host länger als 60 Sekunden weg oder verlässt er das Spiel, ist die Partie vorbei. Ist ein ganzes Team 60 Sekunden lang weg, gewinnt das andere kampflos.
- **Danach geht es in der Lobby weiter** (siehe unten).

### Bombenmodus

- Die Rollen wechseln jede Runde: In ungeraden Runden greift der Host an, in geraden der Gast.
- Jede Seite hat einen **Bombenplatz** in der Gasse ihrer Hälfte, nah an der Mitte vor dem Container (rot aufgemalt). Wer angreift, legt die Bombe auf dem Platz des anderen: im Kreis stehen und **E halten** (3,2 s, man steht dabei still). Eine Wegmarke zeigt, wo der Platz ist. Vom Startpunkt des Verteidigers sieht man den Platz nicht, der Weg dorthin ist für beide fast gleich lang (Verteidiger rund 29 m, Angreifer 33 m). Wer den Verteidiger erwischt, hat also Zeit zum Legen, bevor er wieder da ist.
- Die gelegte Bombe tickt 35 Sekunden und piept immer schneller. Wer verteidigt, entschärft sie direkt an der Bombe mit **E halten** (10 s, wie in CS ohne Entschärfungskit). So hat das angreifende Team nach einem Tod am Platz noch Zeit, zurückzukommen und das Entschärfen zu stören.
- Die Runde gewinnt, wer angreift, wenn die Bombe explodiert oder der Verteidiger keine Leben mehr hat. Wer verteidigt, gewinnt beim Entschärfen, wenn die Zeit ohne gelegte Bombe abläuft oder der Angreifer vor dem Legen keine Leben mehr hat. Liegt die Bombe schon, tickt sie auch weiter, wenn der Angreifer ausgeschaltet ist.
- Die Explosion ist bis etwa 10 m tödlich (auch für den, der sie gelegt hat). Wer dabei stirbt, verliert wie sonst am Rundenende seine Ausrüstung.
- Legen und Entschärfen bringen je 300 $.

### Abschussserien

Wer mehrere Gegner hintereinander ausschaltet, ohne selbst zu sterben (im Training zählen die Klappziele), bekommt **Abschussserien**:

| Serie | Abschüsse | Was sie macht |
|---|---|---|
| **Spähdrohne** | 2 | steigt bei einem auf, kreist 20 Sekunden über der Karte und sucht alle 2,4 Sekunden nach Gegnern. Das eigene Team sieht sie dann auf dem Radar und als rotes Zeichen, auch durch Wände. Wer erfasst wird, bekommt eine Warnung. Gegner können sie abschießen (70 Trefferpunkte), das bringt 200 $ |
| **Luftschlag** | 3 | eine F-22 feuert mit der Bordkanone auf die gewählte Stelle, die Gegner sehen nicht wohin. Auf der Karte Lagerhalle gibt es ihn nicht |
| **Kampfhubschrauber** | 4 | im Stil des Apache: Er fliegt von allein heran, dann steuert man ihn 40 Sekunden lang selbst (auch im Schwebeflug) und schießt mit MG und 16 Raketen genau dorthin, wohin man zielt. Ein Treffer mit einem Raketenwerfer holt ihn herunter. Auf der Karte Lagerhalle gibt es ihn nicht |
| **Atombombe** | 5 (Team-Spiel: 7) | man steigt selbst in den Bomber, fliegt über die Karte und wirft die Bombe ab. Trifft sie, ist das gegnerische Team ausgelöscht und die Runde gewonnen |

- **In der Partie nimmt man eine Serie mit** (seit 02.12.2026): Unter **Charakter › Ausrüstung** wählt man Spähdrohne, Luftschlag, Kampfhubschrauber oder Atombombe (Standard: Luftschlag; in der Lagerhalle gibt es statt Luftschlag und Hubschrauber die Drohne). Rechts über der Munition steht ihr Symbol, der Ring darum zeigt, wie weit man ist. Ein Druck auf **X** setzt sie sofort ein, ohne Liste (seit 11.12.2026). **Einsetzen kostet die ganze Serie:** Wer 4 Abschüsse hat und den Luftschlag für 3 einsetzt, fängt wieder bei 0 an (vorher zählte es bis zur Atombombe weiter). Stirbt man, fängt die Zählung ebenfalls von vorne an, eine schon verdiente Serie bleibt aber, bis man sie einsetzt. Abschüsse mit Luftschlag, Kampfhubschrauber und Atombombe zählen nicht mit.
- **Im Training sammelt man alle gleichzeitig** (seit 11.12.2026): Jede Serie wird frei, sobald genug Klappziele (oder Zieldrohnen) liegen. Ist nur eine bereit, setzt **X** sie direkt ein, sind es mehrere, öffnet **X** die Liste (`1` bis `4`, am Handy antippen).
- **Kampfhubschrauber** (seit 11.12.2026, Finns Wunsch: wie im Bomber durch die Gegend fliegen, aber trotzdem richtig zielen können, was im Jet bei so kleinen Zielen nicht ginge): Man startet 24 m über der Stelle, an der man ihn ruft. **WASD** fliegt (vorwärts bis gut 120 km/h, rückwärts und seitwärts langsamer), **Leertaste** und **Shift** steigen und sinken, die **Maus** zielt, und die Nase dreht sich hinterher. **Linksklick** schießt mit dem MG unter der Nase (700 Schuss pro Minute, 24 Schaden), **Rechtsklick** holt heran (Blick vom MG-Turm), **C** gehalten sieht sich um. Die Kugeln fliegen von der Mündung genau auf den Punkt unter dem Fadenkreuz. Kurze Feuerstöße treffen genau (0,25 Grad Streuung), bei Dauerfeuer streut es mit der Hitze bis 0,7 Grad, nach gut 2 Sekunden überhitzt das MG, und es geht erst nach einer Pause weiter. Der Ring ums Fadenkreuz zeigt die Hitze. Unten stehen Trefferpunkte und Sprit, an den Seiten Tempo und Höhe. Er hat 400 Trefferpunkte (bis 14.12.2026 waren es 600, Finn: „ein bisschen weniger Leben, sodass er nicht so viel aushält“; mit dem Wolf braucht es jetzt gut 40 statt gut 65 Treffer). Kugeln richten wegen der Panzerung nur 30 % aus (bis 13.12.2026 waren es 45 %). Ein Treffer mit Nashorn, Habicht oder der Panzerkanone holt ihn sofort herunter (seit 14.12.2026), die Raketen eines anderen Kampfhubschraubers richten 180 aus. Wird er abgeschossen, ist man ausgeschaltet und sieht ihn abstürzen (siehe unten). Nach 40 Sekunden ist der Sprit alle: Dann fliegt er allein davon, und man steht wieder am Boden. Höher als 110 m (über Bergen 45 m über dem Boden) und weiter als 700 m von der Kartenmitte geht es nicht, ab 560 m kommt ein Hinweis. An Wänden und Dächern der Karte gleitet er entlang, auf Dächern und Boden setzt er auf. Am Handy zielt man mit Wischen, der Stick fliegt, die Pfeile gehen hoch und runter, Trefferpunkte und Sprit stehen unter dem Radar. Die anderen sehen ihn mit Entfernung und Trefferpunkten (wie den Bomber) und bekommen die Warnung „Feindlicher Kampfhubschrauber!“. Bei einem Abschuss aus dem Hubschrauber gibt es keine Kill-Cam (der Schütze saß ja nicht in seiner Figur). Im Test vom 11.12.2026 fielen im Training vier Klappziele in gut 5 Sekunden kurzer Feuerstöße, gegen die KI auf Leicht gab es zwei Abschüsse, und ihre Treffer kosteten den Hubschrauber 42 Trefferpunkte.
  - **Seit 12.12.2026** (Finns Wunsch: „mehr aussieht wie ein Kampfheli“, „ein bisschen wie eine Apache“, Raketen und eine Anflug-Animation, bei der man kurz nichts machen kann):
    - **Aussehen:** Das Modell ist im Stil des Apache neu gebaut. Der Rumpf ist schmal, hoch und kantig aus flachen Flächen, die Kanzel hat zwei Sitze hintereinander (der Pilot hinten höher) und flache Scheiben mit Rahmen. Unter der Kanzel liegen Seitenkästen, in der Nase sitzt ein Sensorkopf mit Fenstern und darüber eine Nachtsichtkugel. Dazu kommen zwei Räder an Schwingen und ein Spornrad statt Kufen, abgewinkelte Abgasrohre an den Triebwerken und eine Radarkuppel über dem Rotor. Der Heckrotor sitzt links an der Flosse, die Höhenflosse tief am Heck. An jedem Stummelflügel hängen innen ein Raketenbehälter und außen vier Lenkflugkörper.
    - **Raketen:** Mit **R** feuert man zwei Raketen, zuerst aus dem linken, dann aus dem rechten Behälter. Hält man R, kommt alle 0,22 Sekunden eine weitere. Insgesamt sind es 16, die Zahl steht unter der Höhe. Am Handy liegt an der Stelle des Nachladeknopfs ein Raketenknopf, ein Tipp gibt zwei Raketen. Sie fliegen ungelenkt und schnell (bis 230 m/s) auf den Punkt unter dem Fadenkreuz, etwas gestreut (0,5 Grad), und explodieren mit 5 m Radius und bis zu 140 Schaden. Gegen Bomber und Hubschrauber richten sie 180 aus, Panzer bekommen die volle Explosion ab. Im Killfeed steht das Hubschraubersymbol, und wie beim MG zählen die Abschüsse nicht für weitere Serien. Sind alle verschossen, erscheint „Keine Raketen mehr“.
    - **Anflug:** Nach dem Rufen fliegt er 5 Sekunden lang von allein heran. Er kommt aus 150 m Entfernung von hinten, also aus der Gegenrichtung der eigenen Blickrichtung, und 22 m höher als das Ziel. Unterwegs schwingt er in einem Bogen zur Seite aus und legt sich in die Kurve. Erst fliegt er mit knapp 150 km/h und gesenkter Nase, dann bremst er mit hochgezogener Nase ab und bleibt 24 m über der Stelle stehen, an der man ihn gerufen hat. Liegt auf dem Weg ein Berg, kommt er aus einer anderen Richtung. Die Kamera zeigt ihn zuerst von der Seite und gleitet dann auf einem Bogen um ihn herum hinter ihn, genau an die Stelle, an der sie beim Fliegen sitzt. Solange zeigt das Spiel Kinobalken und keine Anzeige, Maus, Tasten und Knöpfe zählen nicht. Der Hubschrauber ist in dieser Zeit nicht zu treffen, und die KI zielt noch nicht auf ihn. Die anderen sehen ihn heranfliegen. Erst danach läuft die Zeit für den Sprit.
    - **Test vom 12.12.2026** (Battle Royale, 5 KI-Spieler auf Mittel): Der Anflug dauerte 5 Sekunden, mit 147 km/h aus 137 m Entfernung bis zum Stillstand, Kinobalken an, Anzeige aus, Maus gesperrt, danach alles wieder da. Ein Druck auf R schoss zwei Raketen und erledigte einen KI-Spieler 40 m vor dem Hubschrauber. Eine Sekunde lang gehaltenes R schoss sechs weitere. Am Handy gaben drei Tipps auf den Raketenknopf sechs Raketen, beim Anflug war der Knopf ausgeblendet. Es gab keine Fehler.
  - **Neu gebaut am 27.12.2026** (Finns Wunsch: „den Helikopter wie einen Apache“, außen und im Aufbau, bei gleicher Leistung):
    - **Vorbild AH-64D Apache Longbow im echten Maßstab:** schmaler Rumpf mit seitlichen Elektronik-Backen, gestuftes Cockpit aus flachen Scheiben, darin zwei Panzersitze, Gerätebretter mit Bildschirmen und zwei Besatzungsmitglieder mit Helm und Visier. An der Nase sitzen Zieloptik und Nachtsichtgerät. Dazu kommen Triebwerke mit offenem Einlauf und nach oben gebogenen Auslässen, Raketenbehälter mit 19 einzelnen Rohren, vier Lenkraketen je Seite, die Kettenkanone mit Munitionszuführung, Federbeine, Heckrad, der Heckrotor in X-Form und ein Rotorkopf mit Blattgriffen, Dämpfern, Steuerstangen und Taumelscheibe. Form in `blender/apache.py`, gemalte Haut in `blender/apache_textur.py` (Fugen, Nieten, Wartungsklappen, Trittflächen, Ruß, abgegriffene Kanten, erfundene Nummer 417, keine echten Abzeichen).
    - **Schüsse aus den richtigen Öffnungen:** Das MG schießt aus der Mündung des Laufs, jede Rakete kommt aus dem nächsten Rohr des Behälters (`TUBES` in `heli.js`, wie `ROHRE` in `apache.py`).
    - **Rotor:** Im Flug dreht sich eine weiche, durchsichtige Scheibe mit vier erkennbaren Blättern. Beim Absturz steht der Heckrotor fast sofort, und der Hauptrotor zeigt seine echten Blätter, sobald er langsamer wird.
    - **Leistung:** 7 statt 8 Zeichenaufrufe. Es gibt zwei Fassungen mit derselben Haut. Die feine (17.700 Dreiecke) zeigt das Spiel nur auf Hoch und Ultra und nur, wenn die Kamera näher als 40 m ist (`FEIN`), sonst die grobe mit 5.500 Dreiecken (das alte Modell hatte 7.700). Unter Mittel ist die Haut halb so groß und ohne Relief. Die Datei ist 887 KB groß.
  - **Seit 13.12.2026** (Finns Wünsche: die Kanone „nicht unendlich weit nach links und rechts“, Flares gegen Lenkraketen auf einer eigenen Taste, „nach dem echten Maß vom Apache“, und er soll „ein bisschen wackeln in der Luft“, damit das Treffen nicht so einfach ist):
    - **Maße wie beim echten AH-64D Apache Longbow:** Hauptrotor 14,63 m und Heckrotor 2,79 m Durchmesser, Rumpf bis zum Ende der Flosse 15 m, Stummelflügel 5,23 m breit, Rotorkopf 3,87 m und Radarkuppel 4,95 m über dem Boden. Der Mast sitzt jetzt direkt hinter dem Cockpit, der Heckausleger ist länger, die Raketenbehälter hängen weiter außen. Die Trefferkästen und die Rotorscheiben im Spiel (`BOXES`, `MAIN_R`, `TAIL_R` in `heli.js`) sind mitgewachsen.
    - **MG-Turm mit Grenzen wie beim echten M230:** Er schwenkt höchstens 100 Grad nach links und rechts, 11 Grad hoch und 60 Grad runter (gegenüber dem Rumpf), und das mit 150 Grad pro Sekunde. Die Maus zielt seitlich nur bis an diese Grenze, weiter herum muss sich der Hubschrauber drehen. Seine Nase dreht sich höchstens 90 Grad pro Sekunde hinterher, so schnell wie eine kräftige Drehung auf der Stelle beim echten Apache (vorher bis 137 Grad). Bei schnellen Schwenks zieht also zuerst das MG nach, ein kleiner Kreis zeigt, wohin es gerade zeigt, und die Kugeln fliegen dorthin, nicht unter das Fadenkreuz. Stößt man an eine Grenze, steht in Orange „Kanone am Anschlag“.
    - **Wackeln:** Rumpf und MG sind in der Luft nie ganz ruhig (`HELI.wobble`). Im Schwebeflug wandert er um gut 20 cm, neigt sich um 1 bis 2 Grad, und das MG zeigt bis zu einem knappen Grad neben das Ziel, im schnellen Flug noch mehr. Jeder Schuss stößt das MG ein Stück nach oben und zur Seite, im Dauerfeuer bis 1,2 Grad. Die anderen sehen ihn genauso wackeln.
    - **Flares** (`F`, am Handy der Stern-Knopf über dem Raketenknopf): Ein Druck wirft eine Salve aus sechs Täuschkörpern, abwechselnd links und rechts. Sie glühen gut 3 Sekunden und fallen dabei. Es gibt vier Salven, zwischen zwei Salven liegen mindestens 1,2 Sekunden. Die Zahl steht unter den Raketen, sind alle weg, erscheint „Keine Flares mehr“. Jede Lenkrakete, die auf den Hubschrauber zufliegt, fliegt dann den Flares hinterher und explodiert dort. Brennen schon Flares, wenn sie abgefeuert wird, fliegt sie gleich auf die Flares zu, und solange kann man ihn auch nicht aufschalten. Kommt eine Lenkrakete, steht unter „Rakete im Anflug!“ jetzt „Schnell Flares werfen, ein Treffer holt dich herunter“, ohne Flares „Ein Treffer, und der Hubschrauber stürzt ab“ (`src/game/flares.js`, Nachricht `fl`).
    - **Fliegerfaust der KI:** Damit Flares auch gegen die KI etwas bringen, nimmt sie ab und zu eine Lenkrakete in der Art einer Stinger gegen den Kampfhubschrauber, wenn er 35 bis 300 m entfernt ist. Sie zielt 1,4 Sekunden lang und setzt ab, wenn er Flares wirft. Die erste kommt frühestens 6 Sekunden, nachdem sie ihn bemerkt hat, auf denselben Hubschrauber höchstens alle 9 Sekunden eine, jede KI höchstens etwa alle 28 Sekunden, und nicht jede hat eine dabei (Anfänger nie, Leicht zu 40 %, Mittel zu 55 %, Schwer zu 75 %). Ein Treffer holt den Hubschrauber seit 14.12.2026 herunter (vorher kostete er 230 Trefferpunkte). Man sieht sie mit der Fliegerfaust auf der Schulter (`_stinger` in `src/ai/bot.js`), und während sie zielt, warnt die Anzeige (siehe Warnung beim Zielen).
    - **Panzerung:** Kugeln richten nur noch 30 statt 45 % aus, Raketen weiter den vollen Schaden. Die Panzerung des echten Apache hält Gewehrkugeln weitgehend ab, und im Test holten vier KI-Spieler auf Schwer den Hubschrauber vorher in gut 2 Sekunden herunter.
    - **Ein Treffer reicht, dann Absturz** (seit 14.12.2026, Finns Wunsch: den Hubschrauber „mit einem Schuss wegkriegen, von dem Lenkraketenwerfer und von dem normalen Raketenwerfer“, dazu „eine Absturzanimation“): Nashorn, Habicht (auch die Fliegerfaust der KI) und die Panzerkanone holen ihn mit einem Treffer herunter (`HELI.oneShot`). Am Rumpf gibt es einen kleinen Feuerball, im Cockpit heult ein Warnton, und der Pilot ist sofort ausgeschaltet. Die Runde hat also einen weniger. Dann stürzt der Hubschrauber ab: Ohne Heckrotor dreht sich der Rumpf gegen den Hauptrotor immer schneller im Uhrzeigersinn (bis gut 0,8 Umdrehungen pro Sekunde), die Nase kippt nach unten, und er fällt mit schwarzer Rauchfahne und Flammen am Triebwerk. Der Rotor wird langsamer, das Triebwerk erstirbt, an Wänden prallt er ab. Am Boden explodiert er. Das Wrack liegt verkohlt und schief mit stehenden Rotorblättern da, brennt 14 Sekunden, qualmt danach und versinkt nach 45 Sekunden. Es ist nur fürs Auge, man läuft hindurch, denn ein fester Körper könnte Spieler an der Absturzstelle einklemmen. Die Werte stehen in `HELI.crash`. Der Pilot sieht den Absturz mit Kinobalken von schräg oben. Die Kamera dreht sich nicht mit und schaut nach dem Aufschlag noch 2 Sekunden auf das Wrack, von einem Platz, an dem keine Mauer und kein Haus im Weg ist (`_wreckView`, sonst steiler oder von einer anderen Seite). Die Kill-Cam wartet so lange und zeigt danach keine Aufzeichnung, denn darin fehlte der Hubschrauber. Die anderen sehen ihn genauso abstürzen: Jedes Spiel rechnet den Absturz selbst, übers Netz geht dafür nichts Neues. Bei ihnen liegt keine Figur des Piloten mehr am Startplatz (`diedFlying` in `remote.js`). Ein abgeschossener Hubschrauber fliegt auch nicht mehr kurz davon wie nach dem Aussteigen, weil sein letzter Zustand bis zum nächsten gilt.
    - **Warnung beim Zielen:** Zielt ein Gegner mit dem Habicht im Anschlag auf einen (in einem Kegel von 10 Grad, bis 1.100 m), piept es viermal, und es erscheint „Raketenwarnung!“ mit „Ein Gegner zielt auf dich · Flares mit F“. Das gilt auch für die Fliegerfaust der KI, die dabei den Habicht zeigt (`HELI.warn`, `_lockWarn` in `heli.js`). Der echte Apache meldet erst den Abschuss einer Rakete. Hier kommt die Warnung früher, weil ein Treffer reicht.
    - **Test vom 14.12.2026:** Im Training kostete ein Wolf-Treffer 8 Trefferpunkte, ein Nashorn-Treffer holte den Hubschrauber aus 24 m herunter. Er drehte sich gut zweimal, schlug nach 3,1 Sekunden auf, die Kamera war nach 5 Sekunden wieder frei und das Wrack nach 45 Sekunden weg. Ein fremder Hubschrauber (Duell gegen die KI, wie online) stürzte nach dem Tod des Piloten ab und schlug nach 3,6 Sekunden auf, eine Leiche am Startplatz gab es nicht. Die Warnung kam, sobald die KI mit dem Habicht im Anschlag auf den eigenen Hubschrauber zielte, und verschwand, als sie wegschaute oder absetzte. Nach einem Habicht-Treffer im Duell stürzte der eigene Hubschrauber ab, nach 4 Sekunden ging es weiter. Es gab keine Fehler.
    - **Protokoll 18:** Ältere Fassungen kennen die Flares und die Lage des MG-Turms nicht.
    - **Test vom 13.12.2026:**
      - **Training auf der Insel:** Die Maus blieb bei 100 Grad neben der Nase stehen. Ein Ziel 150 Grad neben der Nase, 1,6 Sekunden lang festgehalten, ließ den Turm bei knapp 99 Grad stehen. Ganz steil nach unten blieb er bei 60 Grad. Beide Male stand „Kanone am Anschlag“ da. F warf eine Salve (4 → 3 übrig), ein zweiter Druck in der Pause nichts, nach der Pause die nächste.
      - **Battle Royale mit 9 KI-Spielern auf Schwer:** Eine Lenkrakete ohne Flares löste die Warnung aus und traf mit 230. Mit Flares kurz danach flog sie ihnen hinterher, ebenso, wenn die Flares schon brannten (dann ohne Warnung). In 32 Sekunden über einer Gruppe nahmen drei KI-Spieler von selbst die Fliegerfaust, im Abstand von je 9 Sekunden. Die erste und die dritte trafen, die zweite flog den Flares nach.
      - **Handy:** Der Flare-Knopf war beim Anflug ausgeblendet, danach warf ein Tipp eine Salve. Es gab keine Fehler.
- **Freischalten wie eine Waffe** (seit 11.12.2026, vorher gab es Serien aus Kisten als Gutschein zum einmaligen Einsetzen): Spähdrohne und Luftschlag hat jeder von Anfang an. Die Atombombe gibt es nur aus einer **Kiste** (Stufe Spezial), danach für immer. In der Ausrüstung steht sie bis dahin als „Gesperrt: nur aus Kisten“. Wer früher einen Atombomben-Gutschein gezogen hatte, hat sie schon frei (`streakUnlocked` in `cosmetics.js`).
- **Luftschlag:** Das Ziel wählt man auf der großen Karte. **Linksklick** bestätigt, **Rechtsklick** oder **X** bricht ab. Es muss unter freiem Himmel liegen. Man darf es auch direkt neben sich setzen, muss dann aber rechtzeitig weglaufen. Die Gegner bekommen nur einen Alarm. Wohin es geht, sehen sie nicht: Den roten Kreis und den roten Rauch von früher gibt es seit dem 01.01.2027 nicht mehr. Nach 3,2 Sekunden kommt die F-22 im Sturzflug und feuert („Drrrrrt“, 48 Granaten in 1,2 Sekunden). In der Mitte ist das fast immer tödlich, 3 m daneben kostet es im Schnitt gut 90 Lebenspunkte, am Rand kaum noch etwas. Deckung schützt. Auch der eigene Luftschlag trifft einen selbst, der eines Mitspielers nicht. Ein Abschuss bringt 300 $.
- **Atombombe, der Flug:** Man startet 1,25 km entfernt in 300 m Höhe (über den Bergen etwas höher), der Anflug dauert mindestens 7 Sekunden. Die Maus (am Handy Wischen) verschiebt den Zielkreis, der Bomber legt sich in die Kurve und folgt. `W`/`S` geben Schub und bremsen, `A`/`D` drehen, **Rechtsklick** zeigt das Bombenvisier, **Linksklick** oder **Leertaste** wirft ab. **Umsehen:** `C` (die Ducken-Taste) halten und die Maus bewegen, dann kreist die Kamera um den Bomber (im Visier dreht sich der Blick), solange lenkt die Maus nicht. Loslassen schwenkt die Kamera zurück. Das geht genauso beim Fall der Bombe (um die Bombe herum) und bei der Explosion (um den Pilz herum, für alle). Am Handy gibt es das nicht. Beim Start heult für alle der Atomalarm, und zwar so lange, bis die Bombe einschlägt oder der Bomber abgeschossen wird: Wer länger fliegt, hört ihn länger. Seit 27.12.2026 kommt alles aus einer einzigen Aufnahme (Finns Wunsch: nicht erst der eine Klang und dann ein anderer): `atom-alarm.mp3` ist ihre Sirene, die hochdreht, hält und ausläuft und sich alle 5,7 Sekunden ohne Naht wiederholt. Beim Abwurf blendet sie in `atom-anlauf.mp3` über, das sind die letzten 6,6 Sekunden der Aufnahme vor dem Knall (das Grollen wächst), und genau beim Einschlag folgt `atom-knall.mp3`. Vorher lief nach 3 Sekunden ein kurzes Stück der Sirene künstlich schneller und langsamer, dazu ein Grollen aus einer zweiten Aufnahme (`alarm()` und `alarmFall()` in `src/engine/audio.js`). In der ersten Fassung lief die fertige Mischung schneller und langsamer, und das Grollen war in der Schleife weggefiltert. Nach dem ersten Aufheulen klang der Alarm dann wie ein anderer, dünner Pfeifton (Finn, 11.12.2026).
- **Der Bomber** ist seit 27.12.2026 nach der B-52H gebaut, innen wie außen (Finns Wunsch; vom 26. bis 27.12.2026 war er ein Nurflügler nach der B-2). Entworfen ist er in echten Metern und dann auf 36 m Spannweite verkleinert (Maßstab 0,64), damit Kamera und Größe am Himmel wie vorher passen. **Außen:** schmaler, fast eckiger Rumpf mit den zwei Sichtkuppeln unter der Nase, hoch sitzende Flügel mit 35 Grad Pfeilung und nach oben gebogenen Spitzen, acht Triebwerke in vier Doppelgondeln an schräg nach vorn geneigten Pylonen (mit Fanschaufeln), Zusatztanks, hohes Leitwerk. **Innen:** Hinter den Scheiben sitzen zwei Piloten in Schleudersitzen, davor Instrumente für acht Triebwerke und acht Schubhebel. Beim Anflug gehen die zwei Klappen auf, dann sieht man den Bombenschacht mit Spanten, Leitungen und dem Träger, an dem die Bombe hängt. Form in `blender/bomber.py`, gemalte Haut in `blender/bomber_textur.py` (Blechfelder, Nieten, die typischen Falten am Vorderrumpf, Störklappen, Ruß hinter den Triebwerken, erfundene Nummer 207, keine echten Abzeichen). **Leistung:** Die Datei enthält zwei Fassungen mit derselben Haut. Die feine (18.100 Dreiecke, `HautFein` und `Scheiben`) gibt es nur auf Hoch und Ultra und nur bis 170 m Entfernung, sonst zeichnet das Spiel die grobe mit gemalten Scheiben (3.900 Dreiecke, `HautGrob`), das ist halb so viel wie beim Nurflügler. Auslassglühen und Positionslichter sind zusammen ein Aufruf, die Kondensstreifen auch. Damit sind es 5 bis 7 statt 10 Zeichenaufrufe, die Datei hat 879 statt 414 KB. Unter Grafikstufe Mittel ist die Haut halb so groß und ohne Relief (`src/engine/haut.js`, gilt auch für die C-130). Die Trefferkästen (`BOXES` in `src/game/flight.js`) folgen der neuen Form, sind zusammen aber etwa so groß wie vorher: Er ist also ungefähr gleich schwer zu treffen.
- **Abstürzen** (seit 11.12.2026; vorher zog der Bomber von selbst hoch): Fliegt man unter 110 m in den Sinkflug oder tiefer als 45 m, leuchtet oben rot „Zu tief! Zieh hoch“, dazu piept es. Wer mit Rumpf oder Flügelspitze einen Berg, den Boden oder das Wasser berührt oder in ein Haus der Karte fliegt, stürzt ab: Feuerball und Staub an der Stelle, die Kamera schaut noch 1,8 Sekunden hin, dann ist man ausgeschaltet wie nach einem Abschuss, die Bombe ist weg. Nur der Autopilot und die Pause (online fliegt der Bomber weiter) ziehen noch selbst hoch (`_impactPoint`, `_crash`, `_warnLow` in `src/game/flight.js`). Der gelbe Ring am Boden zeigt, wo die Bombe einschlagen würde; liegt er im roten Kreis, wird er grün und man darf abwerfen. Nach 45 Sekunden übernimmt der Autopilot und wirft selbst ab. Endet die Runde vorher, steht man wieder am Boden und behält die Bombe. **Seit 26.12.2026** (Finn: „nur kurz über der Oberfläche geflogen und trotzdem abgestürzt“) zählt nur echte Berührung: Nase, Bauch, Heck, Triebwerke, Flügel- und Leitwerksspitzen (`TOUCH`) werden gegen das geprüft, was man sieht, also Gelände, Wasser, Dächer und Aufbauten der Karte. Vorher lag außerhalb der Karte ein unsichtbarer Boden bis zu 6 m über dem sichtbaren.
- **Abschießen:** Solange man fliegt, ist der Körper nicht am Boden (unsichtbar und nicht zu treffen). Die Gegner sehen den Bomber am Himmel mit Entfernung und Trefferpunkten (420) und können ihn abschießen, am besten mit Gewehren (Kugeln reichen dafür bis 800 m, der Schaden lässt nur bis 160 m nach). Dann ist man ausgeschaltet. Bis zum 01.12.2026 war das kaum möglich: Wer geradeaus flog, warf schon nach 4,6 Sekunden aus über 400 m Entfernung ab. Deshalb startet der Bomber seitdem weiter weg, ist langsamer, und der Kreis fürs Abwerfen ist enger (90 statt 110 m).
- **Einschlag:** Die Bombe fällt 6,5 Sekunden am Fallschirm, dazu läuft die Aufnahme des Alarms bis zu ihrem Knall durch. Wer sie abgeworfen hat, sieht ihr nach. Beim Einschlag sehen alle die Explosion von weitem: Blitz, Feuerball, Druckwelle (sie drückt die Häuser rund um die Karte platt) und Atompilz. Der Pilz ist oben hell in der Sonne und unten dunkel mit Glut, der Staub am Boden hat die Farbe der Gegend (Sand, Erde oder grau an der Küste). Alles hängt zusammen: Der Staub steigt zum Stiel hin an und läuft nach außen flach und durchsichtig aus, der Stiel wächst breit aus ihm heraus und weitet sich oben glühend in den Kopf hinein. Den weißen Kondensring um den Stiel gibt es seit 11.12.2026 nicht mehr, mit ihm und der Staubbank am Boden sah der Pilz wie vier getrennte Wolken aus (Finn). Seit 11.12.2026 besteht er aus rund 1.700 kleinen Rauchballen statt aus 284 großen (auf „Sehr niedrig“ knapp ein Drittel, dafür größer), die Ballen im Wulst liegen auf einem Fibonacci-Gitter ohne Lücken. Die Grafikkarte zeichnet etwa gleich viel Fläche wie vorher, das Bewegen und Sortieren kostet den Prozessor rund 0,8 ms pro Bild (RTX 4060). Danach kommt das Rundenende, in der Auswertung steht bei dieser Runde unter „Wie“ dann „Atombombe“. Im Training legt sie alle Ziele um, dann geht es am Startpunkt weiter.
- Die **KI** setzt Spähdrohne und Luftschlag selbst ein, einen Bomber oder Hubschrauber fliegt sie nicht. Auf feindliche Bomber, Hubschrauber und Drohnen schießt sie, wenn sie gerade keinen Gegner am Boden sieht und freie Sicht nach oben hat (siehe Gegen KI). Gegen einen Kampfhubschrauber wehrt sie sich eher und schneller als gegen einen Bomber (ab Stufe Mittel immer, auf Leicht meistens, als Anfänger nie).
- **Technik:** Werte in `STREAKS`, `DRONE`, `NUKE` und `SPECIAL` (`src/config.js`), Zählung in `src/game/match.js`, dazu `drone.js`, `airstrike.js`, `flight.js` (Flug), `heli.js` (Kampfhubschrauber, Werte in `HELI` mit `intro` für den Anflug und `rockets`, die Rakete als Typ `hydra` in `ROCKETS`, Modell aus `blender/apache.py`), `nuke.js` (Fall, Kamera) und `src/effects/nuke.js` (Pilz). Übertragen werden nur Start, Treffer, Abwurf und die Lage von Bomber und Hubschrauber (`plane.js`, Felder `pl` und `hc`, beim Hubschrauber auch die Richtung des MG-Turms), alles andere rechnet jedes Spiel für sich gleich. Schüsse aus dem Hubschrauber gehen als normales Schussereignis mit der Waffe `hubschrauber` heraus, Treffer auf einen Hubschrauber als Zone `plane` an seinen Besitzer (dort rechnet `heli.damage` die Panzerung und `HELI.oneShot`). Den Einschlag wertet der Host (`_hostEndRound` mit `why: 'nuke'`). Die Umgebung, die man aus der Luft sieht (Wüste beim Hof, Grünland bei der Lagerhalle, Küste beim Hafen), wird nur im Flug und bei der Explosion gezeichnet und kostet sonst nichts. Seit 02.12.2026 ist sie geplant statt zufällig verstreut: `src/world/landplan.js` legt Städte mit Straßenraster, Plätzen, Parks und Sportplätzen an, dazu Dörfer, Straßen und Feldwege, Felder (in der Wüste auch Kreisfelder mit Bewässerung, Palmenhaine und ausgetrocknete Flussbetten), in der Wüste einen Flugplatz mit Hangars und Tower, im Grünen Bauernhöfe mit Silos, Wälder, Hecken und einen Fluss, an der Küste einen Containerhafen mit Kränen, Leuchtturm, Villen mit Pool und Olivenhaine. Häuser je nach Gegend: Flachdächer mit Brüstung, Satteldächer mit Ziegeln oder Walmdächer, dazu Kuppelhallen, Kirchen und Wassertürme. `src/world/landpaint.js` malt Felder, Wege, Straßenränder, Landebahn und Baumschatten in ein Luftbild (2048 × 2048 Pixel für 2,9 km), `src/world/landscape.js` baut daraus Boden, Häuser und Bäume (Häuser zusammengefasst, Bäume als Instanzen). Seit 04.12.2026 passt beides zu den Bergen (vorher lagen manche Straßen und Häuser wie aufgemalt auf den Hängen): Straßen, ausgetrocknete Flussbetten und der Fluss laufen durch Täler, die `landscape.js` in den Bergring schneidet (Klasse `Vales`). `landplan.js` plant Städte, Flugplatz, Felder, Höfe, Haine und Feldwege nur noch auf flachem Land (`api.mount` liefert die Berghöhe ohne Täler), Straßen aus den Orten nehmen den niedrigsten Weg, und flache Stellen unter Orten und Flugplatz drücken die Berge weg. Auf steilen Hängen blendet der Boden das gemalte Luftbild aus. Im Grünen wachsen an den Bergen Bergwälder (`woodAt`) mit Wiesen dazwischen statt grauem Fels, in der Wüste liegen die Dünen vor den Bergen, und die Wasserfläche am Hafen reicht bis zum Horizont. Seit 05.12.2026 hängt das Straßennetz zusammen, und die Spielkarte in der Mitte liegt nicht mehr wie eine Kiste in der Gegend. Straßen hatten Lücken, weil auch auf dem Land alles unter -1 m als Wasser galt, dort liegen aber Senken und geebnete Orte (`_paveRoads` in `landscape.js` prüft Wasser jetzt nur an der Küste). Lange Feldwege zweigen von der nächsten Straße ab und enden an einer Hütte, am Ufer oder am Rand statt mitten im Feld. `aroundMap` in `landplan.js` bindet die Karte ein: Der Hof hat Tore in beiden Mauern, einen gepflasterten Vorplatz mit Zufahrt von der Hauptstraße, Palmen, Anbauten, Pick-ups und Gärten mit einem Feldweg nach Süden. Die Lagerhalle steht in einem eingezäunten Werkhof mit Pförtnerhaus, Büro, Lkw-Stellplätzen und Parkplatz, daneben liegt an einer eigenen Werkstraße ein zweiter Hof mit Halle. Am Hafen stehen auf beiden Seiten Speicher auf der Kaimauer, dahinter umzäunte Hafenhöfe mit Containern, Lkw und Lichtmasten, die Küstenstraße führt durch ihr Tor. Zufahrten (`drive`) reichen bis an die Karte, das Luftbild malt Vorplatz, Asphalt, Parkbuchten und Kaibeton (`court`, `hard`, `bays`, `quay` in `landpaint.js`), Fahrzeuge, Tore und Mauern sind einfache Quader (`solids`). Auf Intel UHD in Full HD, Grafik Niedrig, gemessen mit `node scripts/testlauf/leistung.mjs --bomber` bzw. `--atom` (Stand 04.12.2026): Flug 233 bis 358 Bilder pro Sekunde (Hafen 233, Lagerhalle 340, Hof 358), Explosion 161 bis 215 (Hafen 161, Lagerhalle 198, Hof 215). Die eingebundene Karte (05.12.2026) kostet nichts Messbares: gleich viele Zeichenaufrufe und 2.300 bis 5.500 Dreiecke mehr. Im Wechsel mit dem alten Stand gemessen (fester Anflug von Süden, je zwei Durchgänge) liegen Flug und Explosion auf allen drei Karten innerhalb der Messschwankung (Flug 240 bis 305, Explosion 179 bis 198 Bilder pro Sekunde, die Zeit auf der Grafikkarte weicht höchstens 0,2 ms ab). Mit `--atom` wartet das Skript auf den Einschlag, weil die Spielzeit im Test-Chrome bei langen Bildern hinter der Uhr herlaufen kann (`dt` ist auf 0,1 s begrenzt).

## Radar

Oben links zeigt ein **Radar** die ganze Karte von oben, wie in CS: Boden hell, Wände und Container dunkel, Kisten und halbhohe Mauern grau.

- **Du** bist der gelbe Pfeil, er zeigt in deine Blickrichtung.
- **Mitspieler** sind Punkte in der Teamfarbe mit einem kurzen Strich in ihre Blickrichtung.
- **Gegner** erscheinen nur, solange du oder ein Mitspieler sie sehen (Blickfeld, freie Sicht, Rauch versteckt sie). Danach verblasst der Punkt noch 2,5 Sekunden an der Stelle, an der der Gegner zuletzt zu sehen war. Seit 14.12.2026 erscheint auch, wer schießt, wie in CS und Warzone, egal ob man ihn sieht.
- Die **Startbereiche** sind in den Teamfarben getönt. Im **Bombenmodus** zeigt ein oranger Ring den Bombenplatz der Runde, eine gelegte Bombe blinkt rot.
- Im **Training** stehen die Klappziele als orange Punkte darauf.
- **Munitionskisten** sind olivgrüne Kästchen mit gelbem Rand, nur ein grauer Rahmen, solange die nächste noch nicht da ist.
- Abschalten lässt es sich in den Einstellungen (*Radar anzeigen*). Auf dem Handy ist es kleiner, Geld und Leben stehen daneben.

Gezeichnet wird es in `src/ui/radar.js` aus den Bauteilen der Karte (`arena.boxes`, `arena.props`), einmal pro Karte, darauf dann jedes Bild die Punkte. Welche Gegner zu sehen sind, prüft es zehnmal pro Sekunde mit denselben Sichtlinien wie die KI.

## Geräusche: Richtung sehen und hören

Seit 14.12.2026 (Finns Wunsch: „Man soll außerdem noch hören, aus welcher Richtung die Schüsse kommen. Man soll sowas wie in Fortnite angezeigt bekommen, aus welcher Richtung die Schüsse kommen oder auch Schritte“):

- **Zeichen um das Fadenkreuz:** Schießt ein Gegner, läuft er oder explodiert etwas, erscheint auf einem Kreis um die Bildmitte ein Bogen mit einem Zeichen in der Richtung, aus der es kommt. Oben heißt vor einem, unten hinter einem. Es gibt drei Zeichen: eine orange Patrone für Schüsse (bis 150 m), weiße Fußabdrücke für Schritte (bis 22 m, nur beim Rennen, nicht beim Schleichen oder Ducken) und einen roten Stern für Explosionen von Granaten und Raketen (bis 220 m). Nahe Geräusche sind kräftig, ferne blass. Schüsse und Schritte derselben Figur teilen sich ein Zeichen, das mitwandert, solange sie weiterschießt oder läuft. Mitspieler und die eigenen Granaten zeigt es nicht. Abschalten lässt es sich in den Einstellungen (*Geräusche anzeigen*).
- **Hören:** Fremde Schüsse hatten so viel Hall (Anteil 1,3), dass er die Richtung zugedeckt hat, denn Hall kommt von überall. Jetzt ist es 0,55, der direkte Schall ist dafür etwas lauter, und je weiter ein Schuss weg ist, desto dumpfer klingt er (die Luft schluckt die Höhen: bei 50 m bis etwa 8.800 Hz, bei 100 m bis 4.300 Hz). Mit Kopfhörern hört man die Richtung am besten (HRTF, auf „Sehr niedrig“ einfaches Links-rechts).
- **Test vom 14.12.2026:** Gestellte Geräusche lagen an der richtigen Stelle (rechts 90°, links −90°, hinten 180°, vorne 0°), Schritte in 40 m kamen nicht mehr an. Ein KI-Gegner 18 m hinter dem Spieler erzeugte in 9 Sekunden 57 Schuss-Zeichen, höchstens 1,4° neben seiner echten Richtung, und stand auf dem Radar. Mit abgeschalteter Einstellung kam nichts. Es gab keine Fehler.
- Technisch: `sound()` und `_soundMarks()` in `src/ui/hud.js` (Reichweiten in `SOUND_MARKS`), aufgerufen beim Schuss eines Gegners (`_onFire` in `src/game/duel.js`), bei seinen Schritten (`remote.js`) und bei Explosionen (`grenades.js`, `rockets.js`); der Klang in `shot()` und `_out()` in `src/engine/audio.js`.

## Klänge

Seit 27.12.2026 (Finn: „auch alle anderen Sounds verbessern, die noch nicht verbessert wurden“) klingt alles nach echten Geräuschen, nicht mehr nur Schüsse, Explosionen und Schritte. Neu sind 127 Klänge in 225 Dateien (zusammen 1,5 MB):

- **Panzer:** Motor im Stand und unter Last, rasselnde Ketten (mit dem Tempo), Turmantrieb, Kanone, Luke, Abpraller, Anstoßen; dazu Bäume, Zäune, Mauern, Metall und Büsche, die er umfährt.
- **Luft:** Rotor und Turbinen des Hubschraubers (außen anders als im Cockpit), seine Bordkanone, Raketen, Suchkopf (knurrt beim Suchen, Dauerton bei fester Erfassung), Bomber, Transportflugzeug, Jets, Drohne, Absprung, Fahrtwind, Fallschirm. Was heranfliegt, klingt höher, was wegfliegt, tiefer (Dopplereffekt).
- **Kugeln:** Einschläge je Material, ab und zu ein Querschläger, und eine gegnerische Kugel, die dicht am Kopf vorbeigeht, zischt. Körper, Weste und Kopf klingen beim Treffen verschieden, der helle Kopftreffer ist geblieben.
- **Pistolen** (seit 01.01.2027, Finn: „der pistolen sound auch“): Natter trocken, hell und schnell, Kobra deutlich tiefer und wuchtiger, Falke und Hornisse mit einem eigenen kurzen Knall, je vier Fassungen mit Schlitten und fallender Hülse (vorher teilten sich alle vier einen dumpfen, berechneten Schuss). Dahinter klingt die Karte nach: im Hof, im Hafen und auf der Insel kurz mit einem Echo, in der Lagerhalle lang (`ROOM` in `audio.js`, gerechnet, ohne Datei).
- **Rest:** Handgriffe an der Waffe, Granaten, Messer, Heilen und Platten, Kisten, Runde, Bombe, leise Klicks in den Menüs, die Zone im Battle Royale und eine leise Umgebung je Karte (Wind, Halle, Wasser am Kai, Bäume und Grillen).

Was oft kommt, hat zwei bis vier Fassungen und schwankt etwas in der Tonhöhe. Mit der Entfernung wird alles leiser und dumpfer. Die Lautstärken sind im Browser gemessen: Schritte und Handgriffe sind so laut wie vorher, denn wie weit man sie hört, gehört zum Spiel.

Technik: Tabelle in `src/engine/klaenge.js` (Name im Spiel, Datei, Lautstärke), abgespielt in `src/engine/audio.js` (`_recorded` für einzelne Klänge, `_loopSample` für Dauergeräusche, `ambience` für die Umgebung). Die Dateien laden nach dem ersten Klick im Menü, höchstens sechs gleichzeitig: erst das Menü, dann von jedem Geräusch eine Fassung, zuletzt die übrigen. Bis eine da ist, spielt der frühere, erzeugte Klang. Die Umgebung lädt erst mit ihrer Karte. Gebaut sind die Klänge mit Python und earshot, die Bauanleitung liegt in `scripts/klaenge/`: `python bauen.py panzer-motor` baut einen neu, `python tabelle.py` schreibt die Tabelle. Weiter erzeugt werden nur die Glocke im Uhrturm (jeder Treffer ist ein Ton von „Jingle Bells“) und das Pfeifen im Ohr nach der Blendgranate.

## Munitionskisten

Seit 11.12.2026 stehen auf jeder Karte vier **Munitionskisten** (auf der Insel zehn, im Battle Royale seit 14.12.2026 keine: Munition kommt dort aus den Beutekisten und von Besiegten, Finn: „Die Munitionskisten können beim Battle Royale entfernt werden“) (Wunsch von Finn: „dass man sieht, dass man die aufheben kann“), je zwei pro Hälfte an gespiegelten Stellen, meist oben auf einer Holzkiste in Hüft- bis Brusthöhe:

- **Erkennen:** olivgrüne Blechkiste mit gelber Aufschrift „MUNITION“, darüber schwebt ein Symbol mit drei Patronen, darunter leuchtet ein Ring. Auf dem Radar sind sie olivgrüne Kästchen mit gelbem Rand.
- **Hingehen:** Ab 1,7 m klappt der Deckel auf, immer vom Spieler weg (von hinten klappt er um die Vorderkante), drinnen stehen Patronen, die beim Öffnen bis über den Rand hochkommen. Unter dem Fadenkreuz steht **E Munition aufnehmen** (die Taste aus den Einstellungen, am Handy der Knopf „Munition“). Fehlt nichts, steht dort „Munition ist voll“.
- **Aufnehmen:** füllt Magazin und Vorrat aller Waffen (auch die Raketen der Raketenwerfer). Über dem Munitionszähler steht kurz grün „+N“, die Kiste hebt sich mit ein paar Messing-Funken und ist weg. Der Ring füllt sich wie eine Uhr, bis eine neue Kiste da ist: in einer Partie nach 30 Sekunden, im Training nach 10 (dort ist der Vorrat ohnehin endlos, die Kiste füllt das Magazin ohne Nachladen). Liegt die Bombe in der Nähe, geht Legen und Entschärfen auf E vor.
- **Jeder hat seine eigenen Kisten:** Was einer nimmt, ist nur für ihn weg, übers Netz geht nichts. Nach jedem Neustart (neues Leben, neue Runde) sind alle wieder voll.

Technik: `src/game/ammo.js` (Kisten, Deckel, Ring als kleiner Shader, Symbol als Sprite), Stellen in `MAP.ammo` (`src/world/map.js`, `src/world/hafen.js`), Werte in `AMMO` (`src/config.js`). Das Modell `ammo.glb` kommt aus Blender (`build_ammo` in `blender/build_models.py`): Körper, Deckel (Gelenk `AmmoLid`) und Patronen sind je ein Mesh mit Eckfarben statt mehrerer Materialien, also drei Draw Calls pro Kiste (zusammen rund 6.100 Dreiecke, die Patronen nur bei offenem Deckel). Klänge: Riegel und Deckel (`ammoLid`), Patronen klimpern (`ammoPickup`), neue Kiste setzt auf (`ammoBack`).

## Sprache

Die Oberfläche ist auf **Deutsch oder Englisch**, wählbar unter *Einstellungen → Sprache* (gespeichert unter `feuer-frei-sprache`). Ohne Wahl richtet sie sich nach dem Browser: Steht dort Deutsch an erster Stelle, ist das Spiel deutsch, sonst englisch. Das Übersetzen durch den Browser ist abgeschaltet (`translate="no"`, `<meta name="google" content="notranslate">`): Auf dem Handy übersetzte Chrome sonst die englische Seite ins Deutsche, das Spiel übersetzte zurück, und die Texte sprangen hin und her. Geschrieben ist alles auf Deutsch, das bleibt die Quelle und steht so auch im HTML, das Google liest. `src/i18n.js` tauscht beim Start und bei jeder Änderung die Texte im Dokument gegen die englischen:

- **Wörterbuch `EN`** für feste Texte, dazu **Vorlagen** für zusammengesetzte (`'{} hat dich erwischt' → '{1} got you'`, `{n}` steht für eine Zahl). Was in einem Platzhalter steht, wird selbst wieder übersetzt (Kartennamen, „E halten“).
- Texte mit ` · `, ` – `, `: ` oder `, ` zerfallen in Teile, die einzeln übersetzt werden („Hof · Nur Pistolen“ → „Yard · Pistols only“). Namen von Spielern bleiben dabei stehen.
- Geschrieben wird nur, wenn sich der Text wirklich ändert: Der MutationObserver meldet jedes Setzen erneut, auch mit demselben Wert. Vorher übersetzte sich „Pause“ in der Steuerung endlos selbst, und die Seite fror ein.
- Tastennamen (`Space`, `Ctrl`) und Geld (`$2,200`) kommen direkt in der gewählten Sprache (`keyLabel`, `geld`), Texte außerhalb des Dokuments (Teilen, Name im Eingabefeld) über `t()`.

Neue Texte im Spiel brauchen einen Eintrag in `EN` oder eine Vorlage, sonst bleiben sie auf Englisch deutsch.

## Panzer

Seit 12.12.2026 (Finns Wunsch: „vielleicht auch ein oder zwei Panzer, die man fahren kann“). Auf der Insel stehen zwei Kampfpanzer: einer in der Halle der Militärbasis im Nordosten (das Tor der Halle zeigt nach Westen), einer am Kontrollposten im Südwesten am Ende der Straße. Es gibt sie im Battle Royale und im Training auf der Insel, nicht im Mehrspieler.

- **Einsteigen:** Steht man neben dem Panzer, erscheint „Panzer fahren“. Mit **E** (am Handy der Knopf „Panzer“) steigt man ein. Die Kamera sitzt dann hinter und über dem Panzer.
- **Fahren:** **W** und **S** fahren vor und zurück (bis 36 km/h, rückwärts 16 km/h), **A** und **D** drehen die Wanne, auch im Stand auf der Stelle. Der Turm hält beim Drehen seine Richtung. Über kleine Kanten fährt der Panzer hinweg, fast alles andere fährt er um (siehe unten). Nur an großen Häusern gleitet er entlang, und prallt er dort schnell auf, ruckelt es.
- **Zielen und Schießen:** Die **Maus** zielt. Turm und Kanone drehen sich mit eigener Geschwindigkeit zum Punkt unter dem Fadenkreuz, und der kleine Kreis zeigt, wohin das Rohr gerade wirklich zeigt. **Linksklick** feuert eine Granate. Sie fliegt mit 190 m/s fast gerade und explodiert mit 5,5 m Radius und bis zu 165 Schaden. Danach lädt die Kanone 3,2 Sekunden nach: Der Ring ums Fadenkreuz füllt sich, rechts steht die Zeit und dann „bereit“. **Rechtsklick** holt heran (Blick durchs Zielfernrohr auf dem Turm), **C** gehalten sieht sich um.
- **Aussteigen:** wieder mit **E**, aber nur, wenn der Panzer fast steht (sonst kommt „Erst anhalten“). Man steht dann links, rechts, hinter oder vor dem Panzer, je nachdem, wo Platz ist.
- **Schaden:** 900 Trefferpunkte (unten rechts, am Handy unter dem Radar). Kugeln richten wegen der Panzerung nur 30 % aus, Explosionen (Granaten, Raketen, Luftschlag, Bombe) den vollen Schaden, Feuer wenig und die eigene Granate am eigenen Panzer die Hälfte. Solange man drin sitzt, trifft einen selbst nichts, nur die Zone schadet weiter. Ab halber Kraft raucht er, unter 30 % warnt die Anzeige „Panzer schwer beschädigt“. Ist er zerstört, wird man herausgeschleudert und verliert 40 Lebenspunkte. Das Wrack brennt aus und bleibt stehen (im Training steht nach 25 Sekunden ein neuer Panzer an seinem Platz).
- **Überrollen:** Wer dem fahrenden Panzer im Weg steht, ist sofort tot.
- **Abschüsse** mit der Kanone und durch Überrollen zählen für die Abschussserien, im Killfeed steht das Panzersymbol.
- **Die KI** sieht den Panzer und schießt auf ihn: Ihre Kugeln treffen die Hülle und gehen an die Panzerung. Selbst fährt sie keinen. Im Test vom 12.12.2026 kostete ein KI-Spieler mit Gewehr den Panzer etwa 22 Trefferpunkte pro Sekunde, man selbst blieb unverletzt, und eine Granate erledigte ihn, sobald der kleine Kreis auf ihm lag.
- **Radar:** ein olivgrünes Rechteck mit einem Strich in Richtung des Rohrs, Wracks sind dunkel.
- Damit der Panzer aus der Militärbasis herauskommt, stehen die Betonsperren vor beiden Toren jetzt neben der Ausfahrt. Die Trockenmauer vor dem Westtor beginnt erst 10 m dahinter, und der Kistenstapel mit der Munitionskiste steht in der hinteren Ecke der Halle.
- **Technik:** `src/game/tank.js` (Klasse `Tanks`), Werte in `TANK`, die Granate als Typ `panzer` in `ROCKETS` und `KILLERS.panzer` (alles in `src/config.js`), das Modell aus `blender/fahrzeuge.py` (`npm run models -- panzer`), die Plätze in `MAP.tanks` (`src/world/insel.js`). Der Panzer ist ein kinematischer Körper mit zwei Quadern als Hülle (Gruppe `TANK`, Fläche `tank`). Beim Fahren prüft ein etwas kleinerer Quader ab 0,5 m über dem Boden, der sich mit der Wanne neigt, ob er an die feste Welt (`STATIC`) stößt; Höhe und Neigung kommen aus vier Strahlen nach unten. Der eigene Körper sitzt ohne Kollision in der Mitte, so finden ihn Radar, Zone und KI. `game.piloting` gilt auch im Panzer, `game.airborne` nur in Bomber und Hubschrauber. Explosionen laufen über `game.blast` (Panzer und KI), Kugeln der KI auf den Panzer als Zone `tank` (`bot.js`, `teams.js`). Nichts davon geht übers Netz.

### Leopard 2: Ketten und Umfahren (seit 22.12.2026)

Finns Wunsch vom 14.12.: „die Ketten sollen sich richtig drehen“ und „Bäume und Mauern gleich umfahren können“.

- **Ketten:** einzelne Glieder und Räder, die sich nach dem Tempo jeder Seite bewegen; beim Drehen auf der Stelle laufen sie gegeneinander.
- **Umfahren:** Bäume kippen in Fahrtrichtung um und bleiben liegen, Mauerstücke, Sandsäcke, Zäune und Heuballen fallen zusammen, Kisten und Fässer werden platt, Büsche niedergewalzt (danach verstecken sie niemanden mehr). Ein Baum bremst den Panzer kurz ab. Starke Explosionen werfen dieselben Dinge um. Vor jeder Partie steht alles wieder.
- **Seit 27.12.2026 fast alles** (Finns Wunsch: „Panzer alles umfährst“). Bis dahin blieb er an Felsbrocken, Brunnen, Treppen, Masten, Containern und Schuppen hängen. Jetzt:
  - **Felsbrocken, Brunnen, Treppen am Haus, Ruinenmauern:** zerbrechen zu Schutt. Das Wasser im Brunnen läuft aus.
  - **Funkmast, Wachturm, Torpfosten, Poller, Zäune, die Platten der Basismauer:** kippen in Fahrtrichtung um und liegen platt da. Ein Mast, der auf ein Haus fällt, bleibt darauf liegen.
  - **Schuppen, Wachhaus, Baracken, Scheune und kleine Hütten:** stürzen von der getroffenen Seite aus ein. Blech und Bretter klappen um, Mauerwerk zerfällt.
  - **Container:** schiebt der Panzer weg. Trifft er sie am Ende, drehen sie sich, und zwei hintereinander schiebt er zusammen. Kommt einer nicht weiter, weil eine Hauswand dahinter steht, wird er nach einem Augenblick platt gedrückt.
  - **Der zweite Panzer und Wracks** werden langsam weggeschoben.
- **Was stehen bleibt:** die gemauerten Wohnhäuser, Kirche, Leuchtturm, Burgturm, Bunker, Halle der Basis und die Hafengebäude. Man kann hineingehen, auf den Dächern liegt Beute, und die Wege der KI führen hindurch. An ihren Wänden dreht sich der Panzer langsam parallel und gleitet entlang, an einer Hausecke rutscht er vorbei. Rückwärts und durch Drehen kommt er immer frei. Hinaus aufs Wasser fährt er nicht.
- **Kisten:** Munitions- und Beutekisten und der Versorgungsabwurf rutschen zur Seite und lassen sich danach öffnen wie immer. Stand eine auf einem Kistenstapel oder dem Wachturm, fällt sie herunter. Vor der nächsten Partie ist alles wieder an seinem Platz.
- **Trümmer** haben keinen Körper: Spieler und KI laufen hindurch, niemand bleibt darin hängen, und Deckung geben sie nicht mehr. Wer beim Schieben vor einem Container steht, wird überrollt.
- **Explosionen:** Raketen werfen um, was sie vorher schon umgeworfen haben, dazu Torpfosten, Poller und kleine Felsen. Häuschen, Türme, Treppen und große Felsen schaffen nur Panzerkanone, Luftschlag und Bombe, einen Container nur die beiden letzten.
- **Technik:** Was fällt und wie es aussieht, steht in `src/world/breakables.js` (Raster von 8 m für die Suche), die Trümmer in `src/world/truemmer.js` (ein vorbereitetes Mesh, unsichtbar, bis das erste Ding fällt: heil kostet das keinen Zeichenaufruf). `src/game/umfahren.js` löst es aus, schiebt Container und Kisten und führt danach Wegenetz der KI (`NavGrid.neu`), Radar und Schattierung (`shadeWeg`) in kleinen Stücken nach. Bäume und Mauern stecken in wenigen großen Meshes; jedes Ding merkt sich seine Ecken darin, umfahren heißt nur, diese Ecken zu verschieben. Ein gefällter Wald kostet beim Zeichnen deshalb nicht mehr als ein stehender.

## Karten

Im Hauptmenü wählt man die Karte für das Training (und für den Hintergrund des Menüs), bei **Gegen KI** und in der Lobby jeweils extra. Hof, Lagerhalle und Hafen sind punktsymmetrisch: Der Host startet im Westen, der Gast gespiegelt im Osten. Die **Insel** ist die große Karte fürs Battle Royale (siehe dort) und nicht gespiegelt (siehe unten).

- **Hof:** sandiger Innenhof mit zwei Gassen, einem Haus mit Tunnel in der Mitte, einem Balkon und Containern. Eher weite Blicke. Auf dem Haus steht seit 02.11.2026 ein **Uhrturm** (Wunsch aus den YouTube-Kommentaren, `src/world/clocktower.js`): Die vier Zifferblätter zeigen die echte Uhrzeit des eigenen Geräts, und trifft eine Kugel die Glocke, läutet und schwingt sie (ab gut 18 m Abstand zu sehen, näher dran verdeckt das Gesims sie). Seit 02.12.2026 spielt jeder Treffer den nächsten Ton von „Jingle Bells“, den Takt gibt also, wer schießt; nach einer Pause ohne Treffer fängt das Lied von vorne an. Betreten kann man den Turm nicht, unten bleibt alles wie vorher.
- **Lagerhalle:** eine große Halle mit Hochregalen (drei Gänge pro Hälfte, mit Lücken zum Durchschlüpfen), einem Büro-Container in der Mitte, der die Sicht von Tor zu Tor versperrt, einem Gabelstapler und einem Laufsteg mit Treppe und Handlauf (in der Westhälfte an der Nordwand, gespiegelt im Osten; die Treppe ist so flach wie die im Hof, damit man nicht herunterrutscht). Gelaufen wird auf allen Treppen über eine unsichtbare Rampe, die Stufen selbst halten nur Kugeln und Granaten auf. Unter dem Laufsteg konnte man deshalb von unten in die Stufen hineinlaufen; jetzt steht am oberen Ende jeder Treppe eine unsichtbare Wand bis knapp unter die Rampe. Auch das Aufstehen nach dem Ducken prüft nur, woran man beim Laufen stößt (Wände, Decken, Rampen): Weil die Stufenkanten ein paar Zentimeter durch die Rampe ragen, blieb man geduckt auf der Treppe hängen und kam nur per Sprung wieder hoch. Das Dach hat drei offene Lichtbänder, durch die die Sonne fällt. Vor der Halle liegen die Höfe mit den Startpunkten, einem Lkw-Anhänger und einem Container, hinein geht es durch drei halb offene Rolltore pro Seite. Enger als der Hof, mehr Nahkampf. Die Bombenplätze liegen in der Halle nah an der Mitte (vom Startpunkt des Verteidigers aus nicht zu sehen, Wege etwa 28 m zu 33 m). In der Lagerhalle gibt es keinen Luftschlag (die Anzeige der Abschussserie ist dort ausgeblendet, auch die KI fordert keinen an).

- **Hafen:** groß und offen, gedacht für 3 gegen 3 und 4 gegen 4 (88 x 59 m statt 60 x 40 m). Eine Mole mit Wasser an beiden Längsseiten, an den Enden je ein Speicher aus Backstein hinter dem Startpunkt. In der Mitte die breite Kranbahn mit einem gelben Portalkran, an dem ein Container hängt, darunter ein Container und Kisten als Deckung, dazu je ein Sattelzug. Auf der einen Seite jeder Hälfte das Stapelfeld (Containerreihen mit Gassen und einem Container mit Treppe als Ausguck), auf der anderen der offene Umschlagplatz mit dem Bombenplatz, einem Gabelstapler und der Hafenmeisterei: auf ihr Dach führt eine Treppe, die Brüstung schützt geduckt. An beiden Kaikanten ein breiter Weg am Wasser mit Pollern; eine unsichtbare Wand hält einen an Land. Vor den Ausgängen der Startbereiche stehen Container, damit man nicht von Startbereich zu Startbereich schauen kann (die längsten Sichtlinien sind Diagonalen um 60 m). Damit man nicht von überall erwischt wird, sind einige Durchgänge zu: Eine Containerreihe teilt die Kranbahn längs (mit einer schmalen Lücke am Kran), die Kaiwege sind hinter dem Stapelfeld und an der Hafenmeisterei unterbrochen, die Bombenplätze haben eine Rück- und eine Seitenwand, und hinter den Startblöcken führt kein Weg mehr zum Kai. Die Wege zu den Bombenplätzen sind dadurch nicht länger geworden (Angreifer etwa 56 m, Verteidiger etwa 36 m). Granaten, die ins Wasser fallen, gehen unter, ohne zu zünden. Der Luftschlag geht hier wieder.
- **Insel** (seit 11.12.2026, Finns Wunsch: „eine große vierte Map als Battle Royale Map … mit Büschen“): eine runde Mittelmeerinsel, gut 210 m im Durchmesser (Hof und Lagerhalle 60 x 40 m, Hafen 88 x 59 m), rundherum Strand und Meer; eine unsichtbare Wand im Kreis hält einen am Strand. Nicht gespiegelt (`noMirror`), jeden Ort gibt es nur einmal: In der Mitte ein Dorf mit Platz und Brunnen, Kirche mit Glockenturm und weißen Häusern mit bunten Fensterläden, manche mit Ziegeldach, eines mit Treppe aufs Dach. Feldwege führen sternförmig zur Militärbasis im Nordosten (Mauer mit zwei Toren, Unterkünfte, Halle mit einem fahrbaren Panzer, Wachturm), zur Funkstation im Osten (Bunker, rot-weißer Funkmast), zum Leuchtturm mit Wärterhaus, zum Hafen im Süden (Kai, Lagerhalle, Container, Büro mit Dachterrasse, Steg mit Fischerboot), zum Kontrollposten im Südwesten (dort steht der zweite Panzer), zum Bauernhof mit Scheune, Heu und Feldern im Westen und zur Burgruine im Norden. Dazwischen Olivenhaine, Pinienwald, Zypressen, Felsen, Trockenmauern und gut 340 Büsche (`src/world/flora.js`: Blätter als Karten mit ausgestanzter Textur, Bäume und Felsen mit Kollision, Felsen als konvexe Hülle). Der Boden ist ein eigenes Gras (Textur `gras` aus `blender/gras_textur.py`), an Wegen, Plätzen und am Strand mit Kies gemischt; hinter der Wand fällt das Gelände unter Wasser ab. Die Häuser haben Kalkputz (Material `kalk`: nur die Helligkeit der Putztextur, die Farbe kommt pro Wand). Schatten decken nur 46 m um die Kamera ab und wandern mit (in ganzen Texeln der Schattenkarte, sonst flimmern die Kanten; feste Schatten der niedrigen Grafik werden alle 10 m neu gezeichnet). Der Nebel beginnt erst bei 80 m. Das Radar zeigt hier nur einen Ausschnitt von 80 m Breite um einen herum, dazu Büsche, Bäume und Felsen als Punkte und das Meer; beim Zielen für den Luftschlag die ganze Insel. In der Luft gibt es keine eigene Umgebung, nur Meer bis zum Horizont. Gemessen auf der Intel UHD in Full HD (11.12.2026, `leistung.mjs --map=hof,insel`): Sehr niedrig 303 Bilder pro Sekunde (Hof 335), Niedrig 80 (Hof 142), Mittel 29 (Hof 35). Das Wegenetz der KI für die ganze Insel ist in 0,15 s gerechnet.
    - **Dächer, Häuser und Büsche** (seit 14.12.2026, Finn: „Die Häuser sehen noch komisch aus. Es ist das Dach nicht vollständig bei ganz vielen“, „manche Sachen fliegen nur in der Luft“, „Die Büsche … sehen noch ein bisschen komisch aus“):
        - **Satteldächer** haben jetzt Dicke: Traufkante, Ortgang an den Giebelseiten, eine helle Untersicht unter dem Überstand und Firstziegel. Der **Giebel** ist verputzte Wand in der Farbe des Hauses in der Ebene der Hauswand. Vorher saß dort ein dunkles Ziegeldreieck an der Dachkante, und von schräg unten sah man nur einen dünnen Strich.
        - Drei Häuser im Dorf haben ein **Walmdach** (vier Dachflächen). Die Unterkünfte der Militärbasis, die Lagerhalle am Hafen und die Blechschuppen haben flache **Blechdächer** mit Wellblech.
        - **Flachdächer** haben eine 50 cm hohe **Brüstung** mit heller Abdeckung. Manche tragen einen Kamin und einen **Sonnenkollektor** mit weißem Speicher für warmes Wasser, wie auf griechischen Inseln. Auf den beiden begehbaren Dächern (Dorf und Hafenbüro) hat die Brüstung oben an der Treppe einen Durchgang. Der Bergfried der Burgruine hat **Zinnen**.
        - Verputzte Außenwände haben unten einen dunkleren **Sockel**, Fenster und Türen der Wohnhäuser einen hellen **Rahmen**.
        - Alle Dächer zusammen sind drei Zeichenaufrufe (Ziegel, Putz, Blech), Brüstungen, Sockel und Rahmen gehen in die vorhandenen Meshes der Karte (`buildRoofs`, `parapet`, `crenel`, `chimney`, `solar` in `src/world/insel.js`).
        - **Schwebendes:** Ein Prüfer (Testskript, das jeden Kasten und jedes Requisit über eine Kette sich berührender Teile mit dem Boden verbinden muss und unter jeder Kiste nach einer Unterlage sucht) fand auf der Insel alle zehn Munitionskisten 26 bis 35 cm über ihren Holz- und Militärkisten. Die Holzkiste ist nur 45 cm hoch, die Militärkiste 30 cm. Eine Munitionskiste steckte in einer anderen Kiste, eine Militärkiste schwebte über zweien. Jetzt steht alles auf. In der Lagerhalle hingen die 32 Deckenlampen ohne Aufhängung 1,7 m unter dem Dach, jetzt hängen sie an Stangen. Hof und Hafen waren sauber.
        - **Büsche** bestehen jetzt aus mehreren Ballen (rund: einer unten, drei rundherum, einer oben; Hecke: fünf nebeneinander; hoch: drei übereinander und einer seitlich) mit kleineren Blattkarten und drei bis vier Stämmchen darunter. Vier von zehn sind graugrün (wie Mastix und Zistrose), die anderen sattgrün. Vorher war jeder Busch eine glatte Ellipse und wirkte wie ein grüner Ball. Für die Sicht der KI zählen sie wie bisher als Kugeln.
        - **Kosten:** Die Büsche haben 102.000 statt 77.000 Eckpunkte. Auf der Intel UHD in Full HD (Niedrig) braucht die Grafikkarte für ein Bild 9,6 statt 9,3 ms.

Die Karte wird beim Wechsel komplett neu aufgebaut (Wände, Kollision, Bombenplätze, Schatten). Das Wegenetz der KI rechnet sich für jede Karte einmal selbst aus (auch auf dem großen Hafen in einem Bruchteil einer Sekunde). Wege sucht A* mit leicht überschätzter Restentfernung (Faktor 1,5): auf dem Hafen im Schnitt 4-mal so schnell wie die genaue Suche (0,3 statt 1,4 ms, lange Wege quer über die Karte vorher bis 10 ms am Stück), und nach dem Glätten sind die Wege gleich lang.

## Waffen-Modi

- **Alle Waffen:** wie gewohnt.
- **Nur Pistolen:** Kaufen kann man nur Natter und Kobra, dazu Granaten und Weste. Gewehre und Maschinenpistolen sind im Kaufmenü gesperrt.
- **Scharfschützen:** Jede Runde gibt es einen Adler geschenkt, dazu nur Pistolen, Granaten und Weste.

Die KI hält sich an denselben Modus (bei „Nur Pistolen“ kauft sie öfter die Kobra).

## Charakter: Ausrüstung, Skins und Aufgaben

Der Menüpunkt **Charakter** (bis 02.12.2026 „Skins & Aufgaben“) hat drei Reiter. Rechts im Bild dreht sich immer, was man gerade anklickt. Den Skin der Figur sieht man auch im Hauptmenü: Dort steht sie groß in der Mitte, ein Klick auf sie führt ebenfalls hierher.

- **Ausrüstung:** zwei **Pistolen** fürs Kaufmenü (aus Natter, Kobra und Hornisse; die Natter hat man jede Runde ohnehin, eine Pistole außerhalb der Ausrüstung lässt sich nicht kaufen), eine **Abschussserie** (siehe Abschussserien) und das **Aussehen** von Figur und Messer. Darunter stehen die Skins zu dem, was man zuletzt angeklickt hat, zum direkten Anlegen. Die Ausrüstung wird in den Einstellungen gespeichert, mit Konto auch auf dem Server.
- **Skins** und **Alle Aufgaben** wie bisher (siehe unten).

Unter **Skins** stehen links die Waffen (Natter, Kobra, Hornisse, Falke, Keiler, Wolf, Luchs, Adler), das Messer und die eigene Figur, daneben ihre Skins. Rechts im Bild dreht sich die Waffe (oder der Soldat) mit dem Skin, zur Vorschau auch mit gesperrten Skins (einfach mit der Maus darüberfahren). Ein Klick auf einen freigeschalteten Skin legt ihn an. Gesperrte Skins zeigen ihre Aufgabe mit Fortschrittsbalken. Der zweite Reiter **Alle Aufgaben** listet alles, offene zuerst.

| Waffe | Skins (Aufgabe) |
|---|---|
| Natter | Wüstentarn (5 Abschüsse), Kirschrot (3 Kopfschüsse), Neon (25 Abschüsse) |
| Kobra | Nachttarn (5 Abschüsse), Gold (5 Kopfschüsse), Lava (eine Partie „Nur Pistolen“ gewinnen) |
| Hornisse | Wüstentarn (8 Abschüsse), Nachttarn (5 Kopfschüsse), Neon (3 feindliche Spähdrohnen abschießen) |
| Falke | Waldtarn (10), Ozeanblau (5 Kopfschüsse), Galaxie (40) |
| Keiler | Waldtarn (5), Kupfer (15), Lava (40) |
| Wolf | Arktis (10), Gold (10 Kopfschüsse), Regenbogen (50) |
| Luchs | Nachttarn (10), Chrom (8 Kopfschüsse), Neon (40) |
| Adler | Arktis (3), Kupfer (15), Galaxie (eine Partie „Scharfschützen“ gewinnen) |
| Messer | Gold (3 Messer-Abschüsse), Galaxie (10), Regenbogen (die KI auf „Schwer“ besiegen) |
| Spieler | Wüstentarn (3 Siege), Waldtarn (5 Bomben legen), Nachttarn (3 Bomben entschärfen), Arktis (100 Klappziele im Training), Kupfer (3 Luftschlag-Abschüsse), Galaxie (3 Online-Siege), Strahlung (eine Atombombe zünden), Gold (goldene Banane) |

Die Aufgabe „25 Abschüsse mit Pistolen“ schaltet keinen Skin frei, sondern die Waffe **Hornisse** (früher gemachte Abschüsse mit Natter und Kobra zählen mit).

- **Zählen:** Abschüsse und Kopfschüsse zählen im Mehrspieler (auch gegen KI-Spieler) und gegen die KI. Ein Kopfschuss ist hier ein Abschuss mit Kopftreffer. Siege zählen nicht, wenn der Gegner einfach geht.
- **Live im Spiel:** Links oben steht die nächste Aufgabe zur Waffe in der Hand mit Fortschritt (im Training die Klappziele). Tut sich etwas, leuchtet sie kurz auf. Wird ein Skin frei, erscheint oben eine Einblendung mit Regenbogen-Rahmen. Steht der Platz noch auf „Standard“, trägt man den neuen Skin sofort. Die Auswertung am Ende listet alle neuen Skins der Partie.
- **Aussehen:** Tarnmuster (Wüste, Wald, Arktis und Nacht, die letzten beiden eckig wie Digitaltarn), Metall (Gold, Chrom, Kupfer), Lack (Kirschrot, Ozeanblau) und bewegte Muster: **Regenbogen** (Farben wandern über die Waffe), **Lava** (dunkles Gestein mit glühenden, fließenden Rissen), **Neon** (schwarz mit pulsierenden türkisen und pinken Linien) und **Galaxie** (tiefblaue Nebel mit funkelnden Sternen). Alles rechnet der Shader aus der Lage im Modell aus, ohne Texturen (`src/weapons/finishes.js`). Kleine Teile wie Visier, Lauf und Gummigriffe bleiben original.
- **Spieler-Skins** färben die Uniform der eigenen Figur und die Ärmel in der Ego-Ansicht. Mit Spieler-Skin zeigt der Helm kräftig die Teamfarbe (Rot oder Blau).
- **Die anderen sehen sie:** Im Mehrspieler schickt die Lobby die eigenen Skins mit. Gegner und Mitspieler sehen Waffen, Messer und Uniform so, wie man sie trägt, auch in der Kill-Cam und beim Zuschauen.
- Gespeichert wird im Browser: der Fortschritt unter `feuer-frei-aufgaben`, die getragenen Skins in den Einstellungen. Wer das Regenbogen-Messer schon vor den Aufgaben geschenkt bekommen hatte, behält es. Mit einem Konto (nächster Abschnitt) zusätzlich auf dem Server.

## Kisten

Unter **Kisten** im Hauptmenü gibt es Skins, die es nur dort gibt, dazu die Atombombe und die Waffe Hornisse zum Freischalten. Eine Kiste kostet 250 **Marken** (Erkennungsmarken, bis 27.12.2026 hießen sie Münzen); die verdient man beim Spielen. Echtes Geld gibt es nirgends.

- **Marken:** Abschuss 10, Kopfschuss zusätzlich 5, Bombe legen oder entschärfen 15, feindliche Spähdrohne abschießen 15, Atombombe 250, Sieg 100, goldene Banane 100.000. Training gibt nichts. Abschüsse und Siege zählen je nach Gegner (`COIN_RATE`): KI Anfänger ×0,5, Leicht ×1, Mittel ×1,5, Schwer ×2,5, Menschen ×2 (im Team-Spiel je ausgeschaltetem Gegner; der Sieg zählt als Mensch, wenn im anderen Team einer mitgespielt hat). Der Bildschirm „Gegen KI“ zeigt die Marken zur gewählten Stärke. Jeder startet mit 250 (eine Kiste geschenkt). Die Auswertung nach der Partie zeigt die verdienten Marken. Im Hauptmenü steht der Stand oben rechts, dort fliegen die Marken der letzten Partie hinein (`src/ui/muenzen.js`); neben „Kisten“ hängt eine Marke, sobald es für eine Kiste reicht. Im Code heißt die Währung weiter `coins`, damit kein Spielstand verloren geht. Das Zeichen sind zwei Bilder in `public/assets/ui`: `marke.svg` und für kleine Schrift `marke-klein.svg`. Ein anderes Zeichen heißt nur, diese beiden zu tauschen.
- **Geschenk fürs Konto:** Wer ein Konto hat, bekommt 1.000 Marken dazu (`CASE.account`). Sie werden nirgends gespeichert, sondern zählen mit, solange man angemeldet ist: so gibt es sie pro Konto genau einmal, auf jedem Gerät. Im Kisten-Bildschirm wirbt ein Knopf dafür, solange man nicht angemeldet ist. Nach dem Abmelden gibt es auf dem Gerät kein Startguthaben mehr (`feuer-frei-kein-startgeld`), sonst ließe sich damit immer wieder eine Kiste gratis öffnen.
- **Geschenke für einzelne Konten:** `ACCOUNT_GIFTS` in `cosmetics.js` (Name klein geschrieben), zählt wie das Konto-Geschenk nur angemeldet mit. Eingetragen ist Finns eigenes Konto mit 1.000.000.
- **Inhalt:** 55 Skins, die Atombombe und eine Waffe in fünf Stufen. Die Chancen stehen offen im Bildschirm: **Selten** 50 % (Minze, Violett, Signalorange, Pink, Mattschwarz, Titan), **Episch** 26 % (Stadttarn, Bonbon, Smaragd, Rubin, Karbon, Zebra, Tiger), **Spezial** 12 % (Hornisse oder Atombombe, gewichtet 60 : 40), **Legendär** 10 % (Plasma, Giftgrün, Blutmond: bewegte Energie), **Jackpot** 2 %.
- **Spezial:** Hornisse und Atombombe bleiben für immer (seit 11.12.2026 auch die Atombombe, vorher gab es dort Serien als Gutschein für einen Einsatz). Was man schon hat, kommt nicht noch einmal; hat man beide, gibt es 150 Marken.
- **Jackpot:** ein **Diamant**-Skin (funkelnde Facetten), den man noch nicht hat, und 1.000 Marken dazu. Hat man alle zehn, gibt es 2.500 Marken.
- **Doppelte** geben Marken zurück: 50, 100, 150 oder 250 je nach Stufe.
- **Öffnen:** Eine Rolle mit Karten läuft durch und bleibt auf dem Gewinn stehen (Klick überspringt). Gewürfelt und gespeichert wird schon beim Klick auf „Kiste öffnen“, die Rolle zeigt nur das Ergebnis. Danach dreht sich der Skin rechts im Bild, „Ausrüsten“ legt ihn an.
- **Technik:** Werte in `CASE`, `TIERS`, `CASE_SKINS` und `COIN_FOR` in `src/game/cosmetics.js`, Bildschirm in `src/ui/kisten.js`. Gespeichert wird im Fortschritt (`feuer-frei-aufgaben`): Zähler `m:plus` (verdient), `m:minus` (ausgegeben), `kisten` (geöffnet) und die Skins als `k:<waffe>:<skin>` in `done`. Die freigeschaltete Atombombe steht als `s:atombombe` in `done` (ein alter Gutschein-Zähler `g:atombombe` zählt ebenfalls als freigeschaltet), die Waffe als `w:hornisse`. Das Konto führt das ohne Änderung an der Datenbank zusammen. In der Waffenkammer stehen Kisten-Skins mit „Nur aus Kisten“ und ihrer Stufe.

## Tagesaufgaben

Seit 23.12.2026. Jeden Tag gibt es drei neue Aufgaben, eine leichte (60 Marken), eine mittlere (80) und eine schwere (110), zusammen genau eine Kiste. Sie stehen im Hauptmenü oben rechts, im Spiel kurz links oben, und geschafft kommen die Marken sofort dazu.

- Alle haben am selben Tag dieselben drei: Das Datum legt sie fest, ein Server ist nicht nötig. Zwei Aufgaben zum selben Zähler gibt es nie am selben Tag.
- Der Stand liegt in drei Zählern des Fortschritts (`tag:0` bis `tag:2` = Tagesnummer × 1000 + geschafft). Er wächst nur, darum führt das Konto ihn wie jeden Zähler zusammen (der größere gilt), ohne Änderung an der Datenbank.
- **Technik:** `src/game/tagesaufgaben.js` (Listen, Auswahl, Zählen), eingehängt in `count()` in `cosmetics.js`. Eine neue Aufgabe braucht nur eine Zeile dort und ihren englischen Text in `i18n.js`.

## Konto

Mit Benutzername und Passwort (ohne E-Mail) lassen sich Aufgaben-Fortschritt, getragene Skins und die Notizen vom Notizblock auf jedem Gerät nutzen. Der Konto-Knopf oben rechts im Hauptmenü erscheint erst, wenn die Datenbank eingerichtet ist.

- **Anlegen und Anmelden:** Name mit 3 bis 20 Zeichen (Buchstaben auch mit Umlauten, Ziffern, Punkt, Strich, Unterstrich; Groß- und Kleinschreibung zählt nicht, grobe Namen filtert `rude()` aus `src/names.js`), Passwort mit 6 bis 72 Zeichen. Was schon auf dem Gerät ist, kommt beim Anlegen ins Konto. Ein vergessenes Passwort lässt sich nicht zurücksetzen (es gibt keine E-Mail).
- **Abgleich:** Notizen werden 2 Sekunden nach dem letzten Tippen gespeichert, Skins sofort, der Fortschritt gesammelt höchstens alle 10 Sekunden; beim Verlassen der Seite geht Ausstehendes noch mit. Geholt wird beim Start, beim Öffnen von Konto und Notizblock und wenn der Tab wieder sichtbar wird (höchstens alle 10 Sekunden). Der Server führt beide Stände zusammen: Zähler jeweils der größere Wert, geschaffte Aufgaben alle, Skins und Notizen die neuere Fassung. Eigene Änderungen zählen immer als neuer als alles, was das Gerät schon gesehen hat (auch wenn die Uhr eines anderen Geräts vorgeht), und eine Antwort vom Server überschreibt nie, was gerade getippt wurde.
- **Abmelden** nimmt Fortschritt, Skins und Notizen vom Gerät (wichtig auf geteilten Rechnern), im Konto bleiben sie. **Passwort ändern** meldet alle anderen Geräte ab. **Konto löschen** entfernt alles auf dem Server (Passwort zur Bestätigung).
- **Sicherheit:** Passwörter liegen nur als bcrypt-Hash vor (pgcrypto, Kosten 10), der Anmelde-Schlüssel des Geräts (32 Zufallsbytes) nur als SHA-256 und läuft nach 180 Tagen ohne Nutzung ab, höchstens 20 Geräte je Konto. Nach 10 falschen Passwörtern ist das Konto 10 Minuten gesperrt. Die Tabellen `ff_konto` und `ff_sitzung` sind für die Webseite gesperrt (Row Level Security ohne Regeln), alles läuft über Funktionen (`security definer`), die Eingaben prüfen (Form, höchstens 200.000 Zeichen).
- **Einrichten:** `supabase/konto.sql` einmal im SQL-Editor des Supabase-Projekts ausführen (dasselbe Projekt wie Mitbringliste und Petri Heil, nochmal ausführen schadet nicht). Testen ohne Server: `npm i --no-save @electric-sql/pglite` und `node supabase/konto.test.mjs` (Postgres im Speicher, 52 Prüfungen). Der Code im Spiel steht in `src/net/konto.js`, die Anbindung (Notizen, Skins, Bildschirm) in `src/main.js`.

## Gegen KI

**Gegen KI** im Hauptmenü: Schwierigkeit, Modus (Kampf oder Bombe), Karte, Waffen-Modus, Leben und Rundensiege wählen, dann **Los geht’s**. Die Einstellungen merkt sich das Spiel.

Die KI spielt nach denselben Regeln wie ein Freund im 1 gegen 1 (sie ist dabei der Gast im Osten):

- Sie kauft in der Kaufzeit mit ihrem eigenen Geld (Gewehr, MP oder Schrotflinte, Weste, mit viel Geld auch Helm) und verliert ihre Waffen, wenn sie am Rundenende tot ist.
- Sie läuft über ein Wegenetz um Wände und Kisten herum und nimmt jede Runde einen anderen Weg (Gassen oben und unten, Tunnel, am Gebäude vorbei).
- Sie sieht nur, was in ihrem Blickfeld und nicht hinter Wänden oder im Rauch liegt, hört rennende Schritte und Schüsse und dreht sich um, wenn sie getroffen wird. Blendgranaten blenden auch sie.
- Sie zielt mit Reaktionszeit und Zielfehler, schießt Feuerstöße, lädt nach, wechselt im Notfall zur Pistole und setzt nach 2 bzw. 3 Abschüssen in Folge (wie man selbst) Spähdrohne und Luftschlag ein. Aus einem feindlichen Luftschlag läuft sie erst heraus, wenn es neben ihr einschlägt (vorher weiß sie nicht, wohin er geht), aus dem Feuer und von der Bombe kurz vor der Explosion läuft sie weg.
- Auf feindliche Spähdrohnen (bis 45 m) und Bomber (bis 760 m) schießt sie auch, mit derselben Waffe, demselben Zielfehler und echten Treffern am Modell. Anfänger lassen es, Leicht macht es selten und spät, Schwer oft. Auf eine Drohne schießt sie höchstens 3 Sekunden am Stück. Gemessen am 01.12.2026 mit vier KI-Spielern, die Gewehre und nichts anderes zu tun hatten, Bomber mit Vollgas geradeaus: auf Leicht 0 von 8 abgeschossen, auf Mittel 0 von 18 (meist 80 bis 310 von 420 Trefferpunkten übrig), auf Schwer 3 von 10. Drohnen schafften auf Mittel meist 2 bis 5 von 8 Suchläufen.
- Im Kampf-Modus zieht sie sich nach einem Abschuss ein paar Sekunden zurück und sucht dich nicht direkt an deinem Startpunkt. Hat sie dich 45 Sekunden lang weder gesehen noch gehört, sucht sie überall und genauer (seit 24.12.2026, vorher konnte eine Partie minutenlang stehen, wenn man sich am Start nicht bewegte). Solange du Spawn-Schutz hast, schießt sie nicht (außer auf Leicht).
- Im Bombenmodus legt sie die Bombe auf deinem Platz und bewacht sie, oder sie hält ihren eigenen Platz und entschärft deine Bombe.

| Stufe | Reaktion | Zielfehler | Besonderheiten |
|---|---|---|---|
| Anfänger | 1,15 s | sehr groß | schießt zögerlich, kauft keine Gewehre, keine Luftschläge, läuft etwas langsamer |
| Leicht | 0,75 s | groß | läuft beim Schießen herum, selten Kopfschüsse |
| Mittel | 0,4 s | mittel | geht zwischen den Feuerstößen zur Seite, lädt oft in Deckung nach, hört Schritte weiter |
| Schwer | 0,25 s | klein | bewegt sich wie ein geübter Spieler, dreht sich schnell, öfter Kopfschüsse, duckt sich bei langen Salven |

**Zielen und Bewegen wie ein Mensch** (seit 26.12.2026, Finns Wunsch: Die KI habe nur sehr gutes Aim und bewege sich dafür schlecht; sie soll nicht besser werden, sondern realistischer):

- **Zielen** (`_aimError`, `_track` in `src/ai/bot.js`): Nach dem ersten Blick zielt sie unruhig und wird erst nach und nach ruhig (`settle`). Läuft man gleichmäßig, hält sie mit; wechselt man die Richtung, merkt sie es erst nach `lag` Sekunden und zielt so lange daneben. Jeder Schuss wirft sie ein Stück aus dem Ziel (`kick`), die letzten Grad schwenkt sie ein, statt sofort draufzuspringen (`ease`).
- **Bewegen** (`_fightMove`, ab Mittel, Stärke `move`): Früher blieb sie beim Schießen einfach stehen und lud mitten im Freien nach. Jetzt geht sie nach dem Feuerstoß einen Schritt zur Seite und stoppt mit der Gegentaste, schießt unter 9 m im Laufen, sucht zum Nachladen und mit wenig Leben eine Stelle, die der Gegner nicht sieht (`_coverSpot`), und lauert danach manchmal oder kommt von der Seite (`_afterContact`). Dabei hat sie das Visier dort, wo der Gegner zuletzt war.
- **Gleich stark geblieben:** Alte und neue KI traten auf Schwer in Hof, Halle und Hafen Hunderte Runden mit gleichen Waffen gegeneinander an, die neue gewann 42 bis 52 %; auf Mittel im Hof waren es 47 %, auf Leicht und Anfänger (Hof und Hafen) 51 bis 56 %. Im Kampf bewegt sie sich mit 2,6 statt 1,9 m/s. Bis sie ein Ziel trifft, das wie ein Mensch hin und her ausweicht, braucht sie rund ein Viertel länger.

Auf dem Handy spielt die KI in jeder Stufe schwächer, weil Zielen mit dem Finger schwerer ist: 0,3 s längere Reaktion, anderthalbfacher Zielfehler, langsameres Drehen und Schießen, halb so oft Luftschläge. Ohne gespeicherte Wahl beginnt man dort bei den Anfängern, am PC auf **Leicht** (auch die KI-Spieler in der Lobby).

**Fair bleiben** (nach einer Rückmeldung auf Reddit, 29.09.2026): Die KI trifft einen Menschen über dieselbe Körperbreite (50 cm), die man selbst bei ihr treffen muss (vorher 64 cm). Sie ahnt zwar ungefähr, wo man steckt, damit sie nicht ewig sucht, schaut aber beim Suchen und beim Bombelegen nur auf eine vermutete Stelle und nicht mehr durch Wände genau auf einen.

**Überraschung:** Wer die KI auf **Schwer** besiegt, bekommt die **Regenbogen-Klinge** fürs Messer (siehe Skins und Aufgaben).

Gegen die KI hält die Pause das Spiel wirklich an. Technisch hängt die KI wie ein zweiter Spieler am Duell: Sie schickt und bekommt dieselben Nachrichten wie ein Gast, nur ohne Netz (`src/ai/`).

## Battle Royale

Seit 12.12.2026 (Finns Wunsch: „eine große vierte Map als Battle Royale Map“, mit Büschen, und die Abschussserien soll man „auf jeden Fall auch bekommen können“). Im Hauptmenü auf **Battle Royale**, die Zahl der KI-Gegner (5, 9 oder 14) und die Schwierigkeit wählen, dann **Los geht’s**. Die Einstellungen merkt sich das Spiel.

- **Jeder gegen jeden** auf der **Insel**, alle mit einem Leben. Alle kommen mit dem Flugzeug und springen ab (siehe Absprung), nach 6 Sekunden Countdown geht es los. Die Plätze der KI liegen über die ganze Insel verteilt, möglichst weit auseinander.
- **Absprung** (seit 13.12.2026, Finns Wunsch: „Man soll mit dem Flugzeug reinkommen und dann so abspringen können“, nach einem echten Vorbild): Alle sitzen am Anfang in einer **C-130 Hercules**, dem Transportflugzeug, aus dem auch echte Fallschirmjäger springen (Modell nach den echten Maßen: 29,8 m lang, 40,4 m Spannweite, vier Propeller mit 4,1 m Durchmesser, hinten die offene Laderampe). Sie fliegt in 300 m Höhe mit 180 km/h auf einer zufälligen Linie über die Insel (höchstens 35 m neben der Mitte). Man sieht sie von außen und kreist mit der Maus um sie herum, auf dem Radar ist die Flugbahn gestrichelt. Während des Countdowns leuchtet an der Rampe **rotes Licht** (springen geht noch nicht), danach **grünes Licht**: Mit der **Leertaste** (am Handy dem Sprung-Knopf) springt man ab, spätestens 280 m hinter der Inselmitte wird man hinausgeschickt („Raus mit dir!“). Im **Freifall** liegt man in Bauchlage, die Maus bestimmt die Blickrichtung, **W** gleitet vorwärts (bis 54 km/h; wer dabei steil nach unten schaut, stürzt mit bis zu 180 km/h), **S** bremst, **A** und **D** gehen seitwärts. Unter 180 m über dem Boden zieht die Leertaste den **Fallschirm** (ein Flächenfallschirm wie der MC-4 der US-Armee: 9 Zellen, 8,4 m breit), bei 55 m geht er von selbst auf. Am Schirm sinkt man mit 6 m/s und gleitet mit 29 km/h in Blickrichtung (mit W schneller und steiler, mit S langsamer), er dreht sich höchstens 70 Grad pro Sekunde. Gelandet wird, wo man aufkommt, auch auf Dächern; wer zu weit hinaus will, den treibt der Wind zurück auf die Insel. In der Luft schießt niemand und niemand wird getroffen. Die **KI** springt dort ab, wo die Flugbahn ihrem Platz am nächsten kommt, gleitet hin und landet darauf (liegt er unter einem Dach, daneben). Die anderen sehen sie in Bauchlage und am Schirm. **Die Zone wartet**, bis alle unten sind (höchstens eine Minute). Dazu gibt es Klänge: das Brummen der vier Turboprops (68 Schläge pro Sekunde wie beim echten T56-Triebwerk) mit dem Heulen der Turbinen, einen Windstoß beim Absprung, Fahrtwind, der mit dem Tempo lauter wird, und das Rascheln und den Ruck beim Öffnen des Schirms. Technisch: `src/game/drop.js` und `DROP` in `src/config.js`, die Modelle `transport` und `chute` in `blender/fluggeraet.py`. Vom eigenen Schirm sieht man nur die Kappe: Die Leinen laufen zu den eigenen Schultern, also fast in die Kamera hinein, und sahen aus der Ich-Sicht wie dicke Stacheln aus.
  - **Neu gebaut am 26.12.2026** (Finns Wunsch: so realistisch wie die F-22): eigenes Modell in `blender/hercules.py` mit gemaltem Bildblatt (`hercules_textur.py`): Blechstöße, Nieten, Wartungsklappen, Abgasspuren, Warnstreifen am Propeller, erfundene Kennung ohne echte Einheit. Triebwerke mit Lufteinlauf und vierblättrigem Propeller, Laderaum mit Spanten, Rollenboden und roten Gurtsitzen, Rampe und oberes Tor offen. 20.000 statt 8.400 Dreiecke, weiter 11 Zeichenaufrufe.
  - **Genauer nach der C-130H** (seit 14.12.2026, Finn: Das Flugzeug sehe noch ein bisschen komisch aus): Vorher war die Nase ein glattes Ei mit kleinen Fenstern, der Lack fast schwarz und metallisch. Die Fahrwerkskästen hingen wie Torpedos unter dem Rumpf, und die Tragfläche lag ohne Übergang auf dem Dach.
    - **Nase:** wie beim Original eine steile, gerahmte Frontscheibe über einer abgesetzten, dunkler grauen Radarnase. Dazu je zwei Seitenfenster, zwei Dachfenster und unten an der Nase je ein Fenster für die Sicht nach unten.
    - **Rumpf:** matter grauer Lack, ein flacher Buckel über dem Flügelansatz und eingeformte Fahrwerkskästen. Die Fugen der Einstiegstür vorne links und der beiden Springertüren sind zu sehen.
    - **Triebwerke und Tanks:** Die Gondeln der Allison-T56-Triebwerke tragen den Spinner oben und den großen Lufteinlass darunter. Dazu kommen die beiden Zusatztanks der H-Version zwischen den Triebwerken (je 5.150 Liter).
    - **Kamera:** Sie startet näher (44 statt 50 m) und mehr von der Seite (54° neben der Längsachse statt 34°). Sie steht immer auf der Seite, auf die die Sonne scheint, denn von der Schattenseite sah das Flugzeug fast schwarz aus.
    - **Technik:** Der Rumpf besteht aus senkrechten Querschnitten (`fuse_loft`). So liegen Scheiben, Rahmen und Fugen genau auf der Haut (`skin_patch`, `skin_line`, `door_seam`). Im Spiel ist alles weiterhin ein Zeichenaufruf, das Modell hat 265 KB.
  - **Test vom 13.12.2026** (9 KI-Spieler auf Schwer, PC und Handy): Die Leertaste bei rotem Licht gab nur einen Hinweis, bei grünem Licht ging es raus. Der Sturzflug erreichte 47 m/s, der Schirm bremste in 1,8 Sekunden auf 6 m/s, eine Drehung um 90 Grad dauerte gut eine Sekunde. Alle 9 KI-Spieler landeten nach 24 bis 33 Sekunden höchstens 0,4 m neben ihrem Platz, so lange stand die Zone still. Wer nicht sprang, wurde nach 10,5 Sekunden hinausgeschickt, der Schirm ging bei 52 m von selbst auf. Ein Wechsel ins Hauptmenü oder ein Neustart mitten im Absprung lief ohne Fehler.
- **Nichts zu kaufen:** Man startet mit Messer und Natter, Geld und Kaufmenü gibt es nicht. Auf der Insel stehen 47 olivgrüne **Beutekisten** mit weißem Stern, in jedem Haus eine und viele draußen, ein paar auch oben auf Plattformen. Steht man davor, hebt sich der Deckel einen Spalt und es leuchtet golden heraus; mit **E** (am Handy der Knopf „Kiste“) geht sie auf. Darin ist immer eine Hauptwaffe (meist Falke, Wolf oder Keiler, seltener Luchs und Adler, ganz selten Nashorn oder Habicht), oft eine Pistole, eine Weste (manchmal mit Helm), eine oder zwei Granaten, meist ein Verbandpäckchen oder Erste-Hilfe-Set, oft eine oder zwei Schutzplatten und immer eine Munitionsdose. Seit 14.12.2026 fliegt das alles beim Öffnen in einem Bogen vor die Kiste, zu einem hin, und man hebt es einzeln auf (siehe Beute am Boden). Vorher nahm man automatisch, was besser war. Geöffnete Kisten bleiben offen. Über jeder geschlossenen Kiste schwebt ein goldener Stern (bis 70 m zu sehen), auf dem Radar ist sie ein goldenes Kästchen. Der goldene Ring um die Kiste ist seit 14.12.2026 auch in Häusern zu sehen: Er lag unter dem 2,5 cm dicken Fußboden.
- **Beute am Boden** (seit 14.12.2026, Finns Wunsch: „Die Waffen sollen außerdem beim Battle Royale aus den Kisten nur rausdroppen, und die anderen Sachen auch. Man kann sie sich nur rausnehmen“, mehr wie in Warzone und Fortnite): Was aus einer Kiste fliegt und was ein besiegter KI-Spieler fallen lässt (seine Hauptwaffe, die Pistole nur, wenn er sonst nichts hat, seine Weste mit oder ohne Helm, oft einen Verband oder eine Schutzplatte und eine Munitionsdose), liegt einzeln am Boden: das echte Modell auf der Seite, darunter ein Leuchtring in der Farbe seiner Seltenheit. Ab Selten steigt dazu ein Lichtstrahl auf, den man bis 240 m weit sieht. Die Seltenheit richtet sich grob nach dem Preis: **Gewöhnlich** grau (Natter, Rauchgranate, Munition, Verbandpäckchen), **Ungewöhnlich** grün (Hornisse, Kobra, Blend- und Splittergranate, Weste, Schutzplatte), **Selten** blau (Falke, Keiler, Brandgranate, Weste mit Helm, Erste-Hilfe-Set), **Episch** lila (Wolf, Luchs, Habicht) und **Legendär** gold (Adler, Nashorn). Man hebt auf, worauf man schaut (bis 2,2 m entfernt), mit **E**, am Handy mit dem Knopf „Aufheben“. Unter dem Fadenkreuz steht vorher, was passiert, mit der Seltenheit in ihrer Farbe davor: „Luchs aufheben“, „Luchs gegen Nashorn tauschen“, „Munition aus Wolf nehmen“ oder „Schutzweste anziehen“. Die Munitionsdose (nach dem Vorbild der olivgrünen M2A1) füllt den Vorrat aller Waffen. Dieselbe Waffe noch einmal gibt nur ihre Munition ab. Westen zieht man sofort an. Steht man an einer geschlossenen Kiste, öffnet E zuerst sie. Wände halten die Beute auf: Ist eine im Weg, fliegt sie in eine freie Richtung daneben. Liegen mehr als 160 Stücke auf der Insel, verschwinden die ältesten. Die KI hebt nichts vom Boden auf, sie nimmt den Inhalt ihrer Kisten wie bisher direkt (`openBy` in `loot.js`).
- **Fünf Plätze** (seit 14.12.2026, Finns Wunsch: „beim Battle Royale soll man einfach insgesamt nur fünf Sachen mitnehmen können, egal was“): Im Battle Royale hat die Waffenleiste fünf freie Plätze auf den Tasten 1 bis 5 für alles (Gewehre, Pistolen, Werfer, Granaten, Heilitems), dazu immer das Messer auf der 6. Man startet mit der Natter auf Platz 1. Aufgehobenes kommt auf den ersten freien Platz. Wie in Fortnite bleibt in der Hand, was man hält. Nur mit dem Messer in der Hand, oder wenn ein Gewehr oder Werfer kommt, während man die Pistole hält, hat man das Neue gleich in der Hand. Sind alle fünf voll, tauscht E gegen das, was man in der Hand hält, und das alte fällt vor einem auf den Boden. Mit dem Messer in der Hand geht das nicht („alle Plätze voll, zum Tauschen etwas in die Hand nehmen“). Gleiche Granaten stapeln sich bis 3 auf einem Platz (Heilitems siehe unten), die Zahl steht oben rechts im Platz und als „×3“ in der Munitionsanzeige. Nach einem Wurf liegt gleich die nächste in der Hand. Jeder Platz ist von unten in der Farbe seiner Seltenheit getönt und hat unten eine farbige Leiste. In den anderen Modi bleiben die festen Plätze wie in CS.
- **Heilitems und Schutzplatten** (seit 14.12.2026, Finns Wunsch: „Außerdem muss es dann auch Heal Items geben“, nach echten Vorbildern): Sie liegen auf den fünf Plätzen wie Waffen. Man nimmt sie in die Hand und hält die linke Maustaste (am Handy den Feuerknopf), bis der Balken unten voll ist. Loslassen oder Wechseln bricht ab, dann ist nichts verbraucht. Währenddessen geht man langsamer (55 %) und kann nicht sprinten. Danach liegt das nächste vom Stapel in der Hand, sonst wieder die Waffe.
    - **Verbandpäckchen** (vakuumverpackte Notfallbandage wie das Verbandpäckchen der Bundeswehr, olivgrüne Folie): +25 Lebenspunkte, aber höchstens bis 75, dauert 3 Sekunden, bis 5 auf einem Platz, Gewöhnlich.
    - **Erste-Hilfe-Set** (Tasche wie das IFAK der US-Armee mit roter Schnellzieh-Lasche): wieder volle 100 Lebenspunkte, dauert 6 Sekunden, bis 2 auf einem Platz, Selten.
    - **Schutzplatte** (ballistische Keramikplatte wie die ESAPI, 24 × 32 cm, leicht gewölbt, oben die schrägen Ecken für den Anschlag): +25 Westenpunkte bis 50, auch ohne Weste, dauert 1,8 Sekunden, bis 4 auf einem Platz, Ungewöhnlich. In der Hand schiebt man sie nach unten in die Weste.
    - Bringt es gerade nichts, passiert nichts, und unten steht kurz „Lebenspunkte sind schon voll“, „Ein Verband heilt nur bis 75 Lebenspunkte“ oder „Die Weste ist schon voll“. Der Balken ist beim Heilen grün, bei Platten grau.
    - Das Zeichen auf Verband und Erste-Hilfe-Set ist das Erste-Hilfe-Zeichen (weißes Kreuz auf Grün, ISO 7010), nicht das Rote Kreuz: Das ist ein Schutzzeichen und darf nicht einfach verwendet werden. Am Boden liegen beide mit dem Zeichen nach oben, die Platte mit dem Etikett.
    - Seit 14.12.2026 würfelt jede Kiste Heilitem und Schutzplatte getrennt (Finn: „Heilgegenstände … für die normalen Leben und nicht nur fürs Schild“). In 1.000 Würfen: Verband in 55 %, Erste-Hilfe-Set in 15 % der Kisten (zusammen 70 %, vorher 47 %), Platten in 44 %, beides in 32 %. Verbände kommen oft zu zweit, Platten manchmal. Besiegte KI-Spieler lassen in 6 von 10 Fällen einen Verband (meist) oder eine Platte fallen. Die KI selbst heilt sich nicht.
    - **Test vom 14.12.2026:** Verband, Erste-Hilfe-Set und Platten ließen sich aufheben und stapelten sich. Bei 100 Lebenspunkten kam der Hinweis und nichts wurde verbraucht. Nach 1,5 Sekunden losgelassen blieben 40 Lebenspunkte und beide Verbände. Zwei Verbände brachten 40 → 65 → 75, danach war der Platz leer und die Natter wieder in der Hand. Bei 80 kam „Ein Verband heilt nur bis 75 Lebenspunkte“, Taste 1 brach das Heilen ab, das Erste-Hilfe-Set brachte 30 → 100. Platten brachten die Weste von 0 auf 25 und von 30 auf 50, bei 50 kam „Die Weste ist schon voll“. Englisch stimmte, es gab keine Fehler. In der Hand braucht ein Stück 5 bis 8 Zeichenaufrufe (mit Hand und Ärmel), am Boden einen.
- **Test vom 14.12.2026** (Battle Royale mit 5 KI-Spielern, ohne Flugzeug, die KI stand still): Eine Kiste in einem Haus warf Luchs, zwei Splittergranaten und eine Munitionsdose 1,2 bis 1,4 m vor sich, nicht durch die Wand dahinter. Alles ließ sich einzeln aufheben, die Munitionsdose bei vollem Vorrat nicht („Munition ist voll“). Mit allen fünf Plätzen voll tauschte E den Nashorn in der Hand gegen einen Luchs, der Nashorn lag danach am Boden. Mit dem Messer in der Hand ging nichts. Von drei Splittergranaten auf einem Platz blieben nach einem Wurf zwei, die nächste lag gleich in der Hand. Ein besiegter KI-Spieler ließ Luchs, Weste mit Helm und eine Munitionsdose 1,0 bis 1,3 m um sich herum fallen. Die englischen Texte stimmten, es gab keine Fehler. Munitionsdose, Weste und Granate brauchen je einen Zeichenaufruf, eine Waffe drei bis vier (die Teile mit Skin bleiben für sich wie in fremder Hand), Schatten werfen sie nicht.
- **Die Zone:** Am Anfang deckt der Kreis die ganze Insel ab. In fünf Stufen wird er kleiner (Radius 70, 45, 26, 13 und am Ende 0 m): erst eine Wartezeit (50 bis 25 s), dann schrumpft er (40 bis 25 s). Der nächste Kreis liegt immer ganz im alten, seine Mitte auf begehbarem Boden. Wer draußen steht, verliert jede Sekunde Lebenspunkte (2, 4, 6, 9, zuletzt 14; Weste und Helm helfen nicht), sieht einen blauen Rand und die Warnung „Außerhalb der Zone“, und eine Wegmarke zeigt zum sicheren Kreis. In der Welt ist die Zone eine blau schimmernde Wand, auf dem Radar ist alles draußen blau abgedunkelt und der nächste Kreis weiß gestrichelt. Oben steht, was die Zone gerade tut („Zone schließt in“, „Zone wird kleiner“, „Letzte Zone“) mit der Zeit dazu, daneben, wie viele noch übrig sind, und die eigenen Abschüsse.
- **Abschussserien** bekommt man wie im Team-Spiel: Spähdrohne nach 2, Luftschlag nach 3, Kampfhubschrauber nach 4 und Atombombe nach 7 Abschüssen. Die Atombombe beendet das Spiel sofort, wer sie gerufen hat, gewinnt.
- **Panzer** (seit 12.12.2026): Zwei Panzer stehen auf der Insel, einer in der Halle der Militärbasis und einer am Kontrollposten. Man kann einsteigen, fahren und mit der Kanone schießen (siehe Panzer).
- **Die KI** kauft nichts, sondern läuft zu Kisten, bis sie eine Waffe und eine Weste hat (schwache KI lässt Waffen mit Zielfernrohr liegen). Jede KI reserviert sich ihre Kiste, die anderen nehmen dann eine in einigem Abstand (sonst trafen sich alle an denselben Kisten). Etwa ein Drittel wartet geduckt in Büschen, die anderen streifen durch ihre Gegend und gehen auf die Jagd. Durch einen Busch sieht die KI auf mehr als 6 m niemanden (Kugeln gehen aber hindurch). Bevor die Zone kleiner wird, läuft sie rechtzeitig in den sicheren Kreis, jede auf ihrer Seite statt alle zur Mitte.
- **Tempo:** Anfangs waren nach einer Minute fast alle KI-Gegner tot, weil jede jeden verfolgte, den sie sah oder hörte. Jetzt starten sie leicht versetzt, kämpfen untereinander bis zum ersten Schrumpfen nur auf kurze Entfernung (8 m) und danach auf kürzere als gegen einen selbst, verfolgen nur den, der auf sie geschossen hat, und richten untereinander etwas weniger Schaden an. Im Test mit 14 KI-Gegnern (12.12.2026, ohne einen selbst) standen nach der ersten Wartezeit noch 9, der letzte blieb nach gut 2 Minuten übrig (vorher nach 51 Sekunden). Die Wegsuche bricht sofort ab, wenn das Ziel in einem abgeschlossenen Bereich liegt (`src/ai/nav.js`, Gebiete), das hatte auf der Insel Aussetzer von über 40 ms gemacht.
- **Ende:** Wer zuletzt steht, gewinnt. Nach dem eigenen Aus zeigt die Kill-Cam kurz, wer einen erwischt hat, danach schaut man den anderen zu. Nach 7 s kommt die Auswertung mit dem Platz (etwa „Platz 4 von 15“), Abschüssen, Treffergenauigkeit, Kopfschüssen, Schaden, geöffneten Kisten und der Zeit, die man überlebt hat, darunter die Tabelle aller Spieler nach Platz. **Nochmal** startet sofort eine neue Partie. Mit Tab sieht man dieselbe Tabelle schon im Spiel.
- **Marken** wie gegen die KI: je Abschuss nach der Stärke der KI, dazu der Sieg.
- Technisch ist es ein Team-Spiel, in dem jeder sein eigenes Team ist (`src/game/royale.js`: `RoyaleMatch` erbt von `TeamMatch`, `teamOf(k)` gibt einfach `k` zurück; im `Squad` hat jede KI alle anderen als Gegner). Es läuft nur im eigenen Browser über ein Netz, das nichts verschickt (`OfflineNet`), deshalb hält die Pause das Spiel an. Die Kisten stehen in `src/game/loot.js`, was in ihnen steckt und wie die Zone schrumpft, in `ROYALE` (`src/config.js`). Die Beute am Boden steht in `src/game/drops.js`, die Seltenheit in `RARITY`, die fünf Plätze in `src/weapons/inventory.js` (`ROYALE_KEYS`, `setRoyale`, `fit`, `put`). Heilitems und Schutzplatten stehen in `ITEMS` (`src/config.js`), ihre Modelle in `src/weapons/items.js`, das Benutzen in `src/weapons/weapons.js` (`_tickUse`). In der Hand nimmt die Ich-Ansicht Hand und Ärmel aus dem Modell der Splittergranate (`_itemModel` in `viewmodel.js`).

### Versorgungsabwurf (seit 23.12.2026)

Zweimal pro Partie (38 und 150 Sekunden nach dem Start der Zone) kommt die C-130 noch einmal in 105 m Höhe über die Insel und wirft eine verschnürte Lastenpalette am runden Lastenschirm ab. Sie landet immer im nächsten sicheren Kreis auf freiem Boden, steht orange auf dem Radar und raucht orange, bis sie jemand öffnet.

- **Inhalt:** Adler, Wolf, Luchs oder Nashorn, dazu eine zweite starke Waffe, Weste mit Helm, drei Schutzplatten, ein Erste-Hilfe-Set, zwei Granaten und Munition.
- **Die KI** will sie auch: Jede entscheidet einmal, ob sie hingeht (Jäger meistens, Verstecker selten, höchstens vier, nur aus der Nähe). Dort sichert sie erst 5 bis 14 Sekunden die Umgebung, so hat man eine Chance, vor ihr da zu sein. War sie schneller, sagt das Spiel, wer.
- **Test vom 23.12.2026:** vier ganze Partien im Schnelldurchlauf, alle acht Abwürfe landeten auf freiem Boden, drei holte sich die KI, frühestens 13 Sekunden nach der Landung.
- **Technik:** `src/game/supply.js`, Werte in `ROYALE.supply`; gelandet ist sie eine Beutekiste in `loot.js`, die KI steuert `_supplyGoal` in `bot.js`.

### Begleitschutz beim Anflug (seit 24.12.2026)

Zwei F-22 schließen zur C-130 auf, eine davon dicht an der Kamera vorbei. Sie bleiben in Formation und drehen bei Grün mit Nachbrenner ab (`ESCORT` in `src/game/drop.js`). Nur zum Ansehen, sie greifen nicht ein.

### Zweite Chance, Deckung, Karte (seit 23.12.2026)

- **Zweite Chance:** Wer früh ausgeschaltet wird (bis zum zweiten Schrumpfen der Zone und solange noch mindestens zwei Gegner leben), springt nach 5 Sekunden einmal wieder ab, mit Pistole und Messer. Die eigenen Sachen bleiben am Boden liegen. Werte in `ROYALE.again`.
- **Mobile Deckung:** eine Klappwand, wie sie die Polizei benutzt, aus Kisten und dem Versorgungsabwurf. In die Hand nehmen, die blaue Vorschau zeigt den Platz, Linksklick halten stellt sie auf. Geduckt ist man dahinter verdeckt, im Stehen schießt man darüber, drüberspringen geht auch. Sie hält gut 20 Treffer mit dem Wolf aus, Explosionen und Panzer werfen sie um (`src/game/deckung.js`, Werte in `COVER`).
- **KI-Gegner** finden jetzt Verbandpäckchen und Deckungen, verbinden sich in Ruhe und stellen unter Beschuss eine Deckung auf (`_care` in `bot.js`). Was sie nicht gebraucht haben, lassen sie fallen.
- **Große Karte:** `M` (am Handy das Radar antippen) zeigt die ganze Insel mit Wegen, Feldern und Ortsnamen. Die Maus schiebt das Kreuz, Linksklick setzt das eigene Ziel, Rechtsklick löscht es; laufen kann man dabei weiter. Mit `V` setzt man das Ziel im Fadenkreuz. Es geht auch schon im Flugzeug, und das Ziel verschwindet, sobald man da ist.
- **Sieg:** Der letzte Treffer läuft kurz in Zeitlupe, danach gibt es Feuerwerk über der Insel.

## Bewegung und Treffer (seit 23.12.2026)

- **Hochziehen:** Springt man auf eine Kante zu, die etwas zu hoch ist (Kisten, Mauern), zieht man sich hoch. Dünne Hindernisse wie Zäune überspringt man.
- **Medaillen:** Besondere Abschüsse (Kopfschuss, Weitschuss, mehrere kurz nacheinander und so weiter) erscheinen unter dem Fadenkreuz und in der Auswertung (`src/game/medaillen.js`).
- **Weste des Gegners:** Solange sie hält, sind die Schadenszahlen blau, beim Zerbrechen erscheint ein Zeichen.
- **Rauch aus dem Lauf** nach langen Salven.

## Auf dem Handy

Auf Handy und Tablet schaltet sich die Touch-Steuerung von selbst ein (in den Einstellungen: Automatisch, An oder Aus; zum Testen am PC `?touch=1` an die Adresse hängen). Das Spiel läuft im Querformat, im Hochformat erscheint ein Hinweis zum Drehen.

- **Linker Daumen:** Stick zum Laufen. Er erscheint dort, wo man hintippt. Ganz nach vorne über den Rand schieben = Sprinten, halb gedrückt = langsam und leise.
- **Rechter Daumen:** wischen zum Umsehen (Empfindlichkeit in den Einstellungen).
- **Roter Knopf:** schießen. Beim Halten kann man weiter wischen und nachzielen.
- **Kreis:** Zielen an und aus. Beim Messer ist das der Stich, bei Granaten der kurze Wurf.
- **Pfeile:** springen und ducken (Ducken schaltet um). Der runde Pfeil lädt nach.
- **Waffenleiste unten:** Waffe antippen. **Kaufen** (oben links) in der Kaufzeit, **Sprechblase** für Schnellnachrichten, oben rechts Statistik und Pause.
- **Knopf über dem Feuerknopf:** Abschussserie. Der Ring füllt sich mit den Abschüssen; sind mehrere bereit, öffnet sich eine Liste zum Antippen. Beim Luftschlag bestätigt der rote Knopf das Ziel, im Bomber lenkt Wischen, der Stick gibt Schub, der rote Knopf wirft ab.
- **Bombe legen / Entschärfen:** Der Knopf erscheint auf dem Bombenplatz bzw. an der Bombe und wird gehalten.
- **Stecknadel** (oben rechts): markiert die Stelle in der Bildmitte fürs Team, im Battle Royale als eigenes Ziel. Dort öffnet Antippen des Radars die große Karte.

Beim Start geht das Spiel in den Vollbildmodus und sperrt das Querformat, soweit der Browser das erlaubt (Android ja, iPhone nicht). Wechselt man die App, pausiert das Spiel.

Technik:

- **Verbindung:** direkt von Rechner zu Rechner per WebRTC ([Trystero](https://github.com/dmotz/trystero), Vermittlung über das eigene Supabase-Projekt). Parallel läuft ein Kanal über **Supabase Realtime**. Klappt die Direktverbindung nicht, geht alles über den Server (im Team-Spiel pro Mitspieler: jeder bekommt jede Nachricht genau einmal, direkt oder über den Server). Oben links im Spiel steht, welcher Weg gerade genutzt wird, dazu der Ping.
- **Vermittlung:** Die Verbindungsangebote laufen seit Protokoll 13 über das eigene Supabase-Projekt (Realtime Broadcast, `src/net/signal.js`, nachgebaut nach `@trystero-p2p/supabase`, aber mit dem `RealtimeClient` statt des ganzen supabase-js).
  - Vorher nahm Trystero bis zu 28 öffentliche Nostr-Relais fremder Betreiber. Bei Finn warnte deshalb der Virenscanner beim ersten Mehrspieler-Spiel, und in der Konsole standen laufend Fehler von Relais, die nicht erreichbar waren.
  - Jetzt geht im Mehrspieler keine Verbindung mehr an fremde Server außer den STUN-Servern.
  - Getestet mit zwei Tabs: direkt verbunden nach etwa 1–2 Sekunden, auch über die Liste der offenen Lobbys.
  - Ältere Fassungen fänden sich nur noch über den Server, deshalb die neue Protokollnummer.
- **Schnelle Spur:** Der Kanal von Trystero ist zuverlässig und hält die Reihenfolge ein. Geht im WLAN ein Paket verloren, warten alle folgenden, bis es nachgeschickt ist (Ruckler von 100 bis 200 ms).
  - Deshalb legt `src/net/net.js` auf jeder Direktverbindung einen zweiten Kanal ohne Nachschicken und ohne Reihenfolge an (wie UDP). Beide Seiten legen ihn mit derselben Nummer an (`negotiated`, Nummer aus dem Raum).
  - Darüber laufen Zustände ohne Ereignisse (eigene Position, KI-Zustände des Hosts, Weiterleitung an Zuschauer) und der Herzschlag. Zustände mit Schüssen, Treffern oder Käufen nehmen den sicheren Weg. Ihre Position geht zusätzlich ohne Ereignisse über die schnelle Spur, sonst hinge sie im Gefecht (fast jeder Zustand trägt dann einen Schuss) wieder hinter verlorenen Paketen.
  - Benutzt wird die Spur erst, wenn über sie etwas angekommen ist (Anklopfen mit `fp`). Hat die Gegenseite sie nicht (etwa weil das Anlegen scheiterte), geht alles wie bisher über den sicheren Kanal.
  - Weil ein Zustand ohne Ereignisse einen mit Ereignissen überholen kann, zählt im Team-Spiel ein überholter Zustand nicht mehr als Position, seine Ereignisse aber genau einmal (`_firstEvents`).
  - Getestet mit 30 % absichtlich verworfenen Paketen: Der Gegner lief in jedem Bild weiter. Treffer und andere Ereignisse zählten im 1 gegen 1 und im Team-Spiel mit KI genau einmal, auch wenn ein Zustand doppelt ankam.
- **Fehler und Ausfälle:** Die Bild-Schleife fordert das nächste Bild an, bevor sie rechnet, und fängt Fehler ab.
  - Vorher hielt ein einziger Fehler das ganze Spiel an (Bild steht, nichts reagiert). Das ist ein Verdacht, warum das Spiel am 03.10.2026 auf Finns Handy einfror, auf anderen Handys aber nicht (Ursache noch nicht bestätigt).
  - Fehler aus den eigenen Dateien zeigt `src/ui/fehler.js` oben als Kasten (am Handy gibt es keine Konsole); ein Bildschirmfoto davon zeigt Datei und Zeile.
  - Setzt das Gerät die Grafik zurück (WebGL-Kontext verloren), sagt der Kasten Bescheid. Kommt sie zurück, baut Three.js alles wieder auf, die festen Schatten werden neu gezeichnet.
  - Auf Handys und Tablets läuft die Leinwand ohne `desynchronized` (weniger erprobter Sonderweg).
  - Meldet ein Grafiktreiber nie, dass die Shader fertig sind, geht das Laden nach 10 s trotzdem weiter.
- **Ping:** Herzschlag einmal pro Sekunde, angezeigt wird der Median der letzten 5 Messungen. Vorher war es ein gleitender Mittelwert, bei dem ein einzelner Hänger (etwa 550 ms beim Laden der Partie) die Zahl etwa 8 Sekunden zu hoch stehen ließ. Zwischen zwei Tabs auf einem Rechner misst das Spiel 1 bis 7 ms, es gibt also selbst kaum Verzögerung dazu.
- **Treffer:** Der Schütze prüft den Treffer und meldet ihn, der Getroffene zieht sich die Lebenspunkte selbst ab (Weste und Helm zählen dabei). Granaten rechnet jeder für sich aus. Im Team-Spiel geht jede Treffermeldung an einen bestimmten Spieler (`to`), Treffer von Mitspielern werden ignoriert.
- **Host:** bestimmt Rundenstart und Rundenende, Leben (im Team-Spiel pro Spieler) und Rundensiege, prüft Legen und Entschärfen und rechnet die KI-Spieler. Ihre Zustände schickt er gesammelt an die anderen.
- **Spieler-Kennung:** Jeder Tab hat eine feste Kennung (`sessionStorage`), die beim Neuladen bleibt, während die Kennung im Netz wechselt. Daran erkennt der Host einen zurückkehrenden Spieler.
- **Bewegung der anderen:** direkt 30, über den Server 12 Zustände pro Sekunde (im Team-Spiel ab 5 Menschen 8, ab 7 Menschen 6), in gleichmäßigen Abständen. Dazwischen wird mit etwa 0,1 s Verzögerung weich übergeblendet. Jeder Zustand trägt als Zeitstempel den Zeitpunkt des Simulationsschritts, aus dem er stammt (`game.simNow`), nicht die Uhrzeit beim Senden: Die lag je nach Bildrate bis zu einen Schritt (8 ms) daneben, und bei mehreren Schritten in einem Bild bekamen zwei Zustände denselben Stempel (der zweite ging verloren). Gegner liefen dadurch beim anderen leicht ungleichmäßig; gemessen schwankte ihre Geschwindigkeit von Bild zu Bild bei 9 von 10 Bildern um bis zu 23 %, jetzt um bis zu 7,5 %. Übergeblendet wird zur Zeit des Bilds (Zeitstempel von `requestAnimationFrame`), nicht zur Uhrzeit mitten in der Berechnung.
- **Kill-Cam:** Jedes Spiel merkt sich die letzten 6 Sekunden: die Zustände des Gegners samt seinen Schüssen und die eigenen, so wie sie an ihn gingen. Die eigene Figur läuft in der Wiederholung um Ping plus seinen Puffer verzögert, also so, wie er sie auf seinem Bildschirm gesehen hat. Dafür muss nichts Zusätzliches übers Netz.
- **Wiedereinstieg:** Jeder Tab merkt sich Lobby, Rolle und den eigenen Stand im `sessionStorage` (übersteht das Neuladen, nicht das Schließen des Tabs). Auch beim Host steht der Lobby-Code in der Adresse. Beim Verlassen der Seite meldet sich der Tab ab, zusätzlich per `fetch` mit `keepalive` über die REST-Schnittstelle von Supabase, damit die Abmeldung auch bei schnellem Neuladen ankommt. Wer zurückkommt, bekommt vom anderen den Stand der Partie (Runde, Phase, Zeit, Leben, Siege).
- **Offene Lobbys:** Der Host einer öffentlichen Lobby meldet sie in einem gemeinsamen Kanal auf Supabase Realtime an (Presence, Kanal `ff-offen-v` plus Protokollversion) und trägt Änderungen nach (Spielerzahl, Karte, Modus). Das Mehrspieler-Menü hört dort mit, solange es offen ist. Bricht die Verbindung des Hosts ab, streicht der Server den Eintrag von selbst. Einträge anderer werden geprüft (Code, Karte, Modus, Zahlen), Namen laufen durch den Filter.
- **Namen:** `src/names.js` räumt jeden Namen auf, bevor er angezeigt wird (Steuer- und unsichtbare Zeichen raus, höchstens 16 Zeichen) und ersetzt grobe Wörter durch „Spieler NN“ (die Zahl hängt am Namen, alle sehen dieselbe). Vor dem Vergleich werden Ziffern und Zeichen zurückgebaut (`1` → i oder l, `3` → e, `@` → a …), ebenso gleich aussehende kyrillische und griechische Buchstaben. Lange Wörter zählen auch mitten im Namen, kurze nur als ganzes Wort (sonst träfe es „Marsch“, „Cocktail“ oder „Kanal“).
- **Zuschauer:** Der Host schickt ihnen den Stand der Partie (`spec`, wie beim Wiedereinstieg) und reicht alle Zustände weiter (`fw`, mit der Kennung des Spielers); von den anderen Spielern bekommen sie selbst nichts. Im Team-Spiel stehen sie dazu in der Gruppe des Hosts, zählen aber nicht für den langsamsten Weg (`net.watchers`). Ein 1 gegen 1 schickt der Host im Format des Team-Spiels (Rot = Host, Blau = Gast, feste Kennungen aus der Lobby). Beim Zuschauer läuft ein Team-Spiel ohne eigenen Spieler (`spectate`), mit größerem Puffer gegen Ruckeln (220 ms), weil alles über zwei Wege kommt.
- **Zurück in die Lobby:** Die Partie gibt ihre Verbindung ohne Tschüss an die Lobby zurück (`Game.leaveToLobby`, `Lobby.returnFromMatch`). Der Host schickt den Stand der Lobby alle 2 Sekunden an alle im Raum; wer noch in der Auswertung steht, folgt damit von selbst.
- Beide Browser brauchen dieselbe Protokollversion (`PROTOCOL` in `src/net/net.js`). Nach einem Update also beide die Seite neu laden.
- Zum Testen lässt sich ein Weg erzwingen: `?netz=server` oder `?netz=direkt` an die Adresse hängen.

## Steuerung

Die Tabelle zeigt die Standardbelegung. **Eigene Tastenbelegung:** In den Einstellungen im Reiter *Steuerung* (Zahnrad oben rechts im Hauptmenü; in der Pause führt **Steuerung** direkt dorthin) auf eine Taste klicken und die neue drücken. Das geht auch mit den Maustasten 3 bis 5 (Mitte und Seitentasten). Jede Aktion kann zwei Tasten haben (mit **+** kommt die zweite dazu). `Entf` löscht eine Belegung, `Esc` bricht ab. Ist eine Taste schon woanders belegt, wird sie dort frei (mit Hinweis). **Standard wiederherstellen** setzt alles zurück. Fest sind nur Schießen (Linksklick), Zielen (Rechtsklick), Waffenwechsel (Mausrad) und Pause (`Esc`). Die Belegung wird im Browser gespeichert, und alle Hinweise im Spiel (Kaufmenü, Bombe, Luftschlag, Schnellnachrichten) zeigen die eigenen Tasten.

**Mausempfindlichkeit** (unter *Einstellungen › Allgemein*): zählt wie in CS (0,022° pro Mausschritt mal Wert) und reicht von 0,2 bis 20. Der Regler ist logarithmisch: In der Mitte steht 2, nach rechts wird jeder Schritt größer. So lässt sich der übliche Bereich fein einstellen, und für Touchpads oder Mäuse mit wenig DPI reicht es trotzdem. Das Spiel liest die Maus ohne die Beschleunigung von Windows (Pointer Lock mit `unadjustedMovement`), außer **Zeiger in der Mitte halten** ist an.

**Mauszeiger mitten im Spiel sichtbar** (gemeldet 26.12.2026): Kleine Fenster, die immer obenauf liegen (Sprech-App, Overlays), können dem Browser den versteckten Zeiger wegnehmen, wenn er im Hintergrund darüber gerät. Das Spiel fängt die Maus dann ohne Pause neu (`recatch` in `src/engine/input.js`), blendet den Zeiger beim Spielen überall aus, und ein Klick irgendwohin holt eine verlorene Maus zurück. Klicks, die auf so einem Fenster landen, kann eine Webseite nicht verhindern: Am sichersten liegt es auf einem anderen Bildschirm.

**Zeiger in der Mitte halten** (unter *Einstellungen › Allgemein*, normalerweise aus, seit 01.01.2027): Mit `unadjustedMovement` zentriert Chrome unter Windows den versteckten Zeiger nicht, er wandert also bis zum Rand und auf solche Fenster. Mit dem Schalter fordert das Spiel die normale Mausart an. Dann holt Chrome den Zeiger selbst zurück, sobald er in die äußeren 15 % des Fensters kommt, dafür wirkt die Zeigerbeschleunigung von Windows beim Zielen. Der Weg zurück in die Mitte kommt dabei manchmal als Mausbewegung an und ließ das Bild springen; `_warped` in `src/engine/input.js` verwirft deshalb Bewegungen über 25 % des Fensters.

| Taste | Aktion |
|---|---|
| `W` `A` `S` `D` | Laufen |
| Maus | Umsehen |
| Linksklick | Schießen, Messerhieb, Granate weit werfen; im Battle Royale halten: Verband, Erste-Hilfe-Set oder Schutzplatte benutzen |
| Rechtsklick halten | Zielen über Kimme und Korn bzw. Rotpunkt (langsamer, genauer, leichter Zoom), Zielfernrohr (eine Stufe); außerdem Messerstich, Granate kurz werfen |
| Leertaste | Springen, an Kanten hochziehen; im Battle Royale aus dem Flugzeug abspringen und den Fallschirm ziehen |
| `Strg` oder `C` | Ducken; im Bomber, beim Fall der Atombombe und bei der Explosion halten: umsehen |
| `Shift` halten | Sprinten (nur vorwärts, siehe unten) |
| `Alt` (links) halten | Schleichen (lautlos und genauer) |
| `R` | Nachladen; im Kampfhubschrauber: Raketen |
| `1` – `6` | Hauptwaffe, Pistole, Messer, Extra 1, Extra 2, Raketenwerfer; im Battle Royale fünf freie Plätze und das Messer |
| `Q`, Mausrad | Letzte Waffe, Waffe wechseln |
| `B` | Kaufmenü (im Spawn, in der Kaufzeit) |
| `F` | Waffe begutachten; im Kampfhubschrauber: Flares |
| `Tab` | Statistik |
| `T`, dann `1` – `6` | Schnellnachricht (im Mehrspieler) |
| Mausrad drücken (`Maus 3`) oder `V` | Markieren fürs Team (Stelle oder Gegner im Fadenkreuz), im Battle Royale eigenes Ziel |
| `M` | Große Karte mit Zielwahl (Battle Royale) |
| `E` halten | Bombe legen bzw. entschärfen (Bombenmodus) |
| `E` | Munition aus der Munitionskiste nehmen, Beutekiste öffnen, Beute aufheben oder tauschen (Battle Royale), in den Panzer einsteigen |
| `X` | Abschussserie einsetzen (Spähdrohne, Luftschlag, Atombombe) |
| `Esc` | Pause; in den Menüs zurück (wie der Zurück-Knopf, in der Auswertung zum Hauptmenü); schließt auch Kaufmenü und Schnellnachrichten |
| `^` (änderbar) | Notizblock: sofort ein weißes Notizblatt, Spiel pausiert, Ton aus, der Tab heißt wie die Notiz und die Adresse zeigt `…/notizen` statt des Spiels (die Domain selbst lässt sich nicht ändern); nochmal drücken zum Zurückschalten |

**Sprinten** geht nur vorwärts und nicht beim Ducken, Schleichen, Schießen, Zielen, Nachladen oder Ausholen zum Granatenwurf. Wie schnell man ist, hängt von der Waffe in der Hand ab (Meter pro Sekunde, Laufen / Sprinten):

| Waffe in der Hand | Laufen | Sprinten |
|---|---|---|
| Messer | 6,2 | 8,8 |
| Natter, Hornisse, Granaten | 6,0 | 8,0 |
| Kobra | 5,8 | 7,8 |
| Falke | 5,8 | 7,6 |
| Keiler, Wolf, Luchs | 5,5 | 7,1 |
| Adler | 5,0 | 6,3 |

Nach dem Sprinten braucht die Waffe einen Moment, bis sie schießt (Natter 0,12 s, Adler 0,3 s, Messer sofort). Wer beim Sprinten klickt, hört auf zu sprinten und schießt, sobald die Waffe bereit ist. Zum Weitersprinten `Shift` neu drücken.

Weil `Strg` Ducken ist und das Mausrad die Waffe wechselt, fängt das Spiel `Strg` + Mausrad (und `Strg` + Plus/Minus/0) ab, solange man spielt: sonst würde der Browser die ganze Seite zoomen. Ist die Seite schon verkleinert, stellt `Strg` + `0` sie zurück.

Das Spiel geht beim Start in den Vollbildmodus. `Esc` verlässt ihn (das macht der Browser immer, zusammen mit der Maus). Mit **Weiter** oder einem Klick ins Spiel kommt das Vollbild zurück, in der Pause gibt es dafür außerdem den Knopf **Vollbild**. So fängt Chrome auch `Strg+W` ab, sonst würde Ducken plus Vorwärtslaufen den Tab schließen. Abschalten lässt sich das in den Einstellungen.

## Waffen

**Waffenleiste** (seit 13.12.2026, Finns Wunsch: ein Bildchen zu jedem Platz, „nach unten“ und „so ähnlich wie in Fortnite“): Sie steht unten rechts, früher als Liste rechts in der Mitte. Jeder Platz zeigt seine Taste, ein Bildchen der Waffe (dieselben Umrisse wie im Kill-Feed, beim Messer das eigene Karambit mit Fingerring oder Butterfly mit geteiltem Griff, die Blendgranate als runde Dose mit Löchern, Bügel und Ring wie die M84 und mit Lichtstrahlen, die Rauchgranate als Dose wie die M18 mit Rauchwölkchen; Finn fand Messer und Blendgranate in der ersten Fassung nicht gut) und den Namen, Granaten mit Kurznamen. Der gewählte Platz ist golden umrandet und steht etwas höher, leere Plätze sind blass. Die Munition steht direkt darüber. Am Handy hat die Leiste unten in der Mitte dieselben Bildchen. **Raketenwerfer** (Nashorn und Habicht) haben seitdem einen eigenen Platz auf Taste `6`: Man kann also ein Gewehr und einen Werfer zugleich tragen, vorher ersetzte der Werfer die Hauptwaffe. Bei offener Liste der Schnellnachrichten wählt `6` weiter die sechste Nachricht. Im Battle Royale sind es stattdessen fünf freie Plätze und das Messer (siehe Battle Royale).

| Waffe | Art | Preis | Besonderheit |
|---|---|---|---|
| Natter | Pistole | 200 $ | Startwaffe, 30 Schaden (Kopf 72); moderne Polymerpistole mit Bronzelauf und Visier mit drei weißen Punkten |
| Kobra | Schwere Pistole | 700 $ | Kopftreffer tödlich; seit 11.12.2026 nach dem Vorbild der großen .50er-Gasdruckpistolen (ohne Logos): langer feststehender Lauf mit dreieckigem Querschnitt und Schiene, kürzerer Schlitten mit schräger Stirn und schrägen Griffrillen, Sicherungshebel auf beiden Seiten, runder Hahn, eckiger Abzugsbügel mit Haken, Gummi-Griffschalen, Gravur „KOBRA“ und „.50“ |
| Hornisse | Kleine Maschinenpistole | 500 $ | passt in den Platz der Pistole, 950 Schuss pro Minute, 16 Schaden: nah stark, weit weg kaum zu halten. Erst freischalten (Kiste oder 25 Abschüsse mit Pistolen), im Training für alle |
| Falke | Maschinenpistole | 1.250 $ | Genau auch im Laufen; Geisterring-Visier (dünner Ring mit großer Öffnung), 1,3-facher Zoom |
| Keiler | Pump-Schrotflinte | 1.050 $ | 9 Schrotkugeln, auf kurze Distanz ein Treffer, lädt Patrone für Patrone; erhöhte Laufschiene mit Messingkorn, im Anschlag liegt das Gehäuse knapp 3 cm unter der Visierlinie |
| Wolf | Sturmgewehr | 2.700 $ | Stark, festes Rückstoßmuster; Kimme und Korn 1,6 cm höher als beim Vorbild, schmaler Kimmenfuß: im Anschlag bleibt der Gehäusedeckel unten aus dem Bild |
| Luchs | Sturmgewehr mit Rotpunkt | 3.100 $ | Rotpunktvisier mit dünnwandigem Rohr (14 cm vor dem Auge), ruhigerer Rückstoß |
| Nashorn | Raketenwerfer | 3.800 $ | Rakete fliegt geradeaus und explodiert beim Aufschlag: 175 Schaden in der Mitte, Wirkung bis 6 m, auch gegen sich selbst. 1 + 2 Raketen. Im Anschlag Blick durch die Optik (2-fach, Entfernungsmarken 50 bis 200 m), das Bild ist dabei leicht orange getönt. Drei direkte Treffer holen einen Bomber vom Himmel |
| Habicht | Lenkrakete | 2.600 $ | Gegen Bomber, Kampfhubschrauber und Spähdrohnen: Rechte Maustaste halten und das Ziel gut 1 Sekunde im Kreis der Optik (2,5-fach) halten, erst piept es schnell, dann im Dauerton, dann trifft die Rakete fast sicher (Abstandszünder). Um das Ziel liegt ein rotes Kästchen: Es beginnt groß und zieht sich beim Aufschalten eng um das Ziel zusammen („Aufschalten …“), sobald es sitzt, wird es kräftiger und leicht gefüllt („Aufgeschaltet“). Seine Größe richtet sich nach Bildschirm und Ziel, und fliegt das Ziel höchstens eine halbe Sekunde hinter einem Turm oder Baum durch, fängt das Aufschalten nicht von vorn an (seit 26.12.2026; vorher war es mit 84 bis 52 Bildpunkten kaum zu sehen). Nach dem Abschuss bleibt es leicht pulsierend am Ziel, solange die Rakete ihm folgt („Rakete folgt“; seit 14.12.2026, Finn: „immer so ein rotes Kästchen um ein gelocktes Ziel“, vorher war es beim Aufschalten gelb und nach dem Abschuss weg). Lenkt ein Hubschrauber die Rakete mit Flares ab, verschwindet es. Zwei Treffer holen einen Bomber herunter. Ohne Aufschaltung fliegt sie geradeaus, mit kleiner Sprengladung (70 Schaden, 3 m). 1 + 1 Raketen. Die KI kauft keine Raketenwerfer |
| Adler | Scharfschützengewehr | 4.500 $ | Ein Kopftreffer reicht immer, auch mit Helm. Am Körper 88 Schaden (wie die Scout in CS): Es bleiben je nach Entfernung und Weste 12 bis 22 Lebenspunkte, ein zweiter Treffer oder ein Pistolenschuss erledigt den Rest. Zielfernrohr nur beim Halten |
| Messer | Nahkampf | frei | Karambit oder Butterfly (siehe unten). Hieb (links, 60) und Stich (rechts, 90): zwei Treffer reichen immer, auch gegen eine Weste |

**Druckwelle der Raketen** (seit 10.12.2026): Sie kommt auch über und um kleine Deckung herum. Wer frei steht, bekommt den vollen Schaden, schauen nur Kopf oder Beine hervor 85 %, hinter einem Mäuerchen, einer Kiste oder am Ende eines Containers 70 %. Große Wände, Decken und Häuser schützen weiter ganz. Beispiel Nashorn, Einschlag 1 m vor dem Mäuerchen, man steht knapp dahinter: 64 Schaden (vorher 0). Explodiert die Rakete an einer Wand, liegt die Mitte der Explosion 20 cm davor, nicht in der Wand. Ohne Zielen sieht man hinten auf der Optik von Nashorn und Habicht das Okularglas: bernsteinfarben, mit Lichtreflex und dem Absehen der Optik (Winkel bzw. Kreis).

**Rückstoß der Raketenwerfer** (seit 11.12.2026): Beim Habicht rutschte die Optik nach dem Nachladen im Anschlag nach unten, wie früher beim Scharfschützengewehr. Der Rückstoß klingt erst ab, wenn man nicht mehr im Takt schießt, und der Takt der Raketenwerfer ist sehr langsam: Er stand fast 4 Sekunden und zog den Blick erst herunter, als man schon wieder zielte. Jetzt klingt er bei Raketenwerfern wie bei Waffen mit Zielfernrohr schon nach 0,35 Sekunden ab (`settle` in `src/weapons/weapons.js`).

Dazu Schutzweste, Weste mit Helm und vier Granaten (Splitter, Blend, Rauch, Brand) für die zwei Extra-Slots. Die Splittergranate macht direkt daneben 130 Schaden (1 m: 105, 2 m: 82, 3 m: 60, 4 m: 41), eine Weste hält die Hälfte ab. Die **Brandgranate** (400 $) zündet beim ersten Aufschlag am Boden und brennt 7 Sekunden im Umkreis von gut 3 m: 32 Schaden pro Sekunde, eine Weste hilft nicht. Das Feuer geht nicht durch Wände, Rauch löscht es, und es trifft auch einen selbst (Mitspieler nicht).

Die Weste hat **50 Punkte** (früher 100, die hat in einem Leben nie jemand aufgebraucht). Jeder Treffer am Körper kostet sie die Hälfte des Schadens, den sie abhält. Bis zum Tod reicht sie trotzdem fast immer: Die Zahl der Treffer bis zum Tod ist mit 50 Punkten dieselbe wie mit 100. Schneller leer ist sie nur bei vielen Treffern hintereinander, etwa im Luftschlag, oder wenn man mit einer angeschlagenen Weste in die nächste Runde geht (nachkaufen füllt sie wieder auf 50).

**Aus der Hüfte und im Anschlag:** Aus der Hüfte (ohne rechte Maustaste) schlagen alle Schusswaffen 1,6-mal so stark aus und streuen mehr, die Ansicht wackelt stärker (`HIP_RECOIL` in `src/config.js`). Im Anschlag bleibt der Rückstoß wie gehabt. Beim Scharfschützengewehr baut sich der Rückstoß schon während des Repetierens ab, so steht der Blick still, wenn man wieder im Zielfernrohr ist (vorher zog er ihn dann noch nach unten). Mit einer Granate in der Hand zeigt die Bildmitte statt des Fadenkreuzes nur einen Punkt, der die Wurfrichtung markiert.

**Munition** (Magazin + Ersatz, pro Leben): Die Hauptwaffen haben nur zwei Ersatzmagazine, wer viel schießt, muss zwischendurch zur Pistole greifen. Nach dem Wiedereinstieg und zu Beginn jeder Runde ist alles wieder voll.

| Waffe | Munition |
|---|---|
| Falke, Wolf, Luchs | 30 + 60 |
| Keiler | 8 + 16 |
| Adler | 5 + 15 |
| Natter | 20 + 120 |
| Kobra | 7 + 35 |
| Hornisse | 25 + 75 |
| Nashorn | 1 + 2 Raketen |
| Habicht | 1 + 1 Rakete |

Beim Nachladen einer Waffe mit Magazin kippt die Waffe zur Seite, das leere Magazin fällt heraus und die linke Hand steckt ein neues ein. Die Keiler lädt weiter Patrone für Patrone. Seit 02.12.2026 klingt das Nachladen der Gewehre nach einer Aufnahme (Magazin raus, Magazin rein, Verschluss), seit 10.12.2026 nur noch bei den Hauptwaffen (auch der MP Falke), die Pistolen klingen wieder wie vorher. Seit 27.12.2026 kommen auch alle anderen Geräusche aus Aufnahmen, siehe „Klänge“ (Herkunft und Lizenz in `public/lizenzen/klaenge.txt`).

**Messer:** Im Mehrspieler hat Team Rot (im 1 gegen 1 der Host) ein **Karambit**, Team Blau (Gast, auch die KI) ein **Butterflymesser**. Im Training entscheidet der Zufall. Beim Ziehen und beim Begutachten (`F`) dreht sich das Karambit einmal um den Zeigefinger, das Butterfly klappt auf: Klinge und zweite Griffhälfte schwingen über die Faust, dann klappt die Griffhälfte unten herum zurück. Ein Hieb bricht das sofort ab. Beide Messer haben dieselben Werte. In der Waffenleiste heißt es weiter „Messer“, welches es ist, steht über der Munitionsanzeige und im Kill-Feed. Wer das Geschenk hat (Sieg gegen die KI auf Schwer), trägt eine Regenbogen-Klinge.

**Kill-Feed** oben rechts: Schütze, Waffen-Symbol (Kopfschüsse mit eigenem Zeichen), Opfer. Im Mehrspieler stehen die Namen in Teamfarben (Rot und Blau), eigene Abschüsse und der eigene Tod sind gelb umrandet. Wer durch die Bombe stirbt, wird dem angreifenden Team zugeschrieben.

Trefferzonen: Kopf (Faktor je Waffe, meist 2,4), Körper und Arme (1), Beine (0,75, dort schützt die Weste nicht). Die Trefferzonen sind etwas größer als die sichtbaren Figuren und Klappziele, damit man leichter trifft.

## Freies Training

- Keine Runden und keine Zeitgrenze: Man übt, so lange man will, und beendet es über die Pause (`Esc` → *Training beenden*).
- Geld ohne Ende: Alles ist gratis und lässt sich jederzeit und überall kaufen (`B`), auch mitten auf der Karte. Zurückgeben geht mit Rechtsklick.
- Die Ersatzmunition geht nicht aus, nachladen muss man trotzdem.
- 10 Klappziele an zufälligen Stellen der Karte, 3 davon fahren hin und her. Jedes Ziel misst beim Aufstellen, wie viel Platz es hat: Bewegliche Ziele fahren nie in Wände, Kisten oder über Kanten, und wo ein umgefallenes Ziel hinten anstoßen würde, rückt es ein Stück nach vorn. Jedes Ziel klappt etwa 2 Sekunden nach dem Umfallen wieder hoch. Oben steht, wie viele man schon umgelegt hat, `Tab` zeigt dazu Zeit, Treffergenauigkeit und Kopfschüsse.
- 100 Lebenspunkte je Ziel, Kopftreffer zählen 2,4-fach (Sturmgewehr: 25 Körper, 60 Kopf).
- **Zieldrohnen** (seit 11.12.2026): Drei feindliche Drohnen mit rotem Blinklicht fliegen auf festen Bahnen (nah über der Karte, eine liegende Acht über die Mitte, weit draußen im großen Kreis in 30 m Höhe), zum Üben mit den Raketenwerfern (der Habicht schaltet auf sie auf) und mit Gewehren. Sie suchen nicht nach einem, eine Abgeschossene zählt wie ein Klappziel und kommt nach 4 Sekunden wieder (`targets` in `src/game/drone.js`).
- Wer sich mit der eigenen Granate oder dem eigenen Luftschlag ausschaltet, ist nach 2 Sekunden wieder am Startpunkt und behält seine Waffen.

Alle Werte (Waffen, Rückstoßmuster, Streuung, Preise, Rundenzeiten, Training) stehen in `src/config.js`.

## Dateien

| Ordner / Datei | Zweck |
|---|---|
| `src/config.js` | Alle Spielwerte an einem Ort |
| `src/game/` | Spielkern, Runden und Geld, Klappziele, 1 gegen 1 mit Bombenmodus (`duel.js`), Team-Spiel (`teams.js`, Teams und Startplätze in `sides.js`), Battle Royale mit Zone (`royale.js`), Beutekisten (`loot.js`) und Beute am Boden (`drops.js`), die Munitionskisten (`ammo.js`), die anderen Spieler im eigenen Spiel (`remote.js`), Kill-Cam und Zuschauen (`killcam.js`), die Abschussserien (`drone.js`, `airstrike.js`, `flight.js`, `heli.js`, `nuke.js`), den Absprung im Battle Royale (`drop.js`) sowie Skins und Aufgaben (`cosmetics.js`) |
| `src/net/` | Verbindung zwischen zwei Browsern (Trystero und Supabase Realtime), Tab-Speicher für den Wiedereinstieg, Liste der offenen Lobbys (`lobbylist.js`) |
| `src/names.js` | Namensfilter: grobe Wörter werden zu „Spieler NN“ |
| `src/ai/` | KI-Spieler: Wegenetz (`nav.js`, mit zusammenhängenden Gebieten: in ein abgeschlossenes Gebiet sucht A* gar nicht erst), Verhalten (`bot.js`), die Verbindung zum Duell ohne Netz (`botnet.js`) und die KI-Spieler im Team-Spiel beim Host (`squad.js`) |
| `src/player/` | Bewegung wie in der Source-Engine (Beschleunigung, Reibung, Luftsteuerung, Ducken) |
| `src/weapons/` | Inventar mit 6 Plätzen, Schießen, Rückstoß, Waffe in der Hand, Granaten, Heilitems und Schutzplatten (`items.js`), Oberflächen der Skins (`finishes.js`) |
| `src/world/` | Karten Hof und Lagerhalle mit Auf- und Abbau (`map.js`), der Hafen (`hafen.js`), die Insel (`insel.js`) mit Büschen, Bäumen und Felsen (`flora.js`), der Uhrturm im Hof (`clocktower.js`), Bauteile für mehrere Karten wie Seecontainer und Gabelstapler (`parts.js`), die Umgebung für die Luftansicht (`landplan.js` plant, `umland.js` ergänzt Kleinteile, `landpaint.js` malt das Luftbild, `landscape.js` baut), sparsame Oberflächen (`simple.js`), Himmel und Licht, Bombenplätze und Bombe (`bombsites.js`) |
| `src/effects/` | Einschusslöcher, Funken, Staub, Leuchtspuren, Explosionen, Atompilz (`nuke.js`) |
| `src/engine/` | Grafik, Physik, Steuerung, Ton (per WebAudio erzeugt, dazu Aufnahmen aus `public/assets/sounds`) |
| `src/ui/` | HUD, Radar (`radar.js`), Kaufmenü, Lobby, Touch-Steuerung (`touch.js`) und die Waffenkammer „Skins & Aufgaben“ (`locker.js`) |
| `blender/` | Python-Skripte, die alle eigenen 3D-Modelle in Blender bauen |
| `scripts/` | Laden der Poly-Haven-Dateien und Aufruf von Blender |
| `public/assets/` | Fertige Modelle, Texturen und Himmel, die das Spiel lädt |

## 3D-Modelle und Texturen

- **Eigene Modelle** (Waffen mit Händen, Granaten, Kisten, Klappziel, Soldat, dazu Bomber, Atombombe, Drohne, Kampfhubschrauber (`blender/apache.py`), Transportflugzeug C-130 und Fallschirm in `blender/fluggeraet.py`) entstehen per Skript in Blender:

  ```
  npm run models
  npm run models -- --preview
  npm run models -- wolf natter
  npm run models -- texturen
  ```

  Mit `--preview` legt Blender Vorschaubilder in `blender/preview/` ab (für die Pistolen zusätzlich eine größere Ansicht von links hinten, so wie man sie im Spiel sieht). Blender wird unter `C:\Program Files\Blender Foundation` gesucht, sonst über die Umgebungsvariable `BLENDER`.

  Die Oberflächen von Natter, Karambit und Butterfly (geschliffener Stahl, mattierter Kunststoff, Griffnarbung, G10) rechnet das Skript selbst als kleine, kachelbare Texturen aus (`tex_brushed`, `tex_grain`, `tex_stipple` in `blender/lib.py`), es braucht dafür keine Fremddateien. Schrift wie die Gravur „NATTER 9x19“ entsteht mit `text_mesh`. Teile, deren Name mit `Hand`, `Wrist` oder `Sleeve` beginnt, gelten als Arm und fehlen bei der Figur des Gegners.

  **Gemeinsame Oberflächen aller Waffen** (seit 02.10.2026): Sechs kachelbare Texturen rechnet `npm run models -- texturen` aus (`weapon_surfaces` in `blender/lib.py`) und legt sie unter `public/assets/textures/waffen/` ab, zusammen rund 350 KB: *Abnutzung* (Waffenstahl mit feinem Korn, Fingerabdrücken, Ölflecken und Kratzern), *gebürstet* (Stahl), *Korn* (Kunststoff, Gummi, Handschuh), *Holz* (Maserung mit Spätholz und Poren), *Narbung* (Schaft des Adler) und *Stoff* (Ärmel). Jede hat drei Bilder: `col` und `arm` enthalten nur Faktoren knapp unter 1 auf Farbe und Rauheit, Grundfarbe, Rauheit und Metall bleiben im Material aus Blender. So reicht ein Satz für alle Waffen (einmal geladen, einmal im Grafikspeicher), und eine Waffe in fremder Hand, die ohne Texturen zu einem Mesh zusammengefasst wird (`flattenParts`), sieht fast gleich aus und braucht nicht mehr Zeichenaufrufe. Welches Material welche Oberfläche bekommt, steht in `src/weapons/surfaces.js`. Dazu kommen **abgegriffene Kanten**: Der Shader erkennt gerundete Kanten an ihrer Krümmung (Änderung der Flächenrichtung je Meter, gilt auf jede Entfernung gleich) und lässt dort fleckig blanken Stahl, helleres Holz oder abgewetzten Kunststoff durchscheinen (Flecken aus dem roten Kanal von `arm`). Dafür bekommen alle Teile der Waffen Textur-Koordinaten (Box-Projektion, 10 cm pro Kachel, längs zur Waffe), die Modelldateien sind dadurch zusammen etwa 0,9 MB größer. Skins ersetzen Farbe und Rauheit, das Relief bleibt.

  Die Waffe in der Hand wird mit einer entsättigten Kopie des Himmels beleuchtet, damit schwarze Waffen schwarz und nicht dunkelblau wirken.

- **Die F-22 ist ein fremdes Modell** (seit 24.12.2026, Finns Wunsch: dieselbe wie in den Kurzvideos): „F-22 Raptor - Fighter Jet - Free“ von bohmerang auf [Sketchfab](https://sketchfab.com/3d-models/f-22-raptor-fighter-jet-free-508de5c48845456bb033fb267ebe1d1e), Lizenz [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). Das heißt: **nur solange das Spiel nichts einbringt** (keine Werbung, kein Verkauf). Der Name steht im Hauptmenü und in `public/lizenzen/f22.txt`.
  - `blender/f22.py` macht daraus `f22.glb` (18,92 m lang, 28.680 Dreiecke, 1,3 MB). Die Ausgangsdatei liegt nicht im Projekt, ihr Ort steht oben im Skript (`F22_QUELLE`).
  - **Ersatz ohne Einschränkung:** `blender/f22_eigen.py` baut eine eigene F-22. Soll das Spiel einmal Geld einbringen, in `blender/fluggeraet.py` `build_f22` von dort laden und das Modell neu bauen.

- **Texturen, Himmel und Requisiten** kommen von [Poly Haven](https://polyhaven.com) (CC0, frei nutzbar). `npm run assets` lädt alles herunter, danach verkleinert `npm run textures` die Texturen (JPEG-Qualität 85, gleiche Auflösung, rund ein Viertel der Dateigröße). Die Requisiten landen als Quelle in `assets-src/` (nicht im Repo). `npm run models` macht daraus die optimierte `public/assets/models/props.glb` (etwa 1.000 Dreiecke und 512er-Texturen pro Requisit).

## Grafik und Leistung

**Neu seit 23.12.2026:** Gras auf den Wiesen der Insel (ab „Niedrig“, je Stufe dichter, `src/world/gras.js`), Möwen (`moewen.js`), Brandung am Ufer (`water.js`), Explosionen mit Feuerball und Rauchsäule (`effects.js`). Ab „Hoch“ leuchten Feuer und Blitze nach. **Ultra** ist eine neue Stufe für starke Grafikkarten (doppelte Auflösung, sehr feine Schatten, dichtes Gras) und wird nie von selbst gewählt. Gemessen auf dem Intel-Chip in 1920 x 1080 gegen den Stand davor: „Sehr niedrig“ und „Niedrig“ unverändert (höchstens 3 % mehr auf der Insel), „Hoch“ rund 15 % langsamer.

Voreingestellt ist **Automatisch** (seit 30.11.2026): Beim ersten Laden zeichnet das Spiel hinter dem Ladebildschirm ein paar Probebilder, misst, was der Rechner schafft, und wählt danach Grafikstufe und Auflösung. So ist es von der ersten Sekunde an flüssig, statt erst hoch anzufangen und dann herunterzuregeln. Das Ergebnis steht im Browser (`feuer-frei-leistung`) und gilt 21 Tage, solange Grafikchip und Bildschirmgröße passen. Starke Grafikkarten (am Namen erkannt) überspringen die Messung. In den Einstellungen gibt es:

| Stufe | Was sie macht |
|---|---|
| Sehr niedrig | für schwache Grafikchips: sparsame Oberflächen der Arena (nur Farbe, Sonne und Schatten, `src/world/simple.js`), kein Licht von Mündungsfeuer und Explosionen, weniger Partikel, einfacherer Raumklang |
| Niedrig | ohne Kantenglättung und Umgebungsverdeckung, Schatten der Arena werden nur einmal berechnet (Bewegliches wirft keinen Schatten), wenig Texturfilterung |
| Mittel | Schatten in jedem Bild, 2-fache Kantenglättung, weiche Ränder an Blättern und Halmen |
| Hoch | dazu Umgebungsverdeckung (weiche Kontaktschatten), schärfere Schatten, höhere Auflösung auf hochauflösenden Bildschirmen, Feuer und Blitze leuchten nach |
| Ultra | für starke Grafikkarten: jeder Bildschirmpunkt feiner berechnet (1,3-fache Auflösung, auf 4K die volle), Schatten, die mit dem Abstand weicher werden, Sonnenstrahlen, Wolkenschatten, feinste Bäume und sehr dichtes Gras |

Dazu die **Auflösung** (Automatisch, 100 %, 85 %, 70 %, 50 %, 35 %): weniger Pixel sind der größte Hebel für schwache Grafikchips, das Bild wird dafür etwas unschärfer. Bei **Automatisch** regelt das Spiel beim Spielen nach (`src/engine/leistung.js`): Es misst, wie lange die Grafikkarte wirklich braucht, und geht nur dann herunter, wenn weniger Pixel auch helfen.

Was sonst noch Zeit spart: Der Himmel wird zuletzt gezeichnet (nur wo nichts davor ist), auf schwachen Chips zeichnet das Spiel direkt auf die Leinwand ohne Zwischenbild, die KI rechnet 60-mal statt 120-mal pro Sekunde, und an der Kamera hängt nur die Waffe in der Hand. Gemessen auf der Intel UHD eines Laptops in Full HD, ohne Grenze durch den Bildschirm: Hof 103 → 129 Bilder pro Sekunde auf Niedrig und 368 auf Sehr niedrig; mit künstlich sechsfach gebremstem Prozessor 1 gegen 1 36 → 64 und 4 gegen 4 als Host 20 → 30. Nachmessen: `scripts/testlauf/leistung.mjs` (startet ein eigenes Chrome auf dem schwachen Grafikchip)

**Die Figur im Hauptmenü** (seit 04.12.2026) zeichnet das Spiel wie die Waffe in der Hand in einem zweiten Durchgang vor der Karte (`setShowcase` mit `stage` in `src/game/game.js`, dasselbe Modell wie in der Vorschau unter Charakter). Wo sie steht und wie groß sie ist, legt allein das CSS fest: Sie füllt das leere Feld `#menu-figur` (`index.html`, Aufbau als Raster in `src/style.css`), `_fitStage` rechnet in jedem Bild aus, wie weit sie dafür vor der Kamera stehen muss. Gezeichnet wird sie mit engem Sichtfeld (30° statt 54°, wie mit einem Teleobjektiv), sonst wirkt sie verzerrt; ein weicher runder Schatten unter den Füßen hält sie am Boden. Ist das Feld zu klein oder am Handy aus dem Bild gescrollt, wird sie gar nicht gezeichnet. Ihre Shader übersetzt das Spiel beim Laden mit (`warmup`), sonst hinge das erste Bild des Menüs. Auf 1440p- und 4K-Bildschirmen wächst das Menü mit (`zoom` 1,3 bzw. 1,8), sonst stünden winzige Knöpfe neben der großen Figur. Gemessen auf der Intel UHD in Full HD, Grafik Niedrig, ohne Grenze durch den Bildschirm (`node scripts/testlauf/leistung.mjs --menu`, misst jede Karte einmal mit und einmal ohne Figur): Die Figur kostet den Grafikchip 0,7 bis 0,9 ms pro Bild (Hof 5,9 → 6,5 ms, Lagerhalle 8,7 → 9,5 ms, Hafen 8,7 → 9,4 ms). Abwechselnd gemessen sind das im Mittel 141 statt 162 Bilder pro Sekunde auf dem Hof und 135 statt 156 am Hafen, in einer einzelnen Messung auf Lagerhalle und Hafen 80 statt 120. Selbst dann bleibt das Menü weit über 60 Bildern pro Sekunde, auf einem 60-Hz-Bildschirm ändert sich nichts.

**Shader vorab übersetzen:** Beim Laden und nach jedem Kartenwechsel übersetzt das Spiel alle Shader auf einmal (`precompile` in `src/game/game.js`): Arena, Figuren mit allen Waffen, Mündungsfeuer, Funken, Granaten, Rauch und Jet. Sonst übersetzt sie der Browser erst, wenn etwas zum ersten Mal zu sehen ist, und das Bild hängt kurz (auf einer RTX 4060 13 bis 17 ms, auf schwachen Laptops ein Vielfaches). Übersetzt wird für den Zwischenpuffer, in den das Spiel zeichnet: Die Fassung für die direkte Ausgabe auf den Bildschirm ist eine andere und wurde bis zum 30.09.2026 umsonst übersetzt (gut 20 Shader), die richtigen kamen erst mitten im Spiel dazu. Nach einem Kartenwechsel läuft das Übersetzen neben dem Spiel her; bis es fertig ist (meist Bruchteile einer Sekunde, höchstens 3 s), bleibt das letzte Bild stehen, statt dass alles stillsteht.

**Mehr als 60 Bilder pro Sekunde** gibt es im Browser nur auf einem Bildschirm, der mehr kann: Der Browser zeichnet höchstens so oft, wie der Bildschirm das Bild erneuert (60, 144, 180 Hz …). Welche Bildrate der Browser liefert, zeigt z. B. https://www.testufo.com.

Die Waffe in der Hand federt bei Mausbewegungen leicht nach. Diese Feder wird in Schritten von höchstens 1/120 Sekunde gerechnet, damit sie auch bei wenigen Bildern pro Sekunde ruhig bleibt (vorher schaukelte sie sich unter 30 Bildern pro Sekunde auf: die Waffe sprang auf und ab und verschwand dann ganz).

Damit das Spiel sparsam bleibt: Teile, die sich gemeinsam bewegen und dasselbe Material haben, werden beim Laden zu einem Mesh zusammengefasst (`src/engine/merge.js`). Einschusslöcher und Rauchschwaden sind je ein Instanz-Mesh, also ein Zeichenaufruf statt vieler.

**Figuren der anderen Spieler** sind besonders sparsam gebaut, damit auch 4 gegen 4 flüssig läuft:

- Der Körper ist ein biegsames Modell (`SkinnedMesh`, `src/game/figur.js`) aus drei Netzen, also 3 Zeichenaufrufe: Uniform (Skins), Helm mit Armbinden (Teamfarbe) und Ausrüstung mit Kopf und Händen. Alle drei teilen sich ein Bildblatt von 1024 × 1024 Punkten (Bemalung, Relief, Rauheit und Verdeckung). Es gibt zwei Fassungen: fein (rund 20.200 Dreiecke, mit Relief) auf „Hoch“ und „Ultra“ bis 15 m Abstand und im Menü, grob (rund 6.300, ohne Relief) überall sonst. Die alte Figur (bis 26.12.2026) hatte 8.004.
- Arme und Beine stellt das Spiel von Hand und Fuß her: Die rechte Hand liegt am Griff, die linke dort, wo sie auch in der Ego-Ansicht dieser Waffe anfasst, der Fuß steht flach auf dem Boden, und die Beine laufen in die Richtung, in die sich die Figur bewegt. Gelenke und Trefferzonen sind dieselben wie vorher.
- Gebaut wird die Figur mit `blender/soldat.py` (`blender --background --python blender/soldat.py`, mit `-- falten` auch die Stoffsimulation neu). Das Skript rechnet Formen und Bemalung aus Formeln, wirft die Falten von Hose und Ärmeln mit der Stoffsimulation von Blender (Ergebnis in `blender/soldat/falten.npz`) und schreibt `soldier.glb` samt Bildern.
- Die Waffe in fremder Hand ist ganz zusammengefasst (`flattenParts`): nur Teile mit Skin oder Textur bleiben für sich, meist 2 bis 4 Zeichenaufrufe statt bis zu 15. In der Hand hängt nur die Waffe, die der Spieler gerade trägt, die anderen sind nicht im Szenengraph.
- Die Geometrie teilen sich alle Figuren. Gemessen im 4 gegen 4 auf dem Hof: 87 statt 245 Zeichenaufrufe pro Bild, 312 statt 1.688 Knoten im Szenengraph, das Zeichnen selbst dauert etwa halb so lang.

Die Leinwand ist auf geringe Verzögerung eingestellt (`desynchronized`). Dabei kann der Browser Zwischenstände anzeigen, deshalb wird jedes Bild erst im Hintergrund fertig zusammengesetzt und dann in einem Zug ausgegeben. Direkt in mehreren Durchgängen ins sichtbare Bild zu zeichnen führt zu Flackern.

### Winter im Hof (seit 24.12.2026)

Von Dezember bis Februar liegt auf der Karte Hof Schnee, und ein paar Flocken fallen. Unter Dächern bleibt es trocken. Abschalten: *Einstellungen → Schnee im Hof*. Zum Ansehen außerhalb der Zeit `?winter` an die Adresse hängen, `?sommer` für das Gegenteil.

- **Nur Farbe:** Was nach oben zeigt und kein Dach über sich hat, wird weiß (`uSnow` in `shade.js`, `simple.js` und `landscape.js`, gesteuert von `winter.js`). Wege, Deckung und Treffer bleiben gleich, jeder Mitspieler sieht seine eigene Einstellung.
- **Flocken:** ein Zeichenaufruf, auf „Sehr niedrig“ 350 Stück, auf „Niedrig“ 700, sonst 1.100.

### F-22 (seit 24.12.2026)

`src/game/f22.js` ergänzt das Modell um Nachbrenner mit Stoßwellen, Wirbel an den Flügelspitzen und eine Dampfwolke beim Hochziehen. Nach dem Feuerstoß legt sie sich in die Kurve und steigt weg.

**Leistung mit Schnee und F-22**, alte und neue Fassung abwechselnd auf dem Intel-Chip bei 1920 × 1080 gemessen (Zeit der Grafikkarte pro Bild in ms, zwei Durchläufe, Mittelwert). Die Unterschiede liegen in der Schwankung der Messung:

| Karte | Niedrig vorher | Niedrig jetzt | Sehr niedrig vorher | Sehr niedrig jetzt |
| --- | --- | --- | --- | --- |
| Hof (Schnee) | 8,5 | 8,4 | 4,2 | 4,0 |
| Insel | 9,7 | 9,6 | 4,8 | 4,5 |

### Neue Grafik aus Blender (seit 26.12.2026)

Finns Wunsch vom 25.12.2026: Grafik überall so gut wie möglich, vor allem Bäume, Büsche, Wiesen, die Umgebung und die Battle-Royale-Insel, ohne dass die niedrigen Stufen langsamer werden. Alles ist selbst gebaut, nichts heruntergeladen. Vorbild ist die Mittelmeerküste (Korsika, Sardinien, Kreta). Deckung, Wege, Kollision und Netz-Protokoll sind unverändert.

| Bereich | Blender-Skript | Im Spiel |
|---|---|---|
| Pinien, Ölbäume, Zypressen, Palmen | `baeume.py` | `src/world/baeume.js`, Blätter in `laub.js`, Wind in `wind.js` |
| Büsche, Felsen | `buesche.py`, `fels_textur.py` | `buesche.js`, `felsen.js` |
| Wiese, Wege, Pflaster, Blumen, Lavendel | `wiese.py` | `gras.js`, `boden.js`, `bodenkarte.js`, `feld.js` |
| Dorf, Kirche, Burg, Scheune, Hafen der Insel | `haeuser.py` | `haeuser.js`, `orte.js`, `haeuserglsl.js` |
| Hof, Lagerhalle, Hafen | `arenen.py` | `hofbau.js`, `hallenbau.js`, `hafenbau.js`, `stahlbau.js`, `clocktower.js`, `kai.js` |
| Himmel und Meer | `himmel.py`, `meer.py` | `himmel.js`, `water.js` |
| Berge, Orte und Inseln am Horizont | `fernsicht.py`, `ferninseln.py`, `fern_bilder.py` | `panorama.js`, `landscape.js` |
| Explosionen, Rauch, Feuer, Mündungsfeuer, Einschusslöcher | `effekte.py`, `flammen.py` | `src/effects/sprites.js`, `muendung.js`, `effects.js`, Rauch- und Brandgranate in `src/weapons/grenades.js` |

- **Effekte:** Feuerball, Qualm und Staub sind Gas-Simulationen aus Blender, als Bildfolgen auf einem Blatt (`atlas.webp`, für Niedrig und Sehr niedrig `atlas_klein.webp`). Gespeichert sind Licht von rechts, links und oben sowie die Dichte, das Spiel beleuchtet den Rauch damit mit seiner eigenen Sonne. Die Rauchgranate deckt so viel und so lange wie vorher (über 24 Wolken gemessen).
- **Je Stufe andere Feinheit:** Bäume, Büsche und Halme gibt es in mehreren Fassungen, die mit dem Abstand und der Grafikstufe wechseln. Büsche, hinter denen man hockt, verdecken auf jeder Stufe etwa gleich viel.
- **Warum es trotzdem schneller ist:** Himmel und Berge kommen aus fertigen Bildern statt aus Rechnungen je Bildpunkt, feste Schatten werden einmal gezeichnet, und die unteren Stufen bekommen eigene, sparsame Oberflächen.
- **Keine Schattenvergleiche im Vertex-Shader:** Die Halme lasen zuerst direkt in der Schattenkarte nach. Auf NVIDIA stürzte damit der Grafikprozess von Chrome ab. Jetzt zeichnet das Spiel Sonne und Schatten am Boden einmal als Bild von oben (`sonnenKarte` in `gras.js`), und die Halme schlagen dort nach.
- **Laden:** Die Bodenkarte der Insel rechnet ein Web Worker, während man noch im Menü ist (`bodenwerk.js` ruft `bodenmaler.js`, die Texturen macht `bodenkarte.js`). Das Himmelslicht ist klein (1024 breit); Sonne und Streulicht stehen fertig in `himmelslicht.js`, weil das kleine Bild den Glanz um die Sonne nur halb so stark enthielte. Beides schreibt `node scripts/himmel-klein.mjs <Original.hdr>`. Shader-Fehlerprotokolle liest das Spiel nur beim Entwickeln (`renderer.js`), im fertigen Spiel kostete das beim Laden der Insel über eine Sekunde.
- **Texturen:** Die großen Fassungen (`*_fein`) lädt das Spiel erst ab der Stufe, die in `FEIN` (`assets.js`) steht.

**Durchscheinende Container** (gemeldet und behoben am 26.12.2026): Auf Hoch und Ultra lagen die Umrisse von Gegnern, Kisten und Kanten, die hinter einem Container standen, als dunkle Schatten auf dessen Wand. Die Umgebungsverschattung ließ alle Materialien mit ausgestanzten Stellen weg, gedacht war das für Laub, betroffen waren aber auch Container, Türen und Bauteile (`teile`, `bau`). Jetzt zeichnet sie diese mit einem eigenen Material mit, das die Löcher kennt (`normalenMitLoechern` in `src/engine/renderer.js`). Neue feste Materialien mit `alphaTest` brauchen dafür `userData.wand = true`. Außerdem haben gestapelte Container jetzt einen Boden, durch die Fuge darunter sah man vorher hindurch.

**Gemessen** (25. und 26.12.2026, Rechenzeit der Grafikkarte je Bild in ms, Intel-Grafik eines Laptops, vorher → jetzt, noch ohne die neuen Effekte):

| Karte | Sehr niedrig | Niedrig | Mittel |
|---|---|---|---|
| Hof | 4,0 → 3,8 | 9,1 → 5,9 | 29,9 → 24,2 |
| Lagerhalle | 4,0 → 3,9 | 10,0 → 5,6 | 28,9 → 21,1 |
| Hafen | 5,2 → 4,0 | 12,6 → 5,7 | 31,3 → 19,9 |
| Insel | 4,8 → 4,3 | 11,1 → 6,5 | nicht gemessen |

Fünf Explosionen mit Rauch zugleich kosten je nach Stufe 1,5 bis 2,5 ms statt 1,9 bis 2,9 ms. Auf einer RTX 4060 brauchte Hoch 2,8 bis 4,8 ms, Ultra 7,4 bis 11,2 ms (Insel am meisten; ob Ultra dort dauerhaft über 100 Bilder schafft, ist noch nicht ungestört gemessen). Zu laden sind 28,4 statt 25,5 MB.

### Hände und Waffen in der Ich-Ansicht (seit 01.01.2027)

Finns Wunsch: bessere Hände in der Ich-Ansicht und echtere Waffen, zuerst die Raketenwerfer. Zielen, Schaden, Nachladen und Netz-Protokoll sind unverändert.

- **Hände:** Statt Klötzen eine Hand im Einsatzhandschuh mit fünf einzelnen Fingern, Knöchelschutz, Nähten und Klettverschluss, dazu ein Ärmel mit Falten (er trägt weiter den Spieler-Skin). `blender/hand.py` baut Form und Haut (`haende.glb`), `blender/griffe.py` legt die Finger an jede Waffe an und schreibt die Winkel nach `src/weapons/griffe.js`. Das Spiel rechnet daraus beim Laden feste Netze (`src/weapons/haende.js`), beim Spielen kostet das nichts. Ändert sich die Form einer Waffe, `griffe.py` für sie neu laufen lassen: `blender --background --python blender/griffe.py -- wolf`.
- **Nashorn und Habicht** sind neu nach RPG-7 und FIM-92 gebaut, mit gemalter Haut (`blender/werfer.py`, `waffen_bau.py`, `waffen_haut.py`). Die Rakete im Flug ist dieselbe wie im Rohr.
- **Wolf, Luchs und Keiler** haben nach AKM, M4 und Remington 870 gerundete Gehäuse, Nieten, Hebel, Auswurffenster und geformte Schäfte bekommen (`blender/waffen_fein.py`).
- **Zwei Fassungen:** Teile mit der Endung `Fein` sieht nur der Schütze selbst (ab Mittel), Teile mit `Grob` alle anderen, dazu Niedrig und Sehr niedrig (`src/weapons/fassung.js`). Neue Teile dürfen nicht mit `Hand`, `Wrist` oder `Sleeve` anfangen.

| Ich-Ansicht | Zeichenaufrufe | Dreiecke ab Mittel | Dreiecke Niedrig |
|---|---|---|---|
| Nashorn | 16 → 7 | 10.068 → 28.998 | 10.068 → 5.192 |
| Habicht | 14 → 7 | 7.068 → 27.278 | 7.068 → 4.816 |
| Wolf | 9 → 9 | 6.068 → 22.970 | 6.068 → 5.844 |
| Luchs | 13 → 13 | 6.542 → 21.524 | 6.542 → 6.318 |
| Keiler | 14 → 13 | 6.236 → 21.302 | 6.236 → 6.012 |

Bei den übrigen Waffen kommen ab Mittel nur die Hände dazu (rund 5.000 Dreiecke je Arm). Zu laden sind rund 2 MB mehr. Bilder pro Sekunde sind nicht gemessen.

### Umgebung, Wasser und Licht (seit 22.12.2026)

- **Landschaft aus der Luft** (`umland.js`, seit 01.01.2027): Hof, Lagerhalle und Hafen haben rundherum jetzt Schneewehen mit durchschauender Erde, Büsche, Felsgruppen mit Geröll, Felder mit Furchen, Mauern oder Hecken, Felswände mit Gesteinsschichten, Strommasten, Höfe und parkende Autos. `umland.js` plant diese Kleinteile, `landpaint.js` malt ihre Schatten ins Luftbild, `landscape.js` baut sie. Nichts davon ist höher als 8 m, denn der Hubschrauber bleibt draußen mindestens 9 m über dem Boden. Sehr niedrig und Niedrig zeigen weniger und einfachere Teile.
- **Rundblick** (`src/world/panorama.js`): Berge, Orte, Wälder und Inseln sieht man jetzt auch vom Boden aus. Die Landschaft wird beim Laden der Karte einmal in alle vier Richtungen aufgenommen, und der Himmel zeigt diese Aufnahme. Beim Spielen kostet das nur einen Blick in eine weitere Textur. Beim Laufen verschiebt sich der Hintergrund mit. Was näher als 95 m steht (Häuser, Palmen hinter den Mauern), ist echt gebaut (`landscape.js`, Gruppe `near`).
- **Wasser** (`water.js`): Wellen, Spiegelung des Himmels, Glitzern der Sonne, helleres Ufer.
- **Schatten in Ecken** (`shade.js`): Beim Bau der Karte entsteht ein Plan von oben (wo stehen Wände, wo ist ein Dach). Daraus dunkeln alle Wände und Böden dort ab, wo sie sich treffen, dazu etwas Schmutz am Sockel.
- **Farben** (`look.js`): Schatten etwas kühler, Licht etwas wärmer, und der Nebel wird vor der Farbkurve verrechnet (vorher gab es auf schwachen Geräten einen dunklen Streifen am Horizont).
- **Kantenglättung:** Steht die Grafik auf „Automatisch“ und die Grafikkarte ist stark, kommt 4-fache Kantenglättung dazu (auf der RTX 4060 gut 1 ms).
- **Leistung**, alte und neue Fassung abwechselnd auf dem Intel-Chip bei 1920 × 1080 gemessen (Zeit der Grafikkarte pro Bild in ms, zwei Durchläufe, Mittelwert):

| Karte | Niedrig vorher | Niedrig jetzt | Sehr niedrig vorher | Sehr niedrig jetzt |
| --- | --- | --- | --- | --- |
| Hof | 7,8 | 8,2 | 3,6 | 4,2 |
| Lagerhalle | 8,6 | 9,3 | 3,1 | 3,9 |
| Hafen | 9,3 | 8,6 | 3,8 | 4,2 |
| Insel | 9,8 | 9,2 | 4,3 | 4,7 |

## Datenschutz und Nutzungsbedingungen

Seit dem 03.10.2026 gibt es [Datenschutzerklärung](public/datenschutz.html) und [Nutzungsbedingungen](public/nutzungsbedingungen.html), beide deutsch und englisch auf einer Seite (öffnen in der Sprache des Spiels, `#de`/`#en` erzwingt eine). Verlinkt sind sie im Hauptmenü unter dem Infotext und beim Anlegen eines Kontos. Verantwortlich ist Finn Marinov, Kontakt per E-Mail (siehe Seite).

Die Erklärung beschreibt alle Datenflüsse. Ändert sich daran etwas, muss sie mit:
- **GitHub Pages:** speichert die IP-Adresse der Besucher zur Sicherheit.
- **Browser-Speicher:** Einstellungen, Fortschritt, Notizen, Name, Konto-Schlüssel; keine Cookies.
- **Zähler:** nur Datum, Spiel und Herkunfts-Domain.
- **Mehrspieler:** Direktverbindung über Trystero. Die Mitspieler sehen die IP-Adresse; die Verbindungsangebote laufen AES-GCM-verschlüsselt über Supabase Realtime (bis Protokoll 12 über öffentliche Nostr-Relais); die STUN-Server von Google und Cloudflare sehen die IP-Adresse. Rückfall und Lobby-Liste laufen über Supabase Realtime und werden nur weitergeleitet.
- **Konto:** liegt bei Supabase Pte. Ltd., mit Auftragsverarbeitung und Standardvertragsklauseln.

**Schrift:** Das Spiel lädt keine Schriftdatei mehr. Es nimmt Schriften, die auf den Geräten schon liegen (Windows: Bahnschrift, Android: Roboto, sonst die des Systems), die Liste steht als `--schrift` in `src/style.css`. Damit geht beim Laden auch keine IP-Adresse an einen Schriften-Dienst.

## Oberfläche: Marineblau, ein Orange, Bilder aus dem Spiel

Seit 27.12.2026 (davor sahen die Menüs wie Scheibenkarton aus). Drei Dateien teilen sich die Arbeit: `src/style.css` (Farben, Schrift, Farbmuster der Skins), `src/menues.css` (alle Menüs) und `src/hud.css` (Anzeige im Spiel, Kaufmenü, Touch-Knöpfe).

- **Orange heißt: Hauptaktion oder gewählt.** Es steht nur dort. Wiederkehrendes Zeichen ist der schräge Balken, der von links hereinfährt: am Mehrspieler-Bild immer, bei den anderen Spielmodi beim Darüberfahren, dazu an der Hauptaktion jeder Tafel und an der gewählten Karte. Die Schrift darauf ist dunkelblau, Weiß wäre auf dem Orange zu schwach zu lesen (Kontrast 3,3 statt 5,3 zu 1).
- **Weiß gefüllt** ist, was gerade rechts zu sehen ist (Charakter und Kisten), ein oranger Haken sitzt an dem, was man trägt.
- **Bilder:** Karten, Spielmodi, Waffen im Kaufmenü und die Waffenkiste sind im Spiel aufgenommen und liegen in `public/assets/menue` (webp, zusammen unter 250 KB). Im HTML stehen sie als `data-bild`; `ladeBilder()` in `main.js` holt sie erst, wenn das Hauptmenü steht. Ändern sich Karten oder Waffen stark, nimmt man sie neu auf.
- **Anzeige im Spiel:** weiße Schrift direkt über der Welt mit weichem Schatten, keine Kästen. Orange sind nur Striche und Zeichen am Eigenen, Rot heißt immer Gefahr. Blaue Tafeln gibt es nur, wo man anhält und liest (Kaufmenü, Statistik, am Handy die Listen).
- **Angaben nebeneinander** („Hof, nur Pistolen, Kaufzeit läuft“) trennt im Quelltext ` · `, gezeigt werden sie als einzelne Stücke mit Abstand (`angaben()` in `i18n.js`).
- **Große Bildschirme:** `--z` vergrößert die Menüs, `--g` die Anzeige im Spiel.
- **Anzeige aus:** Solange ein Menü offen ist, hat `body` die Klasse `im-menue` (`show()` in `main.js`).

## Zähler für Seitenaufrufe

`src/net/zaehler.js` meldet bei jedem Laden der Seite einen Aufruf an die eigene Supabase-Datenbank. Gespeichert werden nur **Datum und Herkunft** (der Hostname der verweisenden Seite, z. B. `itch.io`) – keine IP, kein Cookie, nichts Personenbezogenes. Auf `localhost` zählt es nicht mit.

Einmalig in Supabase anzulegen (SQL-Editor):

```sql
create table if not exists aufrufe (
  tag date not null default current_date,
  quelle text not null default 'direkt',
  anzahl integer not null default 0,
  primary key (tag, quelle)
);

alter table aufrufe enable row level security;

create or replace function seite_aufgerufen(p_quelle text default 'direkt')
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into aufrufe (tag, quelle, anzahl)
  values (current_date, coalesce(nullif(p_quelle, ''), 'direkt'), 1)
  on conflict (tag, quelle) do update set anzahl = aufrufe.anzahl + 1;
end;
$$;

grant execute on function seite_aufgerufen(text) to anon;
```

Auswerten im SQL-Editor:

```sql
select tag, sum(anzahl) as aufrufe from aufrufe group by tag order by tag desc;
select quelle, sum(anzahl) as aufrufe from aufrufe group by quelle order by aufrufe desc;
```

## Veröffentlichen (GitHub Pages)

Repository: `Feuer_Frei` von `finnmarinov-lgtm`, spielbar unter https://feuerfrei.fmcode.de/

Zweiter Ort: die itch.io-Seite https://fm323.itch.io/feuer-frei mit demselben Build zum Mitspielen. Sie wird nicht automatisch aktualisiert – nach größeren Änderungen dort ein neues Zip aus `dist` hochladen. Wichtig: Das Zip nicht mit `Compress-Archive` packen (schreibt Backslashes in die Pfade, itch entpackt es dann falsch und das Spiel bleibt im Ladebildschirm hängen), sondern zum Beispiel mit Python `zipfile` und Schrägstrichen.

Einladungslinks für den Mehrspieler-Modus funktionieren nur auf GitHub Pages zuverlässig; im itch-Fenster läuft das Spiel in einem Rahmen, dort geht der Lobby-Code zum Eintippen.

Jeder Push auf `main` baut das Spiel automatisch neu und veröffentlicht es (`.github/workflows/pages.yml`). Den Stand sieht man im Repo unter *Actions*.

Lokal bauen und ansehen:

```
npm run build
npm run preview
```

Der Ordner `dist/` enthält die fertige Seite. Die Pfade sind relativ, sie läuft also auch in einem Unterordner.
