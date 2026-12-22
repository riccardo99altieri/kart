# -*- coding: utf-8 -*-
"""
Collezione: cinque kart e cinque piloti in più, tutti in assets/collezione.glb.
Riusa attrezzi e texture di crea_kart.py (il kart Basico) e segue le stesse misure: vedi assets/SPECIFICHE-KART.md.

  Scocca_<kart>     con la shape key muso_stretto
  Pilota_<pilota>   senza il braccio destro
  Braccio_<pilota>  braccio destro, con l'origine nella spalla: il gioco lo muove per usare gli strumenti
  Ruota_<kart>      raggio 1, larghezza 1, asse X, lato bello verso +X; quanto è grande lo dice KART_LOOK nel gioco

Esecuzione (in fondo si può chiedere solo il modello, senza immagini di controllo):
  "C:\\Program Files\\Blender Foundation\\Blender 5.2\\blender.exe" --background --python assets/sorgenti/crea_collezione.py [-- --senza-render]
"""

import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import crea_kart as ck  # noqa: E402

GLB_PATH = os.path.join(ck.ASSETS_DIR, "collezione.glb")
SIZE = 1024
VER, DET = 0, 1
SPALLA = Vector((-0.205, 0.105, 0.695))
rad = math.radians


# ---------------------------------------------------------------------------
# Atlante: le tessere del Basico che servono, rimpicciolite, più quelle nuove dipinte qui
# ---------------------------------------------------------------------------
VECCHIE = ["EXHAUST", "ENGINE", "SEAT", "BUMPER_RUBBER", "CHASSIS_METAL", "TAILLIGHT", "ROTOR_CHROME",
           "GLOVE", "RED_ACCENT", "EXHAUST_BORE"]


def sfuma(basso, alto, curva=1.0):
    """Tessera 128x128 sfumata dal basso (v=0) all'alto: fa da ombra di contatto già dipinta."""
    v = np.linspace(0, 1, 128, dtype=np.float32)[:, None, None] ** curva
    t = np.ones((128, 128, 4), dtype=np.float32)
    t[:, :, :3] = np.array(basso)[None, None, :] * (1 - v) + np.array(alto)[None, None, :] * v
    return t


def griglia():
    y, x = np.mgrid[0:128, 0:128].astype(np.float32) / 127.0
    return x, y


def macchie(t, colore, n, r0, r1, seme, forza=1.0, anello=None):
    x, y = griglia()
    rng = np.random.default_rng(seme)
    for _ in range(n):
        cx, cy, r = rng.uniform(0, 1), rng.uniform(0.05, 0.95), rng.uniform(r0, r1)
        dx = np.minimum(abs(x - cx), 1 - abs(x - cx))  # si ripete in orizzontale: niente cuciture
        d = np.hypot(dx, y - cy)
        m = np.clip((r - d) / 0.012, 0, 1)[:, :, None] * forza
        t[:, :, :3] = t[:, :, :3] * (1 - m) + np.array(colore) * m
        if anello is not None:
            m = np.clip((r * 0.5 - d) / 0.012, 0, 1)[:, :, None]
            t[:, :, :3] = t[:, :, :3] * (1 - m) + np.array(anello) * m
    return t


def moltiplica(t, k):
    t[:, :, :3] = np.clip(t[:, :, :3] * k[:, :, None], 0, 1)
    return t


def nuove_tessere():
    x, y = griglia()
    rng = np.random.default_rng(7)
    T = {
        "NUVOLA": sfuma((0.62, 0.70, 0.93), (1.0, 1.0, 1.0), 0.55),
        "FANTASMA": sfuma((0.66, 0.66, 0.95), (0.98, 0.98, 1.0), 0.6),
        "ORO": sfuma((0.72, 0.40, 0.05), (1.0, 0.86, 0.30)),
        "BIANCO": sfuma((0.86, 0.87, 0.92), (1.0, 1.0, 1.0)),
        "CREMA": sfuma((0.88, 0.76, 0.56), (1.0, 0.95, 0.80)),
        "TURCHESE": sfuma((0.05, 0.42, 0.50), (0.16, 0.68, 0.74)),
        "NERO": sfuma((0.05, 0.04, 0.08), (0.17, 0.15, 0.22)),
        "PELLE": sfuma((0.86, 0.54, 0.42), (1.0, 0.78, 0.64), 0.7),
        "GUANCIA": sfuma((0.96, 0.42, 0.45), (1.0, 0.56, 0.55)),
        "CAPELLI": sfuma((0.60, 0.60, 0.70), (0.93, 0.93, 0.98), 0.8),
        "VESTITO": sfuma((0.20, 0.16, 0.42), (0.36, 0.29, 0.66)),
        "RANA": sfuma((0.13, 0.46, 0.12), (0.42, 0.82, 0.20), 0.8),
        "PANCIA": sfuma((0.78, 0.83, 0.42), (0.97, 0.98, 0.70)),
        "POLPO": sfuma((0.42, 0.14, 0.62), (0.80, 0.42, 0.93), 0.8),
        "VENTOSE": sfuma((0.95, 0.60, 0.80), (1.0, 0.76, 0.88)),
        "LATTA": sfuma((0.46, 0.53, 0.62), (0.80, 0.86, 0.92), 0.8),
        "SCHERMO": sfuma((0.03, 0.06, 0.13), (0.06, 0.13, 0.22)),
        "LED": sfuma((0.25, 0.95, 0.95), (0.70, 1.0, 1.0)),
        "SMALTO": sfuma((0.78, 0.83, 0.90), (1.0, 1.0, 1.0), 0.5),
        "ACQUA": sfuma((0.10, 0.62, 0.80), (0.42, 0.88, 0.96)),
        "PAPERA": sfuma((0.96, 0.62, 0.05), (1.0, 0.88, 0.16)),
        "ALLUMINIO": sfuma((0.50, 0.53, 0.60), (0.90, 0.92, 0.96), 0.8),
        "CAFFE": sfuma((0.20, 0.09, 0.03), (0.42, 0.21, 0.09)),
        "PELUCHE": sfuma((0.90, 0.78, 0.62), (1.0, 0.95, 0.86)),
        "SUOLA": sfuma((0.36, 0.20, 0.11), (0.62, 0.38, 0.22)),
        "ROSA": sfuma((0.95, 0.52, 0.62), (1.0, 0.72, 0.78)),
        "VETRO": sfuma((0.10, 0.36, 0.62), (0.62, 0.92, 1.0)),
        "V_PLAID": sfuma((0.80, 0.80, 0.80), (0.98, 0.98, 0.98)),
        "V_MAGLIA": sfuma((0.76, 0.76, 0.76), (0.98, 0.98, 0.98)),
    }
    # capelli: ciocche; vestito: fiorellini; rana e polpo: macchie; maglia e scozzese in grigio (prendono il colore del giocatore)
    moltiplica(T["CAPELLI"], 0.93 + 0.09 * np.sin(x * 2 * math.pi * 14 + np.sin(y * 9) * 1.2))
    macchie(T["VESTITO"], (1.0, 0.86, 0.93), 26, 0.030, 0.045, 3, anello=(1.0, 0.72, 0.15))
    macchie(T["RANA"], (0.10, 0.40, 0.13), 11, 0.04, 0.09, 5, forza=0.75)
    macchie(T["POLPO"], (0.93, 0.62, 0.98), 14, 0.02, 0.05, 11, forza=0.7)
    macchie(T["VENTOSE"], (0.98, 0.90, 0.96), 40, 0.035, 0.05, 2, anello=(0.90, 0.48, 0.70))
    righe = lambda f, c, l: np.clip(1 - np.abs(((f * 4) % 1.0) - c) / l, 0, 1)  # noqa: E731
    moltiplica(T["V_PLAID"], 1 - 0.26 * np.minimum(righe(x, 0.35, 0.20) * 3, 1) - 0.26 * np.minimum(righe(y, 0.35, 0.20) * 3, 1))
    scoz = np.maximum(np.minimum(righe(x, 0.8, 0.05) * 3, 1), np.minimum(righe(y, 0.8, 0.05) * 3, 1))[:, :, None]
    T["V_PLAID"][:, :, :3] = np.clip(T["V_PLAID"][:, :, :3] * (1 - scoz) + scoz, 0, 1)
    moltiplica(T["V_MAGLIA"], 0.90 + 0.10 * np.sin((x * 12 + 0.35 * np.abs(((y * 10) % 1) - 0.5)) * 2 * math.pi) * np.cos(y * 20 * math.pi))
    # peli del peluche, spazzolature dell'alluminio e della latta
    moltiplica(T["PELUCHE"], 0.93 + 0.08 * rng.random((128, 128)).astype(np.float32))
    moltiplica(T["ALLUMINIO"], 0.955 + 0.06 * np.repeat(rng.random((128, 1)), 128, axis=1).astype(np.float32))
    moltiplica(T["LATTA"], 0.965 + 0.05 * np.repeat(rng.random((1, 128)), 128, axis=0).astype(np.float32))
    for cy in (0.12, 0.88):  # rivetti della latta
        d = np.hypot(((x * 12) % 1.0 - 0.5) / 12 * 5, y - cy)
        moltiplica(T["LATTA"], np.where(d < 0.035, 1.20, np.where(d < 0.055, 0.70, 1.0)).astype(np.float32))
    # schiuma sull'acqua, riflesso sul vetro
    macchie(T["ACQUA"], (0.93, 0.99, 1.0), 30, 0.02, 0.06, 9, forza=0.8)
    r = np.clip(1 - np.abs(x + y * 0.5 - 0.65) / 0.09, 0, 1)[:, :, None] * 0.7
    T["VETRO"][:, :, :3] = T["VETRO"][:, :, :3] * (1 - r) + r
    # faccia del robot: due occhi accesi e un sorriso
    faccia = T["SCHERMO"]
    occhi = np.maximum(np.clip((0.115 - np.hypot(x - 0.27, (y - 0.60) * 0.8)) / 0.02, 0, 1), np.clip((0.115 - np.hypot(x - 0.73, (y - 0.60) * 0.8)) / 0.02, 0, 1))
    curva = 0.20 + 0.9 * (x - 0.5) ** 2
    bocca = np.clip((0.035 - np.abs(y - curva)) / 0.012, 0, 1) * (np.abs(x - 0.5) < 0.24)
    luce = np.maximum(occhi, bocca)[:, :, None]
    faccia[:, :, :3] = faccia[:, :, :3] * (1 - luce) + np.array((0.45, 1.0, 0.98)) * luce
    return T


