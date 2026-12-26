// Licht des Himmels, ausgerechnet von scripts/himmel-klein.mjs (nicht von Hand ändern). sun: Richtung zur Sonne vor der
// Drehung, mean und dir: Umgebungslicht als grobe Näherung (Licht auf eine Fläche mit Normale n = mean + dir · n je
// Farbkanal), glare: die Sonnenscheibe selbst, sh: neun Kugelfunktionen für die Lichtsonde (schon gedreht)
export const HIMMELSLICHT = {
  sun: [0.556442, 0.73992, 0.378008],
  mean: [0.279372, 0.328552, 0.478887],
  glare: [1.526745, 1.534168, 1.388674],
  dir: [[0.113269, 0.111711, 0.07311], [0.141302, 0.131333, 0.088589], [0.202863, 0.195889, 0.12188]],
  sh: [
    [2.343392, 2.52431, 2.928291],
    [2.081548, 2.150082, 2.182192],
    [-0.598802, -0.639078, -0.679253],
    [1.892454, 1.990632, 2.045594],
    [2.635864, 2.682368, 2.536487],
    [-0.820592, -0.841452, -0.809198],
    [-1.497159, -1.515324, -1.441033],
    [-0.731042, -0.765115, -0.770573],
    [-0.264924, -0.231332, -0.135358],
  ],
};
