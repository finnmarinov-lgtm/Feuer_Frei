import * as THREE from 'three';
import { MAP } from './map.js';
import { SNOW } from './shade.js';
import { Ferninseln } from './fernsicht.js';

// Rundblick am Boden (Finns Wunsch vom 22.12.2026: „auch die Berge und so drumherum“). Alles ab CLOSE rund um die
// Arenen (Berge, Bergdörfer, Orte, Straßen, Wälder, Schiffe) ist ein Rundbild mit Alpha, das der Himmel mitzeigt.
// Bis 26.12.2026 entstand es beim Laden als Aufnahme einfacher Dreiecke, seitdem kommt es fertig gerechnet aus Blender
// (blender/fernsicht.py: ausgewaschene Berge, richtige Häuser, Schatten) und zeigt dieselbe Gegend wie die Luftansicht,
// weil es auf demselben Plan beruht (landplan.js). Im Spiel kostet es nur einen Blick in eine Textur, und nur dort, wo
// Himmel zu sehen ist; das Laden ist schneller als vorher.
//
// Wer am Plan einer Arena etwas ändert (landplan.js, Höhen in landscape.js), muss das Rundbild neu rechnen.
//
// Damit sich der Hintergrund beim Laufen glaubwürdig verschiebt, liegt das Bild auf einer gedachten Kugel
// (Radius REACH) um die Mitte der Karte. Was näher als CLOSE steht, würde dabei verrutschen: Das zeichnet
// landscape.js am Boden als echte Häuser und Bäume.
//
// Die Insel hat ringsum Meer: Dort stehen die fernen Inseln als Tafeln im Wasser (fernsicht.js).

export const CLOSE = 95;
const REACH = 480;
// Winkel über dem Horizont, die das Bild zeigt (Grad), wie in blender/fernsicht.py
const UNTEN = -8, OBEN = 18;
// Karten mit eigenem Bild für den Winter
const WINTER = ['hof'];
// hellster Wert im Bild (gespeichert wird die Wurzel, dann reichen 8 Bit)
export const PANO_MAX = 3;

const BASE = `${import.meta.env.BASE_URL}assets/textures/fern/`;

/** Bild ohne Zwischengrößen und ohne Umrechnung der Farben; Alpha bleibt getrennt */
function laden(datei) {
  return new THREE.TextureLoader().loadAsync(BASE + datei).then((t) => {
    t.generateMipmaps = false;
    t.minFilter = THREE.LinearFilter;
    t.wrapS = THREE.RepeatWrapping;
    return t;
  });
}

export class Panorama {
  constructor(renderer, scene, env, landscape) {
    this.r = renderer;
    this.env = env;
    this.land = landscape;
    this.key = null;
    this.inseln = new Ferninseln(scene, env.sky.material.uniforms.uIntensity);
  }

  /** Bild zur Karte, Jahreszeit und Grafikstufe laden; das Versprechen ist erfüllt, wenn es auf der Grafikkarte liegt */
  build(level = 1) {
    const meer = MAP.land === 'meer';
    const datei = `${MAP.id}${SNOW.value && WINTER.includes(MAP.id) ? '-winter' : ''}${level >= 3 ? '_fein' : ''}.webp`;
    if (this.key === datei) return this.ready;
    this.key = datei;
    const u = this.env.sky.material.uniforms;
    // anderes Gebiet: das alte Bild nicht stehen lassen, bis das neue da ist
    if (this.map !== MAP.id) this._weg(u);
    this.map = MAP.id;
    // unter dem Horizont, wo nichts gezeichnet ist: auf der Insel geht das Meer ohne Kante in den Dunst über
    u.uFloor.value.copy(u.uHaze.value);
    this.ready = laden(datei).then((t) => {
      if (this.key !== datei) {
        t.dispose();
        return;
      }
      this.r.initTexture(t);
      this._weg(u);
      this.bild = t;
      if (meer) this.inseln.zeigen(t);
      else {
        u.uPano.value = t;
        u.uPanoReach.value = REACH;
        u.uPanoLage.value.set(THREE.MathUtils.degToRad(UNTEN), 1 / THREE.MathUtils.degToRad(OBEN - UNTEN), 1);
      }
    }).catch((e) => {
      // ohne Bild bleibt es beim Dunst am Horizont, das Spiel läuft weiter
      console.warn('Fernsicht nicht geladen:', datei, e);
      if (this.key === datei) this.key = null;
    });
    return this.ready;
  }

  _weg(u) {
    u.uPanoLage.value.z = 0;
    u.uPano.value = null;
    this.inseln.weg();
    this.bild?.dispose();
    this.bild = null;
  }
}
