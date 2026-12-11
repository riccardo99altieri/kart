# -*- coding: utf-8 -*-
"""
Generatore procedurale completo del Kart "Basico" per Blender 5.2 (headless).
Ricostruisce da zero:
  - Atlante 1024x1024 dalle immagini base in assets/sorgenti/texture/*.png
  - Due materiali: Vernice (scala di grigi chiara) e Dettagli
  - Quattro mesh esatte: Scocca (con shape key muso_stretto), Pilota, Ruota, RuotaTassellata
  - Salvataggio assets/sorgenti/kart-basico.blend
  - Esportazione assets/kart-basico.glb (+Y Up, muso verso +Z, texture JPEG incorporata)
  - Riapertura del GLB, verifica automatica di tutte le specifiche e render di controllo 1000x700
    in assets/controllo/{dietro,tre-quarti-dietro,tre-quarti-davanti,lato,muso-stretto}.png

Esecuzione:
  "C:\\Program Files\\Blender Foundation\\Blender 5.2\\blender.exe" --background --python assets/sorgenti/crea_kart.py
"""

import os
import sys
import math
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Matrix, Euler

# ---------------------------------------------------------------------------
# Percorsi
# ---------------------------------------------------------------------------
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
ASSETS_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, ".."))
TEX_SRC_DIR = os.path.join(SCRIPT_DIR, "texture")
CTRL_DIR = os.path.join(ASSETS_DIR, "controllo")
BLEND_PATH = os.path.join(SCRIPT_DIR, "kart-basico.blend")
GLB_PATH = os.path.join(ASSETS_DIR, "kart-basico.glb")

os.makedirs(CTRL_DIR, exist_ok=True)
os.makedirs(TEX_SRC_DIR, exist_ok=True)

# ---------------------------------------------------------------------------
# Layout Atlante 1024x1024 (griglia 4x4 da 256px, UV origin in basso a sinistra)
# ---------------------------------------------------------------------------
ATLAS_SIZE = 1024
UV_PAD = 6.0 / ATLAS_SIZE  # margine anti-bleeding mipmap

TILES = {
    "VERNICE":       (0.00, 0.50, 0.50, 1.00),     # 512x512 scala di grigi molto chiara
    "TREAD":         (0.50, 0.75, 0.75, 1.00),     # battistrada gomma seamless
    "RIM_SIDE":      (0.75, 0.75, 1.00, 1.00),     # spalla gomma + cerchio 5 razze + borchia
    "EXHAUST":       (0.50, 0.50, 0.75, 0.75),     # metallo spazzolato / temprato scarichi
    "ENGINE":        (0.75, 0.50, 1.00, 0.75),     # alette motore alluminio
    "SEAT":          (0.00, 0.25, 0.25, 0.50),     # sedile pelle trapuntata cucita
    "SUIT":          (0.25, 0.25, 0.50, 0.50),     # tuta pilota blu cobalto cucita
    "HELMET":        (0.50, 0.25, 0.75, 0.50),     # calotta casco bianco perla/avorio lucido
    "VISOR":         (0.75, 0.25, 1.00, 0.50),     # visiera scura lucida con riflessi + bordo
    "STRIPE":        (0.00, 0.00, 0.25, 0.25),     # striscia crema sul cofano
    "KNOBS":         (0.25, 0.00, 0.50, 0.25),     # tasselli verde acido
    "BUMPER_RUBBER": (0.50, 0.125, 0.75, 0.25),    # gomma antracite goffrata fine (no stiramento)
    "CHASSIS_METAL": (0.50, 0.00, 0.75, 0.125),    # acciaio telaio grigio-blu spazzolato
    "TAILLIGHT":     (0.75, 0.125, 0.875, 0.25),   # fanali posteriori rosso rubino
    "ROTOR_CHROME":  (0.875, 0.125, 1.00, 0.25),   # disco freno forato / cromo / corona
    "GLOVE":         (0.75, 0.00, 0.875, 0.125),   # guanti pelle scura + accenti ambra
    "RED_ACCENT":    (0.875, 0.00, 0.9375, 0.125), # filtro / pinza / candela rosso-arancio
    "EXHAUST_BORE":  (0.9375, 0.00, 1.00, 0.125),  # interno scuro scarichi
}


def tile_uv(name, u, v, pad_scale=1.0):
    """Mappa (u, v) in [0..1] nel rettangolo del tile con padding anti-bleeding."""
    u0, v0, u1, v1 = TILES[name]
    du = u1 - u0
    dv = v1 - v0
    pu = min(UV_PAD * pad_scale, du * 0.08)
    pv = min(UV_PAD * pad_scale, dv * 0.08)
    uu = u0 + pu + max(0.0, min(1.0, u)) * (du - 2.0 * pu)
    vv = v0 + pv + max(0.0, min(1.0, v)) * (dv - 2.0 * pv)
    return (uu, vv)


# ---------------------------------------------------------------------------
# Elaborazione immagini NumPy + bpy.data.images
# ---------------------------------------------------------------------------
def load_png_rgba(filename):
    path = os.path.join(TEX_SRC_DIR, filename)
    if not os.path.exists(path):
        raise FileNotFoundError(f"Texture base mancante: {path}")
    img = bpy.data.images.load(path, check_existing=False)
    w, h = img.size[0], img.size[1]
    buf = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(buf)
    arr = buf.reshape((h, w, 4)).copy()
    bpy.data.images.remove(img)
    return arr


def resize_rgba(arr, out_h, out_w):
    in_h, in_w, c = arr.shape
    if in_h == out_h and in_w == out_w:
        return arr.copy()
    if in_h % out_h == 0 and in_w % out_w == 0:
        fh = in_h // out_h
        fw = in_w // out_w
        return arr.reshape(out_h, fh, out_w, fw, c).mean(axis=(1, 3))
    ys = np.linspace(0, in_h - 1, out_h, dtype=np.float32)
    xs = np.linspace(0, in_w - 1, out_w, dtype=np.float32)
    y0 = np.floor(ys).astype(np.int32)
    x0 = np.floor(xs).astype(np.int32)
    y1 = np.minimum(y0 + 1, in_h - 1)
    x1 = np.minimum(x0 + 1, in_w - 1)
    wy = (ys - y0)[:, None, None]
    wx = (xs - x0)[None, :, None]
    top = arr[y0][:, x0] * (1 - wx) + arr[y0][:, x1] * wx
    bot = arr[y1][:, x0] * (1 - wx) + arr[y1][:, x1] * wx
    return top * (1 - wy) + bot * wy


def paste_tile(atlas, tile_name, img_rgba):
    u0, v0, u1, v1 = TILES[tile_name]
    x0 = int(round(u0 * ATLAS_SIZE))
    x1 = int(round(u1 * ATLAS_SIZE))
    y0 = int(round(v0 * ATLAS_SIZE))
    y1 = int(round(v1 * ATLAS_SIZE))
    h, w = y1 - y0, x1 - x0
    resized = resize_rgba(img_rgba, h, w)
    atlas[y0:y1, x0:x1, :3] = np.clip(resized[:, :, :3], 0.0, 1.0)
    atlas[y0:y1, x0:x1, 3] = 1.0


def boost_saturation_contrast(arr, sat=1.15, contrast=1.08, brightness=0.0):
    out = arr.copy()
    rgb = out[:, :, :3]
    lum = (0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2])[:, :, None]
    rgb = lum + (rgb - lum) * sat
    rgb = (rgb - 0.5) * contrast + 0.5 + brightness
    out[:, :, :3] = np.clip(rgb, 0.0, 1.0)
    return out


