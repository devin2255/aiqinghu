// ============================================================================
// PHOTOREALISTIC 3D CAMPUS ARCHITECTURE + 4-LEVEL SPLINE TREES & FOLIAGE
// - High-res 1024px offline-baked PBR textures + HDR PMREM Sky IBL reflections.
// - 4-Level Catmull-Rom spline-curved Platanus trees with buttress root flares,
//   exfoliating bark normal maps, 1024px serrated 5-lobe leaf sprays, cuticle
//   specular sheen, subsurface sun glow, and alpha-tested dappled leaf shadows.
// - Feathery multi-tier umbrella weeping willows & whorled needle-bough conifers
//   (zero primitive cones or straight cylinder sticks!).
// - Detailed Chinese hexagonal pavilion (stone plinths, eave rafters, carved
//   lattice Meirenkao, clearcoat glazed barrel tiles, palace lantern), voussoir
//   3-arch granite bridge, and mullioned reflective-glass campus buildings.
// ============================================================================

import { LotusGarden } from "./lotus-3d.js";
import * as THREE from "../vendor/three.module.min.js";
import {
  WATER_DOMAIN,
  LAKE_SHORE_3D,
  GRASS_ISLAND_3D,
  fromPhoto,
  PAVILION_PLATFORM_3D,
  PAVILION_3D,
  ARCH_BRIDGE_3D,
  AVENUE_BRIDGE_3D,
  AVENUE_APPROACHES_3D,
  AVENUE_ROWS_3D,
  avenueDistance,
  isAvenueBank,
  COURT_3D,
  courtPoint,
  insideCourt,
  BAMBOO_ISLET_3D,
  STEPPING_STONES_3D,
  DISC_TOP_Y,
  DISC_THICKNESS,
  FOOTBRIDGE_3D,
  lakeBedDepthAt,
  signedDistToShore,
} from "./lake-layout-3d.js";
import {
  createStoneMasonryPBR,
  createConcretePBR,
  createGlazedTilePBR,
  createTimberPBR,
  createLakeBedPBR,
  createWhitewashedBarkPBR,
  createSycamoreClusterPBR,
  createWillowCurtainPBR,
  createConiferBoughTexture,
} from "./procedural-textures.js";
import { createPhysicalSkyMaterial } from "./postfx-3d.js";

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createWinterTwigClusterTexture() {
  const S = 512;
  const c = document.createElement("canvas");
  c.width = S;
  c.height = S;
  const ctx = c.getContext("2d");
  const rand = mulberry32(811);

  function branch(x, y, len, ang, width, depth) {
    if (depth <= 0 || len < 6) return;
    const xm = x + Math.cos(ang + (rand() - 0.5) * 0.16) * len * 0.5;
    const ym = y + Math.sin(ang + (rand() - 0.5) * 0.16) * len * 0.5;
    const nx = x + Math.cos(ang) * len;
    const ny = y + Math.sin(ang) * len;
    const lum = Math.round(178 + (4 - depth) * 18);
    ctx.strokeStyle = `rgba(${lum},${lum},${lum},0.94)`;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(xm, ym, nx, ny);
    ctx.stroke();

    const sub = depth >= 3 ? 3 : 2;
    for (let i = 0; i < sub; i++) {
      const spread = (i - (sub - 1) * 0.5) * (0.50 + rand() * 0.24) + (rand() - 0.5) * 0.16;
      branch(nx, ny, len * (0.63 + rand() * 0.15), ang + spread, width * 0.65, depth - 1);
    }
  }

  for (let k = 0; k < 8; k++) {
    const baseAng = (k / 8) * Math.PI * 2 + (rand() - 0.5) * 0.28;
    branch(S * 0.5, S * 0.54, 72 + rand() * 20, baseAng, 5.2, 4);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

// Enhance PBR materials with rain wetness, upward-normal 3D snow accumulation,
// projected underwater sunlit caustics, and exact `-worldPos.y` Mie lake turbidity!
export function enhanceWeatherPBRMaterial(
  mat,
  sharedUniforms,
  { snowScale = 1.0, underwaterCaustics = false, underwaterTurbidity = false } = {}
) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWetness = sharedUniforms.uWetness;
    shader.uniforms.uWinterSnow = sharedUniforms.uWinterSnow;
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.uniforms.uSunDir = sharedUniforms.uSunDir;
    shader.uniforms.uCausticStrength = sharedUniforms.uCausticStrength;
    shader.uniforms.uWaterScatterColor = sharedUniforms.uWaterScatterColor;
    shader.uniforms.uWaterTurbidity = sharedUniforms.uWaterTurbidity;
    shader.uniforms.uSnowScale = { value: snowScale };
    if(mat.defines.LAKE_GRAVEL) shader.uniforms.uBedContact = { value: mat.userData.bedContact };
    if (mat.defines.AVENUE_MASONRY) {
      const b = AVENUE_BRIDGE_3D;
      shader.uniforms.uBridgeFrame = { value: new THREE.Vector4(b.x, b.z, Math.cos(b.angle), Math.sin(b.angle)) };
      shader.uniforms.uBridgeSize = { value: new THREE.Vector2(b.span, b.width) };
    }

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
         varying vec3 vWeatherWorldPos;
         varying vec3 vWeatherWorldNormal;`
      )
      .replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>
         vec4 wPos4 = modelMatrix * vec4(transformed, 1.0);
         #ifdef USE_INSTANCING
           wPos4 = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
         #endif
         vWeatherWorldPos = wPos4.xyz;
         mat3 wNormMat = mat3(modelMatrix);
         #ifdef USE_INSTANCING
           wNormMat = mat3(modelMatrix) * mat3(instanceMatrix);
         #endif
         vWeatherWorldNormal = normalize(wNormMat * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
         uniform float uWetness;
         uniform float uWinterSnow;
         uniform float uTime;
         uniform vec3 uSunDir;
         uniform float uCausticStrength;
         uniform vec3 uWaterScatterColor;
         uniform float uWaterTurbidity;
         uniform float uSnowScale;
         #ifdef LAKE_GRAVEL
           uniform sampler2D uBedContact;
         #endif
         #ifdef AVENUE_MASONRY
           uniform vec4 uBridgeFrame;
           uniform vec2 uBridgeSize;
         #endif
         varying vec3 vWeatherWorldPos;
         varying vec3 vWeatherWorldNormal;

         float wHash21(vec2 p) {
           p = fract(p * vec2(127.1, 311.7));
           p += dot(p, p + 34.23);
           return fract(p.x * p.y);
         }
         float wNoise2(vec2 p) {
           vec2 i = floor(p);
           vec2 f = fract(p);
           f = f * f * (3.0 - 2.0 * f);
           return mix(
             mix(wHash21(i), wHash21(i + vec2(1.0, 0.0)), f.x),
             mix(wHash21(i + vec2(0.0, 1.0)), wHash21(i + vec2(1.0, 1.0)), f.x),
             f.y
           );
         }
         float causticPattern(vec2 p, float t) {
           // Two refracted patterns with shifting cell boundaries.
           vec2 q = p*4.94;
           q+=.83*sin(q.yx*1.23+vec2(t*.61,-t*.75))+.51*cos(q.xy*1.61+t*.43);
           vec2 v=sin(q+vec2(-t*.65,t*.43))+.72*cos(q.yx*1.38-t*.36);
           float edge=abs(v.x+v.y);
           return .67*exp(-edge*edge*92.)+.33*exp(-edge*edge*10.);
         }`
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
         #ifdef LAKE_GRAVEL
           vec2 river=vWeatherWorldPos.xz;
           float bedNoise=wNoise2(river*.88)*.47+wNoise2(river*4.5)*.29+wNoise2(river*16.)*.24;
           float grit=wNoise2(river*68.);
           diffuseColor.rgb *= mix(vec3(.66,.83,.64),vec3(2.45,2.38,2.05),bedNoise)*(.62+.76*grit);
         #endif
         #ifdef RIVER_ROCK
           vec2 rp = vWeatherWorldPos.xz + vWeatherWorldPos.y*vec2(.43,.79);
           float sediment = wNoise2(rp*24.)*.49+wNoise2(rp*61.)*.26+wNoise2(rp*132.)*.25;
           diffuseColor.rgb *= (.32+sediment*1.23)*(.62+.38*smoothstep(.02,.79,vWeatherWorldNormal.y));
         #endif
         #ifdef WEATHERED_STONE
           vec2 stone=vWeatherWorldPos.xz+vWeatherWorldPos.y*vec2(.57,.91);
           float mineral=.46*wNoise2(stone*2.8)+.31*wNoise2(stone*12.)+.23*wNoise2(stone*43.);
           diffuseColor.rgb *= mix(vec3(.51,.56,.49),vec3(1.42,1.37,1.28),mineral);
           float moss=(1.-smoothstep(.06,.38,vWeatherWorldPos.y)) * smoothstep(.41,.67,mineral);
           diffuseColor.rgb*=mix(vec3(1.),vec3(.41,.62,.36),moss*.74);
         #endif
         #ifdef RENDERED_WALL
           vec2 facade=vec2(vWeatherWorldPos.x+.74*vWeatherWorldPos.z, vWeatherWorldPos.y);
           float weather=.36*wNoise2(facade*vec2(6.,.6))+.39*wNoise2(facade*3.2)+.25*wNoise2(facade*38.);
           diffuseColor.rgb*=mix(vec3(.71,.65,.51),vec3(1.33,1.26,1.21),weather);
           diffuseColor.rgb*=mix(.54,1.,smoothstep(.94,1.87,vWeatherWorldPos.y+.37*weather));
         #endif
         #ifdef GLAZED_CLAY
           vec2 tile=vWeatherWorldPos.xz+vWeatherWorldPos.y*.74;
           float glaze=.36*wNoise2(tile*4.)+.42*wNoise2(tile*14.)+.22*wNoise2(tile*72.);
           diffuseColor.rgb*=mix(vec3(.46,.35,.21),vec3(1.26,1.18,.95),glaze);
         #endif
         #ifdef LACQUER
           vec2 grain=vec2((vWeatherWorldPos.x+.61*vWeatherWorldPos.z)*67.,vWeatherWorldPos.y*2.);
           float streak=wNoise2(grain+sin(grain.y)*.28);
           diffuseColor.rgb*=mix(vec3(.48,.55,.46),vec3(1.35,1.18,.92),streak);
         #endif
         #ifdef NEEDLE_LEAF
           float sprig=wNoise2(vWeatherWorldPos.xz*6.+vWeatherWorldPos.y*2.);
           diffuseColor.rgb=diffuseColor.rgb*1.4+mix(vec3(.013,.032,.009),vec3(.064,.112,.03),sprig);
         #endif
         #ifdef CAMPUS_TURF
           vec2 lawn = vWeatherWorldPos.xz;
           float turfMix = wNoise2(lawn * 0.42) * 0.40 + wNoise2(lawn * 1.64) * 0.32
                       + wNoise2(lawn * 5.3) * 0.18 + wNoise2(lawn * 14.0) * 0.10;
           float hill = smoothstep(0.96, 1.28, vWeatherWorldPos.y);
           diffuseColor.rgb *= mix(vec3(0.48, 0.58, 0.54), vec3(1.50, 1.40, 1.23), turfMix);
           diffuseColor.rgb *= mix(vec3(1.0), vec3(2.65, 1.72, 1.38), hill * (0.45 + turfMix));
         #endif
         #ifdef AVENUE_MASONRY
           // Both mouths are open to daylight. Shade only the vault interior.
           vec2 offset = vWeatherWorldPos.xz - uBridgeFrame.xy;
           float along = abs(dot(offset, vec2(uBridgeFrame.z, -uBridgeFrame.w))) / uBridgeSize.x;
           float intoArch = 0.5 - abs(dot(offset, uBridgeFrame.wz)) / uBridgeSize.y;
           float shade = smoothstep(0.0, 0.14, intoArch) * (1.0 - smoothstep(0.39, 0.51, along));
           diffuseColor.rgb *= 1.0 - 0.88 * shade * (1.0 - smoothstep(0.92, 1.1, vWeatherWorldPos.y));
         #endif
         // Subtle capillary water-wicking damp rim just above Y=0 waterline on stone/pillars
         if (vWeatherWorldPos.y > -0.02 && vWeatherWorldPos.y < 0.18) {
           float wick = 1.0 - smoothstep(0.0, 0.18, vWeatherWorldPos.y);
           diffuseColor.rgb *= mix(1.0, 0.68, wick);
         }
         if (vWeatherWorldPos.y > 0.02 && uWetness > 0.005) {
           diffuseColor.rgb *= mix(1.0, 0.75, uWetness);
         }
         if (vWeatherWorldPos.y > 0.06 && uWinterSnow * uSnowScale > 0.01) {
           float sn = wNoise2(vWeatherWorldPos.xz * 2.6) * 0.22;
           float upMask = smoothstep(0.36 - sn, 0.72, vWeatherWorldNormal.y);
           // Break up accumulated snow and preserve a trace of the material
           // below it, so paths, steps and the pavilion roof retain relief.
           float grain = wNoise2(vWeatherWorldPos.xz*17.);
           float snowAmt = clamp(upMask * uWinterSnow * uSnowScale * (0.88+sn), 0.0, 0.92);
           vec3 snow = vec3(0.93, 0.955, 0.985) * (.88+.21*sn+.085*grain);
           diffuseColor.rgb = mix(diffuseColor.rgb, snow, snowAmt);
         }
         ${
           underwaterCaustics
             ? `
         if (vWeatherWorldPos.y < -0.01 && uCausticStrength > 0.01) {
           vec2 cUv = vWeatherWorldPos.xz - uSunDir.xz * (vWeatherWorldPos.y / max(uSunDir.y, 0.25));
           float caust = causticPattern(cUv, uTime);
           float camDist = length(cameraPosition - vWeatherWorldPos);
           float distAtten = (1.0-smoothstep(12.0, 38.0, camDist)) * 0.72 + 0.28;
           float depthFade = smoothstep(0.0, 0.14, -vWeatherWorldPos.y) * smoothstep(-2.6, -.38, vWeatherWorldPos.y);
           diffuseColor.rgb += vec3(.098, .12, .088) * caust * uCausticStrength * depthFade * distAtten;
         }`
             : ""
         }`
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
         if (vWeatherWorldPos.y > -0.02 && vWeatherWorldPos.y < 0.16) {
           float wickR = 1.0 - smoothstep(0.0, 0.16, vWeatherWorldPos.y);
           roughnessFactor = mix(roughnessFactor, 0.18, wickR * 0.8);
         }
         if (vWeatherWorldPos.y > 0.02 && uWetness > 0.005) {
           roughnessFactor = mix(roughnessFactor, 0.24, uWetness * 0.66);
         }
         if (vWeatherWorldPos.y > 0.06 && uWinterSnow * uSnowScale > 0.01) {
           float upR = smoothstep(0.40, 0.74, vWeatherWorldNormal.y) * uWinterSnow * uSnowScale;
           roughnessFactor = mix(roughnessFactor, 0.84, clamp(upR, 0.0, 1.0));
         }`
      )
      .replace(
        "#include <opaque_fragment>",
        `#include <opaque_fragment>
         ${
           underwaterTurbidity
             ? `
         // Authentic Mie suspended-phytoplankton depth scattering:
         // Shallow shore gravel (0.25m) stays visible; deep central basin (1.4m) fades into rich jade-slate lake depth!
         if (vWeatherWorldPos.y < -0.005) {
           float subD = max(0.0, -vWeatherWorldPos.y);
           float turb = 1.0 - exp(-subD * uWaterTurbidity * .73);
           #ifdef LAKE_GRAVEL
             vec2 gravelUV=(vWeatherWorldPos.xz-vec2(${WATER_DOMAIN.minX.toFixed(2)},${WATER_DOMAIN.minZ.toFixed(2)}))/vec2(${WATER_DOMAIN.width.toFixed(2)},${WATER_DOMAIN.depth.toFixed(2)});
             gl_FragColor.rgb*=texture2D(uBedContact,gravelUV).r;
           #endif
           gl_FragColor.rgb *= exp(-subD*vec3(.225,.076,.082));
           gl_FragColor.rgb = mix(gl_FragColor.rgb, uWaterScatterColor, clamp(turb, 0.0, 0.91));
         }`
             : ""
         }`
      );
  };
  mat.customProgramCacheKey = () =>
    `weather_pbr_v2_${snowScale.toFixed(2)}_${underwaterCaustics ? 1 : 0}_${underwaterTurbidity ? 1 : 0}`;
  return mat;
}

function enhanceBarkWindMaterial(mat, sharedUniforms) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.uniforms.uWindDir = sharedUniforms.uWindDir;
    shader.uniforms.uWindStrength = sharedUniforms.uWindStrength;
    shader.uniforms.uWinterSnow = sharedUniforms.uWinterSnow;
    shader.uniforms.uWetness = sharedUniforms.uWetness;

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
         attribute vec3 aWindInfo;
         uniform float uTime;
         uniform vec2 uWindDir;
         uniform float uWindStrength;
         varying vec3 vBarkWorldNormal;
         varying float vBarkBranchW;
         varying vec3 vBarkP;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
         float wStr = uWindStrength;
         float gust = 0.65 + 0.35 * sin(uTime * 1.15 + aWindInfo.z * 6.283 + dot(position.xz, uWindDir) * 0.14);
         float sway1 = sin(uTime * 1.05 + aWindInfo.z * 6.283) * 0.15 * wStr * gust + 0.13 * wStr * gust;
         float sway2 = sin(uTime * 2.35 + aWindInfo.z * 11.3 + position.y * 0.7) * 0.13 * wStr;
         vec2 disp = uWindDir * (sway1 * aWindInfo.x + sway2 * aWindInfo.y)
                   + vec2(-uWindDir.y, uWindDir.x) * (cos(uTime * 1.8 + aWindInfo.z * 9.1) * 0.065 * wStr * aWindInfo.y);
         transformed.x += disp.x;
         transformed.z += disp.y;
         transformed.y -= length(disp) * 0.11 * aWindInfo.y;
         vBarkWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
         vBarkP = position;
         vBarkBranchW = aWindInfo.y;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
         uniform float uWinterSnow;
         uniform float uWetness;
         varying vec3 vBarkWorldNormal;
         varying float vBarkBranchW;
         varying vec3 vBarkP;`
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
         // Pale exfoliating bark with dark fissures. Use rest coordinates so patches
         // follow the wind, including across the UV seam of each branch.
         vec2 p = vec2(vBarkP.x+.63*vBarkP.z,vBarkP.y-.32*vBarkP.z);
         vec2 q=p*vec2(31.,18.)+sin(p.yx*27.)*.76+cos(p*54.)*.49+sin(p.yx*99.)*.23;
         float islands=sin(q.x)+sin(q.y)+.52*cos(q.y*2.2+q.x*.83)+.3*sin(q.x*3.1+q.y*2.9);
         float flecks=sin(q.y*3.7+sin(q.x*4.2))*cos(q.x*5.9);
         float paint=(1.-smoothstep(.409,.43,vMapUv.y))*(1.-smoothstep(2.02,2.055,vBarkP.y+flecks*.012+sin(p.x*7.)*.025));
         vec3 coat=mix(vec3(.104,.083,.057),vec3(.202,.176,.119),smoothstep(-.81,-.09,islands));
         coat=mix(coat,vec3(.307,.268,.181),smoothstep(.84,1.42,islands+flecks*.32));
         coat*=.82+.34*diffuseColor.g+.115*flecks;
         diffuseColor.rgb=mix(coat,vec3(.54,.52,.458)*(.90+islands*.063+flecks*.09),paint);
         diffuseColor.rgb*=mix(.45,1.,smoothstep(.92,1.52,vBarkP.y))*mix(1.,.62,uWetness);
         float barkSnow = smoothstep(0.30, 0.74, vBarkWorldNormal.y) * uWinterSnow * (0.30 + 0.70 * clamp(vBarkBranchW, 0.0, 1.0));
         diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.95, 0.98), clamp(barkSnow, 0.0, 0.92));`
      );
  };
  mat.customProgramCacheKey = () => "bark_wind_pbr_v2";
  return mat;
}

