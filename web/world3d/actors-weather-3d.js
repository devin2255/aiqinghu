// ============================================================================
// HIGH-POLY CLEARCOAT / IRIDESCENT 3D KOI + SILK VEIL FINS + 3D WEATHER
// - 40x24 smooth anatomical 3D fish geometry with protruding 3D glossy eyes,
//   koi sensory barbels, gill indentation, and subdivided undulating translucent
//   silk pectoral, pelvic, dorsal, and caudal veil fins (`[bodyMat, finMat]`).
// - `THREE.MeshPhysicalMaterial` with `clearcoat: 1.0` (wet biological mucus
//   sheen), `iridescence: 0.36` (guanine scale shimmer), cycloid scale micro-
//   normal map, sunlit underwater caustics, and exact `-worldPos.y` Mie lake
//   depth scattering (surface koi stay vivid & razor-sharp; deep-diving fish
//   softly emerge from emerald lake depths!).
// ============================================================================

import * as THREE from "../vendor/three.module.min.js";
import {
  STEPPING_STONES_3D,
  DISC_TOP_Y,
  WATER_DOMAIN, fromPhoto,
  signedDistToShore,
  lakeBedDepthAt,
  isNavigableWater3D,
  randomOpenWater3D,
} from "./lake-layout-3d.js";
import { createFishSkinTexture, getFishScaleNormalMap, getFishSkinRoughnessMap } from "./procedural-textures.js";
import { SPECIES_3D_PROFILES, buildSculptedFishGeometry } from "./fish-models-3d.js";

import { LakeDance,followSlot } from "./lake-dance.js";
import { moveFish } from "./swim-navigation-3d.js";
import { SwanPair } from "./swans-3d.js";
import { RainField } from "./rain-3d.js";
import { makeSparrow, poseSparrow } from "./sparrow-3d.js";
export { SPECIES_3D_PROFILES };

export const FEED_COUNT=15;
const MAX_PELLETS=FEED_COUNT*12;
const PELLET_RADIUS=.0155;

// A loose sunflower spiral keeps a handful from landing as one large lump.
// Retry rejected points toward open water near a wall, pier or stepping stone.
export function scatterFeed(x,z,count=FEED_COUNT,random=Math.random){
  const spots=[];
  if(!isNavigableWater3D(x,z,.25))return spots;
  const turn=random()*Math.PI*2;
  const radius=.43*Math.sqrt(count/FEED_COUNT);
  for(let k=0;k<count*10 && spots.length<count;k++){
    const t=turn+k*2.399963+(random()-.5)*.38;
    const r=radius*(k<count ? Math.sqrt(k/count)*(.73+.32*random()) : Math.sqrt(random()));
    const a=x+Math.cos(t)*r, b=z+Math.sin(t)*r;
    if(!isNavigableWater3D(a,b,.25) || spots.some(p=>(p.x-a)**2+(p.z-b)**2<.057**2))continue;
    spots.push({x:a,z:b,y:.007,age:0,angle:random()*Math.PI*2,size:.86+.28*random()});
  }
  return spots;
}

const FISH_NAMES = [
  "桂香", "洞山", "北校", "舜耕", "小满", "秋实", "映月", "知微",
  "流金", "云锦", "丹顶", "墨玉", "晴川", "听荷", "拾叶", "踏雪",
  "清欢", "星河", "长风", "初霁", "琥珀", "怀瑾", "握瑜", "南风",
];

