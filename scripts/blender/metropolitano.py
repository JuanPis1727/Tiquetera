"""
Estadio Metropolitano Roberto Meléndez (Barranquilla) - versión remodelada
Blender 4.2 / 5.x.  Uso (genera el JSON de asientos y el GLB para el visor):
    blender -b --python metropolitano.py -- <asientos.json> <salida.glb>
Sin argumentos escribe ~/Desktop/metropolitano_asientos.json y no exporta GLB.
Mismo formato del Atanasio (sectores <Tribuna>_S<nn>, Silla_Maestra_*, Cancha_Franja_*, Lineas_Cancha, Arco_*).
"""
import bpy
import math
import json
import os
import sys
import random
from mathutils import Vector

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
RUTA_JSON = ARGS[0] if ARGS else os.path.expanduser("~/Desktop/metropolitano_asientos.json")
RUTA_GLB = ARGS[1] if len(ARGS) > 1 else None
CREAR_SILLAS_3D = False   # las sillas las instancia el visor desde el catálogo (JSON); True = solo para renders en Blender

bpy.ops.wm.read_factory_settings(use_empty=True)
escena = bpy.context.scene
random.seed(11)


# ==========================================
# MATERIALES
# ==========================================
def crear_material(nombre, color, roughness=0.7, emission=0.0, metallic=0.0, emi_color=None):
    mat = bpy.data.materials.new(name=nombre)
    mat.use_nodes = True
    rgba = (color[0], color[1], color[2], 1.0)
    mat.diffuse_color = rgba
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
        if emission > 0:
            e = emi_color or color
            entrada = bsdf.inputs.get("Emission Color") or bsdf.inputs.get("Emission")
            entrada.default_value = (e[0], e[1], e[2], 1.0)
            bsdf.inputs["Emission Strength"].default_value = emission
    return mat


mat_cesped = crear_material("Mat_Cesped", (0.060, 0.230, 0.040), 0.9)
mat_cesped_claro = crear_material("Mat_Cesped_Claro", (0.085, 0.290, 0.050), 0.9)
mat_cesped_borde = crear_material("Mat_Cesped_Borde", (0.070, 0.210, 0.050), 0.9)
mat_lineas = crear_material("Mat_Lineas", (0.85, 0.85, 0.85), 0.6)
mat_concreto = crear_material("Mat_Concreto", (0.42, 0.41, 0.38), 0.9)
mat_concreto_claro = crear_material("Mat_Concreto_Claro", (0.66, 0.65, 0.62), 0.9)
mat_pasillo = crear_material("Mat_Pasillo", (0.52, 0.52, 0.54), 0.8)
mat_oscuro = crear_material("Mat_Concreto_Oscuro", (0.012, 0.014, 0.018), 0.95)
mat_borde_vomitorio = crear_material("Mat_Borde_Vomitorio", (0.55, 0.02, 0.02), 0.7)
mat_baranda = crear_material("Mat_Baranda", (0.55, 0.57, 0.60), 0.4, metallic=0.7)
mat_vidrio = crear_material("Mat_Vidrio", (0.03, 0.08, 0.11), 0.08, metallic=0.5)
mat_vidrio_calido = crear_material("Mat_Vidrio_Calido", (0.34, 0.42, 0.48), 0.2, metallic=0.3)
mat_red = crear_material("Mat_Red", (0.7, 0.7, 0.7), 0.8)
mat_foco = crear_material("Mat_Reflector", (1.0, 0.96, 0.86), 0.2, emission=3.0)
mat_plaza = crear_material("Mat_Plaza", (0.50, 0.51, 0.52), 0.9)
mat_plaza_claro = crear_material("Mat_Plaza_Camino", (0.72, 0.72, 0.72), 0.9)
mat_asfalto = crear_material("Mat_Asfalto_Ext", (0.14, 0.145, 0.155), 0.95)
mat_hoja = crear_material("Mat_Palma_Hoja", (0.045, 0.19, 0.050), 0.9)
mat_tronco = crear_material("Mat_Palma_Tronco", (0.38, 0.30, 0.20), 0.9)

# Fachada remodelada
mat_fachada_roja = crear_material("Mat_Fachada_Roja", (0.72, 0.03, 0.03), 0.45)
mat_fachada_blanca = crear_material("Mat_Fachada_Blanca", (0.93, 0.93, 0.94), 0.4)
mat_piel = crear_material("Mat_Piel_Fachada", (0.70, 0.70, 0.72), 0.9)
mat_techo = crear_material("Mat_Techo_Blanco", (0.95, 0.95, 0.96), 0.45)
mat_techo_inf = crear_material("Mat_Techo_Inferior", (0.13, 0.13, 0.15), 0.8)
mat_mastil = crear_material("Mat_Mastil", (0.92, 0.92, 0.94), 0.4, metallic=0.2)
mat_led_rojo = crear_material("Mat_LED_Rojo", (0.9, 0.02, 0.02), 0.3, emission=2.5)
mat_toldo = crear_material("Mat_Toldo_Acceso", (0.72, 0.72, 0.75), 0.6)

# Graderías
mat_sec_rojo = crear_material("Mat_Graderia_Rojo", (0.58, 0.015, 0.012), 0.6)
mat_sec_blanco = crear_material("Mat_Graderia_Blanco", (0.82, 0.82, 0.84), 0.6)
mat_sec_negro = crear_material("Mat_Graderia_Negro_VIP", (0.018, 0.021, 0.028), 0.55)

ROJO = ("ROJO", mat_sec_rojo, "#dc2626")
BLANCO = ("BLANCO", mat_sec_blanco, "#f1f5f9")
PALETA = {"R": ROJO, "B": BLANCO}


def nueva_coleccion(nombre):
    col = bpy.data.collections.new(nombre)
    escena.collection.children.link(col)
    return col


