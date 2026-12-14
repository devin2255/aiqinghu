import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { CampusWorld3D } from "../web/world3d/campus-world-3d.js";
import { WaterSim3D } from "../web/world3d/water-sim-3d.js";
import { Group, MeshBasicMaterial, PerspectiveCamera, Raycaster, Vector3 } from "../web/vendor/three.module.min.js";

import {
  CLASSIC_CAMERA,
  LAKE_SHORE_3D,
  GRASS_ISLAND_3D,
  BAMBOO_ISLET_3D,
  PHOTO,
  fromPhoto,
  fitLakeView,
  pointInPoly2D,
  PAVILION_PLATFORM_3D,
  PAVILION_3D,
  ARCH_BRIDGE_3D,
  AVENUE_BRIDGE_3D,
  PLANE_AVENUE_3D,
  AVENUE_APPROACHES_3D,
  AVENUE_ROWS_3D,
  avenueDistance,
  isAvenueBank,
  COURT_3D,
  courtPoint,
  insideCourt,
  isBridgePier,
  STEPPING_STONES_3D,
  FOOTBRIDGE_3D,
  WATER_DOMAIN,
  unprojectScreenToPlane,
  worldToWaterUV,
  signedDistToShore,
  lakeBedDepthAt,
  isNavigableWater3D,
  waterSteeringForce3D,
  randomOpenWater3D,
} from "../web/world3d/lake-layout-3d.js";

const require = createRequire(import.meta.url);
const PondSeasons = require("../web/seasons.js");
const FishRenderer = require("../web/fish-renderer.js");

test("3D Camera & Ray-Plane Unprojection: maps center screen onto Y=0 lake basin", () => {
  assert.equal(CLASSIC_CAMERA.pos.length, 3);
  assert.equal(CLASSIC_CAMERA.target.length, 3);
  const center = unprojectScreenToPlane(0.5, 0.58, 0.0);
  const foreground = unprojectScreenToPlane(0.5, 0.78, 0.0);
  assert.equal(center.y, 0.0);
  const [cx, , cz] = CLASSIC_CAMERA.pos;
  const [tx, ty, tz] = CLASSIC_CAMERA.target;
  const axis = unprojectScreenToPlane(0.5, 0.5, ty);
  assert.ok(Math.hypot(axis.x - tx, axis.z - tz) < 1e-6, "center ray must pass through target");
  assert.ok(signedDistToShore(center.x, center.z) > 1);
  assert.ok(signedDistToShore(foreground.x, foreground.z) > 1);
  assert.ok(Math.hypot(center.x - cx, center.z - cz) > Math.hypot(foreground.x - cx, foreground.z - cz) + 5);
});

test("Classic view frames the pavilion, gray bridge, avenue and both stepping-stone spurs", () => {
  const { pos, target } = CLASSIC_CAMERA;
  const width=2048, height=1196, aspect=width/height;
  const {fov}=fitLakeView(aspect);
  const camera = new PerspectiveCamera(fov, aspect, 0.25, 360);
  camera.position.set(...pos);
  camera.lookAt(...target);
  camera.updateMatrixWorld();
  function screen(x, y, z) {
    const q = new Vector3(x, y, z).project(camera);
    assert.ok(q.z > -1 && q.z < 1);
    return [(q.x + 1) / 2, (1 - q.y) / 2];
  }
  // Centres of all 42 stones in the elevated screenshot, in stable disc order.
  const ref=[
    [475,556],[458,529],[452,502],[463,477],[488,453],[528,443],[575,437],
    [623,430],[673,421],[720,417],[754,424],[748,406],[780,442],[810,462],
    [836,481],[860,502],[884,524],[905,548],[925,575],[953,601],[996,620],
    [1049,629],[1102,631],[1150,624],[1111,669],[1117,708],[1124,749],[778,385],
    [1196,616],[1244,609],[1293,604],[1340,598],[1391,597],[1401,626],[1436,588],
    [1418,658],[1440,692],[1464,727],[1516,747],[1413,740],[1410,779],[1411,818]
  ];
  function error({x,y,z},[u,v]){
    const [sx,sy]=screen(x,y,z);
    return Math.hypot(sx*width-u,sy*height-v);
  }
  const errors=STEPPING_STONES_3D.map((stone,i)=>error(stone,ref[i]));
  assert.ok(Math.max(...errors)<10);
  assert.ok(errors.reduce((a,b)=>a+b,0)/errors.length<4);
  // Roof finial, central arch on the near face, and the wooden footbridge.
  assert.ok(error({...PAVILION_3D,y:PAVILION_3D.y+6.4*PAVILION_3D.scale},[255,219])<18);
  const b=AVENUE_BRIDGE_3D;
  assert.ok(error({x:b.x+Math.sin(b.angle)*b.width/2,y:.12,z:b.z+Math.cos(b.angle)*b.width/2},[887,91])<8);
  assert.ok(error({x:FOOTBRIDGE_3D.x0,y:FOOTBRIDGE_3D.y,z:FOOTBRIDGE_3D.z0},[1554,757])<34);
  const row = PLANE_AVENUE_3D.map(([x, z]) => {
    assert.ok(signedDistToShore(x, z) < -2.31, "tree stands on the walk");
    return screen(x, 0.96, z);
  });
  assert.ok(row[0][0] > 0.50 && row[0][0] < 0.57);
  assert.ok(row.filter(([u]) => u < 1).length >= 9);
  for (let i = 1; i < row.length; i++) {
    assert.ok(row[i][0] > row[i - 1][0] && row[i][1] > row[i - 1][1]);
  }
});

