import * as THREE from 'three';
import { KNIFE_SKINS, MOVE, STREAKS, STREAK_IDS, TEAM_KNIFE, TICK, WEAPONS } from '../config.js';
import { mergeByMaterial } from '../engine/merge.js';
import { nurFein, nurGrob } from '../weapons/fassung.js';
import { setupEnvironment } from '../world/environment.js';
import { Panorama } from '../world/panorama.js';
import { WATER_TIME } from '../world/water.js';
import { Landscape } from '../world/landscape.js';
import { Arena, MAP, MAPS, SPAWN, setMap, karteVorrechnen } from '../world/map.js';
import { setClockSource } from '../world/clocktower.js';
import { BombSites } from '../world/bombsites.js';
import { Effects } from '../effects/effects.js';
import { opticTint } from '../effects/toenung.js';
import { Targets } from './targets.js';
import { Training } from './match.js';
import { Duel } from './duel.js';
import { TeamMatch } from './teams.js';
import { RoyaleMatch } from './royale.js';
import { RemotePlayer } from './remote.js';
import { Figur, figurenStufe, menuHaltung } from './figur.js';
import { KillCam } from './killcam.js';
import { Airstrikes } from './airstrike.js';
import { Drones } from './drone.js';
import { Flight } from './flight.js';
import { Heli } from './heli.js';
import { Drop } from './drop.js';
import { Nuke } from './nuke.js';
import { FreeLook } from './freelook.js';
import { Banana } from './banana.js';
import { AmmoCrates } from './ammo.js';
import { LootCrates } from './loot.js';
import { SupplyDrops } from './supply.js';
import { Covers } from './deckung.js';
import { Grass } from '../world/gras.js';
import { windTick } from '../world/wind.js';
import { Gulls } from '../world/moewen.js';
import { Winter } from '../world/winter.js';
import { Drops } from './drops.js';
import { Tanks } from './tank.js';
import { Medals } from './medaillen.js';
import { Player } from '../player/player.js';
import { Viewmodel } from '../weapons/viewmodel.js';
import { WeaponSystem } from '../weapons/weapons.js';
import { Grenades } from '../weapons/grenades.js';
import { Rockets } from '../weapons/rockets.js';
import { Flares } from './flares.js';
import { Hud } from '../ui/hud.js';
import { BuyMenu } from '../ui/buymenu.js';
import { applyFinish, tickFinishes } from '../weapons/finishes.js';
import { PAINT, SLEEVE, cleanLoadout, cleanLooks, skinOf } from './cosmetics.js';
import { AutoScale, choose, gpuName, loadResult, probe, saveResult, strongName } from '../engine/leistung.js';
import { LEVEL, QUALITY } from '../settings.js';
import { refine } from '../engine/assets.js';

const _look = new THREE.Vector3();

const DEG = Math.PI / 180;
const MAX_TICKS = 10;
// Markieren: so weit reicht der Strahl, so oft darf man (Sekunden)
const PING_RANGE = 150;
const PING_EVERY = 0.5;
// eigenes Ziel im Battle Royale: auch aus dem Flugzeug bis zum anderen Ende der Insel
const MARK_RANGE = 700;
// Kamera und Nebel am Boden und in der Luftansicht (Bomber, Atombombe von weitem): [nah, fern, Nebel ab, Nebel bis]
// (am Boden reicht die Sicht weit in den Himmel: ein feindlicher Bomber kommt aus über einem Kilometer)
const VIEW_GROUND = [0.03, 5200, 60, 220];
const VIEW_AIR = [0.8, 5200, 620, 3300];
const _eye = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _licht = new THREE.Vector3();
// Hauptmenü: so steht die eigene Figur da (zum Betrachter, etwas zur Seite gedreht), um diese Richtung
// wiegt sie sich. Gezeichnet wird sie mit engem Sichtfeld wie mit einem Teleobjektiv: so wirkt sie nicht verzerrt
const MENU_YAW = Math.PI - 0.8;
const MENU_FOV = 30;
// Höhe der Figur mit Helm (Meter)
const FIGUR_HOEHE = 1.77;

// weicher runder Schatten unter den Füßen der Figur (Mitte dunkel, nach außen durchsichtig); y = Sohlen
function footShadow(y) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.62)');
  grad.addColorStop(0.5, 'rgba(0, 0, 0, 0.34)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y + 0.01;
  mesh.renderOrder = -1;
  return mesh;
}

export class Game {
  constructor({ renderer, physics, assets, input, audio, settings }) {
    this.renderer = renderer;
    this.physics = physics;
    this.assets = assets;
    this.input = input;
    this.audio = audio;
    // Schritte: Der Boden jeder Karte zählt für die Physik als 'sand'. Wie er klingt, hängt davon ab, was dort liegt:
    // Schnee im Winter (unter Dächern nicht, dort bleibt es trocken), Beton in Halle und Hafen, auf der Insel je nach Stelle Gras oder Kies (Wege, Plätze, Strand)
    audio.floor = (p) => {
      if (this.winter?.on && !(p && this.physics.raycast({ x: p.x, y: p.y + 1, z: p.z }, { x: 0, y: 1, z: 0 }, 15))) return 'schnee';
      if (MAP.ground === 'concrete') return 'stone';
      if (MAP.ground !== 'gras') return 'kies';
      return p && MAP.groundColor?.(p.x, p.z)[3] > 0.5 ? 'kies' : 'gras';
    };
    this.settings = settings;
    this.state = 'menu';
    this.acc = 0;
    this.time = 0;
    this.shakeAmt = 0;
    this.onStateChange = null;
    this.onMatchOverCb = null;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(settings.fov, window.innerWidth / window.innerHeight, 0.03, VIEW_GROUND[1]);
    this.camera.rotation.order = 'YXZ';
    this.viewScene = new THREE.Scene();
    this.viewCamera = new THREE.PerspectiveCamera(settings.viewmodelFov, window.innerWidth / window.innerHeight, 0.005, 10);
    this.viewCamera.rotation.order = 'YXZ';
    renderer.setup(this.scene, this.camera, this.viewScene, this.viewCamera);

    this.env = setupEnvironment(renderer.renderer, this.scene, this.viewScene, assets.sky);
    renderer.sunDir = this.env.sunDir;
    // Fülllicht für die Waffe in der Hand, fest zur Blickrichtung: Rillen, Visier und Kanten
    // bleiben erkennbar, auch wenn die Sonne von vorne kommt
    const fill = new THREE.DirectionalLight(0xfff4e6, 0.8);
    fill.position.set(0.4, 0.9, 0.6);
    fill.target.position.set(0, 0, -1);
    this.viewCamera.add(fill, fill.target);
    this.arena = new Arena(assets, physics, this.scene);
    this.grass = new Grass(this);
    this.gulls = new Gulls(this);
    this.winter = new Winter(this);
    // Uhrturm im Hof: Zeiger und Glocke laufen in der Zeit des Spieltakts
    setClockSource(() => this.frameTime ?? performance.now());
    this.arena.build();
    this.effects = new Effects(this.scene, assets.bilder);
    this.targets = new Targets(this.scene, assets.models.target, audio, this.effects, this.physics);
    this.player = new Player(physics, audio);
    // Medaillen für besondere Abschüsse (Anzeige unter dem Fadenkreuz)
    this.medals = new Medals(this);
    this.player.spawn(SPAWN.pos, SPAWN.yaw);
    this.viewmodel = new Viewmodel(assets, this.viewScene, this.viewCamera);
    this.viewmodel.worldCamera = this.camera;
    // Raketenwerfer im Anschlag: orange Tönung durch die Optik (Rand und Fadenkreuz: ui/optik.js)
    this.opticTint = opticTint();
    this.viewScene.add(this.opticTint);
    this.weapons = new WeaponSystem(this);
    this.effects.imLicht = (p) => (this.physics.raycast(_licht.copy(p).setY(p.y + 0.6), this.env.sunDir, 60) ? 0.12 : 1);
    this.grenades = new Grenades(this);
    this.rockets = new Rockets(this);
    this.flares = new Flares(this);
    this.bombSites = new BombSites(this.scene);
    this.airstrikes = new Airstrikes(this);
    // Abschussserien: Spähdrohne, Atombombe (Flug im Bomber, Fall und Explosion) und die Umgebung, die
    // man nur aus der Luft sieht
    this.landscape = new Landscape(this.scene, this.env.sunDir, assets);
    // dieselbe Umgebung als Rundblick für die Sicht am Boden
    this.panorama = new Panorama(renderer.renderer, this.scene, this.env, this.landscape);
    this.drones = new Drones(this);
    this.flight = new Flight(this);
    // Kampfhubschrauber: selbst fliegen und mit dem MG schießen
    this.heli = new Heli(this);
    // Absprung im Battle Royale: aus der C-130 mit dem Fallschirm auf die Insel
    this.drop = new Drop(this);
    this.nuke = new Nuke(this);
    // Umsehen mit C im Bomber, beim Fall der Bombe und bei der Explosion
    this.freeLook = new FreeLook((x, z) => Math.max(0, this.landscape.height(x, z)));
    this.aerial = false;
    // goldene Banane: taucht selten mitten in einer Runde auf (gesteuert von duel.js)
    this.banana = new Banana(this.scene);
    // Munitionskisten an festen Stellen jeder Karte, aufnehmen mit E (Finn 11.12.2026)
    this.ammo = new AmmoCrates(this, assets.models.ammo);
    this.ammo.build();
    // Beutekisten im Battle Royale (stellt royale.js auf)
    this.loot = new LootCrates(this);
    this.supply = new SupplyDrops(this);
    this.covers = new Covers(this);
    this.physics.covers = this.covers.byHandle;
    this.drops = new Drops(this);
    this.tanks = new Tanks(this);
    // Training oder 1 gegen 1: match ist die gerade laufende Partie
    this.mode = 'training';
    this.training = new Training(this);
    this.match = this.training;
    // 1 gegen 1: der Gegner. Team-Spiel: eine Figur pro Mitspieler (Kennung -> Figur), dazu
    // others (alle angezeigten Figuren) und foes (die Gegner, nur auf sie wird geschossen)
    this.remote = new RemotePlayer(this);
    this.teamRemotes = new Map();
    this.remotePool = [];
    this.others = [];
    this.foes = [];
    this.onRematch = null;
    this.onTeamRematch = null;
    this.sprintFov = 0;
    // lebte der Spieler im letzten Schritt noch? (sein Tod unterbricht die Abschussserie)
    this.wasAlive = false;
    this.hud = new Hud(this);
    this.buyMenu = new BuyMenu(this);
    // nach dem eigenen Tod im Duell: Kill-Cam und Gegner-Sicht
    this.killcam = new KillCam(this);
    // eigene Skins (Waffen, Messer, Spieler), freigeschaltet über Aufgaben (game/cosmetics.js)
    this.looks = cleanLooks(settings.looks, true);
    // Ausrüstung: zwei Pistolen fürs Kaufmenü, eine Abschussserie
    this.loadout = cleanLoadout(settings.loadout);
    this.hud.setCrosshairColor(settings.crosshairColor);

    // Grafik "Automatisch": passende Stufe und Auflösung, beim Laden gemessen (tune) oder vom letzten Mal
    // gemerkt; die Auflösung wird beim Spielen nachgeregelt
    this.gpu = gpuName(renderer.renderer.getContext());
    const known = this._knownResult();
    this.autoQuality = known?.quality || 'niedrig';
    this.autoScale = new AutoScale(known?.step ?? 0);
    // Shader nach einem Kartenwechsel (siehe loadMap): so lange wird nicht gezeichnet
    this.compiling = null;
    this.compilingUntil = 0;
    // Zeitpunkt (performance.now) des zuletzt berechneten Simulationsschritts und des Bilds
    this.simNow = 0;
    this.frameTime = 0;
    this._applyQuality();
    this.effects.setViewport(this.renderer.bufferHeight, this.camera.fov);
    this.sunCheckT = 0;
    this.viewLight = 1;
    this.menuAngle = 0;
    this._aim = { pitch: 0, yaw: 0 };
  }