// Inject GPU Carangiform Spine-Wave + Silk Fin Flutter + Caustics + Exact `-worldPos.y` Mie Lake Turbidity!
function hookFishPhysicalShader(mat, fishUniforms, sharedUniforms, partKind = "body") {
  const isFin = partKind === "fin";
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSwimPhase = fishUniforms.uSwimPhase;
    shader.uniforms.uSwimAmp = fishUniforms.uSwimAmp;
    shader.uniforms.uTurnBend = fishUniforms.uTurnBend;
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.uniforms.uSunDir = sharedUniforms.uSunDir;
    shader.uniforms.uCausticStrength = sharedUniforms.uCausticStrength;
    shader.uniforms.uWaterScatterColor = sharedUniforms.uWaterScatterColor;
    shader.uniforms.uWaterTurbidity = sharedUniforms.uWaterTurbidity;

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
         uniform float uSwimPhase;
         uniform float uSwimAmp;
         uniform float uTurnBend;
         varying vec3 vFishWorldPos;`
      )
      .replace(
        "#include <beginnormal_vertex>",
        `#include <beginnormal_vertex>
         // Derivative of the travelling spine wave gives the local tangent.
         float d = clamp(.5-position.x,0.,1.08);
         float phase = uSwimPhase - 5.6*d;
         float env = .102 * uSwimAmp * pow(d,1.25);
         float bend = env*d*sin(phase) + .165*uTurnBend*d*d;
         float slope = env*(5.6*d*cos(phase)-2.25*sin(phase))-.33*uTurnBend*d;
         vec2 axis = normalize(vec2(1.,slope));
         objectNormal.xz = mat2(axis.x,axis.y,-axis.y,axis.x)*objectNormal.xz;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
         float lateral = position.z;
         float gill = 1.-smoothstep(0.,.11,abs(position.x-.29));
         lateral *= 1.+.032*gill*sin(uSwimPhase*.71);
         ${isFin ? `
         float tip = clamp((.252-uv.x)/.248,0.,1.);
         float paddle = smoothstep(.04,.115,abs(position.z))*smoothstep(-.16,.01,position.x)*tip;
         float stroke = sin(.83*uSwimPhase-1.55*tip+sign(position.z)*.25);
         transformed.y += paddle*.045*stroke;
         transformed.x -= paddle*(.013+.02*cos(.83*uSwimPhase-1.55*tip));
         lateral *= 1.-.13*paddle*(1.-stroke);
         lateral += .016*tip*sin(phase-tip*1.8)*smoothstep(.64,.93,d);` : ""}
         transformed.x += .037*d*d*d*(uSwimAmp*uSwimAmp+.45*uTurnBend*uTurnBend) - axis.y*lateral;
         transformed.z = bend+axis.x*lateral;`
      )
      .replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>
         vFishWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
         uniform float uTime;
         uniform vec3 uSunDir;
         uniform float uCausticStrength;
         uniform vec3 uWaterScatterColor;
         uniform float uWaterTurbidity;
         varying vec3 vFishWorldPos;
         float fishCaustic(vec2 p, float t) {
           vec2 p1 = p * 2.4 + vec2(t * 0.30, -t * 0.22);
           vec2 p2 = p * 3.1 + vec2(-t * 0.24, t * 0.33);
           float w1 = abs(sin(p1.x * 2.4 + sin(p1.y * 2.1 + t * 0.85)));
           float w2 = abs(sin(p2.y * 2.5 + cos(p2.x * 2.2 - t * 0.75)));
           return clamp(pow(1.0 - min(w1, w2), 4.8), 0.0, 1.0);
         }`
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
         if (vFishWorldPos.y < -0.01 && uCausticStrength > 0.01) {
           vec2 cUv = vFishWorldPos.xz - uSunDir.xz * (vFishWorldPos.y / max(uSunDir.y, 0.25));
           float c = fishCaustic(cUv, uTime);
           diffuseColor.rgb += vec3(0.105, 0.115, 0.084) * c * uCausticStrength * smoothstep(-0.75, -0.05, vFishWorldPos.y);
         }`
      )
      .replace(
        "#include <opaque_fragment>",
        `#include <opaque_fragment>
         // Exact submerged depth Mie scattering: surface koi stay crisp & vivid; deep-diving fish fade into emerald lake depth!
         if (vFishWorldPos.y < 0.0) {
           float subDepth = max(0.0, -vFishWorldPos.y);
           float scatter = 1.0 - exp(-subDepth * uWaterTurbidity * 0.92);
           gl_FragColor.rgb = mix(gl_FragColor.rgb, uWaterScatterColor, clamp(scatter, 0.0, 0.88));
         }`
      );
  };
  mat.customProgramCacheKey = () => `fish_phys_clearcoat_${partKind}_v3`;
}

function createFish3DMaterialTriplet(skinTex, sharedUniforms, species = "koi") {
  const fishUniforms = {
    uSwimPhase: { value: 0 },
    uSwimAmp: { value: 1.0 },
    uTurnBend: { value: 0.0 },
  };

  const scaleNormal = getFishScaleNormalMap();
  const skinRoughness = getFishSkinRoughnessMap();
  const isMetallicFish = species === "crucian" || species === "grasscarp" || species === "guppy" || species === "betta";

  // Biological non-plastic fish skin PBR:
  // - roughnessMap gives matte scale grooves & velvety wen/head (0.68..0.82) vs soft pearlescent scales (0.44)
  // - subtle wet-mucus clearcoat (0.12, roughness 0.38) instead of hard plastic glare!
  const bodyMat = new THREE.MeshPhysicalMaterial({
    map: skinTex,
    normalMap: scaleNormal,
    normalScale: new THREE.Vector2(0.42, 0.42),
    roughness: 1.0,
    roughnessMap: skinRoughness,
    metalness: isMetallicFish ? 0.14 : 0.03,
    clearcoat: 0.12,
    clearcoatRoughness: 0.38,
    iridescence: isMetallicFish ? 0.24 : 0.08,
    iridescenceIOR: 1.33,
    sheen: 0.18,
    sheenRoughness: 0.65,
    sheenColor: new THREE.Color(isMetallicFish ? 0xb8d4dc : 0xffe4cf),
    envMapIntensity: 0.24,
    transparent: false,
    depthWrite: true,
    side: THREE.FrontSide,
  });

  const finMat = new THREE.MeshStandardMaterial({
    map: skinTex,
    normalMap: scaleNormal,
    normalScale: new THREE.Vector2(0.18, 0.18),
    roughness: 0.46,
    metalness: 0.02,
    transparent: true,
    opacity: 0.92,
    alphaTest: 0.02,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // Group 2: Dedicated glossy obsidian-black 3D pupil (stays strictly locked to undulating head!)
  const eyeMat = new THREE.MeshPhysicalMaterial({
    color: 0x090b0f,
    roughness: 0.08,
    metalness: 0.04,
    clearcoat: 0.95,
    clearcoatRoughness: 0.06,
    envMapIntensity: 0.85,
    transparent: false,
    depthWrite: true,
    side: THREE.FrontSide,
  });

  hookFishPhysicalShader(bodyMat, fishUniforms, sharedUniforms, "body");
  hookFishPhysicalShader(finMat, fishUniforms, sharedUniforms, "fin");
  hookFishPhysicalShader(eyeMat, fishUniforms, sharedUniforms, "eye");

  bodyMat.userData.fishUniforms = fishUniforms;
  return [bodyMat, finMat, eyeMat];
}

// High-resolution botanical 5-lobe Platanus Sycamore leaf & heart-notched Sakura petal textures
function createSingleBotanicalLeafTexture(isSakura = false) {
  const S = 128;
  const c = document.createElement("canvas");
  c.width = S;
  c.height = S;
  const ctx = c.getContext("2d");

  if (isSakura) {
    ctx.translate(S * 0.5, S * 0.54);
    ctx.beginPath();
    ctx.moveTo(0, 38);
    ctx.bezierCurveTo(-34, 22, -38, -24, -10, -42);
    ctx.lineTo(0, -31);
    ctx.lineTo(10, -42);
    ctx.bezierCurveTo(38, -24, 34, 22, 0, 38);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, -42, 0, 38);
    g.addColorStop(0, "#ffeef3");
    g.addColorStop(0.65, "#f9c5d5");
    g.addColorStop(1, "#ee96b2");
    ctx.fillStyle = g;
    ctx.fill();
  } else {
    ctx.translate(S * 0.5, S * 0.52);
    ctx.strokeStyle = "#7a4a18";
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, 20);
    ctx.lineTo(2, 48);
    ctx.stroke();

    const pts = [
      [0, 21], [-10, 24], [-26, 26], [-20, 13],
      [-33, 12], [-47, -1], [-32, -7],
      [-26, -14], [-32, -30], [-15, -22],
      [-9, -32], [0, -50], [9, -32],
      [15, -22], [32, -30], [26, -14],
      [32, -7], [47, -1], [33, 12],
      [20, 13], [26, 26], [10, 24],
    ];
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();

    const g = ctx.createRadialGradient(-4, -8, 4, 0, 0, 48);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.7, "#e8dec8");
    g.addColorStop(1, "#c4b292");
    ctx.fillStyle = g;
    ctx.fill();

    ctx.strokeStyle = "rgba(110, 72, 28, 0.55)";
    ctx.lineWidth = 1.4;
    [[0, -43], [-39, -1], [39, -1], [-20, 20], [20, 20]].forEach(([vx, vy]) => {
      ctx.beginPath();
      ctx.moveTo(0, 18);
      ctx.lineTo(vx, vy);
      ctx.stroke();
    });
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSnowflakeCrystalTexture() {
  const S = 64;
  const c = document.createElement("canvas");
  c.width = S;
  c.height = S;
  const ctx = c.getContext("2d");
  const cx = S * 0.5, cy = S * 0.5;

  const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, 26);
  g.addColorStop(0, "rgba(255,255,255,0.96)");
  g.addColorStop(0.45, "rgba(242,248,255,0.62)");
  g.addColorStop(1, "rgba(235,245,255,0.0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, 26, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "rgba(255,255,255,0.58)";
  ctx.lineWidth = 1.6;
  ctx.lineCap = "round";
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * 19, cy + Math.sin(a) * 19);
    ctx.stroke();
    for (const side of [-0.55, 0.55]) {
      const bx = cx + Math.cos(a) * 11, by = cy + Math.sin(a) * 11;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + Math.cos(a + side) * 6, by + Math.sin(a + side) * 6);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class ActorsAndWeather3D {
  constructor(scene, sharedUniforms, treeCrownEmitters = [], plants = []) {
    this.scene = scene;
    this.sharedUniforms = sharedUniforms;
    this.treeCrownEmitters = treeCrownEmitters.length
      ? treeCrownEmitters
      : [{ x: 6, y: 7, z: -15, kind: 0 }, { x: 12, y: 7, z: -13, kind: 0 }, { x: -15, y: 6, z: -10, kind: 0 }];

    this.fishGroup = new THREE.Group();
    this.fishGroup.name = "FishSchool3D";
    this.pelletGroup = new THREE.Group();
    this.pelletGroup.name = "FoodPellets3D";
    this.wildlifeGroup = new THREE.Group();
    this.wildlifeGroup.name = "BirdsAndDragonflies3D";
    this.weatherGroup = new THREE.Group();
    this.weatherGroup.name = "VolumetricWeather3D";

    scene.add(this.fishGroup, this.pelletGroup, this.wildlifeGroup, this.weatherGroup);

    this.geoCache = new Map();
    this.skinTexCache = new Map();

    this.fishes = [];
    this.pellets = [];
    this.totalEaten = 0;
    this.nameCursor = 0;
    this.globalSizeMul = 1.0;

    this._initPellets();
    this.dance = new LakeDance();
    this.swans = new SwanPair(this.wildlifeGroup,plants);
    this._initSparrowsAndDragonflies(plants);
    this.rainField = new RainField(plants);
    this.weatherGroup.add(this.rainField.streaks);
    this._initVolumetricSnow();
    this._initAerodynamicLeavesAndPetals();
  }

  randomFishName() {
    return FISH_NAMES[Math.floor(Math.random() * FISH_NAMES.length)];
  }

  _getFishGeo(species) {
    if (!this.geoCache.has(species)) {
      this.geoCache.set(species, buildSculptedFishGeometry(species));
    }
    return this.geoCache.get(species);
  }

  _getSkinTex(species, variant) {
    const key = `${species}_${variant}`;
    if (!this.skinTexCache.has(key)) {
      this.skinTexCache.set(key, createFishSkinTexture(species, variant));
    }
    return this.skinTexCache.get(key);
  }

  _spawnSingleFish({ id, name, species, variant = 0, scale = 1.0, custom = false, customSrc = null }) {
    const prof = SPECIES_3D_PROFILES[species] || SPECIES_3D_PROFILES.koi;
    const geo = this._getFishGeo(species);
    const tex = custom ? this._getSkinTex(species, 0) : this._getSkinTex(species, variant);

    const [bodyMat, finMat, eyeMat] = createFish3DMaterialTriplet(tex, this.sharedUniforms, species);
    if (custom && customSrc) {
      const img = new Image();
      img.onload = () => {
        const customTex = createFishSkinTexture(species, 0, img);
        bodyMat.map = customTex;
        finMat.map = customTex;
        bodyMat.needsUpdate = true;
        finMat.needsUpdate = true;
      };
      img.src = customSrc;
    }

    const mesh = new THREE.Mesh(geo, [bodyMat, finMat, eyeMat]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const spot = randomOpenWater3D(Math.random, Math.random() < 0.62);
    // Natural stratified cruising depths: ~55% bright upper-water cruisers (-0.12..-0.30m), ~45% deeper mysterious cruisers (-0.35..-0.78m)!
    const isSurfaceCruiser = Math.random() < 0.56;
    const cruiseDepth = isSurfaceCruiser
      ? -(0.12 + Math.random() * 0.18)
      : -(0.36 + Math.random() * 0.42);
    const heading = Math.random() * Math.PI * 2;
    const indivScale = (0.88 + Math.random() * 0.30) * scale;

    const fish = {
      id: id || `fish-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: name || FISH_NAMES[(this.nameCursor++) % FISH_NAMES.length],
      species,
      custom,
      customSrc,
      baseLen: prof.len,
      indivScale,
      mesh,
      mat: bodyMat,
      finMat,
      eyeMat,
      x: spot.x,
      y: cruiseDepth,
      z: spot.z,
      cruiseDepth,
      heading,
      speed: prof.speed * (0.75 + Math.random() * 0.4),
      baseSpeed: prof.speed * (0.78 + Math.random() * 0.35),
      turnRate: 0,
      swimPhase: Math.random() * Math.PI * 2,
      wanderPhase: Math.random() * Math.PI * 2,
      wakeTimer: Math.random() * 0.2,
      burstTimer: 0,
      eaten: 0,
    };

    mesh.userData.fishRef = fish;
    this._applyFishScaleAndPose(fish, 0);
    this.fishGroup.add(mesh);
    this.fishes.push(fish);
    return fish;
  }

  _applyFishScaleAndPose(f, pitch = 0, bank = 0) {
    const s = f.baseLen * f.indivScale * this.globalSizeMul;
    f.mesh.scale.set(s, s, s);
    f.mesh.position.set(f.x, f.y, f.z);
    f.mesh.rotation.order = "YXZ";
    f.mesh.rotation.y = -f.heading;
    f.mesh.rotation.z = pitch;
    f.mesh.rotation.x = bank;
  }

  syncPopulation(counts, sizePct = 100, customList = []) {
    this.globalSizeMul = Math.max(0.5, Math.min(1.8, sizePct / 100));

    const oldNormalBySpecies = new Map();
    const keepCustom = new Map();

    for (const f of this.fishes) {
      if (f.custom) keepCustom.set(f.id, f);
      else {
        if (!oldNormalBySpecies.has(f.species)) oldNormalBySpecies.set(f.species, []);
        oldNormalBySpecies.get(f.species).push(f);
      }
    }

    const nextFishes = [];
    for (const spId of Object.keys(SPECIES_3D_PROFILES)) {
      const target = Math.max(0, Math.round(counts[spId] || 0));
      const existing = oldNormalBySpecies.get(spId) || [];

      for (let i = 0; i < Math.min(target, existing.length); i++) nextFishes.push(existing[i]);
      for (let i = target; i < existing.length; i++) {
        this.fishGroup.remove(existing[i].mesh);
        existing[i].mat?.dispose();
        existing[i].finMat?.dispose();
        existing[i].eyeMat?.dispose();
      }
      this.fishes = nextFishes;
      for (let i = existing.length; i < target; i++) {
        this._spawnSingleFish({ species: spId, variant: i });
      }
    }

    const activeCustomIds = new Set(customList.map((c) => c.id));
    for (const [cid, cf] of keepCustom.entries()) {
      if (activeCustomIds.has(cid)) {
        nextFishes.push(cf);
      } else {
        this.fishGroup.remove(cf.mesh);
        if (cf.mat.map) cf.mat.map.dispose();
        cf.mat.dispose();
        cf.finMat?.dispose();
        cf.eyeMat?.dispose();
      }
    }
    this.fishes = nextFishes;

    for (const cDef of customList) {
      if (!keepCustom.has(cDef.id)) {
        this._spawnSingleFish({
          id: cDef.id,
          name: cDef.name,
          species: cDef.species || "koi",
          scale: cDef.scale || 1.0,
          custom: true,
          customSrc: cDef.src,
        });
      }
    }

    this.fishes.forEach((f) => this._applyFishScaleAndPose(f));
  }

  _initPellets() {
    const geo=new THREE.SphereGeometry(PELLET_RADIUS,9,6);
    geo.scale(1.08,.84,.94);
    const mat=new THREE.MeshStandardMaterial({
      color:0xb97131,roughness:.86,emissive:0x271207,
    });
    this.grains=new THREE.InstancedMesh(geo,mat,MAX_PELLETS);
    this.grains.count=0;
    this.grains.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.grains.frustumCulled=false;
    this.grainPose=new THREE.Object3D();
    this.pelletGroup.add(this.grains);
  }

  dropFeed(x,z,waterSim,count=FEED_COUNT) {
    const handful=scatterFeed(x,z,count);
    if(!handful.length)return 0;
    this.pellets.push(...handful);
    if(this.pellets.length>MAX_PELLETS)this.pellets.splice(0,this.pellets.length-MAX_PELLETS);
    // A single small splash for the handful leaves room for swimming wakes.
    waterSim?.addWorldImpulse(x,z,.4,.021);
    this._syncGrains();
    return handful.length;
  }

  _syncGrains(){
    const pose=this.grainPose;
    this.grains.count=this.pellets.length;
    if(!this.pellets.length)return;
    this.pellets.forEach((p,i)=>{
      pose.position.set(p.x,p.y,p.z);
      pose.scale.setScalar(p.size);
      pose.rotation.set(.17*Math.sin(p.angle+p.age*2),p.angle,.25);
      pose.updateMatrix();
      this.grains.setMatrixAt(i,pose.matrix);
    });
    this.grains.instanceMatrix.needsUpdate=true;
  }

  scareFishNear(x, z, radius = 2.8, waterSim = null) {
    for (const f of this.fishes) {
      const dx = f.x - x, dz = f.z - z;
      const d = Math.hypot(dx, dz);
      if (d < radius) {
        f.fleeHeading = Math.atan2(dz, dx) + (Math.random() - 0.5) * 0.45;
        f.burstTimer = 1.15;
        if (waterSim && f.y > -0.45) waterSim.addWorldImpulse(f.x, f.z, 0.52, -0.032);
      }
    }
  }

  _initSparrowsAndDragonflies(plants) {
    this.sparrows = [];
    for (const stoneIdx of [4,15,26,35]) {
      const rig = makeSparrow();
      const st = STEPPING_STONES_3D[stoneIdx];
      rig.group.position.set(st.x, DISC_TOP_Y, st.z);
      rig.group.rotation.y = Math.random()*Math.PI*2;
      this.wildlifeGroup.add(rig.group);
      this.sparrows.push({
        ...rig,
        stoneIdx,
        state: "perched",
        timer: 3 + Math.random() * 9,
        hopPhase: Math.random() * Math.PI * 2,
        fromPos: new THREE.Vector3(),
        toPos: new THREE.Vector3(),
        flightT: 0,
        flightDur: 1.2,
      });
    }

    this.dragonflies = [];
    const dfMat = new THREE.MeshPhysicalMaterial({ color: 0xc92b22, roughness: 0.38, clearcoat: 0.8 });
    const dfWingMat = new THREE.MeshPhysicalMaterial({
      color:0xdfebe5,roughness:.24,metalness:.09,transparent:true,opacity:.28,
      side:THREE.DoubleSide,depthWrite:false,iridescence:.41,
    });
    const eyeMat=new THREE.MeshStandardMaterial({color:0x402719,roughness:.24});
    const outline=new THREE.Shape();
    outline.moveTo(0,0);
    outline.bezierCurveTo(.018,.051,.026,.106,.003,.112);
    outline.bezierCurveTo(-.011,.114,-.016,.086,-.009,.052);
    outline.quadraticCurveTo(-.003,.019,0,0);
    const blade=new THREE.ShapeGeometry(outline,10);
    blade.rotateX(Math.PI/2);
    const coveAnchors = [[432,175],[363,244],[350,284],[316,137]].map(([u, v]) => fromPhoto(u, v));
    coveAnchors.forEach(([ax, az], idx) => {
      const df = new THREE.Group();
      const thorax=new THREE.Mesh(new THREE.SphereGeometry(.012,12,8),dfMat);
      thorax.scale.x=1.95;thorax.position.x=.028;
      const abdomen=new THREE.Mesh(new THREE.CylinderGeometry(.007,.003,.104,10),dfMat);
      abdomen.rotation.z=-Math.PI/2;abdomen.position.x=-.038;
      const wings=[];
      for(const side of [-1,1]){
        const eye=new THREE.Mesh(new THREE.SphereGeometry(.009,9,7),eyeMat);
        eye.position.set(.054,.002,side*.006);
        df.add(eye);
        for(const front of [true,false]){
          const wing=new THREE.Mesh(blade,dfWingMat);
          wing.position.set(front ? .036 : .024,.008,0);
          wing.scale.z=side;
          wing.rotation.order="YXZ";
          wing.rotation.y=side*(front ? .17 : -.32);
          df.add(wing);wings.push(wing);
        }
      }
      const nearby=plants.filter(p=>Math.hypot(p.x-ax,p.z-az)<3.35);
      df.add(thorax,abdomen);
      df.position.set(ax, 0.35, az);
      this.wildlifeGroup.add(df);
      this.dragonflies.push({
        group:df,wings,nearby,ax,az,
        targetX: ax, targetZ: az, targetY: 0.32,
        timer: idx * 0.8, dipCooldown: 2 + idx * 1.7,
      });
    });
  }

  startleSparrowsNear(stoneIndex) {
    let startled = 0;
    const clicked = STEPPING_STONES_3D[stoneIndex];
    for (const sp of this.sparrows) {
      if (sp.state !== "perched") continue;
      const st = STEPPING_STONES_3D[sp.stoneIdx];
      if (!clicked || Math.hypot(st.x - clicked.x, st.z - clicked.z) < 4.5) {
        this._launchSparrowFlight(sp);
        startled++;
      }
    }
    if (startled === 0 && this.sparrows[0]?.state === "perched") {
      this._launchSparrowFlight(this.sparrows[0]);
      startled = 1;
    }
    return startled;
  }

  _launchSparrowFlight(sp) {
    const occupied = new Set(this.sparrows.map((s) => s.stoneIdx));
    const choices = STEPPING_STONES_3D.filter(st => !occupied.has(st.index) && Math.abs(st.index-sp.stoneIdx)>4);
    if (!choices.length) return;
    const nextIdx = choices[Math.floor(Math.random()*choices.length)].index;
    const dst = STEPPING_STONES_3D[nextIdx];
    sp.fromPos.copy(sp.group.position);
    sp.toPos.set(dst.x + (Math.random() - 0.5) * 0.18, DISC_TOP_Y, dst.z + (Math.random() - 0.5) * 0.18);
    sp.stoneIdx = nextIdx;
    sp.state = "flying";
    sp.flightT = 0;
    sp.flightDur = Math.max(0.85, sp.fromPos.distanceTo(sp.toPos) / 6.2);
  }

  _initVolumetricSnow() {
    this.snowCount = 1350;
    const flakeGeo = new THREE.PlaneGeometry(0.11, 0.11);
    this.snowMat = new THREE.MeshBasicMaterial({
      map: createSnowflakeCrystalTexture(),
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.snowMesh = new THREE.InstancedMesh(flakeGeo, this.snowMat, this.snowCount);
    this.snowMesh.visible = false;
    this.snowMesh.frustumCulled = false;

    this.snowParticles = Array.from({ length: this.snowCount }, () => ({
      x: WATER_DOMAIN.minX + Math.random() * WATER_DOMAIN.width,
      y: Math.random() * 17,
      z: WATER_DOMAIN.minZ + Math.random() * WATER_DOMAIN.depth,
      fallSpeed: 0.85 + Math.random() * 0.85,
      size: 0.55 + Math.random() * 1.15,
      phase: Math.random() * Math.PI * 2,
      swirlFreq: 0.7 + Math.random() * 0.9,
    }));

    this.weatherGroup.add(this.snowMesh);
  }

  _initAerodynamicLeavesAndPetals() {
    const makeCurvedLeafGeo = (size) => {
      const g = new THREE.PlaneGeometry(size, size, 3, 3);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i) / size;
        const y = p.getY(i) / size;
        p.setZ(i, size * (0.18 * (x * x) - 0.10 * (y * y)));
      }
      g.computeVertexNormals();
      return g;
    };

    this.leafCount = 110;
    this.leafMat = new THREE.MeshStandardMaterial({
      map: createSingleBotanicalLeafTexture(false),
      alphaTest: 0.35,
      roughness: 0.65,
      side: THREE.DoubleSide,
    });
    this.leafMesh = new THREE.InstancedMesh(makeCurvedLeafGeo(0.24), this.leafMat, this.leafCount);
    this.leafMesh.frustumCulled = false;

    this.leaves = Array.from({ length: this.leafCount }, (_, idx) => ({
      active: false, floating: false,
      x: 0, y: -10, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0,
      phase: Math.random() * Math.PI * 2, floatAge: 0, scale: 0.78 + Math.random() * 0.48, idx,
    }));

    this.petalCount = 95;
    this.petalMat = new THREE.MeshStandardMaterial({
      map: createSingleBotanicalLeafTexture(true),
      alphaTest: 0.32,
      roughness: 0.60,
      side: THREE.DoubleSide,
    });
    this.petalMesh = new THREE.InstancedMesh(makeCurvedLeafGeo(0.115), this.petalMat, this.petalCount);
    this.petalMesh.frustumCulled = false;

    this.petals = Array.from({ length: this.petalCount }, (_, idx) => ({
      active: false, floating: false,
      x: 0, y: -10, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0,
      phase: Math.random() * Math.PI * 2, floatAge: 0, scale: 0.75 + Math.random() * 0.45, idx,
    }));

    this.weatherGroup.add(this.leafMesh, this.petalMesh);
  }

  _respawnBotanicalParticle(p, isSakura, seasonWeights) {
    let em = this.treeCrownEmitters[Math.floor(Math.random() * this.treeCrownEmitters.length)];
    if (isSakura) {
      const sakuras = this.treeCrownEmitters.filter((e) => e.kind === 1);
      if (sakuras.length && Math.random() < 0.78) {
        em = sakuras[Math.floor(Math.random() * sakuras.length)];
      }
    }
    p.active = true;
    p.floating = false;
    p.floatAge = 0;
    p.x = em.x + (Math.random() - 0.5) * 2.4;
    p.y = em.y + (Math.random() - 0.5) * 1.4;
    p.z = em.z + (Math.random() - 0.5) * 2.4;
    p.vx = 0;
    p.vy = -(0.55 + Math.random() * 0.35);
    p.vz = 0;
    p.rx = Math.random() * Math.PI * 2;
    p.ry = Math.random() * Math.PI * 2;
    p.rz = Math.random() * Math.PI * 2;

    if (!isSakura) {
      const wAut = seasonWeights.autumn || 0;
      const palette = wAut > 0.35
        ? [0xe59a24, 0xd87416, 0xefb434, 0xc2481a, 0xc98828]
        : [0x587c34, 0x768e38, 0x9b8e34];
      const hex = palette[Math.floor(Math.random() * palette.length)];
      this.leafMesh.setColorAt(p.idx, new THREE.Color(hex));
      if (this.leafMesh.instanceColor) this.leafMesh.instanceColor.needsUpdate = true;
    }
  }

  update({ dt, time, camera, waterSim, seasonWeights, effect, windDir, windStrength, onFishEat = null }) {
    this.dance.tick(dt,this,waterSim);
    this.swans.update(time,waterSim,this.dance);
    this._updatePelletsAndFish(dt, time, waterSim, seasonWeights, onFishEat);
    this._updateSparrowsAndDragonflies(dt, time, waterSim, seasonWeights, effect);
    const growth = Math.min(1, (seasonWeights.summer||0)*1.05 + (seasonWeights.spring||0)*.28
      + (seasonWeights.autumn||0)*.18 - (seasonWeights.winter||0)*1.2);
    this.rainField.update(dt,waterSim.obstacleTex.image,effect,windDir,windStrength,
      Math.max(0,growth),waterSim.surfaceMat.uniforms.uSkyHorizonColor.value);
    this._updateSnow(dt, time, camera, seasonWeights, effect, windDir, windStrength);
    this._updateBotanicalLeavesAndPetals(dt, time, waterSim, seasonWeights, effect, windDir, windStrength);
  }

  _updatePelletsAndFish(dt, time, waterSim, seasonWeights, onFishEat) {
    for (let i = this.pellets.length - 1; i >= 0; i--) {
      const p = this.pellets[i];
      p.age += dt;
      if (p.age > 3.5) p.y -= dt * 0.08;
      else p.y=.007+Math.sin(time*3.5+p.angle)*.004;
      if(p.age>16 || p.y< -1.1 || (p.y<-.18 && p.y<lakeBedDepthAt(p.x,p.z)+.035)){
        this.pellets.splice(i, 1);
      }
    }

    const winterFactor = seasonWeights.winter || 0;
    const seasonalTempo = 1.0 - winterFactor * 0.24;

    for (let i = 0; i < this.fishes.length; i++) {
      const f = this.fishes[i];
      f.burstTimer = Math.max(0, f.burstTimer - dt);

      const length = f.baseLen * f.indivScale * this.globalSizeMul;
      const hx = Math.cos(f.heading), hz = Math.sin(f.heading);
      const mouthX=f.x+hx*length*.4, mouthZ=f.z+hz*length*.4;
      let targetPellet = null;
      let bestPelletDist2 = 7.5**2;
      let bestPelletIdx = -1;
      for (let pIdx = 0; pIdx < this.pellets.length; pIdx++) {
        const p = this.pellets[pIdx];
        const d2 = (p.x-mouthX)**2 + (p.z-mouthZ)**2;
        if (d2 < bestPelletDist2) {
          bestPelletDist2 = d2;
          targetPellet = p;
          bestPelletIdx = pIdx;
        }
      }

      let desX=hx*1.1, desZ=hz*1.1;
      const wander = Math.sin(time * 0.55 + f.wanderPhase) * 0.42 + Math.cos(time * 0.23 + f.wanderPhase * 1.7) * 0.25;
      desX += Math.cos(f.heading + Math.PI * 0.5) * wander * 0.35;
      desZ += Math.sin(f.heading + Math.PI * 0.5) * wander * 0.35;

      for (let j = 0; j < this.fishes.length; j++) {
        if (i === j) continue;
        const o = this.fishes[j];
        const dx = f.x - o.x, dz = f.z - o.z;
        const d2 = dx * dx + dz * dz + 3.2*(f.y-o.y)**2;
        const radius = .56*(length + o.baseLen*o.indivScale*this.globalSizeMul) + .12;
        if (d2 < radius*radius && d2 > .00001) {
          const d = Math.sqrt(d2);
          const push = (1.-d/radius)**2 * 4.6;
          desX += dx/d * push;
          desZ += dz/d * push;
        } else if (d2 < 3.6 && f.species === o.species) {
          desX += .065 * Math.cos(o.heading);
          desZ += .065 * Math.sin(o.heading);
        }
      }

      // Leave space ahead of the breast and outstretched neck during a dive.
      if(this.swans)for(const bird of this.swans.birds){
        const pos=bird.group.position;
        if(Math.abs(f.y-pos.y)>.55 || Math.abs(f.x-pos.x)>3 || Math.abs(f.z-pos.z)>3)continue;
        const ax=bird.tip.x-pos.x,az=bird.tip.z-pos.z;
        const t=THREE.MathUtils.clamp(((mouthX-pos.x)*ax+(mouthZ-pos.z)*az)/(ax*ax+az*az+.001),0,1);
        const dx=mouthX-pos.x-t*ax,dz=mouthZ-pos.z-t*az;
        const d=Math.hypot(dx,dz);
        if(d<1.35){
          const force=6*(1-d/1.35)**2/Math.max(d,.01);
          desX+=dx*force;
          desZ+=dz*force;
        }
      }

      // A powered stroke is followed by a glide. Smaller fish beat their tails faster.
      const cycle = time*(1.48+.29*Math.sin(f.wanderPhase)) + f.wanderPhase;
      const thrust = THREE.MathUtils.smoothstep(Math.sin(cycle + .38*Math.sin(cycle*1.7)), -.63, .66);
      let targetY = f.cruiseDepth - winterFactor*.08 + .069*Math.sin(cycle*.42) + .024*Math.sin(time*.91+f.wanderPhase);
      let targetSpeed = f.baseSpeed * seasonalTempo * (f.burstTimer>0 ? 2.35 : .48+.63*thrust);
      if (targetPellet) {
        const dx = targetPellet.x - f.x;
        const dz = targetPellet.z - f.z;
        const d = Math.hypot(dx, dz) || 1e-4;
        desX += (dx / d) * 2.6;
        desZ += (dz / d) * 2.6;
        targetY = Math.min(-0.055, targetPellet.y - 0.05);
        targetSpeed = Math.max(targetSpeed, f.baseSpeed * 1.75);

        if (bestPelletDist2 < (.16 + .12*length)**2 && Math.abs(f.y - targetY) < .18 + length*.1) {
          this.pellets.splice(bestPelletIdx, 1);
          f.eaten++;
          this.totalEaten++;
          if (waterSim) waterSim.addWorldImpulse(targetPellet.x, targetPellet.z, .34, -.019);
          if (onFishEat) onFishEat(f);
        }
      }

      const fleeing=f.burstTimer>0 && f.fleeHeading!=null;
      const dance=this.dance;
      const spot=!targetPellet && !fleeing && dance?.amount ? dance.target(f) : null;
      if(spot){
        const mix=dance.amount;
        targetY+=(-spot.depth-targetY)*mix;
        const dx=spot.x-f.x,dz=spot.z-f.z;
        const d=Math.hypot(dx,dz);
        const pull=5*mix/Math.max(.25,d);
        desX=desX*(1-mix*.86)+dx*pull;
        desZ=desZ*(1-mix*.86)+dz*pull;
        targetSpeed+=(Math.min(1.78,.51+d*1.8)-targetSpeed)*mix;
      }
      // A warm, restrained glint on the scales keeps dark fish readable
      // over the stones. Ease it away when a fish breaks formation.
      if(spot || f.gleam){
        const shine=spot ? dance.amount*(.045+.055*dance.accent) : 0;
        f.gleam=(f.gleam||0)+(shine-(f.gleam||0))*(1-Math.exp(-dt*6));
        if(f.gleam<.0001)f.gleam=0;
        f.mat.emissive?.setRGB(f.gleam,f.gleam*.77,f.gleam*.35);
      }
      const goal=fleeing?f.fleeHeading:Math.atan2(desZ,desX);
      if(!spot || !followSlot(f,spot,dt,length,dance.amount))
        moveFish(f,dt,length,goal,targetSpeed,fleeing?4.2:targetPellet||spot?3.45:2.15);

      const bedY = lakeBedDepthAt(f.x, f.z);
      const surface = -Math.max(.08, length*(targetPellet ? .165 : .196));
      const bottom = Math.min(surface, bedY + .095 + length*.20);
      const prevY = f.y;
      const depth = THREE.MathUtils.clamp(targetY,bottom,surface);
      f.y = THREE.MathUtils.clamp(f.y + (depth-f.y)*(1-Math.exp(-dt*(targetPellet?3.5:1.75))),bottom,surface);
      const work = targetPellet || f.burstTimer>0 ? 1 :
        spot ? Math.min(1, .32+.27*thrust+.45*dance.accent) : thrust;
      const effort = .28+.46*work+Math.min(.42,.14*Math.abs(f.turnRate)+f.speed*.21);
      f.swimPhase += dt*(2.3+work*1.8+4.1*f.speed/Math.max(.34,length));
      const fu = f.mat.userData.fishUniforms;
      fu.uSwimPhase.value = f.swimPhase;
      fu.uSwimAmp.value += (effort-fu.uSwimAmp.value)*(1-Math.exp(-dt*6));
      fu.uTurnBend.value = THREE.MathUtils.clamp(f.turnRate*.36,-1,1);
      const rise = (f.y-prevY) / Math.max(dt,.001);
      const pitch = THREE.MathUtils.clamp(Math.atan2(rise, .25+f.speed)*.63,-.24,.22);
      const bank = -.21*Math.tanh(f.turnRate*.64);
      this._applyFishScaleAndPose(f, pitch, bank);

      f.wakeTimer -= dt;
      if (waterSim && f.wakeTimer <= 0 && f.y > -0.44) {
        f.wakeTimer = 0.085 + Math.random() * 0.05;
        const surfFactor = Math.max(0, (0.45 + f.y) / 0.40);
        const halfL = f.baseLen * f.indivScale * this.globalSizeMul * 0.44;
        const sweep = length*(.09*effort*Math.sin(f.swimPhase-5.4)+.14*fu.uTurnBend.value);
        const tailX = f.x - Math.cos(f.heading) * halfL - hz*sweep;
        const tailZ = f.z - Math.sin(f.heading) * halfL + hx*sweep;
        const amp = (0.0045 + f.speed * 0.0065) * surfFactor;
        const sign = Math.sin(f.swimPhase) >= 0 ? 1 : -1;
        waterSim.addWorldImpulse(tailX, tailZ, 0.30, amp * sign);
      }
    }
    this._syncGrains();
  }

  _updateSparrowsAndDragonflies(dt, time, waterSim, seasonWeights, effect) {
    const hideBirds = effect === "rain";
    for (const sp of this.sparrows) {
      sp.group.visible = !hideBirds;
      if (hideBirds) continue;
      poseSparrow(sp,dt,time,seasonWeights.winter || 0);
      if (sp.state==="perched" && sp.timer<=0) this._launchSparrowFlight(sp);
    }
    const showDf = (seasonWeights.summer || 0) > 0.35 && effect !== "rain" && effect !== "snow";
    for (const df of this.dragonflies) {
      df.group.visible = showDf;
      if (!showDf) continue;
      df.timer -= dt;
      df.dipCooldown -= dt;
      if (df.timer <= 0) {
        df.timer = 1.4 + Math.random() * 2.2;
        df.targetX = df.ax + (Math.random() - 0.5) * 3.6;
        df.targetZ = df.az + (Math.random() - 0.5) * 2.4;
        df.targetY = 0.24 + Math.random() * 0.35;
      }
      if (df.dipCooldown <= 0) {
        df.dipCooldown = 5.5 + Math.random() * 6.0;
        df.targetY = 0.03;
      }
      const pos = df.group.position;
      const vx = (df.targetX - pos.x) * 2.6, vz = (df.targetZ - pos.z) * 2.6;
      pos.x += vx * dt;
      pos.z += vz * dt;
      let floor=0;
      for(const p of df.nearby){
        const d=Math.hypot(pos.x-p.x,pos.z-p.z)-p.r;
        const top=p.lift+(p.raised ? .31 : .18);
        floor=Math.max(floor,top*(1-THREE.MathUtils.smoothstep(d,.12,.51)));
      }
      if(df.targetY<.06 && floor>.03)df.targetY=.36;
      pos.y=Math.max(floor,pos.y+(df.targetY-pos.y)*(1-Math.exp(-dt*5))+.105*dt*Math.sin(time*7.5+df.ax));
      if (pos.y < 0.055 && df.targetY < 0.06) {
        df.targetY = 0.36;
        if (waterSim && signedDistToShore(pos.x, pos.z) > 0.3) waterSim.addWorldImpulse(pos.x, pos.z, 0.26, 0.014);
      }
      if (Math.hypot(vx, vz) > 0.04) df.group.rotation.y = -Math.atan2(vz, vx);
      for(const [i,wing] of df.wings.entries()) {
        wing.rotation.x=wing.scale.z*(.46*Math.sin(time*85+df.ax+(i%2)*1.04)-.08);
      }
    }
  }

  _updateSnow(dt, time, camera, seasonWeights, effect, windDir, windStrength) {
    const winterFlurry = effect === "flurry";
    const heavySnow = effect === "snow";
    const targetOp = heavySnow ? 0.88 : winterFlurry ? 0.48 : 0.0;

    this.snowMat.opacity += (targetOp - this.snowMat.opacity) * Math.min(1, dt * 2.5);
    this.snowMesh.visible = this.snowMat.opacity > 0.015;
    if (!this.snowMesh.visible) return;

    const activeFlakes = Math.round(this.snowCount * (heavySnow ? 1 : .28) * (this.weatherScale ?? 1));
    this.snowMesh.count = activeFlakes;
    const dummy = new THREE.Object3D();
    const camQuat = camera.quaternion;
    const wx = windDir.x * (0.45 + windStrength * 1.85);
    const wz = windDir.y * (0.45 + windStrength * 1.85);

    for (let i = 0; i < activeFlakes; i++) {
      const p = this.snowParticles[i];
      const swirlX = Math.sin(time * p.swirlFreq + p.phase + p.y * 0.45) * (0.55 + windStrength * 0.65);
      const swirlZ = Math.cos(time * p.swirlFreq * 0.85 + p.phase + p.x * 0.35) * (0.55 + windStrength * 0.65);

      p.x += (wx + swirlX) * dt;
      p.y -= p.fallSpeed * dt;
      p.z += (wz + swirlZ) * dt;

      if (p.y < -0.1 || p.x > WATER_DOMAIN.maxX || p.x < WATER_DOMAIN.minX || p.z > WATER_DOMAIN.maxZ || p.z < WATER_DOMAIN.minZ) {
        p.x = WATER_DOMAIN.minX + Math.random() * WATER_DOMAIN.width - wx * 1.5;
        p.y = 13 + Math.random() * 5;
        p.z = WATER_DOMAIN.minZ + Math.random() * WATER_DOMAIN.depth;
      }

      dummy.position.set(p.x, p.y, p.z);
      dummy.quaternion.copy(camQuat);
      dummy.rotateZ(time * 0.8 + p.phase);
      dummy.scale.setScalar(p.size * THREE.MathUtils.smoothstep(dummy.position.distanceTo(camera.position),.85,6.5));
      dummy.updateMatrix();
      this.snowMesh.setMatrixAt(i, dummy.matrix);
    }
    this.snowMesh.instanceMatrix.needsUpdate = true;
  }

  _updateBotanicalLeavesAndPetals(dt, time, waterSim, seasonWeights, effect, windDir, windStrength) {
    const wSpr = seasonWeights.spring || 0;
    const wAut = seasonWeights.autumn || 0;
    const wWin = seasonWeights.winter || 0;

    const wantLeaves = wWin < 0.65 && (wAut > 0.25 || effect === "wind")
      ? Math.min(this.leafCount, Math.round(wAut * 68 + (effect === "wind" ? 48 : 0)))
      : 0;
    this._stepAerodynamicGroup(this.leaves, this.leafMesh, wantLeaves, false, dt, time, waterSim, seasonWeights, windDir, windStrength);

    const wantPetals = wSpr > 0.25
      ? Math.min(this.petalCount, Math.round(wSpr * (effect === "wind" ? 95 : 54)))
      : 0;
    this._stepAerodynamicGroup(this.petals, this.petalMesh, wantPetals, true, dt, time, waterSim, seasonWeights, windDir, windStrength);
  }

  _stepAerodynamicGroup(list, instMesh, targetActive, isSakura, dt, time, waterSim, seasonWeights, windDir, windStrength) {
    const dummy = new THREE.Object3D();
    let activeCount = 0;

    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (!p.active && activeCount < targetActive && Math.random() < dt * 3.5) {
        this._respawnBotanicalParticle(p, isSakura, seasonWeights);
      }
      if (!p.active) {
        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        instMesh.setMatrixAt(i, dummy.matrix);
        continue;
      }
      activeCount++;

      if (!p.floating) {
        const flutterFreq = isSakura ? 2.8 : 2.1;
        const slip = Math.sin(time * flutterFreq + p.phase) * (isSakura ? 0.95 : 1.25);
        const lift = Math.abs(Math.sin(time * flutterFreq + p.phase)) * 0.34;
        const wx = windDir.x * (0.55 + windStrength * 2.6) - windDir.y * slip;
        const wz = windDir.y * (0.55 + windStrength * 2.6) + windDir.x * slip;

        p.x += wx * dt;
        p.z += wz * dt;
        p.y += (p.vy + lift) * dt;
        p.rx += (1.6 + windStrength * 1.4) * dt * Math.cos(time * 1.7 + p.phase);
        p.ry += (1.2 + windStrength) * dt;
        p.rz = Math.sin(time * flutterFreq + p.phase) * 0.72;

        const sd = signedDistToShore(p.x, p.z);
        if (sd > 0.22 && p.y <= 0.014) {
          p.y = 0.014;
          p.floating = true;
          p.floatAge = 0;
          if (waterSim && Math.random() < 0.55) waterSim.addWorldImpulse(p.x, p.z, 0.24, isSakura ? 0.008 : 0.013);
        } else if (sd <= 0.22 && p.y <= 0.99) {
          p.y = 0.995;
          p.floating = true;
          p.floatAge = 3.5;
        }
      } else {
        p.floatAge += dt;
        if (p.y < 0.1) {
          const drift = 0.12 + windStrength * 0.28;
          const nx = p.x + windDir.x * drift * dt;
          const nz = p.z + windDir.y * drift * dt;
          if (signedDistToShore(nx, nz) > 0.25) {
            p.x = nx;
            p.z = nz;
          }
          p.y = 0.014 + Math.sin(time * 2.2 + p.phase) * 0.008;
        }
        p.rx *= Math.max(0, 1 - dt * 5);
        p.rz *= Math.max(0, 1 - dt * 5);
        p.ry += dt * 0.18 * (0.3 + windStrength);
        if (p.floatAge > 7.5 || activeCount > targetActive + 8) p.active = false;
      }

      const fadeOut = p.floating && p.floatAge > 6.2 ? Math.max(0, 1 - (p.floatAge - 6.2) / 1.3) : 1.0;
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(p.rx, p.ry, p.rz);
      dummy.scale.setScalar(p.scale * fadeOut);
      dummy.updateMatrix();
      instMesh.setMatrixAt(i, dummy.matrix);
    }
    instMesh.instanceMatrix.needsUpdate = true;
    instMesh.visible = activeCount > 0;
  }
}