test("Bridge piers obstruct fish and waves while all three arches stay open", () => {
  for (const b of [ARCH_BRIDGE_3D, AVENUE_BRIDGE_3D]) {
    for (const t of [-0.285, -0.145, 0, 0.145, 0.285]) {
      const x = b.x + b.span * t * Math.cos(b.angle);
      const z = b.z - b.span * t * Math.sin(b.angle);
      const pier = Math.abs(t) === 0.145;
      assert.equal(isBridgePier(x, z), pier);
      if (b === AVENUE_BRIDGE_3D) assert.equal(isNavigableWater3D(x, z, 0.25), !pier);
      if (pier) {
        const push = {};
        assert.ok(isBridgePier(x, z, 0.32, push));
        assert.equal(isBridgePier(x + push.x, z + push.z, 0.31), false);
      }
    }
  }
});

test("3D Stepping Stones: all 42 circular concrete discs have positive gaps and submerged pillars", () => {
  assert.equal(STEPPING_STONES_3D.length, 42);
  for (let i = 0; i < STEPPING_STONES_3D.length; i++) {
    const a = STEPPING_STONES_3D[i];
    assert.ok(a.r >= 0.27 && a.r <= 0.55, `stone #${i} radius out of metric bounds: ${a.r}`);
    assert.ok(a.pillarRadius > 0.08 && a.pillarRadius < a.r * 0.4);

    for (let j = i + 1; j < STEPPING_STONES_3D.length; j++) {
      const b = STEPPING_STONES_3D[j];
      const dist = Math.hypot(a.x - b.x, a.z - b.z);
      assert.ok(
        dist > (a.r + b.r) * 0.99,
        `stones #${i} and #${j} overlap: dist=${dist}, rSum=${a.r + b.r}`
      );
    }
  }
});

test("3D Navigable Water & SDF: open lake is navigable; shore land, pavilion terrace & 42 pillars are blocked", () => {
  assert.ok(LAKE_SHORE_3D.length >= 20);
  assert.ok(PAVILION_PLATFORM_3D.length === 5);
  assert.ok(ARCH_BRIDGE_3D.span > 3.0);
  assert.ok(FOOTBRIDGE_3D.width > 1.0);

  // Open central foreground water
  assert.equal(isNavigableWater3D(0.0, 6.5, 0.45), true);
  assert.ok(lakeBedDepthAt(0.0, 6.5) < -1.0, "central lakebed should be >1m deep");

  // Far north campus land behind 3-arch bridge
  assert.equal(isNavigableWater3D(0.0, -30.0, 0.45), false);
  assert.ok(signedDistToShore(0.0, -30.0) < 0);

  // Hexagonal pavilion center on cantilevered concrete terrace
  assert.equal(isNavigableWater3D(PAVILION_3D.x, PAVILION_3D.z, 0.1), false);

  // Every single one of the 42 submerged concrete pillars blocks fish clipping
  for (const st of STEPPING_STONES_3D) {
    assert.equal(
      isNavigableWater3D(st.x, st.z, 0.35),
      false,
      `pillar #${st.index} must reject fish center`
    );
  }
});