def make_vertical_seamless(arr):
    """
    Rende una texture (H, W, 4) perfettamente seamless in verticale:
    1) equalizza la luminanza media riga per riga (elimina gradienti luce alto/basso)
    2) crossfade periodico morbido sul 16% del bordo superiore/inferiore.
    """
    out = arr.copy()
    h = out.shape[0]
    rgb = out[:, :, :3]
    # 1. Rimuovi deriva lenta verticale di illuminazione (filtro finestra larga)
    row_mean = rgb.mean(axis=(1, 2))
    global_mean = float(row_mean.mean())
    # Media mobile circolare larga per stimare il gradiente di luce senza toccare i tasselli
    k = max(15, h // 4)
    pad = np.pad(row_mean, k, mode='edge')
    smooth_row = np.convolve(pad, np.ones(2 * k + 1) / (2 * k + 1), mode='valid')
    gain = np.clip(global_mean / np.maximum(smooth_row, 0.05), 0.72, 1.38)
    rgb = np.clip(rgb * gain[:, None, None], 0.0, 1.0)

    # 2. Crossfade circolare (roll + blend morbido sulla giunzione)
    half = h // 2
    rolled = np.roll(rgb, half, axis=0)
    blend_rows = max(12, int(h * 0.16))
    # Peso 1 al centro, 0 ai bordi top/bottom per fondere seamlessly la cucitura
    w = np.ones(h, dtype=np.float32)
    t = np.linspace(0.0, 1.0, blend_rows, dtype=np.float32)
    s = t * t * (3.0 - 2.0 * t)
    # Al bordo y=0..blend_rows usa transizione da rolled a rgb
    # Costruisci fascia seamless centrata sulla cucitura di rolled (y = half)
    # Piu' pulito: sfuma solo gli ultimi blend_rows di rgb con i primi di rgb
    out_rgb = rgb.copy()
    for i in range(blend_rows):
        alpha = float(s[i])  # 0 al bordo, 1 interno
        # Mescola bordo inferiore [i] con bordo superiore [h - blend_rows + i]
        a_bot = rgb[i]
        a_top = rgb[h - blend_rows + i]
        # Interpolazione simmetrica cosi' y=0 e y=h-1 convergono allo stesso pattern
        w_bot = 0.5 + 0.5 * alpha
        out_rgb[i] = a_bot * w_bot + a_top * (1.0 - w_bot)
        w_top = 0.5 + 0.5 * (1.0 - alpha)
        out_rgb[h - blend_rows + i] = a_top * w_top + a_bot * (1.0 - w_top)
    out[:, :, :3] = np.clip(out_rgb, 0.0, 1.0)
    return out


def build_atlas():
    """Compone l'unico atlante 1024x1024 dalle 8 immagini base generate con Gemini."""
    atlas = np.ones((ATLAS_SIZE, ATLAS_SIZE, 4), dtype=np.float32)

    vernice_raw  = load_png_rgba("vernice_base.png")
    tread_raw    = load_png_rgba("gomma_battistrada.png")
    exhaust_raw  = load_png_rgba("metallo_scarichi.png")
    engine_raw   = load_png_rgba("motore_alette.png")
    seat_raw     = load_png_rgba("sedile_pelle.png")
    suit_raw     = load_png_rgba("tuta_tessuto.png")
    visor_raw    = load_png_rgba("visiera_casco.png")
    knobs_raw    = load_png_rgba("tasselli_verde.png")

    # ------------------------------------------------------------------
    # 1. VERNICE (512x512) - RIGOROSAMENTE scala di grigi molto chiara
    #    bianco lucido con riflessi larghi, micro-graffi e spigoli leggermente consumati
    # ------------------------------------------------------------------
    v_img = resize_rgba(vernice_raw, 512, 512)
    lum = 0.299 * v_img[:, :, 0] + 0.587 * v_img[:, :, 1] + 0.114 * v_img[:, :, 2]
    lmin, lmax = np.percentile(lum, 2), np.percentile(lum, 98)
    lum_n = np.clip((lum - lmin) / max(lmax - lmin, 1e-4), 0.0, 1.0)
    lum_bright = 0.83 + 0.165 * lum_n

    yy, xx = np.mgrid[0:512, 0:512].astype(np.float32) / 511.0
    ao_bottom = 0.86 + 0.14 * np.clip(yy / 0.20, 0.0, 1.0)
    spec_band = 0.055 * np.exp(-((yy - 0.72 - 0.08 * np.sin(xx * math.pi)) / 0.10) ** 2)
    lum_final = lum_bright * ao_bottom + spec_band

    # Piccoli graffi sottili e usura sugli spigoli (chiari e scuri, sempre pura scala di grigi)
    rng = np.random.default_rng(42)
    for _ in range(95):
        cx = rng.uniform(0.04, 0.96)
        cy = rng.uniform(0.04, 0.96)
        ang = rng.uniform(-0.55, 0.55)
        length = rng.uniform(0.025, 0.11)
        width = rng.uniform(0.0014, 0.0028)
        dx = xx - cx
        dy = yy - cy
        ca, sa = math.cos(ang), math.sin(ang)
        rx = dx * ca + dy * sa
        ry = -dx * sa + dy * ca
        mask = (np.abs(rx) < length * 0.5) & (np.abs(ry) < width)
        val = rng.choice([-0.12, -0.08, 0.09])
        lum_final[mask] += val * (1.0 - np.abs(rx[mask]) / (length * 0.5))

    # Bordi leggermente consumati (micro-scalfitture lucide vicino ai margini)
    edge_dist = np.minimum(np.minimum(xx, 1.0 - xx), np.minimum(yy, 1.0 - yy))
    edge_wear = np.exp(-((edge_dist - 0.028) / 0.016) ** 2)
    noise = np.sin(xx * 67.0 + yy * 31.0) * np.cos(xx * 29.0 - yy * 53.0)
    lum_final = lum_final + 0.075 * edge_wear * np.clip(noise, 0.0, 1.0) - 0.055 * np.exp(-(edge_dist / 0.013) ** 2)

    lum_final = np.clip(lum_final, 0.70, 1.0)
    vernice_tile = np.ones((512, 512, 4), dtype=np.float32)
    vernice_tile[:, :, 0] = lum_final
    vernice_tile[:, :, 1] = lum_final
    vernice_tile[:, :, 2] = lum_final
    paste_tile(atlas, "VERNICE", vernice_tile)

    # ------------------------------------------------------------------
    # 2. TREAD (gomma battistrada con equalizzazione luce + seamless verticale ZERO cuciture!)
    # ------------------------------------------------------------------
    tread_256 = resize_rgba(tread_raw, 256, 256)
    tread_seamless = make_vertical_seamless(tread_256)
    tread_tile = boost_saturation_contrast(tread_seamless, sat=1.05, contrast=1.22, brightness=0.01)
    paste_tile(atlas, "TREAD", tread_tile)

    # ------------------------------------------------------------------
    # 3. RIM_SIDE (spalla gomma + cerchio in lega 5 razze allineate al 100% con la mesh 3D!)
    # ------------------------------------------------------------------
    metal_256 = resize_rgba(exhaust_raw, 256, 256)
    rubber_256 = resize_rgba(tread_raw, 256, 256)
    rim = np.ones((256, 256, 4), dtype=np.float32)
    gy, gx = np.mgrid[0:256, 0:256].astype(np.float32)
    nx = (gx - 127.5) / 123.0
    ny = (gy - 127.5) / 123.0
    r = np.sqrt(nx * nx + ny * ny)
    ang = np.arctan2(ny, nx)

    # Spalla gomma scura con anelli stampati e grana naturale
    rub_lum = (0.299 * rubber_256[:, :, 0] + 0.587 * rubber_256[:, :, 1] + 0.114 * rubber_256[:, :, 2])
    rub_grain = (rub_lum - rub_lum.mean()) * 0.22
    rings = 0.032 * np.sin(r * 52.0) * ((r > 0.65) & (r < 0.96))
    sidewall_shade = 0.15 + 0.045 * (ny * 0.5 + 0.5) + rub_grain + rings
    bead_ao = 1.0 - 0.42 * np.exp(-((r - 0.625) / 0.028) ** 2)
    sw = np.clip(sidewall_shade * bead_ao, 0.055, 0.30)
    rim[:, :, 0] = sw * 0.98
    rim[:, :, 1] = sw * 1.00
    rim[:, :, 2] = sw * 1.04

    # Alluminio satinato-metallizzato per il cerchio (r <= 0.62)
    metal_gray = (0.299 * metal_256[:, :, 0] + 0.587 * metal_256[:, :, 1] + 0.114 * metal_256[:, :, 2])
    # Riflesso metallico anisotropo ricco (non bianco piatto!)
    radial_sheen = 0.66 + 0.20 * np.cos(2.0 * ang - 0.8) + 0.10 * (metal_gray - 0.5)
    lip_mask = (r >= 0.545) & (r <= 0.622)
    dish_mask = (r >= 0.215) & (r < 0.545)
    hub_mask = r < 0.215

    # Labbro cerchio diamantato con sottile ombreggiatura interna
    lip_prof = 0.88 + 0.16 * np.sin((r - 0.545) / 0.077 * math.pi)
    lip_val = np.clip(radial_sheen * lip_prof * 1.08, 0.32, 0.96)
    rim[lip_mask, 0] = lip_val[lip_mask] * 0.94
    rim[lip_mask, 1] = lip_val[lip_mask] * 0.96
    rim[lip_mask, 2] = np.clip(lip_val[lip_mask] * 1.02, 0.0, 1.0)

    # Fondo cerchio: incavi profondi antracite tra le 5 razze (angoli multipli di 72°, esattamente come la mesh 3D!)
    # Calcola distanza angolare dalla razza piu vicina (k * 2pi/5)
    ang_mod = np.abs(((ang + math.pi / 5.0) % (2.0 * math.pi / 5.0)) - math.pi / 5.0)
    spoke_half_ang = 0.24  # corrisponde esattamente alla larghezza delle 5 razze 3D
    in_spoke = ang_mod < spoke_half_ang
    spoke_edge_ao = np.clip((spoke_half_ang - ang_mod) / 0.05, 0.0, 1.0)
    spoke_col = np.clip(radial_sheen * (0.90 + 0.16 * spoke_edge_ao), 0.35, 0.94)
    recess_col = np.clip(0.11 + 0.06 * (r / 0.55) + 0.04 * (metal_gray - 0.5), 0.06, 0.22)
    dish_val = np.where(in_spoke, spoke_col, recess_col)
    rim[dish_mask, 0] = dish_val[dish_mask] * 0.94
    rim[dish_mask, 1] = dish_val[dish_mask] * 0.96
    rim[dish_mask, 2] = np.clip(dish_val[dish_mask] * 1.02, 0.0, 1.0)

    # 5 bulloni cromati ben centrati alla base delle 5 razze (r = 0.275)
    for k in range(5):
        ba = k * 2.0 * math.pi / 5.0
        bx, by = 0.275 * math.cos(ba), 0.275 * math.sin(ba)
        bd = np.sqrt((nx - bx) ** 2 + (ny - by) ** 2)
        b_ring = (bd >= 0.032) & (bd < 0.050)
        bmask = bd < 0.036
        rim[b_ring, :3] = 0.14
        b_hi = np.clip(0.86 - bd * 5.0 + 0.18 * (ny - by) * 10.0, 0.4, 1.0)
        rim[bmask, 0] = b_hi[bmask]
        rim[bmask, 1] = b_hi[bmask] * 0.97
        rim[bmask, 2] = b_hi[bmask] * 0.93

    # Borchia centrale ambra-arancio lucida racing con anello cromato
    cap_grad = np.clip(0.84 + 0.36 * (ny * 2.5 + nx * 1.1) - 0.62 * (r / 0.215) ** 2, 0.32, 1.0)
    cap_spec = np.exp(-(((nx + 0.05) ** 2 + (ny - 0.055) ** 2) / 0.0042))
    rim[hub_mask, 0] = np.clip(cap_grad[hub_mask] * 0.98 + cap_spec[hub_mask] * 0.65, 0.0, 1.0)
    rim[hub_mask, 1] = np.clip(cap_grad[hub_mask] * 0.44 + cap_spec[hub_mask] * 0.55, 0.0, 1.0)
    rim[hub_mask, 2] = np.clip(cap_grad[hub_mask] * 0.06 + cap_spec[hub_mask] * 0.50, 0.0, 1.0)
    cap_rim = (r >= 0.190) & (r < 0.220)
    rim[cap_rim, :3] = 0.80
    paste_tile(atlas, "RIM_SIDE", rim)

    # ------------------------------------------------------------------
    # 4. EXHAUST (metallo spazzolato + tempra calore oro-blu + saldatura TIG)
    # ------------------------------------------------------------------
    exh_tile = boost_saturation_contrast(resize_rgba(exhaust_raw, 256, 256), sat=1.24, contrast=1.12, brightness=0.02)
    paste_tile(atlas, "EXHAUST", exh_tile)

    # ------------------------------------------------------------------
    # 5. ENGINE (alette alluminio + bulloni esagonali)
    # ------------------------------------------------------------------
    eng_tile = boost_saturation_contrast(resize_rgba(engine_raw, 256, 256), sat=1.12, contrast=1.20, brightness=0.03)
    paste_tile(atlas, "ENGINE", eng_tile)

    # ------------------------------------------------------------------
    # 6. SEAT (pelle scura trapuntata con cuciture calde ben leggibili)
    # ------------------------------------------------------------------
    seat_tile = boost_saturation_contrast(resize_rgba(seat_raw, 256, 256), sat=1.35, contrast=1.18, brightness=0.04)
    paste_tile(atlas, "SEAT", seat_tile)

    # ------------------------------------------------------------------
    # 7. SUIT (tuta pilota blu cobalto saturo con cuciture)
    # ------------------------------------------------------------------
    suit_tile = boost_saturation_contrast(resize_rgba(suit_raw, 256, 256), sat=1.30, contrast=1.12, brightness=0.02)
    paste_tile(atlas, "SUIT", suit_tile)

    # ------------------------------------------------------------------
    # 8. HELMET (calotta bianco-avorio perla lucido con riflessi, filetto blu/ambra)
    # ------------------------------------------------------------------
    h_base = resize_rgba(vernice_raw, 256, 256)
    h_lum = 0.299 * h_base[:, :, 0] + 0.587 * h_base[:, :, 1] + 0.114 * h_base[:, :, 2]
    h_lum = 0.87 + 0.13 * np.clip((h_lum - h_lum.min()) / max(float(np.ptp(h_lum)), 1e-4), 0.0, 1.0)
    hy, hx = np.mgrid[0:256, 0:256].astype(np.float32) / 255.0
    h_spec = 0.09 * np.exp(-((hy - 0.78) / 0.10) ** 2)
    h_ao = 0.84 + 0.16 * np.clip(hy / 0.26, 0.0, 1.0)
    h_val = np.clip(h_lum * h_ao + h_spec, 0.0, 1.0)
    helmet_tile = np.ones((256, 256, 4), dtype=np.float32)
    helmet_tile[:, :, 0] = np.clip(h_val * 0.99, 0.0, 1.0)
    helmet_tile[:, :, 1] = np.clip(h_val * 0.96, 0.0, 1.0)
    helmet_tile[:, :, 2] = np.clip(h_val * 0.90, 0.0, 1.0)
    # Doppio filetto racing blu cobalto + ambra vicino al bordo inferiore del casco
    band_blue = (hy > 0.15) & (hy < 0.205)
    band_gold = (hy >= 0.205) & (hy < 0.238)
    helmet_tile[band_blue, :3] = [0.08, 0.28, 0.74]
    helmet_tile[band_gold, :3] = [0.98, 0.65, 0.08]
    band_trim = hy <= 0.11
    helmet_tile[band_trim, :3] = [0.11, 0.12, 0.14]
    paste_tile(atlas, "HELMET", helmet_tile)

    # ------------------------------------------------------------------
    # 9. VISOR (visiera scura lucida con riflessi + sottile guarnizione perimetrale nera)
    # ------------------------------------------------------------------
    visor_tile = boost_saturation_contrast(resize_rgba(visor_raw, 256, 256), sat=1.25, contrast=1.14, brightness=0.0)
    vy, vx = np.mgrid[0:256, 0:256].astype(np.float32) / 255.0
    v_frame = (vy < 0.065) | (vy > 0.935) | (vx < 0.045) | (vx > 0.955)
    visor_tile[v_frame, :3] = [0.09, 0.10, 0.12]
    paste_tile(atlas, "VISOR", visor_tile)

    # ------------------------------------------------------------------
    # 10. STRIPE (striscia crema lucida sul cofano con doppio bordino scuro nitido)
    # ------------------------------------------------------------------
    s_base = resize_rgba(vernice_raw, 256, 256)
    s_lum = 0.299 * s_base[:, :, 0] + 0.587 * s_base[:, :, 1] + 0.114 * s_base[:, :, 2]
    s_lum = 0.88 + 0.12 * np.clip((s_lum - s_lum.min()) / max(float(np.ptp(s_lum)), 1e-4), 0.0, 1.0)
    sy, sx = np.mgrid[0:256, 0:256].astype(np.float32) / 255.0
    stripe_tile = np.ones((256, 256, 4), dtype=np.float32)
    stripe_tile[:, :, 0] = np.clip(s_lum * 0.99, 0.0, 1.0)
    stripe_tile[:, :, 1] = np.clip(s_lum * 0.92, 0.0, 1.0)
    stripe_tile[:, :, 2] = np.clip(s_lum * 0.74, 0.0, 1.0)
    pin = ((sx > 0.07) & (sx < 0.11)) | ((sx > 0.89) & (sx < 0.93))
    stripe_tile[pin, :3] = [0.22, 0.16, 0.12]
    s_spec = 0.07 * np.exp(-((sy - 0.62) / 0.12) ** 2)
    stripe_tile[:, :, :3] = np.clip(stripe_tile[:, :, :3] + s_spec[:, :, None], 0.0, 1.0)
    paste_tile(atlas, "STRIPE", stripe_tile)

    # ------------------------------------------------------------------
    # 11. KNOBS (tasselli grossi verde acido super saturo: singolo blocco di gomma stampata!)
    # ------------------------------------------------------------------
    kn_src = boost_saturation_contrast(resize_rgba(knobs_raw, 256, 256), sat=1.38, contrast=1.12, brightness=0.04)
    # Estrae la grana di gomma reale ad alta frequenza da tasselli_verde.png e la applica a un blocco smussato pulito
    kn_lum = (0.299 * kn_src[:, :, 0] + 0.587 * kn_src[:, :, 1] + 0.114 * kn_src[:, :, 2])
    kn_grain = (kn_lum - kn_lum.mean()) * 0.28
    ky, kx = np.mgrid[0:256, 0:256].astype(np.float32) / 255.0
    edge_k = np.minimum(np.minimum(kx, 1.0 - kx), np.minimum(ky, 1.0 - ky))
    # Bordo scuro alla base/perimetro + faccia superiore verde acido elettrico brillante
    bevel_k = np.clip(edge_k / 0.16, 0.0, 1.0)
    top_hi = 0.09 * np.exp(-(((kx - 0.42) ** 2 + (ky - 0.62) ** 2) / 0.16))
    k_shade = (0.62 + 0.38 * bevel_k) + kn_grain * 0.55 + top_hi
    knobs_tile = np.ones((256, 256, 4), dtype=np.float32)
    knobs_tile[:, :, 0] = np.clip(0.56 * k_shade, 0.05, 0.92)
    knobs_tile[:, :, 1] = np.clip(0.98 * k_shade, 0.28, 1.00)
    knobs_tile[:, :, 2] = np.clip(0.06 * k_shade, 0.00, 0.32)
    paste_tile(atlas, "KNOBS", knobs_tile)

    # ------------------------------------------------------------------
    # 12. BUMPER_RUBBER (gomma antracite goffrata fine e uniforme — ZERO stiramenti sui tubi!)
    # ------------------------------------------------------------------
    by, bx = np.mgrid[0:128, 0:256].astype(np.float32)
    rng_r = np.random.default_rng(7)
    pebble = rng_r.normal(0.0, 0.018, size=(128, 256)).astype(np.float32)
    # Leggero riflesso morbido da gomma stampata + grana finissima opaca
    sheen_r = 0.14 + 0.055 * np.exp(-((by / 127.0 - 0.62) / 0.24) ** 2)
    r_val = np.clip(sheen_r + pebble, 0.07, 0.28)
    rub_out = np.ones((128, 256, 4), dtype=np.float32)
    rub_out[:, :, 0] = r_val * 0.97
    rub_out[:, :, 1] = r_val * 1.00
    rub_out[:, :, 2] = r_val * 1.06
    paste_tile(atlas, "BUMPER_RUBBER", rub_out)

    # ------------------------------------------------------------------
    # 13. CHASSIS_METAL (tubi telaio antracite metallizzato spazzolato)
    # ------------------------------------------------------------------
    met_small = resize_rgba(exhaust_raw, 128, 256)
    m_lum = (0.299 * met_small[:, :, 0] + 0.587 * met_small[:, :, 1] + 0.114 * met_small[:, :, 2])
    cy, cx = np.mgrid[0:128, 0:256].astype(np.float32) / 127.0
    cyl_hi = 0.22 + 0.30 * np.exp(-((cy - 0.58) / 0.22) ** 2)
    cm = np.clip(m_lum * 0.36 + cyl_hi * 0.58, 0.14, 0.68)
    chassis_tile = np.ones((128, 256, 4), dtype=np.float32)
    chassis_tile[:, :, 0] = cm * 0.90
    chassis_tile[:, :, 1] = cm * 0.95
    chassis_tile[:, :, 2] = np.clip(cm * 1.07, 0.0, 1.0)
    paste_tile(atlas, "CHASSIS_METAL", chassis_tile)

    # ------------------------------------------------------------------
    # 14. TAILLIGHT (fanali posteriori rosso rubino vivo con sfaccettature e cornice)
    # ------------------------------------------------------------------
    ty, tx = np.mgrid[0:128, 0:128].astype(np.float32) / 127.0
    tl = np.ones((128, 128, 4), dtype=np.float32)
    dx_t = (tx - 0.5) * 2.0
    dy_t = (ty - 0.5) * 2.0
    dist_t = np.sqrt(dx_t ** 2 * 0.65 + dy_t ** 2 * 1.0)
    facets = 0.08 * (np.sin(tx * 42.0) * np.sin(ty * 42.0))
    glow = np.clip(1.0 - 0.48 * dist_t, 0.32, 1.0)
    hot = np.exp(-((dx_t ** 2 + (dy_t - 0.12) ** 2) / 0.22))
    tl[:, :, 0] = np.clip(0.98 * glow + 0.35 * hot + facets, 0.25, 1.0)
    tl[:, :, 1] = np.clip(0.08 * glow + 0.56 * hot + facets * 0.3, 0.02, 0.96)
    tl[:, :, 2] = np.clip(0.05 * glow + 0.20 * hot, 0.01, 0.65)
    border_t = (tx < 0.08) | (tx > 0.92) | (ty < 0.10) | (ty > 0.90)
    tl[border_t, :3] = [0.14, 0.15, 0.18]
    paste_tile(atlas, "TAILLIGHT", tl)

    # ------------------------------------------------------------------
    # 15. ROTOR_CHROME (disco freno forato / corona catena / cromo spazzolato)
    # ------------------------------------------------------------------
    ry, rx = np.mgrid[0:128, 0:128].astype(np.float32)
    rnx = (rx - 63.5) / 60.0
    rny = (ry - 63.5) / 60.0
    rr = np.sqrt(rnx * rnx + rny * rny)
    ra = np.arctan2(rny, rnx)
    rot = np.ones((128, 128, 4), dtype=np.float32)
    brushed = 0.72 + 0.20 * np.cos(2.0 * ra + 0.6) + 0.06 * np.sin(rr * 85.0)
    hole_r = np.abs(rr - 0.72) < 0.055
    hole_a = np.abs(np.sin(ra * 8.0)) < 0.22
    holes = hole_r & hole_a
    val_r = np.where(holes, 0.14, np.clip(brushed, 0.30, 0.98))
    center_r = rr < 0.36
    rot[:, :, 0] = np.where(center_r, 0.90, val_r * 0.97)
    rot[:, :, 1] = np.where(center_r, 0.64, val_r * 0.98)
    rot[:, :, 2] = np.where(center_r, 0.16, np.clip(val_r * 1.03, 0.0, 1.0))
    paste_tile(atlas, "ROTOR_CHROME", rot)

    # ------------------------------------------------------------------
    # 16. GLOVE (guanti pelle scura con nocche ambra racing)
    # ------------------------------------------------------------------
    glv = resize_rgba(seat_raw, 128, 128)
    gy2, gx2 = np.mgrid[0:128, 0:128].astype(np.float32) / 127.0
    glv[:, :, :3] = np.clip(glv[:, :, :3] * 0.92, 0.08, 0.42)
    knuckle = (gy2 > 0.54) & (gy2 < 0.70) & (gx2 > 0.18) & (gx2 < 0.82)
    glv[knuckle, :3] = [0.96, 0.58, 0.09]
    paste_tile(atlas, "GLOVE", glv)

    # ------------------------------------------------------------------
    # 17. RED_ACCENT (anodizzato rosso-arancio per filtro aria / pinza freno / candela)
    # ------------------------------------------------------------------
    ay, ax = np.mgrid[0:128, 0:64].astype(np.float32)
    ay /= 127.0
    ax /= 63.0
    ra_tile = np.ones((128, 64, 4), dtype=np.float32)
    hi = 0.24 * np.exp(-((ax - 0.38) / 0.18) ** 2)
    ribs = 0.05 * np.sin(ay * 45.0)
    ra_tile[:, :, 0] = np.clip(0.94 + hi + ribs, 0.0, 1.0)
    ra_tile[:, :, 1] = np.clip(0.24 + hi * 0.8 + ribs * 0.3, 0.0, 1.0)
    ra_tile[:, :, 2] = np.clip(0.06 + hi * 0.5, 0.0, 1.0)
    paste_tile(atlas, "RED_ACCENT", ra_tile)

    # ------------------------------------------------------------------
    # 18. EXHAUST_BORE (nero fuliggine profondo interno scarichi)
    # ------------------------------------------------------------------
    ey, ex = np.mgrid[0:128, 0:64].astype(np.float32)
    ey /= 127.0
    bore = np.ones((128, 64, 4), dtype=np.float32)
    bval = 0.025 + 0.04 * ey
    bore[:, :, 0] = bval * 1.1
    bore[:, :, 1] = bval * 1.0
    bore[:, :, 2] = bval * 0.95
    paste_tile(atlas, "EXHAUST_BORE", bore)

    img = bpy.data.images.new("AtlanteKart", width=ATLAS_SIZE, height=ATLAS_SIZE, alpha=False)
    img.colorspace_settings.name = 'sRGB'
    img.pixels.foreach_set(atlas.ravel())
    img.pack()
    return img, atlas


# ---------------------------------------------------------------------------
# Materiali (esattamente DUE: Vernice e Dettagli, stessa immagine 1024x1024)
# ---------------------------------------------------------------------------
def create_materials(atlas_img):
    def make_mat(name, metallic, roughness, coat=0.0):
        mat = bpy.data.materials.new(name=name)
        nt = mat.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = atlas_img
        tex.interpolation = 'Linear'
        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Roughness"].default_value = roughness
        if "Coat Weight" in bsdf.inputs and coat > 0.0:
            bsdf.inputs["Coat Weight"].default_value = coat
            bsdf.inputs["Coat Roughness"].default_value = 0.12
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
        return mat

    mat_vernice = make_mat("Vernice", metallic=0.04, roughness=0.22, coat=0.35)
    mat_dettagli = make_mat("Dettagli", metallic=0.14, roughness=0.42, coat=0.0)
    return mat_vernice, mat_dettagli


# ---------------------------------------------------------------------------
# Helper geometrici BMesh con UV pulite e normali coerenti
# ---------------------------------------------------------------------------
class MeshBuilder:
    def __init__(self, name, materials):
        self.name = name
        self.materials = materials
        self.bm = bmesh.new()
        self.uv_layer = self.bm.loops.layers.uv.new("UVMap")
        self.fixed_verts = set()

    def _add_face(self, verts, uvs, mat_idx, smooth=True):
        try:
            f = self.bm.faces.new(verts)
        except ValueError:
            return None
        f.material_index = mat_idx
        f.smooth = smooth
        for loop, uv in zip(f.loops, uvs):
            loop[self.uv_layer].uv = uv
        return f

    def add_loft(self, rings, mat_idx, tile_name, closed_u=True, cap_start=False, cap_end=False,
                 u_repeat=1.0, v_flip=False, mark_fixed=False, smooth=True):
        n_rings = len(rings)
        n_pts = len(rings[0])
        v_rings = []
        for r in rings:
            vr = [self.bm.verts.new(p) for p in r]
            if mark_fixed:
                for v in vr:
                    self.fixed_verts.add(v)
            v_rings.append(vr)

        centers = [sum((Vector(p) for p in r), Vector()) / n_pts for r in rings]
        dists = [0.0]
        for i in range(1, n_rings):
            dists.append(dists[-1] + (centers[i] - centers[i - 1]).length)
        total_len = max(dists[-1], 1e-5)
        v_coords = [d / total_len for d in dists]
        if v_flip:
            v_coords = [1.0 - vc for vc in v_coords]

        n_seg = n_pts if closed_u else (n_pts - 1)
        for i in range(n_rings - 1):
            v0, v1 = v_coords[i], v_coords[i + 1]
            for j in range(n_seg):
                jn = (j + 1) % n_pts
                u0 = (j / n_seg) * u_repeat
                u1 = ((j + 1) / n_seg) * u_repeat
                su0 = u0 % 1.0
                su1 = u1 % 1.0
                if su1 <= su0:
                    su1 = 1.0
                verts = [v_rings[i][j], v_rings[i][jn], v_rings[i + 1][jn], v_rings[i + 1][j]]
                uvs = [
                    tile_uv(tile_name, su0, v0),
                    tile_uv(tile_name, su1, v0),
                    tile_uv(tile_name, su1, v1),
                    tile_uv(tile_name, su0, v1),
                ]
                self._add_face(verts, uvs, mat_idx, smooth=smooth)

        if cap_start and closed_u:
            c_v = self.bm.verts.new(centers[0])
            if mark_fixed:
                self.fixed_verts.add(c_v)
            for j in range(n_pts):
                jn = (j + 1) % n_pts
                a0 = 2.0 * math.pi * j / n_pts
                a1 = 2.0 * math.pi * jn / n_pts
                uvs = [
                    tile_uv(tile_name, 0.5, 0.5),
                    tile_uv(tile_name, 0.5 + 0.45 * math.cos(a1), 0.5 + 0.45 * math.sin(a1)),
                    tile_uv(tile_name, 0.5 + 0.45 * math.cos(a0), 0.5 + 0.45 * math.sin(a0)),
                ]
                self._add_face([c_v, v_rings[0][jn], v_rings[0][j]], uvs, mat_idx, smooth=False)

        if cap_end and closed_u:
            c_v = self.bm.verts.new(centers[-1])
            if mark_fixed:
                self.fixed_verts.add(c_v)
            for j in range(n_pts):
                jn = (j + 1) % n_pts
                a0 = 2.0 * math.pi * j / n_pts
                a1 = 2.0 * math.pi * jn / n_pts
                uvs = [
                    tile_uv(tile_name, 0.5, 0.5),
                    tile_uv(tile_name, 0.5 + 0.45 * math.cos(a0), 0.5 + 0.45 * math.sin(a0)),
                    tile_uv(tile_name, 0.5 + 0.45 * math.cos(a1), 0.5 + 0.45 * math.sin(a1)),
                ]
                self._add_face([c_v, v_rings[-1][j], v_rings[-1][jn]], uvs, mat_idx, smooth=False)
        return v_rings

    def add_tube(self, path_pts, radii, n_seg, mat_idx, tile_name, cap_start=True, cap_end=True,
                 mark_fixed=False, v_flip=False):
        if isinstance(radii, (int, float)):
            radii = [float(radii)] * len(path_pts)
        pts = [Vector(p) for p in path_pts]
        rings = []
        prev_n = None
        for i, p in enumerate(pts):
            if i == 0:
                t = (pts[1] - pts[0]).normalized()
            elif i == len(pts) - 1:
                t = (pts[-1] - pts[-2]).normalized()
            else:
                t = (pts[i + 1] - pts[i - 1]).normalized()
            if prev_n is None:
                ref = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0))
                n = (ref - t * ref.dot(t)).normalized()
            else:
                n = prev_n - t * prev_n.dot(t)
                if n.length < 1e-5:
                    ref = Vector((1, 0, 0))
                    n = (ref - t * ref.dot(t)).normalized()
                else:
                    n.normalize()
            b = t.cross(n).normalized()
            prev_n = n
            r = radii[i]
            ring = []
            for j in range(n_seg):
                a = 2.0 * math.pi * j / n_seg
                ring.append(p + (n * math.cos(a) + b * math.sin(a)) * r)
            rings.append(ring)
        return self.add_loft(rings, mat_idx, tile_name, closed_u=True,
                             cap_start=cap_start, cap_end=cap_end,
                             mark_fixed=mark_fixed, v_flip=v_flip)

    def add_cylinder(self, p0, p1, r0, r1, n_seg, mat_idx, tile_name, cap_start=True, cap_end=True,
                     mark_fixed=False, v_flip=False):
        return self.add_tube([p0, p1], [r0, r1], n_seg, mat_idx, tile_name,
                             cap_start=cap_start, cap_end=cap_end,
                             mark_fixed=mark_fixed, v_flip=v_flip)

    def add_box(self, center, size, mat_idx, tile_name, rot_euler=(0, 0, 0), bevel=0.0,
                mark_fixed=False, smooth=False):
        cx, cy, cz = center
        sx, sy, sz = size
        hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
        rot = Euler(rot_euler, 'XYZ').to_matrix()
        ctr = Vector((cx, cy, cz))

        if bevel > 0.0:
            b = min(bevel, hx * 0.45, hy * 0.45, hz * 0.45)
            z_levels = [(-hz, 0.72), (-hz + b, 1.0), (hz - b, 1.0), (hz, 0.72)]
            ox, oy = hx - b, hy - b
            base_2d = [
                (ox, -hy), (hx, -oy), (hx, oy), (ox, hy),
                (-ox, hy), (-hx, oy), (-hx, -oy), (-ox, -hy),
            ]
            rings = []
            for zl, sc in z_levels:
                ring = []
                for px, py in base_2d:
                    sx_p = px * (1.0 if sc == 1.0 else (1.0 - (1.0 - sc) * b / max(hx, 1e-4)))
                    sy_p = py * (1.0 if sc == 1.0 else (1.0 - (1.0 - sc) * b / max(hy, 1e-4)))
                    pt = ctr + rot @ Vector((sx_p, sy_p, zl))
                    ring.append(pt)
                rings.append(ring)
            return self.add_loft(rings, mat_idx, tile_name, closed_u=True,
                                 cap_start=True, cap_end=True, mark_fixed=mark_fixed, smooth=True)
        else:
            corners = [
                Vector((-hx, -hy, -hz)), Vector((hx, -hy, -hz)),
                Vector((hx, hy, -hz)),   Vector((-hx, hy, -hz)),
                Vector((-hx, -hy, hz)),  Vector((hx, -hy, hz)),
                Vector((hx, hy, hz)),    Vector((-hx, hy, hz)),
            ]
            vs = [self.bm.verts.new(ctr + rot @ c) for c in corners]
            if mark_fixed:
                for v in vs:
                    self.fixed_verts.add(v)
            faces = [
                (0, 3, 2, 1), (4, 5, 6, 7),
                (0, 1, 5, 4), (2, 3, 7, 6),
                (1, 2, 6, 5), (3, 0, 4, 7),
            ]
            uv_q = [tile_uv(tile_name, 0, 0), tile_uv(tile_name, 1, 0),
                    tile_uv(tile_name, 1, 1), tile_uv(tile_name, 0, 1)]
            for idx in faces:
                self._add_face([vs[k] for k in idx], uv_q, mat_idx, smooth=smooth)
            return vs

    def add_ellipsoid(self, center, radii, seg_u, seg_v, mat_idx, tile_name,
                      rot_euler=(0, 0, 0), z_clamp_min=-1.0, z_clamp_max=1.0, mark_fixed=False):
        ctr = Vector(center)
        rx, ry, rz = radii
        rot = Euler(rot_euler, 'XYZ').to_matrix()
        v_rings = []
        t0 = math.asin(max(-0.999, min(0.999, z_clamp_min)))
        t1 = math.asin(max(-0.999, min(0.999, z_clamp_max)))
        for iv in range(seg_v + 1):
            fv = iv / seg_v
            phi = t0 + (t1 - t0) * fv
            cp, sp = math.cos(phi), math.sin(phi)
            ring = []
            for iu in range(seg_u):
                theta = 2.0 * math.pi * iu / seg_u
                p = Vector((rx * cp * math.cos(theta), ry * cp * math.sin(theta), rz * sp))
                v = self.bm.verts.new(ctr + rot @ p)
                if mark_fixed:
                    self.fixed_verts.add(v)
                ring.append(v)
            v_rings.append(ring)

        for iv in range(seg_v):
            vf0 = iv / seg_v
            vf1 = (iv + 1) / seg_v
            for iu in range(seg_u):
                iun = (iu + 1) % seg_u
                uf0 = iu / seg_u
                uf1 = (iu + 1) / seg_u
                verts = [v_rings[iv][iu], v_rings[iv][iun], v_rings[iv + 1][iun], v_rings[iv + 1][iu]]
                uvs = [
                    tile_uv(tile_name, uf0, vf0),
                    tile_uv(tile_name, uf1, vf0),
                    tile_uv(tile_name, uf1, vf1),
                    tile_uv(tile_name, uf0, vf1),
                ]
                self._add_face(verts, uvs, mat_idx, smooth=True)
        if z_clamp_min > -0.999:
            c0 = self.bm.verts.new(ctr + rot @ Vector((0, 0, rz * z_clamp_min)))
            if mark_fixed:
                self.fixed_verts.add(c0)
            for iu in range(seg_u):
                iun = (iu + 1) % seg_u
                uvs = [tile_uv(tile_name, 0.5, 0.05)] * 3
                self._add_face([c0, v_rings[0][iun], v_rings[0][iu]], uvs, mat_idx, smooth=True)
        if z_clamp_max < 0.999:
            c1 = self.bm.verts.new(ctr + rot @ Vector((0, 0, rz * z_clamp_max)))
            if mark_fixed:
                self.fixed_verts.add(c1)
            for iu in range(seg_u):
                iun = (iu + 1) % seg_u
                uvs = [tile_uv(tile_name, 0.5, 0.95)] * 3
                self._add_face([c1, v_rings[-1][iu], v_rings[-1][iun]], uvs, mat_idx, smooth=True)
        return v_rings

    def finalize(self, sharp_angle_deg=42.0):
        bmesh.ops.remove_doubles(self.bm, verts=self.bm.verts[:], dist=1e-5)
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces[:])

        thresh = math.radians(sharp_angle_deg)
        for e in self.bm.edges:
            if len(e.link_faces) == 2:
                ang = e.calc_face_angle(0.0)
                if ang > thresh or (e.link_faces[0].material_index != e.link_faces[1].material_index):
                    e.smooth = False
                else:
                    e.smooth = True
            else:
                e.smooth = False

        self.bm.verts.ensure_lookup_table()
        fixed_indices = {v.index for v in self.bm.verts if v in self.fixed_verts}

        me = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(me)
        self.bm.free()
        for m in self.materials:
            me.materials.append(m)
        me.update()

        obj = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(obj)
        obj.location = (0.0, 0.0, 0.0)
        obj.rotation_euler = (0.0, 0.0, 0.0)
        obj.scale = (1.0, 1.0, 1.0)
        return obj, fixed_indices


