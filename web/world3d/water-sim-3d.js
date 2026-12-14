// ============================================================================
// GPU SHALLOW-WATER 2D WAVE PDE + PLANAR MIRROR REFLECTION + SNELL REFRACTION
// Solves d2h/dt2 = c^2 * Laplacian(h) - gamma * dh/dt on a 512x512 Ping-Pong FBO
// with physical Neumann reflection boundaries around all 42 submerged concrete
// pillars, pavilion terrace, 3-arch bridge piers, and curved stone embankments.
// ============================================================================

import * as THREE from "../vendor/three.module.min.js";
import {
  WATER_DOMAIN,
  STEPPING_STONES_3D,
  isBridgePier,
  worldToWaterUV,
  signedDistToShore,
  lakeBedDepthAt,
} from "./lake-layout-3d.js";

const SIM_RES = 512;
const MAX_IMPULSES = 24;
const MAX_RINGS = 10;
const STEP = 1 / 60;

// Bound the catch-up cost after minimizing the desktop. A resting or
// high refresh display can skip the simulation without losing impulses.
export function waveClock(remainder, dt) {
  const t = remainder + Math.min(0.1, Math.max(0, dt));
  const steps = Math.floor((t + 1e-9) / STEP);
  return { steps, remainder: Math.max(0, t - steps * STEP) };
}