// High-Detail Botanical Canopy Shader:
// - 1024px serrated leaf cutouts + tangent-space leaf venation normal map
// - Waxy leaf-cuticle specular sun/sky glint + subsurface golden-green transmission
// - Pure linear HDR output for PostFX3D SSAO + Bloom + ACES Filmic!
function createCanopyFoliageMaterial(leafPBR, twigTex, sharedUniforms, { isWillow = false } = {}) {
  const mat = new THREE.ShaderMaterial({
    transparent: false,
    alphaTest: 0.36,
    side: THREE.DoubleSide,
    uniforms: {
      uLeafMap: { value: leafPBR.map },
      uLeafNormalMap: { value: leafPBR.normalMap },
      uTwigMap: { value: twigTex },
      uTime: sharedUniforms.uTime,
      uWindDir: sharedUniforms.uWindDir,
      uWindStrength: sharedUniforms.uWindStrength,
      uWetness: sharedUniforms.uWetness,
      uWinterSnow: sharedUniforms.uWinterSnow,
      uSeasonSpring: sharedUniforms.uSeasonSpring,
      uSeasonSummer: sharedUniforms.uSeasonSummer,
      uSeasonAutumn: sharedUniforms.uSeasonAutumn,
      uSeasonWinter: sharedUniforms.uSeasonWinter,
      uSunDir: sharedUniforms.uSunDir,
      uSunColor: sharedUniforms.uSunColor,
      uAmbientColor: sharedUniforms.uAmbientColor,
      uFogColor: sharedUniforms.uFogColor,
      uFogDensity: sharedUniforms.uFogDensity,
    },
    vertexShader: /* glsl */ `
      #include <common>
      attribute vec4 aTreeMeta;
      attribute vec3 aColorVar;

      uniform float uTime;
      uniform vec2 uWindDir;
      uniform float uWindStrength;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vCrownNormal;
      varying vec3 vCardRight;
      varying vec3 vCardUp;
      varying float vTreeKind;
      varying vec3 vColorVar;
      varying float vCrownLocalH;

      void main() {
        vUv = uv;
        vTreeKind = aTreeMeta.w;
        vColorVar = aColorVar;

        vec3 localPos = position;
        #ifdef USE_INSTANCING
          mat4 instM = modelMatrix * instanceMatrix;
        #else
          mat4 instM = modelMatrix;
        #endif

        vec4 worldBase = instM * vec4(localPos, 1.0);
        vec3 instCenter = (instM * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        vec3 wNorm = normalize(mat3(instM) * normal);
        vCardRight = normalize(mat3(instM) * vec3(1.0, 0.0, 0.0));
        vCardUp = normalize(mat3(instM) * vec3(0.0, 1.0, 0.0));

        float wStr = uWindStrength;
        float travelPhase = dot(instCenter.xz, uWindDir) * 0.16 - uTime * (1.35 + wStr * 0.45);
        float gust = 0.62 + 0.38 * sin(travelPhase + aTreeMeta.z * 6.283);

        float tier1 = (sin(uTime * 1.05 + aTreeMeta.z * 6.283) * 0.15 + 0.13) * wStr * gust * aTreeMeta.x;
        float tier2 = sin(uTime * 2.25 + aTreeMeta.z * 11.7 + instCenter.y * 0.55) * 0.16 * wStr * aTreeMeta.y;

        ${
          isWillow
            ? `
        float hangDist = pow(clamp(1.0 - uv.y, 0.0, 1.0), 1.35);
        float pendulum = (0.30 * wStr * gust + sin(uTime * (2.5 + wStr * 0.8) + aTreeMeta.z * 15.1 + uv.x * 2.4) * 0.25 * wStr) * hangDist;
        float crossFlutter = cos(uTime * 3.3 + aTreeMeta.z * 19.3 + uv.y * 4.2) * 0.10 * wStr * hangDist;
        vec2 totalDisp = uWindDir * (tier1 + tier2 + pendulum * 1.40)
                       + vec2(-uWindDir.y, uWindDir.x) * crossFlutter;
        worldBase.x += totalDisp.x;
        worldBase.z += totalDisp.y;
        worldBase.y += min(0.50, length(totalDisp) * 0.20 * hangDist);
            `
            : `
        float leafFlutter = sin(uTime * (4.3 + wStr * 1.5) + aTreeMeta.z * 23.4 + (uv.x - uv.y) * 5.8) * 0.07 * (0.22 + wStr);
        vec2 totalDisp = uWindDir * (tier1 + tier2 + leafFlutter)
                       + vec2(-uWindDir.y, uWindDir.x) * (cos(uTime * 3.1 + aTreeMeta.z * 17.0) * 0.055 * wStr * aTreeMeta.y);
        worldBase.x += totalDisp.x;
        worldBase.z += totalDisp.y;
        worldBase.y -= length(totalDisp) * 0.07;
            `
        }

        vWorldPos = worldBase.xyz;
        vCrownLocalH = clamp((worldBase.y - 2.3) / 4.8, 0.0, 1.0);
        vCrownNormal = normalize(mix(wNorm, normalize(worldBase.xyz - instCenter + vec3(0.0, 1.15, 0.0)), 0.62));
        gl_Position = projectionMatrix * viewMatrix * worldBase;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;

      uniform sampler2D uLeafMap;
      uniform sampler2D uLeafNormalMap;
      uniform sampler2D uTwigMap;
      uniform float uWetness;
      uniform float uWinterSnow;
      uniform float uSeasonSpring;
      uniform float uSeasonSummer;
      uniform float uSeasonAutumn;
      uniform float uSeasonWinter;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uAmbientColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vCrownNormal;
      varying vec3 vCardRight;
      varying vec3 vCardUp;
      varying float vTreeKind;
      varying vec3 vColorVar;
      varying float vCrownLocalH;

      void main() {
        vec4 leafTexel = texture2D(uLeafMap, vUv);
        vec4 twigTexel = texture2D(uTwigMap, vUv);

        float leafPresence = 1.0 - smoothstep(0.22, 0.88, uSeasonWinter);
        // Snow collects on the densely pollarded plane crowns.
        if (vTreeKind < -0.5) leafPresence = max(leafPresence, 0.82 * uWinterSnow);
        float alpha = max(leafTexel.a * leafPresence, twigTexel.a * (0.32 + 0.68 * uSeasonWinter));
        if (alpha < 0.36) discard;

        vec3 springCol;
        vec3 summerCol;
        vec3 autumnCol;

        if (vTreeKind > 1.5) {
          // Fiery Crimson Maple / Sweetgum west of 3-arch bridge
          springCol = vec3(0.29, 0.49, 0.16);
          summerCol = vec3(0.11, 0.30, 0.10);
          autumnCol = mix(vec3(0.62, 0.08, 0.06), vec3(0.80, 0.16, 0.09), vColorVar.x);
        } else if (vTreeKind > 0.5) {
          // Blooming Spring Sakura / Cherry Blossoms
          springCol = mix(vec3(0.88, 0.58, 0.69), vec3(0.97, 0.83, 0.88), vColorVar.x);
          summerCol = vec3(0.13, 0.34, 0.12);
          autumnCol = vec3(0.70, 0.31, 0.10);
        } else {
          ${
            isWillow
              ? `
          springCol = mix(vec3(0.31, 0.52, 0.15), vec3(0.42, 0.62, 0.21), vColorVar.x);
          summerCol = mix(vec3(0.12, 0.32, 0.10), vec3(0.19, 0.41, 0.15), vColorVar.x);
          autumnCol = mix(vec3(0.58, 0.48, 0.11), vec3(0.74, 0.60, 0.16), vColorVar.x);
              `
              : `
          springCol = mix(vec3(0.28, 0.48, 0.14), vec3(0.39, 0.58, 0.20), vColorVar.x);
          summerCol = mix(vec3(0.066, 0.157, 0.042), vec3(0.219, 0.321, 0.086), vColorVar.x);
          autumnCol = mix(vec3(0.68, 0.32, 0.05), vec3(0.88, 0.56, 0.09), vColorVar.x);
              `
          }
        }

        springCol *= (0.84 + 0.30 * vColorVar.y);
        summerCol *= (.76 + .43 * vColorVar.y);
        autumnCol *= (0.84 + 0.30 * vColorVar.z);

        vec3 winterCol = mix(vec3(0.40, 0.39, 0.38), vec3(0.88, 0.92, 0.96), clamp(uWinterSnow * 1.1, 0.20, 0.94));
        float wSum = uSeasonSpring + uSeasonSummer + uSeasonAutumn + uSeasonWinter + 1e-5;
        vec3 baseTint = (
          springCol * uSeasonSpring +
          summerCol * uSeasonSummer +
          autumnCol * uSeasonAutumn +
          winterCol * uSeasonWinter
        ) / wSum;

        // Per-leaf tangent-space normal relief (leaf veins & curl!)
        vec3 tNorm = texture2D(uLeafNormalMap, vUv).xyz * 2.0 - 1.0;
        vec3 N = normalize(vCrownNormal + (vCardRight * tNorm.x + vCardUp * tNorm.y) * (0.48 * leafPresence));
        if (N.y < -.15) N = -N;

        float texShade = pow(clamp(mix(twigTexel.r, leafTexel.r, leafPresence), 0.05, 1.0), 1.55);
        float crownAO = mix(.35, 1.17, vCrownLocalH);
        float skyLight = .5+.27*sin(1.73*vWorldPos.x+.86*vWorldPos.z)+.23*cos(2.08*vWorldPos.z-.69*vWorldPos.y);
        crownAO *= .69+.52*skyLight;
        baseTint *= mix(vec3(.73,.89,1.04), vec3(1.17,1.08,.93),texShade);
        vec3 albedo = baseTint * (.32 + .94 * texShade) * crownAO;
        albedo *= mix(1.0, 0.78, uWetness);

        if (uWinterSnow > 0.02) {
          float crownSnow = smoothstep(0.16, 0.74, N.y) * uWinterSnow;
          albedo = mix(albedo, vec3(0.91, 0.94, 0.98), clamp(crownSnow * 0.84, 0.0, 0.90));
        }

        // Direct sun + hemisphere sky + warm backlit subsurface leaf translucency + waxy cuticle glint!
        vec3 L = normalize(uSunDir);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float NdotL = dot(N, L);
        float diff = clamp(NdotL * 0.54 + 0.46, 0.0, 1.0);
        float sss = pow(clamp(dot(V, -L + N * 0.35), 0.0, 1.0), 3.2) * 0.38 * leafPresence;

        vec3 H = normalize(L + V);
        float specRoughPower = mix(26.0, 64.0, uWetness);
        float specStrength = mix(0.055, 0.16, uWetness) * leafPresence * max(0.0, NdotL);
        float cuticleSpec = pow(max(dot(N, H), 0.0), specRoughPower) * specStrength;

        vec3 lit = albedo * (uAmbientColor * .62 + uSunColor * (diff * .76 + sss))
                 + uSunColor * cuticleSpec;

        float dist = length(cameraPosition - vWorldPos);
        float fogF = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
        lit = mix(lit, uFogColor, clamp(fogF, 0.0, 0.86));

        // Pure linear HDR output for PostFX3D
        gl_FragColor = vec4(max(lit, vec3(0.0)), 1.0);
      }
    `,
  });
  mat.defines = { USE_INSTANCING: "" };
  return mat;
}

// Matching Alpha-Tested Depth Material so leafy crowns cast real dappled shadows onto roads, pavilion & water!
function createCanopyShadowDepthMaterial(leafMap) {
  return new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: leafMap,
    alphaTest: 0.42,
  });
}

function mergeGeometriesSimple(geos) {
  let totalVerts = 0;
  let totalIdx = 0;
  const attrNames = Object.keys(geos[0].attributes);

  for (const g of geos) {
    totalVerts += g.attributes.position.count;
    totalIdx += g.index ? g.index.count : g.attributes.position.count;
  }

  const merged = new THREE.BufferGeometry();
  for (const name of attrNames) {
    const itemSize = geos[0].attributes[name].itemSize;
    const arr = new Float32Array(totalVerts * itemSize);
    let offset = 0;
    for (const g of geos) {
      const src = g.attributes[name].array;
      arr.set(src, offset);
      offset += src.length;
    }
    merged.setAttribute(name, new THREE.BufferAttribute(arr, itemSize));
  }

  const indices = new Uint32Array(totalIdx);
  let idxOffset = 0;
  let vertOffset = 0;
  for (const g of geos) {
    if (g.index) {
      const src = g.index.array;
      for (let i = 0; i < src.length; i++) indices[idxOffset + i] = src[i] + vertOffset;
      idxOffset += src.length;
    } else {
      const cnt = g.attributes.position.count;
      for (let i = 0; i < cnt; i++) indices[idxOffset + i] = i + vertOffset;
      idxOffset += cnt;
    }
    vertOffset += g.attributes.position.count;
  }
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  return merged;
}

