// ============================================================================
// 《爱情湖》 MAIN 3D WEBGL2 ENGINE (Three.js + Custom GLSL ES 3.0)
// Orchestrates CampusWorld3D, WaterSim3D, ActorsAndWeather3D, OrbitControls
// (window-mode free orbit/zoom + fixed lock to CLASSIC_CAMERA in
// F11 desktop wallpaper mode), raycast 3D interaction, and window.AiqingLake API.
// ============================================================================

import { dances } from "./lake-dance.js";
import { AdaptivePerformance, graphicsTier, pixelRatio, profiles } from "./performance.js";
import { startLite } from "./lite.js";
import * as THREE from "../vendor/three.module.min.js";
import { resolveLighting } from "./lighting-3d.js";
import { OrbitControls } from "../vendor/OrbitControls.js";
import {
  CLASSIC_CAMERA,
  WATER_DOMAIN, fitLakeView,
  PAVILION_3D,
  STEPPING_STONES_3D,
  isNavigableWater3D,
  signedDistToShore,
} from "./lake-layout-3d.js";
import { WaterSim3D } from "./water-sim-3d.js";
import { CampusWorld3D } from "./campus-world-3d.js";
import { ActorsAndWeather3D } from "./actors-weather-3d.js";
import { HDREnvironmentBaker, PostFX3D } from "./postfx-3d.js";

let texturesReady = false;
let pendingLoads = 0;
THREE.DefaultLoadingManager.onStart = (_url, loaded, total) => {
  pendingLoads = total - loaded;
  texturesReady = pendingLoads <= 0;
};
THREE.DefaultLoadingManager.onProgress = (_url, loaded, total) => {
  pendingLoads = total - loaded;
  texturesReady = pendingLoads <= 0;
};
THREE.DefaultLoadingManager.onLoad = () => {
  pendingLoads = 0;
  texturesReady = true;
};

const SETTINGS_KEY = "aiqinghu.settings.v2";
const CUSTOM_FISH_KEY = "aiqinghu.customfish.v2";

const aerial = fitLakeView(CLASSIC_CAMERA.aspect);
const CAMERA_PRESETS = {
  classic: {
    pos: new THREE.Vector3(...CLASSIC_CAMERA.pos),
    target: new THREE.Vector3(...CLASSIC_CAMERA.target),
  },
  aerial: {
    pos: new THREE.Vector3(...aerial.pos),
    target: new THREE.Vector3(...aerial.target),
  },
  pavilion: {
    pos: new THREE.Vector3(PAVILION_3D.x - 9.1, 3.7, PAVILION_3D.z + 13.2),
    target: new THREE.Vector3(PAVILION_3D.x - 0.6, 2.72, PAVILION_3D.z + 0.9),
  },
  dance: {
    pos: new THREE.Vector3(1.26,15.75,5.43),
    target: new THREE.Vector3(7.26,0,5.43),
  },
  swans: {
    pos: new THREE.Vector3(-3.1,4.65,7.45),
    target: new THREE.Vector3(9.2,.23,7.44),
  },
  koi: {
    pos: new THREE.Vector3(2.3, 4.9, 8.5),
    target: new THREE.Vector3(7.3, -0.07, 7.6),
  },
  trees: {
    pos: new THREE.Vector3(-6.4, 4.5, 2.8),
    target: new THREE.Vector3(-15, 2.3, -11.2),
  },
  mound: {
    pos: new THREE.Vector3(16.8, 4.2, 7.2),
    target: new THREE.Vector3(-2, 2.15, 19.1),
  },
};