  /** Shader vorab übersetzen, damit es beim ersten Schuss nicht ruckelt */
  async warmup() {
    for (const [key, m] of Object.entries(this.viewmodel.models)) {
      // getragene Skins gleich mit übersetzen, sonst ruckelt es beim ersten Ziehen
      const [id, knife] = key.split(':');
      applyFinish(m.model, PAINT[knife || id] || [], skinOf(this.looks, knife ? 'messer' : id), knife ? 40 : 22);
      applyFinish(m.model, SLEEVE, skinOf(this.looks, 'spieler'), 9);
    }
    // die eigene Figur fürs Hauptmenü gleich mit (sonst hinge das erste Bild des Menüs)
    this.setShowcase({ target: 'spieler', skin: skinOf(this.looks, 'spieler') });
    this.setShowcase(null);
    karteVorrechnen();
    await this.precompile();
  }

  /**
   * Alle Shader vorab übersetzen. Sonst übersetzt der Browser sie erst, wenn etwas zum ersten Mal
   * zu sehen ist, und das Bild hängt (Waffe eines Gegners, Mündungsfeuer, Funken, Rauch, Jet; nach
   * einem Kartenwechsel die ganze Arena auf einmal). Übersetzt wird für den Zwischenpuffer, in den
   * das Spiel zeichnet (EffectComposer): Für die direkte Ausgabe auf den Bildschirm entstünde eine
   * andere Variante, die nie gebraucht wird (so war es bis 30.09.2026, gut 20 Shader umsonst).
   * Das Übersetzen selbst läuft neben dem Spiel her; das Versprechen ist erfüllt, wenn alles fertig ist.
   */
  precompile() {
    const r = this.renderer.renderer;
    this.effects.muzzleLight.intensity = 1;
    this.effects.boomLight.intensity = 1;
    // Was nur zeitweise in der Szene hängt, kurz dazuhängen: die Waffen fremder Figuren (sie hängen
    // nur in der Hand, solange sie getragen werden), ihr Mündungsfeuer, Granaten im Flug, Rauch, Jet
    const remote = this.remote;
    const moved = [...Object.values(remote.weapons), ...Object.values(remote.knives)].map((w) => [w.model, remote.n.anchor]);
    const extra = new THREE.Group();
    this._smokeProbe ||= new THREE.Mesh(this.grenades.smokeQuad, this.grenades._smokeMaterial());
    moved.push([remote.flash, extra], [this._smokeProbe, extra], [this.airstrikes.planeTemplate, extra]);
    moved.push([this.drones.template, extra], [this.flight.template, extra], [this.heli.template, extra], [this.drop.template, extra], [this.drop.chuteTemplate, extra], [this.supply.template, extra], [this.supply.chute, extra], [this.covers.template, extra], [this.covers.ghost, extra], [this.grenades.fireGlow, extra], [this.grenades.fireProbe, extra], [this.flares.template, extra]);
    // die Umgebung für die Luftansicht: gleich mit bauen, sonst hinge das Spiel beim Einsteigen
    this.landscape.build();
    this.landscape.prepare(r);
    const rundblick = this.panorama.build(LEVEL[this._quality()]);
    for (const t of Object.values(this.grenades.templates)) moved.push([t, extra]);
    // die laufenden Ketten der Panzer (Kettenglieder und Räder als InstancedMesh, auch ausgebrannt)
    const tankProbe = this.tanks.probe;
    if (tankProbe) moved.push([tankProbe, extra]);
    for (const t of Object.values(this.rockets.templates)) moved.push([t, extra]);
    // alle Waffen der Ego-Ansicht: an der Kamera hängt sonst nur die in der Hand
    for (const m of Object.values(this.viewmodel.models)) moved.push([m.model, this.viewmodel.root]);
    const parents = moved.map(([o]) => o.parent);
    for (const [o, to] of moved) to.add(o);
    const bananaShown = this.banana.root.visible;
    this.banana.root.visible = true;
    this.scene.add(extra);
    const prev = r.getRenderTarget();
    r.setRenderTarget(this.renderer.target);
    // compileAsync legt die Programme sofort an und wartet danach nur noch, bis sie fertig sind:
    // die Objekte können also gleich wieder an ihren alten Platz
    const ready = Promise.all([r.compileAsync(this.scene, this.camera), r.compileAsync(this.viewScene, this.viewCamera), rundblick]);
    r.setRenderTarget(prev);
    this.banana.root.visible = bananaShown;
    this.scene.remove(extra);
    moved.forEach(([o], i) => {
      if (parents[i]) parents[i].add(o);
      else o.removeFromParent();
    });
    return ready;
  }

  applySettings() {
    const s = this.settings;
    this.setLooks(s.looks);
    this.camera.fov = s.fov;
    this.camera.updateProjectionMatrix();
    this.audio.setVolume(s.volume);
    this.input.centerPointer = s.centerPointer;
    this.hud.setCrosshairColor(s.crosshairColor);
    if (this.renderer.qualityKey !== this._quality() || this.renderer.extraMsaa !== this._extraMsaa()) this._changeQuality();
    else if (this.renderer.renderScale !== this._renderScale()) this.renderer.setScale(this._renderScale());
    // Schnee an- oder ausgeschaltet: die Berge ringsum gleich mit
    if (this.winter.refresh(this.renderer.qualityKey) && this.panorama.key) this.panorama.build(LEVEL[this._quality()]);
    this.onResize();
  }

  // ---------- Grafikstufe ----------
  /** die gültige Grafikstufe; bei "Automatisch" die zum Rechner passende */
  _quality() {
    return this.settings.quality === 'auto' ? this.autoQuality : this.settings.quality;
  }

  /** glatte Kanten auf "Automatisch": Eine starke Grafikkarte merkt davon nichts, das Bild wird viel ruhiger */
  _extraMsaa() {
    return this.settings.quality === 'auto' && strongName(this.gpu || '') ? 4 : 0;
  }

  /** Grafikstufe einstellen: Schatten, Zwischenbilder, Oberflächen der Arena, Effekte, Klang */
  _applyQuality() {
    const key = this._quality();
    const simple = !!QUALITY[key].simple;
    this.renderer.applyQuality(key, this._renderScale(), this._extraMsaa());
    this.env.setShadows(QUALITY[key], MAP);
    this.env.setDetail?.(LEVEL[key]);
    this.landscape?.setDetail?.(LEVEL[key]);
    this.drop?.setDetail(LEVEL[key]);
    this.flight?.setDetail(LEVEL[key]);
    this.heli?.setDetail(LEVEL[key]);
    this.arena.setDetail(key);
    this.arena.setSimple(simple);
    refine(this.assets, LEVEL[key]).then(() => this._applyTextureFilter());
    this.grass.refresh(key);
    this.gulls.refresh(key);
    this.winter.refresh(key);
    this.effects.setDetail(LEVEL[key]);
    figurenStufe(LEVEL[key]);
    this.grenades?.setFein(LEVEL[key] >= 2);
    this.viewmodel?.setDetail(LEVEL[key]);
    this.audio.hrtf = !simple;
    this.hud.radar.every = simple ? 1 / 20 : 1 / 30;
    this._applyTextureFilter();
  }