def crea_atlante():
    _, vecchio = ck.build_atlas()
    old = dict(ck.TILES)

    def ritaglia(nome):
        u0, v0, u1, v1 = old[nome]
        return vecchio[round(v0 * 1024):round(v1 * 1024), round(u0 * 1024):round(u1 * 1024)]

    immagini = {n: ritaglia(n) for n in VECCHIE}
    immagini.update(nuove_tessere())
    # la vernice occupa 384x384 in alto a sinistra; tutto il resto in caselle da 128
    tiles = {"VERNICE": (0.0, 0.625, 0.375, 1.0)}
    caselle = [(c, r) for r in range(8) for c in range(8) if not (c < 3 and r >= 5)]
    assert len(immagini) <= len(caselle), "l'atlante è pieno"
    for (c, r), nome in zip(caselle, immagini):
        tiles[nome] = (c / 8, r / 8, (c + 1) / 8, (r + 1) / 8)
    ck.TILES.clear()
    ck.TILES.update(tiles)
    atlas = np.ones((SIZE, SIZE, 4), dtype=np.float32)
    ck.paste_tile(atlas, "VERNICE", ritaglia("VERNICE"))
    for nome, img in immagini.items():
        ck.paste_tile(atlas, nome, img)
    img = bpy.data.images.new("AtlanteCollezione", width=SIZE, height=SIZE, alpha=False)
    img.colorspace_settings.name = 'sRGB'
    img.pixels.foreach_set(atlas.ravel())
    img.pack()
    return img


# ---------------------------------------------------------------------------
# Attrezzi in più
# ---------------------------------------------------------------------------
class Mesh(ck.MeshBuilder):
    def palla(self, c, r, tile, mat=DET, u=10, v=6, rot=(0, 0, 0), **kw):
        r = (r, r, r) if isinstance(r, (int, float)) else r
        giri = self.add_ellipsoid(c, r, u, v, mat, tile, rot_euler=rot, **kw)
        for giro in ([] if kw else [giri[0], giri[-1]]):  # ai poli un vertice solo: niente buchini e meno triangoli
            bmesh.ops.pointmerge(self.bm, verts=giro, merge_co=sum((q.co for q in giro), Vector()) / len(giro))

    def tubo(self, pts, r, tile, mat=DET, n=8, **kw):
        self.add_tube(pts, r, n, mat, tile, **kw)

    def anello(self, c, R, r, tile, mat=DET, n=16, m=6, rot=(0, 0, 0), schiaccia=1.0, arco=None):
        """Toro nel piano XZ locale (asse Y), ruotato. `arco` = (da, a) in gradi per farne solo un pezzo."""
        m3 = Euler(rot, 'XYZ').to_matrix()
        c = Vector(c)
        a0, a1 = arco or (0, 360)
        rings = []
        for i in range(n + 1):
            a = rad(a0 + (a1 - a0) * ((i % n) if arco is None else i) / n)
            d = Vector((math.cos(a), 0, math.sin(a)))
            ctr = Vector((R * d.x, 0, R * d.z * schiaccia))
            rings.append([c + m3 @ (ctr + (d * math.cos(b) + Vector((0, 1, 0)) * math.sin(b)) * r) for b in (2 * math.pi * j / m for j in range(m))])
        self.add_loft(rings, mat, tile, cap_start=arco is not None, cap_end=arco is not None)

    def lama(self, pts, spessore, tile, mat=DET, asse=(1, 0, 0)):
        """Sagoma piana (convessa o quasi) con uno spessore: pinne, ali, fulmini."""
        n = Vector(asse).normalized() * spessore / 2
        c = sum((Vector(p) for p in pts), Vector()) / len(pts)
        anelli = [[c + (Vector(p) - c) * k + n * s for p in pts] for s, k in ((-1, 0.9), (-0.5, 1), (0.5, 1), (1, 0.9))]
        self.add_loft(anelli, mat, tile, cap_start=True, cap_end=True, smooth=False)

    def vasca(self, livelli, tile, mat=DET, n=28, p=0.75, fondo=False, tappo=False, ripeti=1):
        """Pareti fatte a fette orizzontali: ogni livello è (z, y del centro, mezza larghezza, mezza lunghezza)."""
        rings = []
        for z, yc, hw, hl in livelli:
            ring = []
            for j in range(n):
                a = 2 * math.pi * j / n
                c, s = math.cos(a), math.sin(a)
                zz = z(yc + hl * s) if callable(z) else z
                ring.append(Vector((hw * math.copysign(abs(c) ** p, c), yc + hl * math.copysign(abs(s) ** p, s), zz)))
            rings.append(ring)
        self.add_loft(rings, mat, tile, cap_start=fondo, cap_end=tappo, u_repeat=ripeti)

    def conca(self, stazioni, tile, mat=DET, lati=9, spess=0.05, p=1.0, apertura=0.0):
        """Fianchi e pavimento dell'abitacolo: sezione a U spessa, estrusa lungo Y. Stazione: (y, mezza larghezza, z del centro, altezza sotto)."""
        rings = []
        for y, hw, zc, h in stazioni:
            fuori, dentro = [], []
            for j in range(lati + 1):
                a = math.pi + apertura + (math.pi - 2 * apertura) * j / lati
                c, s = math.cos(a), math.sin(a)
                c, s = math.copysign(abs(c) ** p, c), math.copysign(abs(s) ** p, s)
                fuori.append(Vector((hw * c, y, zc + h * s)))
                dentro.append(Vector(((hw - spess) * c, y, zc + (h - spess) * s)))
            rings.append(fuori + dentro[::-1])
        self.add_loft(rings, mat, tile)

    def meccanica(self, sedile="SEAT", assale=True, colore_sedile=DET):
        """Quello che ogni kart ha uguale, perché il pilota ci sta dentro: sedile, volante, assali."""
        self.add_box((0.0, 0.13, 0.245), (0.44, 0.40, 0.085), DET, sedile, bevel=0.028)
        rings = []
        for z, y, hw in ((0.24, 0.30, 0.235), (0.42, 0.35, 0.245), (0.58, 0.38, 0.215), (0.66, 0.39, 0.170)):
            rings.append([Vector(q) for q in (
                (-hw, y - 0.11, z), (-hw * 0.85, y - 0.02, z), (hw * 0.85, y - 0.02, z), (hw, y - 0.11, z),
                (hw + 0.036, y - 0.08, z), (hw * 0.92, y + 0.04, z), (-hw * 0.92, y + 0.04, z), (-hw - 0.036, y - 0.08, z))])
        self.add_loft(rings, colore_sedile, "VERNICE" if colore_sedile == VER else sedile, cap_start=True, cap_end=True)
        ctr = Vector((0.0, -0.140, 0.655))
        rot = Euler((rad(42), 0, 0), 'XYZ').to_matrix()
        self.add_cylinder((0, -0.34, 0.44), (0, -0.145, 0.65), 0.024, 0.020, 7, DET, "CHASSIS_METAL", mark_fixed=True)
        self.add_cylinder(ctr + rot @ Vector((0, -0.022, 0)), ctr + rot @ Vector((0, 0.024, 0)), 0.040, 0.036, 8, DET, "RED_ACCENT", mark_fixed=True)
        self.anello(ctr, 0.142, 0.022, "BUMPER_RUBBER", n=14, m=6, rot=(rad(42), 0, 0))
        for a in (-20, 200, -90):
            self.add_cylinder(ctr, ctr + rot @ Vector((0.13 * math.cos(rad(a)), 0, 0.13 * math.sin(rad(a)))), 0.015, 0.012, 5, DET, "ROTOR_CHROME", mark_fixed=True)
        if assale:
            for y in (0.70, -0.76):
                self.add_cylinder((-0.62, y, 0.30), (0.62, y, 0.30), 0.027, 0.027, 8, DET, "ROTOR_CHROME", mark_fixed=True)
                for s in (-1, 1):
                    self.add_cylinder((s * 0.52, y, 0.30), (s * 0.62, y, 0.30), 0.056, 0.050, 8, DET, "CHASSIS_METAL", mark_fixed=True)

    def scarichi(self, x=0.24, y0=0.80, z=0.40, r=0.075, tile="EXHAUST"):
        """Due tromboncini che finiscono dove il gioco disegna le fiammate."""
        for s in (-1, 1):
            a, b = Vector((s * x, y0, z - 0.05)), Vector((s * x, 1.15, z + 0.03))
            d = (b - a).normalized()
            su = (Vector((0, 0, 1)) - d * d.z).normalized()
            lato = d.cross(su)

            def giro(p, r):
                return [p + (su * math.cos(2 * math.pi * k / 12) + lato * math.sin(2 * math.pi * k / 12)) * r for k in range(12)]

            # fuori, labbro e foro sono una superficie sola: così le facce guardano tutte dalla parte giusta
            self.add_loft([giro(a, r * 0.6), giro(a.lerp(b, 0.5), r * 0.85), giro(b, r), giro(b + d * 0.02, r * 1.05), giro(b + d * 0.02, r * 0.78)], DET, tile, cap_start=True)
            self.add_loft([giro(b + d * 0.02, r * 0.78), giro(b - d * 0.10, r * 0.5)], DET, "EXHAUST_BORE", cap_end=True)

    def chiudi_scocca(self):
        """Come il Basico: `muso_stretto` a 1 dimezza la punta e la allunga di 0,14."""
        obj, fissi = self.finalize(sharp_angle_deg=44)
        obj.shape_key_add(name="Basis", from_mix=False)
        sk = obj.shape_key_add(name="muso_stretto", from_mix=False)
        sk.value = 0.0
        for i, v in enumerate(obj.data.vertices):
            co = v.co.copy()
            if i not in fissi and co.y < -0.25:
                t = max(0.0, min(1.0, -0.25 - co.y))
                co.x *= 1 - 0.5 * (t * t * (3 - 2 * t) * 0.35 + t * 0.65)
                co.y -= 0.14 * t
            sk.data[i].co = co
        return obj