test("3D Hydrodynamic Steering & Water UV Domain: pushes away from pillars and maps inside [0,1]", () => {
  const st = STEPPING_STONES_3D[18];
  const f = waterSteeringForce3D(st.x + 0.25, st.z);
  assert.ok(f.fx > 0.5, `expected strong +X repulsion away from pillar #18, got fx=${f.fx}`);

  for (let k = 0; k < 25; k++) {
    const pt = randomOpenWater3D();
    assert.equal(isNavigableWater3D(pt.x, pt.z, 0.45), true);
    const uv = worldToWaterUV(pt.x, pt.z);
    assert.ok(uv.u > 0.02 && uv.u < 0.98 && uv.v > 0.02 && uv.v < 0.98);
  }
  assert.ok(WATER_DOMAIN.width >= 56 && WATER_DOMAIN.depth >= 50);
});

test("FishRenderer & PondSeasons: 7 sculpted species metadata and 4-season resolution", () => {
  assert.equal(FishRenderer.SPECIES.length, 7);
  const def = FishRenderer.defaults();
  assert.ok(def.koi >= 15 && def.goldfish > 0 && def.betta > 0);

  for (const s of ["spring", "summer", "autumn", "winter"]) {
    const w = PondSeasons.resolve(new Date(), "Asia/Shanghai", 32.6255, s);
    assert.equal(w[s], 1);
  }
});

test("Aerial frame includes the outer pool and preserves the island and upper-left inlet", () => {
  const bounds = points => [0, 1].flatMap(i => {
    const vals = points.map(p => p[i] / PHOTO.scale + PHOTO.origin[i]);
    return [Math.min(...vals), Math.max(...vals)];
  });
  for (const [bank, expected] of [
    [LAKE_SHORE_3D, [41, 573, 32, 396]],
    [GRASS_ISLAND_3D, [102, 329, 201, 358]],
  ]) {
    bounds(bank).forEach((v, i) => assert.ok(Math.abs(v - expected[i]) < 2));
    for (const [x, z] of bank) {
      const { u, v } = worldToWaterUV(x, z);
      assert.ok(u > 0.02 && u < 0.98 && v > 0.02 && v < 0.98);
    }
  }
  for (const p of [[93,132],[114,92],[137,84],[160,60],[185,41],[217,54],[408,218],[493,210]]) {
    assert.ok(signedDistToShore(...fromPhoto(...p)) > 0.4, `expected water at ${p}`);
  }
  for (const p of [[65,145],[144,61],[195,92],[160,238],[208,274],[308,336],[480,270]]) {
    assert.ok(signedDistToShore(...fromPhoto(...p)) < -0.4, `expected land at ${p}`);
  }
});

test("A continuous navigable channel follows the back of the island", () => {
  const channel = [
    [100,195],[87,221],[90,241],[110,277],[151,318],[206,353],
    [258,373],[292,370],[316,353],[341,331],[378,292],
  ];
  for (let i = 1; i < channel.length; i++) {
    for (let j = 0; j <= 20; j++) {
      const pixel = channel[i].map((p, k) => p + (channel[i - 1][k] - p) * j / 20);
      const [x, z] = fromPhoto(...pixel);
      assert.ok(isNavigableWater3D(x, z, 0.45), `channel blocked at ${pixel}`);
      assert.ok(lakeBedDepthAt(x, z) < 0);
    }
  }
  for (const [u, v] of [[211,344],[206,341],[284,363],[99,235],[202,76]]) {
    const [x, z] = fromPhoto(u, v);
    const normal = {};
    const sd = signedDistToShore(x, z, normal);
    assert.ok(sd > 0);
    assert.ok(signedDistToShore(x + normal.x * 0.1, z + normal.z * 0.1) > sd);
    const { fx, fz } = waterSteeringForce3D(x, z);
    if (sd < 1.8) assert.ok(fx * normal.x + fz * normal.z > 0);
  }
  const { x, z } = BAMBOO_ISLET_3D;
  assert.ok(lakeBedDepthAt(x, z) > 0);
});