# ---------------------------------------------------------------------------
# 1. COSTRUZIONE SCOCCA (budget <= 4500 tri, shape key muso_stretto)
# ---------------------------------------------------------------------------
def hood_surface_profile(y_val):
    """
    Profilo paffuto e compatto del muso/cofano da Y = -0.18 (plancia) a Y = -1.215 (punta).
    Restituisce (half_w, z_bottom, z_top, crown_bulge).
    """
    t = max(0.0, min(1.0, (-y_val - 0.18) / 1.035))
    half_w = 0.435 * (1.0 - 0.10 * t - 0.48 * (t ** 2.15))
    if t > 0.90:
        k = (t - 0.90) / 0.10
        half_w *= max(0.28, math.cos(k * math.pi * 0.42))
    z_bot = 0.165 + 0.045 * (t ** 1.7)
    z_top = 0.545 - 0.185 * (t ** 1.32) - 0.095 * (t ** 3.0)
    crown = 0.058 * (1.0 - 0.52 * t)
    return half_w, z_bot, z_top, crown


def build_scocca(mat_vernice, mat_dettagli):
    M_VER = 0
    M_DET = 1
    mb = MeshBuilder("Scocca", [mat_vernice, mat_dettagli])

    # ------------------------------------------------------------------
    # A. MUSO E COFANO GONFIO (Vernice) — Y da -0.18 a -1.225 (curvo, ZERO tagli netti!)
    # ------------------------------------------------------------------
    y_stations = [-0.18, -0.25, -0.35, -0.48, -0.62, -0.76, -0.90, -1.03, -1.14, -1.205, -1.225]
    nose_rings = []
    for idx, y in enumerate(y_stations):
        hw, zb, zt, cr = hood_surface_profile(y)
        zc = 0.5 * (zb + zt)
        hz = 0.5 * (zt - zb)
        ring = []
        n_sec = 14
        for j in range(n_sec):
            a = -0.5 * math.pi + 2.0 * math.pi * j / n_sec
            ca, sa = math.cos(a), math.sin(a)
            sx = math.copysign(abs(ca) ** 0.76, ca)
            sz = math.copysign(abs(sa) ** 0.78, sa)
            px = hw * sx
            pz = zc + hz * sz
            if sa > 0:
                pz += cr * (sa ** 1.35) * (1.0 - 0.35 * abs(sx))
            # Smussa il bordo posteriore della plancia (idx == 0) leggermente verso il basso/interno
            if idx == 0 and sa > 0.2:
                pz -= 0.025 * sa
            ring.append(Vector((px, y, pz)))
        nose_rings.append(ring)
    mb.add_loft(nose_rings, M_VER, "VERNICE", closed_u=True, cap_start=True, cap_end=True)

    # ------------------------------------------------------------------
    # B. STRISCIA CREMA SUL COFANO (Dettagli -> STRIPE), liscia fino alla punta del muso
    # ------------------------------------------------------------------
    stripe_ys = [-0.21, -0.25, -0.35, -0.48, -0.62, -0.76, -0.90, -1.03, -1.14, -1.210]
    stripe_rings = []
    for y in stripe_ys:
        hw, zb, zt, cr = hood_surface_profile(y)
        t = max(0.0, min(1.0, (-y - 0.18) / 1.035))
        sw = 0.098 * (1.0 - 0.26 * t)
        z_mid = zt + cr + 0.005
        sx_edge = min(0.9, sw / max(hw, 0.05))
        z_edge = zt + cr * (1.0 - 0.35 * sx_edge) * 0.94 + 0.004
        z_skirt = z_edge - 0.008
        ring = [
            Vector((-sw - 0.006, y, z_skirt)),
            Vector((-sw, y, z_edge)),
            Vector((0.0, y, z_mid)),
            Vector((sw, y, z_edge)),
            Vector((sw + 0.006, y, z_skirt)),
        ]
        stripe_rings.append(ring)
    mb.add_loft(stripe_rings, M_DET, "STRIPE", closed_u=False, cap_start=False, cap_end=False)

    # ------------------------------------------------------------------
    # C. PARAURTI ANTERIORE CHUNKY AVVOLGENTE (arriva esattamente a Y = -1.250!)
    # ------------------------------------------------------------------
    fb_path = [
        Vector((-0.38, -0.98, 0.205)),
        Vector((-0.39, -1.09, 0.205)),
        Vector((-0.31, -1.185, 0.208)),
        Vector((-0.16, -1.212, 0.210)),
        Vector(( 0.00, -1.216, 0.212)),
        Vector(( 0.16, -1.212, 0.210)),
        Vector(( 0.31, -1.185, 0.208)),
        Vector(( 0.39, -1.09, 0.205)),
        Vector(( 0.38, -0.98, 0.205)),
    ]
    mb.add_tube(fb_path, 0.034, 8, M_DET, "BUMPER_RUBBER", cap_start=True, cap_end=True)
    # Robuste staffe di collegamento paraurti anteriore integrate sotto il muso
    for side in (-1.0, 1.0):
        mb.add_cylinder((side * 0.22, -1.02, 0.205), (side * 0.22, -1.205, 0.208),
                        0.024, 0.022, 6, M_DET, "CHASSIS_METAL")

    # ------------------------------------------------------------------
    # D. PIANALE, TELAIO TUBOLARE E SPONDE ABITACOLO CONTINUE (ZERO spazi vuoti di lato!)
    # ------------------------------------------------------------------
    mb.add_box((0.0, 0.22, 0.175), (0.68, 1.06, 0.068), M_DET, "CHASSIS_METAL", bevel=0.015)
    mb.add_box((0.0, -0.05, 0.214), (0.50, 0.34, 0.014), M_DET, "BUMPER_RUBBER")

    # Sponde laterali abitacolo (Vernice) che uniscono in modo fluido plancia (-0.25) -> fianchetti posteriori (+0.32)!
    for side in (-1.0, 1.0):
        sill_ys = [-0.24, 0.03, 0.30]
        sill_rings = []
        for idx, y in enumerate(sill_ys):
            z_top_s = [0.43, 0.385, 0.46][idx]
            z_bot_s = 0.17
            x_in = side * 0.25
            x_out = side * 0.405
            xc = 0.5 * (x_in + x_out)
            rx = abs(x_out - x_in) * 0.5
            zc = 0.5 * (z_bot_s + z_top_s)
            rz = 0.5 * (z_top_s - z_bot_s)
            ring = []
            for j in range(8):
                a = 2.0 * math.pi * j / 8
                ca, sa = math.cos(a), math.sin(a)
                sx = math.copysign(abs(ca) ** 0.75, ca)
                sz = math.copysign(abs(sa) ** 0.75, sa)
                ring.append(Vector((xc + rx * sx, y, zc + rz * sz)))
            sill_rings.append(ring)
        mb.add_loft(sill_rings, M_VER, "VERNICE", closed_u=True, cap_start=True, cap_end=True)

        # Tubo telaio inferiore laterale fino al paraurti posteriore
        rail = [
            Vector((side * 0.34, -0.24, 0.185)),
            Vector((side * 0.35,  0.14, 0.185)),
            Vector((side * 0.35,  0.50, 0.195)),
            Vector((side * 0.34,  0.76, 0.220)),
            Vector((side * 0.33,  0.96, 0.232)),
        ]
        mb.add_tube(rail, 0.023, 6, M_DET, "CHASSIS_METAL", cap_start=True, cap_end=True)

    # ------------------------------------------------------------------
    # E. FIANCATE / SIDEPODS GONFIE CARTOON (Vernice + fascia paracolpi + presa d'aria)
    #    Y in [-0.25, +0.30], |X| <= 0.54 (rigorosamente <= 0.55!)
    # ------------------------------------------------------------------
    for side in (-1.0, 1.0):
        pod_ys = [-0.25, -0.17, -0.03, 0.13, 0.24, 0.30]
        pod_rings = []
        for idx, y in enumerate(pod_ys):
            t_end = [0.74, 0.96, 1.00, 1.00, 0.95, 0.74][idx]
            x_in = side * 0.31
            x_out = side * (0.31 + 0.228 * t_end)  # max 0.538 <= 0.55
            xc = 0.5 * (x_in + x_out)
            rx = abs(x_out - x_in) * 0.5
            zc = 0.275 + (0.015 if idx >= 3 else 0.0)
            rz = 0.112 * (0.82 + 0.18 * t_end)
            ring = []
            for j in range(10):
                a = 2.0 * math.pi * j / 10
                ca, sa = math.cos(a), math.sin(a)
                sx = math.copysign(abs(ca) ** 0.72, ca)
                sz = math.copysign(abs(sa) ** 0.75, sa)
                ring.append(Vector((xc + rx * sx, y, zc + rz * sz)))
            pod_rings.append(ring)
        mb.add_loft(pod_rings, M_VER, "VERNICE", closed_u=True, cap_start=True, cap_end=True)

        # Fascia paracolpi gommata liscia lungo il fianco (|X| <= 0.545)
        mb.add_box((side * 0.532, 0.025, 0.268), (0.024, 0.42, 0.044), M_DET, "BUMPER_RUBBER", bevel=0.008)
        # Bocca presa d'aria anteriore della fiancata
        mb.add_box((side * 0.435, -0.242, 0.275), (0.115, 0.030, 0.105), M_DET, "BUMPER_RUBBER", bevel=0.008)

    # ------------------------------------------------------------------
    # F. CARROZZERIA POSTERIORE / CODONE + FIANCHETTI + ALETTONE + FANALI (HERO RETRO!)
    #    Y da +0.24 a +0.89, |X| <= 0.445 (rigorosamente <= 0.46!)
    # ------------------------------------------------------------------
    for side in (-1.0, 1.0):
        haunch_ys = [0.24, 0.38, 0.56, 0.74, 0.85, 0.89]
        h_rings = []
        for idx, y in enumerate(haunch_ys):
            w_scale = [0.88, 1.00, 1.00, 0.96, 0.88, 0.72][idx]
            z_lift = [0.00, 0.02, 0.045, 0.065, 0.072, 0.055][idx]
            x_in = side * 0.200
            x_out = side * (0.200 + 0.240 * w_scale)  # max 0.440 <= 0.46
            xc = 0.5 * (x_in + x_out)
            rx = abs(x_out - x_in) * 0.5
            zc = 0.390 + z_lift
            rz = 0.135 * (0.86 + 0.14 * w_scale)
            ring = []
            for j in range(10):
                a = 2.0 * math.pi * j / 10
                ca, sa = math.cos(a), math.sin(a)
                sx = math.copysign(abs(ca) ** 0.72, ca)
                sz = math.copysign(abs(sa) ** 0.75, sa)
                ring.append(Vector((xc + rx * sx, y, zc + rz * sz)))
            h_rings.append(ring)
        mb.add_loft(h_rings, M_VER, "VERNICE", closed_u=True, cap_start=True, cap_end=True)

        # FANALI POSTERIORI ROSSO RUBINO ben esposti e visibili SOPRA/LATO rispetto agli scarichi!
        mb.add_box((side * 0.345, 0.885, 0.495), (0.140, 0.038, 0.078), M_DET, "TAILLIGHT", bevel=0.010)
        # Sfogo aria laterale sul fianchetto posteriore
        mb.add_box((side * 0.438, 0.60, 0.435), (0.022, 0.16, 0.062), M_DET, "BUMPER_RUBBER", bevel=0.006)

    # Paratia posteriore tra sedile e vano motore (Vernice)
    mb.add_box((0.0, 0.38, 0.415), (0.64, 0.12, 0.22), M_VER, "VERNICE", bevel=0.028)
    # Diffusore / estrattore inferiore scuro sotto il motore (lascia intravedere disco freno e corona!)
    mb.add_box((0.0, 0.83, 0.285), (0.48, 0.085, 0.075), M_DET, "BUMPER_RUBBER", bevel=0.014)

    # ALETTONE POSTERIORE SCOLPITO E TONDEGGIANTE (Vernice + montanti metallo)
    # Leggermente piu' alto (Z = 0.675) e profilo morbido a goccia cosi' incornicia bene il motore!
    wing_xs = [-0.405, -0.22, 0.0, 0.22, 0.405]
    wing_rings = []
    for wx in wing_xs:
        arch_z = 0.016 * (1.0 - (wx / 0.405) ** 2)  # leggero arco sportivo al centro
        ring = [
            Vector((wx, 0.775, 0.658 + arch_z)),
            Vector((wx, 0.835, 0.692 + arch_z)),
            Vector((wx, 0.915, 0.706 + arch_z)),
            Vector((wx, 0.930, 0.684 + arch_z)),
            Vector((wx, 0.855, 0.652 + arch_z)),
            Vector((wx, 0.785, 0.638 + arch_z)),
        ]
        wing_rings.append(ring)
    mb.add_loft(wing_rings, M_VER, "VERNICE", closed_u=True, cap_start=True, cap_end=True)

    for side in (-1.0, 1.0):
        # Endplates bombate ai lati dell'alettone
        mb.add_box((side * 0.405, 0.845, 0.662), (0.030, 0.195, 0.125), M_VER, "VERNICE",
                   rot_euler=(math.radians(8), 0, 0), bevel=0.010)
        # Montanti robusti dall'alettone ai fianchetti
        mb.add_box((side * 0.315, 0.810, 0.585), (0.030, 0.080, 0.145), M_DET, "CHASSIS_METAL",
                   rot_euler=(math.radians(-10), 0, 0))

    # Paraurti posteriore tubolare spesso e morbido in gomma antracite
    rb_path = [
        Vector((-0.42, 0.84, 0.232)),
        Vector((-0.43, 0.955, 0.232)),
        Vector((-0.34, 1.015, 0.232)),
        Vector(( 0.00, 1.025, 0.232)),
        Vector(( 0.34, 1.015, 0.232)),
        Vector(( 0.43, 0.955, 0.232)),
        Vector(( 0.42, 0.84, 0.232)),
    ]
    mb.add_tube(rb_path, 0.032, 8, M_DET, "BUMPER_RUBBER", cap_start=True, cap_end=True)

    # ------------------------------------------------------------------
    # G. MOTORE POSTERIORE A VISTA CON ALETTE, TESTATA BILANCIATA, FILTRO & CANDELA (HERO RETRO!)
    # ------------------------------------------------------------------
    mb.add_box((0.0, 0.62, 0.330), (0.34, 0.30, 0.15), M_DET, "CHASSIS_METAL", bevel=0.022)
    # Blocco cilindri alettato inclinato all'indietro (texture motore_alette.png!)
    mb.add_box((0.0, 0.65, 0.475), (0.29, 0.24, 0.21), M_DET, "ENGINE",
               rot_euler=(math.radians(15), 0, 0), bevel=0.020)
    # Testata bialbero lavorata con coperchi valvole cromati + pipetta candela rossa!
    mb.add_box((0.0, 0.68, 0.585), (0.25, 0.19, 0.056), M_DET, "ROTOR_CHROME",
               rot_euler=(math.radians(15), 0, 0), bevel=0.015)
    for side in (-1.0, 1.0):
        mb.add_cylinder((side * 0.068, 0.62, 0.610), (side * 0.068, 0.74, 0.582),
                        0.032, 0.032, 8, M_DET, "EXHAUST")
    mb.add_cylinder((0.0, 0.695, 0.605), (0.0, 0.715, 0.655), 0.025, 0.018, 8, M_DET, "RED_ACCENT")

    # Filtro aria sportivo conico rosso/cromo sul lato destro del motore
    mb.add_cylinder((0.12, 0.55, 0.49), (0.20, 0.53, 0.585), 0.034, 0.060, 10, M_DET, "RED_ACCENT")
    mb.add_cylinder((0.20, 0.53, 0.585), (0.215, 0.525, 0.602), 0.060, 0.048, 10, M_DET, "ROTOR_CHROME")
    # Vaschetta recupero olio cromata sul lato sinistro
    mb.add_cylinder((-0.16, 0.55, 0.43), (-0.16, 0.55, 0.575), 0.044, 0.044, 10, M_DET, "EXHAUST")

    # ------------------------------------------------------------------
    # H. DOPPI SCARICHI GROSSI RIALZATI TEMPRATI + ANELLO CROMATO LUCIDO (HERO RETRO!)
    #    Calibrati per arrivare ESATTAMENTE a Y = +1.200 (GLB Z = -1.200)!
    # ------------------------------------------------------------------
    for side in (-1.0, 1.0):
        hdr_pts = [
            Vector((side * 0.11, 0.64, 0.45)),
            Vector((side * 0.175, 0.73, 0.405)),
            Vector((side * 0.215, 0.83, 0.382)),
            Vector((side * 0.225, 0.89, 0.395)),
        ]
        mb.add_tube(hdr_pts, [0.030, 0.032, 0.035, 0.040], 8, M_DET, "EXHAUST", cap_start=True, cap_end=False)

        # Terminale megafono svasato (inclinato verso l'alto-indietro, estremo esatto <= +1.200!)
        muf_pts = [
            Vector((side * 0.225, 0.885, 0.395)),
            Vector((side * 0.235, 0.975, 0.422)),
            Vector((side * 0.245, 1.080, 0.456)),
            Vector((side * 0.252, 1.158, 0.483)),
        ]
        muf_rad = [0.046, 0.070, 0.080, 0.085]
        mb.add_tube(muf_pts, muf_rad, 12, M_DET, "EXHAUST", cap_start=True, cap_end=False)

        # Anello cromato lucido + foro nero profondo costruiti con base ortogonale fissa (ZERO torsioni!)
        p_rim = Vector((side * 0.252, 1.158, 0.483))
        p_dir = (p_rim - Vector((side * 0.245, 1.080, 0.456))).normalized()
        n_ax = (Vector((0, 0, 1)) - p_dir * p_dir.z).normalized()
        b_ax = p_dir.cross(n_ax).normalized()

        def exh_ring(center, radius, n_s=12):
            return [center + (n_ax * math.cos(2.0 * math.pi * k / n_s) +
                              b_ax * math.sin(2.0 * math.pi * k / n_s)) * radius for k in range(n_s)]

        p_lip_out = p_rim + p_dir * 0.014   # Y estremo compreso raggio ≈ 1.198 <= 1.200!
        p_lip_in = p_lip_out - p_dir * 0.010
        p_deep = p_lip_in - p_dir * 0.115

        # Labbro cromato luminoso ben visibile da dietro (fascia argento puro di EXHAUST!)
        chrome_rings = [
            exh_ring(p_rim, 0.085),
            exh_ring(p_lip_out, 0.088),
            exh_ring(p_lip_out, 0.068),
            exh_ring(p_lip_in, 0.065),
        ]
        # Mappa su fascia centrale argento-cromo spazzolato del tile EXHAUST (u in [0.22..0.55])
        v_cr = [[mb.bm.verts.new(p) for p in r] for r in chrome_rings]
        for ci in range(len(v_cr) - 1):
            for cj in range(12):
                cjn = (cj + 1) % 12
                verts = [v_cr[ci][cj], v_cr[ci][cjn], v_cr[ci + 1][cjn], v_cr[ci + 1][cj]]
                v0_c = 0.25 + 0.50 * (cj / 12.0)
                v1_c = 0.25 + 0.50 * ((cj + 1) / 12.0)
                uvs = [
                    tile_uv("EXHAUST", 0.32, v0_c),
                    tile_uv("EXHAUST", 0.32, v1_c),
                    tile_uv("EXHAUST", 0.48, v1_c),
                    tile_uv("EXHAUST", 0.48, v0_c),
                ]
                mb._add_face(verts, uvs, M_DET, smooth=True)

        # Cavita' interna nero fuliggine profonda e cava
        bore_rings = [
            exh_ring(p_lip_in, 0.065),
            exh_ring(p_deep, 0.042),
        ]
        mb.add_loft(bore_rings, M_DET, "EXHAUST_BORE", closed_u=True, cap_start=False, cap_end=True)

        # Staffa metallica di fissaggio scarico al telaio
        mb.add_cylinder((side * 0.245, 0.95, 0.415), (side * 0.33, 0.92, 0.255),
                        0.014, 0.014, 6, M_DET, "CHASSIS_METAL")

    # ------------------------------------------------------------------
    # I. SEDILE AVVOLGENTE IN PELLE CUCITA (Dettagli -> SEAT)
    # ------------------------------------------------------------------
    mb.add_box((0.0, 0.13, 0.245), (0.44, 0.40, 0.085), M_DET, "SEAT", bevel=0.028)
    seat_rings = []
    seat_z_pts = [
        (0.24, 0.30, 0.235),
        (0.38, 0.34, 0.245),
        (0.53, 0.37, 0.225),
        (0.66, 0.39, 0.180),
    ]
    for sz, sy, shw in seat_z_pts:
        ring = [
            Vector((-shw, sy - 0.11, sz)),
            Vector((-shw * 0.85, sy - 0.02, sz)),
            Vector((0.0, sy, sz)),
            Vector((shw * 0.85, sy - 0.02, sz)),
            Vector((shw, sy - 0.11, sz)),
            Vector((shw + 0.036, sy - 0.08, sz)),
            Vector((shw * 0.92, sy + 0.04, sz)),
            Vector((0.0, sy + 0.06, sz)),
            Vector((-shw * 0.92, sy + 0.04, sz)),
            Vector((-shw - 0.036, sy - 0.08, sz)),
        ]
        seat_rings.append(ring)
    mb.add_loft(seat_rings, M_DET, "SEAT", closed_u=True, cap_start=True, cap_end=True)

    # ------------------------------------------------------------------
    # J. PIANTONE E VOLANTE SPORTIVO (dietro Y = -0.25)
    # ------------------------------------------------------------------
    mb.add_cylinder((0.0, -0.34, 0.44), (0.0, -0.145, 0.650), 0.024, 0.020, 8,
                    M_DET, "CHASSIS_METAL", mark_fixed=True)
    sw_ctr = Vector((0.0, -0.140, 0.655))
    sw_tilt = math.radians(42.0)
    sw_rot = Euler((sw_tilt, 0.0, 0.0), 'XYZ').to_matrix()
    mb.add_cylinder(sw_ctr + sw_rot @ Vector((0, -0.022, 0)),
                    sw_ctr + sw_rot @ Vector((0,  0.024, 0)),
                    0.040, 0.036, 8, M_DET, "RED_ACCENT", mark_fixed=True)
    sw_r = 0.142
    sw_tr = 0.022
    torus_rings = []
    n_maj, n_min = 14, 6
    for i in range(n_maj + 1):
        a = 2.0 * math.pi * (i % n_maj) / n_maj
        ca, sa = math.cos(a), math.sin(a)
        c_local = Vector((sw_r * ca, 0.0, sw_r * sa))
        rad_dir = Vector((ca, 0.0, sa))
        ax_dir = Vector((0.0, 1.0, 0.0))
        ring = []
        for j in range(n_min):
            b = 2.0 * math.pi * j / n_min
            pt_l = c_local + (rad_dir * math.cos(b) + ax_dir * math.sin(b)) * sw_tr
            ring.append(sw_ctr + sw_rot @ pt_l)
        torus_rings.append(ring)
    mb.add_loft(torus_rings, M_DET, "BUMPER_RUBBER", closed_u=True, cap_start=False, cap_end=False, mark_fixed=True)
    for sp_ang in (math.radians(-20), math.radians(200), math.radians(-90)):
        p_out = sw_ctr + sw_rot @ Vector((sw_r * 0.92 * math.cos(sp_ang), 0.0, sw_r * 0.92 * math.sin(sp_ang)))
        mb.add_cylinder(sw_ctr, p_out, 0.015, 0.012, 6, M_DET, "ROTOR_CHROME", mark_fixed=True)

    # ------------------------------------------------------------------
    # K. ASSALE POSTERIORE (Y = +0.70, Z = 0.30) + DISCO FRENO + CORONA CATENA
    # ------------------------------------------------------------------
    mb.add_cylinder((-0.62, 0.70, 0.30), (0.62, 0.70, 0.30), 0.027, 0.027, 8, M_DET, "ROTOR_CHROME")
    for side in (-1.0, 1.0):
        mb.add_box((side * 0.36, 0.70, 0.275), (0.06, 0.088, 0.088), M_DET, "CHASSIS_METAL", bevel=0.010)
        mb.add_cylinder((side * 0.56, 0.70, 0.30), (side * 0.62, 0.70, 0.30), 0.056, 0.052, 8, M_DET, "CHASSIS_METAL")
    # Disco freno ventilato + pinza rosso-arancio ben visibile dietro!
    mb.add_cylinder((-0.255, 0.70, 0.30), (-0.230, 0.70, 0.30), 0.132, 0.132, 14, M_DET, "ROTOR_CHROME")
    mb.add_box((-0.242, 0.79, 0.34), (0.052, 0.072, 0.072), M_DET, "RED_ACCENT", bevel=0.010)
    # Corona catena + carter catena
    mb.add_cylinder((0.230, 0.70, 0.30), (0.255, 0.70, 0.30), 0.122, 0.122, 14, M_DET, "ROTOR_CHROME")
    mb.add_box((0.242, 0.62, 0.31), (0.036, 0.22, 0.062), M_DET, "CHASSIS_METAL", bevel=0.008)

    # ------------------------------------------------------------------
    # L. ASSALE ANTERIORE (Y = -0.76, Z = 0.30) + FUSELLI & COLLARI (mark_fixed=True!)
    # ------------------------------------------------------------------
    mb.add_cylinder((-0.62, -0.76, 0.30), (0.62, -0.76, 0.30), 0.025, 0.025, 8,
                    M_DET, "ROTOR_CHROME", mark_fixed=True)
    mb.add_cylinder((-0.52, -0.68, 0.285), (0.52, -0.68, 0.285), 0.014, 0.014, 6,
                    M_DET, "CHASSIS_METAL", mark_fixed=True)
    for side in (-1.0, 1.0):
        # Fusello verticale + mozzo anteriore + cuffia/collare meccanico lato scocca
        mb.add_cylinder((side * 0.56, -0.76, 0.24), (side * 0.56, -0.76, 0.36),
                        0.028, 0.028, 8, M_DET, "CHASSIS_METAL", mark_fixed=True)
        mb.add_cylinder((side * 0.56, -0.76, 0.30), (side * 0.62, -0.76, 0.30),
                        0.052, 0.048, 8, M_DET, "CHASSIS_METAL", mark_fixed=True)
        mb.add_cylinder((side * 0.44, -0.76, 0.30), (side * 0.16, -0.60, 0.23),
                        0.019, 0.019, 6, M_DET, "CHASSIS_METAL", mark_fixed=True)
        mb.add_cylinder((side * 0.35, -0.76, 0.30), (side * 0.42, -0.76, 0.30),
                        0.044, 0.036, 8, M_DET, "BUMPER_RUBBER", mark_fixed=True)

    obj, fixed_indices = mb.finalize(sharp_angle_deg=44.0)

    # ------------------------------------------------------------------
    # M. SHAPE KEY "muso_stretto"
    #    Oltre GLB Z = +0.25 (Blender Y < -0.25):
    #    - stringe progressivamente fino al 50% della larghezza in punta (Y = -1.25)
    #    - allunga di +0.14 in avanti (-0.14 in Blender Y)
    #    Dietro GLB Z = +0.25 (Blender Y >= -0.25): ZERO cambiamenti!
    # ------------------------------------------------------------------
    obj.shape_key_add(name="Basis", from_mix=False)
    sk = obj.shape_key_add(name="muso_stretto", from_mix=False)
    sk.value = 0.0

    y_split = -0.25
    y_tip = -1.25
    span = y_split - y_tip  # 1.00 m
    for idx, v in enumerate(obj.data.vertices):
        co = v.co.copy()
        if idx not in fixed_indices and co.y < y_split:
            t = max(0.0, min(1.0, (y_split - co.y) / span))
            t_smooth = t * t * (3.0 - 2.0 * t) * 0.35 + t * 0.65
            co.x = co.x * (1.0 - 0.50 * t_smooth)
            co.y = co.y - 0.14 * t
        sk.data[idx].co = co

    return obj