# ---------------------------------------------------------------------------
# KART
# ---------------------------------------------------------------------------
def kart_nuvola(mats):
    m = Mesh("Scocca_nuvola", mats)
    m.meccanica(colore_sedile=VER, assale=False)
    # sotto, un giro di sbuffi del colore del giocatore, come le nuvole al tramonto
    for x, y, z, r in ((0.24, -0.92, 0.27, 0.19), (0.33, -0.60, 0.25, 0.20), (0.37, -0.22, 0.24, 0.20), (0.39, 0.16, 0.24, 0.20), (0.36, 0.52, 0.25, 0.20), (0.27, 0.86, 0.27, 0.20)):
        for s in (-1, 1):
            m.palla((s * x, y, z), (r, r * 1.1, r * 0.82), "VERNICE", VER, 9, 6)
    # sopra, il bianco: grande dietro, più bassa davanti; in mezzo resta il posto per il pilota
    for x, y, z, r in ((0.27, -0.80, 0.41, 0.21), (0.31, -0.48, 0.44, 0.22), (0.37, -0.12, 0.42, 0.17), (0.40, 0.22, 0.44, 0.18), (0.33, 0.58, 0.50, 0.24), (0.21, 0.88, 0.47, 0.23)):
        for s in (-1, 1):
            m.palla((s * x, y + 0.02 * s, z), (r, r * 1.05, r * 0.95), "NUVOLA", DET, 10, 7)
    for x, y, z, r in ((0, -1.03, 0.36, 0.20), (0, -0.66, 0.50, 0.25), (0.02, -0.40, 0.48, 0.20), (0, 0.72, 0.62, 0.25), (0.14, 0.62, 0.66, 0.17), (-0.13, 0.80, 0.66, 0.18), (0, 1.02, 0.42, 0.18)):
        m.palla((x, y, z), r, "NUVOLA", DET, 11, 7)
    # saette d'oro sui fianchi e una stella sul muso
    for s in (-1, 1):
        z = [(0.02, 0.17), (-0.10, 0.02), (-0.02, 0.02), (-0.06, -0.15), (0.09, 0.05), (0.01, 0.05), (0.09, 0.17)]
        m.lama([(s * 0.585, 0.30 + a, 0.40 + b) for a, b in z], 0.05, "ORO")
    stella = [((0.13 if i % 2 == 0 else 0.058) * math.sin(math.pi * i / 5), (0.13 if i % 2 == 0 else 0.058) * math.cos(math.pi * i / 5)) for i in range(10)]
    m.lama([(a, -1.215 + 0.25 * b, 0.40 + b) for a, b in stella], 0.05, "ORO", asse=(0, 1, 0.25))
    return m.chiudi_scocca()


def kart_razzo(mats):
    m = Mesh("Scocca_razzo", mats)
    m.meccanica()
    zc = 0.42

    def giro(y, r, n=18):
        return [Vector((r * math.cos(2 * math.pi * j / n), y, zc + r * 0.86 * math.sin(2 * math.pi * j / n))) for j in range(n)]

    # ogiva: punta crema, corpo del colore del giocatore
    m.add_loft([giro(-1.27, 0.015), giro(-1.22, 0.06), giro(-1.10, 0.135), giro(-0.94, 0.205)], DET, "CREMA", cap_start=True)
    m.add_loft([giro(-0.94, 0.205), giro(-0.92, 0.222), giro(-0.88, 0.222), giro(-0.86, 0.24)], DET, "ROTOR_CHROME")
    m.add_loft([giro(-0.86, 0.24), giro(-0.62, 0.305), giro(-0.40, 0.345), giro(-0.22, 0.36), giro(-0.18, 0.33)], VER, "VERNICE", cap_end=True)
    m.conca([(-0.24, 0.36, zc, 0.31), (0.10, 0.38, zc, 0.32), (0.46, 0.36, zc, 0.31)], "VERNICE", VER, lati=10)
    m.add_loft([giro(0.42, 0.32), giro(0.44, 0.355), giro(0.60, 0.345), giro(0.78, 0.30), giro(0.90, 0.25)], VER, "VERNICE", cap_start=True)
    m.add_loft([giro(0.90, 0.25), giro(0.91, 0.265), giro(0.95, 0.265), giro(0.96, 0.21)], DET, "ROTOR_CHROME")
    # ugello
    m.add_loft([giro(0.94, 0.15), giro(1.02, 0.165), giro(1.12, 0.21), giro(1.18, 0.235), giro(1.18, 0.20), giro(1.13, 0.175)], DET, "EXHAUST", cap_start=True)
    m.add_loft([giro(1.13, 0.175), giro(1.00, 0.10)], DET, "EXHAUST_BORE", cap_end=True)
    # pinne: una in piedi e due di lato, sopra le ruote
    m.lama([(0, 0.52, 0.68), (0, 0.80, 1.00), (0, 1.12, 1.10), (0, 1.06, 0.80), (0, 0.92, 0.60)], 0.055, "CREMA")
    for s in (-1, 1):
        m.lama([(s * 0.24, 0.52, 0.62), (s * 0.50, 0.84, 0.86), (s * 0.56, 1.16, 0.92), (s * 0.40, 1.06, 0.72), (s * 0.20, 0.92, 0.56)], 0.05, "CREMA", asse=(s * 0.70, 0, -0.72))
        # oblò sui fianchi dell'ogiva e serbatoi bassi tra le ruote
        c = Vector((s * 0.325, -0.42, 0.50))
        d = Vector((s, -0.12, 0.25)).normalized()
        m.add_cylinder(c - d * 0.04, c + d * 0.022, 0.085, 0.080, 12, DET, "ORO")
        m.add_cylinder(c, c + d * 0.030, 0.058, 0.052, 12, DET, "VETRO")
        m.tubo([(s * 0.43, -0.34, 0.24), (s * 0.43, -0.28, 0.24), (s * 0.43, 0.30, 0.24), (s * 0.43, 0.38, 0.24)], [0.03, 0.085, 0.085, 0.04], "ROTOR_CHROME", n=10)
        m.add_cylinder((s * 0.43, -0.10, 0.24), (s * 0.43, -0.02, 0.24), 0.092, 0.092, 10, DET, "RED_ACCENT")
    # parabrezza
    m.anello((0, -0.25, 0.60), 0.21, 0.018, "ORO", n=12, m=5, rot=(rad(-18), 0, 0), arco=(5, 175))
    return m.chiudi_scocca()