test("The stepping stones clear both banks and the short footbridge lands on the island", () => {
  for (const st of STEPPING_STONES_3D) {
    assert.ok(signedDistToShore(st.x, st.z) >= st.r, `disc ${st.index} intersects land`);
  }
  const { x0, z0, x1, z1 } = FOOTBRIDGE_3D;
  assert.ok(signedDistToShore(x0, z0) > 0.5);
  assert.ok(pointInPoly2D(x1, z1, GRASS_ISLAND_3D));
  const last = STEPPING_STONES_3D[38];
  const gap = Math.hypot(last.x - x0, last.z - z0) - last.r;
  assert.ok(gap >= 0 && gap < 0.25);
});

test("The aerial view frames both banks on wide and narrow windows without stretching", () => {
  for (const aspect of [21/9, 16/9, 741/426, 920/560, 4/3, 1, 9/16]) {
    const { fov, target, pos } = fitLakeView(aspect);
    const halfHeight = pos[1] * Math.tan(fov * Math.PI / 360);
    const halfWidth = halfHeight * aspect;
    for (const [x, z] of [...LAKE_SHORE_3D, ...GRASS_ISLAND_3D]) {
      assert.ok(Math.abs(x - target[0]) < halfWidth);
      assert.ok(Math.abs(z - target[2]) < halfHeight);
    }
    if (aspect === 741 / 426) {
      assert.ok(Math.abs(halfWidth * 2 / PHOTO.scale - 741) < 1e-6);
      assert.ok(Math.abs(halfHeight * 2 / PHOTO.scale - 426) < 1e-6);
    }
  }
});


test("both avenue approaches meet the bridge axis at full deck width with no parallel lakeside path",()=>{
  const mats={concrete:new MeshBasicMaterial(),concreteDisc:new MeshBasicMaterial()};
  const world=Object.assign(Object.create(CampusWorld3D.prototype),{rigidGroup:new Group(),streetLampBulbs:[],mats});
  world._buildAvenue();
  const b=AVENUE_BRIDGE_3D;
  const roads=world.rigidGroup.children;
  assert.equal(roads.length,2);
  for(const [i,road] of roads.entries()){
    const side=i===0 ? -1 : 1;
    const p=road.geometry.attributes.position;
    for(const [j,offset] of [0,.6,2.1].entries()){
      const [x,z]=AVENUE_APPROACHES_3D[i][j];
      assert.ok(Math.abs(x-b.x-side*Math.cos(b.angle)*(b.span/2+offset))<1e-6);
      assert.ok(Math.abs(z-b.z+side*Math.sin(b.angle)*(b.span/2+offset))<1e-6);
    }
    const [x,z]=AVENUE_APPROACHES_3D[i][1];
    assert.ok(Math.abs((p.getX(0)+p.getX(1))/2-x)<1e-5);
    assert.ok(Math.abs((p.getZ(0)+p.getZ(1))/2-z)<1e-5);
    assert.ok(Math.abs(Math.hypot(p.getX(1)-p.getX(0),p.getZ(1)-p.getZ(0))-b.width)<1e-5);
  }
  world._buildStoneEmbankmentAndPromenade();
  const path=world.rigidGroup.children.find(o=>o.material===mats.concrete);
  const used=new Set(path.geometry.index.array);
  let grassSegments=0;
  for(let i=1;i<LAKE_SHORE_3D.length;i++){
    const [x,z]=LAKE_SHORE_3D[i], [u,v]=LAKE_SHORE_3D[i-1];
    const lawn=isAvenueBank((x+u)/2,(z+v)/2);
    if(lawn)grassSegments++;
    assert.equal(used.has(2*i-1)&&used.has(2*i),!lawn);
  }
  assert.ok(grassSegments>10 && grassSegments<LAKE_SHORE_3D.length/2);
});

