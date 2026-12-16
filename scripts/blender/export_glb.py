"""Crea Silla_Maestra_ConEspaldar / Silla_Maestra_SinEspaldar, borra las mallas Sillas_* y exporta el GLB.
Uso: blender -b untitled.blend --python export_glb.py -- <salida.glb>"""
import sys, math, bpy, bmesh
from mathutils import Vector, Matrix
OUT = sys.argv[sys.argv.index("--") + 1]
RADIO = 0.35

src = bpy.data.objects["Sillas_Oriental_Baja_S01"]
bm = bmesh.new(); bm.from_mesh(src.data)
mw = src.matrix_world
visto, islas = set(), []
for v in bm.verts:
    if v.index in visto: continue
    pila, comp = [v], []; visto.add(v.index)
    while pila:
        x = pila.pop(); comp.append(x)
        for e in x.link_edges:
            y = e.other_vert(x)
            if y.index not in visto: visto.add(y.index); pila.append(y)
    c = sum(((mw @ q.co) for q in comp), Vector()) / len(comp)
    islas.append((c, comp))

grupo = []
for c0, _ in islas:
    g = [(c, comp) for c, comp in islas if math.hypot(c.x - c0.x, c.y - c0.y) < RADIO and abs(c.z - c0.z) < 0.42]
    if len(g) == 18:
        grupo = g; break
assert grupo, "no se encontro una silla de 18 piezas"

todos = [q for _, comp in grupo for q in comp]
pts = [mw @ q.co for q in todos]
cen = sum(pts, Vector()) / len(pts)
zmin, zmax = min(p.z for p in pts), max(p.z for p in pts)
mid = (zmin + zmax) / 2
mean = lambda L: sum(L, Vector()) / len(L)
back = mean([p for p in pts if p.z > mid]) - mean([p for p in pts if p.z <= mid]); back.z = 0
frente = -back.normalized() if back.length > 0.02 else Vector((-cen.x, -cen.y, 0)).normalized()
# 'frente' -> -Y de Blender (= +Z glTF/Three); centrada en el origen con la base en y=0
rot = Matrix.Rotation(math.atan2(-1, 0) - math.atan2(frente.y, frente.x), 4, 'Z')
ancla = Vector((cen.x, cen.y, zmin))

def crear(nombre, con_espaldar):
    # cada caja = 6 caras consecutivas; el espaldar es la caja que sube por encima de 'mid'
    cajas = [[comp for _, comp in grupo[i:i + 6]] for i in range(0, len(grupo), 6)]
    es_esp = lambda caja: any(max((mw @ q.co).z for q in comp) > mid for comp in caja)
    comps = [comp for caja in cajas if con_espaldar or not es_esp(caja) for comp in caja]
    ids = {q.index for comp in comps for q in comp}
    nb = bmesh.new(); mapa = {}
    for comp in comps:
        for q in comp:
            mapa[q.index] = nb.verts.new(rot @ ((mw @ q.co) - ancla))
    for f in bm.faces:
        if all(v.index in ids for v in f.verts):
            nb.faces.new([mapa[v.index] for v in f.verts])
    me = bpy.data.meshes.new(nombre); nb.to_mesh(me); nb.free()
    if src.data.materials: me.materials.append(src.data.materials[0])
    o = bpy.data.objects.new(nombre, me)
    bpy.data.collections["Estadio_Estatico"].objects.link(o)
    print("MAESTRA", nombre, "piezas:", len(comps), "verts:", len(me.vertices))

crear("Silla_Maestra_ConEspaldar", True)
crear("Silla_Maestra_SinEspaldar", False)
bm.free()

for o in [o for o in bpy.data.objects if o.name.startswith("Sillas_")]:
    bpy.data.objects.remove(o, do_unlink=True)
bpy.data.collections.remove(bpy.data.collections["Sillas_3D"])

bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_apply=True, export_cameras=False,
                          export_lights=False, export_image_format='JPEG')
print("EXPORT OK", OUT)
