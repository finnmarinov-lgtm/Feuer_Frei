import * as THREE from 'three';

// Raketenwerfer voll im Anschlag: Durch die Optik ist alles leicht orange getönt (Wunsch von Finn,
// 02.12.2026; Rand und Fadenkreuz: ui/optik.js). Ein Rechteck über das ganze Bild nimmt die Farben mal
// (Multiplizieren): Schwarz bleibt schwarz, Grün und vor allem Blau werden schwächer. Es liegt in der
// Szene der Waffe in der Hand und kommt damit nach der Welt (die Waffe selbst ist dann ausgeblendet).
// Im Zwischenbild sind die Farben noch linear, bei direkter Ausgabe (schwache Grafikchips) schon für
// den Bildschirm umgerechnet: deshalb zwei Werte für dieselbe Tönung.
const LINEAR = new THREE.Color(1, 0.72, 0.4);
const SCREEN = LINEAR.clone().convertLinearToSRGB();

export function opticTint() {
  const material = new THREE.ShaderMaterial({
    uniforms: { uTint: { value: LINEAR.clone() } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform vec3 uTint;\nvoid main() { gl_FragColor = vec4(uTint, 1.0); }',
    blending: THREE.MultiplyBlending,
    premultipliedAlpha: true,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  mesh.name = 'Optik-Toenung';
  mesh.frustumCulled = false;
  mesh.renderOrder = 1000;
  mesh.visible = false;
  /** direct: der Renderer zeichnet ohne Zwischenbild direkt auf die Leinwand */
  mesh.setDirect = (direct) => material.uniforms.uTint.value.copy(direct ? SCREEN : LINEAR);
  return mesh;
}