col_estadio = nueva_coleccion("Estadio_Estatico")
col_exterior = nueva_coleccion("Estadio_Exterior")
col_sectores = nueva_coleccion("Sectores_Interactivos")
col_sillas = nueva_coleccion("Sillas_3D")
col_camaras = nueva_coleccion("Camaras_Luces")


# ==========================================
# CONSTRUCTOR DE MALLAS
# ==========================================
class Malla:
    """Acumula caras y crea un solo objeto (mucho más liviano que miles de objetos)."""

    def __init__(self):
        self.v, self.f = [], []

    def cara(self, *pts):
        n = len(self.v)
        self.v.extend(pts)
        self.f.append(tuple(range(n, n + len(pts))))

    def caja(self, centro, dim, rot_z=0.0):
        cx, cy, cz = centro
        hx, hy, hz = dim[0] / 2, dim[1] / 2, dim[2] / 2
        c, s = math.cos(rot_z), math.sin(rot_z)
        p = [(cx + x * c - y * s, cy + x * s + y * c, cz + z)
             for z in (-hz, hz) for x, y in ((-hx, -hy), (hx, -hy), (hx, hy), (-hx, hy))]
        for i in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4),
                  (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
            self.cara(*[p[k] for k in i])

    def viga(self, p1, p2, grosor):
        a, b = Vector(p1), Vector(p2)
        d = b - a
        if d.length < 0.01:
            return
        d.normalize()
        ref = Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0))
        u = d.cross(ref).normalized() * (grosor / 2)
        w = d.cross(u).normalized() * (grosor / 2)
        r = [a - u - w, a + u - w, a + u + w, a - u + w]
        t = [q + (b - a) for q in r]
        for i in range(4):
            j = (i + 1) % 4
            self.cara(tuple(r[i]), tuple(r[j]), tuple(t[j]), tuple(t[i]))
        self.cara(*[tuple(q) for q in reversed(r)])
        self.cara(*[tuple(q) for q in t])

    def prisma(self, sup, grueso):
        """Losa: cuadrilátero superior 'sup' con espesor 'grueso' hacia abajo."""
        inf = [(x, y, z - grueso) for x, y, z in sup]
        self.cara(*sup)
        self.cara(*reversed(inf))
        for i in range(4):
            j = (i + 1) % 4
            self.cara(sup[i], inf[i], inf[j], sup[j])

    def objeto(self, nombre, mat, col):
        if not self.f:
            return None
        mesh = bpy.data.meshes.new(f"Mesh_{nombre}")
        mesh.from_pydata(self.v, [], self.f)
        mesh.update()
        mesh.materials.append(mat)
        obj = bpy.data.objects.new(nombre, mesh)
        col.objects.link(obj)
        return obj


def crear_caja(nombre, dim, loc, mat, col, rot_z=0.0):
    m = Malla()
    m.caja(loc, dim, math.radians(rot_z))
    return m.objeto(nombre, mat, col)


def crear_viga(nombre, p1, p2, grosor, mat, col):
    m = Malla()
    m.viga(p1, p2, grosor)
    return m.objeto(nombre, mat, col)


def crear_rect(nombre, x0, x1, y0, y1, z, mat, col=col_estadio):
    m = Malla()
    m.cara((x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z))
    return m.objeto(nombre, mat, col)


# ==========================================
# GEOMETRÍA
# ==========================================
A0, B0, EXP_OVALO = 48.0, 70.5, 2.7      # óvalo interior (sin pista: la grada queda pegada a la cancha)
PROF = 0.72                              # profundidad del escalón
ALTO_B, ALTO_A = 0.42, 0.50              # alto del escalón: baja / alta
Z_BAJA, FILAS_B = 1.1, 22                # cancha rebajada: la grada baja arranca a 1.1 m
FILAS_A = 30
TOPE_BAJA = Z_BAJA + FILAS_B * ALTO_B
OFF_ALTA = FILAS_B * PROF + 5.5          # circulación entre bandejas
Z_ALTA = 12.6
OFF_FONDO = OFF_ALTA + FILAS_A * PROF
TOPE_ALTA = Z_ALTA + FILAS_A * ALTO_A
ASIENTO = 0.50                           # ancho de silla

# Cubierta: anillo continuo inclinado
FILA_TECHO = 8
OFF_TECHO_IN = OFF_ALTA + FILA_TECHO * PROF
Z_TECHO_IN = Z_ALTA + FILA_TECHO * ALTO_A + 8.5
PEND_TECHO = 0.40

# Fachada
F0 = OFF_FONDO + 3.5                     # pie de la fachada
Z_FB = 6.5                               # altura del basamento de vidrio
F1 = F0 + 7.6                            # remate (sobresale hacia afuera)


def z_techo(off):
    return Z_TECHO_IN + PEND_TECHO * (off - OFF_TECHO_IN)


Z_TOP = z_techo(F1)
TUNEL_OCC = (6, 2.6)                     # túnel de jugadores, Occidental (filas que corta, semiancho)


def punto_ovalo(t, off):
    a, b = A0 + off, B0 + off
    c, s = math.cos(t), math.sin(t)
    return (a * math.copysign(abs(c) ** (2.0 / EXP_OVALO), c),
            b * math.copysign(abs(s) ** (2.0 / EXP_OVALO), s))


def p3(t, off, z):
    x, y = punto_ovalo(t, off)
    return (x, y, z)


def alto_escalon(t, es_alta):
    return ALTO_A if es_alta else ALTO_B


def angulo_tunel(off, semi):
    """Semiancho angular de un túnel centrado en el eje X (lado Occidental/Oriental)."""
    return math.asin(min(1.0, (semi / (B0 + off)) ** (EXP_OVALO / 2)))


