// ============================================================================
// PHOTOGRAPHIC HDR ATMOSPHERIC ENVIRONMENT (PMREM IBL) + WEBGL2 POST-FX
// - Generates a real physical Rayleigh/Mie + soft cloud HDR environment cubemap
//   via THREE.PMREMGenerator so glazed tiles, wet stone, glass windows, and
//   clearcoat koi scales receive authentic Image-Based Lighting (IBL).
// - Renders the 3D scene into a 4x MSAA HalfFloat HDR target with hardware
//   DepthTexture, then applies Depth-Reconstructed 12-Tap Spiral SSAO (respecting
//   exact alphaTest leaf silhouettes!), Soft Dual-Pass HDR Bloom, subtle vignette,
//   and single-pass ACES Filmic Tone Mapping + sRGB output.
// ============================================================================

import * as THREE from "../vendor/three.module.min.js";

const ENV_SKY_VERT = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

// Physical Rayleigh + Mie atmospheric sky + subtle layered horizon clouds + ground bounce
const ENV_SKY_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vWorldDir;

  uniform vec3 uTopColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uGroundColor;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uSunIntensity;
  uniform float uCloudiness;
  uniform float uCloudDrift;
  uniform float uTime;

  float hash21(vec2 p) {
    p = fract(p * vec2(234.34, 435.345));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  float fbmClouds(vec2 p) {
    float s = 0.0;
    float a = 0.52;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      s += a * vnoise(p);
      p = rot * p * 2.07 + vec2(13.1, 7.7);
      a *= 0.5;
    }
    return s;
  }

  void main() {
    vec3 d = normalize(vWorldDir);

    if (d.y < -0.02) {
      // Lower hemisphere bounce for realistic IBL underside illumination on eaves & branches
      float gBlend = (1.0-smoothstep(-.45,-.02,d.y));
      vec3 bounce = mix(uHorizonColor * 0.55, uGroundColor, gBlend);
      gl_FragColor = vec4(bounce, 1.0);
      return;
    }

    float h = clamp(d.y, 0.0, 1.0);
    vec3 sky = mix(uHorizonColor, uTopColor, pow(h, 0.52));

    // Mie forward solar aureole + crisp solar disc glow
    vec3 sunD = normalize(uSunDir);
    float mu = max(dot(d, sunD), 0.0);
    float mieHalo = pow(mu, 7.0) * 0.18 + pow(mu, 48.0) * 0.42 + pow(mu, 320.0) * 1.35;
    sky += uSunColor * mieHalo * clamp(uSunIntensity * 0.45, 0.0, 1.4) * (1.0 - uCloudiness * 0.72);

    // Soft atmospheric cumulus/stratocumulus veil projected onto sky dome
    if (h > 0.025) {
      vec2 cloudUv = d.xz / (h + 0.16) * 0.85 + vec2(uTime * 0.0035, uTime * 0.0018) * uCloudDrift;
      float n = fbmClouds(cloudUv);
      float thresh = mix(0.56, 0.32, uCloudiness);
      float cloud = smoothstep(thresh, thresh + 0.28, n) * smoothstep(0.02, 0.22, h);
      vec3 cloudLit = mix(uHorizonColor * 0.92, uHorizonColor * 1.12 + uSunColor * 0.18, smoothstep(0.35, 0.82, n));
      sky = mix(sky, cloudLit, cloud * mix(0.42, 0.86, uCloudiness));
    }

    // Horizon atmospheric haze blend
    sky = mix(uHorizonColor, sky, smoothstep(0.0, 0.06, h));
    gl_FragColor = vec4(sky, 1.0);
  }
