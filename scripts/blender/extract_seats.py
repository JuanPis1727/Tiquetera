"""Reconstruye asientos individuales a partir de las mallas fusionadas Sillas_<sector>.

Uso: blender -b untitled.blend --python extract_seats.py -- <salida.json>
Coordenadas de salida en convención Three.js / glTF (Y arriba): x = bx, y = bz, z = -by.
"""
import sys, json, math, colorsys, collections
import bpy, bmesh

OUT = sys.argv[sys.argv.index("--") + 1]
RADIO = 0.35        # m, fusión de islas en el plano horizontal (XY de Blender)
BANDA_FILA = 0.42   # m, altura de banda de una fila
CENTRO = (0.0, 0.0)


def islas(obj):
    """Centroide mundial (x, y, z) de cada isla conectada del mesh."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    mw = obj.matrix_world
    visto, res = set(), []
    for v in bm.verts:
        if v.index in visto:
            continue
        pila, n, sx, sy, sz = [v], 0, 0.0, 0.0, 0.0
        visto.add(v.index)
        while pila:
            x = pila.pop()
            w = mw @ x.co
            sx += w.x; sy += w.y; sz += w.z; n += 1
            for e in x.link_edges:
                y = e.other_vert(x)
                if y.index not in visto:
                    visto.add(y.index); pila.append(y)
        res.append((sx / n, sy / n, sz / n))
    bm.free()
    return res


def agrupar(puntos):
    """Agrupa centroides a menos de RADIO en horizontal -> un centroide por silla."""
    celdas = collections.defaultdict(list)   # celda -> índices de clusters
    cl = []                                   # [sx, sy, sz, n]
    for (x, y, z) in puntos:
        cx, cy = int(math.floor(x / RADIO)), int(math.floor(y / RADIO))
        hallado = None
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for i in celdas.get((cx + dx, cy + dy), ()):
                    c = cl[i]
                    if math.hypot(c[0] / c[3] - x, c[1] / c[3] - y) < RADIO and abs(c[2] / c[3] - z) < BANDA_FILA:
                        hallado = i; break
                if hallado is not None: break
            if hallado is not None: break
        if hallado is None:
            cl.append([x, y, z, 1]); celdas[(cx, cy)].append(len(cl) - 1)
        else:
            c = cl[hallado]; c[0] += x; c[1] += y; c[2] += z; c[3] += 1
    return [(c[0] / c[3], c[1] / c[3], c[2] / c[3]) for c in cl]


def nombre_color(hexa):
    r, g, b = (int(hexa[i:i + 2], 16) / 255 for i in (1, 3, 5))
    h, s, v = colorsys.rgb_to_hsv(r, g, b)
    if v < 0.18: return "NEGRO"
    if s < 0.15: return "BLANCO" if v > 0.8 else "GRIS"
    d = h * 360
    if d < 15 or d >= 340: return "ROJO"
    if d < 40: return "NARANJA"
    if d < 70: return "AMARILLO"
    if d < 170: return "VERDE"
    if d < 260: return "AZUL"
    return "MORADO"


def color_sector(nombre):
    o = bpy.data.objects.get(nombre)
    if o and o.material_slots and o.material_slots[0].material:
        m = o.material_slots[0].material
        c = tuple(m.diffuse_color)[:3]
        if m.use_nodes:
            for n in m.node_tree.nodes:
                if n.type == "BSDF_PRINCIPLED":
                    c = tuple(n.inputs["Base Color"].default_value)[:3]; break
        lin = lambda u: round(255 * (u ** (1 / 2.2)))   # lineal -> sRGB aproximado
        return "#%02x%02x%02x" % tuple(lin(u) for u in c)
    return "#888888"


def ordenar(sector_pts):
    """Filas por altura (1 = más cercana a la cancha / más baja) y números izq->der mirando al centro."""
    pts = sorted(sector_pts, key=lambda p: p[2])
    filas, cur, zref = [], [], None
    for p in pts:
        if zref is None or p[2] - zref > BANDA_FILA / 2:
            if cur: filas.append(cur)
            cur, zref = [p], p[2]
        else:
            cur.append(p)
        zref = sum(q[2] for q in cur) / len(cur)
    if cur: filas.append(cur)
    mx = sum(p[0] for p in pts) / len(pts); my = sum(p[1] for p in pts) / len(pts)
    ref = math.atan2(my - CENTRO[1], mx - CENTRO[0])
    def ang(p):
        a = math.atan2(p[1] - CENTRO[1], p[0] - CENTRO[0]) - ref
        return (a + math.pi) % (2 * math.pi) - math.pi
    out = []
    for fi, fila in enumerate(filas, 1):
        # mirando al centro, izquierda->derecha = ángulo creciente (antihorario visto desde arriba)
        for ni, p in enumerate(sorted(fila, key=ang), 1):
            out.append((fi, ni, p))
    return out


asientos, resumen = [], collections.OrderedDict()
for o in sorted(bpy.data.objects, key=lambda o: o.name):
    if o.type != "MESH" or not o.name.startswith("Sillas_"):
        continue
    sector = o.name[len("Sillas_"):]
    tribuna, _, num = sector.rpartition("_S")
    hexa = color_sector(sector)
    sillas = agrupar(islas(o))
    for fila, numero, p in ordenar(sillas):
        asientos.append({
            "tribuna": tribuna, "sector": sector, "numero_sector": int(num),
            "color_bloque": nombre_color(hexa), "color_hex": hexa,
            "fila": fila, "numero": numero,
            "x": round(p[0], 2), "y": round(p[2], 2), "z": round(-p[1], 2),
        })
    resumen.setdefault(tribuna, []).append((sector, len(sillas)))

with open(OUT, "w", encoding="utf-8") as f:
    json.dump(asientos, f, separators=(",", ":"))
print("=== RESUMEN ===")
total = 0
for t, lst in resumen.items():
    s = sum(n for _, n in lst); total += s
    print(f"RES {t}: sectores={len(lst)} sillas={s} min={min(n for _, n in lst)} max={max(n for _, n in lst)}")
print(f"RES TOTAL={total}")