  // andere Stufe im laufenden Betrieb: Shader nebenher übersetzen und so lange nicht zeichnen
  _changeQuality() {
    this._applyQuality();
    this._compileAside();
  }

  _compileAside() {
    const job = this.precompile().finally(() => {
      if (this.compiling === job) this.compiling = null;
    });
    this.compiling = job;
    this.compilingUntil = performance.now() + 3000;
  }

  /** Messung vom letzten Mal, wenn sie noch passt (gleicher Grafikchip, ähnlich großer Bildschirm) */
  _knownResult() {
    const r = loadResult();
    if (!r || r.gpu !== this.gpu || !QUALITY[r.quality]) return null;
    const px = window.innerWidth * window.innerHeight;
    if (Math.abs(r.px / Math.max(1, px) - 1) > 0.25 || Date.now() - r.t > 21 * 86400000) return null;
    return r;
  }

  _saveResult() {
    saveResult({
      gpu: this.gpu, px: window.innerWidth * window.innerHeight, t: Date.now(), quality: this.autoQuality,
      step: this.autoScale.step, weak: this.autoQuality === 'sehrniedrig' || this.autoScale.step > 0,
    });
  }

  /**
   * Beim Laden: mit ein paar Probebildern messen, was der Rechner schafft, und danach Grafikstufe und
   * Auflösung wählen (nur, was auf "Automatisch" steht). Beim nächsten Mal gilt das gemerkte Ergebnis.
   */
  async tune() {
    if (this._knownResult()) return;
    if (strongName(this.gpu)) {
      this._saveResult();
      return;
    }
    const cam = this.camera;
    cam.position.set(SPAWN.pos.x, MOVE.eyeStand, SPAWN.pos.z);
    cam.rotation.set(0, SPAWN.yaw, 0);
    cam.updateMatrixWorld();
    if (this.renderer.needsShadowBake) this._bakeShadows();
    const res = await probe(this.renderer, (scale) => {
      this.renderer.setScale(scale);
      this.renderer.resize();
      this.renderer.render(false);
    });
    const c = choose(res, this.renderer.qualityKey, this.settings.quality);
    this.probeResult = { ...res, ...c };
    if (this.settings.quality === 'auto') this.autoQuality = c.quality;
    this.autoScale.setStep(c.step);
    this._saveResult();
    this.renderer.setScale(this._renderScale());
    if (this.renderer.qualityKey !== this._quality()) {
      this._applyQuality();
      await this.precompile();
    }
    this.onResize();
  }

  // Automatik beim Spielen: reicht selbst die kleinste Auflösung nicht, auf die sparsame Stufe wechseln
  // (nicht mitten im Gefecht, der Wechsel kostet einen Moment)
  _checkAutoQuality() {
    if (this.settings.quality !== 'auto' || this.settings.renderScale !== 'auto') return;
    if (this.autoQuality !== 'niedrig' || !this.autoScale.tooWeak) return;
    this.lowered = true;
    if (this.mode === 'duel' && this.match.phase === 'live' && this.player.alive) return;
    this.autoQuality = 'sehrniedrig';
    // etwa 2,5-mal so billig: in höherer Auflösung weitermachen
    this.autoScale.tooWeak = false;
    this.autoScale.setStep(Math.max(0, this.autoScale.step - 4));
    this._changeQuality();
    this.onResize();
    this._saveResult();
  }

  /** Anteil der Auflösung, in dem gezeichnet wird (bei "Automatisch" die gerade gewählte Stufe) */
  _renderScale() {
    return this.settings.renderScale === 'auto' ? this.autoScale.scale : this.settings.renderScale;
  }

  // Texturfilterung für schräg gesehene Flächen je nach Grafikstufe (vor allem der Boden)
  _applyTextureFilter() {
    const n = Math.min(this.renderer.quality.aniso, this.renderer.renderer.capabilities.getMaxAnisotropy());
    for (const set of Object.values(this.assets.textures)) {
      for (const t of [set.diff, set.nor, set.arm]) {
        if (t.anisotropy === n) continue;
        t.anisotropy = n;
        t.needsUpdate = true;
      }
    }
  }

  // Große Karten (Insel): die nahe Schattenkarte wandert mit der Kamera
  _followShadow() {
    this.env.followShadow(this.camera.position, this.camera.getWorldDirection(_look));
  }

  // Feste Schatten (niedrige Grafik überall, sonst nur in der Ferne): nur die Arena zählt, Bewegliches wird kurz ausgeblendet,
  // damit es nicht als Schatten an einer Stelle hängen bleibt
  _bakeShadows() {
    const hide = [];
    for (const t of this.targets.list) if (t.root.visible) hide.push(t.root);
    for (const r of [this.remote, ...this.teamRemotes.values()]) if (r.root.visible) hide.push(r.root);
    if (this.killcam.ghost?.root.visible) hide.push(this.killcam.ghost.root);
    for (const gr of this.grenades.list) if (gr.mesh.visible) hide.push(gr.mesh);
    if (this.bombSites.bomb.visible) hide.push(this.bombSites.bomb);
    for (const s of this.airstrikes.list) hide.push(s.plane);
    // fallende Bäume werfen erst liegend wieder Schatten
    hide.push(this.arena.breakables.group);
    for (const d of this.drones.list) hide.push(d.root);
    for (const o of hide) o.visible = false;
    for (const fn of this.arena.bakes) fn(true);
    this.env.bakeFar(true);
    this.renderer.bakeShadows();
    this.env.bakeFar(false);
    this.grass.sonnenKarte();
    for (const fn of this.arena.bakes) fn(false);
    for (const o of hide) o.visible = true;
  }

  onResize() {
    this.renderer.resize();
    this.effects.setViewport(this.renderer.bufferHeight, this.camera.fov);
  }

  /**
   * Karte wechseln (vor einer Partie): alte Arena abbauen, neue bauen, Bombenplätze, Spuren und
   * Schatten anpassen. Liefert true, wenn sich etwas geändert hat.
   */
  loadMap(id) {
    const map = MAPS[id] ? id : 'hof';
    if (this.arena.mapId === map) return false;
    setMap(map);
    this.killcam.stop();
    this.grenades.clear();
    this.rockets.clear();
    this._clearStreaks();
    this.banana.hide();
    this.targets.clear();
    this.effects.clearMarks();
    this.arena.clear();
    this.arena.build();
    this.grass.refresh(this.renderer.qualityKey);
    this.gulls.refresh(this.renderer.qualityKey);
    this.ammo.build();
    this.supply.clear();
    this.covers.clear();
    this.loot.clear();
    this.drops.clear();
    this.tanks.build();
    this.env.setShadows(this.renderer.quality, MAP);
    this.winter.refresh(this.renderer.qualityKey);
    this._groundFog();
    this.bombSites.show(null);
    this.bombSites.remove();
    this.renderer.needsShadowBake = true;
    this.player.spawn(SPAWN.pos, SPAWN.yaw);
    // die Shader der neuen Arena nebenher übersetzen und so lange nicht zeichnen (höchstens 3 s):
    // sonst stünde beim ersten Bild alles still, im Mehrspieler beim Host auch Runde und KI
    this._compileAside();
    return true;
  }

  /** Ausrüstung ändern (Charakter): Pistolen im Kaufmenü, Abschussserie */
  setLoadout(raw) {
    this.loadout = cleanLoadout(raw);
  }

  /** eigene Skins ändern (Waffenkammer): gilt sofort, in der Kill-Cam erst beim Zurückkommen */
  setLooks(raw) {
    this.looks = cleanLooks(raw, true);
    if (this.killcam.saved) this.killcam.saved.looks = this.looks;
    else this.viewmodel.setLooks(this.looks);
    // Hauptmenü: die Figur in der Mitte trägt gleich den neuen Skin (etwa nach dem Abgleich mit dem Konto)
    const fig = this.showcaseModels?.spieler;
    if (fig?.visible && fig.userData.stage) this.setShowcase({ target: 'spieler', skin: skinOf(this.looks, 'spieler'), stage: fig.userData.stage });
  }

  /** eigene Kennung in der laufenden Partie (Rolle im 1 gegen 1, Kennung im Team-Spiel) */
  get myKey() {
    return this.match.me ?? 'ich';
  }

  /** Anzeigename einer Waffe; beim Messer das eigene (Karambit oder Butterfly) */
  weaponName(def, knifeSkin = this.viewmodel.knifeSkin) {
    return def.slot === 'knife' ? KNIFE_SKINS[knifeSkin].name : def.name;
  }

  /** Training auf der Karte mapId (sonst auf der aktuellen) */
  startMatch(mapId = MAP.id) {
    this.loadMap(mapId);
    this._setMode('training');
    this.hud.setSpectator(false);
    this.match = this.training;
    // im Training entscheidet der Zufall, welches Messer man bekommt
    this.viewmodel.knifeSkin = Math.random() < 0.5 ? 'karambit' : 'butterfly';
    this.viewmodel.looks = this.looks;
    this.grenades.clear();
    this.rockets.clear();
    this._clearStreaks();
    this.banana.hide();
    this.hud.reset();
    this.match.start();
    this.hud.onMoney(0);
    this.hud.show(true);
    this.state = 'playing';
    this.acc = 0;
  }