# ---------------------------------------------------------------------------
# 2. COSTRUZIONE PILOTA (budget <= 2000 tri, proporzioni cartoon compatte e morbide)
# ---------------------------------------------------------------------------
def build_pilota(mat_vernice, mat_dettagli):
    M_VER = 0
    M_DET = 1
    mb = MeshBuilder("Pilota", [mat_vernice, mat_dettagli])

    # ------------------------------------------------------------------
    # A. BUSTO ROBUSTO E COMPATTO IN TUTA BLU COBALTO CUCITA (incassato bene nel sedile!)
    # ------------------------------------------------------------------
    torso_levels = [
        # (z, y_center, rx, ry)
        (0.26, 0.14, 0.195, 0.145),
        (0.35, 0.16, 0.215, 0.155),
        (0.47, 0.15, 0.228, 0.160),
        (0.59, 0.13, 0.238, 0.158),
        (0.70, 0.105, 0.232, 0.146),
        (0.76, 0.095, 0.178, 0.125),
        (0.80, 0.092, 0.120, 0.108),
    ]
    torso_rings = []
    for z, yc, rx, ry in torso_levels:
        ring = []
        for j in range(14):
            a = 2.0 * math.pi * j / 14
            ca, sa = math.cos(a), math.sin(a)
            sx = math.copysign(abs(ca) ** 0.80, ca)
            sy = math.copysign(abs(sa) ** 0.82, sa)
            ring.append(Vector((rx * sx, yc + ry * sy, z)))
        torso_rings.append(ring)
    mb.add_loft(torso_rings, M_DET, "SUIT", closed_u=True, cap_start=True, cap_end=True)

    # Colletto imbottito corto e compatto (nessun "collo lungo" robotico!)
    mb.add_cylinder((0.0, 0.090, 0.765), (0.0, 0.090, 0.825), 0.132, 0.124, 12, M_DET, "BUMPER_RUBBER")

    # ------------------------------------------------------------------
    # B. BRACCIA MORBIDE PIEGATE VERSO IL VOLANTE + GUANTI SULLA CORONA
    # ------------------------------------------------------------------
    sw_ctr = Vector((0.0, -0.140, 0.655))
    sw_rot = Euler((math.radians(42.0), 0.0, 0.0), 'XYZ').to_matrix()
    for side in (-1.0, 1.0):
        grip = sw_ctr + sw_rot @ Vector((side * 0.142, 0.005, 0.010))
        arm_pts = [
            Vector((side * 0.205,  0.105, 0.695)),  # spalla ben fusa col busto
            Vector((side * 0.252,  0.042, 0.655)),  # braccio
            Vector((side * 0.250, -0.025, 0.628)),  # gomito
            Vector((side * 0.208, -0.085, 0.642)),  # avambraccio
            Vector((side * 0.165, -0.122, 0.654)),  # polso
        ]
        arm_rad = [0.070, 0.060, 0.054, 0.047, 0.039]
        mb.add_tube(arm_pts, arm_rad, 8, M_DET, "SUIT", cap_start=True, cap_end=True)

        # Guanto imbottito che stringe la corona del volante
        mb.add_ellipsoid(grip, (0.048, 0.054, 0.048), 10, 6, M_DET, "GLOVE")

    # ------------------------------------------------------------------
    # C. CASCO GRANDE TONDEGGIANTE DA GIOCATTOLO (ben incassato sulle spalle!)
    #    Calotta avorio lucido + visiera avvolgente + cresta Vernice (cima ~1.42!)
    # ------------------------------------------------------------------
    h_ctr = Vector((0.0, 0.088, 1.052))
    h_rx, h_ry, h_rz = 0.282, 0.298, 0.278
    seg_u, seg_v = 18, 10
    h_rings = []
    for iv in range(seg_v + 1):
        fv = iv / seg_v
        phi = math.radians(-58.0 + 146.0 * fv)
        cp, sp = math.cos(phi), math.sin(phi)
        ring = []
        for iu in range(seg_u):
            theta = 2.0 * math.pi * iu / seg_u
            ct, st = math.cos(theta), math.sin(theta)
            ry_mod = h_ry * (1.04 if st > 0 else 0.98)
            rx_mod = h_rx * (1.0 - 0.05 * max(0.0, -sp))
            px = h_ctr.x + rx_mod * cp * ct
            py = h_ctr.y + ry_mod * cp * st
            pz = h_ctr.z + h_rz * sp
            if st < -0.3 and sp < -0.1:
                py -= 0.024 * (-st) * (-sp)
            ring.append(Vector((px, py, pz)))
        h_rings.append(ring)
    mb.add_loft(h_rings, M_DET, "HELMET", closed_u=True, cap_start=True, cap_end=True)

    # Guarnizione inferiore nera del casco ben aderente al colletto
    mb.add_cylinder((0.0, 0.088, 0.810), (0.0, 0.088, 0.845), 0.175, 0.198, 14, M_DET, "BUMPER_RUBBER")

    # Spoilerino aerodinamico curvo posteriore sul casco (segue la curvatura del casco!)
    vent_rings = []
    for vx in (-0.145, -0.095, 0.0, 0.095, 0.145):
        t_v = abs(vx) / 0.145
        curve_y = 0.365 - 0.042 * (t_v ** 2)
        thick_y = 0.044 * (1.0 - 0.45 * t_v)
        h_v = 0.026 * (1.0 - 0.35 * t_v)
        z_v = 0.955 - 0.012 * (t_v ** 2)
        ring = [
            Vector((vx, curve_y - 0.025, z_v - h_v)),
            Vector((vx, curve_y + thick_y, z_v - h_v * 0.6)),
            Vector((vx, curve_y + thick_y * 1.05, z_v + h_v * 0.7)),
            Vector((vx, curve_y - 0.025, z_v + h_v)),
        ]
        vent_rings.append(ring)
    mb.add_loft(vent_rings, M_DET, "BUMPER_RUBBER", closed_u=True, cap_start=True, cap_end=True)

    # ------------------------------------------------------------------
    # D. VISIERA CURVA AVVOLGENTE CON PROFILO RACING RASTREMATO AI LATI (Dettagli -> VISOR)
    # ------------------------------------------------------------------
    vis_rings = []
    n_vu = 14
    n_vv = 6
    for iv in range(n_vv + 1):
        fv = iv / n_vv
        ring = []
        for iu in range(n_vu + 1):
            fu = iu / n_vu
            # Profilo sagomato: piu' alto davanti al centro, si rastrema sportivamente alle tempie
            center_w = math.sin(fu * math.pi) ** 0.55
            phi_min = math.radians(-14.0 + 7.0 * (1.0 - center_w))
            phi_max = math.radians(31.0 - 9.0 * (1.0 - center_w))
            phi = phi_min + (phi_max - phi_min) * fv
            cp, sp = math.cos(phi), math.sin(phi)
            theta = math.radians(-156.0 + 132.0 * fu)
            ct, st = math.cos(theta), math.sin(theta)
            px = h_ctr.x + (h_rx + 0.011) * cp * ct
            py = h_ctr.y + (h_ry * 0.98 + 0.013) * cp * st
            pz = h_ctr.z + (h_rz + 0.009) * sp
            ring.append(Vector((px, py, pz)))
        vis_rings.append(ring)
    mb.add_loft(vis_rings, M_DET, "VISOR", closed_u=False, cap_start=False, cap_end=False)

    # Perni laterali circolari visiera
    for side in (-1.0, 1.0):
        mb.add_cylinder((side * 0.270, 0.025, 1.062), (side * 0.296, 0.025, 1.062),
                        0.036, 0.032, 10, M_DET, "CHASSIS_METAL")

    # ------------------------------------------------------------------
    # E. CRESTA AERODINAMICA DEL CASCO (materiale VERNICE -> prende il colore del giocatore!)
    #    Piu' scolpita, morbida e iconica nella vista da dietro; cima a Z ≈ 1.420!
    # ------------------------------------------------------------------
    crest_rings = []
    n_c = 12
    for i in range(n_c + 1):
        fc = i / n_c
        ang = math.radians(-40.0 + 132.0 * fc)
        sa, ca = math.sin(ang), math.cos(ang)
        # Altezza cima cresta: 1.052 + 0.278 + 0.088 ≈ 1.418!
        h_fin = 0.090 * (math.sin(fc * math.pi) ** 0.68) + 0.012
        w_base = 0.068 * (0.62 + 0.38 * math.sin(fc * math.pi))
        w_top = w_base * 0.42

        r_base_y = h_ry * (1.035 if sa > 0 else 0.97) - 0.016
        r_base_z = h_rz - 0.016
        p_base = Vector((0.0, h_ctr.y + r_base_y * sa, h_ctr.z + r_base_z * ca))
        n_out = Vector((0.0, sa, ca)).normalized()
        p_mid = p_base + n_out * (h_fin * 0.58)
        p_top = p_base + n_out * h_fin

        ring = [
            p_base + Vector((-w_base, 0, 0)),
            p_mid  + Vector((-w_base * 0.84, 0, 0)),
            p_top  + Vector((-w_top, 0, 0)),
            p_top  + Vector(( w_top, 0, 0)),
            p_mid  + Vector(( w_base * 0.84, 0, 0)),
            p_base + Vector(( w_base, 0, 0)),
        ]
        crest_rings.append(ring)
    mb.add_loft(crest_rings, M_VER, "VERNICE", closed_u=True, cap_start=True, cap_end=True)

    obj, _ = mb.finalize(sharp_angle_deg=44.0)
    return obj


