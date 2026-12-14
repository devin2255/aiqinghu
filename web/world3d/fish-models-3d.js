// ============================================================================
// ANATOMICALLY ACCURATE 3D FISH SCULPTING FOR ALL 7 SPECIES
// True biological head/snout/lip/operculum relief, species-specific body
// proportions (Ryukin neck-to-hump break, 3D sculpted Ranchu wen headgrowth,
// slender Guppy/Betta torsos, laterally compressed Crucian, cylindrical Grass
// Carp), seamless caudal peduncle-to-fin transitions, and multi-view organic
// silk fins (broad horizontally-flared pleated butterfly tails, rounded paddle
// pectorals, species-authentic dorsal & anal sails).
//
// Material Groups on every returned BufferGeometry:
//   Group 0 -> Opaque Biological Body + Iris Socket + Barbels (UV u in [0.26..1.00])
//   Group 1 -> Translucent Flowing Silk Fins (UV u in [0.00..0.25])
//   Group 2 -> Glossy Obsidian 3D Pupils (dedicated dark clearcoat eyeMat)
// ============================================================================

import * as THREE from "../vendor/three.module.min.js";

export const SPECIES_3D_PROFILES = {
  koi: {
    len: 0.74,
    tailFrac: 0.235,
    sPeak: 0.58,
    maxW: 0.187,
    maxHTop: 0.115,
    maxHBot: 0.097,
    peduncleW: 0.19,
    peduncleH: 0.27,
    snoutRound: 0.55,
    mouthTilt: -0.018,    // Subterminal bottom-feeding carp mouth
    neckNotch: 0.0,
    dorsalHump: 0.0,
    wenHead: 0.0,
    tailStyle: "koi_lyre",
    tailSpread: 0.153,
    pecLen: 0.166,
    pecSweep: 0.55,
    dorsalRange: [0.64, 0.22],
    dorsalHeight: 0.063,
    analFin: true,
    barbels: true,
    eyeScale: 0.0145,
    speed: 0.73,
  },
  goldfish: {
    // Ryukin Goldfish (琉金金鱼): pointed small head stepping sharply into high arched dorsal hump + broad butterfly veil tail!
    len: 0.56,
    tailFrac: 0.43,
    sPeak: 0.54,
    maxW: 0.285,
    maxHTop: 0.205,
    maxHBot: 0.185,
    peduncleW: 0.14,
    peduncleH: 0.25,
    snoutRound: 0.60,     // Smaller, more pointed Ryukin snout!
    mouthTilt: 0.010,     // Slightly upturned cute goldfish mouth
    neckNotch: 0.042,     // Signature Ryukin dip at neck behind head before hump!
    dorsalHump: 0.058,    // Iconic steep Ryukin dorsal hump!
    wenHead: 0.0,
    tailStyle: "butterfly_veil",
    tailSpread: 0.30,
    pecLen: 0.165,
    pecSweep: 0.50,
    dorsalRange: [0.62, 0.26],
    dorsalHeight: 0.132,
    analFin: true,
    barbels: false,
    eyeScale: 0.021,
    speed: 0.62,
  },
  ranchu: {
    // Ranchu (红白兰寿): chubby rounded egg body + 3D bumpy wen headgrowth + NO dorsal fin + broad compact 4-lobe tail!
    len: 0.48,
    tailFrac: 0.28,
    sPeak: 0.50,
    maxW: 0.330,
    maxHTop: 0.195,
    maxHBot: 0.190,
    peduncleW: 0.18,
    peduncleH: 0.28,
    snoutRound: 0.42,
    mouthTilt: -0.008,
    neckNotch: 0.0,
    dorsalHump: 0.025,
    wenHead: 0.030,       // Sculpted 3D cauliflower wen head-hood
    tailStyle: "ranchu_quad",
    tailSpread: 0.26,
    pecLen: 0.142,
    pecSweep: 0.45,
    dorsalRange: [0.5, 0.5],
    dorsalHeight: 0.0,    // Authentic Ranchu has ZERO dorsal fin!
    analFin: true,
    barbels: false,
    eyeScale: 0.0185,
    speed: 0.54,
  },
  crucian: {
    // Silver Crucian Carp (银鲫): laterally compressed, high-arched back, neat forked silver-olive tail
    len: 0.52,
    tailFrac: 0.25,
    sPeak: 0.56,
    maxW: 0.155,
    maxHTop: 0.172,
    maxHBot: 0.128,
    peduncleW: 0.12,
    peduncleH: 0.23,
    snoutRound: 0.54,
    mouthTilt: 0.004,
    neckNotch: 0.0,
    dorsalHump: 0.032,
    wenHead: 0.0,
    tailStyle: "forked_carp",
    tailSpread: 0.185,
    pecLen: 0.142,
    pecSweep: 0.56,
    dorsalRange: [0.64, 0.22],
    dorsalHeight: 0.092,
    analFin: true,
    barbels: false,
    eyeScale: 0.0185,
    speed: 0.84,
  },
  grasscarp: {
    // Grass Carp (青草鱼): long, muscular, broad-headed cylindrical torpedo with compact mid-back dorsal
    len: 0.82,
    tailFrac: 0.24,
    sPeak: 0.64,
    maxW: 0.192,
    maxHTop: 0.112,
    maxHBot: 0.104,
    peduncleW: 0.14,
    peduncleH: 0.26,
    snoutRound: 0.44,
    mouthTilt: -0.012,
    neckNotch: 0.0,
    dorsalHump: -0.008,
    wenHead: 0.0,
    tailStyle: "forked_carp",
    tailSpread: 0.195,
    pecLen: 0.155,
    pecSweep: 0.58,
    dorsalRange: [0.56, 0.34], // Compact mid-back dorsal fin!
    dorsalHeight: 0.080,
    analFin: true,
    barbels: false,
    eyeScale: 0.016,
    speed: 1.00,
  },
  guppy: {
    // Fancy Guppy (孔雀鱼): slender petite graceful torso + billowing ruffled rainbow delta/fan tail!
    len: 0.38,
    tailFrac: 0.45,
    sPeak: 0.64,
    maxW: 0.114,          // Slender graceful body (NOT a chubby pill!)
    maxHTop: 0.068,
    maxHBot: 0.072,
    peduncleW: 0.16,
    peduncleH: 0.28,
    snoutRound: 0.55,
    mouthTilt: 0.020,     // Upturned surface-feeding livebearer mouth
    neckNotch: 0.0,
    dorsalHump: 0.0,
    wenHead: 0.0,
    tailStyle: "guppy_fan",
    tailSpread: 0.28,
    pecLen: 0.112,
    pecSweep: 0.55,
    dorsalRange: [0.54, 0.24],
    dorsalHeight: 0.095,
    analFin: false,
    barbels: false,
    eyeScale: 0.016,
    speed: 0.74,
  },
  betta: {
    // Halfmoon Betta (星夜斗鱼): sleek slender body draped in dramatic ruffled 180° halfmoon veil fins!
    len: 0.48,
    tailFrac: 0.43,
    sPeak: 0.60,
    maxW: 0.132,
    maxHTop: 0.092,
    maxHBot: 0.094,
    peduncleW: 0.18,
    peduncleH: 0.30,
    snoutRound: 0.56,
    mouthTilt: 0.022,     // Iconic upturned labyrinth-fish mouth
    neckNotch: 0.0,
    dorsalHump: 0.0,
    wenHead: 0.0,
    tailStyle: "betta_halfmoon",
    tailSpread: 0.33,
    pecLen: 0.145,
    pecSweep: 0.52,
    dorsalRange: [0.64, 0.10],
    dorsalHeight: 0.162,
    analFin: true,
    barbels: false,
    eyeScale: 0.017,
    speed: 0.60,
  },
};