  /**
   * 1 gegen 1 starten. opts: role ('host'/'guest'), lives, wins, mode, map, arms (Waffen-Modus),
   * myName, theirName, theirLooks (Skins des Gegners); mit resume (Stand der Partie) und saved
   * (eigener Stand) geht es in einer laufenden Partie weiter.
   */
  startDuel(net, opts) {
    this.loadMap(opts.map);
    this._setMode('duel');
    this.hud.setSpectator(false);
    this.match.dispose?.();
    this._releaseTeamRemotes();
    this.killcam.reset();
    this.remote.setActive(true, opts.role === 'host' ? 'guest' : 'host');
    this.others = [this.remote];
    this.foes = [this.remote];
    this.remote.setLooks(cleanLooks(opts.theirLooks));
    // Team Rot (Host) hat das Karambit, Team Blau (Gast) das Butterflymesser
    this.viewmodel.knifeSkin = TEAM_KNIFE[opts.role];
    this.viewmodel.looks = this.looks;
    // gegen die KI hat ihr eigener Körper die Kollision, die Figur zeigt ihn nur an
    this.remote.solid = !net.bot;
    this.match = new Duel(this, net, opts);
    this.grenades.clear();
    this.rockets.clear();
    this._clearStreaks();
    this.banana.hide();
    this.targets.clear();
    this.hud.reset();
    this.hud.show(true);
    this.state = 'playing';
    this.acc = 0;
    // ein Wiedereinstieg in eine schon beendete Partie geht direkt zur Auswertung
    if (opts.resume) this.match.resume(opts.resume, opts.saved);
    else this.match.start();
    this.hud.onMoney(0);
  }

  /**
   * Team-Spiel starten (1 gegen 1 mit KI bis 4 gegen 4). opts: key (eigene Kennung), isHost,
   * hostKey, hostPeer (Kennung des Hosts im Netz), cfg (Modus, Leben, Siege, Karte, Waffen,
   * KI-Stärke), roster (alle Spieler mit Team, Name, Skins, KI ja/nein), myName; mit resume (Stand
   * der Partie) und saved (eigener Stand) geht es in einer laufenden Partie weiter.
   */
  startTeam(net, opts) {
    this.loadMap(opts.cfg.map);
    this._setMode('duel');
    this.match.dispose?.();
    this.remote.setActive(false);
    this.killcam.reset();
    this._releaseTeamRemotes();
    // Zuschauer stehen nicht in der Aufstellung: sie sehen alles wie von Rot aus
    const me = opts.roster.find((e) => e.key === opts.key) || { team: 'rot' };
    for (const e of opts.roster) {
      if (e.key === opts.key) continue;
      const r = this.remotePool.pop() || new RemotePlayer(this);
      r.key = e.key;
      r.name = e.name;
      // KI-Spieler laufen beim Host: dort hat ihr eigener Körper die Kollision
      r.local = !!e.bot && opts.isHost;
      r.peer = e.bot ? opts.hostPeer : e.peer;
      r.setActive(true, e.team);
      r.setLooks(cleanLooks(e.looks));
      r.solid = !r.local;
      this.teamRemotes.set(e.key, r);
    }
    this.others = [...this.teamRemotes.values()];
    this.foes = opts.spectate ? [] : this.others.filter((r) => r.team !== me.team);
    this.hud.setSpectator(!!opts.spectate);
    this.viewmodel.knifeSkin = TEAM_KNIFE[me.team];
    this.viewmodel.looks = this.looks;
    // Battle Royale: ein Team-Spiel, in dem jeder gegen jeden spielt (nur mit der KI, siehe royale.js)
    this.match = opts.royale ? new RoyaleMatch(this, net, opts) : new TeamMatch(this, net, opts);
    this.grenades.clear();
    this.rockets.clear();
    this._clearStreaks();
    this.banana.hide();
    this.targets.clear();
    this.hud.reset();
    this.hud.show(true);
    this.state = 'playing';
    this.acc = 0;
    if (opts.resume) this.match.resume(opts.resume, opts.saved);
    else this.match.start();
    this.hud.onMoney(0);
  }

  /** der eigene Körper ist nicht am Boden: man fliegt den Bomber oder den Kampfhubschrauber oder springt gerade ab */
  get airborne() {
    return this.flight.busy || this.heli.busy || this.drop.busy;
  }

  /** man steuert etwas (Bomber, Kampfhubschrauber oder Panzer): keine eigene Waffe, kein Kaufen, keine Kisten */
  get piloting() {
    return this.airborne || this.tanks.driving;
  }

  // alles von den Abschussserien weg (neue Partie, andere Karte, zurück ins Menü)
  _clearStreaks() {
    this.airstrikes.clear();
    this.drones.clear();
    this.flight.clear();
    this.heli.clear();
    this.drop.clear();
    this.nuke.clear();
    this.tanks.reset();
    this._updateAerial();
  }

  /**
   * Luftansicht (im Bomber und bei der Atombombe): Umgebung rund um die Karte zeigen, weiter sehen, Dunst
   * statt Nebel. Am Boden ist davon nichts an und es kostet nichts.
   */
  _updateAerial() {
    // abgeschossen: Beim Absturz zeigt die Anzeige fast nichts (wie im Bomber), die Luftsicht bleibt
    const crash = this.state !== 'menu' && this.heli.crashing;
    const heli = this.state !== 'menu' && this.heli.busy && !crash;
    const drop = this.state !== 'menu' && this.drop.busy;
    const on = this.state !== 'menu' && (this.flight.busy || heli || drop || crash || this.nuke.view);
    // Anzeige: im Bomber und bei der Explosion fast nichts, im Hubschrauber und beim Absprung eine eigene (Radar
    // und Stand bleiben)
    document.body.classList.toggle('aerial', on && !heli && !drop);
    document.body.classList.toggle('heli', heli);
    document.body.classList.toggle('drop', drop);
    if (on === this.aerial) return;
    this.aerial = on;
    const [near, far, fog0, fog1] = on ? VIEW_AIR : this._groundView();
    this.landscape.show(on);
    const cam = this.camera;
    cam.near = near;
    cam.far = far;
    cam.updateProjectionMatrix();
    this.scene.fog.near = fog0;
    this.scene.fog.far = fog1;
    this.env.sky.material.uniforms.uHazeAmount.value = on ? 1 : 0;
    // Verdeckung (Hoch) bringt aus der Ferne nichts
    if (this.renderer.gtao) this.renderer.gtao.enabled = !on;
    if (!on) this.hud.cine(false);
  }

  /** Sicht am Boden: auf großen Karten (Insel) reicht der Nebel weiter (MAP.fog: von, bis) */
  _groundView() {
    const v = [...VIEW_GROUND];
    if (MAP.fog) [v[2], v[3]] = MAP.fog;
    return v;
  }

  /** Absprung (game/drop.js): Nebel und Dunst gehen mit der Höhe in die Sicht am Boden über (k = 1: Luft, 0: Boden) */
  airBlend(k) {
    if (!this.aerial || !this.scene.fog) return;
    const v = this._groundView();
    this.scene.fog.near = v[2] + (VIEW_AIR[2] - v[2]) * k;
    this.scene.fog.far = v[3] + (VIEW_AIR[3] - v[3]) * k;
    this.env.sky.material.uniforms.uHazeAmount.value = k;
  }

  _groundFog() {
    if (this.aerial || !this.scene.fog) return;
    const v = this._groundView();
    this.scene.fog.near = v[2];
    this.scene.fog.far = v[3];
  }

  // Figuren der Mitspieler zurück in den Vorrat (werden beim nächsten Team-Spiel wieder benutzt)
  _releaseTeamRemotes() {
    for (const r of this.teamRemotes.values()) {
      r.setActive(false);
      r.key = r.peer = null;
      r.local = false;
      this.remotePool.push(r);
    }
    this.teamRemotes.clear();
    this.others = [];
    this.foes = [];
  }

  _setMode(mode) {
    this.mode = mode;
    this.killcam.stop();
    if (mode !== 'duel') {
      this.remote.setActive(false);
      this._releaseTeamRemotes();
    }
    // Bombenplätze zeigt nur der Bombenmodus (in jeder Runde neu)
    this.bombSites.show(null);
    this.bombSites.remove();
    this.hud.setMode(mode);
  }

  quitToMenu() {
    if (this.mode === 'duel') this.match.leave();
    this._endMatch();
  }

  /**
   * Partie verlassen, aber im Raum bleiben (nach dem Ende zurück in die Lobby): kein Tschüss an die
   * anderen, die Verbindung bekommt die Lobby. Liefert sie zurück.
   */
  leaveToLobby() {
    const net = this.match.net;
    this.match.detach?.();
    this._endMatch();
    return net;
  }

  _endMatch() {
    // zu vorsichtig gewählt (sparsame Stufe, aber der Rechner langweilt sich): wieder auf Niedrig
    if (this.autoScale.tooStrong && this.autoQuality === 'sehrniedrig' && !this.lowered) {
      this.autoQuality = 'niedrig';
      this.autoScale.tooStrong = false;
      if (this.settings.quality === 'auto') this._changeQuality();
    }
    // so lief es zuletzt: damit fängt das nächste Mal an
    this._saveResult();
    this.match.dispose?.();
    this.hud.setSpectator(false);
    this.viewmodel.clearDrops();
    this.state = 'menu';
    this.buyMenu.hide();
    this.hud.show(false);
    this.grenades.clear();
    this.rockets.clear();
    this._clearStreaks();
    this.banana.hide();
    this.bombSites.show(null);
    this.bombSites.remove();
    this.targets.clear();
    this.match.phase = 'idle';
    this.match = this.training;
    this._setMode('training');
  }