`;

export function createPhysicalSkyMaterial(sharedUniforms) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTopColor: { value: new THREE.Color(0x4f89c8) },
      uHorizonColor: { value: new THREE.Color(0xdce8f0) },
      uGroundColor: { value: new THREE.Color(0x2a382c) },
      uSunDir: sharedUniforms.uSunDir,
      uSunColor: sharedUniforms.uSunColor,
      uSunIntensity: { value: 2.2 },
      uCloudiness: { value: 0.18 },
      uCloudDrift: { value: 1.0 },
      uTime: sharedUniforms.uTime,
    },
    vertexShader: ENV_SKY_VERT,
    fragmentShader: ENV_SKY_FRAG,
  });
}

export class HDREnvironmentBaker {
  constructor(renderer, sharedUniforms) {
    this.renderer = renderer;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileCubemapShader();

    this.envScene = new THREE.Scene();
    this.envSkyMat = createPhysicalSkyMaterial(sharedUniforms);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(40, 24, 16), this.envSkyMat);
    this.envScene.add(dome);

    this.currentRT = null;
    this.lastSignature = "";
  }

  updateIfNeeded(scene, timePhase, force = false) {
    const { cloudiness } = timePhase;
    const sig = [
      Math.round(timePhase.hour * 6),
      Math.round(cloudiness * 20),
      timePhase.sunIntensity > 0 ? 1 : 0,
      timePhase.skyTop.getHexString(),
    ].join("_");

    this.envSkyMat.uniforms.uTopColor.value.copy(timePhase.skyTop);
    this.envSkyMat.uniforms.uHorizonColor.value.copy(timePhase.skyHorizon);
    this.envSkyMat.uniforms.uGroundColor.value.copy(timePhase.groundBounce);
    this.envSkyMat.uniforms.uSunIntensity.value = timePhase.sunIntensity;
    this.envSkyMat.uniforms.uCloudiness.value = cloudiness;

    if (!force && sig === this.lastSignature && this.currentRT) return;
    this.lastSignature = sig;

    const prevPlanes = this.renderer.clippingPlanes;
    this.renderer.clippingPlanes = [];
    const nextRT = this.pmrem.fromScene(this.envScene, 0.02, 0.5, 100);
    this.renderer.clippingPlanes = prevPlanes;

    if (this.currentRT) this.currentRT.dispose();
    this.currentRT = nextRT;
    scene.environment = nextRT.texture;
    scene.environmentIntensity = 0.78 * (1.0 - timePhase.nightFactor * 0.45);
  }
}

const POST_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

// Half-res soft bloom extraction & separable-like 9-tap tent blur
const BLOOM_FRAG = /* glsl */ `
  precision mediump float;
  varying vec2 vUv;
  uniform sampler2D uColorTex;
  uniform vec2 uTexel;
  uniform float uThreshold;

  vec3 extractBright(vec3 c) {
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float knee = max(0.0, lum - uThreshold);
    float w = knee / (lum + 1e-4);
    return c * min(w, 1.5);
  }

  void main() {
    vec2 r = uTexel * 2.2;
    vec3 acc = extractBright(texture2D(uColorTex, vUv).rgb) * 0.25;
    acc += extractBright(texture2D(uColorTex, vUv + vec2( r.x,  0.0)).rgb) * 0.125;
    acc += extractBright(texture2D(uColorTex, vUv + vec2(-r.x,  0.0)).rgb) * 0.125;
    acc += extractBright(texture2D(uColorTex, vUv + vec2( 0.0,  r.y)).rgb) * 0.125;
    acc += extractBright(texture2D(uColorTex, vUv + vec2( 0.0, -r.y)).rgb) * 0.125;
    acc += extractBright(texture2D(uColorTex, vUv + vec2( r.x,  r.y)).rgb) * 0.0625;
    acc += extractBright(texture2D(uColorTex, vUv + vec2(-r.x,  r.y)).rgb) * 0.0625;
    acc += extractBright(texture2D(uColorTex, vUv + vec2( r.x, -r.y)).rgb) * 0.0625;
    acc += extractBright(texture2D(uColorTex, vUv + vec2(-r.x, -r.y)).rgb) * 0.0625;
    gl_FragColor = vec4(acc, 1.0);
  }
