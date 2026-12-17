# Lista los objetos estaticos del estadio que se solapan con un sector (para identificar accesos/vomitorios).
import bpy, sys
from mathutils import Vector
sector = sys.argv[sys.argv.index('--') + 1]
def bbox(o):
    pts = [o.matrix_world @ Vector(c) for c in o.bound_box]
    return (Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts))),
            Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts))))
s = bpy.data.objects[sector]
smin, smax = bbox(s)
print('SECTOR', sector, [round(v, 1) for v in smin], [round(v, 1) for v in smax])
for o in bpy.data.objects:
    if o.type != 'MESH' or o.name == sector or o.name.startswith(('Sillas_', 'Silla_')): continue
    a, b = bbox(o)
    if all(a[i] <= smax[i] and b[i] >= smin[i] for i in range(3)):
        dim = b - a
        cols = [c.name for c in o.users_collection]
        print(f'{o.name:40s} verts={len(o.data.vertices):6d} dim=({dim.x:.1f},{dim.y:.1f},{dim.z:.1f}) col={cols}')