# ---------------------------------------------------------------------------
# 3 & 4. COSTRUZIONE RUOTA (<= 700 tri) E RUOTATASSELLATA (<= 1100 tri)
#    Centrata in (0,0,0), asse di rotazione X, larghezza 1.0 (X in [-0.5, +0.5]),
#    raggio 1.0 (tasselli verde acido fino a raggio 1.15 su RuotaTassellata).
# ---------------------------------------------------------------------------
def build_ruota(mat_dettagli, knobby=False):
    name = "RuotaTassellata" if knobby else "Ruota"
    mb = MeshBuilder(name, [mat_dettagli])
    M_DET = 0

    n_seg = 24
    profile = [
        (-0.30, 0.22, 'rim'),
        (-0.30, 0.56, 'rim'),
        (-0.44, 0.62, 'rim'),
        (-0.50, 0.85, 'side'),
        (-0.46, 0.965, 'tread'),
        (-0.34, 1.000, 'tread'),
        ( 0.00, 1.000, 'tread'),
        ( 0.34, 1.000, 'tread'),
        ( 0.46, 0.965, 'tread'),
        ( 0.50, 0.85, 'side'),
        ( 0.44, 0.62, 'rim'),
        ( 0.30, 0.56, 'rim'),
        ( 0.30, 0.22, 'rim'),
    ]

    v_rings = []
    for px, pr, _ in profile:
        ring = []
        for j in range(n_seg):
            a = 2.0 * math.pi * j / n_seg
            ring.append(mb.bm.verts.new(Vector((px, pr * math.cos(a), pr * math.sin(a)))))
        v_rings.append(ring)

    for i in range(len(profile) - 1):
        x0, r0, z0 = profile[i]
        x1, r1, z1 = profile[i + 1]
        is_tread = (z0 == 'tread' and z1 == 'tread') or (z0 == 'side' and z1 == 'tread') or (z0 == 'tread' and z1 == 'side')
        for j in range(n_seg):
            jn = (j + 1) % n_seg
            a0 = 2.0 * math.pi * j / n_seg
            a1 = 2.0 * math.pi * jn / n_seg
            verts = [v_rings[i][j], v_rings[i][jn], v_rings[i + 1][jn], v_rings[i + 1][j]]

            if is_tread:
                u_a = (x0 + 0.5)
                u_b = (x1 + 0.5)
                # 3 cicli puliti intorno ai 24 segmenti (ora 100% seamless in verticale!)
                v_a = (j % 8) / 8.0
                v_b = ((j % 8) + 1) / 8.0
                uvs = [
                    tile_uv("TREAD", u_a, v_a),
                    tile_uv("TREAD", u_a, v_b),
                    tile_uv("TREAD", u_b, v_b),
                    tile_uv("TREAD", u_b, v_a),
                ]
                mb._add_face(verts, uvs, M_DET, smooth=True)
            else:
                def side_uv(rr, ang):
                    return tile_uv("RIM_SIDE", 0.5 + 0.48 * rr * math.cos(ang), 0.5 + 0.48 * rr * math.sin(ang))
                uvs = [
                    side_uv(r0, a0),
                    side_uv(r0, a1),
                    side_uv(r1, a1),
                    side_uv(r1, a0),
                ]
                mb._add_face(verts, uvs, M_DET, smooth=True)

    # Tappi centrali borchia su entrambi i lati
    for side_idx, sign in ((0, -1.0), (len(profile) - 1, 1.0)):
        c_v = mb.bm.verts.new(Vector((sign * 0.365, 0.0, 0.0)))
        for j in range(n_seg):
            jn = (j + 1) % n_seg
            a0 = 2.0 * math.pi * j / n_seg
            a1 = 2.0 * math.pi * jn / n_seg
            uv_c = tile_uv("RIM_SIDE", 0.5, 0.5)
            uv_0 = tile_uv("RIM_SIDE", 0.5 + 0.48 * 0.22 * math.cos(a0), 0.5 + 0.48 * 0.22 * math.sin(a0))
            uv_1 = tile_uv("RIM_SIDE", 0.5 + 0.48 * 0.22 * math.cos(a1), 0.5 + 0.48 * 0.22 * math.sin(a1))
            if sign > 0:
                mb._add_face([c_v, v_rings[side_idx][j], v_rings[side_idx][jn]], [uv_c, uv_0, uv_1], M_DET, smooth=True)
            else:
                mb._add_face([c_v, v_rings[side_idx][jn], v_rings[side_idx][j]], [uv_c, uv_1, uv_0], M_DET, smooth=True)

    # 5 razze 3D robuste allineate al 100% con il pattern del tile RIM_SIDE
    for sign in (-1.0, 1.0):
        for k in range(5):
            ang = k * 2.0 * math.pi / 5.0
            ca, sa = math.cos(ang), math.sin(ang)
            ta, tb = -sa, ca
            r_in, r_out = 0.20, 0.585
            x_in_f, x_out_f = sign * 0.365, sign * 0.420
            x_in_b, x_out_b = sign * 0.295, sign * 0.315
            hw_in, hw_out = 0.068, 0.095

            def pt(rr, tt, xx):
                return Vector((xx, rr * ca + tt * ta, rr * sa + tt * tb))

            v_f0 = mb.bm.verts.new(pt(r_in, -hw_in, x_in_f))
            v_f1 = mb.bm.verts.new(pt(r_in,  hw_in, x_in_f))
            v_f2 = mb.bm.verts.new(pt(r_out,  hw_out, x_out_f))
            v_f3 = mb.bm.verts.new(pt(r_out, -hw_out, x_out_f))
            v_b0 = mb.bm.verts.new(pt(r_in, -hw_in * 1.15, x_in_b))
            v_b1 = mb.bm.verts.new(pt(r_in,  hw_in * 1.15, x_in_b))
            v_b2 = mb.bm.verts.new(pt(r_out,  hw_out * 1.15, x_out_b))
            v_b3 = mb.bm.verts.new(pt(r_out, -hw_out * 1.15, x_out_b))

            def suv(p):
                return tile_uv("RIM_SIDE", 0.5 + 0.48 * p.y, 0.5 + 0.48 * p.z)

            quads = [
                (v_f0, v_f1, v_f2, v_f3),
                (v_b0, v_f0, v_f3, v_b3),
                (v_f1, v_b1, v_b2, v_f2),
            ]
            for q in quads:
                if sign < 0:
                    q = (q[0], q[3], q[2], q[1])
                mb._add_face(list(q), [suv(v.co) for v in q], M_DET, smooth=False)

    # 36 tasselli grossi verde acido su RuotaTassellata (sporgono fino a r = 1.150!)
    if knobby:
        n_lugs = 12
        rows = [
            (-0.29, 0.135, 0.095, 0.0,               0.145, 0.095, 1.148),
            ( 0.00, 0.125, 0.088, math.pi / n_lugs,  0.145, 0.095, 1.150),
            ( 0.29, 0.135, 0.095, 0.0,               0.145, 0.095, 1.148),
        ]
        r_base = 0.975
        for xc, hxb, hxt, a_off, dab, dat, r_top in rows:
            for k in range(n_lugs):
                ac = a_off + k * 2.0 * math.pi / n_lugs
                b0 = mb.bm.verts.new(Vector((xc - hxb, r_base * math.cos(ac - dab), r_base * math.sin(ac - dab))))
                b1 = mb.bm.verts.new(Vector((xc + hxb, r_base * math.cos(ac - dab), r_base * math.sin(ac - dab))))
                b2 = mb.bm.verts.new(Vector((xc + hxb, r_base * math.cos(ac + dab), r_base * math.sin(ac + dab))))
                b3 = mb.bm.verts.new(Vector((xc - hxb, r_base * math.cos(ac + dab), r_base * math.sin(ac + dab))))

                t0 = mb.bm.verts.new(Vector((xc - hxt, r_top * math.cos(ac - dat), r_top * math.sin(ac - dat))))
                t1 = mb.bm.verts.new(Vector((xc + hxt, r_top * math.cos(ac - dat), r_top * math.sin(ac - dat))))
                t2 = mb.bm.verts.new(Vector((xc + hxt, r_top * math.cos(ac + dat), r_top * math.sin(ac + dat))))
                t3 = mb.bm.verts.new(Vector((xc - hxt, r_top * math.cos(ac + dat), r_top * math.sin(ac + dat))))

                uv_top = [tile_uv("KNOBS", 0.20, 0.20), tile_uv("KNOBS", 0.80, 0.20),
                          tile_uv("KNOBS", 0.80, 0.80), tile_uv("KNOBS", 0.20, 0.80)]
                uv_side = [tile_uv("KNOBS", 0.15, 0.08), tile_uv("KNOBS", 0.85, 0.08),
                           tile_uv("KNOBS", 0.78, 0.45), tile_uv("KNOBS", 0.22, 0.45)]
                mb._add_face([t0, t1, t2, t3], uv_top, M_DET, smooth=False)
                mb._add_face([b0, b1, t1, t0], uv_side, M_DET, smooth=False)
                mb._add_face([b1, b2, t2, t1], uv_side, M_DET, smooth=False)
                mb._add_face([b2, b3, t3, t2], uv_side, M_DET, smooth=False)
                mb._add_face([b3, b0, t0, t3], uv_side, M_DET, smooth=False)

    obj, _ = mb.finalize(sharp_angle_deg=48.0)
    return obj


