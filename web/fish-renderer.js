(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.FishRenderer = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  // =========================================================================
  // BESPOKE HIGH-DETAIL REALISTIC MINIATURE FISH RENDERER
  // Completely replaces legacy flat sprites with high-resolution procedural
  // top-down koi, ranchu, ryukin goldfish, crucian, grass carp, guppy & betta
  // featuring subtle scale shimmer, translucent veined silk fins, dorsal
  // 3D highlight ridges, barbels, and seamless 22-strip spine animation.
  // =========================================================================

  const SPECIES = [
    { id: "koi", name: "锦鲤", desc: "红白/三色/黄金/丹顶", defaultCount: 20, max: 50, baseLen: 72, speed: 46, motionId: "koi" },
    { id: "goldfish", name: "琉金金鱼", desc: "圆身长纱蝶尾", defaultCount: 8, max: 30, baseLen: 56, speed: 36, motionId: "goldfish" },
    { id: "ranchu", name: "红白兰寿", desc: "福气圆身短尾", defaultCount: 5, max: 20, baseLen: 50, speed: 30, motionId: "ranchu" },
    { id: "crucian", name: "银鲫", desc: "湖底清雅银鳞", defaultCount: 6, max: 25, baseLen: 58, speed: 42, motionId: "crucian" },
    { id: "grasscarp", name: "青草鱼", desc: "修长青背健游", defaultCount: 4, max: 16, baseLen: 80, speed: 52, motionId: "grasscarp" },
    { id: "guppy", name: "孔雀鱼", desc: "玲珑彩扇尾", defaultCount: 5, max: 25, baseLen: 38, speed: 38, motionId: "guppy" },
    { id: "betta", name: "星夜斗鱼", desc: "蓝红流光半月鳍", defaultCount: 4, max: 18, baseLen: 54, speed: 34, motionId: "betta" },
  ];

  const SPECIES_MAP = Object.fromEntries(SPECIES.map((s) => [s.id, s]));

  function defaults() {
    return Object.fromEntries(SPECIES.map((s) => [s.id, s.defaultCount]));
  }

  function nameFor(id) {
    return SPECIES_MAP[id]?.name || "锦鲤";
  }

  function metaFor(id) {
    return SPECIES_MAP[id] || SPECIES[0];
  }

  // Draw organic translucent fin with fine radiating fin rays
  function drawSilkFin(g, pathFn, colorInner, colorOuter, rayOrigin, rayAngles, rayLen) {
    g.save();
    pathFn(g);
    const grad = g.createRadialGradient(rayOrigin[0], rayOrigin[1], 2, rayOrigin[0], rayOrigin[1], rayLen);
    grad.addColorStop(0, colorInner);
    grad.addColorStop(1, colorOuter);
    g.fillStyle = grad;
    g.fill();
    g.clip();
    g.strokeStyle = "rgba(255, 252, 245, 0.28)";
    g.lineWidth = 0.85;
    rayAngles.forEach((a) => {
      g.beginPath();
      g.moveTo(rayOrigin[0], rayOrigin[1]);
      g.lineTo(rayOrigin[0] + Math.cos(a) * rayLen * 1.1, rayOrigin[1] + Math.sin(a) * rayLen * 1.1);
      g.stroke();
    });
    g.restore();
  }

  // Draw delicate scale lattice inside clipped fish body
  function drawScaleShimmer(g, cx, cy, halfLen, halfWid, alpha) {
    g.save();
    g.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
    g.lineWidth = 0.7;
    const stepX = 8.5, stepY = 7.2;
    for (let x = cx - halfLen * 0.65; x < cx + halfLen * 0.45; x += stepX) {
      for (let y = cy - halfWid * 0.85; y < cy + halfWid * 0.85; y += stepY) {
        const ox = ((Math.round((y - cy) / stepY) % 2) ? stepX * 0.5 : 0);
        g.beginPath();
        g.arc(x + ox, y, 4.3, -Math.PI * 0.36, Math.PI * 0.36);
        g.stroke();
      }
    }
    g.restore();
  }

  // Bake high-resolution horizontal fish sprite (nose pointing RIGHT at x ~ 228, tail at x ~ 18)
  function bakeFishSprite(speciesId, variantIndex = 0, customPaintCanvas = null) {
    const W = 256, H = 128;
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const g = c.getContext("2d");
    const cy = H * 0.5;

    // Palette & anatomy profiles per species
    const koiVariants = [
      // 0: Kohaku (Ivory white + vibrant vermilion red patches)
      { bodyA: "#fffdf8", bodyB: "#ebe5d8", bodyC: "#cbc2b2", finIn: "rgba(255,250,242,0.82)", finOut: "rgba(255,250,242,0.18)",
        spots: [[192, 0, 22, 16, "#e34222"], [140, -4, 30, 18, "#d93718"], [92, 5, 20, 12, "#e04020"]] },
      // 1: Taisho Sanke (White + vermilion + ink sumi black accents)
      { bodyA: "#fffdf9", bodyB: "#ece7dc", bodyC: "#cec6b7", finIn: "rgba(255,252,246,0.80)", finOut: "rgba(240,236,228,0.16)",
        spots: [[182, 3, 24, 15, "#e03d1f"], [130, -6, 22, 14, "#df3b1d"], [152, 7, 13, 8, "#1e2226"], [104, -5, 11, 7, "#23282e"], [76, 3, 9, 5, "#1f2328"]] },
      // 2: Yamabuki Ogon (Luminous metallic gold koi)
      { bodyA: "#ffe994", bodyB: "#f2b830", bodyC: "#c47d12", finIn: "rgba(255,226,125,0.82)", finOut: "rgba(255,214,96,0.16)",
        spots: [[160, 0, 56, 16, "rgba(255,244,185,0.42)"]] },
      // 3: Tancho (Pure snow white with iconic crimson crown circle)
      { bodyA: "#ffffff", bodyB: "#f0eee9", bodyC: "#cfd0cc", finIn: "rgba(255,255,255,0.84)", finOut: "rgba(255,255,255,0.18)",
        spots: [[204, 0, 11.5, 10.5, "#e02d1b"]] },
      // 4: Showa / Orange-gold flame koi
      { bodyA: "#ffb961", bodyB: "#e86e24", bodyC: "#ad3b0e", finIn: "rgba(255,196,122,0.80)", finOut: "rgba(255,168,88,0.16)",
        spots: [[170, -3, 26, 14, "#fff8ee"], [118, 4, 24, 13, "#202328"], [86, -3, 16, 9, "#fff6ea"]] },
    ];

    let shape = { nose: 224, tailBase: 64, maxHalfH: 23, finX: 170, finLen: 44, tailLen: 54, tailSpread: 30, barbels: true };
    let pal = koiVariants[variantIndex % koiVariants.length];

    if (speciesId === "goldfish") {
      shape = { nose: 212, tailBase: 92, maxHalfH: 27, finX: 162, finLen: 38, tailLen: 78, tailSpread: 44, barbels: false };
      pal = variantIndex % 2 === 0
        ? { bodyA: "#ffaf5a", bodyB: "#ec5d22", bodyC: "#b5330e", finIn: "rgba(255,182,115,0.78)", finOut: "rgba(255,235,215,0.16)", spots: [[176, 0, 26, 18, "#fff7ef"]] }
        : { bodyA: "#fffaf2", bodyB: "#f2ece2", bodyC: "#d2c8ba", finIn: "rgba(255,152,96,0.72)", finOut: "rgba(255,244,235,0.15)", spots: [[194, 0, 18, 15, "#ea4d22"], [142, 2, 26, 18, "#e64a1f"]] };
    } else if (speciesId === "ranchu") {
      shape = { nose: 204, tailBase: 86, maxHalfH: 31, finX: 150, finLen: 30, tailLen: 42, tailSpread: 32, barbels: false };
      pal = variantIndex % 2 === 0
        ? { bodyA: "#fffdf8", bodyB: "#eee8dc", bodyC: "#cfc6b6", finIn: "rgba(255,250,242,0.78)", finOut: "rgba(255,250,242,0.16)", spots: [[196, 0, 15, 16, "#e54120"], [144, 0, 28, 22, "#e85428"]] }
        : { bodyA: "#ffd078", bodyB: "#ef822a", bodyC: "#b84b10", finIn: "rgba(255,210,136,0.75)", finOut: "rgba(255,220,160,0.16)", spots: [[196, 0, 14, 15, "#e84a1e"]] };
    } else if (speciesId === "crucian") {
      shape = { nose: 222, tailBase: 66, maxHalfH: 22, finX: 168, finLen: 34, tailLen: 48, tailSpread: 26, barbels: false };
      pal = { bodyA: "#d5ddd6", bodyB: "#8a9a90", bodyC: "#4e5e56", finIn: "rgba(195,210,202,0.72)", finOut: "rgba(175,195,188,0.14)", spots: [[155, 0, 52, 12, "rgba(235,246,240,0.28)"]] };
    } else if (speciesId === "grasscarp") {
      shape = { nose: 234, tailBase: 58, maxHalfH: 18, finX: 176, finLen: 36, tailLen: 46, tailSpread: 24, barbels: false };
      pal = { bodyA: "#9db08e", bodyB: "#5a7052", bodyC: "#31422e", finIn: "rgba(155,172,145,0.68)", finOut: "rgba(130,150,122,0.14)", spots: [[160, 0, 62, 10, "rgba(218,232,196,0.22)"]] };
    } else if (speciesId === "guppy") {
      shape = { nose: 214, tailBase: 102, maxHalfH: 15, finX: 170, finLen: 26, tailLen: 82, tailSpread: 40, barbels: false };
      pal = variantIndex % 2 === 0
        ? { bodyA: "#8ee6f5", bodyB: "#3ea2d4", bodyC: "#1e5b8c", finIn: "rgba(255,160,92,0.86)", finOut: "rgba(120,218,255,0.28)", spots: [[138, 0, 26, 10, "#ff994a"]] }
        : { bodyA: "#ffda82", bodyB: "#ee6e5a", bodyC: "#a82d38", finIn: "rgba(255,105,135,0.88)", finOut: "rgba(255,212,112,0.26)", spots: [[148, 0, 22, 9, "#ffe18a"]] };
    } else if (speciesId === "betta") {
      shape = { nose: 218, tailBase: 98, maxHalfH: 17, finX: 174, finLen: 38, tailLen: 86, tailSpread: 48, barbels: false };
      pal = variantIndex % 2 === 0
        ? { bodyA: "#4d98ff", bodyB: "#2047b8", bodyC: "#101f66", finIn: "rgba(222,52,96,0.88)", finOut: "rgba(82,168,255,0.28)", spots: [[160, 0, 32, 11, "rgba(128,220,255,0.45)"]] }
        : { bodyA: "#ff728a", bodyB: "#c81d46", bodyC: "#690c26", finIn: "rgba(255,95,128,0.88)", finOut: "rgba(255,212,226,0.24)", spots: [[165, 0, 28, 10, "rgba(255,195,215,0.38)"]] };
    }

    // 1. Pectoral fins (top & bottom translucent silk wings)
    [-1, 1].forEach((dir) => {
      drawSilkFin(
        g,
        (ctx) => {
          ctx.beginPath();
          ctx.moveTo(shape.finX + 12, cy + dir * (shape.maxHalfH * 0.58));
          ctx.bezierCurveTo(
            shape.finX + 4, cy + dir * (shape.maxHalfH + shape.finLen * 0.72),
            shape.finX - shape.finLen * 0.72, cy + dir * (shape.maxHalfH + shape.finLen * 0.62),
            shape.finX - shape.finLen * 0.88, cy + dir * (shape.maxHalfH * 0.72)
          );
          ctx.quadraticCurveTo(shape.finX - shape.finLen * 0.25, cy + dir * (shape.maxHalfH * 0.55), shape.finX + 12, cy + dir * (shape.maxHalfH * 0.58));
          ctx.closePath();
        },
        pal.finIn,
        pal.finOut,
        [shape.finX, cy + dir * shape.maxHalfH * 0.55],
        [-2.4, -2.1, -1.8, -1.5, -1.2].map((a) => (dir > 0 ? -a : a)),
        shape.finLen * 1.1
      );
    });

    // Small pelvic fins mid-body
    [-1, 1].forEach((dir) => {
      drawSilkFin(
        g,
        (ctx) => {
          const px = shape.tailBase + (shape.finX - shape.tailBase) * 0.48;
          ctx.beginPath();
          ctx.moveTo(px + 6, cy + dir * (shape.maxHalfH * 0.45));
          ctx.quadraticCurveTo(px - 10, cy + dir * (shape.maxHalfH * 1.25), px - 22, cy + dir * (shape.maxHalfH * 0.65));
          ctx.closePath();
        },
        pal.finIn,
        pal.finOut,
        [shape.tailBase + 40, cy + dir * shape.maxHalfH * 0.45],
        [dir * 2.2, dir * 2.5],
        24
      );
    });

    // 2. Caudal (tail) flowing silk fin
    drawSilkFin(
      g,
      (ctx) => {
        const tx = shape.tailBase + 4;
        const tipX = Math.max(4, tx - shape.tailLen);
        ctx.beginPath();
        ctx.moveTo(tx, cy - 4);
        ctx.bezierCurveTo(tx - shape.tailLen * 0.45, cy - shape.tailSpread * 0.72, tipX + 8, cy - shape.tailSpread, tipX, cy - shape.tailSpread * 0.85);
        if (speciesId === "betta" || speciesId === "guppy") {
          ctx.quadraticCurveTo(tipX - 8, cy, tipX, cy + shape.tailSpread * 0.85);
        } else {
          ctx.quadraticCurveTo(tipX + shape.tailLen * 0.34, cy, tipX, cy + shape.tailSpread * 0.85);
        }
        ctx.bezierCurveTo(tipX + 8, cy + shape.tailSpread, tx - shape.tailLen * 0.45, cy + shape.tailSpread * 0.72, tx, cy + 4);
        ctx.closePath();
      },
      pal.finIn,
      pal.finOut,
      [shape.tailBase + 4, cy],
      [-2.6, -2.8, -3.0, 3.14, 3.0, 2.8, 2.6],
      shape.tailLen * 1.15
    );

    // 3. Delicate koi barbels (whiskers)
    if (shape.barbels) {
      g.strokeStyle = "rgba(255, 240, 215, 0.78)";
      g.lineWidth = 1.4;
      [-1, 1].forEach((dir) => {
        g.beginPath();
        g.moveTo(shape.nose - 4, cy + dir * 5);
        g.quadraticCurveTo(shape.nose + 5, cy + dir * 11, shape.nose + 10, cy + dir * 13);
        g.stroke();
      });
    }

    // 4. Sculpted organic body silhouette
    function traceBody(ctx) {
      const midX = (shape.nose + shape.tailBase) * 0.56;
      ctx.beginPath();
      ctx.moveTo(shape.nose, cy);
      ctx.bezierCurveTo(
        shape.nose - 6, cy - shape.maxHalfH * 0.92,
        midX + 18, cy - shape.maxHalfH * 1.05,
        shape.tailBase, cy - 4.5
      );
      ctx.lineTo(shape.tailBase, cy + 4.5);
      ctx.bezierCurveTo(
        midX + 18, cy + shape.maxHalfH * 1.05,
        shape.nose - 6, cy + shape.maxHalfH * 0.92,
        shape.nose, cy
      );
      ctx.closePath();
    }

    traceBody(g);
    const bodyGrad = g.createLinearGradient(shape.nose, cy - shape.maxHalfH, shape.tailBase, cy + shape.maxHalfH);
    bodyGrad.addColorStop(0, pal.bodyA);
    bodyGrad.addColorStop(0.55, pal.bodyB);
    bodyGrad.addColorStop(1, pal.bodyC);
    g.fillStyle = bodyGrad;
    g.fill();

    // 5. Markings, scale shimmer, custom paint overlay & 3D dorsal sheen
    g.save();
    traceBody(g);
    g.clip();

    if (customPaintCanvas) {
      g.drawImage(customPaintCanvas, 0, 0, W, H);
    } else {
      pal.spots.forEach(([sx, sy, rx, ry, col]) => {
        g.fillStyle = col;
        g.beginPath();
        g.ellipse(sx, cy + sy, rx, ry, 0.08, 0, Math.PI * 2);
        g.fill();
      });
    }

    drawScaleShimmer(g, (shape.nose + shape.tailBase) * 0.52, cy, (shape.nose - shape.tailBase) * 0.5, shape.maxHalfH, 0.16);

    // Subtle 3D cylindrical body shading (top-lit sunlit back, shaded flanks)
    const vol = g.createLinearGradient(0, cy - shape.maxHalfH, 0, cy + shape.maxHalfH);
    vol.addColorStop(0, "rgba(255, 255, 250, 0.30)");
    vol.addColorStop(0.28, "rgba(255, 255, 255, 0.08)");
    vol.addColorStop(0.75, "rgba(0, 0, 0, 0.04)");
    vol.addColorStop(1, "rgba(18, 28, 32, 0.32)");
    g.fillStyle = vol;
    g.fillRect(0, 0, W, H);

    // Translucent dorsal fin spine ridge
    g.strokeStyle = "rgba(255, 252, 246, 0.44)";
    g.lineWidth = 2.6;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(shape.finX - 8, cy - 0.5);
    g.lineTo(shape.tailBase + 18, cy - 0.5);
    g.stroke();
    g.restore();

    // 6. Crisp glossy eyes
    const eyeX = shape.nose - 17;
    const eyeY = shape.maxHalfH * 0.46;
    [-1, 1].forEach((dir) => {
      g.fillStyle = "#161a1d";
      g.beginPath(); g.arc(eyeX, cy + dir * eyeY, 2.8, 0, Math.PI * 2); g.fill();
      g.fillStyle = "rgba(255,255,255,0.85)";
      g.beginPath(); g.arc(eyeX + 0.8, cy + dir * eyeY - 0.8, 1.0, 0, Math.PI * 2); g.fill();
    });

    return c;
  }

  function createLibrary() {
    const cache = {};
    SPECIES.forEach((sp) => {
      const count = sp.id === "koi" ? 5 : 2;
      cache[sp.id] = Array.from({ length: count }, (_, i) => bakeFishSprite(sp.id, i));
    });

    function getSprite(speciesId, variant) {
      const arr = cache[speciesId] || cache.koi;
      return arr[Math.abs(variant | 0) % arr.length];
    }

    function createCustomSprite(speciesId, dataUrl, onReady) {
      const img = new Image();
      img.onload = () => {
        const baked = bakeFishSprite(speciesId || "koi", 0, img);
        onReady(baked);
      };
      img.src = dataUrl;
    }

    // Draw underwater cast shadow onto the clear pebble lake bed (separate pass
    // so shadows truly lie ON the seabed beneath deeper fish for 3D depth parallax!)
    function drawBedShadow(ctx, fish, perspScale, sunShiftX, sunShiftY, shadowStrength = 1.0) {
      if (shadowStrength <= 0.02) return;
      const meta = metaFor(fish.species);
      const len = meta.baseLen * fish.scale * perspScale;
      // Higher fish (smaller depth, near surface) cast shadows farther away & softer on the lake bed
      const heightAboveBed = 1.25 - (fish.depth != null ? fish.depth : 0.45);
      const sx = sunShiftX * perspScale * (0.7 + heightAboveBed * 1.15);
      const sy = sunShiftY * perspScale * (0.7 + heightAboveBed * 1.15);
      const blurScale = 1.0 + heightAboveBed * 0.25;
      const alpha = Math.max(0.06, (0.32 - heightAboveBed * 0.12) * shadowStrength);

      ctx.save();
      ctx.translate(fish.x + sx, fish.y + sy);
      ctx.rotate(fish.a);
      ctx.fillStyle = `rgba(6, 20, 24, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(-len * 0.08, 0, len * 0.42 * blurScale, len * 0.145 * blurScale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Draw a swimming fish submerged inside crystal-clear water (with depth-based
    // perspective scaling & shadow darkening under overhanging stone discs)
    function drawSwimming(ctx, fish, perspScale, underShadow, qualityStrips) {
      const sprite = fish.customSprite || getSprite(fish.species, fish.variant);
      const meta = metaFor(fish.species);
      const depth = fish.depth != null ? fish.depth : 0.45; // 0.15 = near surface, 0.85 = deep near seabed
      const depthScale = 1 - depth * 0.14;
      const len = meta.baseLen * fish.scale * perspScale * depthScale;
      const bounds = { x0: -len * 0.56, x1: len * 0.44 };

      ctx.save();
      ctx.translate(fish.x, fish.y);
      ctx.rotate(fish.a);
      // Submerged optical attenuation: surface fish are crisp & bright; deeper fish blend softly into clear water
      const baseAlpha = 0.94 - depth * 0.28;
      ctx.globalAlpha = underShadow ? baseAlpha * 0.52 : baseAlpha;
      if (typeof PondFishMotion !== "undefined") {
        PondFishMotion.draw(ctx, sprite, fish.motion, meta.motionId, bounds, qualityStrips || 18);
      } else {
        const h = len * (sprite.height / sprite.width);
        ctx.drawImage(sprite, bounds.x0, -h / 2, len, h);
      }
      ctx.restore();
    }

    function thumbnailDataUrl(speciesId, variant = 0) {
      return getSprite(speciesId, variant).toDataURL("image/png");
    }

    return {
      SPECIES,
      defaults,
      nameFor,
      metaFor,
      getSprite,
      bakeFishSprite,
      createCustomSprite,
      drawBedShadow,
      drawSwimming,
      thumbnailDataUrl,
    };
  }

  return { SPECIES, defaults, nameFor, metaFor, createLibrary };
});
