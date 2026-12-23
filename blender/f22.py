"""F-22 Raptor für den Luftschlag und als Begleitschutz im Battle Royale (seit 23.12.2026, Finns Wunsch: dieselbe
wie in seinen Kurzvideos).

Das Modell ist fremd: „F-22 Raptor - Fighter Jet - Free“ von bohmerang,
https://sketchfab.com/3d-models/f-22-raptor-fighter-jet-free-508de5c48845456bb033fb267ebe1d1e
Lizenz CC BY-NC-SA 4.0: nur nicht-kommerziell, mit Namensnennung, Bearbeitungen unter derselben Lizenz (auch
public/assets/models/f22.glb). Siehe public/lizenzen/f22.txt. Soll das Spiel einmal Geld verdienen, muss es raus;
eine eigene F-22 ohne diese Bindung baut f22_eigen.py.

Hier wird es nur passend gemacht: Länge 18,92 m, Nase nach +Y, weniger Zeichenaufrufe, Lack wie im Video
(animierte-kurzvideos/jetvergleich/real/szene.py), dazu Punkte für Triebwerke, Flügelspitzen und Bordkanone.
"""
import math
import os
import bpy
from mathutils import Matrix, Vector
from lib import _bsdf, empty, join_meshes, parent_all, pbr_mat, triangle_count

QUELLE = os.environ.get('F22_QUELLE', 'D:/YouTube/Animationsvideos/Jetvergleich/modelle/f-22.glb')
LAENGE = 18.92
MITTE = 10.0   # Drehpunkt so weit hinter der Nasenspitze


def build_f22():
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=QUELLE)
    new = [o for o in bpy.data.objects if o not in before]
    bpy.context.view_layer.update()
    meshes = [o for o in new if o.type == 'MESH']
    pts = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
    x0, x1 = min(p.x for p in pts), max(p.x for p in pts)
    f = LAENGE / (x1 - x0)
    # Nase von +X nach +Y drehen, Drehpunkt in die Mitte
    M = Matrix.Rotation(math.pi / 2, 4, 'Z') @ Matrix.Scale(f, 4) @ Matrix.Translation((-(x1 - MITTE / f), 0, 0))
    air, glass = [], []
    for o in meshes:
        name = o.material_slots[0].material.name
        if 'hud' in name.lower():
            continue
        me = o.data.copy()
        me.transform(M @ o.matrix_world)
        # nur die ersten Texturkoordinaten werden gebraucht
        while len(me.uv_layers) > 1:
            me.uv_layers.remove(me.uv_layers[-1])
        q = bpy.data.objects.new(o.name, me)
        bpy.context.scene.collection.objects.link(q)
        (glass if 'glass' in name.lower() else air).append(q)
    for o in new:
        bpy.data.objects.remove(o, do_unlink=True)

    # Lack wie im Video: Originalfarben, halb metallisch, seidenmatt
    skin = air[0].data.materials[0]
    skin.name = 'F22Skin'
    b = _bsdf(skin)
    for k, v in (('Roughness', 0.42), ('Metallic', 0.35)):
        for l in list(b.inputs[k].links):
            skin.node_tree.links.remove(l)
        b.inputs[k].default_value = v
    gold = pbr_mat('F22Glass', (0.3, 0.19, 0.055), metal=0.92, rough=0.07)
    for o in glass:
        o.data.materials.clear()
        o.data.materials.append(gold)
    root = empty('F22')
    join_meshes(air, 'Airframe')
    join_meshes(glass, 'Canopy')
    for s, tag in ((1, 'R'), (-1, 'L')):
        empty('Glow' + tag, (0.63 * s, -6.2, 0.02))
        empty('Tip' + tag, (6.72 * s, -3.6, -0.13))
    empty('Muzzle', (1.45, 2.9, 0.5))
    parent_all(root)
    for o in bpy.context.scene.objects:
        if o.type == 'MESH':
            print('F22', o.name, triangle_count(o))
    return root