def anillo(nombre, off0, z0, off1, z1, mat, col, segs=192, huecos=None):
    """Superficie de 360° entre dos perfiles (z puede ser número o función del ángulo)."""
    f0 = z0 if callable(z0) else (lambda t: z0)
    f1 = z1 if callable(z1) else (lambda t: z1)
    cortes = [2 * math.pi * i / segs for i in range(segs + 1)]
    bocas = []
    if huecos:
        bocas = [(c - angulo_tunel(off0, w), c + angulo_tunel(off0, w)) for c, w in huecos.items()]
        cortes = sorted(cortes + [x for par in bocas for x in par])
    m = Malla()
    for a0, a1 in zip(cortes, cortes[1:]):
        if a1 - a0 < 1e-6 or any(i < (a0 + a1) / 2 < f for i, f in bocas):
            continue
        m.cara(p3(a0, off0, f0(a0)), p3(a0, off1, f1(a0)),
               p3(a1, off1, f1(a1)), p3(a1, off0, f0(a1)))
    return m.objeto(nombre, mat, col)


def baranda(nombre, off, zfun, col, alto=1.05, segs=240, huecos=None):
    m = Malla()
    for i in range(segs):
        a0, a1 = 2 * math.pi * i / segs, 2 * math.pi * (i + 1) / segs
        am = (a0 + a1) / 2
        if huecos and any(abs(am - c) < angulo_tunel(off, w) + 0.02 for c, w in huecos.items()):
            continue
        m.viga(p3(a0, off, zfun(a0) + alto), p3(a1, off, zfun(a1) + alto), 0.09)
        m.viga(p3(a0, off, zfun(a0) + alto * 0.5), p3(a1, off, zfun(a1) + alto * 0.5), 0.05)
        m.viga(p3(a0, off, zfun(a0)), p3(a0, off, zfun(a0) + alto), 0.07)
    return m.objeto(nombre, mat_baranda, col)


# ==========================================
# 1. CANCHA (sin pista atlética)
# ==========================================
def disco_ovalo(nombre, off, z, mat, segs=160):
    m = Malla()
    m.cara(*[p3(2 * math.pi * i / segs, off, z) for i in range(segs)])
    m.objeto(nombre, mat, col_estadio)


disco_ovalo("Grama_Perimetral", 0.0, -0.02, mat_cesped_borde)

ancho_franja = 105.0 / 18
for i in range(18):
    y0 = -52.5 + i * ancho_franja
    crear_rect(f"Cancha_Franja_{i+1:02d}", -34, 34, y0, y0 + ancho_franja, 0.0,
               mat_cesped if i % 2 else mat_cesped_claro)

lineas = Malla()
Z_L, G = 0.012, 0.14


def linea(x0, y0, x1, y1):
    d = Vector((x1 - x0, y1 - y0, 0)).normalized()
    n = Vector((-d.y, d.x, 0)) * (G / 2)
    a, b = Vector((x0, y0, Z_L)), Vector((x1, y1, Z_L))
    lineas.cara(tuple(a - n), tuple(b - n), tuple(b + n), tuple(a + n))


def rectangulo(x0, y0, x1, y1):
    linea(x0, y0, x1, y0)
    linea(x1, y0, x1, y1)
    linea(x1, y1, x0, y1)
    linea(x0, y1, x0, y0)


def arco(cx, cy, r, a0, a1, n=48):
    pts = [(cx + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)),
            cy + r * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]
    for p, q in zip(pts, pts[1:]):
        linea(p[0], p[1], q[0], q[1])


rectangulo(-33.85, -52.35, 33.85, 52.35)
linea(-33.85, 0, 33.85, 0)
arco(0, 0, 9.15, 0, 360, 96)
arco(0, 0, 0.18, 0, 360, 12)
corte = math.degrees(math.asin((16.5 - 11.0) / 9.15))
for s in (1, -1):
    yf = s * 52.35
    rectangulo(-20.16, yf - s * 16.5, 20.16, yf)
    rectangulo(-9.16, yf - s * 5.5, 9.16, yf)
    arco(0, yf - s * 11.0, 0.18, 0, 360, 12)
    arco(0, yf - s * 11.0, 9.15, corte if s < 0 else 180 + corte,
         180 - corte if s < 0 else 360 - corte)
    for sx in (1, -1):
        ang = {(1, 1): 180, (-1, 1): 270, (-1, -1): 0, (1, -1): 90}[(sx, s)]
        arco(sx * 33.85, yf, 1.0, ang, ang + 90, 10)
lineas.objeto("Lineas_Cancha", mat_lineas, col_estadio)

# Arcos con red
for lado, s in (("Norte", 1), ("Sur", -1)):
    y0, y1 = s * 52.35, s * 54.35
    postes, red = Malla(), Malla()
    for x in (-3.66, 3.66):
        postes.viga((x, y0, 0), (x, y0, 2.44), 0.14)
        red.viga((x, y0, 2.44), (x, y1, 1.6), 0.05)
        red.viga((x, y1, 0), (x, y1, 1.6), 0.05)
    postes.viga((-3.73, y0, 2.44), (3.73, y0, 2.44), 0.14)
    for i in range(25):
        x = -3.66 + i * 7.32 / 24
        red.viga((x, y0, 2.44), (x, y1, 1.6), 0.015)
        red.viga((x, y1, 1.6), (x, y1, 0), 0.015)
    for k in range(6):
        red.viga((-3.66, y1, 1.6 * k / 5), (3.66, y1, 1.6 * k / 5), 0.015)
    postes.objeto(f"Arco_{lado}", mat_lineas, col_estadio)
    red.objeto(f"Red_Arco_{lado}", mat_red, col_estadio)

# Vallas LED perimetrales
for nom, dim, loc in (("Oriental", (0.15, 100.0, 0.9), (38.0, 0, 0.45)),
                      ("Norte", (68.0, 0.15, 0.9), (0, 55.5, 0.45)),
                      ("Sur", (68.0, 0.15, 0.9), (0, -55.5, 0.45)),
                      ("Occidental_N", (0.15, 32.0, 0.9), (-38.0, 34.0, 0.45)),
                      ("Occidental_S", (0.15, 32.0, 0.9), (-38.0, -34.0, 0.45))):
    crear_caja(f"Valla_LED_{nom}", dim, loc, mat_led_rojo, col_estadio)