def kart_vasca(mats):
    m = Mesh("Scocca_vasca", mats)
    m.meccanica(sedile="SMALTO")

    def bordo(k):
        # lo schienale della vasca è più alto dietro
        return lambda y: k + 0.13 * max(0.0, (y - 0.1) / 0.95) ** 1.6 + 0.03 * max(0.0, (-y - 0.6) / 0.5)

    m.vasca([(0.135, -0.02, 0.24, 0.72), (0.16, -0.02, 0.32, 0.86), (0.27, -0.02, 0.41, 0.98), (0.40, -0.02, 0.44, 1.04), (bordo(0.525), -0.02, 0.455, 1.075)],
            "VERNICE", VER, fondo=True)
    # il bordo tondo e l'interno, smaltati di bianco
    m.vasca([(bordo(0.515), -0.02, 0.450, 1.070), (bordo(0.525), -0.02, 0.492, 1.115), (bordo(0.560), -0.02, 0.500, 1.125), (bordo(0.585), -0.02, 0.475, 1.095),
             (bordo(0.575), -0.02, 0.435, 1.045), (0.40, -0.02, 0.405, 0.98), (0.24, -0.02, 0.36, 0.90)], "SMALTO")
    # acqua e schiuma davanti e dietro al pilota
    m.vasca([(0.46, -0.02, 0.41, 0.99), (0.465, -0.02, 0.41, 0.99)], "ACQUA", tappo=True)
    for x, y, z, r in ((0.22, -0.44, 0.50, 0.13), (-0.20, -0.50, 0.50, 0.15), (0.02, -0.62, 0.52, 0.16), (0.24, -0.72, 0.50, 0.12), (-0.24, -0.78, 0.49, 0.11), (0.30, 0.50, 0.55, 0.13),
                       (-0.30, 0.56, 0.55, 0.14), (0.12, 0.62, 0.60, 0.17), (-0.10, 0.72, 0.62, 0.18), (0.22, 0.80, 0.60, 0.15), (-0.26, 0.82, 0.58, 0.13), (0.03, 0.90, 0.60, 0.14)):
        m.palla((x, y, z), r, "NUVOLA", DET, 9, 6)
    # papera di gomma sulla schiuma di dietro: è quello che vede chi ti insegue
    m.palla((0.02, 0.80, 0.83), (0.105, 0.135, 0.085), "PAPERA", DET, 12, 7)
    m.palla((0.02, 0.73, 0.955), 0.078, "PAPERA", DET, 12, 7)
    m.palla((0.02, 0.655, 0.945), (0.040, 0.045, 0.018), "RED_ACCENT", DET, 8, 4)
    m.lama([(0.02, 0.89, 0.84), (0.02, 0.98, 0.93), (0.02, 0.93, 0.83)], 0.07, "PAPERA")
    for s in (-1, 1):
        m.palla((0.02 + s * 0.045, 0.675, 0.980), 0.014, "NERO", DET, 6, 4)
    # rubinetto e manopole sul muso, zampe di leone d'ottone
    m.tubo([(0, -1.05, 0.60), (0, -1.06, 0.74), (0, -1.00, 0.82), (0, -0.90, 0.82), (0, -0.85, 0.75)], [0.040, 0.034, 0.034, 0.034, 0.040], "ORO", n=9)
    for s in (-1, 1):
        m.add_cylinder((s * 0.15, -1.01, 0.60), (s * 0.15, -1.01, 0.68), 0.022, 0.022, 7, DET, "ORO")
        m.palla((s * 0.15, -1.01, 0.70), (0.052, 0.052, 0.030), "RED_ACCENT" if s < 0 else "ACQUA", DET, 8, 5)
        for y in (-0.36, 0.34):
            m.tubo([(s * 0.36, y, 0.26), (s * 0.455, y, 0.20), (s * 0.44, y, 0.12), (s * 0.49, y, 0.075)], [0.055, 0.050, 0.036, 0.055], "ORO", n=8)
    m.scarichi(x=0.24, y0=0.80, z=0.38, r=0.070, tile="ORO")
    return m.chiudi_scocca()


def kart_ciabatta(mats):
    m = Mesh("Scocca_ciabatta", mats)
    m.meccanica(sedile="PELUCHE")
    # suola e tallone
    m.vasca([(0.11, -0.06, 0.38, 1.08), (0.13, -0.06, 0.43, 1.13), (0.20, -0.06, 0.44, 1.14), (0.225, -0.06, 0.42, 1.12)], "SUOLA", fondo=True, tappo=True, p=0.86)

    def bordo(y):
        # davanti sparisce sotto la punta, dietro sale sul tallone
        return 0.24 + 0.16 * max(0.0, min(1.0, (y + 0.42) / 0.30)) + 0.24 * max(0.0, min(1.0, (y - 0.25) / 0.75)) ** 1.2

    m.vasca([(0.21, -0.06, 0.415, 1.10), (lambda y: 0.5 * (0.19 + bordo(y)), -0.06, 0.435, 1.10), (lambda y: bordo(y) - 0.02, -0.06, 0.430, 1.075)], "V_PLAID", VER, p=0.86, ripeti=4)
    m.vasca([(lambda y: bordo(y) - 0.03, -0.06, 0.425, 1.07), (bordo, -0.06, 0.462, 1.105), (lambda y: bordo(y) + 0.055, -0.06, 0.455, 1.095), (lambda y: bordo(y) + 0.070, -0.06, 0.405, 1.045),
             (lambda y: bordo(y) + 0.02, -0.06, 0.365, 1.0), (0.21, -0.06, 0.35, 0.96)], "PELUCHE", p=0.86)
    # punta imbottita, con il risvolto di pelo
    m.add_ellipsoid((0, -0.60, 0.27), (0.475, 0.635, 0.37), 22, 9, VER, "V_PLAID", z_clamp_min=-0.18)
    m.bm.faces.ensure_lookup_table()
    for f in m.bm.faces:  # lo scozzese della punta si stende dall'alto, senza stirarsi
        if f.material_index == VER and all(l.vert.co.y < 0.04 and l.vert.co.z > 0.2 and ((l.vert.co.x / 0.475) ** 2 + ((l.vert.co.y + 0.60) / 0.635) ** 2 + ((l.vert.co.z - 0.27) / 0.37) ** 2) < 1.002 for l in f.loops):
            for l in f.loops:
                l[m.uv_layer].uv = ck.tile_uv("V_PLAID", l.vert.co.x + 0.5, (l.vert.co.y + 1.26) / 1.3)
    m.anello((0, -0.16, 0.30), 0.375, 0.062, "PELUCHE", n=16, m=7, rot=(rad(14), 0, 0), schiaccia=0.86, arco=(2, 178))
    # muso di coniglio: occhi, naso, guance, dentoni; orecchie all'indietro ai lati del pilota
    for s in (-1, 1):
        m.palla((s * 0.17, -1.085, 0.480), (0.052, 0.040, 0.066), "NERO", DET, 9, 6)
        m.palla((s * 0.17 - 0.016, -1.122, 0.505), (0.016, 0.012, 0.018), "BIANCO", DET, 6, 4)
        m.palla((s * 0.085, -1.205, 0.335), (0.092, 0.070, 0.068), "PELUCHE", DET, 10, 6)
        m.palla((s * 0.27, -1.095, 0.37), (0.045, 0.03, 0.035), "GUANCIA", DET, 8, 5)
        m.add_box((s * 0.026, -1.250, 0.255), (0.046, 0.028, 0.075), DET, "BIANCO", bevel=0.008)
        orecchio = [(s * 0.15, -0.66, 0.60), (s * 0.20, -0.64, 0.76), (s * 0.27, -0.56, 0.90), (s * 0.35, -0.42, 0.96), (s * 0.42, -0.26, 0.92)]
        m.tubo(orecchio, [0.060, 0.085, 0.095, 0.080, 0.035], "V_PLAID", VER, n=9)
        m.tubo([Vector(p) + Vector((-s * 0.028, -0.030, 0.026)) for p in orecchio[1:]], [0.055, 0.068, 0.055, 0.020], "ROSA", n=7)
    m.palla((0, -1.262, 0.385), (0.045, 0.032, 0.032), "ROSA", DET, 9, 5)
    # codino a batuffolo dietro
    for x, y, z, r in ((0, 1.07, 0.60, 0.155), (0.08, 1.10, 0.66, 0.09), (-0.09, 1.10, 0.64, 0.09), (0.01, 1.14, 0.54, 0.09), (0, 1.04, 0.71, 0.09)):
        m.palla((x, y, z), r, "PELUCHE", DET, 10, 7)
    m.scarichi(x=0.27, y0=0.92, z=0.28, r=0.062)
    return m.chiudi_scocca()