  /** Umgebung der Karte (leise) und das Rauschen außerhalb der Zone im Battle Royale */
  _ambience() {
    const inside = this.state !== 'menu' && this.state !== 'results';
    // hoch in der Luft übertönt der Motor oder der Fahrtwind alles
    this.audio.ambience(inside ? MAP.id : null, this.airborne || this.tanks.driving ? 0.15 : 1, !!this.winter.on);
    this.audio.zone(inside && !!this.match?.zoneOut && this.player.alive);
  }

  /** Hinweistexte passend zur Steuerung (Tastatur oder Touchscreen) */
  hint(what) {
    const touch = this.input.touch;
    if (what === 'buy') return touch ? 'tippe auf „Kaufen“' : `mit ${this.input.label('buy')} öffnest du das Kaufmenü`;
    if (what === 'use') return touch ? 'Bomben-Knopf halten' : `${this.input.label('use')} halten`;
    if (what === 'loot') return touch ? 'dem Knopf „Kiste“' : this.input.label('use');
    if (what === 'jump') return touch ? 'dem Sprung-Knopf' : this.input.label('jump');
    if (what === 'flares') return touch ? 'dem Flare-Knopf' : this.input.label('inspect');
    return '';
  }

  onMatchOver(summary) {
    this.killcam.stop();
    this._clearStreaks();
    this.state = 'results';
    this.buyMenu.hide();
    this.hud.show(false);
    this.onMatchOverCb?.(summary);
  }

  openBuyMenu() {
    // im Bomber, im Hubschrauber und bei der Explosion gibt es nichts zu kaufen
    if (this.piloting || this.nuke.cine) return;
    if (this.state !== 'playing' || !this.match.canBuy) {
      if (this.state === 'playing') this.hud.message('Kaufen nicht möglich', this.match.blockReason('natter') || 'Nur im Spawn während der Kaufzeit', 1.5);
      return;
    }
    this.buyMenu.show();
    this.input.unlock();
  }

  closeBuyMenu() {
    if (!this.buyMenu.open) return;
    this.buyMenu.hide();
    if (this.state === 'playing') this.input.lock();
  }

  /** Schaden durch Granate oder Luftschlag; by: wer sie geworfen bzw. angefordert hat */
  damagePlayer(amount, { armorPen, from, by = null, weapon = 'he' }) {
    const p = this.player;
    const m = this.match;
    // im Bomber und im Hubschrauber ist der Körper nicht am Boden
    if (!p.alive || m.immune || this.piloting) return 0;
    // Team-Spiel: Granaten und Luftschläge von Mitspielern schaden nicht (die eigenen schon)
    if (by !== null && by !== this.myKey && m.teamOf && m.teamOf(by) === m.myTeam) return 0;
    const dealt = p.applyDamage(amount, { armorPen });
    if (dealt > 0) {
      this.hud.hurt(dealt);
      this.audio.play('hurt');
      if (p.armorBroke) this.hud.vestBroke();
      if (from) this.hud.hitFrom(from);
    }
    if (!p.alive) {
      if (this.mode === 'duel') {
        m.onLocalDeath({ by: by ?? m.me, w: weapon, head: false });
      } else {
        const why = {
          luftschlag: 'Dein eigener Luftschlag war zu nah', brand: 'Du standest im eigenen Feuer',
          nashorn: 'Deine eigene Rakete war zu nah', habicht: 'Deine eigene Rakete war zu nah',
        }[weapon];
        this.hud.message('Ausgeschaltet', why || 'Deine eigene Granate war zu nah', 3);
        this.viewmodel.root.visible = false;
      }
    }
    return dealt;
  }

  /**
   * Explosion (Rakete, Granate, Feuer, Luftschlag, Bombe): Panzer in der Nähe nehmen Schaden, die KI rechnet über
   * onBlast mit (squad.js, botnet.js)
   */
  blast(center, radius, damage, armorPen, falloff, owner, weapon, kind) {
    this.tanks.blast(center, radius, damage, armorPen, falloff, owner, weapon);
    this.covers.blast(center, radius, damage, falloff);
    this.onBlast?.(center, radius, damage, armorPen, falloff, owner, weapon, kind);
  }

  shake(amount) {
    this.shakeAmt = Math.max(this.shakeAmt, amount);
  }

  /**
   * Aktuelles Sichtfeld: beim Zielen (auch mit Zielfernrohr) vergrößert, beim Sprinten etwas
   * weiter. withSprint = false für die Mausempfindlichkeit (die ändert sich beim Sprinten nicht).
   */
  _targetFov(withSprint = true) {
    const ws = this.weapons;
    const def = ws.active?.def;
    const base = this.settings.fov;
    if (def?.ads && ws.ads > 0) {
      const zoomed = (2 * Math.atan(Math.tan((base * DEG) / 2) / def.ads.zoom)) / DEG;
      const e = ws.ads * ws.ads * (3 - 2 * ws.ads);
      return base + (zoomed - base) * e;
    }
    return withSprint ? base + MOVE.sprintFov * this.sprintFov : base;
  }

  /** mouse: Mausbewegung in Zählern, touch: Wischen auf dem Touchscreen in Grad */
  _look(mouse, touch) {
    const p = this.player;
    // Empfindlichkeit wie in CS; beim Zoomen im Verhältnis des Sichtfelds langsamer
    const zoom = Math.tan((this._targetFov(false) * DEG) / 2) / Math.tan((this.settings.fov * DEG) / 2);
    const k = this.settings.sensitivity * 0.022 * DEG * zoom;
    p.yaw -= mouse.x * k + touch.x * DEG * zoom;
    p.pitch = Math.max(-89 * DEG, Math.min(89 * DEG, p.pitch - mouse.y * k - touch.y * DEG * zoom));
  }

  /** Sichtfeld der Kamera setzen (Grad); Partikel brauchen es auch */
  setFov(fov) {
    const cam = this.camera;
    if (Math.abs(cam.fov - fov) < 0.01) return;
    cam.fov = fov;
    cam.updateProjectionMatrix();
    this.effects.setViewport(this.renderer.bufferHeight, fov);
  }

  tick(dt) {
    this.time += dt;
    this.match.tick(dt);
    // Spiel gegen die KI: sie rechnet im selben Takt mit
    this.match.net?.tick?.(dt);
    this.flight.tick(dt, this.input);
    this.heli.tick(dt, this.input);
    this.drop.tick(dt, this.input);
    // beim Legen und Entschärfen steht man still (beim Zielen für den Luftschlag nicht mehr), ebenso
    // der Körper, solange man im Bomber oder im Hubschrauber sitzt
    const away = this.piloting || this.nuke.cine;
    this.player.busy = this.match.busy || away;
    // im Panzer setzt der Panzer die Füße (sonst schöbe die Bewegung den Körper aus seiner Hülle); beim Absprung
    // wartet der Körper ohne Kollision, bis man gelandet ist
    if (this.tanks.driving || this.drop.busy) this.player.prevFeet.copy(this.player.feet);
    else this.player.tick(dt, this.input);
    if (away) this.input.takeWheel();
    else this.weapons.tick(dt, this.input);
    this.grenades.tick(dt);
    this.rockets.tick(dt);
    this.flares.tick(dt);
    this.airstrikes.tick(dt);
    if (!this.match.waiting) {
      this.drones.tick(dt);
      this.nuke.tick(dt);
    }
    this.targets.tick(dt, this.time);
    // Beutekiste vor Munitionskiste (beide auf der Taste E)
    this.loot.tick(dt);
    // Beute am Boden nach den Kisten: Steht man an einer vollen Kiste, öffnet E zuerst sie
    this.drops.tick();
    this.tanks.tick(dt, this.input);
    this.ammo.tick(dt);
    this.physics.step();
    // eigener Tod (egal wodurch) unterbricht die Abschussserie
    if (this.wasAlive && !this.player.alive) this.match.breakStreak();
    this.wasAlive = this.player.alive;
  }

  // Abschussserien (Taste X): In einer Partie hat man nur die Serie aus der Ausrüstung, X setzt sie sofort
  // ein. Im Training sammelt man alle; hat man mehrere, öffnet sich eine Liste (Zahlentasten, am Handy antippen). Beim Luftschlag schiebt die Maus das Zielkreuz auf der großen
  // Karte, Linksklick bestätigt, Rechtsklick oder nochmal X bricht ab.
  _special(input) {
    const as = this.airstrikes;
    const m = this.match;
    const hud = this.hud;
    if (input.consume('special') && !this.piloting && !this.nuke.cine) {
      if (as.targeting) as.cancel();
      else if (hud.streaksOpen) hud.toggleStreaks(false);
      else this._openStreaks();
    }
    if (hud.streaksOpen) {
      const opts = m.streakOptions();
      if (!opts.length || !m.canUseSpecial) hud.toggleStreaks(false);
      for (let i = 0; i < opts.length && hud.streaksOpen; i++) {
        if (input.consume('slot' + (i + 1))) this.useStreak(opts[i].id);
      }
    }
    if (!as.targeting) return;
    if (!m.canUseSpecial) {
      as.cancel();
      return;
    }
    if (input.firePressed) {
      input.firePressed = false;
      const point = as.confirm();
      if (point) {
        m.callAirstrike(point);
        // gehaltene Maustaste nach dem Bestätigen nicht als Schuss werten
        this.weapons.holdFire = true;
      } else {
        this.hud.message('Kein Ziel', 'Wähl Boden unter freiem Himmel, nicht auf einem Dach', 1.6);
      }
    } else if (input.altPressed) {
      input.altPressed = false;
      as.cancel();
    }
  }

