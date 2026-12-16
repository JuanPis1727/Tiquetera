import bpy
print("=== COLECCIONES ===")
def walk(col, d=0):
    print("  " * d + f"[{col.name}] objetos={len(col.objects)}")
    for c in col.children:
        walk(c, d + 1)
walk(bpy.context.scene.collection)
print("=== OBJETOS (tipo, verts, hijos de instancias) ===")
tipos = {}
for o in bpy.data.objects:
    tipos[o.type] = tipos.get(o.type, 0) + 1
print(tipos)
for o in bpy.data.objects:
    if o.type == 'MESH':
        m = o.data
        mods = [x.type for x in o.modifiers]
        print(f"{o.name} verts={len(m.vertices)} parent={o.parent.name if o.parent else None} mods={mods} inst={o.instance_type}")
print("=== TOTAL ===", len(bpy.data.objects))
