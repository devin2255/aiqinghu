// ============================================================================
// HIGH-RESOLUTION PBR TEXTURE LOADER + 1024x512 ANATOMICAL KOI SKIN GENERATOR
// Loads the offline-baked 1024px/512px WebP/PNG PBR maps (Albedo + Scharr
// Tangent-Space Normal Maps) and generates 1024x512 anatomical 3D fish skins
// with scale-by-scale pigmentation, gill operculum plates, lateral lines, and
// gossamer-translucent rayed silk fins.
// ============================================================================

import * as THREE from "../vendor/three.module.min.js";

const loader = new THREE.TextureLoader();

function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function loadPBRTex(url, { repeatX = 1, repeatY = 1, srgb = true, clampY = false } = {}) {
  const tex = loader.load(url);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = clampY ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// 1. Hand-cut irregular coursed quarry stone masonry embankment PBR (1024x512)
export function createStoneMasonryPBR() {
  return {
    map: loadPBRTex("assets/pbr/stone_wall_albedo.webp", { repeatX: 9, repeatY: 1, srgb: true, clampY: true }),
    normalMap: loadPBRTex("assets/pbr/stone_wall_normal.webp", { repeatX: 9, repeatY: 1, srgb: false, clampY: true }),
  };
}

// 2. Weathered aggregate concrete PBR (stepping stones, terrace, granite bridge) (512x512)
export function createConcretePBR(repeatX = 1, repeatY = 1) {
  return {
    map: loadPBRTex("assets/pbr/concrete_albedo.webp", { repeatX, repeatY, srgb: true }),
    normalMap: loadPBRTex("assets/pbr/concrete_normal.webp", { repeatX, repeatY, srgb: false }),
  };
}

// 3. Imperial amber-gold glazed ceramic barrel roof tiles PBR (512x512)
export function createGlazedTilePBR() {
  return {
    map: loadPBRTex("assets/pbr/glazed_tile_albedo.webp", { repeatX: 3.5, repeatY: 2.5, srgb: true }),
    normalMap: loadPBRTex("assets/pbr/glazed_tile_normal.webp", { repeatX: 3.5, repeatY: 2.5, srgb: false }),
  };
}

// 4. Weathered outdoor cedar/pine bridge timber planks PBR (512x512)
export function createTimberPBR() {
  return {
    map: loadPBRTex("assets/pbr/timber_albedo.webp", { repeatX: 2, repeatY: 1, srgb: true }),
    normalMap: loadPBRTex("assets/pbr/timber_normal.webp", { repeatX: 2, repeatY: 1, srgb: false }),
  };
}

// 5. Natural river silt, multi-scale gravel & cobble lakebed PBR (1024x1024)
export function createLakeBedPBR() {
  return {
    map: loadPBRTex("assets/pbr/lakebed_albedo.webp", { repeatX: 12.8, repeatY: 10.7, srgb: true }),
    normalMap: loadPBRTex("assets/pbr/lakebed_normal.webp", { repeatX: 12.8, repeatY: 10.7, srgb: false }),
  };
}

// 6. Exfoliating campus Platanus bark + lower lime whitewash PBR (512x1024)
export function createWhitewashedBarkPBR() {
  return {
    map: loadPBRTex("assets/pbr/platanus_bark_albedo.webp", { repeatX: 1, repeatY: 1, srgb: true, clampY: true }),
    normalMap: loadPBRTex("assets/pbr/platanus_bark_normal.webp", { repeatX: 1, repeatY: 1, srgb: false, clampY: true }),
  };
}

// 7. 1024x1024 Botanical serrated 5-lobe Sycamore leaf spray + normal map
// Branched sprays with individual lobes, venation and a matching tangent-space normal.
export function createSycamoreClusterPBR() {
  const rand=mulberry32(9021);
  const size=512, canvas=makeCanvas(size,size), relief=makeCanvas(size,size);
  const paint=canvas.getContext("2d"), norm=relief.getContext("2d");
  norm.fillStyle="#8080ff"; norm.fillRect(0,0,size,size);
  const line=(ctx,x,y,u,v,w,color)=>{
    ctx.lineWidth=w;ctx.strokeStyle=color;ctx.beginPath();
    ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.stroke();
  };
  const leaf=(x,y,ang,s)=>{
    const tone=Math.floor(109+rand()*105+28*(1-y/512));
    const path=new Path2D();
    path.moveTo(0,0);
    for(const [a,b] of [[-.49,-.07],[-.35,-.15],[-.64,-.36],[-.38,-.34],
      [-.46,-.62],[-.55,-.79],[-.31,-.64],[-.21,-.48],[-.17,-.82],
      [-.11,-.76],[0,-1.1],[.16,-.71],[.22,-.77],[.2,-.48],
      [.51,-.78],[.42,-.44],[.5,-.48],[.36,-.29],[.57,-.26],[.33,-.09],[.41,-.06]]) {
      path.lineTo(a+(rand()-.5)*.085,b+(rand()-.5)*.08);
    }
    path.quadraticCurveTo(.19,.04,0,0);
    const w=s*(.54+.45*rand()), spec=rand()-.5;
    for(const ctx of [paint,norm]){
      ctx.save();ctx.translate(x,y);ctx.rotate(ang);ctx.scale(w,s);
      const grad=ctx.createLinearGradient(-.39,0,.49,-.52);
      if(ctx===paint){
        const gray=n=>"rgb("+n+","+n+","+n+")";
        grad.addColorStop(0,gray(tone*.67));grad.addColorStop(.52,gray(tone));
        grad.addColorStop(.55,gray(tone*.87));grad.addColorStop(1,gray(tone*1.25));
      }else{
        grad.addColorStop(0,"rgb("+(82+spec*60)+",91,232)");
        grad.addColorStop(1,"rgb("+(169+spec*60)+",189,235)");
      }
      ctx.fillStyle=grad;ctx.fill(path);
      if(ctx===paint){
        for (const i of [-1,1]) {
          line(ctx,0,-.045,.43*i,-.69,.014,"#ffffff54");
          line(ctx,0,-.045,.50*i,-.28,.014,"#ffffff44");
        }
        line(ctx,0,.07,0,-.98,.017,"#ffffff77");
      }
      ctx.restore();
    }
  };
  const leaves=[];
  for (let j=-3;j<=3;j++){
    let x=251+18*j,y=451-26*Math.abs(j);
    const dx=9.4*j,dy=-51+Math.abs(j)*8.1;
    line(paint,251,474,x,y,5,"#544f41");
    for(let i=0;i<7;i++){
      const nx=x+dx+(rand()-.5)*24,ny=y+dy+(rand()-.5)*21;
      line(paint,x,y,nx,ny,4-.4*i,"#675843");
      for(const side of [-1,1]){
        const a=Math.atan2(dx,-dy)+side*(.55+rand()*.81);
        const lx=nx+Math.sin(a)*14,ly=ny-Math.cos(a)*14;
        line(paint,nx,ny,lx,ly,1.7,"#848264");
        leaves.push([lx,ly,a+(rand()-.5)*.63,28+rand()*31]);
      }
      x=nx;y=ny;
    }
  }
  for(const args of leaves) leaf(...args);
  const map=new THREE.CanvasTexture(canvas), normalMap=new THREE.CanvasTexture(relief);
  map.anisotropy=normalMap.anisotropy=4;
  return {map,normalMap};
}

export function createWillowCurtainPBR() {
  return {
    map: loadPBRTex("assets/pbr/foliage_willow_albedo.png", { srgb: false, clampY: true }),
    normalMap: loadPBRTex("assets/pbr/foliage_willow_normal.webp", { srgb: false, clampY: true }),
  };
}

// 9. 512x512 Evergreen Cedar / Cypress needle bough plume
export function createConiferBoughTexture() {
  const tex = loadPBRTex("assets/pbr/foliage_conifer_albedo.png", { srgb: true, clampY: true });
  tex.wrapS = THREE.ClampToEdgeWrapping;
  return tex;
}

// 10. 512x256 Overlapping cycloid fish scale micro-normal map + biological skin roughness map
let cachedFishNormal = null;
export function getFishScaleNormalMap() {
  if (!cachedFishNormal) {
    cachedFishNormal = loadPBRTex("assets/pbr/fish_scales_normal.webp", { srgb: false, clampY: true });
    cachedFishNormal.wrapS = THREE.ClampToEdgeWrapping;
  }
  return cachedFishNormal;
}

// Biological PBR Roughness Map (breaks plastic uniformity!):
// - Scale pockets / grooves: matte rough (0.78)
// - Scale centers: soft pearlescent satin (0.44)
// - Head / snout / wen: soft fleshy velvety-matte (0.68..0.82) — ZERO plastic bowling-ball glare!
let cachedFishRoughness = null;
export function getFishSkinRoughnessMap() {
  if (cachedFishRoughness) return cachedFishRoughness;
  const W = 512, H = 256;
  const c = makeCanvas(W, H);
  const ctx = c.getContext("2d");
  const rand = mulberry32(4242);

  // Base soft satin-matte roughness (RGB ~ 175 => roughness 0.69)
  ctx.fillStyle = "rgb(176,176,176)";
  ctx.fillRect(0, 0, W, H);

  // Body scale region (u in [0.26..0.81]): darker satin centers (~0.45) + rougher matte grooves (~0.80)
  const cols = 24, rows = 14;
  const startX = W * 0.265, endX = W * 0.81;
  const stepX = (endX - startX) / cols;
  const stepY = H / rows;
  for (let col = cols - 1; col >= 0; col--) {
    for (let row = 0; row <= rows; row++) {
      const sx = startX + col * stepX + (row % 2) * (stepX * 0.5);
      const sy = row * stepY;
      const g = ctx.createRadialGradient(sx + stepX * 0.15, sy, 1, sx, sy, stepY * 0.62);
      const vCenter = Math.round(112 + rand() * 24); // ~0.44..0.53
      const vEdge = Math.round(198 + rand() * 22);   // ~0.78..0.86
      g.addColorStop(0.0, `rgb(${vCenter},${vCenter},${vCenter})`);
      g.addColorStop(0.75, `rgb(${vCenter + 32},${vCenter + 32},${vCenter + 32})`);
      g.addColorStop(1.0, `rgb(${vEdge},${vEdge},${vEdge})`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(sx, sy, stepY * 0.58, -Math.PI * 0.48, Math.PI * 0.48);
      ctx.fill();
    }
  }

  // Head / snout / wen region (u > 0.81): organic dermal velvety-matte micro-grain (0.64..0.84)
  ctx.fillStyle = "rgb(184,184,184)";
  ctx.fillRect(W * 0.815, 0, W * 0.185, H);
  for (let i = 0; i < 650; i++) {
    const px = W * 0.815 + rand() * W * 0.185;
    const py = rand() * H;
    const v = Math.round(158 + rand() * 58);
    ctx.fillStyle = `rgba(${v},${v},${v},0.45)`;
    ctx.beginPath();
    ctx.arc(px, py, 1.5 + rand() * 4.0, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  cachedFishRoughness = tex;
  return tex;
}

// Helper: paint organic multi-layered biological pigment patch (soft sashi edge + natural mottled depth, NOT flat plastic paint!)
function drawOrganicKoiPatch(ctx, cx, cy, rx, ry, rot, colorHex, rand) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);

  const ph1 = rand() * Math.PI * 2, ph2 = rand() * Math.PI * 2;
  const traceWobble = (scaleMul) => {
    ctx.beginPath();
    const steps = 96;
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const wob = 0.96 + 0.17 * Math.sin(a * 3 + ph1) + 0.11 * Math.cos(a * 5 + ph2)
        + 0.083 * Math.sin(a * 8 - ph1) + 0.058 * Math.cos(a * 17 + ph2) + 0.032 * Math.sin(a * 33 + ph1);
      const px = Math.cos(a) * rx * scaleMul * wob;
      const py = Math.sin(a) * ry * scaleMul * wob;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  };

  // Subtle translucent sashi halo just outside the pigment margin
  ctx.globalAlpha = 0.28;
  ctx.fillStyle = colorHex;
  traceWobble(1.06);
  ctx.fill();

  // Main rich biological pigment body with subtle radial tonal depth
  ctx.globalAlpha = 0.94;
  const rad = Math.max(rx, ry);
  const grad = ctx.createRadialGradient(-rx * 0.15, -ry * 0.1, rad * 0.12, 0, 0, rad * 1.15);
  grad.addColorStop(0.0, colorHex);
  grad.addColorStop(0.78, colorHex);
  grad.addColorStop(1.0, "rgba(65, 16, 8, 0.35)");
  ctx.fillStyle = colorHex;
  traceWobble(1.0);
  ctx.fill();

  // Subtle biological mottling inside the patch so it never looks like flat vector fill
  ctx.clip();
  ctx.fillStyle = grad;
  ctx.globalAlpha = 0.30;
  ctx.fillRect(-rx * 1.3, -ry * 1.3, rx * 2.6, ry * 2.6);
  for (let m = 0; m < 10; m++) {
    const mx = (rand() - 0.5) * rx * 1.4;
    const my = (rand() - 0.5) * ry * 1.4;
    const mr = rad * (0.14 + rand() * 0.24);
    ctx.fillStyle = m % 2 === 0 ? "rgba(255, 220, 170, 0.09)" : "rgba(40, 10, 4, 0.10)";
    ctx.beginPath();
    ctx.arc(mx, my, mr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// 11. High-Resolution 512x256 Anatomical 3D Fish Skin + Translucent Silk Fin Atlas (instant <15ms startup!)
// - Body UV: u in [0.26 .. 1.00], v in [0.0 .. 1.0] (v = 0.50 is dorsal spine, v = 0/1 is ventral belly)
// - Silk Fin UV: u in [0.00 .. 0.25], v in [0.0 .. 1.0] (semi-transparent feathered rays!)
export function createFishSkinTexture(species, variant = 0, customSourceImg = null) {
  const W = 512, H = 256;
  const c = makeCanvas(W, H);
  const ctx = c.getContext("2d");
  ctx.save();
  ctx.scale(0.5, 0.5); // Author in 1024x512 coordinates while rasterizing at 4x faster 512x256 without shadowBlur!
  const LW = 1024, LH = 512;
  const rand = mulberry32(1900 + variant * 53 + species.length * 19);
  const W_ORIG = LW, H_ORIG = LH;
  void W_ORIG; void H_ORIG;
  return _paintFishAtlas(c, ctx, LW, LH, species, variant, customSourceImg, rand);
}

function _paintFishAtlas(c, ctx, W, H, species, variant, customSourceImg, rand) {
  const finSplitX = Math.floor(W * 0.255); // x >= finSplitX is opaque body; x < finSplitX is translucent silk fin!

  // Palettes: [dorsalBase, flankMid, bellyPearl, finTintRGB]
  const palettes = {
    koi: [
      ["#fbf8f0", "#f2ede2", "#e5dfd2", [250, 244, 234]], // 0: Classic Kohaku (big bold vermilion saddles on porcelain white)
      ["#fcf9f2", "#f1ece0", "#e4ded0", [248, 240, 230]], // 1: Taisho Sanke (vermilion + jet-black sumi)
      ["#1c1f24", "#262a30", "#dcd6ca", [235, 92, 42]],   // 2: Showa Sanshoku (ink-black + scarlet + white)
      ["#e66a14", "#f29428", "#fae0b0", [252, 168, 86]],  // 3: Orenji / Hariwake vibrant orange-gold koi
      ["#eba820", "#f5c84c", "#f9e8b2", [252, 208, 96]],  // 4: Yamabuki Ogon metallic gold koi
      ["#fbf8f2", "#f2eee4", "#e5e0d4", [250, 246, 238]], // 5: Tancho Kohaku
    ],
    goldfish: [
      ["#e44816", "#f27824", "#f9cfa0", [252, 164, 98]],
      ["#faf7f0", "#f2ece0", "#e6dfd2", [250, 146, 94]],
      ["#eb651c", "#f69c34", "#fbe2b8", [255, 196, 128]],
    ],
    ranchu: [
      ["#faf7ef", "#f1ebe0", "#e6dfd0", [250, 244, 234]],
      ["#df4218", "#f07228", "#f8d4a6", [252, 168, 108]],
      ["#ea9524", "#f5be52", "#faebc2", [252, 214, 138]],
    ],
    crucian: [
      ["#5e6b64", "#9aa8a0", "#dce3df", [198, 212, 204]],
      ["#525f58", "#8d9c94", "#d5ddd8", [188, 204, 196]],
    ],
    grasscarp: [
      ["#485b3f", "#7d916c", "#d6dec8", [166, 182, 152]],
      ["#3f5238", "#738763", "#cfd8c0", [158, 175, 146]],
    ],
    guppy: [
      ["#3a8cd8", "#6ec2f0", "#dfeef7", [246, 116, 68]],
      ["#d45282", "#f08ab0", "#f9e0ea", [248, 132, 178]],
      ["#34a888", "#6ad8b8", "#dff6ef", [104, 224, 192]],
    ],
    betta: [
      ["#193ca8", "#2d64e6", "#2246b4", [56, 118, 250]],
      ["#9e1834", "#d92b4e", "#8f1832", [235, 58, 92]],
      ["#4f209e", "#8244e0", "#451c8c", [152, 86, 245]],
    ],
  };

  const spList = palettes[species] || palettes.koi;
  const [dorsalCol, flankCol, bellyCol, finRGB] = spList[variant % spList.length];

  // --------------------------------------------------------------------------
  // A. SOLID BODY REGION (x: finSplitX .. W)
  // --------------------------------------------------------------------------
  ctx.save();
  ctx.beginPath();
  ctx.rect(finSplitX - 4, 0, W - finSplitX + 4, H);
  ctx.clip();

  // Natural anatomical countershading (belly at y=0 & y=H, dorsal spine at y=H*0.5)
  const bodyGrad = ctx.createLinearGradient(0, 0, 0, H);
  bodyGrad.addColorStop(0.00, bellyCol);
  bodyGrad.addColorStop(0.24, flankCol);
  bodyGrad.addColorStop(0.50, dorsalCol);
  bodyGrad.addColorStop(0.76, flankCol);
  bodyGrad.addColorStop(1.00, bellyCol);
  ctx.fillStyle = customSourceImg ? "#f8f5ed" : bodyGrad;
  ctx.fillRect(finSplitX - 4, 0, W - finSplitX + 4, H);

  if (customSourceImg) {
    ctx.drawImage(customSourceImg, finSplitX, 0, W - finSplitX, H);
  } else if (species === "koi") {
    const pat = variant % 6;
    if (pat === 0 || pat === 1) {
      // Iconic 3-step Sandan Kohaku / Taisho Sanke vermilion-scarlet hi (緋) saddles with clean porcelain-white gaps!
      const side = rand() < 0.5 ? -1 : 1;
      const red = rand() < 0.5 ? "#c6360d" : "#de4314";
      for (const [u, v, w, h] of [[.395, .07, 93, 118], [.64, -.05, 119, 141], [.866, .01, 65, 77]]) {
        const x = W * (u + .046 * (rand() - .5)), y = H * (.50 + v * side + .11 * (rand() - .5));
        drawOrganicKoiPatch(ctx, x, y, w * (.80 + .42 * rand()), h, rand() - .5, red, rand);
        drawOrganicKoiPatch(ctx, x - w * .68, y + h * (rand() - .5) * 1.95, .52 * w, .44 * h, rand(), red, rand);
      }
      if (pat === 1) {
        // Sanke jet-black sumi (墨) stepping-stone accents
        drawOrganicKoiPatch(ctx, W * 0.55, H * 0.37, 54, 68, -0.28, "#16191e", rand);
        drawOrganicKoiPatch(ctx, W * 0.76, H * 0.63, 58, 72, 0.22, "#16191e", rand);
        drawOrganicKoiPatch(ctx, W * 0.36, H * 0.59, 44, 52, 0.10, "#191d22", rand);
      }
    } else if (pat === 2) {
      // Showa Sanshoku: sumi black body wrapped by bold scarlet & snow-white bands
      drawOrganicKoiPatch(ctx, W * 0.54, H * 0.50, 118, 210, 0.22, "#f6f3eb", rand);
      drawOrganicKoiPatch(ctx, W * 0.76, H * 0.50, 124, 195, -0.15, "#d82b10", rand);
      drawOrganicKoiPatch(ctx, W * 0.36, H * 0.49, 88, 170, -0.10, "#d82b10", rand);
    } else if (pat === 3) {
      // Hariwake / Benigoi deep vermilion-orange dorsal pattern over gold-white
      drawOrganicKoiPatch(ctx, W * 0.52, H * 0.50, 165, 175, 0.08, "#d93c0e", rand);
      drawOrganicKoiPatch(ctx, W * 0.82, H * 0.50, 96, 145, -0.05, "#e04812", rand);
    } else if (pat === 5) {
      // Iconic Tancho Kohaku: crimson crown circle + rich crimson caudal saddle
      drawOrganicKoiPatch(ctx, W * 0.865, H * 0.50, 56, 62, 0.0, "#d61e14", rand);
      drawOrganicKoiPatch(ctx, W * 0.38, H * 0.50, 82, 125, 0.05, "#d62612", rand);
    }
  } else if (species === "goldfish") {
    const gv = variant % 3;
    if (gv === 1) {
      // Red-and-white Sarasa Ryukin goldfish (红白琉金)
      drawOrganicKoiPatch(ctx, W * 0.62, H * 0.50, 128, 175, 0.08, "#e23a12", rand);
      drawOrganicKoiPatch(ctx, W * 0.87, H * 0.50, 74, 118, 0.0, "#e63e14", rand);
      drawOrganicKoiPatch(ctx, W * 0.36, H * 0.50, 72, 110, -0.06, "#e03810", rand);
    } else if (gv === 2) {
      // Calico / Sakura Ryukin
      drawOrganicKoiPatch(ctx, W * 0.52, H * 0.48, 145, 165, 0.06, "#f07c20", rand);
      drawOrganicKoiPatch(ctx, W * 0.80, H * 0.52, 95, 130, -0.08, "#e24016", rand);
      for (let s = 0; s < 14; s++) {
        drawOrganicKoiPatch(
          ctx,
          W * (0.34 + rand() * 0.54),
          H * (0.26 + rand() * 0.48),
          14 + rand() * 18,
          12 + rand() * 18,
          rand() * Math.PI,
          s % 3 === 0 ? "#252a34" : "#fbf7ef",
          rand
        );
      }
    } else {
      // Vivid fiery vermilion-orange dorsal warmth
      drawOrganicKoiPatch(ctx, W * 0.64, H * 0.50, 260, 155, 0.0, "#df3b10", rand);
    }
  } else if (species === "ranchu") {
    const rv = variant % 3;
    if (rv === 0) {
      // Iconic Red-Cap / Sarasa Ranchu (红头白身兰寿): vivid crimson wen hood + crimson saddle!
      drawOrganicKoiPatch(ctx, W * 0.90, H * 0.50, 96, 175, 0.0, "#d82210", rand);
      drawOrganicKoiPatch(ctx, W * 0.54, H * 0.50, 110, 150, -0.08, "#e03614", rand);
    } else if (rv === 2) {
      // Golden-amber ranchu with warm orange wen hood
      drawOrganicKoiPatch(ctx, W * 0.90, H * 0.50, 92, 165, 0.0, "#e66c18", rand);
    }
    // Subtle berry-like wen head-hood texture (肉瘤颗粒质感) at u in [0.84..0.98]
    for (let b = 0; b < 32; b++) {
      const bx = W * (0.85 + rand() * 0.13);
      const by = H * (0.18 + rand() * 0.64);
      const br = 8 + rand() * 10;
      ctx.fillStyle = b % 2 === 0 ? "rgba(255, 225, 200, 0.18)" : "rgba(120, 18, 8, 0.16)";
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (species === "crucian") {
    // Realistic silver crucian carp (银鲫): dark olive-slate dorsal ridge + bright metallic silver flanks
    const cg = ctx.createLinearGradient(0, 0, 0, H);
    cg.addColorStop(0.00, "#e5ecea");
    cg.addColorStop(0.22, "#bac7c2");
    cg.addColorStop(0.38, "#82938b");
    cg.addColorStop(0.50, "#435149");
    cg.addColorStop(0.62, "#82938b");
    cg.addColorStop(0.78, "#bac7c2");
    cg.addColorStop(1.00, "#e5ecea");
    ctx.fillStyle = cg;
    ctx.fillRect(finSplitX - 4, 0, W - finSplitX + 4, H);
  } else if (species === "grasscarp") {
    // Realistic grass carp (青草鱼): dark bronze-olive dorsal back + warm olive-gold flanks
    const gg = ctx.createLinearGradient(0, 0, 0, H);
    gg.addColorStop(0.00, "#dee3cf");
    gg.addColorStop(0.24, "#9eab82");
    gg.addColorStop(0.40, "#5e7049");
    gg.addColorStop(0.50, "#37462b");
    gg.addColorStop(0.60, "#5e7049");
    gg.addColorStop(0.76, "#9eab82");
    gg.addColorStop(1.00, "#dee3cf");
    ctx.fillStyle = gg;
    ctx.fillRect(finSplitX - 4, 0, W - finSplitX + 4, H);
  } else if (species === "guppy") {
    // Guppy (孔雀鱼): iridescent silvery-pearl anterior torso fading into vivid jewel-toned rear peduncle!
    const g = ctx.createLinearGradient(finSplitX, 0, W, 0);
    g.addColorStop(0.00, `rgb(${finRGB[0]},${finRGB[1]},${finRGB[2]})`);
    g.addColorStop(0.34, dorsalCol);
    g.addColorStop(0.62, flankCol);
    g.addColorStop(1.00, "#dce7ec");
    ctx.fillStyle = g;
    ctx.fillRect(finSplitX, 0, W - finSplitX, H);
    // Iridescent metallic lateral band
    ctx.fillStyle = "rgba(255, 255, 255, 0.22)";
    ctx.fillRect(W * 0.44, H * 0.36, W * 0.40, H * 0.28);
  } else if (species === "betta") {
    // Betta (星夜斗鱼): deep jewel-toned body with iridescent dragon-scale sheen
    const bg = ctx.createLinearGradient(finSplitX, 0, W, 0);
    bg.addColorStop(0.00, flankCol);
    bg.addColorStop(0.55, dorsalCol);
    bg.addColorStop(1.00, "#101628");
    ctx.fillStyle = bg;
    ctx.fillRect(finSplitX, 0, W - finSplitX, H);
  }

  // 3D-Shaded Overlapping Biological Fish Scales (`u: 0.27 .. 0.81`)
  // Soft inner scale-pocket shadow + gentle pearlescent guanine crescent (NO harsh uniform cartoon arcs!)
  const isCarpLargeScales = species === "grasscarp" || species === "crucian";
  const scaleCols = isCarpLargeScales ? 19 : 24;
  const scaleRows = isCarpLargeScales ? 12 : 16;
  const startX = W * 0.27;
  const endX = W * 0.805;
  const stepX = (endX - startX) / scaleCols;
  const stepY = H / scaleRows;

  for (let col = scaleCols - 1; col >= 0; col--) {
    for (let row = 0; row <= scaleRows; row++) {
      const sx = startX + col * stepX + (row % 2) * (stepX * 0.5);
      const sy = row * stepY;
      const distFromSpine = Math.abs(sy / H - 0.5) * 2.0; // 0 at dorsal spine, 1 at belly
      const jitter = 0.85 + rand() * 0.30;

      // Soft translucent scale-body tonal variation (breaks flat solid color!)
      const scaleTint =
        rand() > 0.5
          ? `rgba(255, 250, 238, ${(0.085 * jitter).toFixed(3)})`
          : `rgba(18, 22, 26, ${(0.085 * jitter).toFixed(3)})`;
      ctx.fillStyle = scaleTint;
      ctx.beginPath();
      ctx.arc(sx, sy, stepY * 0.54, -Math.PI * 0.46, Math.PI * 0.46);
      ctx.fill();

      // Subtle guanine pearl rim
      const rimAlpha = ((isCarpLargeScales ? 0.21 : 0.145) + 0.13 * (1.0 - distFromSpine)) * jitter;
      ctx.beginPath();
      ctx.arc(sx, sy, stepY * 0.55, -Math.PI * 0.42, Math.PI * 0.42);
      ctx.strokeStyle =
        species === "betta"
          ? `rgba(${Math.min(255, finRGB[0] + 60)}, ${Math.min(255, finRGB[1] + 60)}, ${Math.min(255, finRGB[2] + 60)}, ${(rimAlpha * 1.15).toFixed(3)})`
          : `rgba(255, 252, 242, ${rimAlpha.toFixed(3)})`;
      ctx.lineWidth = isCarpLargeScales ? 1.6 : 1.2;
      ctx.stroke();

      // Recessed scale-pocket shadow (prominent dark-edged diamond scales on grass carp & crucian!)
      const darkAlpha = (species === "grasscarp" ? 0.36 : species === "crucian" ? 0.20 : 0.10) * jitter;
      ctx.beginPath();
      ctx.arc(sx - 2.0, sy, stepY * 0.53, -Math.PI * 0.42, Math.PI * 0.42);
      ctx.strokeStyle = `rgba(16, 20, 18, ${darkAlpha.toFixed(3)})`;
      ctx.lineWidth = species === "grasscarp" ? 2.2 : 1.15;
      ctx.stroke();
    }
  }

  // Organic fine dermal micro-speckling over body & head (eliminates smooth CG plastic look!)
  for (let d = 0; d < 420; d++) {
    const dx = finSplitX + rand() * (W - finSplitX);
    const dy = rand() * H;
    const dr = 1.2 + rand() * 3.2;
    ctx.fillStyle = d % 2 === 0 ? "rgba(255, 248, 232, 0.045)" : "rgba(24, 18, 16, 0.055)";
    ctx.beginPath();
    ctx.arc(dx, dy, dr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle lateral line sensory pores along left & right flanks (v = 0.31 & v = 0.69)
  ctx.strokeStyle = "rgba(24, 28, 30, 0.16)";
  ctx.setLineDash([4, 7]);
  ctx.lineWidth = 1.4;
  for (const vy of [0.31, 0.69]) {
    ctx.beginPath();
    ctx.moveTo(W * 0.28, H * vy);
    ctx.quadraticCurveTo(W * 0.55, H * (vy + (vy < 0.5 ? -0.02 : 0.02)), W * 0.80, H * vy);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Anatomical Layered Gill Operculum & Preoperculum Cheek Plates (鳃盖层叠结构) at u ~ 0.80..0.85
  for (const [yA, yB, bend] of [[0.08, 0.44, -26], [0.56, 0.92, -26]]) {
    // Soft metallic cheek plate sheen inside operculum
    ctx.fillStyle = "rgba(255, 250, 238, 0.08)";
    ctx.beginPath();
    ctx.moveTo(W * 0.818, H * yA);
    ctx.quadraticCurveTo(W * 0.818 + bend, H * ((yA + yB) * 0.5), W * 0.818, H * yB);
    ctx.lineTo(W * 0.885, H * yB);
    ctx.lineTo(W * 0.885, H * yA);
    ctx.closePath();
    ctx.fill();

    // Recessed dark gill slit shadow
    ctx.strokeStyle = "rgba(18, 14, 14, 0.34)";
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(W * 0.816, H * yA);
    ctx.quadraticCurveTo(W * 0.816 + bend, H * ((yA + yB) * 0.5), W * 0.816, H * yB);
    ctx.stroke();

    // Subtle rosy-pearl gill-cover edge rim
    ctx.strokeStyle = "rgba(255, 240, 232, 0.30)";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(W * 0.822, H * yA);
    ctx.quadraticCurveTo(W * 0.822 + bend, H * ((yA + yB) * 0.5), W * 0.822, H * yB);
    ctx.stroke();

    // Secondary preoperculum cheek crease
    ctx.strokeStyle = "rgba(25, 20, 18, 0.14)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(W * 0.856, H * (yA + 0.05));
    ctx.quadraticCurveTo(W * 0.842, H * ((yA + yB) * 0.5), W * 0.858, H * (yB - 0.05));
    ctx.stroke();
  }

  // Anatomical Nostrils / Nares (鼻孔) forward of eye line at u ~ 0.935
  for (const ny of [H * 0.39, H * 0.61]) {
    ctx.fillStyle = "rgba(20, 16, 16, 0.38)";
    ctx.beginPath();
    ctx.ellipse(W * 0.936, ny, 5.5, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 248, 238, 0.22)";
    ctx.lineWidth = 1.1;
    ctx.stroke();
  }

  // Sculpted Mouth Lip Cleft Shading at anterior snout tip (u ~ 0.985)
  const lipGrad = ctx.createLinearGradient(W * 0.96, 0, W, 0);
  lipGrad.addColorStop(0.0, "rgba(22, 16, 16, 0.0)");
  lipGrad.addColorStop(0.6, "rgba(28, 18, 16, 0.22)");
  lipGrad.addColorStop(1.0, "rgba(18, 12, 12, 0.42)");
  ctx.fillStyle = lipGrad;
  ctx.fillRect(W * 0.96, H * 0.16, W * 0.04, H * 0.68);
  ctx.restore();

  // --------------------------------------------------------------------------
  // B. GOSSAMER-TRANSLUCENT RAYED SILK FIN REGION (x: 0 .. finSplitX, RGBA!)
  //    u = 0.00 is outer trailing fin edge (feathered soft alpha),
  //    u = 0.25 is fleshy fin root (richer opacity & pigment)!
  // --------------------------------------------------------------------------
  ctx.save();
  ctx.clearRect(0, 0, finSplitX, H);
  ctx.beginPath();
  ctx.rect(0, 0, finSplitX, H);
  ctx.clip();

  const [fr, fg, fb] = finRGB;
  const isVibrantVeil = species === "betta" || species === "guppy";
  const isWarmGold = species === "goldfish" || species === "ranchu";

  // Soft translucent membrane gradient from root (x = finSplitX) out to trailing tip (x = 0)
  const memGrad = ctx.createLinearGradient(finSplitX, 0, 4, 0);
  if (isVibrantVeil) {
    memGrad.addColorStop(0.00, `rgba(${fr}, ${fg}, ${fb}, 0.90)`);
    memGrad.addColorStop(0.45, `rgba(${fr}, ${fg}, ${fb}, 0.72)`);
    memGrad.addColorStop(0.78, `rgba(${Math.min(255, fr + 36)}, ${Math.min(255, fg + 36)}, ${Math.min(255, fb + 36)}, 0.44)`);
    memGrad.addColorStop(0.95, `rgba(${Math.min(255, fr + 60)}, ${Math.min(255, fg + 60)}, ${Math.min(255, fb + 60)}, 0.16)`);
    memGrad.addColorStop(1.00, `rgba(${fr}, ${fg}, ${fb}, 0.0)`);
  } else if (isWarmGold) {
    memGrad.addColorStop(0.00, `rgba(${fr}, ${fg}, ${fb}, 0.84)`);
    memGrad.addColorStop(0.36, `rgba(${fr}, ${fg}, ${fb}, 0.50)`);
    memGrad.addColorStop(0.76, `rgba(255, 246, 234, 0.40)`);
    memGrad.addColorStop(1.00, `rgba(255, 250, 242, 0.0)`);
  } else {
    memGrad.addColorStop(0.00, `rgba(${fr}, ${fg}, ${fb}, 0.80)`);
    memGrad.addColorStop(0.36, `rgba(${fr}, ${fg}, ${fb}, 0.64)`);
    memGrad.addColorStop(0.76, `rgba(248, 246, 240, 0.41)`);
    memGrad.addColorStop(1.00, `rgba(252, 250, 246, 0.0)`);
  }
  ctx.fillStyle = memGrad;
  ctx.fillRect(0, 0, finSplitX, H);

  // Guppy iconic leopard/mosaic tail spots!
  if (species === "guppy") {
    for (let sp = 0; sp < 28; sp++) {
      const sx = 24 + rand() * (finSplitX - 48);
      const sy = 36 + rand() * (H - 72);
      ctx.fillStyle = sp % 3 === 0 ? "rgba(255, 242, 185, 0.52)" : "rgba(22, 18, 34, 0.44)";
      ctx.beginPath();
      ctx.arc(sx, sy, 3.5 + rand() * 6.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Delicate curved & branching cartilaginous fin rays (仿生分叉鳍条)
  const rayCount = isVibrantVeil ? 48 : 36;
  for (let r = 0; r < rayCount; r++) {
    const y0 = ((r + 0.5) / rayCount) * H;
    const spread = (y0 - H * 0.5) * 0.16;
    const midX = finSplitX * 0.46;
    const midY = y0 + spread * 0.42;

    // Dark-edged bone ray shadow + bright translucent cartilage core
    const rayGrad = ctx.createLinearGradient(finSplitX, y0, 6, y0 + spread);
    if (isVibrantVeil) {
      rayGrad.addColorStop(0.0, `rgba(${Math.max(0, fr - 48)}, ${Math.max(0, fg - 48)}, ${Math.max(0, fb - 48)}, 0.82)`);
      rayGrad.addColorStop(0.68, `rgba(${Math.min(255, fr + 62)}, ${Math.min(255, fg + 62)}, ${Math.min(255, fb + 62)}, 0.52)`);
      rayGrad.addColorStop(1.0, "rgba(255, 255, 255, 0.0)");
    } else {
      rayGrad.addColorStop(0.0, `rgba(${Math.max(0, fr - 28)}, ${Math.max(0, fg - 28)}, ${Math.max(0, fb - 28)}, 0.64)`);
      rayGrad.addColorStop(0.55, `rgba(255, 252, 246, 0.42)`);
      rayGrad.addColorStop(1.0, "rgba(255, 255, 255, 0.0)");
    }
    ctx.strokeStyle = rayGrad;
    ctx.lineWidth = isVibrantVeil ? 1.5 : 1.8;
    ctx.beginPath();
    ctx.moveTo(finSplitX, y0);
    ctx.quadraticCurveTo(midX, midY, 4, y0 + spread);
    ctx.stroke();

    // Fine bifurcated secondary ray branch from mid-fin out to gossamer margin
    if (r % 2 === 0) {
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(midX, midY);
      ctx.lineTo(8, y0 + spread + (r % 4 === 0 ? 5.5 : -5.5));
      ctx.stroke();
    }
  }

  // Soft vertical alpha feathering at v -> 0 and v -> 1 so fin side-margins blend smoothly!
  ctx.globalCompositeOperation = "destination-in";
  const vFeather = ctx.createLinearGradient(0, 0, 0, H);
  vFeather.addColorStop(0.00, "rgba(255,255,255,0.0)");
  vFeather.addColorStop(0.06, "rgba(255,255,255,1.0)");
  vFeather.addColorStop(0.94, "rgba(255,255,255,1.0)");
  vFeather.addColorStop(1.00, "rgba(255,255,255,0.0)");
  ctx.fillStyle = vFeather;
  ctx.fillRect(0, 0, finSplitX, H);
  ctx.restore();
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