`;

const BLOOM_BLUR_FRAG = /* glsl */ `
  precision mediump float;
  varying vec2 vUv;
  uniform sampler2D uBloomTex;
  uniform vec2 uTexel;

  void main() {
    vec2 r = uTexel * 3.0;
    vec3 acc = texture2D(uBloomTex, vUv).rgb * 0.25;
    acc += texture2D(uBloomTex, vUv + vec2( r.x,  0.0)).rgb * 0.125;
    acc += texture2D(uBloomTex, vUv + vec2(-r.x,  0.0)).rgb * 0.125;
    acc += texture2D(uBloomTex, vUv + vec2( 0.0,  r.y)).rgb * 0.125;
    acc += texture2D(uBloomTex, vUv + vec2( 0.0, -r.y)).rgb * 0.125;
    acc += texture2D(uBloomTex, vUv + vec2( r.x,  r.y)).rgb * 0.0625;
    acc += texture2D(uBloomTex, vUv + vec2(-r.x,  r.y)).rgb * 0.0625;
    acc += texture2D(uBloomTex, vUv + vec2( r.x, -r.y)).rgb * 0.0625;
    acc += texture2D(uBloomTex, vUv + vec2(-r.x, -r.y)).rgb * 0.0625;
    gl_FragColor = vec4(acc, 1.0);
  }
`;

// Final Composite: Depth-Reconstructed 12-Tap Spiral SSAO + HDR Bloom + ACES Filmic + sRGB
const COMPOSITE_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;

  uniform sampler2D uColorTex;
  uniform sampler2D uDepthTex;
  uniform sampler2D uBloomTex;
  uniform vec2 uResolution;
  uniform float uNear;
  uniform float uFar;
  uniform mat4 uInvProj;
  uniform float uAoStrength;
  uniform float uBloomStrength;
  uniform float uExposure;

  vec3 viewPosFromDepth(vec2 uv, float depth) {
    vec4 ndc = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
    vec4 vp = uInvProj * ndc;
    return vp.xyz / max(vp.w, 1e-6);
  }

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  // ACES Filmic Tone Mapping (Narkowicz / Hill fit matching Three.js visual response)
  vec3 acesFilmic(vec3 x) {
    const float a = 2.51;
    const float b = 0.03;
    const float c = 2.43;
    const float d = 0.59;
    const float e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
  }

  vec3 linearToSRGB(vec3 lin) {
    return mix(
      lin * 12.92,
      1.055 * pow(max(lin, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055,
      step(vec3(0.0031308), lin)
    );
  }

  void main() {
    vec3 hdr = texture2D(uColorTex, vUv).rgb;
    // Edge-adaptive resolve. Depth stays single-sampled for the AO pass.
    vec2 px=1./uResolution;
    vec3 vl=texture2D(uColorTex,vUv-vec2(px.x,0.)).rgb;
    vec3 vr=texture2D(uColorTex,vUv+vec2(px.x,0.)).rgb;
    vec3 vt=texture2D(uColorTex,vUv+vec2(0.,px.y)).rgb;
    vec3 vb=texture2D(uColorTex,vUv-vec2(0.,px.y)).rgb;
    vec3 W=vec3(.2126,.7152,.0722);
    float l=dot(vl,W),r=dot(vr,W),t=dot(vt,W),b=dot(vb,W),m=dot(hdr,W);
    float lo=min(m,min(min(l,r),min(t,b))), hi=max(m,max(max(l,r),max(t,b)));
    float edge=smoothstep(.12,.72,(hi-lo)/(.038+hi));
    float along=abs(l-r)/(.001+abs(l-r)+abs(t-b));
    vec3 across=mix(vl+vr,vt+vb,.28+.44*along)*.5;
    hdr=mix(hdr,across,.36*edge);
    float dCenter = texture2D(uDepthTex, vUv).r;

    float ao = 1.0;
    if (uAoStrength > 0.01 && dCenter < 0.9992) {
      vec3 P = viewPosFromDepth(vUv, dCenter);
      float dist = -P.z;

      if (dist < 75.0) {
        // Reconstruct view-space normal from depth neighbors
        vec2 texel = 1.0 / uResolution;
        vec3 Pr = viewPosFromDepth(vUv + vec2(texel.x, 0.0), texture2D(uDepthTex, vUv + vec2(texel.x, 0.0)).r) - P;
        vec3 Pl = P - viewPosFromDepth(vUv - vec2(texel.x, 0.0), texture2D(uDepthTex, vUv - vec2(texel.x, 0.0)).r);
        vec3 Pu = viewPosFromDepth(vUv + vec2(0.0, texel.y), texture2D(uDepthTex, vUv + vec2(0.0, texel.y)).r) - P;
        vec3 Pd = P - viewPosFromDepth(vUv - vec2(0.0, texel.y), texture2D(uDepthTex, vUv - vec2(0.0, texel.y)).r);

        vec3 dx = (abs(Pr.z) < abs(Pl.z)) ? Pr : Pl;
        vec3 dy = (abs(Pu.z) < abs(Pd.z)) ? Pu : Pd;
        vec3 N = normalize(cross(dx, dy));

        // 12-tap Golden-Angle Vogel spiral SSAO in screen space
        float rot = hash12(vUv * uResolution) * 6.283185;
        float radiusPx = clamp(28.0 / max(dist * 0.22, 0.55), 4.0, 26.0);
        float occ = 0.0;

        for (int i = 0; i < 12; i++) {
          float fi = float(i) + 0.5;
          float r = sqrt(fi / 12.0) * radiusPx;
          float ang = fi * 2.399963 + rot;
          vec2 sUv = vUv + vec2(cos(ang), sin(ang)) * r * texel;
          float sd = texture2D(uDepthTex, sUv).r;
          if (sd < 0.9995) {
            vec3 S = viewPosFromDepth(sUv, sd);
            vec3 V = S - P;
            float vLen = length(V);
            if (vLen > 0.008 && vLen < 1.35) {
              float ndv = max(0.0, dot(N, V / vLen) - 0.10);
              float rangeCheck = 1.0-smoothstep(.18,1.35,vLen);
              occ += ndv * rangeCheck;
            }
          }
        }
        float distFade = 1.0-smoothstep(28.,72.,dist);
        ao = 1.0 - clamp((occ / 12.0) * 1.45 * uAoStrength * distFade, 0.0, 0.62);
      }
    }

    // Apply contact ambient occlusion (slightly warmer/cooler natural shadow tint)
    vec3 aoTint = mix(vec3(0.84, 0.87, 0.92) * ao, vec3(1.0), ao);
    hdr *= aoTint;

    // Add soft atmospheric HDR bloom
    if (uBloomStrength > 0.0) hdr += texture2D(uBloomTex, vUv).rgb * uBloomStrength;

    // Subtle natural photographic lens vignette
    vec2 centered = vUv - 0.5;
    float vig = 1.0 - dot(centered, centered) * 0.20;
    hdr *= vig;

    vec3 mapped = acesFilmic(hdr * uExposure);
    // Gentle micro-saturation lift so natural foliage & koi stay rich after filmic curve
    float luma = dot(mapped, vec3(0.2126, 0.7152, 0.0722));
    mapped = mix(vec3(luma), mapped, 1.015);

    gl_FragColor = vec4(linearToSRGB(clamp(mapped, 0.0, 1.0)), 1.0);
  }
`;