# ---------------------------------------------------------------------------
# Pulizia scena, salvataggio .blend, esportazione .glb
# ---------------------------------------------------------------------------
def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def build_all_and_export():
    clear_scene()
    atlas_img, atlas_np = build_atlas()
    mat_vernice, mat_dettagli = create_materials(atlas_img)

    build_scocca(mat_vernice, mat_dettagli)
    build_pilota(mat_vernice, mat_dettagli)
    build_ruota(mat_dettagli, knobby=False)
    build_ruota(mat_dettagli, knobby=True)

    for obj in list(bpy.data.objects):
        if obj.type != 'MESH':
            bpy.data.objects.remove(obj, do_unlink=True)
        else:
            for ca in list(obj.data.color_attributes):
                obj.data.color_attributes.remove(ca)

    bpy.ops.outliner.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    print(f"[OK] Salvato {BLEND_PATH}")

    bpy.ops.export_scene.gltf(
        filepath=GLB_PATH,
        export_format='GLB',
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_tangents=False,
        export_materials='EXPORT',
        export_image_format='JPEG',
        export_jpeg_quality=92,
        export_vertex_color='NONE',
        export_all_vertex_colors=False,
        export_cameras=False,
        export_lights=False,
        export_animations=False,
        export_morph=True,
        export_morph_normal=True,
        export_morph_tangent=False,
        export_apply=False,
        export_unused_images=False,
        export_unused_textures=False,
    )
    print(f"[OK] Esportato {GLB_PATH} ({os.path.getsize(GLB_PATH) / 1024.0:.1f} KB)")