test("two rows of planes flank the same road and stay off the water and pavement",()=>{
  assert.equal(AVENUE_ROWS_3D.length,2);
  for(const [i,row] of AVENUE_ROWS_3D.entries()){
    assert.ok(row.length>12);
    for(const [x,z] of row){
      const setback=avenueDistance(x,z)-AVENUE_BRIDGE_3D.width/2;
      assert.ok(setback>.45 && setback<.7);
      assert.ok(signedDistToShore(x,z)<-2.3);
    }
    // Check which side of the long straight the last tree stands on.
    const [a,b]=fromPhoto(342,389),[c,d]=fromPhoto(294,433);
    const [x,z]=row.at(-1);
    assert.equal(Math.sign((c-a)*(z-b)-(d-b)*(x-a)),i ? 1 : -1);
  }
});

test("court exclusion follows both rotated sidelines and baselines with clearance for crowns",()=>{
  const u=COURT_3D.length/2,v=COURT_3D.width/2;
  for(const a of [-1,1])for(const b of [-1,1]){
    assert.ok(insideCourt(...courtPoint(a*(u-.01),b*(v-.01))));
    for(const p of [courtPoint(a*(u+2),b*v),courtPoint(a*u,b*(v+2))]){
      assert.ok(!insideCourt(...p));
      assert.ok(insideCourt(...p,3));
    }
  }
});


test("the hall-side pool extends to both sides of the opening, leaving its banks dry",()=>{
  for(const uv of [[558,216],[554,235],[525,252],[511,271],[499,291],[482,310]]){
    const [x,z]=fromPhoto(...uv);
    assert.ok(isNavigableWater3D(x,z,.65), "missing pool at "+uv);
    assert.ok(lakeBedDepthAt(x,z)<-.35);
  }
  for(const uv of [[522,213],[484,275],[539,283],[507,312],[584,224]]){
    assert.ok(signedDistToShore(...fromPhoto(...uv))<-.45,"flooded land at "+uv);
  }
});

test("all three vaults are clear through the mesh, fish domain and wave texture",()=>{
  const b=AVENUE_BRIDGE_3D, cos=Math.cos(b.angle), sin=Math.sin(b.angle);
  const mat=new MeshBasicMaterial();
  const world=Object.assign(Object.create(CampusWorld3D.prototype),{
    rigidGroup:new Group(),streetLampBulbs:[],interactiveTargets:{bridgeMeshes:[]},
    mats:{stoneWall:mat,graniteBridge:mat,concreteDisc:mat}
  });
  world._buildAvenue();
  world._buildStoneEmbankmentAndPromenade();
  world._buildThreeArchStoneBridge(b);
  world.rigidGroup.updateMatrixWorld(true);
  const water=new WaterSim3D({
    getContext:()=>({getExtension:()=>null}),getRenderTarget:()=>null,
    getClearAlpha:()=>1,getClearColor:c=>c,setClearColor(){},setRenderTarget(){},clear(){}
  });
  const {data,width,height}=water.obstacleTex.image;
  const obstacle=(x,z)=>{
    const {u,v}=worldToWaterUV(x,z);
    return data[4*(Math.floor(v*height)*width+Math.floor(u*width))];
  };
  const dir=new Vector3(-sin,0,-cos);
  for(const ratio of [-.285,0,.285]){
    const axis=new Vector3(b.x+cos*b.span*ratio,0,b.z-sin*b.span*ratio);
    for(let i=-60;i<=80;i++){
      const {x,z}=axis.clone().addScaledVector(dir,i/10);
      assert.ok(isNavigableWater3D(x,z,.45));
      assert.ok(lakeBedDepthAt(x,z)<0);
      assert.equal(obstacle(x,z),255);
    }
    for(const y of [-.575,-.18,.04,.35]){
      const origin=axis.clone().addScaledVector(dir,-3).setY(y);
      const ray=new Raycaster(origin,dir,0,6);
      assert.equal(ray.intersectObject(world.rigidGroup,true).length,0,"blocked vault "+ratio+" height "+y);
    }
  }
  for(const ratio of [-.145,.145]){
    assert.equal(obstacle(b.x+cos*b.span*ratio,b.z-sin*b.span*ratio),0);
  }
});