# Muro frontal y baranda (con hueco para el túnel de jugadores)
HUECO_TUNEL = {math.pi: TUNEL_OCC[1]}
anillo("Muro_Frontal_Baja", 0.0, 0.0, 0.0, Z_BAJA, mat_concreto, col_estadio, huecos=HUECO_TUNEL)
baranda("Baranda_Frontal", 0.05, lambda t: Z_BAJA, col_estadio, huecos=HUECO_TUNEL)

# Túnel de jugadores (Occidental): boca oscura y muros siguiendo la pendiente
filas_t, semi_t = TUNEL_OCC
x_ini = -(A0 + 0.0)
x_fon = -(A0 + filas_t * PROF - 0.08)
z_fon = Z_BAJA + filas_t * ALTO_B
boca = Malla()
boca.cara((x_fon, -semi_t, 0), (x_fon, semi_t, 0), (x_fon, semi_t, z_fon), (x_fon, -semi_t, z_fon))
boca.cara((x_ini, -semi_t, 0.12), (x_fon, -semi_t, 0.12), (x_fon, semi_t, 0.12), (x_ini, semi_t, 0.12))
boca.objeto("Boca_Tunel_Occidental", mat_oscuro, col_estadio)
crear_caja("Dintel_Tunel_Occidental", (0.3, 2 * semi_t + 0.5, 0.3), (x_fon, 0, z_fon - 0.1), mat_concreto_claro, col_estadio)
for nom, ly in (("Sur", -1), ("Norte", 1)):
    muro = Malla()
    ya, yb = ly * semi_t, ly * (semi_t + 0.2)
    perfil = [(x_ini, 0.0), (x_ini, Z_BAJA + 0.35), (x_fon, z_fon + 0.35), (x_fon, 0.0)]
    for y in (ya, yb):
        muro.cara(*[(x, y, z) for x, z in perfil])
    for (x0, z0), (x1, z1) in zip(perfil, perfil[1:] + perfil[:1]):
        muro.cara((x0, ya, z0), (x0, yb, z0), (x1, yb, z1), (x1, ya, z1))
    muro.objeto(f"Portal_{nom}_Occidental", mat_concreto, col_estadio)

# Banquillos (lado occidental)
for i, y in enumerate((-13.0, 13.0), 1):
    techo, base = Malla(), Malla()
    perfil = [(-38.3, 0.0), (-38.4, 1.2), (-38.0, 1.85), (-37.2, 2.15), (-36.4, 2.0)]
    for (x0, z0), (x1, z1) in zip(perfil, perfil[1:]):
        techo.cara((x0, y - 4, z0), (x1, y - 4, z1), (x1, y + 4, z1), (x0, y + 4, z0))
    base.caja((-37.6, y, 0.45), (0.5, 7.6, 0.12))
    for k in range(5):
        techo.viga((-38.3, y - 4 + 2 * k, 0), (-36.4, y - 4 + 2 * k, 2.0), 0.07)
    techo.objeto(f"Banquillo_{i}_Cubierta", mat_vidrio, col_estadio)
    base.objeto(f"Banquillo_{i}_Banca", mat_sec_blanco, col_estadio)


# ==========================================
# 2. SILLAS
# ==========================================
def plantilla_silla():
    m = Malla()
    m.caja((0.0, 0.02, 0.23), (0.42, 0.36, 0.07))
    m.caja((0.0, -0.17, 0.45), (0.42, 0.07, 0.38))
    m.caja((0.0, -0.06, 0.10), (0.10, 0.10, 0.20))
    return m.v, m.f


SILLA_V, SILLA_F = plantilla_silla()


def agregar_silla(malla, x, y, z, giro):
    c, s = math.cos(giro), math.sin(giro)
    n = len(malla.v)
    malla.v.extend((x + vx * c - vy * s, y + vx * s + vy * c, z + vz) for vx, vy, vz in SILLA_V)
    malla.f.extend(tuple(n + i for i in cara) for cara in SILLA_F)


def giro_hacia_cancha(t, off):
    x0, y0 = punto_ovalo(t - 0.002, off)
    x1, y1 = punto_ovalo(t + 0.002, off)
    return math.atan2(y1 - y0, x1 - x0)


# ==========================================
# 3. TRIBUNAS
# ==========================================
asientos_export = []


def escalon(m, a0, a1, off0, off1, z_ini, f, es_alta):
    h0, h1 = alto_escalon(a0, es_alta), alto_escalon(a1, es_alta)
    z0, z1 = z_ini + f * h0, z_ini + f * h1
    t0, t1 = z0 + h0, z1 + h1
    m.cara(p3(a0, off0, z0), p3(a0, off0, t0), p3(a1, off0, t1), p3(a1, off0, z1))
    m.cara(p3(a0, off0, t0), p3(a0, off1, t0), p3(a1, off1, t1), p3(a1, off0, t1))


def escalera(nombre, a0, a1, offset_inicio, filas, z_inicio, alta, fila_ini=0):
    m = Malla()
    for f in range(fila_ini, filas):
        off = offset_inicio + f * PROF
        h0, h1 = alto_escalon(a0, alta), alto_escalon(a1, alta)
        for k in (0, 1):
            o0, o1 = off + k * PROF / 2, off + (k + 1) * PROF / 2
            b0 = z_inicio + f * h0 + k * h0 / 2
            b1 = z_inicio + f * h1 + k * h1 / 2
            m.cara(p3(a0, o0, b0), p3(a0, o0, b0 + h0 / 2), p3(a1, o0, b1 + h1 / 2), p3(a1, o0, b1))
            m.cara(p3(a0, o0, b0 + h0 / 2), p3(a0, o1, b0 + h0 / 2),
                   p3(a1, o1, b1 + h1 / 2), p3(a1, o0, b1 + h1 / 2))
    m.objeto(nombre, mat_pasillo, col_estadio)