# ---------------------------------------------------------------------------
# Riapertura GLB, verifica automatica di TUTTE le specifiche e render 1000x700
# ---------------------------------------------------------------------------
def blender_to_glb_coords(v):
    return Vector((v.x, v.z, -v.y))


def count_triangles(obj):
    me = obj.data
    me.calc_loop_triangles()
    return len(me.loop_triangles)


def verify_and_render_glb():
    print("\n" + "=" * 72)
    print("VERIFICA AUTOMATICA DEL GLB RIAPERTO")
    print("=" * 72)

    clear_scene()
    bpy.ops.import_scene.gltf(filepath=GLB_PATH)

    errors = []
    size_bytes = os.path.getsize(GLB_PATH)
    size_mb = size_bytes / (1024.0 * 1024.0)
    print(f"Peso file GLB: {size_bytes / 1024.0:.1f} KB ({size_mb:.3f} MB) [max 1.500 MB]")
    if size_mb > 1.5:
        errors.append(f"GLB troppo pesante: {size_mb:.3f} MB > 1.5 MB")

    expected_objs = {"Scocca", "Pilota", "Ruota", "RuotaTassellata"}
    objs = {o.name: o for o in bpy.data.objects}
    print(f"Oggetti nel GLB: {sorted(objs.keys())}")
    if set(objs.keys()) != expected_objs:
        errors.append(f"Oggetti attesi {sorted(expected_objs)}, trovati {sorted(objs.keys())}")
    for o in bpy.data.objects:
        if o.type != 'MESH':
            errors.append(f"Oggetto non mesh presente: {o.name} ({o.type})")

    mats = {m.name: m for m in bpy.data.materials}
    print(f"Materiali nel GLB: {sorted(mats.keys())}")
    if set(mats.keys()) != {"Vernice", "Dettagli"}:
        errors.append(f"Materiali attesi ['Dettagli', 'Vernice'], trovati {sorted(mats.keys())}")
    for mname, m in mats.items():
        if m.node_tree:
            bsdf = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
            if bsdf:
                for forbidden in ("Normal", "Metallic", "Roughness"):
                    if bsdf.inputs[forbidden].is_linked:
                        errors.append(f"Materiale {mname} ha una mappa collegata a {forbidden}!")

    imgs = list(bpy.data.images)
    print(f"Immagini nel GLB: {[(im.name, tuple(im.size)) for im in imgs]}")
    if len(imgs) != 1:
        errors.append(f"Attesa 1 sola immagine, trovate {len(imgs)}")
    elif tuple(imgs[0].size) != (1024, 1024):
        errors.append(f"Dimensione atlante attesa (1024, 1024), trovata {tuple(imgs[0].size)}")
    else:
        im = imgs[0]
        buf = np.empty(1024 * 1024 * 4, dtype=np.float32)
        im.pixels.foreach_get(buf)
        arr = buf.reshape((1024, 1024, 4))
        vq = arr[520:1016, 8:504, :3]
        max_chroma = float(np.max(np.max(vq, axis=2) - np.min(vq, axis=2)))
        mean_lum = float(np.mean(vq))
        print(f"Quadrante Vernice: luminosita media={mean_lum:.3f}, croma max={max_chroma:.4f}")
        if max_chroma > 0.03:
            errors.append(f"Vernice non in scala di grigi! croma max={max_chroma:.4f}")
        if mean_lum < 0.78:
            errors.append(f"Vernice troppo scura! luminosita media={mean_lum:.3f}")

    tri_limits = {"Scocca": 4500, "Pilota": 2000, "Ruota": 700, "RuotaTassellata": 1100}
    for name in ("Scocca", "Pilota", "Ruota", "RuotaTassellata"):
        if name not in objs:
            continue
        o = objs[name]
        tris = count_triangles(o)
        lim = tri_limits[name]
        pts_glb = [blender_to_glb_coords(o.matrix_world @ v.co) for v in o.data.vertices]
        min_v = Vector((min(p.x for p in pts_glb), min(p.y for p in pts_glb), min(p.z for p in pts_glb)))
        max_v = Vector((max(p.x for p in pts_glb), max(p.y for p in pts_glb), max(p.z for p in pts_glb)))
        mat_names = [m.name for m in o.data.materials if m]
        print(f"  {name:16s} | tris={tris:4d}/{lim:4d} | mats={mat_names} | "
              f"GLB X=[{min_v.x:+.3f},{max_v.x:+.3f}] Y=[{min_v.y:+.3f},{max_v.y:+.3f}] Z=[{min_v.z:+.3f},{max_v.z:+.3f}]")
        if tris > lim:
            errors.append(f"{name}: {tris} triangoli > limite {lim}")
        if len(o.data.color_attributes) > 0:
            errors.append(f"{name}: contiene vertex colors!")
        if (o.location.length > 1e-4) or (Vector(o.scale) - Vector((1, 1, 1))).length > 1e-4:
            errors.append(f"{name}: trasformazioni non applicate! loc={o.location[:]} scale={o.scale[:]}")

        if name == "Scocca":
            if "Vernice" not in mat_names or "Dettagli" not in mat_names:
                errors.append(f"Scocca deve usare sia Vernice che Dettagli, trovati {mat_names}")
            if max_v.z < 1.22 or max_v.z > 1.26:
                errors.append(f"Scocca lunghezza punta Z={max_v.z:.3f} fuori range [1.22, 1.26]")
            if min_v.z > -1.17 or min_v.z < -1.215:
                errors.append(f"Scocca lunghezza scarichi Z={min_v.z:.3f} fuori range [-1.215, -1.17]")
        elif name == "Pilota":
            if "Vernice" not in mat_names or "Dettagli" not in mat_names:
                errors.append(f"Pilota deve usare sia Vernice che Dettagli, trovati {mat_names}")
            if abs(max_v.y - 1.42) > 0.04:
                errors.append(f"Pilota cima casco Y={max_v.y:.3f} lontana da 1.42")
        elif name == "Ruota":
            rmax = max(math.hypot(p.y, p.z) for p in pts_glb)
            print(f"    -> Ruota raggio max={rmax:.4f} (atteso 1.000), X=[{min_v.x:+.4f}, {max_v.x:+.4f}]")
            if abs(rmax - 1.0) > 0.01 or abs(min_v.x + 0.5) > 0.01 or abs(max_v.x - 0.5) > 0.01:
                errors.append(f"Ruota fuori misura unitaria: r={rmax:.4f}, X=[{min_v.x:.4f},{max_v.x:.4f}]")
        elif name == "RuotaTassellata":
            rmax = max(math.hypot(p.y, p.z) for p in pts_glb)
            print(f"    -> RuotaTassellata raggio max={rmax:.4f} (atteso 1.150), X=[{min_v.x:+.4f}, {max_v.x:+.4f}]")
            if abs(rmax - 1.15) > 0.015 or abs(min_v.x + 0.5) > 0.01 or abs(max_v.x - 0.5) > 0.01:
                errors.append(f"RuotaTassellata fuori misura: r={rmax:.4f}, X=[{min_v.x:.4f},{max_v.x:.4f}]")

    sc = objs.get("Scocca")
    if sc and sc.data.shape_keys and "muso_stretto" in sc.data.shape_keys.key_blocks:
        kb_base = sc.data.shape_keys.key_blocks[0]
        kb_ms = sc.data.shape_keys.key_blocks["muso_stretto"]
        max_back_delta = 0.0
        base_tip_z = -999.0
        ms_tip_z = -999.0
        base_tip_w = 0.0
        ms_tip_w = 0.0
        for i in range(len(sc.data.vertices)):
            p0 = blender_to_glb_coords(sc.matrix_world @ kb_base.data[i].co)
            p1 = blender_to_glb_coords(sc.matrix_world @ kb_ms.data[i].co)
            if p0.z <= 0.2501:
                d = (p1 - p0).length
                if d > max_back_delta:
                    max_back_delta = d
            if p0.z > base_tip_z:
                base_tip_z = p0.z
            if p1.z > ms_tip_z:
                ms_tip_z = p1.z
            if p0.z > 1.15:
                base_tip_w = max(base_tip_w, abs(p0.x))
                ms_tip_w = max(ms_tip_w, abs(p1.x))
        dz_tip = ms_tip_z - base_tip_z
        w_ratio = ms_tip_w / max(base_tip_w, 1e-5)
        print(f"  Shape key 'muso_stretto': max_delta(Z<=0.25)={max_back_delta:.6f}, "
              f"allungamento_punta={dz_tip:+.4f} (atteso +0.140), rapporto_larghezza_punta={w_ratio:.3f} (atteso ~0.50)")
        if max_back_delta > 1e-4:
            errors.append(f"muso_stretto modifica vertici dietro Z=+0.25! delta={max_back_delta:.5f}")
        if abs(dz_tip - 0.14) > 0.015:
            errors.append(f"muso_stretto allungamento {dz_tip:.4f} != 0.14")
        if abs(w_ratio - 0.50) > 0.08:
            errors.append(f"muso_stretto rapporto larghezza punta {w_ratio:.3f} lontano da 0.50")
    else:
        errors.append("Shape key 'muso_stretto' mancante su Scocca!")

    if errors:
        print("\n[ATTENZIONE] ERRORI RILEVATI:")
        for e in errors:
            print("  - " + e)
    else:
        print("\n[OK] TUTTI I CONTROLLI NUMERICI SUPERATI CON SUCCESSO!")

    print("\nAvvio render di controllo 1000x700 dal GLB riaperto...")
    render_control_views(objs, mats)

    if errors:
        sys.exit(1)