function createAiqingLakeEngine() {
  const fishLib = typeof window.FishRenderer !== "undefined"
    ? window.FishRenderer.createLibrary()
    : null;

  const listeners = {
    onEat: [],
    onPavilionClick: [],
    onToast: [],
    onCameraPresetChange: [],
  };

  const emit = (ev, payload) => {
    (listeners[ev] || []).forEach((fn) => {
      try { fn(payload); } catch { /* ignore */ }
    });
  };

  function defaultSettings() {
    const counts = typeof window.FishRenderer !== "undefined"
      ? window.FishRenderer.defaults()
      : { koi: 20, goldfish: 8, ranchu: 5, crucian: 6, grasscarp: 4, guppy: 5, betta: 4 };
    return {
      counts,
      size: 100,
      fishInfoVisible: true,
      lanternMode: "auto",
      perfMode: "auto",
      musicDance: true,
    };
  }

  function loadSettings() {
    try {
      const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "null");
      if (raw && raw.counts) {
        return { ...defaultSettings(), ...raw, counts: { ...defaultSettings().counts, ...raw.counts } };
      }
    } catch { /* ignore */ }
    return defaultSettings();
  }

  function saveSettings(s) {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch { /* ignore */ }
  }

  function loadCustomFish() {
    try {
      const arr = JSON.parse(localStorage.getItem(CUSTOM_FISH_KEY) || "[]");
      return Array.isArray(arr) ? arr : [];
    } catch { return []; }
  }

  function saveCustomFish(list) {
    try { localStorage.setItem(CUSTOM_FISH_KEY, JSON.stringify(list)); } catch { /* ignore */ }
  }

  let canvas = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let controls = null;
  let waterSim = null;
  let campus = null;
  let actors = null;
  let hdrEnv = null;
  let postFX = null;

  let settings = loadSettings();
  let quality = null;
  let paused = false;
  let lite = false;
  let freshTargets = true;
  let customFish = loadCustomFish();
  let manualLanternOverride = null;

  let seasonMode = "auto";
  let timeMode = "auto";
  let atmosphere = {
    effect: "clear",
    wind: 0.18,
    tz: "Asia/Shanghai",
    latitude: 32.6255,
  };
  let currentSeasonWeights = { spring: 0, summer: 1, autumn: 0, winter: 0 };
  let targetSeasonWeights = { spring: 0, summer: 1, autumn: 0, winter: 0 };

  let wallpaperLocked = false;
  let activePreset = "classic";
  let camGlide = null; // { toPos, toTarget, alpha }
  let mouseNdc = new THREE.Vector2(0, 0);
  let parallaxOffset = new THREE.Vector3(0, 0, 0);
  let suppressNextContextMenu = false;

  const raycaster = new THREE.Raycaster();
  const waterHitPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const windDirVec = new THREE.Vector2(0.86, 0.50).normalize();

  let clockTime = 0;
  let fpsSmooth = 60;
  let frameCounter = 0;
  let lastHoverCheckMs = 0;
  let lastWaterSkimPos = null;

  function resolveSeasonTargets() {
    if (typeof window.PondSeasons !== "undefined") {
      targetSeasonWeights = window.PondSeasons.resolve(
        new Date(),
        atmosphere.tz || "Asia/Shanghai",
        atmosphere.latitude ?? 32.6255,
        seasonMode
      );
    } else {
      const m = ["spring", "summer", "autumn", "winter"].includes(seasonMode) ? seasonMode : "summer";
      targetSeasonWeights = { spring: 0, summer: 0, autumn: 0, winter: 0, [m]: 1 };
    }
  }

  function glideCameraTo(pos, target, presetName = "classic", instant = false) {
    activePreset = presetName;
    if (!camera || !controls) return;
    if (instant || wallpaperLocked) {
      // Drain pending drag momentum before applying a fixed pose.
      const damping = controls.enableDamping;
      controls.enableDamping = false;
      controls.update();
      controls.enableDamping = damping;
      parallaxOffset.set(0,0,0);
      camera.position.copy(pos);
      controls.target.copy(target);
      controls.update();
      camera.updateMatrixWorld(true);
      camGlide = null;
    } else {
      // Lerp the viewing angles explicitly. Interpolating XYZ alone causes
      // a sudden azimuth spin just before a nearly vertical aerial view.
      const orbit = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
      const end = new THREE.Spherical().setFromVector3(pos.clone().sub(target));
      end.theta = orbit.theta + THREE.MathUtils.euclideanModulo(end.theta - orbit.theta + Math.PI, 2 * Math.PI) - Math.PI;
      camGlide = { toPos: pos.clone(), toTarget: target.clone(), orbit, end };
    }
    emit("onCameraPresetChange", activePreset);
  }

  function resetCamera(instant = false) {
    glideCameraTo(CAMERA_PRESETS.classic.pos, CAMERA_PRESETS.classic.target, "classic", instant);
  }

  function focusLandmark(presetName = "classic", instant = false) {
    if (wallpaperLocked) return;
    const p = CAMERA_PRESETS[presetName] || CAMERA_PRESETS.classic;
    glideCameraTo(p.pos, p.target, presetName, instant);
  }

  function setWallpaperLocked(locked) {
    if (!controls || wallpaperLocked === !!locked) return;
    wallpaperLocked = !!locked;
    quality?.reset();
    controls.enabled = !wallpaperLocked;
    lastWaterSkimPos = null;
    mouseNdc.set(0,0);
    if (wallpaperLocked) resetCamera(true);
  }

  function isCameraMoved() {
    if (!camera || !controls) return false;
    return (
      camera.position.distanceTo(CAMERA_PRESETS.classic.pos) > 0.45 ||
      controls.target.distanceTo(CAMERA_PRESETS.classic.target) > 0.35
    );
  }

  function screenToRay(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const nx = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ny = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    raycaster.setFromCamera({ x: nx, y: ny }, camera);
    return { nx, ny };
  }

  function handleSceneClick(clientX, clientY, isDoubleClick = false) {
    screenToRay(clientX, clientY);

    // 1. Check Upturned Hexagonal Pavilion
    const pavHits = raycaster.intersectObjects(campus.interactiveTargets.pavilionMeshes, false);
    if (pavHits.length > 0) {
      if (isDoubleClick) {
        emit("onPavilionClick");
      } else {
        const curOn = isLanternLit(lastTimePhaseNight);
        manualLanternOverride = !curOn;
        emit("onToast", manualLanternOverride ? "六角亭暖灯已点亮（双击亭子可写时光纸条）" : "六角亭暖灯已熄灭");
      }
      return;
    }

    // 2. Check All 42 Circular Concrete Stepping Stones
    if (campus.interactiveTargets.steppingStoneMesh) {
      const stHits = raycaster.intersectObject(campus.interactiveTargets.steppingStoneMesh, false);
      if (stHits.length > 0) {
        const idx = stHits[0].instanceId ?? 0;
        const st = STEPPING_STONES_3D[idx];
        const startled = actors.startleSparrowsNear(idx);
        if (st) {
          waterSim.addWorldImpulse(st.x, st.z, st.r + 0.35, 0.022);
        }
        if (startled > 0) {
          emit("onToast", "石墩上的麻雀扑棱棱飞向对岸石墩");
        }
        return;
      }
    }

    // 3. Check the stone bridge and the short island footbridge
    const brHits = raycaster.intersectObjects(campus.interactiveTargets.bridgeMeshes, false);
    if (brHits.length > 0) {
      emit("onToast", "三孔石拱桥与爱情岛小栈桥，静静守着安理北校的四季湖风");
      return;
    }

    // 4. Intersect Y = 0 Lake Water Plane to Drop 3D Pellets or Scare Fish!
    const hitPt = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(waterHitPlane, hitPt)) {
      if (isNavigableWater3D(hitPt.x, hitPt.z, 0.25)) {
        if (isDoubleClick) {
          actors.scareFishNear(hitPt.x, hitPt.z, 3.2, waterSim);
          waterSim.addWorldImpulse(hitPt.x, hitPt.z, 0.65, -0.042);
        } else {
          actors.dropFeed(hitPt.x,hitPt.z,waterSim);
        }
      }
    }
  }

  function handleHoverAndWaterSkim(clientX, clientY) {
    const now = performance.now();
    const { nx, ny } = screenToRay(clientX, clientY);
    if (!wallpaperLocked) mouseNdc.set(nx, ny);

    // Subtle cursor water-skim micro-ripple
    const waterPt = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(waterHitPlane, waterPt)) {
      if (signedDistToShore(waterPt.x, waterPt.z) > 0.35) {
        if (lastWaterSkimPos) {
          const moveD = Math.hypot(waterPt.x - lastWaterSkimPos.x, waterPt.z - lastWaterSkimPos.z);
          if (moveD > 0.28 && moveD < 3.5) {
            waterSim.addWorldImpulse(waterPt.x, waterPt.z, 0.26, 0.0085);
            lastWaterSkimPos.copy(waterPt);
          }
        } else {
          lastWaterSkimPos = waterPt.clone();
        }
      }
    }

    // Hover tooltip throttled to ~14Hz
    const tipEl = document.getElementById("tip");
    if (!tipEl) return;
    if (!settings.fishInfoVisible || wallpaperLocked) {
      tipEl.classList.add("hidden");
      return;
    }
    if (now - lastHoverCheckMs < 70) {
      if (!tipEl.classList.contains("hidden")) {
        tipEl.style.left = `${clientX}px`;
        tipEl.style.top = `${clientY}px`;
      }
      return;
    }
    lastHoverCheckMs = now;

    let label = "";

    // Check fish hover first
    const fishHits = raycaster.intersectObjects(actors.fishGroup.children, false);
    if (fishHits.length > 0 && fishHits[0].object.userData.fishRef) {
      const f = fishHits[0].object.userData.fishRef;
      const spName = typeof window.FishRenderer !== "undefined"
        ? window.FishRenderer.nameFor(f.species)
        : f.species;
      label = `${f.name} · ${spName}${f.custom ? "（自绘）" : ""}${f.eaten > 0 ? ` · 已吃 ${f.eaten} 粒` : ""}`;
    } else if (raycaster.intersectObjects(campus.interactiveTargets.pavilionMeshes, false).length > 0) {
      label = "爱情岛 · 飞檐六角琉璃亭（单击点灯 · 双击写时光纸条）";
    } else if (
      campus.interactiveTargets.steppingStoneMesh &&
      raycaster.intersectObject(campus.interactiveTargets.steppingStoneMesh, false).length > 0
    ) {
      const stHit = raycaster.intersectObject(campus.interactiveTargets.steppingStoneMesh, false)[0];
      label = `爱情湖 · 水中圆石墩 #${(stHit.instanceId ?? 0) + 1}（单击惊起麻雀）`;
    } else if (raycaster.intersectObjects(campus.interactiveTargets.bridgeMeshes, false).length > 0) {
      label = "安理北校 · 湖畔古桥";
    }

    if (label) {
      tipEl.textContent = label;
      tipEl.style.left = `${clientX}px`;
      tipEl.style.top = `${clientY}px`;
      tipEl.classList.remove("hidden");
    } else {
      tipEl.classList.add("hidden");
    }
  }

  let lastTimePhaseNight = 0;
  function isLanternLit(nightFactor) {
    if (settings.lanternMode === "on") return true;
    if (settings.lanternMode === "off") return false;
    if (manualLanternOverride !== null) return manualLanternOverride;
    return nightFactor > 0.32;
  }

  function onResize() {
    if (!renderer || !camera) return;
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    quality.reset();
    freshTargets = true;
    const dpr = pixelRatio(quality.profile, w, h, window.devicePixelRatio);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = fitLakeView(camera.aspect).fov;
    camera.updateProjectionMatrix();
    const waterScale = quality.profile.id === "eco" ? .75 : 1;
    waterSim.resize(w * dpr * waterScale, h * dpr * waterScale);
    if (postFX) postFX.resize(w * dpr, h * dpr);
  }

  function bindInputEvents() {
    let downX = 0, downY = 0, downTime = 0, downBtn = -1;
    let maxMoveDist = 0;
    let lastClickMs = 0;

    canvas.addEventListener("pointerdown", (e) => {
      downX = e.clientX;
      downY = e.clientY;
      downTime = performance.now();
      downBtn = e.button;
      maxMoveDist = 0;
      // Interrupt smooth camera glide if user grabs the camera manually
      if (!wallpaperLocked) camGlide = null;
    });

    window.addEventListener("pointermove", (e) => {
      if (downBtn !== -1) {
        const d = Math.hypot(e.clientX - downX, e.clientY - downY);
        if (d > maxMoveDist) maxMoveDist = d;
        if (maxMoveDist > 6 && activePreset !== "custom" && !wallpaperLocked) {
          activePreset = "custom";
          emit("onCameraPresetChange", "custom");
        }
      }
      if (e.target === canvas) {
        handleHoverAndWaterSkim(e.clientX, e.clientY);
      }
    });

    window.addEventListener("pointerup", (e) => {
      const btn = downBtn;
      downBtn = -1;
      if (e.target !== canvas) return;

      if (btn === 2 && maxMoveDist >= 6) {
        suppressNextContextMenu = true;
        return;
      }

      // Clean primary click (distinguished from OrbitControls drag!)
      if (btn === 0 && maxMoveDist < 5 && performance.now() - downTime < 380) {
        const now = performance.now();
        const isDbl = now - lastClickMs < 320;
        lastClickMs = isDbl ? 0 : now;
        handleSceneClick(e.clientX, e.clientY, isDbl);
      }
    });

    canvas.addEventListener(
      "wheel",
      () => {
        if (!wallpaperLocked) {
          camGlide = null;
          if (activePreset !== "custom") {
            activePreset = "custom";
            emit("onCameraPresetChange", "custom");
          }
        }
      },
      { passive: true }
    );

    // Intercept contextmenu right after a right-drag camera pan
    canvas.addEventListener(
      "contextmenu",
      (e) => {
        if (suppressNextContextMenu) {
          suppressNextContextMenu = false;
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      },
      true
    );

    // Native C# Host / Tray "复位经典视角" event
    window.addEventListener("aiqinghu:reset-camera", () => resetCamera(false));

    // Native C# Wallpaper mode state & desktop mouse hook pass-through (desk-input.exe)
    if (window.wallpaper) {
      window.wallpaper.state().then((on) => setWallpaperLocked(!!on));
      window.wallpaper.onChange((on) => setWallpaperLocked(!!on));
    }
    if (window.__desk && typeof window.__desk.onInput === "function") {
      window.__desk.onInput((ev) => {
        if (!ev) return;
        if (ev.type === "move") {
          handleHoverAndWaterSkim(ev.x, ev.y);
        } else if (ev.type === "down" && ev.button === "left") {
          handleSceneClick(ev.x, ev.y, false);
        }
      });
    }

    window.addEventListener("resize", onResize);
  }

  function clampCameraBounds() {
    // Keep OrbitControls target & camera strictly above water & inside scenic campus basin
    controls.target.x = THREE.MathUtils.clamp(controls.target.x, WATER_DOMAIN.minX, WATER_DOMAIN.maxX);
    controls.target.y = Math.max(-0.15, Math.min(3.4, controls.target.y));
    controls.target.z = THREE.MathUtils.clamp(controls.target.z, WATER_DOMAIN.minZ, WATER_DOMAIN.maxZ);
    if (camera.position.y < 1.35) {
      camera.position.y = 1.35;
    }
  }

  function animate(nowMs) {
    requestAnimationFrame(animate);

    if (document.hidden || paused) {
      quality.reset();
      return;
    }
    const elapsed = quality.next(nowMs, wallpaperLocked);
    if (!elapsed) return;
    const started = performance.now();
    const dt = elapsed / 1000;
    clockTime += dt;
    frameCounter++;
    fpsSmooth += (1000 / elapsed - fpsSmooth) * .08;

    // 1. Smoothly blend 4-season weights
    for (const k of ["spring", "summer", "autumn", "winter"]) {
      const tgt = targetSeasonWeights[k] || 0;
      currentSeasonWeights[k] += (tgt - currentSeasonWeights[k]) * Math.min(1, dt * 2.2);
    }

    updateCamera(dt);
    renderWorld(dt,quality.profile);
    if (quality.sample(nowMs,elapsed,performance.now()-started,wallpaperLocked)) onResize();

    if (frameCounter === 2 && window.chrome?.webview) {
      window.chrome.webview.postMessage({
        type: "engine:3d-ready",
        payload: `webgl2=${renderer.capabilities.isWebGL2} fishes=${actors.fishes.length}`,
      });
    }
  }

  function updateCamera(dt) {
    // No cursor offset, delayed orbit or interpolation on the desktop.
    if (wallpaperLocked) return;
    camera.position.sub(parallaxOffset);
    if (camGlide) {
      const alpha = Math.min(1, dt * 5.2);
      parallaxOffset.set(0, 0, 0);
      const { orbit, end } = camGlide;
      orbit.radius = THREE.MathUtils.lerp(orbit.radius, end.radius, alpha);
      orbit.theta = THREE.MathUtils.lerp(orbit.theta, end.theta, alpha);
      orbit.phi = THREE.MathUtils.lerp(orbit.phi, end.phi, alpha);
      controls.target.lerp(camGlide.toTarget, alpha);
      camera.position.setFromSpherical(orbit).add(controls.target);
      controls.update();
      if (
        camera.position.distanceTo(camGlide.toPos) < 0.02 &&
        controls.target.distanceTo(camGlide.toTarget) < 0.02
      ) {
        camera.position.copy(camGlide.toPos);
        controls.target.copy(camGlide.toTarget);
        controls.update();
        camGlide = null;
        emit("onCameraPresetChange", activePreset);
      }
    } else {
      controls.update();
      clampCameraBounds();
    }

    // A slight cursor offset belongs to the idle window view only.
    const useParallax = !camGlide && !isCameraMoved();
    const desiredPx = useParallax ? mouseNdc.x * 0.24 : 0;
    const desiredPy = useParallax ? mouseNdc.y * 0.14 : 0;
    parallaxOffset.x += (desiredPx - parallaxOffset.x) * Math.min(1, dt * 3.5);
    parallaxOffset.y += (desiredPy - parallaxOffset.y) * Math.min(1, dt * 3.5);
    camera.position.add(parallaxOffset);
    camera.updateMatrixWorld();

  }

  // Live playback and fixed-step renders use the same weather and sky.
  function renderWorld(dt, profile) {
    const eff = atmosphere.effect || "clear";
    const timePhase = resolveLighting(timeMode, clockTime, eff);
    lastTimePhaseNight = timePhase.nightFactor;
    scene.fog.color.copy(timePhase.fogColor);
    scene.fog.density = timePhase.fogDensity;

    // Gentle natural wind-angle wander around ENE -> WSW lake breeze
    const windAngle = 0.52 + Math.sin(clockTime * 0.14) * 0.18;
    windDirVec.set(Math.cos(windAngle), Math.sin(windAngle)).normalize();
    const windStrength = Math.max(0.08, Number(atmosphere.wind || 0.16));

    // 4. Update CampusWorld3D, WaterSim3D PDE, and ActorsAndWeather3D
    campus.update({
      waves: waterSim,
      dt,
      time: clockTime,
      seasonWeights: currentSeasonWeights,
      timePhase,
      effect: eff,
      windDir: windDirVec,
      windStrength,
      lanternOn: isLanternLit(timePhase.nightFactor),
    });

    waterSim.setAtmosphereUniforms({
      windDir: windDirVec,
      windStrength,
      sunDir: timePhase.sunDir,
      sunColor: timePhase.sunColor,
      skyTop: timePhase.skyTop,
      skyHorizon: timePhase.skyHorizon,
      winterWeight: Math.max(currentSeasonWeights.winter || 0, eff === "snow" ? 0.65 : 0),
      nightFactor: timePhase.nightFactor,
      seasonWeights: currentSeasonWeights,
    });

    actors.weatherScale = profile.weather;
    actors.rainField.density = profile.weather;
    actors.update({
      dt,
      time: clockTime,
      camera,
      waterSim,
      seasonWeights: currentSeasonWeights,
      effect: eff,
      windDir: windDirVec,
      windStrength,
      onFishEat: (f) => emit("onEat", f),
    });

    waterSim.stepSimulation(dt);

    // 5. Update HDR PMREM Sky Environment (IBL), Render Reflection/Refraction FBOs, then PostFX (SSAO + Bloom + ACES)!
    hdrEnv.updateIfNeeded(scene, timePhase);
    const skipRefl = !freshTargets && !camGlide && frameCounter % profile.reflection !== 0;
    renderer.shadowMap.autoUpdate = freshTargets || frameCounter % profile.shadow === 0;
    freshTargets = false;
    waterSim.renderReflectionAndRefraction(scene, camera, controls.target, {
      skipReflection: skipRefl,
      rain: actors.rainField,
      aboveWaterOnly: [campus.lakebedMesh, actors.fishGroup, actors.pelletGroup, actors.weatherGroup],
      underwaterHidden: [actors.weatherGroup],
    });

    postFX.render(scene, camera, {
      aoEnabled: profile.ao,
      exposure: timePhase.exposure,
      bloomStrength: profile.bloom ? timePhase.bloomStrength : 0,
    });
  }

  function enableDance(value) {
    if(!actors)return;
    settings.musicDance=!!value;
    actors.dance.enable(settings.musicDance);
    window.chrome?.webview?.postMessage({type:"dance:listen",payload:settings.musicDance});
  }

  function previewDance(index){
    if(!actors)return;
    actors.dance.preview(index);
    if(index>=0 && !wallpaperLocked)focusLandmark("dance");
    emit("onToast",index>=0 ? "试舞 · "+dances[index]+"，天鹅和鱼群正在集合" : "试舞已结束");
  }

  function init(canvasEl) {
    canvas = canvasEl;
    const urlParams = new URLSearchParams(location.search);
    const isCapture = urlParams.get("capture") === "1";
    window.addEventListener("aiqinghu:pause", e => {
      paused = !!e.detail;
      if(paused && actors)actors.dance.receive({playing:false});
      quality?.reset();
    });
    const options = {antialias:true, alpha:false, preserveDrawingBuffer:isCapture,
      powerPreference:settings.perfMode==="quality" ? "high-performance" : "default"};
    let tier = "lite";
    if (settings.perfMode !== "lite") {
      try {
        const context = canvas.getContext("webgl2",options);
        tier = graphicsTier(context);
        if (tier !== "lite" && !(tier==="software" && settings.perfMode==="auto" && !isCapture)) {
          renderer = new THREE.WebGLRenderer({...options,canvas,context});
        } else context?.getExtension("WEBGL_lose_context")?.loseContext();
      } catch (error) { console.warn("WebGL 2 unavailable",error); }
    }
    if (!renderer) {
      lite = true;
      startLite(canvas,()=>atmosphere,()=>paused);
      return;
    }
    quality = new AdaptivePerformance(isCapture ? "quality" : settings.perfMode, tier);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.localClippingEnabled = true;

    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0xdbe7ef, 0.0042);

    camera = new THREE.PerspectiveCamera(
      CLASSIC_CAMERA.fov,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.25,
      360
    );
    camera.position.copy(CAMERA_PRESETS.classic.pos);

    controls = new OrbitControls(camera, canvas);
    controls.target.copy(CAMERA_PRESETS.classic.target);
    controls.enableDamping = true;
    controls.dampingFactor = 0.075;
    controls.rotateSpeed = 0.62;
    controls.zoomSpeed = 0.88;
    controls.panSpeed = 0.65;
    controls.minDistance = 2.4;
    controls.maxDistance = 145;
    controls.minPolarAngle = 0.0001;
    controls.maxPolarAngle = 1.51;
    controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.PAN,
    };
    controls.update();

    waterSim = new WaterSim3D(renderer);
    campus = new CampusWorld3D(scene);
    hdrEnv = new HDREnvironmentBaker(renderer, campus.sharedUniforms);
    postFX = new PostFX3D(renderer);
    scene.add(waterSim.mesh);
    actors = new ActorsAndWeather3D(scene, campus.sharedUniforms, campus.treeCrownEmitters, campus.lotus.plants);

    if(!isCapture){
      window.addEventListener("dance:pulse",e=>actors.dance.receive(e.detail));
      window.addEventListener("dance:auto",e=>{
        enableDance(e.detail);
        saveSettings(settings);
        emit("onToast",settings.musicDance?"已开启随音乐共舞":"已关闭随音乐共舞");
      });
      window.addEventListener("dance:preview",e=>previewDance(e.detail));
      enableDance(settings.musicDance);
    }
    actors.syncPopulation(settings.counts, settings.size, customFish);
    resolveSeasonTargets();
    currentSeasonWeights = { ...targetSeasonWeights };

    // Optional URL camera/debug parameters for automated visual & physics inspection
    const params = new URLSearchParams(location.search);
    if (params.get("cam") && CAMERA_PRESETS[params.get("cam")]) {
      const p = CAMERA_PRESETS[params.get("cam")];
      glideCameraTo(p.pos, p.target, params.get("cam"), true);
    }
    if (params.get("hideFoliage") === "1") {
      campus.foliageGroup.visible = false;
    }

    onResize();
    bindInputEvents();

    // Seed a couple of gentle initial ripples so the lake greets the user alive
    waterSim.addWorldImpulse(-1.2, 3.8, 0.5, 0.025);
    waterSim.addWorldImpulse(4.4, 1.5, 0.45, -0.020);

    if (!isCapture) {
      requestAnimationFrame(animate);
    }
  }

  function stepSingleFrame(dt) {
    clockTime += dt;
    frameCounter++;
    for (const k of ["spring", "summer", "autumn", "winter"]) {
      const tgt = targetSeasonWeights[k] || 0;
      currentSeasonWeights[k] += (tgt - currentSeasonWeights[k]) * Math.min(1, dt * 2.2);
    }
    updateCamera(dt);
    renderWorld(dt,profiles[3]);
  }

  return {
    init,
    on(ev, fn) {
      if (listeners[ev]) listeners[ev].push(fn);
    },
    getSeasonWeights() {
      return { ...currentSeasonWeights };
    },
    setSeasonMode(mode, instant = false) {
      seasonMode = mode || "auto";
      resolveSeasonTargets();
      if (instant) currentSeasonWeights = { ...targetSeasonWeights };
    },
    setTimeMode(mode) {
      timeMode = mode || "auto";
      if (mode !== "auto") manualLanternOverride = null;
    },
    setAtmosphere(next) {
      atmosphere = { ...atmosphere, ...next };
      resolveSeasonTargets();
    },
    feedBurst() {
      if (!actors || !waterSim) return;
      for(let i=0;i<2;i++){
        let placed=0;
        for(let tries=0;!placed && tries<12;tries++){
          placed=actors.dropFeed(4+Math.random()*6,4.5+Math.random()*6,waterSim);
        }
        if(!placed)actors.dropFeed(5,7,waterSim);
      }
    },

    getRanking() {
      const sorted = (actors ? actors.fishes : [])
        .slice()
        .sort((a, b) => b.eaten - a.eaten || a.name.localeCompare(b.name))
        .slice(0, 10)
        .map((f) => ({
          id: f.id,
          name: f.name,
          species: f.species,
          custom: f.custom,
          eaten: f.eaten,
        }));
      return {
        list: sorted,
        guests: actors ? actors.fishes.length : 0,
        total: actors ? actors.totalEaten : 0,
      };
    },
    previewDance,
    setMusicDance(value) {
      enableDance(value);
      saveSettings(settings);
    },
    danceStatus() {
      const d=actors?.dance;
      if(!d)return "轻量壁纸暂不支持共舞";
      if(d.manual>=0)return "试舞中 · "+dances[d.manual];
      if(!d.enabled)return "自动共舞已关闭";
      if(!window.chrome?.webview)return "开发预览 · 可手动试舞";
      if(d.active)return dances[d.kind]+" · "+Math.round(d.bpm)+" BPM";
      return d.signal.available===false?"等待可用的播放设备":"等待电脑播放音乐";
    },
    performanceInfo() {
      if (lite) return {lite:true,label:"轻量壁纸",fps:15};
      return {lite:false,label:quality.profile.label,fps:quality.limit(wallpaperLocked)};
    },
    getSettings() {
      return JSON.parse(JSON.stringify(settings));
    },
    applySettings(next) {
      const previous = settings.perfMode;
      settings = {
        ...settings,
        ...next,
        counts: { ...settings.counts, ...(next.counts || {}) },
      };
      manualLanternOverride = null;
      saveSettings(settings);
      if (previous !== settings.perfMode) {
        if (lite || settings.perfMode==="lite") { location.reload(); return; }
        quality.select(settings.perfMode);
      }
      if (actors) actors.syncPopulation(settings.counts, settings.size, customFish);
      onResize();
    },
    resetSettings() {
      settings = defaultSettings();
      quality?.select(settings.perfMode);
      enableDance(settings.musicDance);
      manualLanternOverride = null;
      saveSettings(settings);
      if (lite) { location.reload(); return; }
      if (actors) actors.syncPopulation(settings.counts, settings.size, customFish);
      onResize();
    },
    thumbnail(speciesId) {
      return fishLib ? fishLib.thumbnailDataUrl(speciesId, 0) : "";
    },
    bakePreview(speciesId, paintLayer) {
      if (fishLib) return fishLib.bakeFishSprite(speciesId, 0, paintLayer);
      const c = document.createElement("canvas");
      c.width = 256; c.height = 128;
      return c;
    },
    randomFishName() {
      return actors ? actors.randomFishName() : "桂香";
    },
    getCustomFish() {
      return customFish.slice();
    },
    addCustomFish({ name, species, scale, src }) {
      const entry = {
        id: "custom-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
        name: name || (actors ? actors.randomFishName() : "小满"),
        species: species || "koi",
        scale: Number(scale) || 1.0,
        src,
      };
      customFish.unshift(entry);
      saveCustomFish(customFish);
      if (actors) actors.syncPopulation(settings.counts, settings.size, customFish);
      return entry;
    },
    removeCustomFish(id) {
      customFish = customFish.filter((f) => f.id !== id);
      saveCustomFish(customFish);
      if (actors) actors.syncPopulation(settings.counts, settings.size, customFish);
    },
    resetCamera,
    focusLandmark,
    isCameraMoved,
    getActiveCameraPreset() {
      return activePreset;
    },
    stepFrames(count = 60, fixedDt = 1 / 30) {
      for (let i = 0; i < count; i++) stepSingleFrame(fixedDt);
    },
    setFoliageVisible(vis) {
      if (campus) campus.foliageGroup.visible = !!vis;
    },
    setWeatherParticlesVisible(vis) {
      if (actors) {
        actors.weatherGroup.visible = !!vis;
        actors.wildlifeGroup.visible = !!vis;
      }
    },
    snapSurfaceState() {
      if (!campus) return;
      const wWin = currentSeasonWeights.winter || 0;
      const eff = atmosphere.effect || "clear";
      campus.sharedUniforms.uWinterSnow.value = Math.max(wWin * 0.92, eff === "snow" ? 0.88 : 0.0);
      campus.sharedUniforms.uWetness.value = eff === "rain" ? 0.95 : eff === "drizzle" ? 0.58 : 0.0;
    },
    areTexturesLoaded() {
      return texturesReady;
    },
    setSkyDrift(enabled) {
      if (campus && campus.skyMat) {
        campus.skyMat.uniforms.uCloudDrift.value = enabled ? 1.0 : 0.0;
      }
    },
    debugState() {
      return {
        webgl2: renderer ? renderer.capabilities.isWebGL2 : false,
        fps: Math.round(fpsSmooth),
        fishCount: actors ? actors.fishes.length : 0,
        seasonWeights: { ...currentSeasonWeights },
        effect: atmosphere.effect,
        wind: atmosphere.wind,
        wallpaperLocked,
        activePreset,
        cameraPos: camera ? camera.position.toArray().map((v) => Number(v.toFixed(3))) : null,
        cameraTarget: controls ? controls.target.toArray().map((v) => Number(v.toFixed(3))) : null,
        rigidChildCount: campus ? campus.rigidGroup.children.length : 0,
      };
    },
  };
}

window.AiqingLake = createAiqingLakeEngine();
window.dispatchEvent(new CustomEvent("aiqinghu:engine-ready"));