  _openStreaks() {
    const m = this.match;
    if (m.spectator) return;
    const opts = m.streakOptions();
    if (!opts.length) {
      // die nächste Serie: in einer Partie die aus der Ausrüstung, im Training die mit den wenigsten Abschüssen
      const next = m.streakIds().reduce((a, b) => (m.needFor(b) < m.needFor(a) ? b : a));
      const left = Math.max(1, m.needFor(next) - m.streak);
      this.hud.message('Noch keine Abschussserie', `Noch ${left} ${left === 1 ? 'Abschuss' : 'Abschüsse'} ohne zu sterben bis zur nächsten: ${STREAKS[next].name}`, 1.8);
    } else if (!m.canUseSpecial) {
      this.hud.message('Gerade nicht möglich', m.phase === 'live' ? '' : 'Erst wenn die Runde läuft', 1.4);
    } else if (opts.length === 1) {
      this.useStreak(opts[0].id);
    } else {
      this.hud.toggleStreaks(true);
    }
  }

  /** Abschussserie einsetzen (Taste, Liste oder Touch-Knopf) */
  useStreak(id) {
    const m = this.match;
    this.hud.toggleStreaks(false);
    if (!m.canUseSpecial || !m.streakOptions().some((o) => o.id === id)) return;
    if (id === 'drohne') m.callDrone();
    else if (id === 'luftschlag') this.airstrikes.beginTargeting();
    else if (id === 'hubschrauber') m.callHeli();
    else m.callNuke();
  }

  /** ein Bild; now: Zeitstempel des Bilds (requestAnimationFrame), aus dem auch dt stammt */
  frame(dt, now = performance.now()) {
    this.frameTime = now;
    const duel = this.mode === 'duel';
    // bewegte Skins (Regenbogen, Lava, Neon, Galaxie)
    tickFinishes(performance.now() / 1000);
    // ein Duell übers Netz läuft in der Pause weiter (sonst hielte es auch beim Gegner an),
    // gegen die KI hält es wirklich an
    const online = duel && this.match.online;
    // hinter dem Notizblock nichts zeichnen (spart Strom und bleibt unauffällig)
    if (this.renderPaused && !online) return;
    // neue Fenstergröße: Kameras und Zwischenbilder gleich, die Leinwand selbst erst direkt vor dem
    // fertigen Bild (Renderer._applyCanvas), damit sie nie leer dasteht
    if (window.innerWidth !== this._w || window.innerHeight !== this._h) {
      this._w = window.innerWidth;
      this._h = window.innerHeight;
      if (this._w > 0 && this._h > 0) this.onResize();
    }
    // Zeitlupe (letzter Treffer im Battle Royale): läuft in echter Zeit ab und geht weich in normales Tempo über
    if (this.slowT > 0) {
      this.slowT = this.state === 'playing' ? Math.max(0, this.slowT - dt) : 0;
      dt *= 0.22 + 0.78 * Math.max(0, 1 - this.slowT / 0.6) ** 2;
    }
    const input = this.input;
    let mouse = { x: 0, y: 0 };
    const playing = this.state === 'playing' && !this.renderPaused;
    // im Duell übers Netz läuft die Welt auch in der Pause weiter, man steht dann nur still
    const simulate = this.state === 'playing' || (online && this.state === 'paused');
    if (playing) {
      if (input.consume('buy')) {
        if (this.buyMenu.open) this.closeBuyMenu();
        else this.openBuyMenu();
      }
      // gegen die KI: fertig mit Kaufen, die Runde kann losgehen
      if (input.consume('ready') && this.match.canReady) {
        this.closeBuyMenu();
        this.match.ready();
      }
      // Kaufmenü zu, sobald Kaufen nicht mehr geht (Kaufzeit vorbei, tot): Sonst stand man wehrlos
      // davor, am Handy sogar ganz ohne Touch-Knöpfe (Testlauf 07.11.2026)
      if (this.buyMenu.open && (!this.match.canBuy || !this.player.alive)) this.closeBuyMenu();
      this._quickChat(input);
      this._ping(input);
      this._map(input);
      this._special(input);
      if (duel) this.killcam.handleInput(input);
      this.hud.showStats(input.isDown('scores'));
      mouse = input.takeMouse();
      const look = input.takeLook();
      if (this.mapView) {
        // große Karte: die Maus schiebt das Zielkreuz, laufen kann man weiter
        const k = this.hud.radar.k || 1, b = MAP.bounds;
        this.mapView.x = Math.min(b.x1, Math.max(b.x0, this.mapView.x + (mouse.x + look.x * 4) / k));
        this.mapView.z = Math.min(b.z1, Math.max(b.z0, this.mapView.z + (mouse.y + look.y * 4) / k));
        mouse = { x: 0, y: 0 };
      } else if (this.piloting || this.nuke.cine) {
        // im Bomber lenkt die Maus das Flugzeug, im Hubschrauber zielt sie; mit gehaltener Ducken-Taste (C)
        // sieht man sich stattdessen um
        const fl = this.freeLook;
        // (nicht am Handy: dort ist Ducken ein Schalter, der noch vom Boden an sein kann)
        fl.held = !input.touch && input.isDown('crouch') && !this.drop.busy;
        if (fl.held) fl.turn(mouse, look, this.settings.sensitivity);
        else if (this.drop.busy) this.drop.steer(mouse, look);
        else if (this.heli.busy) this.heli.steer(mouse, look);
        else if (this.tanks.driving) this.tanks.steer(mouse, look);
        else this.flight.steer(mouse, look);
        mouse = { x: 0, y: 0 };
      } else if (this.airstrikes.targeting) {
        // Luftschlag: Maus (oder Wischen) schiebt das Zielkreuz auf der Karte, der Blick bleibt stehen
        const k = this.hud.radar.k || 1;
        this.airstrikes.moveCursor((mouse.x + look.x * 4) / k, (mouse.y + look.y * 4) / k);
        mouse = { x: 0, y: 0 };
      } else {
        this._look(mouse, look);
      }
    } else {
      input.takeMouse();
      input.takeLook();
      this.freeLook.held = false;
      if (this.airstrikes.targeting) this.airstrikes.cancel();
      this.mapView = null;
      if (simulate) input.releaseAll();
    }
    if (simulate) {
      this.acc += dt;
      let n = 0;
      while (this.acc >= TICK && n < MAX_TICKS) {
        // der Zeitpunkt, für den dieser Schritt rechnet: Zeitstempel der Zustände fürs Netz. Mit der
        // Uhrzeit beim Senden lagen sie je nach Bildrate bis zu einem Schritt daneben, oder zwei
        // Zustände aus demselben Bild bekamen denselben Stempel (der zweite ging verloren)
        this.simNow = now - (this.acc - TICK) * 1000;
        this.tick(TICK);
        input.endTick();
        this.acc -= TICK;
        n++;
      }
      if (n === MAX_TICKS) this.acc = 0;
      this.buyMenu.tick();
    }
    if (duel) {
      for (const r of this.others) r.update(dt);
      this.match.netUpdate(dt);
      if (simulate) this.killcam.update(dt);
    }
    if (this.renderPaused) return;
    // Auflösung "Automatisch": nur beim Spielen messen (Menüs und Pause zählen nicht)
    const auto = this.settings.renderScale === 'auto';
    this.renderer.timing = auto && playing;
    if (auto) {
      const gpu = this.renderer.timer.works ? this.renderer.timer.take() : null;
      if (!playing || this.compiling) this.autoScale.reset();
      else {
        const scale = this.autoScale.update(dt, gpu);
        if (scale !== null) {
          this.renderer.setScale(scale);
          this.onResize();
        }
        this._checkAutoQuality();
      }
    }
    // in der Pause ohne Netz steht die Welt: auch Motoren und Drohnen schweigen
    this.audio.setLoops(simulate);
    this._ambience();
    this._updateAerial();
    const alpha = simulate ? this.acc / TICK : 1;
    const sprinting = simulate && (this.player.sprinting || this.player.sliding);
    this.sprintFov += ((sprinting ? 1 : 0) - this.sprintFov) * Math.min(1, dt * 6);
    this._updateCamera(dt, alpha);
    this.grenades.update(dt);
    this.rockets.update(dt);
    this.flares.update(dt);
    this.airstrikes.update(dt);
    if (simulate) {
      this.drones.update(dt);
      this.flight.update(dt);
      this.heli.update(dt);
      this.drop.update(dt);
      this.nuke.update(dt);
    }
    this.banana.update(dt);
    if (simulate) this.supply.update(dt);
    this.covers.update(dt);
    this.loot.update(dt);
    this.drops.update(dt);
    this.ammo.update(dt);
    this.tanks.update(dt);
    this.effects.update(dt, this.camera);
    windTick(dt);
    this.arena.update(dt, this.camera);
    this.grass.update(dt, this.camera);
    this.gulls.update(dt);
    this.winter.update(dt, this.camera, this.renderer.renderer.domElement.height);

    // Kill-Cam und Gegner-Sicht: seine Waffe in der Hand statt der eigenen
    const kc = this.killcam;
    const spectate = duel && kc.firstPerson && !this.aerial;
    const scoped = spectate ? kc.scoped : this.weapons.scoped && simulate;
    const showVm = simulate && !scoped && !this.aerial && !this.tanks.driving && (spectate || this.player.alive);
    // Raketenwerfer voll im Anschlag: Blick durch die Optik. Die Waffe ist dann nicht zu sehen, aus ihrer
    // Szene kommt nur die orange Tönung.
    const optic = scoped && !this.aerial && !!(spectate ? kc.optic : this.weapons.active?.def.optic);
    this.opticTint.visible = optic;
    if (optic) {
      this.viewmodel.root.visible = false;
      this.opticTint.setDirect(this.renderer.direct);
    }
    if (showVm) {
      this._viewLighting(dt);
      if (spectate) {
        kc.drawViewmodel(dt);
      } else {
        const ws = this.weapons;
        this._aim.pitch = ws.recoil.pitch * 0.5 * DEG;
        this._aim.yaw = ws.recoil.yaw * 0.5 * DEG;
        this.viewmodel.update(dt, this.player, mouse, scoped, ws.ads, this._aim);
      }
    }
    if (simulate) this.hud.update(dt, this.camera);
    // hören, wo die Kamera ist (in der Kill-Cam also wie der Gegner)
    this.camera.getWorldDirection(_fwd);
    this.audio.updateListener(this.camera.position, _fwd);
    // Waffenkammer: die Vorschau dreht sich im Menü rechts im Bild. Außerhalb des Menüs nie (sonst
    // stünde sie in der Partie vor der eigenen Waffe)
    if (this.showcase?.visible && this.state !== 'menu') this.setShowcase(null);
    const showcase = this.state === 'menu' && !!this.showcase?.visible;
    if (showcase) this._turnShowcase(dt);
    // nach einem Kartenwechsel: erst zeichnen, wenn die Shader fertig sind (bis dahin bleibt das
    // letzte Bild stehen, meist liegt ohnehin "Klicken zum Spielen" darüber)
    if (this.compiling && performance.now() < this.compilingUntil) return;
    this.env.tick(dt);
    this._followShadow();
    if (this.renderer.needsShadowBake) this._bakeShadows();
    // Wellen und der Rundblick im Himmel (verschiebt sich, wenn die Kamera von der Mitte der Karte weggeht)
    WATER_TIME.value = (now / 1000) % 2000;
    this.env.sky.material.uniforms.uPanoAt.value.set(this.camera.position.x, this.camera.position.y - 3, this.camera.position.z);
    this.renderer.render(showVm || showcase || optic);
  }