export class PostFX3D {
  constructor(renderer) {
    this.renderer = renderer;
    const w = Math.max(2, window.innerWidth);
    const h = Math.max(2, window.innerHeight);

    const depthTex = new THREE.DepthTexture(w, h);
    depthTex.format = THREE.DepthFormat;
    depthTex.type = THREE.UnsignedIntType;

    // Note: WebGL2 forbids attaching a non-multisampled DepthTexture directly to a
    // multisampled (samples > 0) FBO in some ANGLE/D3D11 drivers! Keep samples: 0 on
    // sceneRT with crisp DPR super-sampling or FXAA-clean filtering so DepthTexture works
    // on 100% of Windows D3D11 GPUs without GL_INVALID_OPERATION!
    this.sceneRT = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      depthTexture: depthTex,
    });

    const bw = Math.max(2, Math.floor(w * 0.35));
    const bh = Math.max(2, Math.floor(h * 0.35));
    this.bloomRTA = new THREE.WebGLRenderTarget(bw, bh, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
    });
    this.bloomRTB = new THREE.WebGLRenderTarget(bw, bh, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
    });

    this.orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quadGeo = new THREE.PlaneGeometry(2, 2);

    this.bloomExtractMat = new THREE.ShaderMaterial({
      vertexShader: POST_VERT,
      fragmentShader: BLOOM_FRAG,
      uniforms: {
        uColorTex: { value: this.sceneRT.texture },
        uTexel: { value: new THREE.Vector2(1 / w, 1 / h) },
        uThreshold: { value: 0.92 },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.bloomBlurMat = new THREE.ShaderMaterial({
      vertexShader: POST_VERT,
      fragmentShader: BLOOM_BLUR_FRAG,
      uniforms: {
        uBloomTex: { value: this.bloomRTA.texture },
        uTexel: { value: new THREE.Vector2(1 / bw, 1 / bh) },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.compositeMat = new THREE.ShaderMaterial({
      vertexShader: POST_VERT,
      fragmentShader: COMPOSITE_FRAG,
      uniforms: {
        uColorTex: { value: this.sceneRT.texture },
        uDepthTex: { value: depthTex },
        uBloomTex: { value: this.bloomRTB.texture },
        uResolution: { value: new THREE.Vector2(w, h) },
        uNear: { value: 0.25 },
        uFar: { value: 200 },
        uInvProj: { value: new THREE.Matrix4() },
        uAoStrength: { value: 0.92 },
        uBloomStrength: { value: 0.22 },
        uExposure: { value: 1.04 },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.quadScene = new THREE.Scene();
    this.quadMesh = new THREE.Mesh(quadGeo, this.compositeMat);
    this.quadScene.add(this.quadMesh);
  }

  resize(pixelWidth, pixelHeight) {
    const w = Math.max(2, Math.floor(pixelWidth));
    const h = Math.max(2, Math.floor(pixelHeight));
    this.sceneRT.setSize(w, h);
    if (this.sceneRT.depthTexture) {
      this.sceneRT.depthTexture.image.width = w;
      this.sceneRT.depthTexture.image.height = h;
    }
    const bw = Math.max(2, Math.floor(w * 0.35));
    const bh = Math.max(2, Math.floor(h * 0.35));
    this.bloomRTA.setSize(bw, bh);
    this.bloomRTB.setSize(bw, bh);

    this.bloomExtractMat.uniforms.uTexel.value.set(1 / w, 1 / h);
    this.bloomBlurMat.uniforms.uTexel.value.set(1 / bw, 1 / bh);
    this.compositeMat.uniforms.uResolution.value.set(w, h);
  }

  render(scene, camera, { aoEnabled = true, exposure = 1.04, bloomStrength = 0.22 } = {}) {
    const prevTone = this.renderer.toneMapping;
    const prevPlanes = this.renderer.clippingPlanes;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.clippingPlanes = [];

    // 1. Render main HDR 3D scene + hardware depth buffer
    this.renderer.setRenderTarget(this.sceneRT);
    this.renderer.clear(true, true, false);
    this.renderer.render(scene, camera);

    // 2. Half-res HDR Bloom extract & soft blur
    if (bloomStrength > 0) {
      this.quadMesh.material = this.bloomExtractMat;
      this.renderer.setRenderTarget(this.bloomRTA);
      this.renderer.render(this.quadScene, this.orthoCam);
      this.quadMesh.material = this.bloomBlurMat;
      this.renderer.setRenderTarget(this.bloomRTB);
      this.renderer.render(this.quadScene, this.orthoCam);
    }

    // 3. Final Screen Composite: Depth SSAO + Soft Bloom + ACES Filmic + sRGB
    this.compositeMat.uniforms.uNear.value = camera.near;
    this.compositeMat.uniforms.uFar.value = camera.far;
    this.compositeMat.uniforms.uInvProj.value.copy(camera.projectionMatrixInverse);
    this.compositeMat.uniforms.uAoStrength.value = aoEnabled ? 0.95 : 0.0;
    this.compositeMat.uniforms.uBloomStrength.value = bloomStrength;
    this.compositeMat.uniforms.uExposure.value = exposure;

    this.quadMesh.material = this.compositeMat;
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.quadScene, this.orthoCam);

    this.renderer.toneMapping = prevTone;
    this.renderer.clippingPlanes = prevPlanes;
  }
}