def kart_moka(mats):
    m = Mesh("Scocca_moka", mats)
    m.meccanica()

    def otto(y, hw, zc, h, n=8):
        # sezione ottagonale, come la moka: spigoli vivi
        return [Vector((hw * math.cos(rad(22.5 + 360 * j / n)) / math.cos(rad(22.5)), y, zc + h * math.sin(rad(22.5 + 360 * j / n)) / math.cos(rad(22.5)))) for j in range(n)]

    # muso: il raccoglitore coricato, col beccuccio in punta
    m.add_loft([otto(-1.02, 0.235, 0.36, 0.165), otto(-0.62, 0.30, 0.375, 0.20), otto(-0.18, 0.40, 0.385, 0.235)], VER, "VERNICE", cap_start=True, cap_end=True, smooth=False)
    m.add_loft([otto(-1.08, 0.20, 0.36, 0.135), otto(-1.06, 0.262, 0.36, 0.19), otto(-1.00, 0.262, 0.36, 0.19), otto(-0.98, 0.22, 0.36, 0.15)], DET, "ALLUMINIO", cap_start=True, cap_end=True, smooth=False)
    m.lama([(0, -1.05, 0.50), (0, -1.25, 0.56), (0, -1.22, 0.47), (0, -1.05, 0.28)], 0.16, "ALLUMINIO")
    m.add_loft([[Vector((x * k, y, z)) for x, z in ((0.40, 0.60), (0.43, 0.42), (0.36, 0.20), (-0.36, 0.20), (-0.43, 0.42), (-0.40, 0.60), (-0.345, 0.60), (-0.37, 0.42), (-0.31, 0.25), (0.31, 0.25), (0.37, 0.42), (0.345, 0.60))]
                for y, k in ((-0.22, 0.97), (0.10, 1.04), (0.46, 1.0))], VER, "VERNICE", smooth=False)
    m.add_box((0, 0.66, 0.235), (0.66, 0.50, 0.10), DET, "CHASSIS_METAL", bevel=0.03)

    # la moka in piedi dietro al pilota: caldaia, cintura, raccoglitore, coperchio col pomello
    cx, cy = 0.0, 0.74

    def ott(z, r):
        return [Vector((cx + r * math.cos(rad(22.5 + 45 * j)), cy + r * math.sin(rad(22.5 + 45 * j)), z)) for j in range(8)]

    m.add_loft([ott(0.28, 0.262), ott(0.31, 0.275), ott(0.50, 0.225), ott(0.545, 0.215)], DET, "ALLUMINIO", cap_start=True, smooth=False)
    m.add_cylinder((cx, cy, 0.535), (cx, cy, 0.60), 0.222, 0.222, 16, DET, "ROTOR_CHROME")
    m.add_loft([ott(0.595, 0.195), ott(0.63, 0.195), ott(0.90, 0.258), ott(0.915, 0.258)], VER, "VERNICE", smooth=False)
    m.add_loft([ott(0.905, 0.268), ott(0.925, 0.272), ott(0.985, 0.13), ott(1.00, 0.05)], DET, "ALLUMINIO", cap_start=True, cap_end=True, smooth=False)
    m.add_cylinder((cx, cy, 0.995), (cx, cy, 1.03), 0.022, 0.030, 8, DET, "NERO")
    m.palla((cx, cy, 1.055), (0.046, 0.046, 0.040), "NERO", DET, 9, 6)
    # beccuccio da una parte, manico dall'altra, valvola dietro
    m.lama([(cx - 0.21, cy, 0.91), (cx - 0.37, cy, 0.94), (cx - 0.33, cy, 0.84), (cx - 0.20, cy, 0.70)], 0.13, "ALLUMINIO", asse=(0, 1, 0))
    m.tubo([(cx + 0.21, cy, 0.865), (cx + 0.33, cy, 0.895), (cx + 0.42, cy, 0.870), (cx + 0.425, cy, 0.78), (cx + 0.40, cy, 0.66)], [0.030, 0.034, 0.038, 0.036, 0.026], "NERO", n=8)
    m.add_cylinder((cx, cy + 0.20, 0.40), (cx, cy + 0.285, 0.41), 0.042, 0.036, 8, DET, "ORO")
    m.palla((cx, cy + 0.29, 0.41), 0.022, "RED_ACCENT", DET, 7, 4)
    # vapore dal beccuccio, chicchi di caffè sulle fiancate
    for x, z, r in ((-0.40, 1.00, 0.055), (-0.43, 1.09, 0.070), (-0.37, 1.17, 0.050)):
        m.palla((x, cy + 0.02, z), r, "NUVOLA", DET, 8, 6)
    for s in (-1, 1):
        for y, z, a in ((-0.05, 0.44, 20), (0.14, 0.47, -25), (0.32, 0.43, 15)):
            m.palla((s * 0.435, y, z), (0.030, 0.070, 0.048), "CAFFE", DET, 9, 5, rot=(rad(a), 0, 0))
    m.scarichi(x=0.24, y0=0.86, z=0.36, r=0.068)
    return m.chiudi_scocca()


def ruota_nuvola(mats):
    """Raggio 1 e larghezza 1, asse X, come le altre ruote."""
    m = Mesh("Ruota_nuvola", mats)
    for i in range(7):
        a = 2 * math.pi * i / 7
        m.palla((0, 0.62 * math.cos(a), 0.62 * math.sin(a)), (0.47, 0.375, 0.375), "NUVOLA", DET, 9, 5, rot=(a, 0, 0))
    m.add_cylinder((-0.42, 0, 0), (0.42, 0, 0), 0.42, 0.42, 12, DET, "NUVOLA")
    for s in (-1, 1):
        m.add_cylinder((s * 0.40, 0, 0), (s * 0.50, 0, 0), 0.30, 0.22, 10, DET, "ORO")
    return chiudi_ruota(m)


def giro_ruota(m, profilo, tile, n=20, denti=0.0, mat=DET, **kw):
    """Solido di rotazione attorno a X: `profilo` = [(x, raggio)]. `denti`: quanto rientra una faccia sì e una no (battistrada)."""
    rings = []
    for x, r in profilo:
        ring = []
        for j in range(n):
            a = 2 * math.pi * j / n
            k = 1 - denti if denti and r > 0.9 and j % 4 >= 2 else 1
            ring.append(Vector((x, r * k * math.cos(a), r * k * math.sin(a))))
        rings.append(ring)
    m.add_loft(rings, mat, tile, **kw)


def ruota_razzo(mats):
    """Da corsa anni Cinquanta: gomma liscia, fascia crema sul fianco, coppa cromata a punta."""
    m = Mesh("Ruota_razzo", mats)
    giro_ruota(m, [(-0.42, 0.60), (-0.50, 0.80), (-0.40, 0.97), (-0.15, 1.0), (0.15, 1.0), (0.40, 0.97), (0.47, 0.90)], "NERO", cap_start=True)
    giro_ruota(m, [(0.47, 0.90), (0.50, 0.82), (0.47, 0.64)], "CREMA")
    giro_ruota(m, [(0.47, 0.64), (0.40, 0.60), (0.38, 0.52)], "RED_ACCENT")
    giro_ruota(m, [(0.38, 0.52), (0.44, 0.36), (0.45, 0.20)], "ROTOR_CHROME")
    giro_ruota(m, [(0.45, 0.20), (0.50, 0.10), (0.50, 0.02)], "ORO", cap_end=True)
    for i in range(6):  # tacche sulla coppa: si vede girare
        a = 2 * math.pi * i / 6
        m.palla((0.415, 0.44 * math.cos(a), 0.44 * math.sin(a)), (0.03, 0.055, 0.055), "NERO", DET, 6, 4)
    return chiudi_ruota(m)


def ruota_vasca(mats):
    """Gomma turchese sottile, cerchio smaltato e raggi d'ottone come le manopole."""
    m = Mesh("Ruota_vasca", mats)
    giro_ruota(m, [(-0.36, 0.70), (-0.50, 0.84), (-0.34, 0.985), (0.0, 1.0), (0.34, 0.985), (0.50, 0.84), (0.42, 0.72)], "TURCHESE", n=24, denti=0.035, cap_start=True)
    giro_ruota(m, [(0.42, 0.72), (0.46, 0.68), (0.40, 0.60), (0.10, 0.58)], "SMALTO", n=24)
    giro_ruota(m, [(0.10, 0.58), (0.09, 0.05)], "SMALTO", n=24, cap_end=True)
    for i in range(5):
        a = 2 * math.pi * i / 5
        d = Vector((0, math.cos(a), math.sin(a)))
        m.tubo([Vector((0.30, 0, 0)) + d * 0.10, Vector((0.30, 0, 0)) + d * 0.62], [0.075, 0.055], "ORO", n=6)
        m.palla(Vector((0.36, 0, 0)) + d * 0.36, (0.07, 0.085, 0.085), "ORO", DET, 6, 4)
    giro_ruota(m, [(0.10, 0.17), (0.40, 0.17), (0.48, 0.12)], "RED_ACCENT", n=10, cap_end=True)
    return chiudi_ruota(m)


def ruota_ciabatta(mats):
    """Ciambella di peluche con un bottone rosa cucito in mezzo."""
    m = Mesh("Ruota_ciabatta", mats)
    giro_ruota(m, [(-0.40, 0.42), (-0.50, 0.66), (-0.40, 0.87), (-0.16, 0.985), (0.16, 0.985), (0.40, 0.87), (0.50, 0.66), (0.42, 0.44), (0.30, 0.38)], "PELUCHE", n=18, cap_start=True, cap_end=True)
    for i in range(9):  # impunture del colore del giocatore attorno al battistrada
        a = 2 * math.pi * i / 9
        m.palla((0, 0.95 * math.cos(a), 0.95 * math.sin(a)), (0.17, 0.10, 0.05), "VERNICE", VER, 6, 4, rot=(a, 0, 0))
    giro_ruota(m, [(0.30, 0.40), (0.43, 0.40), (0.46, 0.35), (0.42, 0.29), (0.42, 0.02)], "ROSA", n=16, cap_end=True)
    for i in range(4):
        a = math.pi / 4 + math.pi * i / 2
        m.palla((0.425, 0.14 * math.cos(a), 0.14 * math.sin(a)), (0.02, 0.05, 0.05), "NERO", DET, 6, 4)
    return chiudi_ruota(m)