  _updateCamera(dt, alpha) {
    const cam = this.camera;
    if (this.state === 'menu') {
      // langsamer Rundflug über die Arena hinter dem Hauptmenü
      this.menuAngle += dt * 0.05;
      const mc = MAP.menu;
      cam.position.set(Math.cos(this.menuAngle) * mc.rx, mc.y, Math.sin(this.menuAngle) * mc.rz);
      cam.lookAt(mc.look[0], mc.look[1], mc.look[2]);
      cam.fov = this.settings.fov;
      cam.updateProjectionMatrix();
      return;
    }
    // Atombombe von weitem bzw. Sicht aus dem Bomber, Anflug des Kampfhubschraubers
    this.hud.cine((this.nuke.cine || this.heli.intro > 0 || this.heli.crashing) && this.state !== 'results');
    if (this.piloting || this.nuke.cine) this.freeLook.relax(dt);
    else this.freeLook.reset();
    if (this.state !== 'results' && (this.nuke.camera(dt) || this.drop.camera(dt) || this.flight.camera(dt) || this.heli.camera(dt) || this.tanks.camera())) return;
    const p = this.player;
    const ws = this.weapons;
    p.eyePosition(_eye, alpha);
    if (this.mode === 'duel' && !p.alive && this.state !== 'results') {
      this.killcam.camera(dt, _eye);
      return;
    }
    this.killcam.resetDeathView();
    cam.position.copy(_eye);
    this.shakeAmt = Math.max(0, this.shakeAmt - dt * 1.5);
    const sh = this.shakeAmt * this.shakeAmt;
    const pitch = p.pitch + (ws.recoil.pitch * 0.5 + ws.kick.pitch) * DEG - p.mantleAmount * 0.09 + (Math.random() - 0.5) * sh * 0.05;
    const yaw = p.yaw + (ws.recoil.yaw * 0.5 + ws.kick.yaw) * DEG + (Math.random() - 0.5) * sh * 0.05;
    // beim Rutschen kippt die Kamera leicht zur Seite
    cam.rotation.set(pitch, yaw, (Math.random() - 0.5) * sh * 0.03 - p.slideAmount * 0.06 + p.mantleAmount * 0.045);
    this.setFov(this._targetFov());
    cam.updateMatrixWorld();
    this.viewCamera.quaternion.copy(cam.quaternion);
    this.viewCamera.updateMatrixWorld();
  }

  // Schnellnachrichten: T öffnet die Liste, solange sie offen ist, wählen 1 bis 6 eine Nachricht
  // (die Zahlentasten wechseln dann nicht die Waffe)
  _quickChat(input) {
    const hud = this.hud;
    if (input.consume('chat')) {
      if (this.mode !== 'duel') hud.message('Schnellnachrichten', 'Gibt es im Mehrspieler', 1.5);
      else hud.toggleChat(!hud.chatOpen);
    }
    if (!hud.chatOpen) return;
    for (let i = 1; i <= 6; i++) {
      if (!input.consume('slot' + i)) continue;
      this.match.sendChat?.(i - 1);
      hud.toggleChat(false);
      break;
    }
  }

  /**
   * Markieren fürs Team: die Stelle im Fadenkreuz, oder "Gegner gesichtet", wenn der Strahl vor der
   * Wand einen Gegner trifft. Die Mitspieler sehen das Zeichen ein paar Sekunden lang (hud.ping).
   */
  _ping(input) {
    if (!input.consume('ping')) return;
    const m = this.match;
    if (m.spectator) return;
    if (m.royale) {
      this._mark();
      return;
    }
    if (!m.teamMode) {
      this.hud.message('Markieren', 'Geht im Team-Spiel', 1.5);
      return;
    }
    const now = performance.now() / 1000;
    if (!this.player.alive || now - (this.pingAt || 0) < PING_EVERY) return;
    this.camera.getWorldPosition(_eye);
    this.camera.getWorldDirection(_fwd);
    const world = this.physics.raycast(_eye, _fwd, PING_RANGE);
    let dist = world ? world.distance : PING_RANGE;
    let foe = null;
    for (const r of this.foes) {
      const h = r.raycast(_eye, _fwd, dist);
      if (h) {
        dist = h.distance;
        foe = h;
      }
    }
    // in den Himmel gezeigt: nichts zu markieren
    if (!world && !foe) return;
    this.pingAt = now;
    m.sendPing(foe ? foe.point : _eye.clone().addScaledVector(_fwd, dist), foe ? 'gegner' : 'ort');
  }

  /** Battle Royale: große Karte auf und zu (Taste M, am Handy das Radar antippen); Klick setzt das Ziel, Rechtsklick nimmt es weg */
  _map(input) {
    const may = this._mapOk();
    if (input.consume('map') && may) this.toggleMap();
    if (!this.mapView) return;
    if (!may) this.mapView = null;
    else if (input.firePressed) {
      input.firePressed = false;
      // die noch gehaltene Maustaste ist kein Schuss
      this.weapons.holdFire = true;
      this.markMap(this.mapView.x, this.mapView.z);
    } else if (input.altPressed) {
      input.altPressed = false;
      this.hud.unmark();
      this.mapView = null;
    }
  }

  _mapOk() {
    const m = this.match;
    return !!m?.royale && !m.spectator && this.player.alive && m.phase !== 'end' && m.phase !== 'over' && !this.airstrikes.targeting && !this.nuke.cine;
  }

  toggleMap() {
    if (this.mapView) {
      this.mapView = null;
      return;
    }
    if (!this._mapOk()) return;
    const p = this.hud.pings.get('ziel')?.pos || (this.drop.busy ? this.drop.mapPos : this.heli.flying ? this.heli.rpos : this.player.feet);
    this.mapView = { x: p.x, z: p.z };
  }

  /** Ziel auf der Karte: das Oberste an dieser Stelle */
  markMap(x, z) {
    this.mapView = null;
    const hit = this.physics.raycast(_eye.set(x, 60, z), _fwd.set(0, -1, 0), 80);
    this.hud.mark(new THREE.Vector3(x, hit ? 60 - hit.distance : 0, z));
    this.audio.play('beep', { freq: 990 });
  }

  /**
   * Battle Royale: eigenes Ziel setzen, auch schon im Flugzeug (Landeplatz). Es bleibt auf Bildschirm und Radar, bis
   * man da ist; nochmal darauf gezeigt nimmt es weg.
   */
  _mark() {
    const old = this.hud.pings.get('ziel');
    this.camera.getWorldPosition(_eye);
    this.camera.getWorldDirection(_fwd);
    if (!this.player.alive) return;
    if (old && old.pos.clone().sub(_eye).angleTo(_fwd) < 0.05) {
      this.hud.unmark();
      return;
    }
    const world = this.physics.raycast(_eye, _fwd, MARK_RANGE);
    if (!world || world.distance < 2) return;
    this.hud.mark(_eye.clone().addScaledVector(_fwd, world.distance));
    this.audio.play('beep', { freq: 990 });
  }