// Build an organic tapered 3D Catmull-Rom spline branch/trunk with twist-free Parallel-Transport frames!
function makeSplineBranchGeo(
  ctrlPts,
  rStart,
  rEnd,
  tubularSegs,
  radialSegs,
  v0,
  v1,
  windTier0,
  windTier1,
  phaseSeed,
  rootFlare = false
) {
  const curve = new THREE.CatmullRomCurve3(ctrlPts);

  // Compute twist-free Parallel-Transport frames (never flips or twists dark normals at branch elbows!)
  const tangents = [];
  const normals = [];
  const binormals = [];
  for (let i = 0; i <= tubularSegs; i++) {
    tangents.push(curve.getTangentAt(i / tubularSegs).normalize());
  }
  const t0 = tangents[0];
  const ref = Math.abs(t0.x) < 0.85 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
  let curN = new THREE.Vector3().crossVectors(t0, ref).normalize();
  let curB = new THREE.Vector3().crossVectors(t0, curN).normalize();
  normals.push(curN.clone());
  binormals.push(curB.clone());

  for (let i = 1; i <= tubularSegs; i++) {
    const prevT = tangents[i - 1];
    const nextT = tangents[i];
    const axis = new THREE.Vector3().crossVectors(prevT, nextT);
    if (axis.lengthSq() > 1e-8) {
      axis.normalize();
      const angle = Math.acos(Math.max(-1, Math.min(1, prevT.dot(nextT))));
      curN = curN.clone().applyAxisAngle(axis, angle).normalize();
    }
    curB = new THREE.Vector3().crossVectors(nextT, curN).normalize();
    normals.push(curN.clone());
    binormals.push(curB.clone());
  }

  const positions = [];
  const vertNormals = [];
  const uvs = [];
  const windArr = [];
  const indices = [];

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    const P = curve.getPointAt(t);
    const N = normals[i];
    const B = binormals[i];

    const baseR = rStart + (rEnd - rStart) * Math.pow(t, 0.82);
    const w1 = windTier0[0] + (windTier1[0] - windTier0[0]) * t;
    const w2 = windTier0[1] + (windTier1[1] - windTier0[1]) * t;
    const vCoord = v0 + (v1 - v0) * t;

    for (let j = 0; j <= radialSegs; j++) {
      const u = j / radialSegs;
      const theta = u * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      let rad = baseR;
      if (rootFlare && t < 0.35) {
        const flare = Math.pow(1.0 - t / 0.35, 2.4);
        const flutes = 1.0 + 0.16 * Math.sin(theta * 5.0 + phaseSeed * 6.0);
        rad *= 1.0 + 0.23 * flare * flutes;
      } else {
        rad *= 1.0 + 0.04 * Math.sin(theta * 3.0 + t * 8.0);
      }

      const nx = cosT * N.x + sinT * B.x;
      const ny = cosT * N.y + sinT * B.y;
      const nz = cosT * N.z + sinT * B.z;

      positions.push(P.x + nx * rad, P.y + ny * rad, P.z + nz * rad);
      vertNormals.push(nx, ny, nz);
      uvs.push(u, vCoord);
      windArr.push(w1, w2, phaseSeed);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, d, b, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(vertNormals, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute("aWindInfo", new THREE.Float32BufferAttribute(windArr, 3));
  geo.setIndex(indices);
  return geo;
}

export class CampusWorld3D {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.name = "AiqingLakeCampus3D";
    scene.add(this.root);

    this.rigidGroup = new THREE.Group();
    this.rigidGroup.name = "RigidArchitecture";
    this.foliageGroup = new THREE.Group();
    this.foliageGroup.name = "WindFoliage";
    this.lotusGroup = new THREE.Group();
    this.lotusGroup.name = "SummerLotusCoves";
    this.root.add(this.rigidGroup, this.foliageGroup, this.lotusGroup);

    this.interactiveTargets = {
      pavilionMeshes: [],
      steppingStoneMesh: null,
      bridgeMeshes: [],
    };

    this.sharedUniforms = {
      uTime: { value: 0 },
      uWetness: { value: 0 },
      uWinterSnow: { value: 0 },
      uWindDir: { value: new THREE.Vector2(0.86, 0.51).normalize() },
      uWindStrength: { value: 0.22 },
      uSeasonSpring: { value: 0 },
      uSeasonSummer: { value: 1 },
      uSeasonAutumn: { value: 0 },
      uSeasonWinter: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.42, 0.72, 0.52).normalize() },
      uSunColor: { value: new THREE.Color(0xfff3db) },
      uAmbientColor: { value: new THREE.Color(0x7c95ad) },
      uFogColor: { value: new THREE.Color(0xd5e3ec) },
      uFogDensity: { value: 0.0042 },
      uCausticStrength: { value: 0.85 },
      // Natural lake Mie turbidity scattering (veils deep lakebed while shallow stones & surface koi pop!)
      uWaterScatterColor: { value: new THREE.Color(0x132f2e) },
      uWaterTurbidity: { value: .32 },
    };

    this.treeCrownEmitters = [];
    this.streetLampBulbs = [];
    this.buildingWindowMats = [];

    this._initTexturesAndMaterials();
    this._initSkyAndLighting();
    this._buildSculptedLakebedAndTerrain();
    this._buildStoneEmbankmentAndPromenade();
    this._buildBambooIsletAndWaterSigns();
    this._buildThreeArchStoneBridge(ARCH_BRIDGE_3D);
    this._buildThreeArchStoneBridge(AVENUE_BRIDGE_3D);
    this._buildPavilionPlatformAndHexPavilion();
    this._build42SteppingStones();
    this._buildIslandFootbridge();
    this._buildBackgroundCampusBuildings();
    this._buildCampusPaths();
    this._buildWindTreesAndWillows();
    this.lotus = new LotusGarden(this.lotusGroup, mulberry32(1314));
  }

  _initTexturesAndMaterials() {
    const stonePBR = createStoneMasonryPBR();
    const concretePBR = createConcretePBR(2.5, 2.5);
    const concreteDiscPBR = createConcretePBR(1, 1);
    const tilePBR = createGlazedTilePBR();
    const timberPBR = createTimberPBR();
    const bedPBR = createLakeBedPBR();

    this.mats = {
      lakebed: enhanceWeatherPBRMaterial(
        new THREE.MeshStandardMaterial({
          map: bedPBR.map,
          normalMap: bedPBR.normalMap,
          normalScale: new THREE.Vector2(0.85, 0.85),
          roughness: 0.92,
          metalness: 0.02,
        }),
        this.sharedUniforms,
        { snowScale: 0.0, underwaterCaustics: true, underwaterTurbidity: true }
      ),
      stoneWall: enhanceWeatherPBRMaterial(
        new THREE.MeshStandardMaterial({
          map: stonePBR.map,
          normalMap: stonePBR.normalMap,
          normalScale: new THREE.Vector2(.36, .36),
          roughness: 0.84,
          metalness: 0.03,
        }),
        this.sharedUniforms,
        { snowScale: 0.68, underwaterCaustics: true, underwaterTurbidity: true }
      ),
      concrete: enhanceWeatherPBRMaterial(
        new THREE.MeshStandardMaterial({
          map: concretePBR.map,
          normalMap: concretePBR.normalMap,
          normalScale: new THREE.Vector2(0.75, 0.75),
          color: 0xc5beb0,
          roughness: 0.82,
          metalness: 0.02,
          envMapIntensity: 0.45,
        }),
        this.sharedUniforms,
        { snowScale: 1.0, underwaterCaustics: true, underwaterTurbidity: true }
      ),
      concreteDisc: enhanceWeatherPBRMaterial(
        new THREE.MeshStandardMaterial({
          map: concreteDiscPBR.map,
          normalMap: concreteDiscPBR.normalMap,
          normalScale: new THREE.Vector2(0.8, 0.8),
          color: 0xc6c0b3,
          roughness: 0.78,
          metalness: 0.02,
          envMapIntensity: 0.45,
        }),
        this.sharedUniforms,
        { snowScale: 1.08, underwaterCaustics: true, underwaterTurbidity: true }
      ),
      // Imperial Ceramic Clearcoat Glazed Roof Tiles (catches HDR sky IBL sheen!)
      glazedTile: enhanceWeatherPBRMaterial(
        new THREE.MeshPhysicalMaterial({
          map: tilePBR.map,
          normalMap: tilePBR.normalMap,
          normalScale: new THREE.Vector2(1.25, 1.25),
          roughness: 0.24,
          metalness: 0.06,
          clearcoat: 0.88,
          clearcoatRoughness: 0.14,
        }),
        this.sharedUniforms,
        { snowScale: 1.05 }
      ),
      glazedRidge: enhanceWeatherPBRMaterial(
        new THREE.MeshStandardMaterial({
          color: 0xe69f22,
          roughness: 0.18,
          metalness: 0.14,
        }),
        this.sharedUniforms,
        { snowScale: 0.82 }
      ),
      pavilionRedWood: enhanceWeatherPBRMaterial(
        new THREE.MeshStandardMaterial({
          color: 0x6b221e,
          roughness: 0.34,
          metalness: 0.05,
        }),
        this.sharedUniforms,
        { snowScale: 0.32 }
      ),
      pavilionRafterWood: enhanceWeatherPBRMaterial(
        new THREE.MeshStandardMaterial({
          color: 0x4d281c,
          roughness: 0.64,
          metalness: 0.02,
        }),
        this.sharedUniforms,
        { snowScale: 0.0 }
      ),
      timber: enhanceWeatherPBRMaterial(
        new THREE.MeshStandardMaterial({
          map: timberPBR.map,
          normalMap: timberPBR.normalMap,
          normalScale: new THREE.Vector2(0.95, 0.95),
          roughness: 0.84,
          metalness: 0.02,
        }),
        this.sharedUniforms,
        { snowScale: 1.0, underwaterCaustics: true, underwaterTurbidity: true }
      ),
      graniteBridge: enhanceWeatherPBRMaterial(
        new THREE.MeshStandardMaterial({
          map: concreteDiscPBR.map,
          normalMap: concreteDiscPBR.normalMap,
          normalScale: new THREE.Vector2(0.9, 0.9),
          color: 0xdedcd6,
          roughness: 0.70,
          metalness: 0.03,
        }),
        this.sharedUniforms,
        { snowScale: 1.0, underwaterCaustics: true, underwaterTurbidity: true }
      ),
      whiteWall: enhanceWeatherPBRMaterial(
        new THREE.MeshStandardMaterial({
          map: concretePBR.map,
          normalMap: concretePBR.normalMap,
          normalScale: new THREE.Vector2(0.28, 0.28),
          color: 0xf1f0eb,
          roughness: 0.76,
          metalness: 0.02,
        }),
        this.sharedUniforms,
        { snowScale: 0.9 }
      ),
      windowFrame: enhanceWeatherPBRMaterial(
        new THREE.MeshStandardMaterial({
          color: 0xd8dbd8,
          roughness: 0.42,
          metalness: 0.25,
        }),
        this.sharedUniforms,
        { snowScale: 0.5 }
      ),
      // Architectural Reflective Glass Window (reflects HDR sky & trees naturally via PMREM!)
      archGlass: new THREE.MeshStandardMaterial({
        color: 0x263540,
        roughness: 0.07,
        metalness: 0.22,
        envMapIntensity: 1.45,
        emissive: new THREE.Color(0x000000),
      }),
      ironDark: enhanceWeatherPBRMaterial(
        new THREE.MeshStandardMaterial({
          color: 0x24292b,
          roughness: 0.44,
          metalness: 0.62,
        }),
        this.sharedUniforms,
        { snowScale: 0.4 }
      ),
      bridgeYellowRail: enhanceWeatherPBRMaterial(
        new THREE.MeshStandardMaterial({
          color: 0xd9a12b,
          roughness: 0.52,
          metalness: 0.08,
        }),
        this.sharedUniforms,
        { snowScale: 0.85 }
      ),
      redBrickWall: enhanceWeatherPBRMaterial(
        new THREE.MeshStandardMaterial({
          map: stonePBR.map,
          normalMap: concretePBR.normalMap,
          normalScale: new THREE.Vector2(0.45, 0.45),
          color: 0xa84b3a,
          roughness: 0.82,
          metalness: 0.02,
        }),
        this.sharedUniforms,
        { snowScale: 0.85 }
      ),
      sportFenceGreen: new THREE.MeshStandardMaterial({
        color: 0x2d6b52,
        roughness: 0.55,
        metalness: 0.25,
        transparent: true,
        opacity: 0.46,
        side: THREE.DoubleSide,
      }),
      bulletinBlueGlass: new THREE.MeshStandardMaterial({
        color: 0x1e6b8c,
        roughness: 0.16,
        metalness: 0.25,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
      }),
      evergreenShrub: enhanceWeatherPBRMaterial(
        new THREE.MeshStandardMaterial({
          map: createConiferBoughTexture(),
          alphaTest: 0.34,
          roughness: 0.78,
          metalness: 0.0,
          side: THREE.DoubleSide,
        }),
        this.sharedUniforms,
        { snowScale: 0.85 }
      ),
    };
    this.mats.graniteBridge.defines.AVENUE_MASONRY = 1;
    this.mats.stoneWall.defines.AVENUE_MASONRY = 1;
    this.mats.lakebed.defines.LAKE_GRAVEL = 1;
    this.mats.evergreenShrub.defines.NEEDLE_LEAF=1;
    this.mats.whiteWall.defines.RENDERED_WALL=1;
    this.mats.glazedTile.defines.GLAZED_CLAY=1;
    this.mats.glazedRidge.defines.GLAZED_CLAY=1;
    this.mats.pavilionRedWood.defines.LACQUER=1;
    this.mats.pavilionRafterWood.defines.LACQUER=1;
    for(const mat of [this.mats.stoneWall,this.mats.graniteBridge,this.mats.concreteDisc,this.mats.concrete]) {
      mat.defines.WEATHERED_STONE=1;
    }
    this.buildingWindowMats.push(this.mats.archGlass);
  }

  _initSkyAndLighting() {
    const skyGeo = new THREE.SphereGeometry(180, 36, 22);
    this.skyMat = createPhysicalSkyMaterial(this.sharedUniforms);
    this.skyDome = new THREE.Mesh(skyGeo, this.skyMat);
    this.root.add(this.skyDome);

    this.sunLight = new THREE.DirectionalLight(0xfff3db, 2.35);
    this.sunLight.position.set(16, 26, 18);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 155;
    this.sunLight.shadow.camera.left = -37;
    this.sunLight.shadow.camera.right = 37;
    this.sunLight.shadow.camera.top = 37;
    this.sunLight.shadow.camera.bottom = -37;
    this.sunLight.shadow.camera.updateProjectionMatrix();
    this.sunLight.shadow.bias = -0.000095;
    this.sunLight.shadow.normalBias = .013;
    this.root.add(this.sunLight);

    this.hemiLight = new THREE.HemisphereLight(0xaad0f0, 0x3b4838, 0.72);
    this.root.add(this.hemiLight);
  }

  _buildSculptedLakebedAndTerrain() {
    const segX = Math.ceil(WATER_DOMAIN.width * 2.5), segZ = Math.ceil(WATER_DOMAIN.depth * 2.5);
    const bedGeo = new THREE.PlaneGeometry(WATER_DOMAIN.width + 8, WATER_DOMAIN.depth + 8, segX, segZ);
    bedGeo.rotateX(-Math.PI / 2);
    bedGeo.translate(
      WATER_DOMAIN.minX + WATER_DOMAIN.width * 0.5,
      0,
      WATER_DOMAIN.minZ + WATER_DOMAIN.depth * 0.5
    );
    const pos = bedGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const sd = signedDistToShore(x, z);
      const y = lakeBedDepthAt(x,z, Math.max(sd,.001));
      pos.setY(i, y);
    }
    bedGeo.computeVertexNormals();
    const bedMesh = new THREE.Mesh(bedGeo, this.mats.lakebed);
    bedMesh.receiveShadow = true;
    this.lakebedMesh = bedMesh;
    this.rigidGroup.add(bedMesh);

    // Scatter real 3D submerged river cobbles along the shallow shoreline shelf (0.2m..1.8m from shore)
    // Contact darkening smaller than a shadow texel, baked at stone placement.
    const surface=document.createElement("canvas"),stamp=document.createElement("canvas");
    surface.width=surface.height=2048;
    stamp.width=stamp.height=64;
    const pad=surface.getContext("2d"), brush=stamp.getContext("2d");
    pad.fillStyle="white"; pad.fillRect(0,0,2048,2048);
    const g=brush.createRadialGradient(32,32,1,32,32,32);
    g.addColorStop(0,"rgba(14,18,19,.92)");
    g.addColorStop(.59,"rgba(14,18,19,.68)");
    g.addColorStop(1,"rgba(14,18,19,0)");
    brush.fillStyle=g; brush.fillRect(0,0,64,64);
    pad.scale(2048/WATER_DOMAIN.width,2048/WATER_DOMAIN.depth);
    pad.translate(-WATER_DOMAIN.minX,-WATER_DOMAIN.minZ);
    const rand = mulberry32(314);
    // Gravel pockets of mixed sizes over a continuous silt bed.
    const stoneGeo = new THREE.IcosahedronGeometry(1,1);
    const points=stoneGeo.attributes.position;
    for (let i=0;i<points.count;i++) {
      const x=points.getX(i),y=points.getY(i),z=points.getZ(i);
      const r=1+.08*Math.sin(x*5+z*2)+.085*Math.cos(z*3-y*4);
      points.setXYZ(i,x*r,y*r,z*r);
    }
    const gravel = new THREE.InstancedMesh(stoneGeo, enhanceWeatherPBRMaterial(
      new THREE.MeshStandardMaterial({roughness:.88}), this.sharedUniforms,
      {snowScale:0, underwaterCaustics:true, underwaterTurbidity:true}), 2900);
    const pose = new THREE.Object3D();
    gravel.material.defines.RIVER_ROCK=1;
    let rockCount=0;
    for(let i=0; i<190 && rockCount<gravel.count; i++) {
      const cx=i<63 ? rand()*21-3 : -30+rand()*70;
      const cz=i<63 ? rand()*18 : -20+rand()*58;
      const size=.06+.105*rand();
      for(let j=0;j<26 && rockCount<gravel.count;j++){
        const f=rand()**.65*2.5,a=rand()*Math.PI*2;
        const x=cx+Math.cos(a)*f,z=cz+Math.sin(a)*f*.62;
        const sd=signedDistToShore(x,z);
        if(sd<.38)continue;
        const r=size*(.33+rand()**2)*(.8+.45/(f+.7));
        pose.position.set(x,lakeBedDepthAt(x,z,sd)+.05*r,z);
        pose.scale.set(1.18*r,r*(.30+rand()*.28),.76*r);
        pose.rotation.set(rand()*.18,rand()*Math.PI,rand()*.19);
        pose.updateMatrix();
        pad.save();
        pad.translate(x-.11*r,z-.14*r); pad.rotate(-pose.rotation.y);
        pad.drawImage(stamp,-r*2.04,-r*1.46,4.08*r,2.92*r); pad.restore();
        gravel.setMatrixAt(rockCount,pose.matrix);
        gravel.setColorAt(rockCount++,new THREE.Color(0x565540).lerp(new THREE.Color(0xb49b77),rand()**1.65));
      }
    }
    const contact=new THREE.CanvasTexture(surface);
    contact.flipY=false;
    this.mats.lakebed.userData.bedContact=contact;
    gravel.count=rockCount;
    gravel.castShadow=gravel.receiveShadow=true;
    this.rigidGroup.add(gravel);

    // Surrounding campus park lawn ring
    const outerShape = new THREE.Shape();
    outerShape.moveTo(-140, -140);
    outerShape.lineTo(140, -140);
    outerShape.lineTo(140, 140);
    outerShape.lineTo(-140, 140);
    outerShape.closePath();

    const holePath = new THREE.Path();
    LAKE_SHORE_3D.forEach(([x, z], idx) => {
      if (idx === 0) holePath.moveTo(x, -z);
      else holePath.lineTo(x, -z);
    });
    holePath.closePath();
    outerShape.holes.push(holePath);

    const groundGeo = new THREE.ShapeGeometry(outerShape, 1);
    groundGeo.rotateX(-Math.PI / 2);
    groundGeo.translate(0, 0.96, 0);

    const grassPBR = createConcretePBR(0.34, 0.34);
    this.lawnMat = new THREE.MeshStandardMaterial({
      map: grassPBR.map,
      normalMap: grassPBR.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      color: 0x3d5c2d,
      roughness: 0.93,
      metalness: 0.0,
    });
    this.lawnMat.defines = { CAMPUS_TURF: 1 };
    enhanceWeatherPBRMaterial(this.lawnMat, this.sharedUniforms, { snowScale: 1.12 });
    const groundMesh = new THREE.Mesh(groundGeo, this.lawnMat);
    groundMesh.receiveShadow = true;
    this.rigidGroup.add(groundMesh);

    // Build the island in rings ending exactly on its masonry outline. A
    // rectangular height field would cover part of the narrow back channel.
    const [cx, cz] = fromPhoto(211, 270);
    const positions = [cx, this._islandY(cx, cz), cz], uv = [cx, -cz], indices = [];
    const count = GRASS_ISLAND_3D.length;
    const rows = 20;
    for (let row = 1; row <= rows; row++) {
      for (let i = 0; i < count; i++) {
        const [bx, bz] = GRASS_ISLAND_3D[i];
        const x = cx + (bx - cx) * row / rows;
        const z = cz + (bz - cz) * row / rows;
        positions.push(x, this._islandY(x, z), z);
        uv.push(x, -z);
        const a = 1 + (row - 1) * count + i;
        const b = 1 + (row - 1) * count + (i + 1) % count;
        if (row === 1) indices.push(0, b, a);
        else indices.push(a - count, b, a, a - count, b - count, b);
      }
    }
    const moundGeo = new THREE.BufferGeometry();
    moundGeo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    moundGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    moundGeo.setIndex(indices);
    moundGeo.computeVertexNormals();
    const mound = new THREE.Mesh(moundGeo, this.lawnMat);
    mound.receiveShadow = mound.castShadow = true;
    this.rigidGroup.add(mound);

    const steps = [];
    for (let i = 0; i < 17; i++) {
      const [x, z] = fromPhoto(276 - i * 1.65, 268 + i * 1.72);
      const step = new THREE.BoxGeometry(1.02, 0.18, 0.41);
      step.rotateY(-0.765);
      step.translate(x, this._islandY(x, z) + 0.01, z);
      steps.push(step);
    }
    const stairs = new THREE.Mesh(mergeGeometriesSimple(steps), this.mats.concreteDisc);
    stairs.receiveShadow = true;
    this.rigidGroup.add(stairs);
  }

  _islandY(x, z) {
    const [cx, cz] = fromPhoto(222, 280);
    const along = (x - cx) * 0.87 + (z - cz) * 0.49;
    const across = (z - cz) * 0.87 - (x - cx) * 0.49;
    const mask = THREE.MathUtils.smoothstep(-signedDistToShore(x, z), 1.0, 4.8);
    const height = 1.85 * Math.exp(-((along / 11) ** 2 + (across / 5.4) ** 2));
    return 0.96 + mask * height;
  }

  _buildBambooIsletAndWaterSigns() {
    // 1. Stone-Walled Oval Bamboo/Shrub Islet (湖心石砌翠竹小岛 — Photo 2, 3, 5 & Winter Photo!)
    const { x: ix, z: iz, rx, rz, wallTopY } = BAMBOO_ISLET_3D;
    const segs = 32;
    const wallPos = [];
    const wallUvs = [];
    const wallIdx = [];
    const copeGeos = [];

    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const px = ix + Math.cos(a) * rx;
      const pz = iz + Math.sin(a) * rz;
      const u = (i / segs) * 3.0;
      wallPos.push(px, -0.82, pz);
      wallPos.push(px, wallTopY, pz);
      wallUvs.push(u, 0);
      wallUvs.push(u, 1);
      if (i < segs) {
        const b = i * 2;
        wallIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);

        const aNext = ((i + 1) / segs) * Math.PI * 2;
        const nx = ix + Math.cos(aNext) * rx;
        const nz = iz + Math.sin(aNext) * rz;
        const slen = Math.hypot(nx - px, nz - pz) + 0.04;
        const cope = new THREE.BoxGeometry(0.24, 0.09, slen);
        const m = new THREE.Matrix4().makeRotationY(Math.atan2(nx - px, nz - pz));
        m.setPosition((px + nx) * 0.5, wallTopY + 0.04, (pz + nz) * 0.5);
        cope.applyMatrix4(m);
        copeGeos.push(cope);
      }
    }
    const iWallGeo = new THREE.BufferGeometry();
    iWallGeo.setAttribute("position", new THREE.Float32BufferAttribute(wallPos, 3));
    iWallGeo.setAttribute("uv", new THREE.Float32BufferAttribute(wallUvs, 2));
    iWallGeo.setIndex(wallIdx);
    iWallGeo.computeVertexNormals();
    const iWallMesh = new THREE.Mesh(iWallGeo, this.mats.stoneWall);
    iWallMesh.material.side = THREE.DoubleSide;
    iWallMesh.castShadow = true;
    iWallMesh.receiveShadow = true;

    const iCopeMesh = new THREE.Mesh(mergeGeometriesSimple(copeGeos), this.mats.concreteDisc);
    iCopeMesh.castShadow = true;
    iCopeMesh.receiveShadow = true;

    const soilCap = new THREE.SphereGeometry(1.0, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
    soilCap.scale(rx * 0.94, 0.28, rz * 0.94);
    const soilMesh = new THREE.Mesh(soilCap, this.lawnMat);
    soilMesh.position.set(ix, wallTopY - 0.02, iz);
    soilMesh.receiveShadow = true;
    this.rigidGroup.add(iWallMesh, iCopeMesh, soilMesh);

    // Dense, lush dome of arching evergreen weeping bamboo / shrubs rising on top of the stone islet!
    const rand = mulberry32(7718);
    const plumeGeos = [];
    const boughPlane = new THREE.PlaneGeometry(1.0, 1.0, 2, 2);
    boughPlane.translate(0, 0.45, 0);
    const bp = boughPlane.attributes.position;
    for (let k = 0; k < bp.count; k++) {
      const py = bp.getY(k);
      bp.setZ(k, -0.18 * py * py);
    }
    boughPlane.computeVertexNormals();

    for (let layer = 0; layer < 5; layer++) {
      const lf = layer / 4;
      const count = 16 - layer * 2;
      for (let c = 0; c < count; c++) {
        const ang = (c / count) * Math.PI * 2 + layer * 0.55 + (rand() - 0.5) * 0.25;
        const rad = (0.35 + (1.0 - lf) * 0.72) * (0.85 + rand() * 0.25);
        const px = ix + Math.cos(ang) * rx * rad * 0.78;
        const pz = iz + Math.sin(ang) * rz * rad * 0.78;
        const py = wallTopY + 0.14 + lf * 1.15;
        const g = boughPlane.clone();
        const sc = (1.15 + rand() * 0.38) * (1.05 - lf * 0.22);
        g.scale(sc * 1.15, sc * 1.25, sc);
        g.rotateX(0.32 + (1.0 - lf) * 0.66);
        g.rotateY(ang);
        g.translate(px, py, pz);
        plumeGeos.push(g);
      }
    }
    const bambooDomeMesh = new THREE.Mesh(mergeGeometriesSimple(plumeGeos), this.mats.evergreenShrub);
    bambooDomeMesh.castShadow = true;
    bambooDomeMesh.receiveShadow = true;
    this.rigidGroup.add(bambooDomeMesh);

    // 2. Iconic Shallow-Water Campus Safety Signposts ("水深危险 · 请勿戏水" — visible in all 5 real photos!)
    const signCanvas = document.createElement("canvas");
    signCanvas.width = 128;
    signCanvas.height = 84;
    const sctx = signCanvas.getContext("2d");
    sctx.fillStyle = "#f4f5f2";
    sctx.fillRect(0, 0, 128, 84);
    sctx.strokeStyle = "#b82924";
    sctx.lineWidth = 6;
    sctx.strokeRect(5, 5, 118, 74);
    sctx.fillStyle = "#c22b24";
    sctx.fillRect(12, 12, 104, 22);
    sctx.fillStyle = "#ffffff";
    sctx.font = "bold 15px 'Microsoft YaHei', sans-serif";
    sctx.textAlign = "center";
    sctx.fillText("水 深 危 险", 64, 29);
    sctx.fillStyle = "#22282a";
    sctx.font = "bold 14px 'Microsoft YaHei', sans-serif";
    sctx.fillText("请 勿 戏 水", 64, 58);
    const signTex = new THREE.CanvasTexture(signCanvas);
    signTex.colorSpace = THREE.SRGBColorSpace;
    const signFaceMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.48, metalness: 0.1 });

    const signSpots = [[378, 185], [315, 268]].map(([u, v]) => {
      const [x, z] = fromPhoto(u, v);
      return { x, z, yaw: 1.03 };
    });
    signSpots.forEach(({ x, z, yaw }) => {
      const sg = new THREE.Group();
      sg.position.set(x, 0, z);
      sg.rotation.y = yaw;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 1.55, 8), this.mats.ironDark);
      post.position.set(0, 0.05, 0);
      post.castShadow = true;
      const plateBack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.022), this.mats.whiteWall);
      plateBack.position.set(0, 0.76, 0);
      plateBack.castShadow = true;
      const plateFront = new THREE.Mesh(new THREE.PlaneGeometry(0.40, 0.26), signFaceMat);
      plateFront.position.set(0, 0.76, 0.013);
      const plateRear = new THREE.Mesh(new THREE.PlaneGeometry(0.40, 0.26), signFaceMat);
      plateRear.rotation.y = Math.PI;
      plateRear.position.set(0, 0.76, -0.013);
      sg.add(post, plateBack, plateFront, plateRear);
      this.rigidGroup.add(sg);
    });
  }

  _buildStoneEmbankmentAndPromenade() {
    // Both traces wind the same way in image space. A positive offset
    // goes onto the outside lawn, a negative one onto the grass island.
    const band = (points, island, start, y0, end, y1, mat, promenade = false) => {
      const pos = [], uv = [], indices = [];
      let distance = 0;
      const n = points.length;
      const normal = ([x, z], [u, v]) => {
        const length = Math.hypot(u - x, v - z);
        return [(v - z) / length, (x - u) / length];
      };
      const segments = island ? n : n - 1; // Leave the bridge opening clear.
      for (let i = 0; i <= segments; i++) {
        const p = points[i % n], prev = points[(i + n - 1) % n], next = points[(i + 1) % n];
        if (i) distance += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
        const a = normal(prev, p), b = normal(p, next);
        const divisor = Math.max(0.65, 1 + a[0] * b[0] + a[1] * b[1]);
        const sign = island ? -1 : 1;
        const nx = (a[0] + b[0]) * sign / divisor, nz = (a[1] + b[1]) * sign / divisor;
        const width = end;
        pos.push(p[0] + nx * start, y0, p[1] + nz * start,
                 p[0] + nx * width, y1, p[1] + nz * width);
        if (mat===this.mats.stoneWall) uv.push(distance/46,0,distance/46,1);
        else {
          const tile=mat===this.mats.concrete?5.6:1.48;
          uv.push(distance/tile,0,distance/tile,Math.hypot(width-start,y1-y0)/tile);
        }
        // Leave only the retaining wall and its narrow cap along the avenue.
        if (promenade && isAvenueBank((p[0]+prev[0])/2,(p[1]+prev[1])/2)) continue;
        if (i) {
          const k = 2 * i;
          if (island) indices.push(k - 2, k - 1, k, k - 1, k + 1, k);
          else indices.push(k, k - 1, k - 2, k, k + 1, k - 1);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      mesh.castShadow = y0 !== y1;
      this.rigidGroup.add(mesh);
    };
    for (const pts of [LAKE_SHORE_3D, GRASS_ISLAND_3D]) {
      const island = pts === GRASS_ISLAND_3D;
      band(pts, island, 0, -0.8, 0, 0.95, this.mats.stoneWall);
      band(pts, island, -0.055, 0.91, -0.055, 1.045, this.mats.concreteDisc);
      band(pts, island, -0.055, 1.045, 0.32, 1.045, this.mats.concreteDisc);
      band(pts, island, 0.32, 1.045, 0.32, 0.96, this.mats.concreteDisc);
      band(pts, island, 0.31, 0.985, island ? 0.97 : 1.28, 0.985, this.mats.concrete, !island);
    }

    // Boxwood along the pavilion lawn.
    const shrubSpots = [
      [310, 97], [335, 98], [393, 103], [430, 116], [453, 123],
      [471, 126], [485, 136], [504, 158], [239, 37],
    ].map(([u, v]) => fromPhoto(u, v));
    const shrubCard = new THREE.PlaneGeometry(1.15, 0.92);
    const shrubGeos = [];
    shrubSpots.forEach(([px, pz]) => {
      for (let k = 0; k < 4; k++) {
        const g = shrubCard.clone();
        g.rotateX((k % 2 === 0 ? 1 : -1) * 0.22);
        g.rotateY((k / 4) * Math.PI);
        g.translate(px, 1.34, pz);
        shrubGeos.push(g);
      }
    });
    const shrubMesh = new THREE.Mesh(mergeGeometriesSimple(shrubGeos), this.mats.evergreenShrub);
    shrubMesh.castShadow = true;
    this.rigidGroup.add(shrubMesh);

    // Vintage campus lakeside lamp posts with ornate bracket collar
    const lampCoords = [[115, 66], [270, 57], [390, 103], [473, 126], [522, 213], [188, 386]];
    lampCoords.forEach(([u, v]) => {
      const [px, pz] = fromPhoto(u, v);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.082, 2.95, 10), this.mats.ironDark);
      pole.position.set(px, 2.44, pz);
      pole.castShadow = true;
      const capRing = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.07, 0.08, 10), this.mats.ironDark);
      capRing.position.set(px, 3.82, pz);
      const bulbMat = new THREE.MeshStandardMaterial({
        color: 0xfff5dc,
        emissive: new THREE.Color(0xffb85c),
        emissiveIntensity: 0.12,
        roughness: 0.22,
      });
      const globe = new THREE.Mesh(new THREE.SphereGeometry(0.155, 12, 12), bulbMat);
      globe.position.set(px, 3.96, pz);
      this.streetLampBulbs.push(bulbMat);
      this.rigidGroup.add(pole, capRing, globe);
    });
  }

  _buildThreeArchStoneBridge(bridge) {
    const bGroup = new THREE.Group();
    const stoneRails = bridge === AVENUE_BRIDGE_3D;
    bGroup.name = stoneRails ? "PlaneAvenueBridge" : "CourtBridge";
    bGroup.position.set(bridge.x, bridge.y, bridge.z);
    bGroup.rotation.y = bridge.angle;

    const { span, width: depth } = bridge;
    const halfS = span * 0.5;

    const arches = [
      { cx: -span * 0.285, r: span * 0.102 },
      { cx: 0.0,           r: span * 0.118 },
      { cx:  span * 0.285, r: span * 0.102 },
    ];
    // Trace the underside of the arches as an open profile. Extending the
    // piers below the bed avoids a submerged sill across each passage.
    const bridgeShape = new THREE.Shape();
    const foundation = -1.65;
    bridgeShape.moveTo(-halfS - .65, foundation);
    for (const {cx, r} of arches) {
      bridgeShape.lineTo(cx - r, foundation);
      bridgeShape.lineTo(cx - r, .12);
      bridgeShape.absarc(cx, .12, r, Math.PI, 0, true);
      bridgeShape.lineTo(cx + r, foundation);
    }
    bridgeShape.lineTo(halfS + .65, foundation);
    bridgeShape.lineTo(halfS + .65, 1.10);
    bridgeShape.quadraticCurveTo(0, 1.60, -halfS - .65, 1.10);
    bridgeShape.closePath();

    const bodyGeo = new THREE.ExtrudeGeometry(bridgeShape, {
      depth,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.04,
      bevelSegments: 2,
      curveSegments: 24,
    });
    bodyGeo.translate(0, 0, -depth * 0.5);
    const bodyMesh = new THREE.Mesh(bodyGeo, this.mats.graniteBridge);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    bGroup.add(bodyMesh);

    const detailGeos = [];
    // Projecting 3D stone arch voussoir rings (拱券石浮雕圈) & triangular cutwater pier noses (分水尖)
    arches.forEach(({ cx, r }) => {
      for (const fz of [-depth * 0.50, depth * 0.50]) {
        const ring = new THREE.TorusGeometry(r + 0.06, 0.065, 8, 20, Math.PI);
        ring.translate(cx, 0.12, fz);
        detailGeos.push(ring);
      }
    });
    for (const pierX of [-span * 0.145, span * 0.145]) {
      const nose = new THREE.CylinderGeometry(0.18, 0.24, 0.85, 3);
      nose.translate(pierX, 0.05, depth * 0.52);
      detailGeos.push(nose);
    }

    // The avenue has short stone balusters. The court bridge has
    // yellow openwork railings, as seen from the other shore.
    const railGeos = [];
    const postCount = stoneRails ? 9 : 11;
    for (const sideZ of [-depth * 0.47, depth * 0.47]) {
      for (let i = 0; i < postCount; i++) {
        const u = i / (postCount - 1);
        const x = -halfS + u * span;
        const deckY = 1.10 + (1 - Math.pow(u * 2 - 1, 2)) * 0.25;

        const post = new THREE.BoxGeometry(stoneRails ? 0.2 : 0.14, 0.62, stoneRails ? 0.2 : 0.14);
        post.translate(x, deckY + 0.30, sideZ);
        const cap = stoneRails ? 0.24 : 0.18;
        const finialBase = new THREE.BoxGeometry(cap, 0.06, cap);
        finialBase.translate(x, deckY + 0.62, sideZ);
        railGeos.push(post, finialBase);

        if (i < postCount - 1) {
          const uNext = (i + 1) / (postCount - 1);
          const xNext = -halfS + uNext * span;
          const yNext = 1.10 + (1 - Math.pow(uNext * 2 - 1, 2)) * 0.25;
          const segW = xNext - x;
          const midX = (x + xNext) * 0.5;
          const midY = (deckY + yNext) * 0.5;

          if (stoneRails) {
            const sill = new THREE.BoxGeometry(segW, 0.18, 0.17);
            const coping = new THREE.BoxGeometry(segW, 0.14, 0.19);
            sill.rotateZ(Math.atan2(yNext - deckY, segW));
            coping.rotateZ(Math.atan2(yNext - deckY, segW));
            sill.translate(midX, midY + 0.07, sideZ);
            coping.translate(midX, midY + 0.46, sideZ);
            railGeos.push(sill, coping);
            continue;
          }
          const topBar = new THREE.BoxGeometry(segW, 0.075, 0.095);
          topBar.translate(midX, midY + 0.52, sideZ);
          const botBar = new THREE.BoxGeometry(segW, 0.075, 0.095);
          botBar.translate(midX, midY + 0.10, sideZ);
          railGeos.push(topBar, botBar);

          // Crisp diagonal X-lattice bars seen in Photo 2!
          const diagLen = Math.hypot(segW * 0.88, 0.38);
          const diagAng = Math.atan2(0.38, segW * 0.88);
          for (const sgn of [-1, 1]) {
            const xb = new THREE.BoxGeometry(diagLen, 0.052, 0.055);
            xb.rotateZ(sgn * diagAng);
            xb.translate(midX, midY + 0.31, sideZ);
            railGeos.push(xb);
          }
        }
      }
    }

    const stoneDetailMesh = new THREE.Mesh(mergeGeometriesSimple(detailGeos), this.mats.graniteBridge);
    stoneDetailMesh.castShadow = true;
    stoneDetailMesh.receiveShadow = true;
    const railMesh = new THREE.Mesh(mergeGeometriesSimple(railGeos), stoneRails ? this.mats.graniteBridge : this.mats.bridgeYellowRail);
    railMesh.castShadow = true;
    railMesh.receiveShadow = true;
    bGroup.add(stoneDetailMesh, railMesh);

    this.interactiveTargets.bridgeMeshes.push(bodyMesh, railMesh);
    this.rigidGroup.add(bGroup);
  }

  _buildPavilionPlatformAndHexPavilion() {
    // 1. Polygonal Concrete Terrace + Support Piers + Molded Waterfront Bollards
    const platShape = new THREE.Shape();
    PAVILION_PLATFORM_3D.forEach(([x, z], idx) => {
      if (idx === 0) platShape.moveTo(x, -z);
      else platShape.lineTo(x, -z);
    });
    platShape.closePath();

    const slabGeo = new THREE.ExtrudeGeometry(platShape, {
      depth: 0.24,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.03,
      bevelSegments: 2,
    });
    slabGeo.rotateX(-Math.PI / 2);
    slabGeo.translate(0, 0.20, 0);
    const slabMesh = new THREE.Mesh(slabGeo, this.mats.concrete);
    slabMesh.castShadow = true;
    slabMesh.receiveShadow = true;
    this.rigidGroup.add(slabMesh);

    const pierGeos = [];
    for (let i = 1; i <= 3; i++) {
      const [px, pz] = PAVILION_PLATFORM_3D[i];
      const g = new THREE.BoxGeometry(0.42, 1.65, 0.42);
      g.translate(px + (PAVILION_3D.x - px) * 0.08, -0.60, pz + (PAVILION_3D.z - pz) * 0.08);
      pierGeos.push(g);
    }
    const midX = (PAVILION_PLATFORM_3D[2][0] + PAVILION_PLATFORM_3D[3][0]) * 0.5;
    const midZ = (PAVILION_PLATFORM_3D[2][1] + PAVILION_PLATFORM_3D[3][1]) * 0.5;
    const midPier = new THREE.BoxGeometry(0.40, 1.65, 0.40);
    midPier.translate(midX, -0.60, midZ);
    pierGeos.push(midPier);

    // Authentic Low Horizontal Metal-Pipe Safety Guardrail along concrete terrace edge (Photos 2 & 5!)
    const lowRailGeos = [];
    for (let k = 0; k < 4; k++) {
      const [sx, sz] = fromPhoto(366, 112 + 2.25 * k);
      const tread = new THREE.BoxGeometry(3.4, 0.16, 0.45);
      tread.rotateY(-0.14);
      tread.translate(sx, 0.93 - 0.14 * k, sz);
      pierGeos.push(tread);
    }
    for (const [iA, iB] of [[1, 2], [2, 3], [4, 0]]) {
      const [ax, az] = PAVILION_PLATFORM_3D[iA];
      const [bx, bz] = PAVILION_PLATFORM_3D[iB];
      for (let k = 0; k <= 4; k++) {
        const t = k / 4;
        const bxPos = ax + (bx - ax) * t;
        const bzPos = az + (bz - az) * t;
        const post = new THREE.CylinderGeometry(0.018, 0.018, 0.18, 6);
        post.translate(bxPos, 0.54, bzPos);
        lowRailGeos.push(post);
      }
      const len = Math.hypot(bx - ax, bz - az);
      const pipe = new THREE.CylinderGeometry(0.016, 0.016, len, 6);
      pipe.rotateX(Math.PI * 0.5);
      const m = new THREE.Matrix4().makeRotationY(Math.atan2(bx - ax, bz - az));
      m.setPosition((ax + bx) * 0.5, 0.62, (az + bz) * 0.5);
      pipe.applyMatrix4(m);
      lowRailGeos.push(pipe);
    }
    const pierMesh = new THREE.Mesh(mergeGeometriesSimple(pierGeos), this.mats.concreteDisc);
    pierMesh.castShadow = true;
    pierMesh.receiveShadow = true;
    const lowRailMesh = new THREE.Mesh(mergeGeometriesSimple(lowRailGeos), this.mats.windowFrame);
    lowRailMesh.castShadow = true;
    this.rigidGroup.add(pierMesh, lowRailMesh);

    // 2. Authentic AUST Hexagonal Glazed Pavilion (Photos 1, 2, 5:
    //    白方柱础 + 暗红圆柱 + 实心白墙矮栏座 + 白色额枋回纹雀替 + 琉璃黄瓦飞檐)
    const pavGroup = new THREE.Group();
    pavGroup.position.set(PAVILION_3D.x, PAVILION_3D.y, PAVILION_3D.z);
    pavGroup.rotation.y = 0.24;
    pavGroup.scale.setScalar(PAVILION_3D.scale);

    const R = PAVILION_3D.radius;
    const floorY = 0.45;
    const colH = 2.65;
    const colR = R * 0.84;

    const corners = [];
    for (let k = 0; k < 6; k++) {
      const ang = (k / 6) * Math.PI * 2 + Math.PI / 6;
      corners.push(new THREE.Vector3(Math.cos(ang) * colR, 0, Math.sin(ang) * colR));
    }

    // 3-tier hexagonal stepped concrete podium
    const podiumGeos = [];
    for (let step = 0; step < 3; step++) {
      const sr = R * (1.16 - step * 0.08);
      const g = new THREE.CylinderGeometry(sr, sr * 1.02, 0.15, 6);
      g.rotateY(Math.PI / 6);
      g.translate(0, 0.075 + step * 0.15, 0);
      podiumGeos.push(g);
    }
    const podiumMesh = new THREE.Mesh(mergeGeometriesSimple(podiumGeos), this.mats.concreteDisc);
    podiumMesh.castShadow = true;
    podiumMesh.receiveShadow = true;
    pavGroup.add(podiumMesh);

    const woodGeos = [];
    const whiteTrimGeos = [];
    const rafterGeos = [];

    for (let k = 0; k < 6; k++) {
      const c = corners[k];
      const cNext = corners[(k + 1) % 6];

      // White square concrete column plinth block (Photo 1 & 2!)
      const plinth = new THREE.BoxGeometry(0.34, 0.34, 0.34);
      plinth.translate(c.x, floorY + 0.17, c.z);
      whiteTrimGeos.push(plinth);

      // Terracotta-crimson round column
      const col = new THREE.CylinderGeometry(0.112, 0.124, colH - 0.26, 16);
      col.translate(c.x, floorY + 0.32 + (colH - 0.26) * 0.5, c.z);
      woodGeos.push(col);

      const spanVec = new THREE.Vector3().subVectors(cNext, c);
      const segL = spanVec.length();
      const mid = new THREE.Vector3().addVectors(c, cNext).multiplyScalar(0.5);
      const yaw = Math.atan2(spanVec.x, spanVec.z);

      // White painted upper ring beam + white geometric fretwork corner brackets (白色额枋与回纹雀替 — Photos 1 & 2!)
      const topBeam = new THREE.BoxGeometry(0.18, 0.24, segL + 0.08);
      const mb = new THREE.Matrix4().makeRotationY(yaw);
      mb.setPosition(mid.x, floorY + colH - 0.10, mid.z);
      topBeam.applyMatrix4(mb);
      whiteTrimGeos.push(topBeam);

      // White geometric `回`-fretwork corner brackets at both ends of each bay!
      for (const endF of [0.16, 0.84]) {
        const pt = new THREE.Vector3().lerpVectors(c, cNext, endF);
        const brkH = new THREE.BoxGeometry(0.07, 0.05, segL * 0.22);
        const m1 = new THREE.Matrix4().makeRotationY(yaw);
        m1.setPosition(pt.x, floorY + colH - 0.32, pt.z);
        brkH.applyMatrix4(m1);
        const brkV = new THREE.BoxGeometry(0.07, 0.18, 0.05);
        const m2 = new THREE.Matrix4().makeRotationY(yaw);
        m2.setPosition(pt.x, floorY + colH - 0.26, pt.z);
        brkV.applyMatrix4(m2);
        whiteTrimGeos.push(brkH, brkV);
      }

      // Solid White-Painted Lower Masonry Apron Wall + Concrete Seat & Twin Backrest Bars (实心白墙矮栏座 — Photos 1, 2, 5!)
      if (k !== 0 && k !== 3) {
        const apronWall = new THREE.BoxGeometry(0.18, 0.42, segL * 0.92);
        const mw = new THREE.Matrix4().makeRotationY(yaw);
        mw.setPosition(mid.x, floorY + 0.21, mid.z);
        apronWall.applyMatrix4(mw);
        whiteTrimGeos.push(apronWall);

        const seat = new THREE.BoxGeometry(0.34, 0.06, segL * 0.94);
        const ms = new THREE.Matrix4().makeRotationY(yaw);
        ms.setPosition(mid.x * 0.97, floorY + 0.44, mid.z * 0.97);
        seat.applyMatrix4(ms);
        whiteTrimGeos.push(seat);

        for (const ry of [floorY + 0.64, floorY + 0.82]) {
          const rail = new THREE.BoxGeometry(0.065, 0.055, segL * 0.94);
          const mr = new THREE.Matrix4().makeRotationY(yaw);
          mr.setPosition(mid.x * 1.02, ry, mid.z * 1.02);
          rail.applyMatrix4(mr);
          whiteTrimGeos.push(rail);
        }
      }

      // 6 white corner eave support brackets under the 6 upturned hip ridges (Photo 2!)
      const outCorner = c.clone().normalize();
      const cBrk = new THREE.BoxGeometry(0.10, 0.14, 0.52);
      const qBrk = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), outCorner);
      cBrk.applyMatrix4(
        new THREE.Matrix4().compose(
          c.clone().addScaledVector(outCorner, 0.24).setY(floorY + colH - 0.04),
          qBrk,
          new THREE.Vector3(1, 1, 1)
        )
      );
      rafterGeos.push(cBrk);
    }

    const woodMesh = new THREE.Mesh(mergeGeometriesSimple(woodGeos), this.mats.pavilionRedWood);
    woodMesh.castShadow = true;
    woodMesh.receiveShadow = true;
    const whiteTrimMesh = new THREE.Mesh(mergeGeometriesSimple(whiteTrimGeos), this.mats.whiteWall);
    whiteTrimMesh.castShadow = true;
    whiteTrimMesh.receiveShadow = true;
    pavGroup.add(woodMesh, whiteTrimMesh);

    const rafterMesh = new THREE.Mesh(mergeGeometriesSimple(rafterGeos), this.mats.whiteWall);
    rafterMesh.castShadow = true;
    pavGroup.add(rafterMesh);

    // Sculpted Double-Curved Upturned Hexagonal Glazed Roof (六角攒尖飞檐琉璃顶)
    const roofBaseY = floorY + colH;
    const roofPeakY = roofBaseY + 2.58;
    const roofR = R * 1.35;
    const radialRings = 14;

    const roofPos = [];
    const roofUvs = [];
    const roofIdx = [];

    for (let side = 0; side < 6; side++) {
      const a0 = (side / 6) * Math.PI * 2 + Math.PI / 6;
      const a1 = ((side + 1) / 6) * Math.PI * 2 + Math.PI / 6;
      const baseVertStart = roofPos.length / 3;

      for (let r = 0; r <= radialRings; r++) {
        const t = r / radialRings;
        const rad = t * roofR;
        const sagY = roofPeakY - (roofPeakY - roofBaseY) * Math.pow(t, 0.70);

        for (let s = 0; s <= radialRings; s++) {
          const uSide = s / radialRings;
          const lx = (Math.cos(a0) * (1 - uSide) + Math.cos(a1) * uSide) * rad;
          const lz = (Math.sin(a0) * (1 - uSide) + Math.sin(a1) * uSide) * rad;
          const cornerFactor = Math.pow(Math.abs(uSide * 2 - 1), 2.1);
          const eaveLift = Math.pow(t, 2.8) * (0.15 + 0.58 * cornerFactor);

          roofPos.push(lx, sagY + eaveLift, lz);
          roofUvs.push(uSide, t);
        }
      }

      const stride = radialRings + 1;
      for (let r = 0; r < radialRings; r++) {
        for (let s = 0; s < radialRings; s++) {
          const i0 = baseVertStart + r * stride + s;
          const i1 = i0 + 1;
          const i2 = i0 + stride;
          const i3 = i2 + 1;
          roofIdx.push(i0, i1, i2, i1, i3, i2);
        }
      }
    }

    const roofGeo = new THREE.BufferGeometry();
    roofGeo.setAttribute("position", new THREE.Float32BufferAttribute(roofPos, 3));
    roofGeo.setAttribute("uv", new THREE.Float32BufferAttribute(roofUvs, 2));
    roofGeo.setIndex(roofIdx);
    roofGeo.computeVertexNormals();

    const roofMesh = new THREE.Mesh(roofGeo, this.mats.glazedTile);
    roofMesh.material.side = THREE.DoubleSide;
    roofMesh.castShadow = true;
    roofMesh.receiveShadow = true;
    pavGroup.add(roofMesh);

    // Solid Curved White Plastered Roof Soffit Underside (白色弧形飞檐底板 — exact match to Photo 2!)
    const soffitGeo = roofGeo.clone();
    soffitGeo.scale(0.988, 1.0, 0.988);
    soffitGeo.translate(0, -0.055, 0);
    const soffitMesh = new THREE.Mesh(soffitGeo, this.mats.whiteWall);
    soffitMesh.material.side = THREE.DoubleSide;
    pavGroup.add(soffitMesh);

    // 6 Curved Raised Glazed Hip Ridges + Upturned Corner Ridge Beasts (翘角仙人脊兽) + Double-Gourd Finial!
    const ridgeGeos = [];
    for (let side = 0; side < 6; side++) {
      const ang = (side / 6) * Math.PI * 2 + Math.PI / 6;
      const curvePts = [];
      for (let r = 0; r <= 12; r++) {
        const t = r / 12;
        const rad = t * roofR * 1.025;
        const y = roofPeakY - (roofPeakY - roofBaseY) * Math.pow(t, 0.70) + Math.pow(t, 2.8) * 0.76 + 0.045;
        curvePts.push(new THREE.Vector3(Math.cos(ang) * rad, y, Math.sin(ang) * rad));
      }
      const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curvePts), 16, 0.062, 8, false);
      ridgeGeos.push(tube);

      // Decorative upturned eave tip finial & 2 small ridge beasts along each corner eave!
      const tip = curvePts[curvePts.length - 1];
      const horn = new THREE.ConeGeometry(0.055, 0.24, 6);
      horn.rotateZ(-Math.cos(ang) * 0.45);
      horn.rotateX(Math.sin(ang) * 0.45);
      horn.translate(tip.x, tip.y + 0.11, tip.z);
      ridgeGeos.push(horn);

      for (const idxB of [9, 10]) {
        const bp = curvePts[idxB];
        const beast = new THREE.BoxGeometry(0.06, 0.11, 0.06);
        beast.translate(bp.x, bp.y + 0.07, bp.z);
        ridgeGeos.push(beast);
      }
    }
    const finLotus = new THREE.CylinderGeometry(0.24, 0.30, 0.12, 12);
    finLotus.translate(0, roofPeakY + 0.05, 0);
    const finLow = new THREE.SphereGeometry(0.19, 14, 12);
    finLow.translate(0, roofPeakY + 0.20, 0);
    const finUp = new THREE.SphereGeometry(0.12, 12, 10);
    finUp.translate(0, roofPeakY + 0.40, 0);
    const finSpire = new THREE.ConeGeometry(0.06, 0.28, 10);
    finSpire.translate(0, roofPeakY + 0.58, 0);
    ridgeGeos.push(finLotus, finLow, finUp, finSpire);

    const ridgeMesh = new THREE.Mesh(mergeGeometriesSimple(ridgeGeos), this.mats.glazedRidge);
    ridgeMesh.castShadow = true;
    pavGroup.add(ridgeMesh);

    // Ornate Hexagonal Palace Lantern (六角宫灯)
    const lanternGroup = new THREE.Group();
    lanternGroup.position.set(0, roofBaseY - 0.18, 0);
    this.pavilionLanternMat = new THREE.MeshStandardMaterial({
      color: 0xffe4a8,
      emissive: new THREE.Color(0xff9e38),
      emissiveIntensity: 0.25,
      roughness: 0.32,
    });
    const lanternCore = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.13, 0.32, 6), this.pavilionLanternMat);
    const lanternCap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.12, 6), this.mats.pavilionRedWood);
    lanternCap.position.y = 0.20;
    const lanternBase = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.10, 0.06, 6), this.mats.pavilionRedWood);
    lanternBase.position.y = -0.18;
    lanternGroup.add(lanternCore, lanternCap, lanternBase);
    pavGroup.add(lanternGroup);

    this.pavilionLight = new THREE.PointLight(0xffa447, 0.0, 15, 1.6);
    this.pavilionLight.position.set(0, roofBaseY - 0.36, 0);
    pavGroup.add(this.pavilionLight);

    this.interactiveTargets.pavilionMeshes.push(podiumMesh, woodMesh, roofMesh, ridgeMesh, lanternCore);
    this.rigidGroup.add(pavGroup);
  }

  _build42SteppingStones() {
    const count = STEPPING_STONES_3D.length;
    const discPts = [
      new THREE.Vector2(0.0, -DISC_THICKNESS),
      new THREE.Vector2(0.95, -DISC_THICKNESS),
      new THREE.Vector2(1.0, -DISC_THICKNESS * 0.70),
      new THREE.Vector2(1.0, -0.018),
      new THREE.Vector2(0.965, 0.0),
      new THREE.Vector2(0.0, 0.0),
    ];
    const discGeo = new THREE.LatheGeometry(discPts, 48);
    // Radial UVs pinch the concrete into spokes at the centre of the tread.
    const {position, normal, uv} = discGeo.attributes;
    for(let i=0;i<position.count;i++) if(position.getY(i)>-.0001) {
      uv.setXY(i,.5+.49*position.getX(i),.5+.49*position.getZ(i));
      normal.setXYZ(i,0,1,0);
    }

    const discInst = new THREE.InstancedMesh(discGeo, this.mats.concreteDisc, count);
    discInst.castShadow = true;
    discInst.receiveShadow = true;

    const pillarGeo = new THREE.CylinderGeometry(1, 1.08, 1.85, 16);
    pillarGeo.translate(0, -0.925, 0);
    const pillarInst = new THREE.InstancedMesh(pillarGeo, this.mats.concrete, count);
    pillarInst.castShadow = true;
    pillarInst.receiveShadow = true;

    const dummy = new THREE.Object3D();
    STEPPING_STONES_3D.forEach((st, idx) => {
      dummy.position.set(st.x, DISC_TOP_Y, st.z);
      dummy.rotation.set(0, idx * 0.7, 0);
      dummy.scale.set(st.r, 1.0, st.r);
      dummy.updateMatrix();
      discInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(st.x, DISC_TOP_Y - DISC_THICKNESS + 0.02, st.z);
      dummy.scale.set(st.pillarRadius, 1.0, st.pillarRadius);
      dummy.updateMatrix();
      pillarInst.setMatrixAt(idx, dummy.matrix);
    });
    discInst.instanceMatrix.needsUpdate = true;
    pillarInst.instanceMatrix.needsUpdate = true;

    this.interactiveTargets.steppingStoneMesh = discInst;
    this.rigidGroup.add(discInst, pillarInst);
  }

  _buildIslandFootbridge() {
    const { x0, z0, x1, z1, y, width } = FOOTBRIDGE_3D;
    const dx = x1 - x0, dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz);

    const fbGroup = new THREE.Group();
    fbGroup.position.set((x0 + x1) * 0.5, 0, (z0 + z1) * 0.5);
    fbGroup.rotation.y = yaw;

    const timberGeos = [];
    const plankCount = Math.max(11, Math.round(len / 0.22));
    const step = len / plankCount;
    for (let i = 0; i < plankCount; i++) {
      const pz = -len * 0.5 + (i + 0.5) * step;
      const g = new THREE.BoxGeometry(width, 0.065, step * 0.86);
      g.translate(0, y + 0.64 * (i / (plankCount - 1)), pz);
      timberGeos.push(g);
    }

    for (const sx of [-width * 0.42, width * 0.42]) {
      const beam = new THREE.BoxGeometry(0.11, 0.15, len + 0.2);
      beam.rotateX(-Math.atan2(0.64, len));
      beam.translate(sx, y + 0.22, 0);
      timberGeos.push(beam);
    }

    const postPositions = [-len * 0.44, -len * 0.08, len * 0.28];
    postPositions.forEach((pz) => {
      const deck = y + 0.64 * (pz / len + 0.5);
      for (const sx of [-width * 0.45, width * 0.45]) {
        const pile = new THREE.CylinderGeometry(0.082, 0.088, deck + 1.35, 10);
        pile.translate(sx, (deck - 1.35) * 0.5, pz);
        timberGeos.push(pile);

      }
    });

    const fbMesh = new THREE.Mesh(mergeGeometriesSimple(timberGeos), this.mats.timber);
    fbMesh.castShadow = true;
    fbMesh.receiveShadow = true;
    fbGroup.add(fbMesh);
    this.interactiveTargets.bridgeMeshes.push(fbMesh);
    this.rigidGroup.add(fbGroup);
  }

  _buildBackgroundCampusBuildings() {
    // Local +Z is the façade. Align both pale roofs with the diagonal roads.
    const place = (group, u, v, yaw) => {
      const [x, z] = fromPhoto(u, v);
      group.position.set(x, 0.96, z);
      group.rotation.y = yaw;
    };
    const pavBackHall = new THREE.Group();
    place(pavBackHall, 560, -20, -0.81);
    pavBackHall.scale.set(1.46, 1, 2.45);

    const edgeTrim = (hall, w, d, y) => {
      const boxes = [];
      function box(x, z, dx, dz, dy) {
        const g = new THREE.BoxGeometry(dx, dy, dz);
        g.translate(x, y + dy / 2, z);
        boxes.push(g);
      }
      for (const sign of [-1, 1]) {
        box(0, sign * (d / 2 - 0.045), w, 0.09, 0.22);
        box(sign * (w / 2 - 0.08), 0, 0.16, d, 0.22);
        box(sign * (w / 2 - 2.9), -d * 0.26, 2.82, 1.15, 0.54);
      }
      for (let k = -3; k <= 3; k++) box(k * 2.08, d * 0.22, 1.32, 0.23, 0.12);
      const rim = new THREE.Mesh(mergeGeometriesSimple(boxes), this.mats.concrete);
      rim.castShadow = rim.receiveShadow = true;
      hall.add(rim);
    };
    edgeTrim(pavBackHall, 23.3, 6.3, 5.44);
    const pbWalls = [];
    const pbFrames = [];
    const pbGlass = [];
    const pbLen = 22.8, pbH = 5.2, pbD = 5.8;

    const pbBody = new THREE.BoxGeometry(pbLen, pbH, pbD);
    pbBody.translate(0, pbH * 0.5, 0);
    const pbRoof = new THREE.BoxGeometry(pbLen + 0.5, 0.24, pbD + 0.5);
    pbRoof.translate(0, pbH + 0.12, 0);
    pbWalls.push(pbBody, pbRoof);

    // Continuous 2nd-floor clerestory window band with closely spaced vertical concrete louvers (Photo 1!)
    const upperBand = new THREE.BoxGeometry(pbLen - 1.6, 0.92, 0.08);
    upperBand.translate(0, 3.88, pbD * 0.5 + 0.01);
    pbGlass.push(upperBand);
    const slatCount = 34;
    for (let s = 0; s <= slatCount; s++) {
      const sx = -(pbLen - 1.8) * 0.5 + (s / slatCount) * (pbLen - 1.8);
      const slat = new THREE.BoxGeometry(0.08, 0.96, 0.18);
      slat.translate(sx, 3.88, pbD * 0.5 + 0.05);
      pbFrames.push(slat);
    }
    // 1st-floor square mullioned windows visible between the columnar junipers (Photo 1!)
    for (let w = -4; w <= 4; w++) {
      const wx = w * 2.25;
      const gl = new THREE.BoxGeometry(1.45, 1.35, 0.08);
      gl.translate(wx, 1.65, pbD * 0.5 + 0.01);
      pbGlass.push(gl);
      const mV = new THREE.BoxGeometry(0.06, 1.38, 0.14);
      mV.translate(wx, 1.65, pbD * 0.5 + 0.04);
      const mH = new THREE.BoxGeometry(1.48, 0.06, 0.14);
      mH.translate(wx, 1.65, pbD * 0.5 + 0.04);
      const sill=new THREE.BoxGeometry(1.65,.085,.24);
      sill.translate(wx,.955,pbD*.5+.084);
      const lintel=new THREE.BoxGeometry(1.61,.066,.18);
      lintel.translate(wx,2.36,pbD*.5+.075);
      pbFrames.push(mV,mH,sill,lintel);
    }
    for(const y of [2.79,3.35,4.40,5.11]){
      const course=new THREE.BoxGeometry(pbLen+.03,.078,pbD+.22);
      course.translate(0,y,0);pbFrames.push(course);
    }
    const pbWallMesh = new THREE.Mesh(mergeGeometriesSimple(pbWalls), this.mats.whiteWall);
    pbWallMesh.castShadow = true;
    pbWallMesh.receiveShadow = true;
    pavBackHall.add(
      pbWallMesh,
      new THREE.Mesh(mergeGeometriesSimple(pbFrames), this.mats.windowFrame),
      new THREE.Mesh(mergeGeometriesSimple(pbGlass), this.mats.archGlass)
    );
    this.rigidGroup.add(pavBackHall);

    pavBackHall.traverse(o=>{
      if(o.isMesh)o.receiveShadow=o.castShadow=true;
    });
    const lawnPropGeos = [];
    const benchSpots = [
      [289, 72, -0.46], [342, 90, -0.18], [434, 115, -0.14],
      [236, 27, -0.6], [97, 62, 0.16], [517, 182, -1.25],
    ];
    benchSpots.forEach(([u, v, byaw]) => {
      const [bx, bz] = fromPhoto(u, v);
      const seat = new THREE.BoxGeometry(1.38, 0.08, 0.40);
      seat.rotateY(byaw);
      seat.translate(bx, 1.36, bz);
      for (const legOff of [-0.50, 0.50]) {
        const leg = new THREE.BoxGeometry(0.14, 0.36, 0.34);
        leg.rotateY(byaw);
        leg.translate(bx + Math.cos(byaw) * legOff, 1.15, bz - Math.sin(byaw) * legOff);
        lawnPropGeos.push(leg);
      }
      lawnPropGeos.push(seat);
    });
    const lawnPropMesh = new THREE.Mesh(mergeGeometriesSimple(lawnPropGeos), this.mats.whiteWall);
    lawnPropMesh.castShadow = true;
    lawnPropMesh.receiveShadow = true;
    this.rigidGroup.add(lawnPropMesh);

    // ------------------------------------------------------------------------
    // 2. Tree-lined bank behind the three arches:
    //    Green Sports-Court Chain-Link Fence (青绿色球场铁丝围网 — Photos 2 & 5!)
    //    + Academic hall by the diagonal avenue
    // ------------------------------------------------------------------------
    const fenceGroup = new THREE.Group();
    const fencePts = [[-25, 188], [2, 144], [28, 100], [55, 56], [82, 12], [109, -32]]
      .map(([u, v]) => fromPhoto(u, v));
    const fencePostGeos = [];
    const fenceNetGeos = [];
    const fenceH = 3.2;
    for (let i = 0; i < fencePts.length - 1; i++) {
      const [xA, zA] = fencePts[i];
      const [xB, zB] = fencePts[i + 1];
      const segL = Math.hypot(xB - xA, zB - zA);
      const yaw = Math.atan2(xB - xA, zB - zA);
      const panel = new THREE.PlaneGeometry(segL, fenceH);
      const mp = new THREE.Matrix4().makeRotationY(yaw + Math.PI * 0.5);
      mp.setPosition((xA + xB) * 0.5, 0.98 + fenceH * 0.5, (zA + zB) * 0.5);
      panel.applyMatrix4(mp);
      fenceNetGeos.push(panel);

      for (let sub = 0; sub <= 2; sub++) {
        const t = sub / 2;
        const px = xA + (xB - xA) * t;
        const pz = zA + (zB - zA) * t;
        const post = new THREE.CylinderGeometry(0.035, 0.035, fenceH + 0.1, 6);
        post.translate(px, 0.98 + fenceH * 0.5, pz);
        fencePostGeos.push(post);
      }
      const topRail = new THREE.BoxGeometry(0.05, 0.05, segL);
      const mr = new THREE.Matrix4().makeRotationY(yaw);
      mr.setPosition((xA + xB) * 0.5, 0.98 + fenceH, (zA + zB) * 0.5);
      topRail.applyMatrix4(mr);
      fencePostGeos.push(topRail);
    }
    fenceGroup.add(
      new THREE.Mesh(mergeGeometriesSimple(fenceNetGeos), this.mats.sportFenceGreen),
      new THREE.Mesh(mergeGeometriesSimple(fencePostGeos), this.mats.whiteWall)
    );
    this.rigidGroup.add(fenceGroup);
    const court = new THREE.Group();
    court.name="BasketballCourt";
    court.position.set(COURT_3D.x,.96,COURT_3D.z);
    court.rotation.y=COURT_3D.angle;
    const surface = new THREE.Mesh(new THREE.BoxGeometry(COURT_3D.length,.045,COURT_3D.width),
      enhanceWeatherPBRMaterial(new THREE.MeshStandardMaterial({ color: 0x468977, roughness: 0.83 }),
        this.sharedUniforms));
    surface.receiveShadow = true;
    court.add(surface);
    const markings=[], supports=[], rims=[];
    function line(x,z,width,depth){
      const g=new THREE.BoxGeometry(width,.009,depth);
      g.translate(x,.027,z);
      markings.push(g);
    }
    function arc(x,r,start=0,angle=Math.PI*2){
      const g=new THREE.RingGeometry(r-.043,r+.043,60,1,start,angle);
      g.rotateX(-Math.PI/2);
      g.translate(x,.034,0);
      markings.push(g);
    }
    line(0,0,.08,12);
    arc(0,1.8);
    for(const side of [-1,1]){
      line(0,side*6,28,.08);
      line(side*14,0,.08,12);
      line(side*8.2,0,.08,4.8);
      for(const z of [-2.4,2.4])line(side*11.1,z,5.8,.08);
      arc(side*8.2,1.8);
      arc(side*12.45,5.45,side===1 ? Math.PI/2 : -Math.PI/2,Math.PI);
      const upright=new THREE.CylinderGeometry(.068,.088,3.19,10);
      upright.translate(side*15.1,1.6,0);
      const arm=new THREE.BoxGeometry(2.37,.11,.13);
      arm.translate(side*13.96,3.16,0);
      const board=new THREE.BoxGeometry(.082,1.05,1.8);
      board.translate(side*12.81,3.48,0);
      supports.push(upright,arm,board);
      const rim=new THREE.TorusGeometry(.23,.023,6,24);
      rim.rotateX(Math.PI/2);
      rim.translate(side*12.47,3.07,0);
      const bracket=new THREE.BoxGeometry(.14,.04,.13);
      bracket.translate(side*12.74,3.07,0);
      rims.push(rim,bracket);
    }
    const hoops=new THREE.Mesh(mergeGeometriesSimple(supports),this.mats.whiteWall);
    hoops.castShadow=hoops.receiveShadow=true;
    const paint=new THREE.Mesh(mergeGeometriesSimple(markings),this.mats.whiteWall);
    paint.receiveShadow=true;
    court.add(paint,hoops,new THREE.Mesh(mergeGeometriesSimple(rims),
      new THREE.MeshStandardMaterial({color:0xbc4f23,roughness:.6})));
    this.rigidGroup.add(court);

    const neHall = new THREE.Group();
    place(neHall, 594, 350, -0.80);
    neHall.scale.set(1.51, 1.25, 3.1);

    edgeTrim(neHall, 18.9, 6.85, 4.68);
    const wallParts = [];
    const frameParts = [];
    const glassParts = [];

    const body = new THREE.BoxGeometry(18.2, 4.4, 6.2);
    body.translate(0, 2.2, 0);
    const plinth = new THREE.BoxGeometry(18.5, 0.38, 6.45);
    plinth.translate(0, 0.19, 0);
    const belt = new THREE.BoxGeometry(18.4, 0.16, 6.38);
    belt.translate(0, 2.45, 0);
    const roofSlab = new THREE.BoxGeometry(18.9, 0.28, 6.85);
    roofSlab.translate(0, 4.54, 0);
    wallParts.push(body, plinth, belt, roofSlab);

    for (let p = 0; p <= 7; p++) {
      const px = -8.4 + p * 2.4;
      const pil = new THREE.BoxGeometry(0.42, 4.4, 0.28);
      pil.translate(px, 2.2, 3.12);
      wallParts.push(pil);
    }

    for (let b = -3; b <= 3; b++) {
      const bx = b * 2.4;
      for (const [wy, wh] of [[1.32, 1.62], [3.38, 1.28]]) {
        const gl = new THREE.BoxGeometry(1.82, wh, 0.08);
        gl.translate(bx, wy, 3.08);
        glassParts.push(gl);
        const sill = new THREE.BoxGeometry(1.94, 0.08, 0.26);
        sill.translate(bx, wy - wh * 0.5 - 0.02, 3.16);
        const mVert = new THREE.BoxGeometry(0.055, wh, 0.12);
        mVert.translate(bx, wy, 3.11);
        const mHorz = new THREE.BoxGeometry(1.82, 0.05, 0.12);
        mHorz.translate(bx, wy + wh * 0.12, 3.11);
        frameParts.push(sill, mVert, mHorz);
      }
    }

    const neWallMesh = new THREE.Mesh(mergeGeometriesSimple(wallParts), this.mats.whiteWall);
    neWallMesh.castShadow = true;
    neWallMesh.receiveShadow = true;
    neHall.add(
      neWallMesh,
      new THREE.Mesh(mergeGeometriesSimple(frameParts), this.mats.windowFrame),
      new THREE.Mesh(mergeGeometriesSimple(glassParts), this.mats.archGlass)
    );
    this.rigidGroup.add(neHall);

    // ------------------------------------------------------------------------
    // 3. Across the channel behind the island (image6):
    //    Classic Red-Brick Old Campus Building with White Window Trim
    //    + Blue-Glass-Roofed Campus Bulletin Board Gallery!
    // ------------------------------------------------------------------------
    const redBrickHall = new THREE.Group();
    place(redBrickHall, 28, 393, 2.33);
    redBrickHall.scale.set(1.9, 1.12, 1.85);

    const rbBrick = new THREE.Mesh(new THREE.BoxGeometry(13.6, 6.4, 5.8), this.mats.redBrickWall);
    rbBrick.position.set(0, 3.2, 0);
    rbBrick.castShadow = true;
    rbBrick.receiveShadow = true;
    redBrickHall.add(rbBrick);

    const rbWhiteTrim = [];
    const rbGlass = [];
    const cornice = new THREE.BoxGeometry(14.1, 0.28, 6.2);
    cornice.translate(0, 6.50, 0);
    rbWhiteTrim.push(cornice);
    for (let col = -2; col <= 2; col++) {
      const wx = col * 2.35;
      for (const wy of [1.75, 4.35]) {
        const frame = new THREE.BoxGeometry(1.36, 1.56, 0.16);
        frame.translate(wx, wy, 2.90);
        rbWhiteTrim.push(frame);
        const pane = new THREE.BoxGeometry(1.12, 1.32, 0.20);
        pane.translate(wx, wy, 2.91);
        rbGlass.push(pane);
      }
    }
    redBrickHall.add(
      new THREE.Mesh(mergeGeometriesSimple(rbWhiteTrim), this.mats.whiteWall),
      new THREE.Mesh(mergeGeometriesSimple(rbGlass), this.mats.archGlass)
    );
    this.rigidGroup.add(redBrickHall);

    // Bulletin board across the channel from the island
    const galleryGroup = new THREE.Group();
    place(galleryGroup, 98, 338, 2.33);
    galleryGroup.scale.x = 2.8;
    const galRoof = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.10, 1.35), this.mats.bulletinBlueGlass);
    galRoof.position.set(0, 2.25, 0);
    const galCase = new THREE.Mesh(new THREE.BoxGeometry(5.8, 1.15, 0.18), this.mats.bulletinBlueGlass);
    galCase.position.set(0, 1.45, 0);
    const galFrameGeos = [];
    for (let p = -2; p <= 2; p++) {
      const post = new THREE.BoxGeometry(0.08, 2.25, 0.08);
      post.translate(p * 1.45, 1.12, 0);
      galFrameGeos.push(post);
    }
    galleryGroup.add(galRoof, galCase, new THREE.Mesh(mergeGeometriesSimple(galFrameGeos), this.mats.whiteWall));
    this.rigidGroup.add(galleryGroup);
  }

  _buildAvenue() {
    // Mitres keep the full width through bends. The bridge extends 0.65 m
    // past each landing, so the sloping approaches overlap the deck by 5 cm.
    for(const approach of AVENUE_APPROACHES_3D) {
      const pos=[],uv=[],indices=[];
      const half=AVENUE_BRIDGE_3D.width/2;
      let length=0;
      const right=(a,b)=>{
        const dx=b[0]-a[0], dz=b[1]-a[1], len=Math.hypot(dx,dz);
        return [dz/len,-dx/len];
      };
      for(let i=1;i<approach.length;i++) {
        const p=approach[i], prev=approach[i-1], next=approach[i+1];
        const a=right(prev,p), b=next ? right(p,next) : a;
        const scale=half/(1+a[0]*b[0]+a[1]*b[1]);
        const dx=(a[0]+b[0])*scale,dz=(a[1]+b[1])*scale;
        length+=Math.hypot(p[0]-prev[0],p[1]-prev[1]);
        const y=Math.max(.995,1.145-(length-.6)*.04);
        const bottom=i<3 ? -.48 : .93;
        const left=p[0]-dx, rightX=p[0]+dx, lz=p[1]-dz,rz=p[1]+dz;
        pos.push(left,y,lz, rightX,y,rz, left,y,lz, left,bottom,lz, rightX,y,rz, rightX,bottom,rz);
        const v=length/3;
        uv.push(0,v,1,v,0,v,.3,v,0,v,.3,v);
        if(i>1) {
          const k=(i-2)*6;
          indices.push(k,k+6,k+7,k,k+7,k+1,
            k+2,k+3,k+9,k+2,k+9,k+8,
            k+4,k+10,k+11,k+4,k+11,k+5);
        }
      }
      const geo=new THREE.BufferGeometry();
      geo.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));
      geo.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      const mesh=new THREE.Mesh(geo,this.mats.concreteDisc);
      mesh.name="PlaneAvenueApproach";
      mesh.receiveShadow=mesh.castShadow=true;
      this.rigidGroup.add(mesh);
    }
  }

  _buildCampusPaths() {
    this._buildAvenue();
    // The loop and the two avenues are useful landmarks for reading the
    // orientation of the lake, especially in a high view.
    const strips = [];
    const path = (width, points) => {
      for (let i = 1; i < points.length; i++) {
        const [ax, az] = fromPhoto(...points[i - 1]);
        const [bx, bz] = fromPhoto(...points[i]);
        const length = Math.hypot(bx - ax, bz - az);
        const piece = new THREE.BoxGeometry(width, 0.045, length + 0.12);
        piece.rotateY(Math.atan2(bx - ax, bz - az));
        piece.translate((ax + bx) / 2, 0.968, (az + bz) / 2);
        strips.push(piece);
      }
    };
    path(4.0, [[341,-80],[468,61],[578,183],[698,318],[820,451]]);
    path(3.7, [[3,165],[27,214],[77,271],[141,337],[181,384],[184,475]]);
    path(1.45, [[262,-21],[253,42],[292,87],[340,106],[372,107],[406,125],[463,131],[493,150],[553,158]]);
    path(1.14, [[371,109],[382,83],[387,54],[406,31],[427,15]]);
    path(0.92, [[381,83],[396,84]]);
    path(0.94, [[423,78],[456,53]]);
    path(0.95, [[411,103],[413,126]]);
    path(0.85, [[252,27],[294,42],[313,31],[348,-14]]);
    path(1.12, [[235,36],[199,17],[171,20],[125,59],[66,72],[42,96],[18,136],[3,165]]);
    path(1.25, [[112,55],[86,4],[76,-21],[66,-54]]);
    path(1.20, [[23,226],[-3,308],[-44,352]]);
    path(1.16, [[184,382],[231,405],[264,403],[298,429]]);
    path(1.3, [[578,183],[603,259],[638,276],[690,232],[793,136]]);
    const loop = new THREE.RingGeometry(2.17, 3.13, 48);
    loop.rotateX(-Math.PI / 2);
    const [cx, cz] = fromPhoto(410, 87);
    loop.translate(cx, 1, cz);
    strips.push(loop);
    const pavement = new THREE.Mesh(mergeGeometriesSimple(strips), this.mats.concreteDisc);
    pavement.receiveShadow = true;
    this.rigidGroup.add(pavement);

    const hedges = [];
    const rand = mulberry32(803);
    for (const [u, v, du, dv, count] of [
      [470,81,6,6.6,15], [491,65,6,6.6,18], [584,224,6.3,6.7,12],
      [636,246,6.3,-5.7,17], [20,265,6,6.8,17],
    ]) {
      for (let i = 0; i < count; i++) {
        const [x, z] = fromPhoto(u + i * du, v + i * dv);
        if(avenueDistance(x,z)<2.85 || insideCourt(x,z,1.5) || signedDistToShore(x,z)>-1.2)continue;
        for (let k = 0; k < 5; k++) {
          const spray = new THREE.PlaneGeometry(1.72, 1.35 + rand() * 0.48);
          spray.rotateX(-k * 0.3);
          spray.rotateY(k * 2.4);
          spray.translate(x, 1.48 + rand() * 0.28, z);
          hedges.push(spray);
        }
      }
    }
    const hedge = new THREE.Mesh(mergeGeometriesSimple(hedges), this.mats.evergreenShrub);
    hedge.receiveShadow = hedge.castShadow = true;
    this.foliageGroup.add(hedge);
  }

  _addAvenueGroundCover() {
    const random=mulberry32(219), pos=[], colors=[];
    const straw=new THREE.Color(), base=new THREE.Color(0x486531), tip=new THREE.Color(0xb7bf73);
    for(const [x,z] of AVENUE_ROWS_3D.flat()){
      for(let i=0;i<198;i++){
        const a=random()*Math.PI*2,r=.19+random()**1.4*.91;
        const ox=x+r*Math.cos(a), oz=z+r*Math.sin(a);
        if(avenueDistance(ox,oz)<AVENUE_BRIDGE_3D.width/2+.14 || signedDistToShore(ox,oz)>-.47)continue;
        const h=(.04+random()*.145)*(1.22-.63*r);
        for(let k=0;k<5;k++){
          const yaw=a+k*2.4,w=.007+.013*random(),dx=Math.cos(yaw),dz=Math.sin(yaw);
          const px=ox+dx*.054, pz=oz+dz*.054;
          pos.push(px-dz*w,.956,pz+dx*w, px+dz*w,.956,pz-dx*w, px+dx*.073,.96+h*random(),pz+dz*.073);
          straw.copy(base).lerp(tip,.26+random()*.73);
          colors.push(base.r,base.g,base.b,base.r,base.g,base.b,straw.r,straw.g,straw.b);
        }
      }
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));
    geo.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
    geo.computeVertexNormals();
    const mat=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.88});
    this.groundCover=new THREE.Mesh(geo,mat);
    this.groundCover.receiveShadow=true;
    this.foliageGroup.add(this.groundCover);
  }

  _buildWindTreesAndWillows() {
    const rand = mulberry32(1207);
    const barkPBR = createWhitewashedBarkPBR();
    const leafPBR = createSycamoreClusterPBR();
    const twigTex = createWinterTwigClusterTexture();
    const willowPBR = createWillowCurtainPBR();
    const coniferTex = createConiferBoughTexture();

    this.barkMat = enhanceBarkWindMaterial(
      new THREE.MeshStandardMaterial({
        map: barkPBR.map,
        normalMap: barkPBR.normalMap,
        normalScale: new THREE.Vector2(.36, .36),
        roughness: 0.86,
        metalness: 0.0,
      }),
      this.sharedUniforms
    );

    this.canopyMat = createCanopyFoliageMaterial(leafPBR, twigTex, this.sharedUniforms, { isWillow: false });
    this.willowMat = createCanopyFoliageMaterial(willowPBR, twigTex, this.sharedUniforms, { isWillow: true });

    const trunkBranchGeos = [];
    const canopyInstances = [];
    const willowInstances = [];
    const coniferBoughGeos = [];

    // 4-Level Spline-Curved Botanical Deciduous Tree (Sycamore / Sakura / Maple)
    const addDeciduousTree = (tx, tz, baseY, height, crownScale, kind = 0, whitewashed = true) => {
      if(insideCourt(tx,tz,5.5*crownScale))return;
      const phase = rand();
      const leanX = (rand() - 0.5) * 0.55;
      const leanZ = (rand() - 0.5) * 0.55;

      const avenue = kind === -1;
      const forkY = baseY + height * ((avenue ? 0.25 : 0.37) + rand() * 0.07);
      const p0 = new THREE.Vector3(tx, baseY - 0.05, tz);
      const pMid1 = new THREE.Vector3(
        tx + leanX * 0.35 + (rand() - 0.5) * 0.18,
        baseY + (forkY - baseY) * 0.48,
        tz + leanZ * 0.35 + (rand() - 0.5) * 0.18
      );
      const pFork = new THREE.Vector3(tx + leanX, forkY, tz + leanZ);

      const vStart = whitewashed ? 0.02 : 0.44;
      const vMid = whitewashed ? 0.41 : 0.68;
      const rBase = (avenue ? .157 : .201) * (height / 6.6) * (.84+.29*phase);

      // Level 1: Organic sinuous trunk with fluted buttress root flare!
      trunkBranchGeos.push(
        makeSplineBranchGeo(
          [p0, pMid1, pFork],
          rBase,
          rBase * 0.72,
          7,
          12,
          vStart,
          vMid,
          [0.0, 0.0],
          [0.34, 0.06],
          phase,
          true
        )
      );

      // Level 2: 5 Staggered Curved Primary Scaffold Limbs (staggered attachment heights, never broom-clumped!)
      const boughCount = avenue ? 3 : 5;
      for (let b = 0; b < boughCount; b++) {
        const bAng = (b / boughCount) * Math.PI * 2 + rand() * 0.48;
        const bSpread = (1.18 + rand() * 0.68) * crownScale;
        const t = b/(boughCount-1);
        const pAttach = pFork.clone().lerp(pMid1,.034+.45*t*t);
        const crook = (.35-.71*phase)*Math.cos(2.3*b);
        const bTopY = forkY + height * (0.30 + rand() * 0.16);

        const pElbow = new THREE.Vector3(
          pAttach.x + Math.cos(bAng + crook) * bSpread * 0.52,
          pAttach.y + (bTopY - pAttach.y) * (.41+.16*phase) + .12,
          pAttach.z + Math.sin(bAng + crook) * bSpread * 0.52
        );
        const pBough = new THREE.Vector3(
          pAttach.x + Math.cos(bAng) * bSpread,
          bTopY,
          pAttach.z + Math.sin(bAng) * bSpread
        );

        trunkBranchGeos.push(
          makeSplineBranchGeo(
            [pAttach, pElbow, pBough],
            rBase * 0.54,
            rBase * 0.28,
            6,
            8,
            .46,
            0.78,
            [0.34, 0.06],
            [0.76, 0.50],
            phase,
            false
          )
        );

        // Lower-crown inner leaf spray softening upper limb junctions naturally
        canopyInstances.push({
          pos: new THREE.Vector3(
            pElbow.x + (rand() - 0.5) * 0.65,
            pElbow.y + 0.35 + rand() * 0.45,
            pElbow.z + (rand() - 0.5) * 0.65
          ),
          rot: new THREE.Euler((rand() - 0.5) * 0.8, rand() * Math.PI * 2, (rand() - 0.5) * 0.8),
          scale: (.94 + rand() * .52) * crownScale,
          meta: [0.65, 0.55, (phase + b * 0.11) % 1.0, kind],
          colorVar: [rand(), rand(), rand()],
        });

        // Level 3: Crooked Secondary & Tertiary Sub-Branches + Multi-Scale Leaf Sprays!
        const subCount = 3;
        for (let s = 0; s < subCount; s++) {
          const sAng = bAng + (s - 1) * 0.62 + (rand() - 0.5) * 0.28;
          const sReach = (0.78 + rand() * 0.62) * crownScale;
          const pSubMid = new THREE.Vector3(
            pBough.x + Math.cos(sAng) * sReach * 0.5,
            bTopY + height * 0.09 + 0.12,
            pBough.z + Math.sin(sAng) * sReach * 0.5
          );
          const pSub = new THREE.Vector3(
            pBough.x + Math.cos(sAng) * sReach,
            bTopY + height * (0.13 + rand() * 0.13),
            pBough.z + Math.sin(sAng) * sReach
          );

          trunkBranchGeos.push(
            makeSplineBranchGeo(
              [pBough, pSubMid, pSub],
              rBase * 0.28,
              rBase * 0.09,
              5,
              5,
              0.70,
              0.97,
              [0.76, 0.50],
              [1.0, 0.96],
              phase,
              false
            )
          );

          // Level 4: Radial & Crossed 3D Serrated Leaf Clusters (outer leafy silhouettes + interior crown volume!)
          const cards = 5;
          for (let c = 0; c < cards; c++) {
            const cPos = new THREE.Vector3(
              pSub.x + (rand() - 0.5) * 1.45 * crownScale,
              pSub.y + (rand() - 0.35) * 1.25 * crownScale,
              pSub.z + (rand() - 0.5) * 1.45 * crownScale
            );
            canopyInstances.push({
              pos: cPos,
              rot: new THREE.Euler(
                c < 2 ? -1.25 + rand() * 0.45 : (rand() - 0.5) * 1.15,
                rand() * Math.PI * 2,
                (rand() - 0.5) * 1.05
              ),
              scale: (.92 + rand() * .66) * crownScale,
              meta: [0.95, 0.88, (phase + c * 0.07) % 1.0, kind],
              colorVar: [rand(), rand(), rand()],
            });
          }

          if (rand() < 0.55) {
            this.treeCrownEmitters.push({ x: pSub.x, y: pSub.y, z: pSub.z, kind });
          }
        }
      }
    };

    // Multi-Tier Arching Umbrella Weeping Willow (垂柳)
    const addWeepingWillow = (wx, wz, baseY, scale = 1.0, leanDirX = 0.0, leanDirZ = 1.0) => {
      if(insideCourt(wx,wz,5*scale))return;
      const phase = rand();
      const p0 = new THREE.Vector3(wx, baseY - 0.05, wz);
      const pMid = new THREE.Vector3(wx + leanDirX * 0.32, baseY + 1.15 * scale, wz + leanDirZ * 0.32);
      const pFork = new THREE.Vector3(wx + leanDirX * 0.62, baseY + 2.25 * scale, wz + leanDirZ * 0.62);

      // Natural rugged dark-brown willow bark (UV 0.45..0.88, no whitewash on lakeside weeping willows!)
      trunkBranchGeos.push(
        makeSplineBranchGeo(
          [p0, pMid, pFork],
          0.24 * scale,
          0.155 * scale,
          7,
          10,
          0.45,
          0.86,
          [0, 0],
          [0.30, 0.08],
          phase,
          true
        )
      );

      // Soft leafy dome cap over the willow's upper arch crown so bough tips blend into lush foliage
      for (let dc = 0; dc < 8; dc++) {
        const da = (dc / 8) * Math.PI * 2;
        willowInstances.push({
          pos: new THREE.Vector3(
            pFork.x + Math.cos(da) * 0.85 * scale,
            pFork.y + (1.75 + rand() * 0.45) * scale,
            pFork.z + Math.sin(da) * 0.85 * scale
          ),
          rotY: da + Math.PI * 0.5,
          scaleX: 1.45 * scale,
          scaleY: 1.55 * scale,
          meta: [0.55, 0.45, (phase + dc * 0.08) % 1.0, 0],
          colorVar: [rand(), rand(), rand()],
        });
      }

      // 8 Gracefully arching umbrella boughs rising high then curving outward & downward!
      const archCount = 8;
      for (let b = 0; b < archCount; b++) {
        const ang = (b / archCount) * Math.PI * 2 + rand() * 0.35;
        const reach = (1.55 + rand() * 0.75) * scale;
        const crestH = (1.65 + rand() * 0.65) * scale;

        const pCrest = new THREE.Vector3(
          pFork.x + Math.cos(ang) * reach * 0.58 + leanDirX * 0.25,
          pFork.y + crestH,
          pFork.z + Math.sin(ang) * reach * 0.58 + leanDirZ * 0.25
        );
        const pTip = new THREE.Vector3(
          pFork.x + Math.cos(ang) * reach + leanDirX * 0.42,
          pFork.y + crestH * 0.72,
          pFork.z + Math.sin(ang) * reach + leanDirZ * 0.42
        );

        trunkBranchGeos.push(
          makeSplineBranchGeo(
            [pFork, pCrest, pTip],
            0.125 * scale,
            0.036 * scale,
            7,
            7,
            0.46,
            0.92,
            [0.30, 0.08],
            [0.86, 0.68],
            phase,
            false
          )
        );

        // Staggered multi-height feathery willow shoot cascades along the umbrella curve!
        const boughCurve = new THREE.CatmullRomCurve3([pFork, pCrest, pTip]);
        for (let w = 0; w < 5; w++) {
          const f = 0.36 + (w / 4) * 0.64;
          const anchor = boughCurve.getPointAt(f);
          anchor.x += (rand() - 0.5) * 0.52 * scale;
          anchor.z += (rand() - 0.5) * 0.52 * scale;

          for (let cross = 0; cross < 2; cross++) {
            willowInstances.push({
              pos: anchor.clone(),
              rotY: ang + cross * (Math.PI * 0.46) + (rand() - 0.5) * 0.32,
              scaleX: (1.25 + rand() * 0.52) * scale,
              scaleY: (2.05 + rand() * 0.88) * scale * (0.85 + 0.25 * Math.sin(f * Math.PI)),
              meta: [0.85, 0.75, (phase + b * 0.09 + w * 0.05) % 1.0, 0],
              colorVar: [rand(), rand(), rand()],
            });
          }
        }
      }
    };

    // Organic Layered Needle-Bough Conifer / Columnar Juniper / Deodar Cedar
    const addLayeredConifer = (cx, cz, maxRadius, treeHeight, baseYOverride = null, whitewashedTrunk = false, columnar = false) => {
      if(insideCourt(cx,cz,maxRadius+.8))return;
      const phase = rand();
      const baseY = baseYOverride !== null ? baseYOverride : 0.98;
      // Whitewash the lower trunks of the island conifers.
      trunkBranchGeos.push(
        makeSplineBranchGeo(
          [
            new THREE.Vector3(cx, baseY - 0.06, cz),
            new THREE.Vector3(cx + (rand() - 0.5) * 0.10, baseY + treeHeight * 0.48, cz),
            new THREE.Vector3(cx, baseY + treeHeight * 0.92, cz),
          ],
          Math.max(.054, Math.min(treeHeight*.035, maxRadius*.078)),
          0.03,
          5,
          7,
          whitewashedTrunk ? 0.02 : 0.45,
          whitewashedTrunk ? 0.44 : 0.95,
          [0, 0],
          [0.45, 0.25],
          phase,
          true
        )
      );

      // Whorls of ascending/spreading evergreen needle-bough plumes!
      const whorls = Math.max(9, Math.round(treeHeight * 2.5));
      const boughPlane = new THREE.PlaneGeometry(1.0, 1.0, 2, 2);
      boughPlane.translate(0, 0.45, 0);
      const bp = boughPlane.attributes.position;
      for (let k = 0; k < bp.count; k++) {
        const py = bp.getY(k);
        bp.setZ(k, -0.14 * py * py);
      }
      boughPlane.computeVertexNormals();

      const startSkirtH = whitewashedTrunk ? .74 : Math.min(.31,treeHeight*.069);
      for (let w = 0; w < whorls; w++) {
        const hf = w / (whorls - 1);
        const y = baseY + startSkirtH + hf * (treeHeight - startSkirtH - 0.25);
        // Columnar Juniper (龙柏 — Photo 1 & 4) has fuller flame/spindle waist vs pyramidal Cedar!
        const profile = columnar
          ? Math.sin(Math.pow(hf, 1.04) * Math.PI * .74 + .74)
          : Math.pow(1.0 - hf * 0.84, 0.78);
        const whorlRadius = maxRadius * Math.max(0.18, profile) * (.77 + .39 * rand());
        const plumesInWhorl = Math.max(4, Math.round(7 - hf * 3));

        for (let p = 0; p < plumesInWhorl; p++) {
          const ang = (p / plumesInWhorl) * Math.PI * 2 + w * 1.15 + (rand() - 0.5) * 0.3;
          const g = boughPlane.clone();
          const pScale = whorlRadius * (1.05 + rand() * 0.22);
          g.scale(pScale * 1.12, pScale * 1.15, pScale);
          const pitchOut = columnar ? (0.28 + (1.0 - hf) * 0.38) : (0.42 + (1.0 - hf) * 0.58);
          g.rotateX(pitchOut);
          g.rotateY(ang);
          g.translate(cx, y, cz);
          coniferBoughGeos.push(g);
        }
      }
    };

    // Keep the open left bank visible between groups of whitewashed planes.
    // Background plantings. The avenue has its own two roadside rows below.
    const planes = [
      [34,168],[70,132],[71,103],[75,81],[98,70],[131,63],[145,39],
      [163,20],[207,25],[237,45],[258,60],[281,82],[304,96],[325,92],
      [129,-14],[206,-29],[248,-17],
      [297,13],[332,31],[356,66],[466,109],[502,131],[533,152],
      [591,120],[612,149],[640,117],[669,93],[698,68],[727,43],
      [28,287],[66,325],[114,382],[214,446],[250,452],
      [573,102],[626,96],[657,128],[694,65],[727,135],[710,241],[700,320],
      [626,43],[744,278],[704,4],
      [140,-48],[292,-52],
    ];
    planes.forEach(([u, v], i) => {
      const [x, z] = fromPhoto(u, v);
      if (avenueDistance(x,z)<6) return;
      addDeciduousTree(x,z,.96,7.1+Math.cos(i*2.1),1.08+.13*Math.sin(i*3.8));
    });
    this._addAvenueGroundCover();
    for(const [side,row] of AVENUE_ROWS_3D.entries()){
      row.forEach(([x,z],i)=>{
        const phase=i*2.7+side*1.8;
        addDeciduousTree(x,z,.96,6.85+Math.cos(phase)*.58,1.04+.09*Math.sin(phase*1.43),-1);
      });
    }
    for (const [u, v, kind] of [[308,46,1],[404,47,1],[229,418,2]]) {
      addDeciduousTree(...fromPhoto(u, v), 0.96, 4.8, 0.88, kind);
    }
    for (const [u, v, scale, dx, dz] of [
      [331,96,0.94,0.15,0.55], [396,115,0.82,-0.1,0.5], [252,48,0.88,-0.2,0.6],
      [60,142,0.88,0.55,0.15],
    ]) addWeepingWillow(...fromPhoto(u, v), 0.96, scale, dx, dz);

    // Upper crowns over the end of the bridge, leaving the arches
    // readable from the water-level view in the winter photographs.
    for (const [u, v] of [[77,98],[74,121],[72,140]]) {
      const [x, z] = fromPhoto(u, v);
      for (let i = 0; i < 24; i++) {
        const a = i * 2.4, r = 2.15 * Math.sqrt(i / 24);
        canopyInstances.push({
          pos: new THREE.Vector3(x + Math.cos(a) * r, 7.25 - 0.1 * r * r + 0.4 * rand(), z + Math.sin(a) * r),
          rot: new THREE.Euler(-1.25, a, rand()), scale: 1.3 + 0.4 * rand(),
          meta: [0.95, 0.88, rand(), 0], colorVar: [rand(), rand(), rand()],
        });
      }
    }

    // Low overhanging crowns obscure part of the upper bay in summer.
    // Anchor them on the islet and the bank, leaving open water beneath.
    for (const [u, v, h, scale] of [
      [170,96,3.25,1.05],[191,94,3.6,1.08],[211,91,3.9,1.05],[233,87,3.2,0.94],
      [302,116,4.2,0.86],[318,122,4.8,0.81],
    ]) {
      const [x, z] = fromPhoto(u, v);
      const [rootX, rootZ] = u > 270 ? fromPhoto(u, 105) : fromPhoto(202, 93);
      trunkBranchGeos.push(makeSplineBranchGeo([
        new THREE.Vector3(rootX, 0.72, rootZ),
        new THREE.Vector3((rootX + x) / 2, h * 0.74, (rootZ + z) / 2),
        new THREE.Vector3(x, h, z),
      ], 0.12, 0.04, 5, 6, 0.45, 0.94, [0, 0], [0.35, 0.26], 0.2, false));
      for (let i = 0; i < 36; i++) {
        const angle = i * 2.4;
        const r = Math.sqrt((i + 0.5) / 36);
        canopyInstances.push({
          pos: new THREE.Vector3(x + Math.cos(angle) * r * 3 * scale,
            h - r * r + rand() * 0.6, z + Math.sin(angle) * r * 2.15 * scale),
          rot: new THREE.Euler(-0.7 - rand(), rand() * 6.28, angle),
          scale: (1.04 + rand() * 0.62) * scale,
          meta: [0.41, 0.32, rand(), 0], colorVar: [rand(), rand(), rand()],
        });
      }
    }

    // Keep the conifer row behind the far sideline in court coordinates.
    for(let i=-5;i<=5;i++) {
      addLayeredConifer(...courtPoint(i*4.6,-COURT_3D.width/2-5.4),2.75,9.1+1.4*Math.cos(i));
    }

    for (let i = 0; i < 7; i++) {
      addLayeredConifer(...fromPhoto(422 + i * 16, 29 + i * 17), 1.1, 5.4 + Math.sin(i) * 0.45, null, false, true);
    }
    for (let i = 0; i < 4; i++) {
      addLayeredConifer(...fromPhoto(594 + 26 * i, -50 + 26 * i), 3.1, 11.3, null, false, false);
    }
    // Sparse trees, low shrubs and exposed sunlit grass on the raised island.
    for (const [u, v, r, h] of [
      [141,228,1.13,6.5], [191,247,1.00,5.6], [226,275,1.08,6.2], [266,285,0.9,4.5],
      [146,269,1.15,1.8], [182,239,0.82,1.35], [248,310,0.91,1.25], [286,322,1.05,1.4],
    ]) {
      const [x, z] = fromPhoto(u, v);
      addLayeredConifer(x, z, r, h, this._islandY(x, z), h > 3, true);
    }
    for (const [u, v, height, sc] of [[119,238,5.6,0.85],[259,272,5.4,0.71],[311,317,4.7,0.62]]) {
      const [x, z] = fromPhoto(u, v);
      addDeciduousTree(x, z, this._islandY(x, z), height, sc);
    }

    // Understory on the far side of the walk and beyond the bend.
    // Gaps between the front trunks keep the street visible.
    for (let i = 0; i < 10; i++) {
      addDeciduousTree(...fromPhoto(790, 173 + 36 * i), 0.96, 6.8 + 1.4 * Math.cos(i * 2.4), 1.52, 0, false);
    }

    // Merged 4-Level Spline Trunks & Branches
    // The far tree line closes the gaps beyond campus without altering the shoreline.
    for(let k=0;k<112;k++) {
      const az=k*2.399963, radius=51+rand()*19;
      const x=6+radius*Math.cos(az), z=6+radius*Math.sin(az), h=5.1+rand()*6.4;
      if(insideCourt(x,z,9) || avenueDistance(x,z)<10)continue;
      const foot=new THREE.Vector3(x,.87,z), top=new THREE.Vector3(x+rand()-.5,h,z+rand()-.5);
      trunkBranchGeos.push(makeSplineBranchGeo([foot,foot.clone().lerp(top,.54),top],
        .19,.045,4,5,.45,.94,[0,0],[.38,.1],rand(),false));
      for(let j=0;j<9;j++){
        const a=j*2.4, r=Math.sqrt(j)*.86;
        canopyInstances.push({pos:new THREE.Vector3(x+r*Math.cos(a),h+1.3-.57*j+rand(),z+r*Math.sin(a)),
          rot:new THREE.Euler(rand()-.58,rand()*6.28,rand()-.5),scale:2.78+rand()*1.22,
          meta:[.21,.17,rand(),0],colorVar:[rand(),rand()*.67,rand()]});
      }
    }
    const barkMesh = new THREE.Mesh(mergeGeometriesSimple(trunkBranchGeos), this.barkMat);
    barkMesh.castShadow = true;
    barkMesh.receiveShadow = true;
    this.foliageGroup.add(barkMesh);

    // Layered Conifer Needle Boughs with alphaTest dappled shadow casting!
    if (coniferBoughGeos.length) {
      const coniferMesh = new THREE.Mesh(mergeGeometriesSimple(coniferBoughGeos), this.mats.evergreenShrub);
      coniferMesh.castShadow = true;
      coniferMesh.receiveShadow = true;
      coniferMesh.customDepthMaterial = createCanopyShadowDepthMaterial(coniferTex);
      this.foliageGroup.add(coniferMesh);
    }

    // Deciduous Canopy InstancedMesh + Dappled Foliage Shadow Map (`customDepthMaterial`)!
    const cardGeo = new THREE.PlaneGeometry(1.90, 1.90, 3, 3);
    const cPos = cardGeo.attributes.position;
    for (let i = 0; i < cPos.count; i++) {
      const x = cPos.getX(i), y = cPos.getY(i);
      cPos.setZ(i, 0.28 * (1.0 - (x * x + y * y) * 0.48));
    }
    cardGeo.computeVertexNormals();

    const canopyMesh = new THREE.InstancedMesh(cardGeo, this.canopyMat, canopyInstances.length);
    canopyMesh.castShadow = true;
    canopyMesh.customDepthMaterial = createCanopyShadowDepthMaterial(leafPBR.map);

    const metaArr = new Float32Array(canopyInstances.length * 4);
    const colVarArr = new Float32Array(canopyInstances.length * 3);
    const dummy = new THREE.Object3D();

    canopyInstances.forEach((inst, idx) => {
      dummy.position.copy(inst.pos);
      dummy.rotation.copy(inst.rot);
      dummy.scale.setScalar(inst.scale);
      dummy.updateMatrix();
      canopyMesh.setMatrixAt(idx, dummy.matrix);
      metaArr.set(inst.meta, idx * 4);
      colVarArr.set(inst.colorVar, idx * 3);
    });
    cardGeo.setAttribute("aTreeMeta", new THREE.InstancedBufferAttribute(metaArr, 4));
    cardGeo.setAttribute("aColorVar", new THREE.InstancedBufferAttribute(colVarArr, 3));
    canopyMesh.instanceMatrix.needsUpdate = true;
    this.foliageGroup.add(canopyMesh);

    // Weeping Willow Shoots InstancedMesh + Dappled Willow Shadow Map!
    const willowGeo = new THREE.PlaneGeometry(1.0, 1.0, 2, 6);
    willowGeo.translate(0, -0.5, 0);
    const willowMesh = new THREE.InstancedMesh(willowGeo, this.willowMat, willowInstances.length);
    willowMesh.castShadow = true;
    willowMesh.customDepthMaterial = createCanopyShadowDepthMaterial(willowPBR.map);

    const wMetaArr = new Float32Array(willowInstances.length * 4);
    const wColArr = new Float32Array(willowInstances.length * 3);
    willowInstances.forEach((inst, idx) => {
      dummy.position.copy(inst.pos);
      dummy.rotation.set(0, inst.rotY, 0);
      dummy.scale.set(inst.scaleX, inst.scaleY, 1.0);
      dummy.updateMatrix();
      willowMesh.setMatrixAt(idx, dummy.matrix);
      wMetaArr.set(inst.meta, idx * 4);
      wColArr.set(inst.colorVar, idx * 3);
    });
    willowGeo.setAttribute("aTreeMeta", new THREE.InstancedBufferAttribute(wMetaArr, 4));
    willowGeo.setAttribute("aColorVar", new THREE.InstancedBufferAttribute(wColArr, 3));
    willowMesh.instanceMatrix.needsUpdate = true;
    this.foliageGroup.add(willowMesh);
  }

  update({ dt, time, waves, seasonWeights, timePhase, effect, windDir, windStrength, lanternOn }) {
    const u = this.sharedUniforms;
    u.uTime.value = time;

    const wSpr = seasonWeights.spring || 0;
    const wSum = seasonWeights.summer || 0;
    const wAut = seasonWeights.autumn || 0;
    const wWin = seasonWeights.winter || 0;
    u.uSeasonSpring.value = wSpr;
    u.uSeasonSummer.value = wSum;
    u.uSeasonAutumn.value = wAut;
    u.uSeasonWinter.value = wWin;

    const targetSnow = Math.max(wWin * 0.92, effect === "snow" ? 0.88 : 0.0);
    u.uWinterSnow.value = dt >= 1.0 ? targetSnow : u.uWinterSnow.value + (targetSnow - u.uWinterSnow.value) * Math.min(1, dt * 2.5);

    const targetWet = effect === "rain" ? 0.95 : effect === "drizzle" ? 0.58 : 0.0;
    u.uWetness.value = dt >= 1.0 ? targetWet : u.uWetness.value + (targetWet - u.uWetness.value) * Math.min(1, dt * 2.5);

    if (windDir) u.uWindDir.value.copy(windDir);
    u.uWindStrength.value = windStrength;

    // Seasonal Mie water volume scattering tint & clarity (cooler clear slate in Winter, lush emerald-jade in Summer!)
    const sunUp = Math.max(0.18, 1.0 - timePhase.nightFactor * 0.82);
    const scatterBase = new THREE.Color(0x143330)
      .lerp(new THREE.Color(0x203b2a), wSum * 0.7)
      .lerp(new THREE.Color(0x163129), wAut * 0.5)
      .lerp(new THREE.Color(0x122634), wWin * 0.8);
    scatterBase.multiplyScalar(sunUp);
    u.uWaterScatterColor.value.copy(scatterBase);
    u.uWaterTurbidity.value = 0.32 - 0.04 * wWin + (effect === "rain" ? 0.16 : 0.0);

    const lawnCol = new THREE.Color(0x82a756)
      .lerp(new THREE.Color(0x7c9f55), wSum)
      .lerp(new THREE.Color(0xb99a54), wAut * 0.78)
      .lerp(new THREE.Color(0x9f9a81), wWin * 0.75);
    this.lawnMat.color.copy(lawnCol);
    this.groundCover.visible=wWin<.68;
    this.groundCover.material.color.setHex(0xffffff).lerp(new THREE.Color(0xcf924d),wAut);

    const lotusPresence = Math.max(0, Math.min(1, wSum * 1.05 + wSpr * 0.28 + wAut * 0.18 - wWin * 1.2));
    this.lotus.update(time, windStrength, lotusPresence, wAut, waves);

    u.uSunDir.value.copy(timePhase.sunDir);
    u.uSunColor.value.copy(timePhase.sunColor);
    u.uAmbientColor.value.copy(timePhase.ambientColor);
    u.uFogColor.value.copy(timePhase.fogColor);
    u.uFogDensity.value = timePhase.fogDensity;

    u.uCausticStrength.value = timePhase.causticStrength;

    this.skyMat.uniforms.uTopColor.value.copy(timePhase.skyTop);
    this.skyMat.uniforms.uHorizonColor.value.copy(timePhase.skyHorizon);
    this.skyMat.uniforms.uGroundColor.value.copy(timePhase.groundBounce);
    this.skyMat.uniforms.uSunIntensity.value = timePhase.sunIntensity;
    this.skyMat.uniforms.uCloudiness.value = timePhase.cloudiness;

    this.sunLight.target.position.set(9, 0, 7);
    this.sunLight.target.updateMatrixWorld();
    this.sunLight.position.copy(timePhase.sunDir).multiplyScalar(75).add(this.sunLight.target.position);
    this.sunLight.color.copy(timePhase.sunColor);
    this.sunLight.intensity = timePhase.sunIntensity;
    this.sunLight.visible = timePhase.sunIntensity > 0;

    this.hemiLight.color.copy(timePhase.skyTop);
    this.hemiLight.groundColor.copy(timePhase.groundBounce);
    this.hemiLight.intensity = timePhase.hemiIntensity * .72;

    const targetLantern = lanternOn ? 1.0 : 0.0;
    this.pavilionLight.intensity += (targetLantern * 4.2 - this.pavilionLight.intensity) * Math.min(1, dt * 5.0);
    this.pavilionLanternMat.emissiveIntensity = 0.14 + this.pavilionLight.intensity * 0.65;

    const nightGlow = timePhase.nightFactor;
    this.streetLampBulbs.forEach((m) => {
      m.emissiveIntensity = 0.10 + nightGlow * 2.2;
    });
    this.buildingWindowMats.forEach((m) => {
      m.emissive.setRGB(0.95 * nightGlow * 0.35, 0.74 * nightGlow * 0.35, 0.40 * nightGlow * 0.35);
    });
  }
}