def ruota_moka(mats):
    """Gomma color caffè, tozza e a tacche, con la coppa ottagonale d'alluminio."""
    m = Mesh("Ruota_moka", mats)
    giro_ruota(m, [(-0.44, 0.62), (-0.50, 0.86), (-0.42, 1.0), (0.42, 1.0), (0.50, 0.86), (0.46, 0.68)], "CAFFE", n=32, denti=0.07, cap_start=True, smooth=False)
    giro_ruota(m, [(0.46, 0.68), (0.36, 0.62), (0.30, 0.60)], "NERO", n=32, cap_end=True)
    for prof, tile in (([(0.28, 0.62), (0.40, 0.60), (0.47, 0.34), (0.47, 0.20)], "ALLUMINIO"), ([(0.47, 0.20), (0.50, 0.15), (0.50, 0.02)], "ORO")):
        giro_ruota(m, prof, tile, n=8, cap_end=True, smooth=False)
    return chiudi_ruota(m)


def chiudi_ruota(m):
    obj, _ = m.finalize(sharp_angle_deg=50)
    # il raggio deve essere esattamente 1
    r = max(math.hypot(v.co.y, v.co.z) for v in obj.data.vertices)
    for v in obj.data.vertices:
        v.co.y /= r
        v.co.z /= r
    return obj


# ---------------------------------------------------------------------------
# PILOTI: seduti dov'è seduto quello del Basico, con le mani sullo stesso volante
# ---------------------------------------------------------------------------
BUSTO = [(0.26, 0.14, 0.195, 0.145), (0.35, 0.16, 0.215, 0.155), (0.47, 0.15, 0.228, 0.160), (0.59, 0.13, 0.238, 0.158),
         (0.70, 0.105, 0.232, 0.146), (0.76, 0.095, 0.178, 0.125), (0.80, 0.092, 0.120, 0.108)]


def busto(m, tile, k=1.0, n=14, p=0.81, mat=DET, livelli=BUSTO):
    m.vasca([(z, yc, rx * k, ry * k) for z, yc, rx, ry in livelli], tile, mat, n=n, p=p, fondo=True, tappo=True)


def braccio(m, lato, manica, mano, k=1.0, mano_r=(0.050, 0.056, 0.050), mat=DET, n=8):
    ctr = Vector((0.0, -0.140, 0.655))
    presa = ctr + Euler((rad(42), 0, 0), 'XYZ').to_matrix() @ Vector((lato * 0.142, 0.005, 0.010))
    pts = [(0.205, 0.105, 0.695), (0.252, 0.042, 0.655), (0.250, -0.025, 0.628), (0.208, -0.085, 0.642), (0.165, -0.122, 0.654)]
    m.tubo([(lato * x, y, z) for x, y, z in pts], [r * k for r in (0.070, 0.060, 0.054, 0.047, 0.039)], manica, mat, n=n)
    m.palla(presa, mano_r, mano, DET, 10, 6)


def pilota(nome, mats, corpo, **braccia):
    """`corpo(m)` disegna tutto tranne le braccia; il braccio destro (x negativa) finisce in un oggetto suo."""
    m = Mesh(f"Pilota_{nome}", mats)
    corpo(m)
    braccio(m, 1, **braccia)
    obj, _ = m.finalize(sharp_angle_deg=44)
    b = Mesh(f"Braccio_{nome}", mats)
    braccio(b, -1, **braccia)
    arm, _ = b.finalize(sharp_angle_deg=44)
    for v in arm.data.vertices:
        v.co -= SPALLA
    return [obj, arm]