def construir_tribuna(prefijo, pesos, colores, offset_inicio, filas, z_inicio, ang_ini, ang_fin,
                      tunel=None, vomitorios=(), fila_vom=4, invertir=False, alta=False):
    n_sec = len(pesos)
    assert len(colores) == n_sec, (prefijo, len(colores), n_sec)
    pasillo = 0.40
    disponible = (ang_fin - ang_ini) - (n_sec - 1) * pasillo
    cursor = ang_ini
    centro = math.radians((ang_ini + ang_fin) / 2)

    for idx, peso in enumerate(pesos):
        num = (n_sec - idx) if invertir else (idx + 1)
        sector = f"{prefijo}_S{num:02d}"
        color_nom, mat_sec, color_hex = PALETA[colores[idx]]

        span = disponible * peso / sum(pesos)
        a_ini, a_fin = math.radians(cursor), math.radians(cursor + span)
        cursor += span + pasillo

        tiene_vom = num in vomitorios and peso >= 0.7
        ancho = a_fin - a_ini
        vom = (a_ini + 0.20 * ancho, a_ini + 0.80 * ancho)

        def huecos(f):
            r = []
            if tunel and f < tunel[0]:
                d = angulo_tunel(offset_inicio + f * PROF, tunel[1])
                r.append((centro - d, centro + d))
            if tiene_vom and fila_vom <= f <= fila_vom + 2:
                r.append(vom)
            return r

        m = Malla()
        base = [a_ini + ancho * i / 10 for i in range(11)]
        for f in range(filas):
            hs = huecos(f)
            cortes = sorted(base + [x for h in hs for x in h if a_ini < x < a_fin])
            off0 = offset_inicio + f * PROF
            for a0, a1 in zip(cortes, cortes[1:]):
                if a1 - a0 < 1e-6 or any(i < (a0 + a1) / 2 < j for i, j in hs):
                    continue
                escalon(m, a0, a1, off0, off0 + PROF, z_inicio, f, alta)
        m.objeto(sector, mat_sec, col_sectores)

        if tiene_vom:
            h = alto_escalon((vom[0] + vom[1]) / 2, alta)
            off_a = offset_inicio + fila_vom * PROF
            off_b = off_a + 3 * PROF
            z_a = z_inicio + fila_vom * h
            z_b = z_inicio + (fila_vom + 3) * h
            hueco, muros, marco = Malla(), Malla(), Malla()
            angs = [vom[0] + (vom[1] - vom[0]) * i / 6 for i in range(7)]
            for a0, a1 in zip(angs, angs[1:]):
                hueco.cara(p3(a0, off_a, z_a), p3(a0, off_b, z_a), p3(a1, off_b, z_a), p3(a1, off_a, z_a))
                hueco.cara(p3(a0, off_b, z_a), p3(a0, off_b, z_b), p3(a1, off_b, z_b), p3(a1, off_b, z_a))
                marco.viga(p3(a0, off_a, z_a + h + 0.15), p3(a1, off_a, z_a + h + 0.15), 0.3)
                marco.viga(p3(a0, off_b, z_b + 0.45), p3(a1, off_b, z_b + 0.45), 0.3)
                muros.cara(p3(a0, off_a, z_a), p3(a0, off_a, z_a + h), p3(a1, off_a, z_a + h), p3(a1, off_a, z_a))
            for a in vom:
                muros.cara(p3(a, off_a, z_a), p3(a, off_b, z_a), p3(a, off_b, z_b + 0.45), p3(a, off_a, z_a + h + 0.15))
                marco.viga(p3(a, off_a, z_a + h + 0.15), p3(a, off_b, z_b + 0.45), 0.3)
            hueco.objeto(f"Vomitorio_Hueco_{sector}", mat_oscuro, col_estadio)
            muros.objeto(f"Vomitorio_Muros_{sector}", mat_concreto, col_estadio)
            marco.objeto(f"Vomitorio_Brocal_{sector}", mat_concreto_claro, col_estadio)

        if idx < n_sec - 1:
            escalera(f"Pasillo_{sector}", a_fin, a_fin + math.radians(pasillo), offset_inicio,
                     filas, z_inicio, alta,
                     tunel[0] if tunel and abs(a_fin - centro) < math.radians(1.5) else 0)

        sillas = Malla()
        for f in range(filas):
            off_m = offset_inicio + (f + 0.55) * PROF
            p_ini, p_fin = punto_ovalo(a_ini, off_m), punto_ovalo(a_fin, off_m)
            n_sillas = max(2, int(math.hypot(p_fin[0] - p_ini[0], p_fin[1] - p_ini[1]) / ASIENTO))
            paso = ancho / n_sillas
            for s in range(n_sillas):
                t = a_ini + (s + 0.5) * paso
                if any(i - paso * 0.45 < t < j + paso * 0.45 for i, j in huecos(f)):
                    continue
                x, y = punto_ovalo(t, off_m)
                z = z_inicio + (f + 1) * alto_escalon(t, alta)
                giro = giro_hacia_cancha(t, off_m)
                if CREAR_SILLAS_3D:
                    agregar_silla(sillas, x, y, z, giro)
                asientos_export.append({
                    "tribuna": prefijo,
                    "sector": sector,
                    "numero_sector": num,
                    "color_bloque": color_nom,
                    "color_hex": color_hex,
                    "tiene_espaldar": True,
                    "fila": f + 1,
                    "numero": s + 1,
                    # Coordenadas Y-up (three.js / glTF)
                    "x": round(x, 3),
                    "y": round(z, 3),
                    "z": round(-y, 3),
                    "rot_y": round(giro, 4),
                })
        if CREAR_SILLAS_3D:
            sillas.objeto(f"Sillas_{sector}", mat_sec, col_sillas)


def pesos(n):
    return [0.7] + [1.0] * (n - 2) + [0.7]