// Evaluate true biological cross-section half-width, dorsal height, belly depth, and centerline Y offset at s in [0..1]
export function sampleFishSection(prof, s) {
  const sp = prof.sPeak;
  let envW, envH;

  if (s >= sp) {
    const t = Math.min(1.0, (s - sp) / Math.max(0.05, 1.0 - sp));
    envW = Math.pow(Math.max(0.0, 1.0 - Math.pow(t, 2.25)), prof.snoutRound);
    envH = Math.pow(Math.max(0.0, 1.0 - Math.pow(t, 2.05)), prof.snoutRound * 0.96);
  } else {
    const u = Math.max(0.0, s / Math.max(0.05, sp));
    const smooth = u * u * (3.0 - 2.0 * u);
    const taper = Math.pow(u, 0.76);
    envW = prof.peduncleW + (1.0 - prof.peduncleW) * (0.68 * smooth + 0.32 * taper);
    envH = prof.peduncleH + (1.0 - prof.peduncleH) * (0.60 * smooth + 0.40 * taper);
  }

  // 3D Gill Operculum Relief: subtle cheek fullness at s ~ 0.80 stepping into gill groove at s ~ 0.74
  const cheekSwell = 0.032 * Math.exp(-Math.pow((s - 0.80) / 0.045, 2));
  const gillGroove = -0.036 * Math.exp(-Math.pow((s - 0.74) / 0.036, 2));

  // Signature Ryukin neck dip behind head + steep arched dorsal hump
  const neckDip = -prof.neckNotch * Math.exp(-Math.pow((s - 0.78) / 0.065, 2));
  const hump = prof.dorsalHump * Math.exp(-Math.pow((s - 0.54) / 0.21, 2));
  // Ranchu wen head-hood base volume
  const wen = prof.wenHead * Math.exp(-Math.pow((s - 0.88) / 0.09, 2));

  // Centerline vertical tilt toward mouth (subterminal carp vs upturned guppy/betta!)
  const headFactor = Math.max(0, (s - 0.72) / 0.28);
  const centerY = prof.mouthTilt * headFactor * headFactor;

  const halfW = Math.max(0.0025, (envW + cheekSwell + gillGroove) * prof.maxW * 0.5 + wen * 0.42);
  const halfHTop = Math.max(0.0025, envH * prof.maxHTop + hump + neckDip + wen * 0.55);
  const halfHBot = Math.max(0.0025, envH * prof.maxHBot + wen * 0.22);

  return { halfW, halfHTop, halfHBot, centerY };
}

