# Exporta la huella (casco convexo en planta) de cada acceso del estadio, en coordenadas Blender (x, y) + altura.
import bpy, json
from mathutils import Vector
from mathutils.geometry import convex_hull_2d
out = []
for o in bpy.data.objects:
    if o.type != 'MESH' or not o.name.startswith(('Vomitorio_Hueco_', 'Vomitorio_Brocal_', 'Pasillo_')): continue
    pts = [o.matrix_world @ v.co for v in o.data.vertices]
    xy = [Vector((p.x, p.y)) for p in pts]
    idx = convex_hull_2d(xy)
    out.append({'nombre': o.name, 'poligono': [[round(xy[i].x, 3), round(xy[i].y, 3)] for i in idx],
                'zmin': round(min(p.z for p in pts), 3), 'zmax': round(max(p.z for p in pts), 3)})
with open(r'C:\Repositorios\Tiquetera\scripts\data\accesos_estadio.json', 'w') as f:
    json.dump(out, f)
print('ACCESOS', len(out))