def alternar(n, inicio="B"):
    otro = "R" if inicio == "B" else "B"
    return "".join(inicio if i % 2 == 0 else otro for i in range(n))


# Bandeja baja: toda roja. Bandeja alta: franjas rojiblancas.
BAJA_LADO, BAJA_CAB = "R" * 14, "R" * 12
ALTA_LADO, ALTA_CAB = alternar(16), alternar(14)

# Lados Oriental / Occidental y cabeceras Norte / Sur
L0, L1 = -40.0, 40.0
# El Oriental tiene tres niveles (plano oficial de zonas): Baja, Media y Alta. La Media sale de las últimas filas de la bandeja baja.
FILAS_OB = 15
FILAS_OM = FILAS_B - FILAS_OB
construir_tribuna("Oriental_Baja", pesos(14), BAJA_LADO, 0.0, FILAS_OB, Z_BAJA, L0, L1,
                  vomitorios=(4, 11), fila_vom=8, invertir=True)
construir_tribuna("Oriental_Media", pesos(14), "B" * 14, FILAS_OB * PROF, FILAS_OM, Z_BAJA + FILAS_OB * ALTO_B, L0, L1,
                  invertir=True)
construir_tribuna("Oriental_Alta", pesos(16), ALTA_LADO, OFF_ALTA, FILAS_A, Z_ALTA, L0, L1,
                  vomitorios=(3, 8, 14), fila_vom=10, invertir=True, alta=True)
construir_tribuna("Norte_Baja", pesos(12), BAJA_CAB, 0.0, FILAS_B, Z_BAJA, 40.5, 139.5,
                  vomitorios=(4, 9), fila_vom=8, invertir=True)
construir_tribuna("Norte_Alta", pesos(14), ALTA_CAB, OFF_ALTA, FILAS_A, Z_ALTA, 40.5, 139.5,
                  vomitorios=(3, 7, 12), fila_vom=10, invertir=True, alta=True)
construir_tribuna("Occidental_Baja", pesos(14), BAJA_LADO, 0.0, FILAS_B, Z_BAJA, 140.0, 220.0,
                  tunel=TUNEL_OCC, vomitorios=(4, 11), fila_vom=8)
construir_tribuna("Occidental_Alta", pesos(16), ALTA_LADO, OFF_ALTA, FILAS_A, Z_ALTA, 140.0, 220.0,
                  vomitorios=(3, 8, 14), fila_vom=10, alta=True)
construir_tribuna("Sur_Baja", pesos(12), BAJA_CAB, 0.0, FILAS_B, Z_BAJA, 220.5, 319.5,
                  vomitorios=(4, 9), fila_vom=8)
construir_tribuna("Sur_Alta", pesos(14), ALTA_CAB, OFF_ALTA, FILAS_A, Z_ALTA, 220.5, 319.5,
                  vomitorios=(3, 7, 12), fila_vom=10, alta=True)

for i, ang in enumerate((40.0, 139.5, 220.0, 319.5), 1):
    a0, a1 = math.radians(ang), math.radians(ang + 0.5)
    escalera(f"Pasillo_Esquina_Baja_{i}", a0, a1, 0.0, FILAS_B, Z_BAJA, False)
    escalera(f"Pasillo_Esquina_Alta_{i}", a0, a1, OFF_ALTA, FILAS_A, Z_ALTA, True)


# ==========================================
# 4. CIRCULACIÓN, PALCOS Y REMATES
# ==========================================
anillo("Circulacion_Media", FILAS_B * PROF, TOPE_BAJA, OFF_ALTA, TOPE_BAJA, mat_concreto, col_estadio)
anillo("Muro_Media", OFF_ALTA, TOPE_BAJA, OFF_ALTA, Z_ALTA, mat_concreto, col_estadio)
anillo("Franja_Roja_Media", OFF_ALTA - 0.02, TOPE_BAJA + 0.5, OFF_ALTA - 0.02, Z_ALTA - 0.2,
       mat_sec_rojo, col_estadio)
baranda("Baranda_Media", FILAS_B * PROF + 0.1, lambda t: TOPE_BAJA, col_estadio, alto=0.95)

# Palcos VIP (Occidental): cajas de vidrio entre bandejas
palcos, vidrio, losa = Malla(), Malla(), Malla()
N_P, ta, tb = 14, math.radians(152), math.radians(208)
o0, o1 = FILAS_B * PROF + 0.9, OFF_ALTA - 0.4
zb, zt = TOPE_BAJA, TOPE_BAJA + 2.1
for i in range(N_P):
    a0 = ta + (tb - ta) * i / N_P + 0.004
    a1 = ta + (tb - ta) * (i + 1) / N_P - 0.004
    vidrio.cara(p3(a0, o0, zb), p3(a1, o0, zb), p3(a1, o0, zt), p3(a0, o0, zt))
    losa.cara(p3(a0, o0, zt), p3(a1, o0, zt), p3(a1, o1, zt), p3(a0, o1, zt))
    losa.cara(p3(a0, o0, zt), p3(a1, o0, zt), p3(a1, o0, zt + 0.4), p3(a0, o0, zt + 0.4))
    for a in (a0, a1):
        palcos.cara(p3(a, o0, zb), p3(a, o1, zb), p3(a, o1, zt), p3(a, o0, zt))
vidrio.objeto("Palcos_Vidrio", mat_vidrio, col_estadio)
losa.objeto("Palcos_Losa", mat_techo, col_estadio)
palcos.objeto("Palcos_Muros", mat_concreto, col_estadio)

# Parapeto posterior
anillo("Parapeto_Superior", OFF_FONDO, TOPE_ALTA - 0.2, OFF_FONDO, TOPE_ALTA + 1.1, mat_concreto, col_estadio)
anillo("Corredor_Superior", OFF_FONDO, TOPE_ALTA, OFF_FONDO + 2.5, TOPE_ALTA, mat_concreto, col_estadio)