def morbida(pts, n):
    """Curva che passa per i punti dati (Catmull-Rom), ricampionata in `n` punti."""
    out = []
    for i in range(n):
        t = i / (n - 1) * (len(pts) - 1)
        k = min(int(t), len(pts) - 2)
        t -= k
        a, b, c, d = pts[max(k - 1, 0)], pts[k], pts[k + 1], pts[min(k + 2, len(pts) - 1)]
        out.append(0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out


def occhi(m, x, y, z, r, pupilla=0.55, guarda=(0, 0)):
    """Due occhi bianchi con pupilla e luccichio, rivolti in avanti (-Y)."""
    for s in (-1, 1):
        c = Vector((s * x, y, z))
        m.palla(c, r, "BIANCO", DET, 10, 7)
        d = Vector((guarda[0] - s * 0.10, -1, guarda[1])).normalized()
        m.palla(c + d * r * 0.62, r * pupilla, "NERO", DET, 8, 6)
        m.palla(c + d * r * 1.02 + Vector((-0.2, -0.12, 0.25)) * r, r * 0.17, "BIANCO", DET, 6, 4)


def corpo_robot(m):
    m.add_box((0, 0.125, 0.52), (0.43, 0.30, 0.52), DET, "LATTA", bevel=0.045)
    for s in (-1, 1):
        m.palla((s * 0.215, 0.105, 0.72), (0.085, 0.10, 0.075), "VERNICE", VER, 10, 6)
        m.add_cylinder((s * 0.24, 0.09, 1.04), (s * 0.315, 0.09, 1.04), 0.070, 0.050, 10, DET, "ROTOR_CHROME")
    m.add_box((0, -0.025, 0.60), (0.24, 0.03, 0.15), DET, "NERO", bevel=0.01)
    for i, t in enumerate(("RED_ACCENT", "ORO", "LED")):
        m.palla((-0.07 + 0.07 * i, -0.045, 0.60), 0.020, t, DET, 7, 4)
    m.add_cylinder((0, 0.09, 0.76), (0, 0.09, 0.87), 0.085, 0.085, 12, DET, "CHASSIS_METAL")
    m.anello((0, 0.09, 0.815), 0.085, 0.018, "BUMPER_RUBBER", n=12, m=5, rot=(rad(90), 0, 0))
    # testa a barattolo quadrato, con la faccia accesa
    m.add_box((0, 0.09, 1.04), (0.49, 0.42, 0.36), DET, "LATTA", bevel=0.06)
    m.add_box((0, -0.115, 1.045), (0.42, 0.045, 0.27), DET, "ROTOR_CHROME", bevel=0.015)
    v = [m.bm.verts.new((x, -0.1415, z)) for x, z in ((-0.185, 0.930), (0.185, 0.930), (0.185, 1.160), (-0.185, 1.160))]
    m._add_face(v, [ck.tile_uv("SCHERMO", *q) for q in ((0, 0), (1, 0), (1, 1), (0, 1))], DET, smooth=False)
    # calotta e antenna del colore del giocatore
    m.add_box((0, 0.09, 1.235), (0.40, 0.34, 0.05), VER, "VERNICE", bevel=0.02)
    m.tubo([(0, 0.09, 1.25), (0.012, 0.10, 1.36)], [0.014, 0.010], "CHASSIS_METAL", n=6)
    m.palla((0.014, 0.102, 1.395), 0.044, "VERNICE", VER, 10, 7)
    # la chiave della carica, sulla schiena
    m.add_cylinder((0, 0.26, 0.86), (0, 0.44, 0.86), 0.020, 0.020, 8, DET, "ORO")
    for s in (-1, 1):
        m.anello((s * 0.085, 0.45, 0.86), 0.062, 0.022, "ORO", n=12, m=6)
    m.add_cylinder((0, 0.20, 0.86), (0, 0.29, 0.86), 0.045, 0.045, 10, DET, "CHASSIS_METAL")


def corpo_nonna(m):
    busto(m, "VESTITO", 1.02)
    # scialle a maglia del colore del giocatore, con la punta sulla schiena
    m.vasca([(0.585, 0.12, 0.275, 0.195), (0.60, 0.12, 0.285, 0.205), (0.70, 0.108, 0.262, 0.182), (0.775, 0.095, 0.180, 0.135), (0.815, 0.092, 0.115, 0.105)], "V_MAGLIA", VER, n=16, p=0.9, fondo=True, tappo=True)
    m.palla((0, -0.055, 0.735), (0.032, 0.022, 0.032), "ORO", DET, 8, 5)
    c = Vector((0, 0.075, 1.02))
    m.palla(c, (0.232, 0.225, 0.232), "PELLE", DET, 14, 8)
    # capelli: calotta sulla nuca, ciuffi sulle tempie, crocchia con il fiocco
    m.palla((0, 0.125, 1.065), (0.258, 0.232, 0.240), "CAPELLI", DET, 14, 8)
    for s in (-1, 1):
        m.palla((s * 0.135, -0.055, 1.205), (0.135, 0.105, 0.075), "CAPELLI", DET, 10, 6, rot=(rad(20), rad(s * 28), 0))
        m.palla((s * 0.232, 0.055, 0.985), (0.040, 0.060, 0.080), "CAPELLI", DET, 8, 6)
        m.palla((s * 0.240, 0.060, 0.900), 0.022, "ORO", DET, 7, 5)
        # occhialoni tondi
        m.anello((s * 0.092, -0.170, 1.045), 0.074, 0.013, "ORO", n=11, m=4, rot=(rad(4), 0, rad(s * 14)))
        m.palla((s * 0.090, -0.142, 1.045), (0.050, 0.020, 0.056), "BIANCO", DET, 9, 6)
        m.palla((s * 0.082, -0.158, 1.040), (0.026, 0.016, 0.034), "NERO", DET, 8, 5)
        m.palla((s * 0.074, -0.172, 1.054), 0.008, "BIANCO", DET, 5, 3)
        m.palla((s * 0.135, -0.115, 0.945), (0.038, 0.026, 0.028), "GUANCIA", DET, 8, 5)
        m.tubo([(s * 0.050, -0.172, 1.138), (s * 0.090, -0.176, 1.160), (s * 0.140, -0.150, 1.145)], [0.010, 0.015, 0.009], "CAPELLI", n=5)
        m.palla((s * 0.070, 0.225, 1.375), (0.075, 0.030, 0.052), "V_MAGLIA", VER, 8, 5, rot=(0, rad(s * -24), 0))
    m.tubo([(-0.022, -0.182, 1.052), (0, -0.190, 1.060), (0.022, -0.182, 1.052)], 0.009, "ORO", n=5)
    m.palla((0, -0.165, 0.985), (0.032, 0.038, 0.030), "PELLE", DET, 8, 6)
    m.anello((0, -0.128, 0.950), 0.060, 0.011, "RED_ACCENT", n=8, m=5, rot=(rad(-14), 0, 0), schiaccia=0.75, arco=(205, 335))
    m.palla((0, 0.185, 1.330), (0.118, 0.110, 0.095), "CAPELLI", DET, 12, 8)
    m.palla((0, 0.235, 1.375), 0.030, "V_MAGLIA", VER, 7, 5)


def corpo_rana(m):
    busto(m, "RANA", 1.0)
    m.palla((0, 0.055, 0.52), (0.165, 0.105, 0.225), "PANCIA", DET, 12, 8)
    # testa larga: sopra verde, sotto chiara; la bocca è la fessura tra le due
    m.palla((0, 0.075, 1.045), (0.315, 0.262, 0.185), "RANA", DET, 16, 8)
    m.palla((0, 0.068, 0.960), (0.292, 0.250, 0.128), "PANCIA", DET, 16, 6)
    bocca = []
    for i in range(13):
        a = rad(200 + 140 * i / 12)
        bocca.append((0.306 * math.cos(a), 0.070 + 0.262 * math.sin(a), 0.980 + 0.050 * abs(math.cos(a)) ** 2.2))
    m.tubo(bocca, [0.004] + [0.012] * 11 + [0.004], "NERO", n=5)
    for s in (-1, 1):
        m.palla((s * 0.165, 0.050, 1.205), (0.108, 0.108, 0.105), "RANA", DET, 10, 7)
        m.palla((s * 0.040, -0.185, 1.065), (0.010, 0.010, 0.007), "NERO", DET, 5, 3)
        m.palla((s * 0.232, -0.100, 1.045), (0.036, 0.030, 0.022), "GUANCIA", DET, 7, 5)
    occhi(m, 0.168, -0.012, 1.222, 0.080, 0.62)
    # sciarpa del colore del giocatore, con la coda che svolazza dietro
    m.anello((0, 0.090, 0.815), 0.165, 0.052, "V_MAGLIA", VER, n=16, m=7, rot=(rad(90), 0, 0))
    m.palla((0.10, 0.235, 0.815), (0.055, 0.050, 0.055), "V_MAGLIA", VER, 8, 6)
    for dx, l in ((0.0, 1.0), (0.09, 0.78)):
        pts = [Vector((0.10 + dx * t, 0.24 + 0.42 * l * t, 0.82 + 0.10 * math.sin(t * 4.2) * l + 0.02 * t)) for t in (0, 0.25, 0.5, 0.75, 1)]
        rings = [[p + Vector((x, 0, z)) for x, z in ((-w, -0.012), (w, -0.012), (w, 0.012), (-w, 0.012))] for p, w in zip(pts, (0.030, 0.048, 0.055, 0.060, 0.064))]
        m.add_loft(rings, VER, "V_MAGLIA", cap_start=True, cap_end=True)


def corpo_polpo(m):
    busto(m, "POLPO", 0.97)
    # testone a palloncino, un po' all'indietro
    m.vasca([(0.77, 0.085, 0.13, 0.12), (0.83, 0.080, 0.205, 0.190), (0.92, 0.082, 0.252, 0.238), (1.02, 0.095, 0.272, 0.262), (1.13, 0.115, 0.268, 0.264), (1.23, 0.135, 0.236, 0.236), (1.31, 0.150, 0.170, 0.172), (1.35, 0.158, 0.085, 0.086)],
            "POLPO", n=18, p=1.0, fondo=True, tappo=True)
    occhi(m, 0.112, -0.120, 1.045, 0.082, 0.60)
    m.anello((0, -0.150, 0.925), 0.036, 0.016, "VENTOSE", n=10, m=5)
    m.palla((0, -0.152, 0.925), (0.024, 0.012, 0.024), "NERO", DET, 7, 4)
    for s in (-1, 1):
        m.palla((s * 0.195, -0.105, 0.945), (0.034, 0.026, 0.022), "GUANCIA", DET, 7, 5)
        # gli altri tentacoli: due sui fianchi e due che salgono dietro lo schienale, arricciati in punta
        for via, r in ((((0.15, 0.10, 0.42), (0.27, 0.10, 0.52), (0.36, 0.16, 0.66), (0.42, 0.20, 0.80), (0.40, 0.22, 0.91), (0.33, 0.21, 0.93), (0.31, 0.20, 0.87)), 0.056),
                       (((0.08, 0.20, 0.62), (0.13, 0.36, 0.76), (0.19, 0.47, 0.92), (0.24, 0.50, 1.07), (0.21, 0.49, 1.17), (0.14, 0.48, 1.17), (0.12, 0.47, 1.10)), 0.054)):
            pts = [Vector((s * x, y, z)) for x, y, z in via]
            pts = morbida(pts, 11)
            raggi = [r * (1.0 - 0.72 * (i / 10) ** 1.3) for i in range(11)]
            m.tubo(pts, raggi, "POLPO", n=7)
            m.tubo([p + Vector((-s * 0.020, -0.018, 0.0)) for p in pts[2:10]], [q * 0.70 for q in raggi[2:10]], "VENTOSE", n=5)
    # basco del colore del giocatore
    m.palla((0.035, 0.150, 1.335), (0.225, 0.215, 0.075), "V_MAGLIA", VER, 16, 7, rot=(rad(-14), rad(12), 0))
    m.tubo([(0.045, 0.16, 1.40), (0.055, 0.165, 1.45)], [0.013, 0.010], "V_MAGLIA", VER, n=6)


def corpo_fantasma(m):
    # un lenzuolo solo: testa, spalle e orlo a onde
    prof = [(1.310, 0.085, 0.085), (1.280, 0.150, 0.150), (1.215, 0.215, 0.212), (1.10, 0.248, 0.246), (0.98, 0.244, 0.238), (0.86, 0.232, 0.212), (0.72, 0.250, 0.200), (0.55, 0.252, 0.190), (0.40, 0.258, 0.190), (0.26, 0.262, 0.185)]
    n = 20
    rings = []
    for z, rx, ry in reversed(prof):
        onda = 0.06 * max(0.0, (0.72 - z) / 0.46)
        rings.append([Vector((rx * (1 + onda * math.cos(5 * a)) * math.cos(a), 0.10 + ry * (1 + onda * math.cos(5 * a)) * math.sin(a), z)) for a in (2 * math.pi * j / n for j in range(n))])
    m.add_loft(rings, DET, "FANTASMA", cap_start=True, cap_end=True)
    for s in (-1, 1):
        m.palla((s * 0.090, -0.130, 1.100), (0.040, 0.028, 0.062), "NERO", DET, 9, 7, rot=(rad(6), rad(s * -8), 0))
        m.palla((s * 0.090 - 0.012, -0.158, 1.128), (0.012, 0.007, 0.015), "BIANCO", DET, 6, 4)
        m.palla((s * 0.165, -0.095, 1.010), (0.036, 0.024, 0.022), "ROSA", DET, 8, 5)
    m.palla((0, -0.134, 0.985), (0.036, 0.022, 0.046), "NERO", DET, 9, 6)
    m.palla((0, -0.148, 0.968), (0.022, 0.014, 0.022), "ROSA", DET, 7, 4)
    # codina che scappa da sopra lo schienale
    m.tubo([(0, 0.24, 0.62), (0, 0.38, 0.74), (0.03, 0.50, 0.80), (0.08, 0.60, 0.90), (0.06, 0.63, 1.02), (0.00, 0.60, 1.08)], [0.125, 0.115, 0.090, 0.064, 0.038, 0.010], "FANTASMA", n=9)
    # bombetta e papillon del colore del giocatore
    rot = (rad(-7), rad(10), 0)
    r3 = Euler(rot, 'XYZ').to_matrix()
    base = Vector((0.030, 0.100, 1.312))
    m.palla(base, (0.215, 0.215, 0.020), "VERNICE", VER, 18, 4, rot=rot)
    m.palla(base + r3 @ Vector((0, 0, 0.02)), (0.150, 0.150, 0.140), "VERNICE", VER, 16, 7, rot=rot, z_clamp_min=0.0)
    m.add_cylinder(base + r3 @ Vector((0, 0, 0.012)), base + r3 @ Vector((0, 0, 0.055)), 0.156, 0.150, 16, DET, "NERO")
    for s in (-1, 1):
        m.palla((s * 0.055, -0.122, 0.840), (0.055, 0.022, 0.038), "VERNICE", VER, 8, 5, rot=(0, rad(s * 14), 0))
    m.palla((0, -0.130, 0.840), 0.020, "VERNICE", VER, 7, 5)


PILOTI = {
    "robot": lambda t: pilota("robot", t, corpo_robot, manica="CHASSIS_METAL", mano="ROTOR_CHROME", k=0.80, mano_r=(0.052, 0.060, 0.052)),
    "nonna": lambda t: pilota("nonna", t, corpo_nonna, manica="VESTITO", mano="PELLE", k=0.98),
    "rana": lambda t: pilota("rana", t, corpo_rana, manica="RANA", mano="PANCIA", k=0.86, mano_r=(0.060, 0.062, 0.050)),
    "polpo": lambda t: pilota("polpo", t, corpo_polpo, manica="POLPO", mano="VENTOSE", k=0.98, mano_r=(0.046, 0.052, 0.046)),
    "fantasma": lambda t: pilota("fantasma", t, corpo_fantasma, manica="FANTASMA", mano="FANTASMA", k=1.05, mano_r=(0.052, 0.058, 0.052)),
}
RUOTE = (ruota_nuvola, ruota_razzo, ruota_vasca, ruota_ciabatta, ruota_moka)
# le stesse misure di KART_LOOK (src/render/kartModel.js): davanti, dietro, larghezza
MISURE = {"razzo": (0.90, 1.12, 0.95), "vasca": (0.94, 0.94, 0.80), "ciabatta": (0.95, 1.0, 1.12), "moka": (0.92, 1.04, 1.08)}
KART = {"nuvola": kart_nuvola, "razzo": kart_razzo, "vasca": kart_vasca, "ciabatta": kart_ciabatta, "moka": kart_moka}


def crea_tutto():
    ck.clear_scene()
    mats = ck.create_materials(crea_atlante())
    fatti = []
    for f in KART.values():
        fatti.append(f(mats))
    for f in PILOTI.values():
        fatti += f(mats)
    fatti += [f(mats) for f in RUOTE]
    for o in fatti:
        # via i materiali che il pezzo non usa: nel GLB resterebbero primitive vuote
        usati = {p.material_index for p in o.data.polygons}
        assert usati, o.name
        print(f"  {o.name}: {ck.count_triangles(o)} triangoli")
    for im in list(bpy.data.images):
        if im.name != "AtlanteCollezione":
            bpy.data.images.remove(im)
    bpy.ops.export_scene.gltf(
        filepath=GLB_PATH, export_format='GLB', export_yup=True, export_texcoords=True, export_normals=True, export_tangents=False,
        export_materials='EXPORT', export_image_format='JPEG', export_jpeg_quality=88, export_vertex_color='NONE', export_all_vertex_colors=False,
        export_cameras=False, export_lights=False, export_animations=False, export_morph=True, export_morph_normal=True, export_morph_tangent=False,
        export_apply=False, export_unused_images=False, export_unused_textures=False)
    print(f"[OK] {GLB_PATH} ({os.path.getsize(GLB_PATH) / 1024:.0f} kB)")


# ---------------------------------------------------------------------------
# Immagini di controllo: ogni kart e ogni pilota, da davanti e da dietro, in un foglio solo
# ---------------------------------------------------------------------------
def foglio():
    ck.clear_scene()
    scene = bpy.context.scene
    bpy.ops.import_scene.gltf(filepath=GLB_PATH)
    pezzi = {o.name: o for o in bpy.data.objects if o.type == 'MESH'}
    bpy.ops.import_scene.gltf(filepath=ck.GLB_PATH)
    pezzi.update({o.name: o for o in bpy.data.objects if o.type == 'MESH' and o.name in ("Scocca", "Pilota", "Ruota")})
    for o in bpy.data.objects:
        o.hide_render = True
    scene.render.engine = 'BLENDER_EEVEE'
    W, H = 420, 340
    scene.render.resolution_x, scene.render.resolution_y = W, H
    scene.view_settings.view_transform = 'Standard'
    if hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = 16
    mondo = bpy.data.worlds.new("Studio")
    scene.world = mondo
    mondo.node_tree.nodes["Background"].inputs["Color"].default_value = (0.42, 0.44, 0.60, 1)
    mondo.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.9
    for loc, e in (((3, 4, 6), 2.6), ((-3, -5, 5), 1.6)):
        d = bpy.data.lights.new("Sole", 'SUN')
        d.energy = e
        o = bpy.data.objects.new("Sole", d)
        o.rotation_euler = (-Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        scene.collection.objects.link(o)
    for mat in bpy.data.materials:  # colore del giocatore, solo qui
        mat.use_backface_culling = True  # come nel gioco: una faccia girata male si vede subito
        if mat.name.startswith("Vernice"):
            nt = mat.node_tree
            bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
            tex = next(n for n in nt.nodes if n.type == 'TEX_IMAGE')
            mix = nt.nodes.new("ShaderNodeMix")
            mix.data_type, mix.blend_type = 'RGBA', 'MULTIPLY'
            mix.inputs["Factor"].default_value = 1
            mix.inputs[7].default_value = (1.0, 0.05, 0.09, 1)
            nt.links.new(tex.outputs["Color"], mix.inputs[6])
            nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    copie = []

    def metti(nome, loc=(0, 0, 0), scala=(1, 1, 1)):
        o = bpy.data.objects.new("copia", pezzi[nome].data)
        o.rotation_mode = 'QUATERNION'
        o.rotation_quaternion = pezzi[nome].matrix_world.to_quaternion()
        o.location, o.scale = loc, scala
        scene.collection.objects.link(o)
        copie.append(o)

    def scatta(kart, chi, viste):
        metti("Scocca" if kart == "basico" else f"Scocca_{kart}")
        metti("Pilota" if chi == "pilota" else f"Pilota_{chi}")
        if chi != "pilota":
            metti(f"Braccio_{chi}", SPALLA)
        for x in (-0.73, 0.73):
            for y in (-0.76, 0.70):
                davanti, dietro, largo = MISURE.get(kart, (1, 1, 1))
                r = 0.30 * (davanti if y < 0 else dietro)
                metti("Ruota" if kart == "basico" else f"Ruota_{kart}", (x, y, r), (0.25 * largo * (1 if x > 0 else -1), r, r))
        out = []
        for loc, tgt, lente in viste:
            cam.data.lens = lente
            cam.location = loc
            cam.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
            path = os.path.join(ck.CTRL_DIR, "_tmp.png")
            scene.render.filepath = path
            bpy.ops.render.render(write_still=True)
            out.append(ck.load_png_rgba(path)[::1])
            os.remove(path)
        for o in copie:
            bpy.data.objects.remove(o)
        copie.clear()
        return out

    ck.TEX_SRC_DIR = ck.CTRL_DIR
    intere = [((2.9, -3.3, 1.9), (0, -0.05, 0.60), 50), ((2.2, 3.9, 2.1), (0, 0.05, 0.60), 50)]
    vicine = [((1.0, -2.3, 1.45), (0, 0.05, 0.88), 58), ((1.1, 2.6, 1.7), (0, 0.15, 0.88), 58)]
    chi = list(PILOTI)
    for nome, righe in (("collezione-kart", [scatta(k, chi[(i + 1) % 5], intere) for i, k in enumerate(KART)]),
                        ("collezione-piloti", [scatta("basico", p, vicine) for p in PILOTI])):
        tutto = np.concatenate([np.concatenate([r[v] for r in righe], axis=1) for v in (1, 0)], axis=0)  # le righe di Blender partono dal basso
        img = bpy.data.images.new(nome, width=tutto.shape[1], height=tutto.shape[0])
        img.pixels.foreach_set(tutto.astype(np.float32).ravel())
        img.filepath_raw = os.path.join(ck.CTRL_DIR, f"{nome}.png")
        img.file_format = 'PNG'
        img.save()
        print("[FOGLIO]", img.filepath_raw)


if __name__ == "__main__":
    crea_tutto()
    if "--senza-render" not in sys.argv:
        foglio()