  /**
   * Vorschau in der Waffenkammer: target = Waffe, 'messer' (beide Messer) oder 'spieler', skin =
   * Oberfläche. Gezeichnet wird sie wie die Waffe in der Hand (eigene Szene vor der Kamera). null = aus.
   * stage (Hauptmenü): Feld auf dem Bildschirm (Element), das die Figur ausfüllt; ohne steht sie rechts.
   */
  setShowcase(spec) {
    if (!this.showcase) {
      this.showcase = new THREE.Group();
      this.showcase.visible = false;
      this.viewCamera.add(this.showcase);
      this.showcaseModels = {};
    }
    const sc = this.showcase;
    for (const m of Object.values(this.showcaseModels)) m.visible = false;
    if (!spec) {
      sc.visible = false;
      this.viewmodel.root.visible = true;
      this._viewFov(this.settings.viewmodelFov);
      return;
    }
    const m = (this.showcaseModels[spec.target] ||= this._showcaseModel(spec.target));
    for (const part of m.userData.parts) applyFinish(part.model, part.names, spec.skin, part.scale);
    // das Gewehr in der Hand der Figur trägt den Skin des Wolfs
    if (m.userData.gun) applyFinish(m.userData.gun, PAINT.wolf, skinOf(this.looks, 'wolf'));
    m.userData.figur?.auffrischen();
    // Hauptmenü: groß im Feld stage, sonst rechts im Bild (Waffenkammer, Kisten)
    m.userData.stage = spec.stage || null;
    this._viewFov(m.userData.stage ? MENU_FOV : this.settings.viewmodelFov);
    if (!m.userData.stage) {
      m.position.copy(m.userData.home);
      m.scale.setScalar(1);
      for (const c of m.children) c.visible = true;
    }
    m.visible = true;
    sc.visible = true;
    // die Waffe in der Hand gehört nicht in die Vorschau, auch kein Magazin, das noch herausfiel
    this.viewmodel.root.visible = false;
    this.viewmodel.clearDrops();
    this.viewCamera.quaternion.identity();
    this.viewCamera.updateMatrixWorld();
    this.env.viewSun.intensity = 2.6;
    this.viewScene.environmentIntensity = 0.85;
  }

  // Modell für die Vorschau: Waffe ohne Arme, auf gleiche Größe gebracht, seitlich gezeigt
  _showcaseModel(target) {
    const holder = new THREE.Group();
    const parts = [];
    const add = (name, paint, scale, size, x) => {
      const src = this.assets.models[name].clone();
      // Waffenmodelle bringen die Arme der Ego-Ansicht mit, die gehören nicht in die Vorschau
      const remove = [];
      src.traverse((o) => { if (/^(Hand|Wrist|Sleeve)/.test(o.name)) remove.push(o); });
      for (const o of remove) o.removeFromParent();
      // Atombombe ohne Fallschirm
      if (name === 'atombombe') src.getObjectByName('Chute')?.removeFromParent();
      nurFein(src);
      mergeByMaterial(src);
      src.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
      const box = new THREE.Box3().setFromObject(src);
      const dim = box.getSize(new THREE.Vector3());
      const k = size / Math.max(dim.x, dim.y, dim.z);
      const pivot = new THREE.Group();
      src.position.copy(box.getCenter(new THREE.Vector3())).multiplyScalar(-1);
      pivot.add(src);
      pivot.scale.setScalar(k);
      pivot.position.x = x;
      holder.add(pivot);
      parts.push({ model: src, names: paint, scale, pivot });
    };
    if (target === 'spieler') {
      const figur = new Figur(this.assets.models.soldier, { schau: true });
      const soldier = figur.root;
      // Helm in der Farbe der Ausrüstung (im Spiel zeigt er die Teamfarbe)
      figur.stoffe.Helmet.color.set('#a79f82');
      // im Menü steht sie vor heller Kulisse: etwas kräftigeres Licht auf Stoff und Ausrüstung
      figur.stoffe.Uniform.color.multiplyScalar(1.3);
      figur.stoffe.Ausruestung.color.multiplyScalar(1.2);
      for (const mesh of figur.meshes) mesh.frustumCulled = false;
      const gun = this.assets.models.wolf.clone();
      const left = gun.getObjectByName('HandL')?.getWorldPosition(new THREE.Vector3());
      const arms = [];
      gun.traverse((o) => { if (/^(Hand|Wrist|Sleeve)/.test(o.name)) arms.push(o); });
      for (const o of arms) o.removeFromParent();
      nurGrob(gun);
      mergeByMaterial(gun);
      gun.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
      applyFinish(gun, PAINT.wolf, skinOf(this.looks, 'wolf'));
      figur.n.anchor.add(gun);
      figur.griff('lang', left ? left.toArray() : [-0.02, -0.01, -0.28]);
      menuHaltung(figur, 0);
      holder.userData.gun = gun;
      holder.userData.figur = figur;
      // 1,85 m groß in der Vorschau, die Mitte im Drehpunkt
      const k = 1.85 / FIGUR_HOEHE;
      const pivot = new THREE.Group();
      soldier.position.y = -FIGUR_HOEHE / 2;
      pivot.add(soldier);
      pivot.scale.setScalar(k);
      holder.add(pivot);
      parts.push({ model: soldier, names: ['Uniform'], scale: 8, pivot });
      // weicher Schatten unter den Füßen: sonst schwebt die Figur vor der Karte (Hauptmenü)
      holder.add(footShadow(-1.85 / 2));
      holder.position.set(1.05, -0.05, -3.4);
      holder.userData.spin = true;
    } else if (target === 'messer') {
      add('karambit', PAINT.karambit, 40, 0.3, -0.2);
      add('butterfly', PAINT.butterfly, 40, 0.34, 0.2);
      holder.position.set(0.5, 0, -1.15);
    } else if (STREAKS[target]) {
      // Abschussserien: Drohne, F-22, Kampfhubschrauber, Atombombe
      const model = { drohne: 'drohne', luftschlag: 'f22', hubschrauber: 'heli', atombombe: 'atombombe' }[target];
      add(model, [], 1, target === 'drohne' ? 0.72 : 0.95, 0);
      holder.position.set(0.55, 0, -1.5);
      holder.userData.spin = 0.45;
    } else {
      const pistol = WEAPONS[target].slot === 'secondary';
      add(WEAPONS[target].model, PAINT[target] || [], 22, pistol ? 0.5 : 0.9, 0);
      holder.position.set(pistol ? 0.5 : 0.55, 0, pistol ? -1.2 : -1.45);
    }
    holder.userData.parts = parts;
    holder.userData.t = 0;
    holder.userData.home = holder.position.clone();
    this.showcase.add(holder);
    return holder;
  }

  _turnShowcase(dt) {
    for (const m of Object.values(this.showcaseModels)) {
      if (!m.visible) continue;
      m.userData.t += dt;
      const t = m.userData.t;
      const staged = m.userData.stage && this._fitStage(m);
      if (m.userData.figur) menuHaltung(m.userData.figur, t);
      for (const part of m.userData.parts) {
        // Hauptmenü: halb zur Seite gedreht, wiegt sich langsam hin und her
        if (staged) {
          part.pivot.rotation.set(0, MENU_YAW + Math.sin(t * 0.35) * 0.3, 0);
          continue;
        }
        // Spieler dreht sich ganz, Waffen schwenken hin und her (Lauf nach rechts)
        const spin = m.userData.spin;
        part.pivot.rotation.set(spin === true ? 0 : spin ? 0.3 : 0.12 + Math.sin(t * 0.7) * 0.12,
          spin ? t * (spin === true ? 0.6 : spin) : -Math.PI / 2 + Math.sin(t * 0.5) * 0.55, 0);
      }
    }
  }

  /**
   * Hauptmenü: die Figur so weit vor die Kamera stellen, dass sie das Feld stage auf dem Bildschirm
   * ausfüllt (Platz und Größe legt das CSS fest, auch beim Scrollen am Handy). false, wenn das Feld
   * gerade keine Größe hat oder nicht im Bild liegt (dann ist die Figur aus).
   */
  _fitStage(m) {
    const r = m.userData.stage.getBoundingClientRect();
    const w = window.innerWidth || 1, h = window.innerHeight || 1;
    // die Figur ist 1,85 m groß; mit dem Gewehr braucht sie gut halb so viel Breite wie Höhe
    const px = Math.min(r.height * 0.92, r.width * 1.7);
    // zu klein oder (am Handy) aus dem Bild gescrollt: dann gar nicht zeichnen
    const ok = px > 40 && r.bottom > 0 && r.top < h;
    for (const c of m.children) c.visible = ok;
    if (!ok) return false;
    const cam = this.viewCamera;
    const tan = Math.tan((cam.fov * DEG) / 2);
    let d = (1.85 * h) / (2 * tan * px);
    // weiter als 8 m (kleines Feld): stattdessen kleiner machen, die Kamera sieht nur 10 m weit
    const s = Math.min(1, 8 / d);
    d *= s;
    m.scale.setScalar(s);
    const x = ((r.left + r.width / 2) / w) * 2 - 1;
    const y = 1 - ((r.top + r.height / 2) / h) * 2;
    m.position.set(x * d * tan * cam.aspect, y * d * tan, -d);
    return true;
  }

  // Sichtfeld der Kamera für Waffe und Vorschau (im Hauptmenü enger, siehe MENU_FOV)
  _viewFov(fov) {
    const cam = this.viewCamera;
    if (cam.fov === fov) return;
    cam.fov = fov;
    cam.updateProjectionMatrix();
  }

  // Waffe im Schatten dunkler machen: Strahl vom Auge Richtung Sonne
  _viewLighting(dt) {
    this.sunCheckT -= dt;
    if (this.sunCheckT <= 0) {
      this.sunCheckT = 0.1;
      const hit = this.physics.raycast(this.camera.position, this.env.sunDir, 90);
      this.viewLightTarget = hit ? 0.22 : 1;
    }
    this.viewLight += ((this.viewLightTarget ?? 1) - this.viewLight) * Math.min(1, dt * 6);
    this.env.viewSun.intensity = 2.6 * this.viewLight;
    this.viewScene.environmentIntensity = 0.5 + 0.35 * this.viewLight;
  }
}