function buildObstacleDataTexture() {
  const data = new Uint8Array(SIM_RES * SIM_RES * 4);

  for (let j = 0; j < SIM_RES; j++) {
    const v = (j + 0.5) / SIM_RES;
    const z = WATER_DOMAIN.minZ + v * WATER_DOMAIN.depth;
    for (let i = 0; i < SIM_RES; i++) {
      const u = (i + 0.5) / SIM_RES;
      const x = WATER_DOMAIN.minX + u * WATER_DOMAIN.width;

      const sd = signedDistToShore(x, z);
      let open = sd > 0.04 ? 1.0 : 0.0;

      if (open > 0.5) {
        // Check 42 submerged concrete stepping-stone pillars
        for (let k = 0; k < STEPPING_STONES_3D.length; k++) {
          const st = STEPPING_STONES_3D[k];
          const d = Math.hypot(x - st.x, z - st.z);
          if (d <= st.pillarRadius + 0.06) {
            open = 0.0;
            break;
          }
        }
      }

      if (open > 0.5 && isBridgePier(x, z)) {
        open = 0.0;
      }

      const depth = open > 0.5 ? Math.max(0.05, -lakeBedDepthAt(x, z, sd)) : 0.0;
      const depthNorm = Math.min(1.0, depth / 1.55);
      const shoreProx = Math.max(0.0, Math.min(1.0, sd / 2.8));

      const idx = (j * SIM_RES + i) * 4;
      data[idx]     = Math.round(open * 255);      // R: 1 = navigable water, 0 = solid obstacle
      data[idx + 1] = Math.round(depthNorm * 255); // G: normalized depth (0..1.55m)
      data[idx + 2] = Math.round(shoreProx * 255); // B: distance from shore (0..2.8m)
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, SIM_RES, SIM_RES, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

const SIM_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const SIM_STEP_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;

  uniform sampler2D uPrevState;
  uniform sampler2D uObstacles;
  uniform vec2 uTexel;
  uniform float uTime;
  uniform float uDamping;
  uniform float uWaveSpeed2;
  uniform vec2 uWindDir;
  uniform float uWindStrength;
  uniform int uImpulseCount;
  uniform vec4 uImpulses[${MAX_IMPULSES}];

  float sampleH(vec2 uv, float centerH) {
    float obs = texture2D(uObstacles, uv).r;
    // Neumann zero-flux reflection boundary on pillars & stone embankment walls
    return obs > 0.5 ? texture2D(uPrevState, uv).r : centerH;
  }

  void main() {
    vec4 obsData = texture2D(uObstacles, vUv);
    if (obsData.r < 0.5) {
      gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
      return;
    }

    vec4 st = texture2D(uPrevState, vUv);
    float h = st.r;
    float hPrev = st.g;

    // 9-point isotropic discrete Laplacian so circular waves stay genuinely circular
    float hE  = sampleH(vUv + vec2( uTexel.x, 0.0), h);
    float hW  = sampleH(vUv + vec2(-uTexel.x, 0.0), h);
    float hN  = sampleH(vUv + vec2(0.0,  uTexel.y), h);
    float hS  = sampleH(vUv + vec2(0.0, -uTexel.y), h);
    float hNE = sampleH(vUv + vec2( uTexel.x,  uTexel.y), h);
    float hNW = sampleH(vUv + vec2(-uTexel.x,  uTexel.y), h);
    float hSE = sampleH(vUv + vec2( uTexel.x, -uTexel.y), h);
    float hSW = sampleH(vUv + vec2(-uTexel.x, -uTexel.y), h);

    // Rectangular texels need separate physical spacings for the two axes.
    const float ratio = ${(WATER_DOMAIN.depth / WATER_DOMAIN.width).toFixed(7)};
    float lap = (hE + hW - 2.0*h) * (0.30*ratio*ratio - 0.06)
              + (hN + hS - 2.0*h) * 0.24
              + (hNE + hNW + hSE + hSW - 4.0*h) * 0.03;
    float c2 = uWaveSpeed2 * mix(0.68, 1.0, obsData.g);
    float vel = (h - hPrev) * uDamping;
    float hNext = h * 0.9996 + vel + c2 * lap;

    // Batched physical impulses (fish wakes, pellets, falling leaves, pointer)
    for (int i = 0; i < ${MAX_IMPULSES}; i++) {
      if (i >= uImpulseCount) break;
      vec4 imp = uImpulses[i];
      float d = length((vUv - imp.xy) * vec2(${WATER_DOMAIN.width.toFixed(1)}, ${WATER_DOMAIN.depth.toFixed(1)}));
      if (d < imp.z) {
        float x = d / max(imp.z, 1e-4);
        // Smooth zero-mean Mexican-hat / Gaussian displacement packet for natural wave rings
        float bell = exp(-x*x*5.0) * (1.0-5.0*x*x);
        hNext += imp.w * bell;
      }
    }

    // Fine wind-driven lake chop across open water (pond-scale wavelengths, never huge ocean swells!)
    if (uWindStrength > 0.05) {
      float fetch = smoothstep(0.08, 0.72, obsData.b);
      vec2 wp = vUv * vec2(${WATER_DOMAIN.width.toFixed(1)}, ${WATER_DOMAIN.depth.toFixed(1)});
      float along = dot(wp, uWindDir);
      float across = dot(wp, vec2(-uWindDir.y, uWindDir.x));
      float chop = sin(along * 4.8 - uTime * (4.2 + uWindStrength * 2.4) + sin(across * 2.2 + uTime * 1.1) * 1.3)
                 * cos(across * 3.4 - uTime * 1.5);
      hNext += chop * 0.00015 * min(uWindStrength, 1.8) * fetch;
    }

    // Soft outer sponge border to prevent domain-box artifacts
    float edge = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
    hNext *= smoothstep(0.0, 0.03, edge);
    hNext = clamp(hNext, -0.16, 0.16);

    gl_FragColor = vec4(hNext, h, 0.0, 1.0);
  }
`;

const WATER_SURFACE_VERT = /* glsl */ `
  uniform sampler2D uHeightMap;
  uniform sampler2D uObstacles;
  uniform vec4 uDomain; // minX, minZ, width, depth

  varying vec2 vSimUv;
  varying vec3 vWorldPos;
  varying vec4 vClipPos;
  varying vec4 vMirrorClip;
  uniform mat4 uMirrorMatrix;

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vec2 simUv = vec2(
      (wp.x - uDomain.x) / uDomain.z,
      (wp.z - uDomain.y) / uDomain.w
    );
    vSimUv = simUv;

    float obs = texture2D(uObstacles, simUv).r;
    float h = texture2D(uHeightMap, simUv).r * obs;
    vec4 flatWp = vec4(wp.x, 0.0, wp.z, 1.0);
    wp.y += clamp(h * 0.72, -0.025, 0.012);

    vWorldPos = wp.xyz;
    vMirrorClip = uMirrorMatrix * flatWp;
    vClipPos = projectionMatrix * viewMatrix * wp;
    gl_Position = vClipPos;
  }
`;

const WATER_SURFACE_FRAG = /* glsl */ `
  precision highp float;

  uniform sampler2D uHeightMap;
  uniform sampler2D uObstacles;
  uniform sampler2D uReflectTex;
  uniform sampler2D uRefractTex;
  uniform sampler2D uRainSlope;
  uniform bool uRaining;

  uniform vec2 uTexel;
  uniform float uTime;
  uniform vec4 uDomain;
  uniform vec3 uCameraPos;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uSkyTopColor;
  uniform vec3 uSkyHorizonColor;
  uniform vec3 uAbsorption;
  uniform vec3 uDeepTint;
  uniform vec2 uWindDir;
  uniform float uWindStrength;
  uniform float uWinterIce;
  uniform float uNightFactor;

  varying vec2 vSimUv;
  varying vec3 vWorldPos;
  varying vec4 vClipPos;
  varying vec4 vMirrorClip;

  uniform vec4 uSwans[2]; // xz centre, xz forward
  uniform vec2 uSwim;
  // Compact bow wave and trailing V. Return surface slopes and local occlusion
  // so the existing refraction/reflection passes light the moving disturbance.
  vec3 swanWake(vec2 point,float footprint) {
    vec3 result=vec3(0.);
    for(int i=0;i<2;i++){
      float speed=uSwim[i];
      if(speed<=0.)continue;
      vec2 delta=point-uSwans[i].xy;
      if(dot(delta,delta)>8.)continue;
      vec2 f=uSwans[i].zw, s=vec2(f.y,-f.x);
      float aft=-dot(delta,f);
      float across=dot(delta,s);
      float rho=length(vec2(aft*1.94,across*3.6));
      float contact=smoothstep(0.,.35,speed);
      result.z+=contact*.41*(1.-smoothstep(.64,1.93,rho));
      float bow=(rho-1.03)*.34;
      float edge=sin(31.*bow)*exp(-abs(bow)*8.);
      result.xy+=contact*delta/max(.08,length(delta))*edge*.071;
      float trail=max(0.,aft);
      float side=across-.12*trail*trail;
      float d=abs(side)-.204-.30*trail;
      float fading=smoothstep(-.21,.36,aft)*(1.-smoothstep(.45,2.5,trail));
      float wave=cos(31.*d+.68*sin(uTime*2.8-6.*trail))*exp(-abs(d)*6.);
      result.xy+=(s*sign(side)+f*.30)*wave*.085*fading*sqrt(speed);
    }
    result.xy*=1.-smoothstep(.064,.16,footprint);
    return result;
  }

  uniform int uRingCount;
  uniform vec4 uRings[${MAX_RINGS}];

  // Radial gravity-capillary packets carry the short wavelengths below
  // the solver grid size. Their crests trail the propagating leading edge.
  vec3 impactGradient(vec2 p, float footprint) {
    vec3 gradient=vec3(0.0);
    for(int i=0;i<${MAX_RINGS};i++){
      if(i>=uRingCount) break;
      vec4 event=uRings[i];
      vec2 delta=p-event.xy;
      float d=length(delta), age=event.z;
      float front=d-1.46*age;
      if(front>.4 || front< -1.65) continue;
      float envelope=exp(-front*front/(.069+age*.174)-1.03*age);
      float phase=front*(28.-6.5*front)+age*6.5;
      float weight=envelope*event.w*smoothstep(0.,.055,age)
                  *(1.-smoothstep(.041,.175,footprint))*smoothstep(.018,.13,d);
      gradient.xy+=delta/max(.01,d)*sin(phase)*weight;
      // Signed curvature concentrates skylight on the leading side of each crest.
      gradient.z+=cos(phase)*weight;
    }
    return gradient;
  }

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  vec2 windGradient(vec2 p, float wind, float footprint) {
    // Intersect wave trains at different angles with localized gusts.
    vec2 crossWind=vec2(-uWindDir.y,uWindDir.x);
    float t=uTime*(.74+.34*wind);
    vec2 q=vec2(dot(p,uWindDir),dot(p,crossWind));
    vec2 warp=vec2(noise2(q*.74-t*.24),noise2(q*.91+vec2(2.7,t*.32)))-.5;
    q+=warp*.42;
    float gust=.36+.92*noise2(q*.3-vec2(t*.36,0.0));
    float a=q.x*6.5+q.y*1.8-t*3.1;
    float b=q.x*13.8-q.y*5.4-t*5.2+1.7*warp.y;
    float c=q.x*27.0+q.y*17.1-t*8.4+sin(b)*.57;
    float d=q.x*47.0-q.y*21.1-t*11.8;
    vec2 slopes=vec2(.65,.18)*cos(a)+vec2(.44,-.19)*cos(b);
    slopes+=(vec2(.38,.24)*cos(c)+vec2(.19,-.1)*cos(d))*(1.0-smoothstep(.035,.15,footprint));
    return (uWindDir*slopes.x+crossWind*slopes.y)*gust*(.011+.014*wind);
  }

  void main() {
    vec4 obs = texture2D(uObstacles, vSimUv);
    // Clip water cleanly outside the curved stone embankment & pavilion terrace
    if (obs.r < 0.15) discard;

    // 1. Finite-difference wave height gradient from 512x512 PDE solver
    float hR = texture2D(uHeightMap, vSimUv + vec2( uTexel.x, 0.0)).r;
    float hL = texture2D(uHeightMap, vSimUv + vec2(-uTexel.x, 0.0)).r;
    float hU = texture2D(uHeightMap, vSimUv + vec2(0.0,  uTexel.y)).r;
    float hD = texture2D(uHeightMap, vSimUv + vec2(0.0, -uTexel.y)).r;

    vec2 pdeGrad = vec2(hR - hL, hU - hD) / (2.0 * uTexel * uDomain.zw);
    float shelter = smoothstep(0.0, 0.45, obs.b);
    float footprint=max(length(dFdx(vWorldPos.xz)),length(dFdy(vWorldPos.xz)));
    vec2 capGrad=windGradient(vWorldPos.xz, min(1.8,uWindStrength), footprint);
    vec3 ripples=impactGradient(vWorldPos.xz,footprint);
    vec3 wake=swanWake(vWorldPos.xz,footprint);
    vec2 totalGrad = (pdeGrad*.85 + capGrad + ripples.xy + wake.xy)*(.32+.68*shelter);
    vec2 screenUv = (vClipPos.xy / vClipPos.w) * 0.5 + 0.5;
    vec2 rainGrad=vec2(0.);
    if(uRaining){
      vec4 slope=texture2D(uRainSlope,screenUv);
      vec2 rain=(slope.xy-slope.zw)/3.;
      rainGrad=rain*smoothstep(.0,.10,obs.b)*(1.-uWinterIce*.55);
      totalGrad+=rainGrad;
    }

    vec3 N = normalize(vec3(-totalGrad.x, 1.0, -totalGrad.y));
    vec3 V = normalize(uCameraPos - vWorldPos);
    float NdotV = max(dot(N, V), 0.02);

    // 2. Underwater Snell's Law Refraction (per-object depth scattering already physically
    //    computed at exact submerged Y in lakebed/pillar/fish shaders, plus viewing-angle surface path!)
    float waterDepth = mix(0.25, 1.50, obs.g);
    vec2 screenSlope = (viewMatrix * vec4(N.x,0.0,N.z,0.0)).xy;
    vec2 refractOffset = screenSlope * (.081 * clamp(waterDepth,.15,1.25));
    refractOffset *= smoothstep(0.,.28,obs.b);
    vec2 refractUv = clamp(screenUv - refractOffset, vec2(0.002), vec2(0.998));

    vec3 bedSample = texture2D(uRefractTex, refractUv).rgb;
    float slantPath = .36 * waterDepth * (1.05 - NdotV);
    vec3 transmittance = exp(-uAbsorption * slantPath);
    vec3 underwaterCol = bedSample * transmittance + uDeepTint * (1.0 - transmittance);

    // 3. Real-Time Planar Mirror Reflection of Pavilion, 42 Stones, Bridge & Swaying Trees
    vec2 mirrorUv = (vMirrorClip.xy / max(vMirrorClip.w, 1e-4)) * 0.5 + 0.5;
    vec2 reflectDistort = vec2(screenSlope.x,-screenSlope.y)*(.23-.08*NdotV);
    vec2 reflectUv = clamp(mirrorUv + reflectDistort, vec2(0.003), vec2(0.997));
    vec3 reflectCol = texture2D(uReflectTex, reflectUv).rgb;

    // Sky fallback blend near grazing horizon
    vec3 R = reflect(-V, N);
    vec3 skyFallback = mix(uSkyHorizonColor, uSkyTopColor, clamp(R.y * 1.6, 0.0, 1.0));
    vec2 border = min(mirrorUv, 1.0-mirrorUv);
    float validMirror = smoothstep(0.0,.018,min(border.x,border.y));
    reflectCol = mix(skyFallback, reflectCol, validMirror);
    // Water IOR 1.333. Sky light is strongest near the opposite bank.
    float fresnel = .0204 + .93*pow(1.0-clamp(NdotV,0.0,1.0),5.0);
    fresnel *= mix(.90,1.0,shelter);
    // Low grazing angles pick up the sky from unresolved facets.
    fresnel += .085 * (1.-fresnel) * (1.-smoothstep(.18,.60,NdotV));

    float focus=clamp(ripples.z+.77*dot(wake.xy,V.xz),-.11,.11)*shelter;
    underwaterCol*=1.-wake.z;
    fresnel+=wake.z*.21*(1.-fresnel);
    vec3 waterCol = mix(underwaterCol*(1.+focus*1.85), reflectCol, fresnel);
    waterCol += uSkyHorizonColor*max(0.,focus)*(.46+.36*(1.-NdotV));

    // Small facets reflect different parts of the cloud deck. The side
    // facing the viewer darkens as the opposite slope catches the sky.
    if(uRaining){
      float tilt=dot(rainGrad,V.xz);
      float scatter=dot(rainGrad,rainGrad);
      waterCol *= 1.0+1.65*min(tilt,0.);
      waterCol += (skyFallback*.56+reflectCol*.44)*(max(tilt,0.)*.72+scatter*.44);
    }

    // 5. Crisp GGX Solar / Lunar Specular Glints on wave crests
    vec3 H = normalize(uSunDir + V);
    float NdotH = max(dot(N, H), 0.0);
    float specTight = pow(NdotH, mix(260.0, 95.0, clamp(uWindStrength * 0.5, 0.0, 1.0)));
    float specBroad = pow(NdotH, 28.0) * 0.06;
    waterCol += uSunColor * (specTight * 1.15 + specBroad) * (1.0 - uNightFactor * 0.55);

    float glint = max(0.0, dot(totalGrad, normalize(uSunDir.xz+vec2(.001))));
    waterCol += uSunColor * pow(smoothstep(.024,.092,glint),2.0)*.14*(1.0-uNightFactor);

    // 6. Subtle Winter Translucent Shore-Ice Shelf along shallow coves (matches winter photo!)
    if (uWinterIce > 0.01) {
      float fn = noise2(vWorldPos.xz * 1.35) * 0.55 + noise2(vWorldPos.xz * 4.2) * 0.45;
      float iceEdge = (1.0 - obs.b) * uWinterIce + (fn - 0.45) * 0.28 * uWinterIce;
      float iceMask = smoothstep(0.46, 0.68, iceEdge) * uWinterIce;
      if (iceMask > 0.005) {
        float frostGrain = noise2(vWorldPos.xz * 14.0);
        vec3 iceBase = mix(vec3(0.72, 0.80, 0.86), vec3(0.91, 0.95, 0.98), frostGrain * 0.65 + 0.25);
        iceBase *= mix(uSkyTopColor,uSkyHorizonColor,.45)*.76 + uSunColor*.45;
        waterCol = mix(waterCol, mix(waterCol, iceBase, 0.76), iceMask);
      }
    }

    // 7. Subtle meniscus contact darkening right against stone walls
    float shoreMeniscus = smoothstep(0.0, 0.08, obs.b);
    waterCol *= mix(0.74, 1.0, shoreMeniscus);

    // Output pure linear HDR radiance (ACES Filmic + sRGB handled once in PostFX3D!)
    gl_FragColor = vec4(max(waterCol, vec3(0.0)), 1.0);
  }
`;

export class WaterSim3D {
  constructor(renderer) {
    this.renderer = renderer;
    this.time = 0;
    this.windDir = new THREE.Vector2(0.86, 0.51).normalize();
    this.windStrength = 0.22;

    this.obstacleTex = buildObstacleDataTexture();

    // Check WebGL2 half-float render target capability
    const gl = renderer.getContext();
    const canHalfFloat = !!(
      gl.getExtension("EXT_color_buffer_float") ||
      gl.getExtension("EXT_color_buffer_half_float")
    );
    const rtType = canHalfFloat ? THREE.HalfFloatType : THREE.FloatType;

    const simOpts = {
      type: rtType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    };
    this.rtA = new THREE.WebGLRenderTarget(SIM_RES, SIM_RES, simOpts);
    this.rtB = new THREE.WebGLRenderTarget(SIM_RES, SIM_RES, simOpts);

    // Offscreen HDR HalfFloat planar reflection & underwater refraction targets
    this.reflectRT = new THREE.WebGLRenderTarget(1024, 576, {
      type: rtType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
    });
    this.refractRT = new THREE.WebGLRenderTarget(1024, 576, {
      type: rtType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
    });

    // Fullscreen quad scene for Ping-Pong PDE stepping
    this.simScene = new THREE.Scene();
    this.simCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this.impulseVecs = Array.from({ length: MAX_IMPULSES }, () => new THREE.Vector4(0, 0, 0, 0));
    this.pendingImpulses = [];
    this.rings = [];
    this.remainder = 0;

    this.simMat = new THREE.ShaderMaterial({
      vertexShader: SIM_VERT,
      fragmentShader: SIM_STEP_FRAG,
      uniforms: {
        uPrevState: { value: this.rtA.texture },
        uObstacles: { value: this.obstacleTex },
        uTexel: { value: new THREE.Vector2(1 / SIM_RES, 1 / SIM_RES) },
        uTime: { value: 0 },
        uDamping: { value: 0.965 },
        uWaveSpeed2: { value: 0.27 },
        uWindDir: { value: this.windDir.clone() },
        uWindStrength: { value: this.windStrength },
        uImpulseCount: { value: 0 },
        uImpulses: { value: this.impulseVecs },
      },
      depthTest: false,
      depthWrite: false,
    });

    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.simMat);
    this.simScene.add(quad);

    // Mirror camera & clip plane
    this.mirrorCamera = new THREE.PerspectiveCamera(33, 16 / 9, 0.3, 180);
    this.mirrorMatrix = new THREE.Matrix4();
    this.refractClipPlane = new THREE.Plane(new THREE.Vector3(0,-1,0),.013);
    this.reflectClipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.05);

    // Subdivided 3D water surface mesh covering WATER_DOMAIN
    const waterGeo = new THREE.PlaneGeometry(
      WATER_DOMAIN.width,
      WATER_DOMAIN.depth,
      200,
      168
    );
    waterGeo.rotateX(-Math.PI / 2);
    waterGeo.translate(
      WATER_DOMAIN.minX + WATER_DOMAIN.width * 0.5,
      0.0,
      WATER_DOMAIN.minZ + WATER_DOMAIN.depth * 0.5
    );

    this.surfaceMat = new THREE.ShaderMaterial({
      vertexShader: WATER_SURFACE_VERT,
      fragmentShader: WATER_SURFACE_FRAG,
      uniforms: {
        uHeightMap: { value: this.rtA.texture },
        uObstacles: { value: this.obstacleTex },
        uReflectTex: { value: this.reflectRT.texture },
        uRefractTex: { value: this.refractRT.texture },
        uRainSlope: { value: null },
        uRaining: { value: false },
        uRingCount: { value: 0 },
        uRings: { value: Array.from({length:MAX_RINGS},()=>new THREE.Vector4()) },
        uDomain: {
          value: new THREE.Vector4(
            WATER_DOMAIN.minX,
            WATER_DOMAIN.minZ,
            WATER_DOMAIN.width,
            WATER_DOMAIN.depth
          ),
        },
        uTexel: { value: new THREE.Vector2(1 / SIM_RES, 1 / SIM_RES) },
        uTime: { value: 0 },
        uCameraPos: { value: new THREE.Vector3() },
        uSwans: { value: [new THREE.Vector4(),new THREE.Vector4()] },
        uSwim: { value: new THREE.Vector2() },
        uMirrorMatrix: { value: this.mirrorMatrix },
        uSunDir: { value: new THREE.Vector3(0.45, 0.72, 0.48).normalize() },
        uSunColor: { value: new THREE.Color(0xfff4dc) },
        uSkyTopColor: { value: new THREE.Color(0x6da4d8) },
        uSkyHorizonColor: { value: new THREE.Color(0xd9e6ef) },
        // Crystal-clear natural lake water Beer-Lambert coefficients (red absorbed fastest, jade/aqua preserved)
        uAbsorption: { value: new THREE.Vector3(0.46, 0.21, 0.24) },
        uDeepTint: { value: new THREE.Color(0x163332) },
        uWindDir: { value: this.windDir.clone() },
        uWindStrength: { value: this.windStrength },
        uWinterIce: { value: 0.0 },
        uNightFactor: { value: 0.0 },
      },
    });

    this.mesh = new THREE.Mesh(waterGeo, this.surfaceMat);
    this.mesh.name = "AiqingLakeWaterSurface";
    this.mesh.renderOrder = 5;

    this.clearSimulation();
  }

  clearSimulation() {
    const prevTarget = this.renderer.getRenderTarget();
    const prevClearAlpha = this.renderer.getClearAlpha();
    const prevClearColor = this.renderer.getClearColor(new THREE.Color());
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.setRenderTarget(this.rtA);
    this.renderer.clear(true, false, false);
    this.renderer.setRenderTarget(this.rtB);
    this.renderer.clear(true, false, false);
    this.renderer.setClearColor(prevClearColor, prevClearAlpha);
    this.renderer.setRenderTarget(prevTarget);
  }

  resize(width, height) {
    const rw = Math.max(320, Math.min(1280, Math.round(width * 0.72)));
    const rh = Math.max(180, Math.min(720, Math.round(height * 0.72)));
    this.reflectRT.setSize(rw, rh);
    // Preserve scale and fin detail at normal display resolutions.
    const scale = Math.min(1,1920/width,1200/height);
    this.refractRT.setSize(Math.max(1,Math.round(width*scale)),Math.max(1,Math.round(height*scale)));
  }

  addWorldImpulse(x, z, radiusMeters = 0.45, strength = 0.025) {
    if (this.pendingImpulses.length >= MAX_IMPULSES) return;
    const { u, v } = worldToWaterUV(x, z);
    if (u < 0.01 || u > 0.99 || v < 0.01 || v > 0.99) return;
    this.pendingImpulses.push({ u, v, r: Math.max(.29,radiusMeters), s: strength*.58 });
    if (Math.abs(strength) >= .012) {
      const previous = this.rings.find(r => this.time-r.start<.085 && Math.hypot(x-r.x,z-r.z)<.42);
      const power = Math.sign(strength)*Math.min(.139,Math.abs(strength)*3.91);
      if (previous) {
        if (Math.abs(power)>Math.abs(previous.power)) previous.power=power;
      } else {
        if (this.rings.length===MAX_RINGS) {
          // Preserve a fresh, strong impact during showers and feeding frenzies.
          const energy = r=>Math.abs(r.power)*Math.exp(r.start-this.time);
          let weakest=0;
          for(let i=1;i<this.rings.length;i++) if(energy(this.rings[i])<energy(this.rings[weakest])) weakest=i;
          if (energy(this.rings[weakest])>Math.abs(power)) return;
          this.rings.splice(weakest,1);
        }
        this.rings.push({x,z,start:this.time,power});
      }
    }
  }

  setAtmosphereUniforms({
    windDir,
    windStrength,
    sunDir,
    sunColor,
    skyTop,
    skyHorizon,
    winterWeight = 0,
    nightFactor = 0,
    seasonWeights = null,
  }) {
    if (windDir) {
      this.windDir.copy(windDir).normalize();
      this.simMat.uniforms.uWindDir.value.copy(this.windDir);
      this.surfaceMat.uniforms.uWindDir.value.copy(this.windDir);
    }
    if (Number.isFinite(windStrength)) {
      this.windStrength = windStrength;
      this.simMat.uniforms.uWindStrength.value = windStrength;
      this.surfaceMat.uniforms.uWindStrength.value = windStrength;
    }
    if (sunDir) this.surfaceMat.uniforms.uSunDir.value.copy(sunDir);
    if (sunColor) this.surfaceMat.uniforms.uSunColor.value.copy(sunColor);
    if (skyTop) this.surfaceMat.uniforms.uSkyTopColor.value.copy(skyTop);
    if (skyHorizon) this.surfaceMat.uniforms.uSkyHorizonColor.value.copy(skyHorizon);
    this.surfaceMat.uniforms.uWinterIce.value = winterWeight;
    this.surfaceMat.uniforms.uNightFactor.value = nightFactor;

    if (seasonWeights) {
      // Subtle seasonal water clarity & jade/slate shift (crisper cool blue-slate in winter, lush jade-teal in summer)
      const wSum = seasonWeights.summer || 0;
      const wAut = seasonWeights.autumn || 0;
      const wWin = seasonWeights.winter || 0;
      this.surfaceMat.uniforms.uAbsorption.value.set(
        0.45 - 0.05 * wWin + 0.04 * wAut,
        0.20 + 0.03 * wWin,
        0.25 - 0.06 * wWin + 0.03 * wSum
      );
      const deep = new THREE.Color(0x173534);
      deep.lerp(new THREE.Color(0x162b38), wWin * 0.75);
      deep.lerp(new THREE.Color(0x1a332d), wAut * 0.45);
      this.surfaceMat.uniforms.uDeepTint.value.copy(deep);
    }
  }

  stepSimulation(dt) {
    this.time += dt;
    this.simMat.uniforms.uTime.value = this.time;
    this.surfaceMat.uniforms.uTime.value = this.time;

    // Run 2 sub-steps per frame for fast, silky 60Hz wave travel speed
    while(this.rings.length && this.time-this.rings[0].start>2.75) this.rings.shift();
    const u=this.surfaceMat.uniforms;
    u.uRingCount.value=this.rings.length;
    this.rings.forEach((r,i)=>u.uRings.value[i].set(r.x,r.z,this.time-r.start,r.power));
    const {steps:subSteps,remainder}=waveClock(this.remainder,dt);
    this.remainder=remainder;
    if (!subSteps) return;
    const prevTarget = this.renderer.getRenderTarget();

    for (let s = 0; s < subSteps; s++) {
      if (s === 0) {
        const count = Math.min(MAX_IMPULSES, this.pendingImpulses.length);
        this.simMat.uniforms.uImpulseCount.value = count;
        for (let i = 0; i < count; i++) {
          const imp = this.pendingImpulses[i];
          this.impulseVecs[i].set(imp.u, imp.v, imp.r, imp.s);
        }
        this.pendingImpulses.length = 0;
      } else {
        this.simMat.uniforms.uImpulseCount.value = 0;
      }

      this.simMat.uniforms.uPrevState.value = this.rtA.texture;
      this.renderer.setRenderTarget(this.rtB);
      this.renderer.render(this.simScene, this.simCamera);

      const tmp = this.rtA;
      this.rtA = this.rtB;
      this.rtB = tmp;
    }

    this.renderer.setRenderTarget(prevTarget);
    this.surfaceMat.uniforms.uHeightMap.value = this.rtA.texture;
  }

  renderReflectionAndRefraction(scene, mainCamera, cameraTarget, { skipReflection = false, aboveWaterOnly = null, underwaterHidden = [], rain = null } = {}) {
    const impacts = rain?.renderImpacts(this.renderer,mainCamera,this.refractRT.width,this.refractRT.height);
    this.surfaceMat.uniforms.uRainSlope.value = impacts || null;
    this.surfaceMat.uniforms.uRaining.value = !!impacts;
    this.surfaceMat.uniforms.uCameraPos.value.copy(mainCamera.position);
    const prevVis = this.mesh.visible;
    this.mesh.visible = false;

    const prevTarget = this.renderer.getRenderTarget();
    const prevPlanes = this.renderer.clippingPlanes;
    const prevShadows = this.renderer.shadowMap.autoUpdate;
    this.renderer.shadowMap.autoUpdate = false;

    // 1. Underwater Refraction Pass (renders sculpted pebble lakebed + caustics + submerged pillars + 3D fish)
    const savedHidden = underwaterHidden.map((o) => o.visible);
    for (let i = 0; i < underwaterHidden.length; i++) underwaterHidden[i].visible = false;

    this.renderer.clippingPlanes = [this.refractClipPlane];
    this.renderer.setRenderTarget(this.refractRT);
    this.renderer.clear(true, true, false);
    this.renderer.render(scene, mainCamera);

    for (let i = 0; i < underwaterHidden.length; i++) underwaterHidden[i].visible = savedHidden[i];

    // 2. Planar Mirror Reflection Pass across Y = 0
    if (!skipReflection) {
      // Overscan leaves room for distortion at the window edges.
      this.mirrorCamera.fov = 360 / Math.PI * Math.atan(1.14*Math.tan(mainCamera.fov*Math.PI/360));
      this.mirrorCamera.aspect = mainCamera.aspect;
      this.mirrorCamera.near = mainCamera.near;
      this.mirrorCamera.far = mainCamera.far;
      this.mirrorCamera.position.set(
        mainCamera.position.x,
        -mainCamera.position.y,
        mainCamera.position.z
      );
      this.mirrorCamera.up.set(0, 1, 0);
      this.mirrorCamera.lookAt(cameraTarget.x, -cameraTarget.y, cameraTarget.z);
      this.mirrorCamera.updateMatrixWorld(true);
      this.mirrorCamera.updateProjectionMatrix();

      this.mirrorMatrix.multiplyMatrices(
        this.mirrorCamera.projectionMatrix,
        this.mirrorCamera.matrixWorldInverse
      );

      let savedAbove = null;
      if (aboveWaterOnly) {
        savedAbove = aboveWaterOnly.map((o) => o.visible);
        for (let i = 0; i < aboveWaterOnly.length; i++) aboveWaterOnly[i].visible = false;
      }

      this.renderer.clippingPlanes = [this.reflectClipPlane];
      this.renderer.setRenderTarget(this.reflectRT);
      this.renderer.clear(true, true, false);
      this.renderer.render(scene, this.mirrorCamera);

      if (aboveWaterOnly && savedAbove) {
        for (let i = 0; i < aboveWaterOnly.length; i++) aboveWaterOnly[i].visible = savedAbove[i];
      }
    }

    this.renderer.clippingPlanes = prevPlanes;
    this.renderer.shadowMap.autoUpdate = prevShadows;
    this.renderer.setRenderTarget(prevTarget);
    this.mesh.visible = prevVis;
  }

  get heightTexture() {
    return this.rtA.texture;
  }
}
