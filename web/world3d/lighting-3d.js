import * as THREE from "../vendor/three.module.min.js";

// Precipitation is rendered by the drop/flake fields. Do not overlay an
// additional fog bank or a blue filter simply because precipitation is on.
const CLEAR_HAZE=.0018;
const COVERS = {
  drizzle: {zenith:0xb3babe, horizon:0xd5d7d6, leaves:0xc6cac2, ground:0x67685c, haze:CLEAR_HAZE, cloud:.90, diffuse:1.65, gain:.22},
  rain:    {zenith:0x9ba4a9, horizon:0xbec3c4, leaves:0xb2b9b3, ground:0x5b6054, haze:CLEAR_HAZE, cloud:1,   diffuse:1.57, gain:.39},
  snow:    {zenith:0xb8bfc2, horizon:0xdadbd9, leaves:0xd3d6d3, ground:0xacafb0, haze:CLEAR_HAZE, cloud:.98, diffuse:1.33, gain:.09},
  overcast:{zenith:0x99aabd, horizon:0xc3cfd9, leaves:0xbac5cc, ground:0x626960, haze:.005,  cloud:.94, diffuse:1.54},
  fog:     {zenith:0xb2c1ca, horizon:0xc9d1d4, leaves:0xbfc8c9, ground:0x666c64, haze:.023,  cloud:1,   diffuse:1.24},
};

export function resolveLighting(timeMode, nowSeconds, effect = "clear") {
  const now = new Date();
  let hour = now.getHours() + now.getMinutes() / 60;
  if (timeMode === "dawn") hour = 6.3;
  else if (timeMode === "noon") hour = 13.5;
  else if (timeMode === "dusk") hour = 17.85;
  else if (timeMode === "night") hour = 21.5;
  else if (timeMode === "fast") hour = (nowSeconds * 1.4) % 24;

  // Smooth keyframes across 24h cycle: Night -> Dawn -> Noon -> Dusk -> Night
  const keys = [
    {
      h: 0.0,
      night: 1.0,
      sunDir: [-0.35, 0.55, -0.45],
      sunCol: 0x7ea2d4,
      sunInt: 0.42,
      hemiInt: 0.34,
      skyTop: 0x0b1628,
      skyHor: 0x1b2d44,
      amb: 0x22334a,
      ground: 0x101818,
      fog: 0x152336,
    },
    {
      h: 6.2,
      night: 0.18,
      sunDir: [0.76, 0.32, 0.36],
      sunCol: 0xffc58e,
      sunInt: 1.65,
      hemiInt: 0.78,
      skyTop: 0x5c88bd,
      skyHor: 0xf2cbb0,
      amb: 0x7b889e,
      ground: 0x3b4236,
      fog: 0xdfcabd,
    },
    {
      h: 13.0,
      night: 0.0,
      sunDir: [0.38, 0.78, 0.48],
      sunCol: 0xfff5e0,
      sunInt: 2.30,
      hemiInt: 0.96,
      skyTop: 0x6ba4da,
      skyHor: 0xe3edf3,
      amb: 0x839cb2,
      ground: 0x42523d,
      fog: 0xdbe7ef,
    },
    {
      h: 17.8,
      night: 0.22,
      sunDir: [-0.78, 0.28, 0.42],
      sunCol: 0xffa458,
      sunInt: 1.75,
      hemiInt: 0.74,
      skyTop: 0x446698,
      skyHor: 0xf0ae7b,
      amb: 0x7c7482,
      ground: 0x3d382e,
      fog: 0xdca989,
    },
    {
      h: 20.5,
      night: 1.0,
      sunDir: [-0.35, 0.55, -0.45],
      sunCol: 0x7ea2d4,
      sunInt: 0.42,
      hemiInt: 0.34,
      skyTop: 0x0b1628,
      skyHor: 0x1b2d44,
      amb: 0x22334a,
      ground: 0x101818,
      fog: 0x152336,
    },
    {
      h: 24.0,
      night: 1.0,
      sunDir: [-0.35, 0.55, -0.45],
      sunCol: 0x7ea2d4,
      sunInt: 0.42,
      hemiInt: 0.34,
      skyTop: 0x0b1628,
      skyHor: 0x1b2d44,
      amb: 0x22334a,
      ground: 0x101818,
      fog: 0x152336,
    },
  ];

  let k0 = keys[0], k1 = keys[1];
  for (let i = 0; i < keys.length - 1; i++) {
    if (hour >= keys[i].h && hour <= keys[i + 1].h) {
      k0 = keys[i];
      k1 = keys[i + 1];
      break;
    }
  }
  const span = Math.max(1e-4, k1.h - k0.h);
  const rawT = (hour - k0.h) / span;
  const t = rawT * rawT * (3 - 2 * rawT);

  const lerpCol = (c0, c1, amount = t) => new THREE.Color(c0).lerp(new THREE.Color(c1), amount);
  const sunDir = new THREE.Vector3(...k0.sunDir)
    .lerp(new THREE.Vector3(...k1.sunDir), t)
    .normalize();

  const phase = {
    hour,
    nightFactor: k0.night + (k1.night - k0.night) * t,
    sunDir,
    sunColor: lerpCol(k0.sunCol, k1.sunCol),
    sunIntensity: k0.sunInt + (k1.sunInt - k0.sunInt) * t,
    hemiIntensity: k0.hemiInt + (k1.hemiInt - k0.hemiInt) * t,
    skyTop: lerpCol(k0.skyTop, k1.skyTop),
    skyHorizon: lerpCol(k0.skyHor, k1.skyHor),
    ambientColor: lerpCol(k0.amb, k1.amb),
    groundBounce: lerpCol(k0.ground, k1.ground),
    fogColor: lerpCol(k0.fog, k1.fog),
    fogDensity: CLEAR_HAZE,
    exposure: 1.04,
    cloudiness: .22,
  };
  const cover = COVERS[effect === "flurry" ? "snow" : effect];
  if (cover) {
    // Overcast light comes from the entire sky. Keep twilight without
    // retaining a directional source in the sky, water or leaf shaders.
    const daylight = 1 - phase.nightFactor;
    const highSun = THREE.MathUtils.smoothstep(sunDir.y, .32, .85);
    const light = daylight * (.72 + .28 * highSun);
    // Subtle blue dawn and violet dusk tint only the diffuse sky.
    const twilight = daylight * (1 - highSun);
    const twilightColor = hour < 12 ? 0xd6edff : 0xffecfd;
    const cast = lerpCol(0xffffff, twilightColor, .32 * twilight);
    const tint = (night, day) => lerpCol(night, day, light).multiply(cast);
    phase.sunIntensity = 0;
    phase.sunColor.setRGB(0,0,0);
    phase.skyTop = tint(0x101c2b, cover.zenith);
    phase.skyHorizon = tint(0x243042, cover.horizon);
    phase.ambientColor = tint(0x243246, cover.leaves);
    phase.groundBounce = tint(0x141b24, cover.ground);
    phase.fogColor = phase.skyHorizon.clone().lerp(phase.skyTop,.22);
    phase.fogDensity = cover.haze;
    phase.cloudiness = cover.cloud;
    phase.hemiIntensity = .5 + cover.diffuse * daylight;
    // Preserve tonal separation on shaded masonry when fog scattering falls away.
    phase.exposure += (cover.gain || 0) * daylight * (1 + 1.3*(1-highSun));
  }
  phase.bloomStrength = (cover?.gain ? .055 : .18) + phase.nightFactor*.16;
  phase.causticStrength = cover ? 0 : 1 - phase.nightFactor * .88;
  return phase;
}