# ==========================================
# 5. CUBIERTA BLANCA CONTINUA
# ==========================================
N_PAN = 288
techo = Malla()
for i in range(N_PAN):
    a0 = 2 * math.pi * (i + 0.12) / N_PAN
    a1 = 2 * math.pi * (i + 0.88) / N_PAN
    techo.prisma([p3(a0, OFF_TECHO_IN, Z_TECHO_IN), p3(a0, F1, Z_TOP),
                  p3(a1, F1, Z_TOP), p3(a1, OFF_TECHO_IN, Z_TECHO_IN)], 0.45)
techo.objeto("Cubierta_Lamas", mat_techo, col_exterior)
anillo("Cubierta_Inferior", OFF_TECHO_IN, Z_TECHO_IN - 0.5, F1, Z_TOP - 0.5, mat_techo_inf, col_exterior)

# Viga perimetral interior con LED rojo y reflectores
borde = Malla()
luces = Malla()
for i in range(180):
    a0, a1 = 2 * math.pi * i / 180, 2 * math.pi * (i + 1) / 180
    borde.viga(p3(a0, OFF_TECHO_IN, Z_TECHO_IN - 0.55), p3(a1, OFF_TECHO_IN, Z_TECHO_IN - 0.55), 0.55)
    if i % 2 == 0:
        t = (a0 + a1) / 2
        x, y = punto_ovalo(t, OFF_TECHO_IN + 0.8)
        luces.caja((x, y, Z_TECHO_IN - 1.0), (0.7, 0.7, 0.5), giro_hacia_cancha(t, OFF_TECHO_IN))
borde.objeto("Cubierta_Borde_LED", mat_led_rojo, col_exterior)
luces.objeto("Cubierta_Reflectores", mat_foco, col_exterior)


# ==========================================
# 6. FACHADA: lamas verticales rojas y blancas
# ==========================================
def off_fachada(z):
    return F0 + (z - Z_FB) / (Z_TOP - Z_FB) * (F1 - F0)


# Piel interior oscura (da profundidad entre las lamas)
piel = Malla()
SEG_P = 180
for i in range(SEG_P):
    a0, a1 = 2 * math.pi * i / SEG_P, 2 * math.pi * (i + 1) / SEG_P
    piel.cara(p3(a0, F0 - 0.3, Z_FB), p3(a1, F0 - 0.3, Z_FB),
              p3(a1, F1 - 0.3, Z_TOP), p3(a0, F1 - 0.3, Z_TOP))
piel.objeto("Piel_Fachada", mat_piel, col_exterior)

N_FIN = 720
rojas, blancas, arco_rojo = Malla(), Malla(), Malla()
zona = Z_TOP - Z_FB
for i in range(N_FIN):
    a0 = 2 * math.pi * i / N_FIN
    a1 = a0 + 2 * math.pi / N_FIN * 0.55
    relieve = 0.55 if i % 2 else 0.0
    zs = Z_FB + zona * (0.26 - 0.12 * math.cos(2 * (a0 + a1) / 2))  # franja roja baja, más ancha hacia las cabeceras
    for za, zb_, malla in ((Z_FB + 0.5, zs, rojas), (zs, Z_TOP, blancas)):
        malla.cara(p3(a0, off_fachada(za) + relieve, za), p3(a1, off_fachada(za) + relieve, za),
                   p3(a1, off_fachada(zb_) + relieve, zb_), p3(a0, off_fachada(zb_) + relieve, zb_))
for i in range(180):
    a0, a1 = 2 * math.pi * i / 180, 2 * math.pi * (i + 1) / 180
    z0 = Z_FB + zona * (0.26 - 0.12 * math.cos(2 * a0))
    z1 = Z_FB + zona * (0.26 - 0.12 * math.cos(2 * a1))
    arco_rojo.viga(p3(a0, off_fachada(z0) + 0.8, z0), p3(a1, off_fachada(z1) + 0.8, z1), 0.45)
rojas.objeto("Fachada_Lamas_Rojas", mat_fachada_roja, col_exterior)
blancas.objeto("Fachada_Lamas_Blancas", mat_fachada_blanca, col_exterior)
arco_rojo.objeto("Fachada_Arco_Rojo", mat_fachada_roja, col_exterior)

# Remate blanco sobre el techo
anillo("Fachada_Remate", F1 + 0.3, Z_TOP - 0.2, F1 + 0.3, Z_TOP + 0.8, mat_fachada_blanca, col_exterior)

# Basamento de vidrio cálido con pilastras y marquesina
anillo("Basamento_Vidrio", F0 - 0.2, 0.0, F0 - 0.2, Z_FB, mat_vidrio_calido, col_exterior)
anillo("Marquesina", F0 - 0.4, Z_FB, F0 + 2.4, Z_FB, mat_concreto_claro, col_exterior)
anillo("Marquesina_Canto", F0 + 2.4, Z_FB - 0.5, F0 + 2.4, Z_FB, mat_concreto_claro, col_exterior)
pilastras = Malla()
for i in range(120):
    t = 2 * math.pi * i / 120
    pilastras.viga(p3(t, F0 + 0.3, 0.0), p3(t, F0 + 0.3, Z_FB), 0.55)
pilastras.objeto("Basamento_Pilastras", mat_concreto_claro, col_exterior)

# Accesos principales con toldo naranja
for i in range(8):
    t = 2 * math.pi * (i + 0.5) / 8
    x, y = punto_ovalo(t, F0 + 3.2)
    crear_caja(f"Acceso_Principal_{i+1}", (12.0, 4.5, 0.5), (x, y, 4.4), mat_toldo, col_exterior,
               rot_z=math.degrees(giro_hacia_cancha(t, F0 + 3.2)))
    crear_caja(f"Acceso_Puerta_{i+1}", (9.0, 0.3, 3.8), (*punto_ovalo(t, F0 - 0.1), 1.9), mat_oscuro, col_exterior,
               rot_z=math.degrees(giro_hacia_cancha(t, F0)))