def render_control_views(objs, mats):
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x = 1000
    scene.render.resolution_y = 700
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    if hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = 32
    scene.view_settings.view_transform = 'AgX'
    try:
        scene.view_settings.look = 'AgX - Punchy'
    except Exception:
        pass
    scene.view_settings.exposure = 0.25

    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    nt = world.node_tree
    nt.nodes.clear()
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Color"].default_value = (0.48, 0.62, 0.80, 1.0)
    bg.inputs["Strength"].default_value = 0.85
    wout = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(bg.outputs["Background"], wout.inputs["Surface"])

    # Applica temporaneamente un colore giocatore saturo (Rosso Corsa) SOLO nel render di controllo
    mat_v = mats.get("Vernice")
    if mat_v and mat_v.node_tree:
        nt_v = mat_v.node_tree
        bsdf = next((n for n in nt_v.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        tex = next((n for n in nt_v.nodes if n.type == 'TEX_IMAGE'), None)
        if bsdf and tex:
            mix = nt_v.nodes.new("ShaderNodeMix")
            mix.data_type = 'RGBA'
            mix.blend_type = 'MULTIPLY'
            mix.inputs["Factor"].default_value = 1.0
            mix.inputs[7].default_value = (0.86, 0.045, 0.035, 1.0)
            nt_v.links.new(tex.outputs["Color"], mix.inputs[6])
            nt_v.links.new(mix.outputs[2], bsdf.inputs["Base Color"])

    ruota_src = objs["Ruota"]
    ruota_tass_src = objs["RuotaTassellata"]
    ruota_src.hide_render = True
    ruota_tass_src.hide_render = True

    wheel_positions = [
        ("W_FL", -0.73, -0.76, 0.30),
        ("W_FR",  0.73, -0.76, 0.30),
        ("W_RL", -0.73,  0.70, 0.30),
        ("W_RR",  0.73,  0.70, 0.30),
    ]
    for wname, wx, wy, wz in wheel_positions:
        wobj = bpy.data.objects.new(wname, ruota_src.data)
        scene.collection.objects.link(wobj)
        wobj.location = (wx, wy, wz)
        wobj.scale = (0.25, 0.30, 0.30)

    bpy.ops.mesh.primitive_plane_add(size=24.0, location=(0.0, 0.0, 0.0))
    ground = bpy.context.active_object
    gmat = bpy.data.materials.new("GroundPreview")
    gbsdf = gmat.node_tree.nodes.get("Principled BSDF")
    gbsdf.inputs["Base Color"].default_value = (0.26, 0.28, 0.32, 1.0)
    gbsdf.inputs["Roughness"].default_value = 0.78
    ground.data.materials.append(gmat)

    def add_light(name, ltype, loc, rot_deg, energy, color=(1, 1, 1), size=2.0):
        ldata = bpy.data.lights.new(name, type=ltype)
        ldata.energy = energy
        ldata.color = color
        if ltype == 'AREA':
            ldata.size = size
        elif ltype == 'SUN':
            ldata.angle = math.radians(3.0)
        lobj = bpy.data.objects.new(name, ldata)
        scene.collection.objects.link(lobj)
        lobj.location = loc
        lobj.rotation_euler = tuple(math.radians(a) for a in rot_deg)
        return lobj

    add_light("KeySun", 'SUN', (4.0, 4.0, 6.0), (48, 0, 145), 3.6, (1.0, 0.96, 0.90))
    add_light("RearFill", 'AREA', (-3.2, 4.2, 3.0), (55, 0, -142), 165.0, (0.85, 0.92, 1.0), size=3.5)
    add_light("FrontRim", 'AREA', (3.0, -4.5, 2.6), (62, 0, 32), 145.0, (1.0, 0.95, 0.88), size=3.0)

    cam_data = bpy.data.cameras.new("RenderCam")
    cam_data.lens = 50.0
    cam_obj = bpy.data.objects.new("RenderCam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    def set_cam(loc, target, lens=50.0):
        cam_data.lens = lens
        cam_obj.location = Vector(loc)
        direction = Vector(target) - cam_obj.location
        cam_obj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()

    views = [
        ("dietro",             ( 0.00,  5.20, 1.85), (0.0, 0.15, 0.62), 62.0, 0.0),
        ("tre-quarti-dietro",  ( 3.10,  3.40, 1.85), (0.0, 0.05, 0.58), 52.0, 0.0),
        ("tre-quarti-davanti", ( 3.10, -3.55, 1.75), (0.0, -0.05, 0.58), 52.0, 0.0),
        ("lato",               ( 4.60,  0.00, 0.95), (0.0, 0.00, 0.62), 55.0, 0.0),
        ("muso-stretto",       ( 2.85, -3.65, 1.95), (0.0, -0.15, 0.52), 52.0, 1.0),
    ]

    sc = objs["Scocca"]
    kb_ms = sc.data.shape_keys.key_blocks["muso_stretto"]

    for vname, loc, tgt, lens, sk_val in views:
        kb_ms.value = sk_val
        bpy.context.view_layer.update()
        set_cam(loc, tgt, lens=lens)
        out_path = os.path.join(CTRL_DIR, f"{vname}.png")
        scene.render.filepath = out_path
        bpy.ops.render.render(write_still=True)
        print(f"  [RENDER] {out_path}")


if __name__ == "__main__":
    build_all_and_export()
    verify_and_render_glb()
    print("\n=== COMPLETATO CON SUCCESSO ===")