function mergeGeos(geos) {
  let totalV = 0, totalI = 0;
  for (const g of geos) {
    totalV += g.attributes.position.count;
    totalI += g.index ? g.index.count : g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  for (const name of ["position", "normal", "uv"]) {
    const sz = geos[0].attributes[name].itemSize;
    const arr = new Float32Array(totalV * sz);
    let off = 0;
    for (const g of geos) {
      arr.set(g.attributes[name].array, off);
      off += g.attributes[name].array.length;
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, sz));
  }
  const idx = new Uint32Array(totalI);
  let io = 0, vo = 0;
  for (const g of geos) {
    if (g.index) {
      const s = g.index.array;
      for (let i = 0; i < s.length; i++) idx[io + i] = s[i] + vo;
      io += s.length;
    } else {
      const c = g.attributes.position.count;
      for (let i = 0; i < c; i++) idx[io + i] = i + vo;
      io += c;
    }
    vo += g.attributes.position.count;
  }
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

// Build a smooth parametric organic fin sheet where `evalPoint(fu, fv)` returns [x, y, z]
// fu in [0..1] (0 = fleshy root at UV u=0.25, 1 = soft outer trailing edge at UV u=0.004)
function makeOrganicFin(evalPoint, segsU = 8, segsV = 12, vRange = [0.06, 0.94]) {
  const pos = [];
  const uvs = [];
  const idx = [];

  for (let iu = 0; iu <= segsU; iu++) {
    const fu = iu / segsU;
    const texU = 0.248 * (1.0 - fu) + 0.004;
    for (let iv = 0; iv <= segsV; iv++) {
      const fv = iv / segsV;
      const p = evalPoint(fu, fv);
      pos.push(p[0], p[1], p[2]);
      uvs.push(texU, vRange[0] + (vRange[1] - vRange[0]) * fv);
    }
  }

  const stride = segsV + 1;
  for (let iu = 0; iu < segsU; iu++) {
    for (let iv = 0; iv < segsV; iv++) {
      const a = iu * stride + iv;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function buildSculptedFishGeometry(speciesId) {
  const prof = SPECIES_3D_PROFILES[speciesId] || SPECIES_3D_PROFILES.koi;
  const solidParts = [];
  const finParts = [];
  const eyeParts = [];

  const tailBaseX = -0.5 + prof.tailFrac;
  const bodySpan = 0.5 - tailBaseX;

  // --------------------------------------------------------------------------
  // 1. HIGH-POLY 46x28 ANATOMICAL BODY MESH (sculpted lips, gill relief, 3D wen)
  // --------------------------------------------------------------------------
  const rings = 46;
  const segs = 28;
  const pos = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= rings; i++) {
    // Cluster rings near the snout tip (s -> 1) and caudal wrist (s -> 0) for crisp anatomy
    const lin = i / rings;
    const s = lin < 0.78 ? lin : 0.78 + 0.22 * Math.sin(((lin - 0.78) / 0.22) * Math.PI * 0.5);
    let x = tailBaseX + s * bodySpan;
    const u = 0.26 + s * 0.74;

    const { halfW, halfHTop, halfHBot, centerY } = sampleFishSection(prof, s);

    for (let j = 0; j <= segs; j++) {
      const jf = j / segs; // 0 = ventral belly, 0.5 = dorsal spine, 1.0 = ventral belly
      const theta = jf * Math.PI * 2 - Math.PI * 0.5;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      // Slightly fuller dorsal shoulder & natural oval cross-section
      let fullness = 1.0 + 0.08 * Math.max(0, sinT) * Math.sin(s * Math.PI);
      let y = centerY + (sinT >= 0 ? sinT * halfHTop : sinT * halfHBot);
      let z = cosT * halfW * fullness;
      let vx = x;

      // Sculpted anterior mouth & lip cleft at snout tip (s > 0.92):
      // Subtle horizontal mouth crease along y ~ centerY so the nose looks like real fish lips, not a smooth pill!
      if (s > 0.91) {
        const tipF = (s - 0.91) / 0.09;
        const mouthBand = Math.exp(-Math.pow(sinT / 0.34, 2));
        vx -= tipF * tipF * mouthBand * 0.012;
        // Slight upper/lower lip rim puff just above & below cleft
        const lipRim = Math.exp(-Math.pow((Math.abs(sinT) - 0.42) / 0.22, 2));
        vx += tipF * lipRim * 0.004;
      }

      // 3D Sculpted Cauliflower Wen Headgrowth on Ranchu (肉瘤真实凹凸起伏!)
      if (prof.wenHead > 0.005 && s > 0.78) {
        const wf = Math.sin(Math.min(1, (s - 0.78) / 0.22) * Math.PI);
        const bumps =
          0.55 * Math.sin(s * 68.0 + theta * 5.0) +
          0.45 * Math.cos(s * 95.0 - theta * 7.0);
        const disp = wf * (0.0065 + 0.0055 * bumps);
        y += sinT * disp;
        z += cosT * disp * 1.15;
      }

      pos.push(vx, y, z);
      uvs.push(u, jf);
    }
  }

  const stride = segs + 1;
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < segs; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      // Outward-facing CCW winding so FrontSide renders the sunlit outer fish body!
      indices.push(a, c, b, b, c, d);
    }
  }

  const bodyGeo = new THREE.BufferGeometry();
  bodyGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  bodyGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  bodyGeo.setIndex(indices);
  bodyGeo.computeVertexNormals();
  solidParts.push(bodyGeo);

  // --------------------------------------------------------------------------
  // 2. SOCKET-EMBEDDED 3D GLOSSY OBSIDIAN EYES (strictly anchored on head surface!)
  // --------------------------------------------------------------------------
  const sEye = speciesId === "ranchu" ? 0.83 : speciesId === "goldfish" ? 0.86 : 0.85;
  const eyeSec = sampleFishSection(prof, sEye);
  const eyeX = tailBaseX + sEye * bodySpan;
  const eyeY = eyeSec.centerY + eyeSec.halfHTop * 0.24;
  const eyeR = prof.eyeScale * 1.15;
  const eyeZ = Math.max(0.011, eyeSec.halfW * 0.90 + (prof.wenHead > 0 ? 0.010 : 0.0));

  for (const side of [-1, 1]) {
    // Subtle silvery-ivory iris socket ring (Group 0 -> clean pearl belly UV, zero stray dots!)
    const irisGeo = new THREE.SphereGeometry(eyeR * 1.16, 10, 8);
    irisGeo.scale(1.05, 1.05, 0.56);
    const iUv = irisGeo.attributes.uv;
    for (let k = 0; k < iUv.count; k++) iUv.setXY(k, 0.70, 0.01);
    irisGeo.translate(eyeX, eyeY, side * (eyeZ - eyeR * 0.06));
    solidParts.push(irisGeo);

    // Glossy obsidian pupil dome (Group 2 -> dedicated jet-black clearcoat eyeMat!)
    const pupilGeo = new THREE.SphereGeometry(eyeR * 0.82, 10, 8);
    pupilGeo.scale(1.0, 1.0, 0.64);
    pupilGeo.translate(eyeX + eyeR * 0.05, eyeY + eyeR * 0.02, side * (eyeZ + eyeR * 0.20));
    eyeParts.push(pupilGeo);
  }

  // --------------------------------------------------------------------------
  // 3. SENSORY KOI BARBELS (锦鲤嘴边双须 — tucked naturally beside subterminal lip)
  // --------------------------------------------------------------------------
  if (prof.barbels) {
    const mouthSec = sampleFishSection(prof, 0.963);
    const mx = tailBaseX + 0.963 * bodySpan;
    for (const side of [-1, 1]) {
      const barbCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(mx, mouthSec.centerY - mouthSec.halfHBot * 0.18, side * mouthSec.halfW * 0.65),
        new THREE.Vector3(mx + 0.014, mouthSec.centerY - mouthSec.halfHBot * 0.34, side * (mouthSec.halfW * 0.95 + 0.015)),
        new THREE.Vector3(mx - 0.034, mouthSec.centerY - mouthSec.halfHBot * 0.72, side * (mouthSec.halfW + 0.024)),
      ]);
      const barbGeo = new THREE.TubeGeometry(barbCurve, 8, 0.0023, 6, false);
      const bUv = barbGeo.attributes.uv;
      for (let k = 0; k < bUv.count; k++) bUv.setXY(k, 0.70, 0.06);
      solidParts.push(barbGeo);
    }
  }

  // --------------------------------------------------------------------------
  // 4. ORGANIC CURVED MULTI-VIEW SILK FINS (Group 1)
  // --------------------------------------------------------------------------
  const wrist = sampleFishSection(prof, 0.0);
  const tailLen = prof.tailFrac;
  const ts = prof.tailSpread;

  // 4A. Species-Specific Caudal Tail Fin (overlapped smoothly into caudal peduncle!)
  if (prof.tailStyle === "koi_lyre" || prof.tailStyle === "forked_carp") {
    const isKoi = prof.tailStyle === "koi_lyre";
    finParts.push(
      makeOrganicFin((fu, fv) => {
        const sSpan = fv * 2.0 - 1.0; // -1 (lower lobe) .. 0 (center fork) .. +1 (upper lobe)
        const absS = Math.abs(sSpan);
        // Rounded bilobed carp/koi caudal contour: broad rounded tips, graceful center fork!
        const lobeProfile = isKoi
          ? 0.70 + 0.31 * Math.sin(absS * Math.PI * 0.65) - 0.08 * (1.0 - absS) * (1.0 - absS)
          : 0.56 + 0.44 * Math.sin(absS * Math.PI * 0.85) - 0.24 * (1.0 - absS) * (1.0 - absS);
        const reach = fu * tailLen * lobeProfile;
        // Overlap +0.026 inside peduncle wrist so there is ZERO harsh collar seam!
        const x = tailBaseX + 0.026 * (1.0 - fu) - reach;
        const rootY = sSpan * wrist.halfHTop * 0.78;
        const tipY = sSpan * ts * (0.80 + 0.20 * Math.sin(absS * Math.PI * 0.5));
        const y = rootY + (tipY - rootY) * Math.pow(fu, 0.80);
        // Graceful natural swimming S-curve in Z (readable soft translucent tail from TOP, classic fork from SIDE!)
        const z = (Math.sin(fu * Math.PI * 1.05) * 0.028 + Math.sin(sSpan * Math.PI * 0.75) * 0.030) * Math.pow(fu, 0.95);
        return [x, y, z];
      }, 10, 16)
    );
  } else if (prof.tailStyle === "butterfly_veil" || prof.tailStyle === "ranchu_quad") {
    // Broad, gracefully arched, horizontally-flared pleated butterfly twin-veil tail!
    // Looks like lush spreading butterfly wings from TOP (NEVER two straight chopsticks!)
    // AND cascading double chiffon veils from OBLIQUE & SIDE!
    const isRanchu = prof.tailStyle === "ranchu_quad";
    for (const side of [-1, 1]) {
      finParts.push(
        makeOrganicFin((fu, fv) => {
          // fv = 0 is inner/upper spine margin; fv = 1 is outer/lower spreading butterfly wing margin!
          const wingFan = Math.sin(fv * Math.PI);
          const scallop = 0.82 + 0.18 * Math.sin(fv * Math.PI * 0.92) + 0.04 * Math.sin(fv * Math.PI * 3.0);
          const reach = fu * tailLen * scallop;

          // Curved outward sweep so outer lobe arches broadly in X-Z (real top-down butterfly wing!)
          const x = tailBaseX + 0.024 * (1.0 - fu) - reach * (0.96 - 0.18 * (1.0 - fv) * (1.0 - fv));

          // Broad horizontal wing spread in Z: inner edge stays near center (z ~ 0.01..0.05),
          // outer edge flares widely outward (z ~ ts * 0.78) -> wide lush butterfly wing from TOP view!
          const baseZ = side * (0.006 + (1.0 - fv) * 0.012);
          const wingWidthZ = side * Math.pow(fu, 0.78) * ts * (isRanchu ? 0.82 : 0.76) * (0.14 + 0.86 * Math.pow(fv, 0.78));
          const pleatZ = side * Math.sin(fv * Math.PI * 3.0) * 0.016 * fu;
          const z = baseZ + wingWidthZ + pleatZ;

          // Graceful vertical veil fan + gentle downward drape in Y (lush double veil from SIDE & OBLIQUE!)
          const vSpan = 1.0 - fv * 2.0; // +1 at upper margin -> -1 at lower outer margin
          const yFan = vSpan * (wrist.halfHTop * 0.65 + Math.pow(fu, 0.82) * ts * (isRanchu ? 0.44 : 0.64));
          const yDrape = -fu * fu * (isRanchu ? 0.025 : 0.052) + wingFan * 0.018 * fu;
          const y = yFan + yDrape;

          return [x, y, z];
        }, 10, 14)
      );
    }
  } else if (prof.tailStyle === "guppy_fan") {
    // Softly billowing, gently ruffled chiffon delta/fan tail (NOT a stiff flat Dorito triangle!)
    finParts.push(
      makeOrganicFin((fu, fv) => {
        const sSpan = fv * 2.0 - 1.0;
        // Soft rounded convex fan arc with subtle silk-ruffle edge
        const fanArc = 0.80 + 0.20 * Math.cos(sSpan * Math.PI * 0.48) + 0.025 * Math.sin(fv * Math.PI * 5.0);
        const reach = fu * tailLen * fanArc;
        const x = tailBaseX + 0.020 * (1.0 - fu) - reach;
        const y = sSpan * (wrist.halfHTop * 0.72 + Math.pow(fu, 0.84) * ts * 0.84);
        // Organic flowing chiffon wave in Z so it drapes softly in TOP, OBLIQUE, and SIDE views!
        const z = (Math.sin(fv * Math.PI * 2.2) * 0.042 + Math.sin(fu * Math.PI * 1.1) * 0.026) * Math.pow(fu, 1.05);
        return [x, y, z];
      }, 10, 16)
    );
  } else if (prof.tailStyle === "betta_halfmoon") {
    // Dramatic 180° Halfmoon Betta ruffled silk veil!
    finParts.push(
      makeOrganicFin((fu, fv) => {
        const ang = (fv - 0.5) * Math.PI * 0.94;
        const ruffle = 1.0 + 0.035 * Math.sin(fv * Math.PI * 7.0);
        const rad = fu * tailLen * ruffle;
        const x = tailBaseX + 0.020 * (1.0 - fu) - Math.cos(ang) * rad;
        const y = Math.sin(ang) * (wrist.halfHTop * 0.68 + rad * 0.90);
        // Flowing multi-pleat silk drape visible from TOP & OBLIQUE!
        const z = (Math.sin(fv * Math.PI * 3.0) * 0.044 + Math.sin(fu * Math.PI) * 0.024) * Math.pow(fu, 1.05);
        return [x, y, z];
      }, 11, 18)
    );
  }

  // 4B. Paired Broad Rounded Paddle/Fan Pectoral Fins (胸鳍 — right behind gill cover, rounded biological paddle!)
  const sPecFront = 0.75;
  const sPecBack = 0.65;
  const pecFrontSec = sampleFishSection(prof, sPecFront);
  const pecBackSec = sampleFishSection(prof, sPecBack);
  const xPecF = tailBaseX + sPecFront * bodySpan;
  const xPecB = tailBaseX + sPecBack * bodySpan;

  for (const side of [-1, 1]) {
    finParts.push(
      makeOrganicFin((fu, fv) => {
        const rootX = xPecF + (xPecB - xPecF) * fv;
        const rootZ = side * (pecFrontSec.halfW * 0.80 * (1 - fv) + pecBackSec.halfW * 0.80 * fv);
        const rootY = -(pecFrontSec.halfHBot * 0.34);

        // Broad rounded koi/goldfish paddle silhouette (full rounded leading & outer margin, NOT a pointy triangle!)
        const paddleEnv = Math.pow(Math.sin(Math.pow(fv, 0.78) * Math.PI), 0.72);
        const reach = fu * prof.pecLen * (0.16 + 0.84 * paddleEnv);
        const sweepBack = reach * (prof.pecSweep + 0.58 * fv + fu * 0.12);
        const spreadOut = reach * (0.88 - 0.22 * fv) * Math.sin(Math.min(1, fu * 0.85 + 0.15) * Math.PI * 0.5);
        const droop = -reach * 0.18 + Math.sin(fv * Math.PI) * 0.014 * fu;

        return [rootX - sweepBack, rootY + droop, rootZ + side * spreadOut];
      }, 7, 12, [0.10, 0.90])
    );

    // 4C. Paired Pelvic / Ventral Fins (腹鳍 — long graceful trailing ribbons on Betta, rounded fans on others!)
    const isBetta = speciesId === "betta";
    const sPel = isBetta ? 0.62 : 0.46;
    const pelSec = sampleFishSection(prof, sPel);
    const xPel = tailBaseX + sPel * bodySpan;
    finParts.push(
      makeOrganicFin((fu, fv) => {
        const fanEnv = Math.sin(fv * Math.PI);
        if (isBetta) {
          // Iconic long slender trailing ventral swords hanging beneath Betta's throat!
          const len = fu * 0.195 * (0.35 + 0.65 * fanEnv);
          return [
            xPel - fv * 0.032 - len * 0.55,
            -pelSec.halfHBot * 0.82 - len * 0.78,
            side * (pelSec.halfW * 0.35 + len * 0.18 + Math.sin(fu * Math.PI) * 0.012),
          ];
        }
        const reach = fu * prof.pecLen * 0.54 * (0.25 + 0.75 * fanEnv);
        return [
          xPel - fv * 0.052 - reach * 0.65,
          -pelSec.halfHBot * 0.74 - reach * 0.30,
          side * (pelSec.halfW * 0.40 + reach * 0.66),
        ];
      }, 6, 8, [0.16, 0.84])
    );
  }

  // 4D. Species-Authentic Sweeping Dorsal Fin (背鳍 — omitted on Ranchu!)
  if (prof.dorsalHeight > 0.005) {
    const [sDorF, sDorB] = prof.dorsalRange;
    const isBetta = speciesId === "betta";
    const isGuppy = speciesId === "guppy";

    finParts.push(
      makeOrganicFin((fu, fv) => {
        const s = sDorF + (sDorB - sDorF) * fv;
        const sec = sampleFishSection(prof, s);
        const rootX = tailBaseX + s * bodySpan;
        const rootY = sec.centerY + sec.halfHTop * 0.90; // Overlap slightly into dorsal ridge (no floating gap!)

        // Smooth curved biological dorsal sail: tall rounded leading crest sweeping gracefully back
        const crestEnv = isBetta
          ? Math.sin(Math.pow(fv, 0.70) * Math.PI)
          : Math.pow(Math.sin(Math.pow(fv, 0.58) * Math.PI), 0.78);
        const h = fu * prof.dorsalHeight * (0.16 + 0.84 * crestEnv);
        const backSweep = fu * prof.dorsalHeight * (isBetta ? 0.42 : isGuppy ? 0.95 : 0.68) * (0.25 + 0.75 * fv);
        const gentleSway = Math.sin(fv * Math.PI * 2.0) * (isBetta ? 0.022 : 0.010) * fu;
        return [rootX - backSweep, rootY + h, gentleSway];
      }, 7, 12, [0.12, 0.88])
    );
  }

  // 4E. Ventral Anal Fin (臀鳍 — lush curtain on Betta, rounded fin on Koi/Goldfish/Carp)
  if (prof.analFin) {
    const isBetta = speciesId === "betta";
    const sAnF = isBetta ? 0.54 : 0.28;
    const sAnB = 0.06;
    const aDepth = isBetta ? 0.145 : speciesId === "goldfish" ? 0.074 : 0.044;

    finParts.push(
      makeOrganicFin((fu, fv) => {
        const s = sAnF + (sAnB - sAnF) * fv;
        const sec = sampleFishSection(prof, s);
        const rootX = tailBaseX + s * bodySpan;
        const rootY = sec.centerY - sec.halfHBot * 0.86;
        const env = Math.sin(Math.pow(fv, 0.68) * Math.PI);
        const d = fu * aDepth * (0.22 + 0.78 * env);
        const sway = Math.sin(fv * Math.PI * 2.5) * (isBetta ? 0.022 : 0.008) * fu;
        return [rootX - fu * aDepth * 0.46, rootY - d, sway];
      }, 6, 10, [0.14, 0.86])
    );
  }

  const solidMerged = mergeGeos(solidParts);
  const finMerged = mergeGeos(finParts);
  const eyeMerged = mergeGeos(eyeParts);
  const combined = mergeGeos([solidMerged, finMerged, eyeMerged]);

  const solidIdxCount = solidMerged.index.count;
  const finIdxCount = finMerged.index.count;
  const eyeIdxCount = eyeMerged.index.count;
  combined.clearGroups();
  combined.addGroup(0, solidIdxCount, 0);                            // Material 0: Biological PBR Body + Iris + Barbels
  combined.addGroup(solidIdxCount, finIdxCount, 1);                  // Material 1: Translucent Silk Fins
  combined.addGroup(solidIdxCount + finIdxCount, eyeIdxCount, 2);    // Material 2: Glossy Obsidian 3D Pupils
  return combined;
}
