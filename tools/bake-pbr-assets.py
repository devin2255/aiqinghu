#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Offline High-Resolution (1024px / 512px) Photographic PBR Texture Bakery for 《爱情湖》 3D
Synthesizes multi-octave fBm, Voronoi cellular stone/bark fracture, anisotropic wood grain,
high-detail serrated 5-lobe Platanus leaf sprays, feathery Salix weeping-willow shoots,
and layered conifer needle boughs with tangent-space Scharr normal maps!
"""

import os
import math
import random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "web", "assets", "pbr")
PREVIEW_PATH = os.path.join(ROOT, "dist", "pbr_contact_sheet.png")
os.makedirs(os.path.dirname(PREVIEW_PATH), exist_ok=True)
os.makedirs(OUT_DIR, exist_ok=True)


def tileable_fbm(h, w, octaves=5, base_freq=4, seed=42):
    rng = np.random.default_rng(seed)
    acc = np.zeros((h, w), dtype=np.float32)
    amp = 0.5
    total_amp = 0.0
    for o in range(octaves):
        fy = max(2, base_freq * (2 ** o))
        fx = max(2, int(base_freq * (w / h) * (2 ** o)))
        if fy >= h or fx >= w:
            noise = rng.random((h, w), dtype=np.float32)
        else:
            grid = rng.random((fy, fx), dtype=np.float32)
            # Tile seamlessly via periodic wrap + bicubic upsampling
            pad = np.pad(grid, ((1, 2), (1, 2)), mode="wrap")
            im = Image.fromarray((pad * 255.0).astype(np.uint8), mode="L")
            up = im.resize((int(w * (fx + 3) / fx), int(h * (fy + 3) / fy)), Image.Resampling.BICUBIC)
            ox = int(w / fx)
            oy = int(h / fy)
            noise = np.asarray(up, dtype=np.float32)[oy:oy + h, ox:ox + w] / 255.0
        acc += noise * amp
        total_amp += amp
        amp *= 0.5
    acc /= max(total_amp, 1e-6)
    return acc


def height_to_normal(height_arr, strength=3.0):
    """Seamless periodic Scharr gradient -> tangent-space RGB normal map."""
    h = height_arr.astype(np.float32)
    # Periodic Scharr kernel
    h_l = np.roll(h, 1, axis=1)
    h_r = np.roll(h, -1, axis=1)
    h_u = np.roll(h, 1, axis=0)
    h_d = np.roll(h, -1, axis=0)
    h_ul = np.roll(h_u, 1, axis=1)
    h_ur = np.roll(h_u, -1, axis=1)
    h_dl = np.roll(h_d, 1, axis=1)
    h_dr = np.roll(h_d, -1, axis=1)

    dx = ((3 * h_ur + 10 * h_r + 3 * h_dr) - (3 * h_ul + 10 * h_l + 3 * h_dl)) / 32.0 * strength
    dy = ((3 * h_dl + 10 * h_d + 3 * h_dr) - (3 * h_ul + 10 * h_u + 3 * h_ur)) / 32.0 * strength

    nx = -dx
    ny = -dy
    nz = np.ones_like(h)
    inv_len = 1.0 / np.maximum(1e-6, np.sqrt(nx * nx + ny * ny + nz * nz))
    rgb = np.stack([
        (nx * inv_len * 0.5 + 0.5) * 255.0,
        (ny * inv_len * 0.5 + 0.5) * 255.0,
        (nz * inv_len * 0.5 + 0.5) * 255.0,
    ], axis=-1)
    return Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), mode="RGB")


def save_webp(img, filename, quality=90, lossless=False):
    p = os.path.join(OUT_DIR, filename)
    img.save(p, "WEBP", quality=quality, lossless=lossless)
    return p


# ==============================================================================
# 1. Irregular Hand-Cut Coursed Quarry Stone Masonry (1024x512)
# ==============================================================================
def bake_quarry_stone():
    W, H = 1024, 512
    rng = random.Random(108)
    grain = tileable_fbm(H, W, octaves=6, base_freq=6, seed=11)
    micro = tileable_fbm(H, W, octaves=4, base_freq=24, seed=12)
    warp_x = (tileable_fbm(H, W, octaves=3, base_freq=5, seed=13) - 0.5) * 14.0
    warp_y = (tileable_fbm(H, W, octaves=3, base_freq=5, seed=14) - 0.5) * 10.0

    albedo = np.zeros((H, W, 3), dtype=np.float32)
    # Recessed dark lime-cement mortar bed
    albedo[:, :] = np.array([62, 60, 56], dtype=np.float32) + (micro[:, :, None] - 0.5) * 18.0
    height = np.full((H, W), 0.14, dtype=np.float32) + micro * 0.08

    # Irregular coursed stone blocks with chiseled bevel edges
    courses = [0, 74, 156, 224, 308, 382, 452, 512]
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    wx = (xx + warp_x) % W
    wy = np.clip(yy + warp_y, 0, H - 1)

    for r in range(len(courses) - 1):
        y0, y1 = courses[r], courses[r + 1]
        x = 0.0
        blocks = []
        while x < W:
            bw = rng.uniform(88, 178)
            if W - (x + bw) < 65:
                bw = W - x
            blocks.append((x, x + bw))
            x += bw

        shift = (r * 67) % W
        for x0, x1 in blocks:
            sx0 = (x0 + shift) % W
            sx1 = (x1 + shift) % W
            if sx0 < sx1:
                dx_in = np.minimum(wx - sx0, sx1 - wx)
                in_x = (wx >= sx0) & (wx < sx1)
            else:
                dx_in = np.where(wx >= sx0, np.minimum(wx - sx0, (sx1 + W) - wx), np.minimum((wx + W) - sx0, sx1 - wx))
                in_x = (wx >= sx0) | (wx < sx1)

            dy_in = np.minimum(wy - y0, y1 - wy)
            in_y = (wy >= y0) & (wy < y1)
            mask = in_x & in_y
            if not np.any(mask):
                continue

            edge_dist = np.minimum(dx_in, dy_in)
            bevel = np.clip((edge_dist - 3.6) / 7.5, 0.0, 1.0)
            stone_mask = bevel > 0.01

            # Natural quarry stone mineral variation (warm granite, slate gray, weathered ochre)
            tone = rng.uniform(0.76, 1.18)
            warm = rng.uniform(-10, 16)
            base_col = np.array([124 * tone + warm, 121 * tone + warm * 0.55, 114 * tone - warm * 0.25], dtype=np.float32)

            m = mask & stone_mask
            b_val = bevel[m]
            g_val = grain[m]
            mc_val = micro[m]

            stone_h = 0.30 + 0.56 * (b_val ** 0.55) + (g_val - 0.5) * 0.20 + (mc_val - 0.5) * 0.08
            height[m] = stone_h

            # Subtle edge highlight + crevice mortar AO
            ao = 0.58 + 0.42 * (b_val ** 0.4)
            tex_mod = 0.78 + 0.44 * g_val + 0.14 * (mc_val - 0.5)
            albedo[m] = base_col[None, :] * (ao * tex_mod)[:, None]

    # Natural waterline moss, algae & damp capillary darkening along lower 42% of wall
    v_norm = yy / float(H)
    damp = np.clip((v_norm - 0.48) / 0.52, 0.0, 1.0) ** 1.35
    albedo *= (1.0 - 0.38 * damp)[:, :, None]

    moss_noise = tileable_fbm(H, W, octaves=5, base_freq=10, seed=19)
    moss_mask = np.clip((v_norm - 0.56) * 2.2 + (moss_noise - 0.45) * 0.9, 0.0, 1.0) ** 1.4
    moss_col = np.array([44, 64, 36], dtype=np.float32)[None, None, :] * (0.75 + 0.5 * micro[:, :, None])
    albedo = albedo * (1.0 - 0.68 * moss_mask[:, :, None]) + moss_col * (0.68 * moss_mask[:, :, None])

    alb_im = Image.fromarray(np.clip(albedo, 0, 255).astype(np.uint8), mode="RGB")
    nrm_im = height_to_normal(height, strength=4.2)
    save_webp(alb_im, "stone_wall_albedo.webp", quality=92)
    save_webp(nrm_im, "stone_wall_normal.webp", quality=92, lossless=True)
    return alb_im


# ==============================================================================
# 2. Weathered Aggregate Concrete (Stepping Stones, Terrace, Bridge) (512x512)
# ==============================================================================
def bake_weathered_concrete():
    S = 512
    macro = tileable_fbm(S, S, octaves=5, base_freq=4, seed=21)
    sand = tileable_fbm(S, S, octaves=4, base_freq=32, seed=22)
    pores = tileable_fbm(S, S, octaves=3, base_freq=64, seed=23)

    pit = np.where(pores < 0.20, (pores / 0.20) - 1.0, 0.0) * 0.22
    height = 0.5 + (macro - 0.5) * 0.22 + (sand - 0.5) * 0.28 + pit

    base = np.array([184, 180, 171], dtype=np.float32)[None, None, :]
    stain = np.array([152, 150, 140], dtype=np.float32)[None, None, :]
    col = base * (1.0 - macro[:, :, None] * 0.35) + stain * (macro[:, :, None] * 0.35)
    col *= (0.88 + 0.24 * sand[:, :, None] + pit[:, :, None] * 0.45)

    alb_im = Image.fromarray(np.clip(col, 0, 255).astype(np.uint8), mode="RGB")
    nrm_im = height_to_normal(height, strength=2.6)
    save_webp(alb_im, "concrete_albedo.webp", quality=92)
    save_webp(nrm_im, "concrete_normal.webp", quality=92, lossless=True)
    return alb_im


# ==============================================================================
# 3. Exfoliating Campus Platanus Sycamore Bark + Lime Whitewash (512x1024)
# ==============================================================================
def bake_platanus_bark():
    W, H = 512, 1024
    rng = np.random.default_rng(31)
    # Voronoi exfoliating bark plates (mottled olive-cream, ash-gray, cinnamon inner bark!)
    n_pts = 115
    px = rng.uniform(0, W, n_pts)
    py = rng.uniform(0, H, n_pts)
    plate_tone = rng.integers(0, 4, n_pts)

    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    fbm_warp = (tileable_fbm(H, W, octaves=4, base_freq=6, seed=32) - 0.5) * 32.0
    fibers = tileable_fbm(H, W, octaves=5, base_freq=18, seed=33)

    best_d = np.full((H, W), 1e9, dtype=np.float32)
    sec_d = np.full((H, W), 1e9, dtype=np.float32)
    best_id = np.zeros((H, W), dtype=np.int32)

    wx = (xx + fbm_warp) % W
    wy = yy + fbm_warp * 1.4

    for idx in range(n_pts):
        dx = np.abs(wx - px[idx])
        dx = np.minimum(dx, W - dx)
        dy = (wy - py[idx]) * 0.58  # Vertically elongated bark plates!
        d = np.sqrt(dx * dx + dy * dy)
        m1 = d < best_d
        sec_d = np.where(m1, best_d, np.minimum(sec_d, d))
        best_d = np.where(m1, d, best_d)
        best_id = np.where(m1, idx, best_id)

    palette = np.array([
        [152, 148, 130],  # pale cream-olive newly exposed sycamore bark
        [116, 110, 96],   # weathered ash-brown outer plate
        [92,  86,  75],   # older rough dark bark plate
        [136, 124, 104],  # warm buff-tan inner bark
    ], dtype=np.float32)

    tones = plate_tone[best_id]
    albedo = palette[tones] * (0.82 + 0.34 * fibers[:, :, None])

    edge_seam = np.clip((sec_d - best_d) / 6.0, 0.0, 1.0)
    plate_step = (tones.astype(np.float32) / 3.0) * 0.45
    height = 0.28 + plate_step * edge_seam + fibers * 0.24
    # Darken under curling bark plate seams
    albedo *= (0.68 + 0.32 * edge_seam)[:, :, None]

    # Lower 36% of UV (y: 0.64*H .. H -> V in Three.js 0.0..0.36): Campus Lime Whitewash + Red Guard Band!
    white_line = H * 0.64 + (tileable_fbm(H, W, octaves=3, base_freq=8, seed=35)[int(H*0.64), :][None, :] - 0.5) * 14.0
    brush = tileable_fbm(H, W, octaves=4, base_freq=28, seed=36)
    white_mask = np.clip((yy - white_line) / 7.0, 0.0, 1.0)
    lime_col = np.array([234, 231, 223], dtype=np.float32)[None, None, :] * (0.88 + 0.18 * brush[:, :, None])
    albedo = albedo * (1.0 - white_mask[:, :, None] * 0.92) + lime_col * (white_mask[:, :, None] * 0.92)

    # Crisp campus red-ochre insect-guard ring right along whitewash border
    ring_mask = np.exp(-((yy - white_line) / 4.2) ** 2)
    red_ring = np.array([178, 66, 48], dtype=np.float32)[None, None, :]
    albedo = albedo * (1.0 - ring_mask[:, :, None] * 0.72) + red_ring * (ring_mask[:, :, None] * 0.72)

    alb_im = Image.fromarray(np.clip(albedo, 0, 255).astype(np.uint8), mode="RGB")
    nrm_im = height_to_normal(height, strength=3.4)
    save_webp(alb_im, "platanus_bark_albedo.webp", quality=92)
    save_webp(nrm_im, "platanus_bark_normal.webp", quality=92, lossless=True)
    return alb_im


# ==============================================================================
# 4. Imperial Glazed Ceramic Roof Tiles (512x512) & Weathered Timber (512x512)
# ==============================================================================
def bake_glazed_tile_and_timber():
    S = 512
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    crazing = tileable_fbm(S, S, octaves=5, base_freq=16, seed=41)

    # 12 alternating cylindrical barrel tiles (筒瓦) & curved pan valleys (板瓦)
    ribs = 10.0
    u_rib = (xx / S) * ribs
    frac = u_rib - np.floor(u_rib)  # 0..1 per tile pitch
    # Barrel ridge centered at 0.5 (width 0.38), concave pan valley on sides
    d_barrel = np.abs(frac - 0.5)
    is_barrel = d_barrel < 0.21
    barrel_h = np.sqrt(np.maximum(0.0, 1.0 - (d_barrel / 0.21) ** 2))
    pan_h = 0.22 + 0.16 * ((np.maximum(0.0, d_barrel - 0.21) / 0.29) ** 1.6)
    h_profile = np.where(is_barrel, 0.36 + 0.60 * barrel_h, pan_h)

    # Overlapping horizontal tile course lips every 64px
    course_f = (yy % 64.0) / 64.0
    course_lip = np.clip(course_f / 0.12, 0.0, 1.0)
    height = h_profile * (0.86 + 0.14 * course_lip) + (crazing - 0.5) * 0.04

    gold_hi = np.array([236, 174, 44], dtype=np.float32)
    gold_lo = np.array([148, 86, 14], dtype=np.float32)
    mix_t = np.clip(h_profile * 0.85 + crazing * 0.22, 0.0, 1.0)[:, :, None]
    tile_col = gold_lo[None, None, :] * (1.0 - mix_t) + gold_hi[None, None, :] * mix_t
    tile_col *= (0.72 + 0.28 * course_lip)[:, :, None]

    tile_alb = Image.fromarray(np.clip(tile_col, 0, 255).astype(np.uint8), mode="RGB")
    tile_nrm = height_to_normal(height, strength=4.6)
    save_webp(tile_alb, "glazed_tile_albedo.webp", quality=92)
    save_webp(tile_nrm, "glazed_tile_normal.webp", quality=92, lossless=True)

    # Weathered Outdoor Timber Planks (512x512)
    grain_fine = tileable_fbm(S, S, octaves=5, base_freq=8, seed=45)
    # Stretch vertically for anisotropic wood fibers!
    wood_fiber = np.asarray(
        Image.fromarray((grain_fine * 255).astype(np.uint8)).resize((S, S * 4), Image.Resampling.BICUBIC),
        dtype=np.float32
    )[:S, :S] / 255.0
    rings = 0.5 + 0.5 * np.sin((xx * 0.22 + wood_fiber * 14.0))
    planks = 6.0
    p_frac = ((xx / S) * planks) % 1.0
    plank_id = np.floor((xx / S) * planks).astype(np.int32)
    gap = np.clip(np.minimum(p_frac, 1.0 - p_frac) / 0.045, 0.0, 1.0)

    rng = np.random.default_rng(48)
    p_tint = rng.uniform(0.84, 1.14, 8)[plank_id]
    wood_base = np.stack([
        (114 + 26 * rings) * p_tint,
        (88 + 20 * rings) * p_tint,
        (64 + 14 * rings) * p_tint,
    ], axis=-1)
    wood_base *= (0.78 + 0.34 * wood_fiber[:, :, None]) * (0.28 + 0.72 * gap[:, :, None])
    wood_h = gap * (0.45 + 0.35 * wood_fiber + 0.15 * rings)

    tim_alb = Image.fromarray(np.clip(wood_base, 0, 255).astype(np.uint8), mode="RGB")
    tim_nrm = height_to_normal(wood_h, strength=3.2)
    save_webp(tim_alb, "timber_albedo.webp", quality=92)
    save_webp(tim_nrm, "timber_normal.webp", quality=92, lossless=True)
    return tile_alb, tim_alb


# ==============================================================================
# 5. Natural River Silt, Multi-Scale Cobbles & Sunken Detritus Lakebed (1024x1024)
# ==============================================================================
def bake_natural_lakebed():
    S = 1024
    silt = tileable_fbm(S, S, octaves=6, base_freq=5, seed=51)
    sand = tileable_fbm(S, S, octaves=4, base_freq=28, seed=52)

    # Organic olive-brown lakebed sediment base (NO repetitive polka-dot wallpaper!)
    c_mud = np.array([56, 65, 52], dtype=np.float32)
    c_sand = np.array([86, 92, 74], dtype=np.float32)
    albedo = c_mud[None, None, :] * (1.0 - silt[:, :, None]) + c_sand[None, None, :] * silt[:, :, None]
    albedo *= (0.85 + 0.30 * sand[:, :, None])
    height = 0.25 + silt * 0.22 + sand * 0.14

    alb_pil = Image.fromarray(np.clip(albedo, 0, 255).astype(np.uint8), mode="RGB")
    h_pil = Image.fromarray(np.clip(height * 255, 0, 255).astype(np.uint8), mode="L")
    draw_a = ImageDraw.Draw(alb_pil, "RGBA")
    draw_h = ImageDraw.Draw(h_pil, "L")

    rng = random.Random(55)
    # Clustered natural river gravel, varied pebbles, and a few sunken bronze leaves
    clusters = [(rng.uniform(0, S), rng.uniform(0, S), rng.uniform(45, 130)) for _ in range(28)]
    stone_pal = [(96, 102, 88), (114, 110, 94), (74, 82, 72), (126, 118, 100), (66, 74, 66)]

    for _ in range(950):
        if rng.random() < 0.72:
            cx, cy, cr = rng.choice(clusters)
            ang = rng.uniform(0, math.tau)
            dist = abs(rng.gauss(0, cr * 0.55))
            x = (cx + math.cos(ang) * dist) % S
            y = (cy + math.sin(ang) * dist) % S
            rx = rng.uniform(3.0, 15.0)
        else:
            x, y = rng.uniform(0, S), rng.uniform(0, S)
            rx = rng.uniform(2.5, 9.5)
        ry = rx * rng.uniform(0.58, 0.90)
        rot = rng.uniform(0, math.tau)
        r, g, b = rng.choice(stone_pal)
        shade = rng.uniform(0.78, 1.15)
        rc, gc, bc = int(min(255, r * shade)), int(min(255, g * shade)), int(min(255, b * shade))

        pts = []
        pts_sh = []
        for k in range(12):
            a = (k / 12.0) * math.tau
            wob = 1.0 + 0.12 * math.sin(a * 3 + x)
            lx = math.cos(a) * rx * wob
            ly = math.sin(a) * ry * wob
            px = lx * math.cos(rot) - ly * math.sin(rot)
            py = lx * math.sin(rot) + ly * math.cos(rot)
            pts.append((px, py))
            pts_sh.append((px + 2.0, py + 2.0))

        for ox in (0, S if x < 24 else (-S if x > S - 24 else 0)):
            for oy in (0, S if y < 24 else (-S if y > S - 24 else 0)):
                draw_a.polygon([(x + ox + px, y + oy + py) for px, py in pts_sh], fill=(20, 26, 20, 95))
                draw_a.polygon([(x + ox + px, y + oy + py) for px, py in pts], fill=(rc, gc, bc, 235))
                draw_h.polygon([(x + ox + px, y + oy + py) for px, py in pts], fill=int(rng.uniform(135, 205)))
                if oy == 0:
                    break
            if ox == 0:
                break

    alb_pil = alb_pil.filter(ImageFilter.GaussianBlur(radius=0.55))
    h_arr = np.asarray(h_pil.filter(ImageFilter.GaussianBlur(radius=1.1)), dtype=np.float32) / 255.0
    nrm_im = height_to_normal(h_arr, strength=2.8)
    save_webp(alb_pil, "lakebed_albedo.webp", quality=90)
    save_webp(nrm_im, "lakebed_normal.webp", quality=90, lossless=True)
    return alb_pil


# ==============================================================================
# 6. High-Res 1024x1024 Botanical Foliage Sprays (Sycamore, Weeping Willow, Conifer)
# ==============================================================================
def draw_serrated_sycamore_leaf(draw_a, draw_h, cx, cy, scale, rot, lum):
    """Draws a crisp botanical 5-lobe serrated Platanus leaf with petiole, midribs & relief."""
    lobe_angles = [-1.95, -1.05, 0.0, 1.05, 1.95]
    lobe_lens = [0.56, 0.86, 1.06, 0.86, 0.56]

    # Leaf base at petiole attachment (in world canvas pixels!)
    bx = cx - math.sin(rot) * 14.0 * scale
    by = cy + math.cos(rot) * 14.0 * scale
    sx = cx - math.sin(rot) * 32.0 * scale
    sy = cy + math.cos(rot) * 32.0 * scale
    contour = [(bx, by)]

    steps = 64
    for s in range(steps + 1):
        a = -2.35 + (s / steps) * 4.70
        r = 0.24
        for la, ll in zip(lobe_angles, lobe_lens):
            da = (a - la)
            r = max(r, ll * math.exp(-(da * da) / 0.24))
        teeth = 0.046 * math.sin(s * 2.4) * (0.4 + 0.6 * r)
        rad = (r + teeth) * 56.0 * scale
        lx = math.sin(a) * rad
        ly = 14.0 * scale - math.cos(a) * rad * 0.92
        rx = cx + lx * math.cos(rot) - ly * math.sin(rot)
        ry = cy + lx * math.sin(rot) + ly * math.cos(rot)
        contour.append((rx, ry))

    v_fill = int(np.clip(lum * 242, 70, 252))
    v_vein = int(np.clip(lum * 255, 110, 255))
    v_dark = int(np.clip(lum * 165, 45, 210))

    draw_a.line([(sx, sy), (bx, by)], fill=(148, 140, 122, 245), width=max(2, int(2.4 * scale)))
    draw_a.polygon(contour, fill=(v_fill, v_fill, v_fill, 255), outline=(v_dark, v_dark, v_dark, 255))
    draw_h.polygon(contour, fill=int(130 + lum * 95))

    # 5 Palmate primary veins
    for la, ll in zip(lobe_angles, lobe_lens):
        vlen = ll * 45.0 * scale
        vx = math.sin(la) * vlen
        vy = 14.0 * scale - math.cos(la) * vlen * 0.92
        tx = cx + vx * math.cos(rot) - vy * math.sin(rot)
        ty = cy + vx * math.sin(rot) + vy * math.cos(rot)
        draw_a.line([(bx, by), (tx, ty)], fill=(v_vein, v_vein, v_vein, 215), width=max(1, int(1.5 * scale)))
        draw_h.line([(bx, by), (tx, ty)], fill=35, width=max(1, int(1.8 * scale)))


def bake_foliage_sprays():
    # A. 1024x1024 Sycamore Botanical Branch & Serrated Leaf Spray (neutral luminance for 4-season shader!)
    S = 1024
    alb = Image.new("RGBA", (S, S), (128, 128, 128, 0))
    hgt = Image.new("L", (S, S), 128)
    da = ImageDraw.Draw(alb)
    dh = ImageDraw.Draw(hgt)
    rng = random.Random(606)

    # Fine woody twigs radiating from center so gaps between leaves reveal authentic twigs!
    for k in range(9):
        ang = (k / 9.0) * math.tau + rng.uniform(-0.2, 0.2)
        x0, y0 = S * 0.5, S * 0.52
        x1 = x0 + math.cos(ang) * rng.uniform(220, 340)
        y1 = y0 + math.sin(ang) * rng.uniform(220, 340)
        xm = (x0 + x1) * 0.5 + rng.uniform(-35, 35)
        ym = (y0 + y1) * 0.5 + rng.uniform(-35, 35)
        da.line([(x0, y0), (xm, ym), (x1, y1)], fill=(122, 114, 102, 240), width=6)
        dh.line([(x0, y0), (xm, ym), (x1, y1)], fill=210, width=6)

    # Layer 26 crisp serrated 5-lobe Platanus leaves from deep shaded interior outward to sunlit tips!
    for i in range(26):
        ring = i / 25.0
        ang = i * 2.39996 + rng.uniform(-0.32, 0.32)
        rad = (ring ** 0.58) * 335.0
        lx = S * 0.5 + math.cos(ang) * rad
        ly = S * 0.5 + math.sin(ang) * rad
        lum = 0.46 + ring * 0.52 + rng.uniform(-0.06, 0.06)
        sc = rng.uniform(1.85, 2.65) * (1.08 - ring * 0.22)
        rot = ang + math.pi * 0.5 + rng.uniform(-0.65, 0.65)
        draw_serrated_sycamore_leaf(da, dh, lx, ly, sc, rot, lum)

    alb.save(os.path.join(OUT_DIR, "foliage_sycamore_albedo.png"), "PNG")
    syc_nrm = height_to_normal(np.asarray(hgt, dtype=np.float32) / 255.0, strength=3.0)
    save_webp(syc_nrm, "foliage_sycamore_normal.webp", quality=90, lossless=True)

    # B. 1024x1024 Feathery Weeping Willow (Salix babylonica) Drooping Shoots
    w_alb = Image.new("RGBA", (S, S), (128, 128, 128, 0))
    w_hgt = Image.new("L", (S, S), 128)
    wda = ImageDraw.Draw(w_alb)
    wdh = ImageDraw.Draw(w_hgt)
    wrng = random.Random(707)

    shoots = 18
    for s in range(shoots):
        u = s / (shoots - 1.0)
        top_x = 85 + u * (S - 170) + wrng.uniform(-22, 22)
        top_y = 14 + wrng.uniform(0, 26)
        # Graceful outward fan + slender pendant droop of unequal natural lengths
        arch = (u - 0.5) * 145 + wrng.uniform(-42, 42)
        length = S * (0.56 + 0.36 * math.sin(u * math.pi) + wrng.uniform(-0.12, 0.10))
        length = min(S - 28, max(S * 0.42, length))

        pts = []
        segs = 28
        for k in range(segs + 1):
            f = k / float(segs)
            px = top_x + arch * (0.45 * f + 0.55 * f * f) + math.sin(f * 5.0 + s) * 8.0
            py = top_y + f * length
            pts.append((px, py))

        for k in range(segs):
            w = max(1, int(3.2 * (1.0 - k / float(segs) * 0.65)))
            wda.line([pts[k], pts[k + 1]], fill=(162, 168, 122, 230), width=w)

        # Delicate, finely-tapered lanceolate willow leaflets!
        leaflets = 34
        for k in range(2, leaflets):
            f = k / float(leaflets)
            idx_f = f * segs
            i0 = min(segs - 1, int(idx_f))
            ft = idx_f - i0
            lx = pts[i0][0] * (1 - ft) + pts[i0 + 1][0] * ft
            ly = pts[i0][1] * (1 - ft) + pts[i0 + 1][1] * ft

            side = 1 if (k % 2 == 0) else -1
            l_ang = math.pi * 0.5 + side * wrng.uniform(0.24, 0.54) + (arch / S) * 0.35
            l_len = wrng.uniform(28, 44) * (1.05 - 0.28 * f)
            l_wid = wrng.uniform(4.2, 6.4)
            lum = int(np.clip(145 + (1.0 - f * 0.35) * 98 + wrng.uniform(-16, 16), 95, 252))

            ca, sa = math.cos(l_ang), math.sin(l_ang)
            l_poly = [
                (lx, ly),
                (lx + ca * l_len * 0.35 - sa * l_wid, ly + sa * l_len * 0.35 + ca * l_wid),
                (lx + ca * l_len, ly + sa * l_len),
                (lx + ca * l_len * 0.35 + sa * l_wid, ly + sa * l_len * 0.35 - ca * l_wid),
            ]
            wda.polygon(l_poly, fill=(lum, lum, lum, 250))
            wdh.polygon(l_poly, fill=min(255, lum + 20))

    w_alb.save(os.path.join(OUT_DIR, "foliage_willow_albedo.png"), "PNG")
    wil_nrm = height_to_normal(np.asarray(w_hgt, dtype=np.float32) / 255.0, strength=2.4)
    save_webp(wil_nrm, "foliage_willow_normal.webp", quality=90, lossless=True)

    # C. 512x512 Cedar / Cypress Evergreen Needle Bough Spray (replaces geometric cones!)
    CS = 512
    c_alb = Image.new("RGBA", (CS, CS), (34, 62, 38, 0))
    cda = ImageDraw.Draw(c_alb)
    crng = random.Random(808)

    def needle_sprig(x0, y0, ang, length, depth):
        if depth <= 0 or length < 16:
            return
        x1 = x0 + math.cos(ang) * length
        y1 = y0 + math.sin(ang) * length
        cda.line([(x0, y0), (x1, y1)], fill=(76, 58, 42, 235), width=max(1, depth))

        # Dense evergreen needles along this sprig!
        n_cnt = int(length * 0.55)
        for n in range(2, n_cnt):
            f = n / float(n_cnt)
            nx = x0 + (x1 - x0) * f
            ny = y0 + (y1 - y0) * f
            for side in (-1, 1):
                na = ang + side * crng.uniform(0.45, 0.88)
                nlen = crng.uniform(11, 22) * (1.1 - 0.35 * f)
                g_lum = int(crng.uniform(46, 88) * (0.78 + 0.35 * f))
                r_lum = int(g_lum * 0.56)
                b_lum = int(g_lum * 0.62)
                cda.line(
                    [(nx, ny), (nx + math.cos(na) * nlen, ny + math.sin(na) * nlen)],
                    fill=(r_lum, g_lum, b_lum, 245),
                    width=2,
                )

        if depth > 1:
            for s in (-1, 1):
                for frac in (0.35, 0.68):
                    bx = x0 + (x1 - x0) * frac
                    by = y0 + (y1 - y0) * frac
                    needle_sprig(bx, by, ang + s * crng.uniform(0.48, 0.72), length * 0.56, depth - 1)
            needle_sprig(x1, y1, ang + crng.uniform(-0.15, 0.15), length * 0.62, depth - 1)

    # Fan of 5 main cedar/cypress bough plumes growing outward from base (CS*0.5, CS*0.90)
    for m in range(-2, 3):
        base_ang = -math.pi * 0.5 + m * 0.34 + crng.uniform(-0.08, 0.08)
        needle_sprig(CS * 0.5, CS * 0.90, base_ang, 185 - abs(m) * 18, 3)

    c_alb.save(os.path.join(OUT_DIR, "foliage_conifer_albedo.png"), "PNG")

    # D. 512x256 Overlapping Cycloid Fish Scale Micro-Normal Map (for 3D Clearcoat Koi!)
    FW, FH = 512, 256
    yy, xx = np.mgrid[0:FH, 0:FW].astype(np.float32)
    # Body region u in [0.22..0.86], fin rays in u < 0.24
    u_fish = xx / float(FW)
    cols_sc = 34.0
    rows_sc = 18.0
    row_f = (yy / FH) * rows_sc
    row_i = np.floor(row_f)
    col_f = (xx / FW) * cols_sc + (row_i % 2.0) * 0.5
    du = (col_f - np.floor(col_f)) - 0.5
    dv = (row_f - row_i) - 0.5
    scale_dome = np.sqrt(np.maximum(0.0, 1.0 - (du * 1.65) ** 2 - (dv * 1.65) ** 2))
    body_mask = np.clip((u_fish - 0.22) / 0.08, 0.0, 1.0) * np.clip((0.86 - u_fish) / 0.06, 0.0, 1.0)
    # Radiating caudal fin rays on tail u < 0.24
    fin_rays = 0.5 + 0.5 * np.sin((yy / FH - 0.5) * 95.0)
    fin_mask = np.clip((0.25 - u_fish) / 0.06, 0.0, 1.0)
    fish_h = scale_dome * 0.65 * body_mask + fin_rays * 0.35 * fin_mask
    fish_nrm = height_to_normal(fish_h, strength=2.4)
    save_webp(fish_nrm, "fish_scales_normal.webp", quality=92, lossless=True)

    return alb, w_alb, c_alb


def main():
    print("Baking quarry stone masonry...")
    st = bake_quarry_stone()
    print("Baking weathered aggregate concrete...")
    co = bake_weathered_concrete()
    print("Baking exfoliating Platanus bark + lime whitewash...")
    bk = bake_platanus_bark()
    print("Baking glazed ceramic roof tiles & weathered timber...")
    ti, wd = bake_glazed_tile_and_timber()
    print("Baking natural river silt & cobble lakebed...")
    lb = bake_natural_lakebed()
    print("Baking 1024px botanical Sycamore, Willow & Conifer foliage sprays...")
    syc, wil, con = bake_foliage_sprays()

    # Build visual verification contact sheet
    sheet = Image.new("RGB", (1200, 600), (24, 28, 30))
    thumbs = [
        st.resize((300, 300)),
        bk.resize((300, 300)),
        ti.resize((300, 300)),
        lb.resize((300, 300)),
        co.resize((300, 300)),
        syc.resize((300, 300)),
        wil.resize((300, 300)),
        con.resize((300, 300)),
    ]
    for idx, th in enumerate(thumbs):
         col = idx % 4
         row = idx // 4
         bg = Image.new("RGB", (300, 300), (30, 42, 46))
         if th.mode == "RGBA":
             bg.paste(th, (0, 0), th)
         else:
             bg.paste(th, (0, 0))
         sheet.paste(bg, (col * 300, row * 300))
    sheet.save(PREVIEW_PATH, "PNG")
    total_kb = sum(os.path.getsize(os.path.join(OUT_DIR, f)) for f in os.listdir(OUT_DIR)) / 1024.0
    print(f"DONE! Baked {len(os.listdir(OUT_DIR))} PBR maps ({total_kb:.1f} KB total) -> {OUT_DIR}")


if __name__ == "__main__":
    main()