# Mástiles inclinados con tirantes sobre el borde de la cubierta
mastiles, tirantes = Malla(), Malla()
N_MAST = 24
for i in range(N_MAST):
    t = 2 * math.pi * i / N_MAST
    base = p3(t, F1 - 1.2, Z_TOP + 0.4)
    cima = p3(t, F1 + 2.8, Z_TOP + 15.0)
    mastiles.viga(base, cima, 0.55)
    for dt in (-0.035, 0.035):
        pie = p3(t + dt, F1 - 9.0, z_techo(F1 - 9.0) + 0.2)
        tirantes.viga(cima, pie, 0.12)
mastiles.objeto("Mastiles_Cubierta", mat_mastil, col_exterior)
tirantes.objeto("Mastiles_Tirantes", mat_mastil, col_exterior)


# ==========================================
# 7. ENTORNO
# ==========================================
crear_rect("Plazoleta_Exterior", -300, 300, -330, 330, -0.15, mat_plaza, col_exterior)
anillo("Anillo_Peatonal", F1 + 4.0, -0.12, F1 + 14.0, -0.12, mat_plaza_claro, col_exterior, segs=200)
anillo("Anillo_Vial", F1 + 30.0, -0.11, F1 + 44.0, -0.11, mat_asfalto, col_exterior, segs=200)


def malla_palma():
    m = Malla()
    m.viga((0, 0, 0), (0.5, 0, 7.5), 0.45)
    for k in range(9):
        a = 2 * math.pi * k / 9
        ca, sa = math.cos(a), math.sin(a)
        cx, cy = 0.5, 0.0
        z0 = 7.5
        p_med = (cx + 2.0 * ca, cy + 2.0 * sa, z0 + 0.7)
        p_pun = (cx + 4.2 * ca, cy + 4.2 * sa, z0 - 1.3)
        ox, oy = -sa * 0.55, ca * 0.55
        m.cara((cx, cy, z0), (p_med[0] + ox, p_med[1] + oy, p_med[2]), p_pun,
               (p_med[0] - ox, p_med[1] - oy, p_med[2]))
    mesh = bpy.data.meshes.new("Mesh_Palma")
    mesh.from_pydata(m.v, [], m.f)
    mesh.materials.append(mat_hoja)
    return mesh


palma = malla_palma()
for i in range(70):
    t = 2 * math.pi * (i + random.uniform(-0.25, 0.25)) / 70
    x, y = punto_ovalo(t, F1 + random.uniform(5.0, 12.0))
    obj = bpy.data.objects.new(f"Palma_{i+1:02d}", palma)
    obj.location = (x, y, -0.1)
    e = random.uniform(0.8, 1.3)
    obj.scale = (e, e, e)
    obj.rotation_euler = (0, 0, random.uniform(0, 6.28))
    col_exterior.objects.link(obj)


# ==========================================
# 8. LUCES, CÁMARAS Y EXPORTACIÓN
# ==========================================
mundo = bpy.data.worlds.new("Cielo")
mundo.use_nodes = True
fondo = mundo.node_tree.nodes.get("Background")
fondo.inputs["Color"].default_value = (0.55, 0.66, 0.80, 1.0)
fondo.inputs["Strength"].default_value = 0.75
escena.world = mundo

sol = bpy.data.lights.new("Sol", "SUN")
sol.energy = 2.6
sol.angle = math.radians(2)
sol.color = (1.0, 0.95, 0.86)
obj_sol = bpy.data.objects.new("Sol", sol)
obj_sol.rotation_euler = (math.radians(38), math.radians(24), 0)
col_camaras.objects.link(obj_sol)
escena.view_settings.view_transform = "Standard"


def camara(nombre, pos, mira, lente):
    cam = bpy.data.cameras.new(nombre)
    cam.lens = lente
    cam.clip_end = 3000.0
    obj = bpy.data.objects.new(nombre, cam)
    obj.location = pos
    obj.rotation_euler = (Vector(mira) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
    col_camaras.objects.link(obj)
    return obj


escena.camera = camara("Cam_Aerea", (-185, -215, 150), (0, 0, 12), 42)
camara("Cam_Fachada", (28, -215, 7), (0, -126, 24), 30)
camara("Cam_Interior", (62, -8, 26), (-52, 4, 10), 30)
camara("Cam_Cabecera", (0, -62, 38), (0, 70, 12), 34)
camara("Cam_Planta", (0, 0, 420), (0, 0.01, 0), 34)
escena.render.resolution_x, escena.render.resolution_y = 1600, 900

os.makedirs(os.path.dirname(os.path.abspath(RUTA_JSON)), exist_ok=True)
with open(RUTA_JSON, "w", encoding="utf-8") as f:
    json.dump(asientos_export, f)


# ==========================================
# 9. SILLAS MAESTRAS Y EXPORTACIÓN GLB (visor web)
# ==========================================
def silla_maestra(nombre, con_espaldar):
    """Base en z=0, centrada en el origen; el frente mira a -Y de Blender (= +Z en glTF/Three)."""
    m = Malla()
    m.caja((0.0, 0.0, 0.40), (0.44, 0.44, 0.06))          # asiento
    m.caja((0.0, 0.02, 0.19), (0.10, 0.30, 0.38))         # pedestal
    if con_espaldar:
        m.caja((0.0, 0.20, 0.66), (0.44, 0.05, 0.46))     # espaldar, detrás del asiento
    return m.objeto(nombre, mat_sec_blanco, col_estadio)


if RUTA_GLB:
    silla_maestra("Silla_Maestra_ConEspaldar", True)
    silla_maestra("Silla_Maestra_SinEspaldar", False)
    bpy.ops.export_scene.gltf(filepath=RUTA_GLB, export_format="GLB", export_apply=True, export_cameras=False,
                              export_lights=False, export_image_format="NONE")
    print("EXPORT OK", RUTA_GLB)

print(f"Metropolitano remodelado listo. Total sillas: {len(asientos_export)}")
