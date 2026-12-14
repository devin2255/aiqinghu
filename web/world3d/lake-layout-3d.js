// Plan traced in the frame of 爱情湖真实图片收集/image.png (741 × 426).
// +X points right, +Z down the image. One common scale preserves the aspect
// ratio. The scale is estimated from the disc pitch, not a ground survey.
export const PHOTO = { width: 741, height: 426, scale: 0.16, origin: [240, 154] };
export function fromPhoto(u, v) {
  return [(u - PHOTO.origin[0]) * PHOTO.scale, (v - PHOTO.origin[1]) * PHOTO.scale];
}

// Elevated reference: matched to the 42 disc centres, pavilion and bridge
// openings in the 2048 x 1196 screenshot. The orbit pivot is on the water.
export const CLASSIC_CAMERA = {
  fov: 35,
  aspect: 16 / 9,
  pos: [-13.051, 19.704, 4.780],
  target: [13.454, 0, 10.016],
};

// Match the aerial image at its native aspect, keeping the full lake in
// view on narrow screens. Use the same horizontal scale for all presets.
export function fitLakeView(aspect) {
  const tanHalf = Math.tan(CLASSIC_CAMERA.fov * Math.PI / 360);
  const height = Math.max(PHOTO.height, PHOTO.width / aspect);
  const fov = 360 / Math.PI * Math.atan(tanHalf * height / PHOTO.height);
  const [x, z] = fromPhoto(PHOTO.width / 2, PHOTO.height / 2);
  const altitude = PHOTO.height * PHOTO.scale / (2 * tanHalf);
  return { fov, target: [x, 0, z], pos: [x, altitude, z + 0.028] };
}

// Exact analytical ray-plane unprojection from normalized screen [0..1, 0..1]
// onto horizontal world plane Y = planeY under CLASSIC_CAMERA (16:9).
export function unprojectScreenToPlane(nx, ny, planeY = 0.0) {
  const [ex, ey, ez] = CLASSIC_CAMERA.pos;
  const [tx, ty, tz] = CLASSIC_CAMERA.target;
  // Forward, right, up basis vectors
  let fx = tx - ex, fy = ty - ey, fz = tz - ez;
  const fl = Math.hypot(fx, fy, fz);
  fx /= fl; fy /= fl; fz /= fl;

  // right = normalize(cross(f, [0,1,0])) = normalize([ -fz, 0, fx ])
  let rx = -fz, ry = 0, rz = fx;
  const rl = Math.hypot(rx, ry, rz);
  rx /= rl; rz /= rl;

  // up = cross(r, f)
  const ux = ry * fz - rz * fy;
  const uy = rz * fx - rx * fz;
  const uz = rx * fy - ry * fx;

  const tanHalf = Math.tan((CLASSIC_CAMERA.fov * Math.PI) / 360);
  const ndcX = (nx * 2 - 1) * CLASSIC_CAMERA.aspect * tanHalf;
  const ndcY = (1 - ny * 2) * tanHalf;

  const dx = fx + rx * ndcX + ux * ndcY;
  const dy = fy + ry * ndcX + uy * ndcY;
  const dz = fz + rz * ndcX + uz * ndcY;

  const t = Math.abs(dy) > 1e-5 ? (planeY - ey) / dy : 30.0;
  const clampedT = Math.max(4.0, Math.min(180.0, t));
  return {
    x: ex + dx * clampedT,
    y: planeY,
    z: ez + dz * clampedT,
    dist: clampedT,
  };
}

// Control points follow the masonry, not the shadows or the edges of tree
// crowns. The short stretches under the upper and right tree belts are inferred.
const OUTER = [
  [90,90], [101,86],
  [119,83], [131,77], [140,81], [146,79], [150,67], [153,55],
  [161,45], [174,36], [188,32], [201,37], [210,44], [222,46],
  [232,55], [246,65], [263,78], [274,88], [284,104], [301,112],
  [321,114], [341,113], [357,110], [380,115], [401,130], [422,136],
  [446,140], [467,142], [479,150], [485,162], [488,187], [497,202],
  // Pass the north abutment, then follow the outer pool in front of the
  // white hall. The straight edge follows the facade in image.png. The
  // two tapered ends under the crowns are inferred, not surveyed.
  [498,209], [508,220], [522,228], [535,222], [545,207],
  [558,196], [566,201], [573,215], [572,235], [564,247],
  [522,288], [482,325], [471,331], [460,330], [458,324],
  // Return along the avenue trees and through the south abutment. No
  // segment crosses the channel, so the lawn, walls and simulation agree.
  [479,304], [487,285], [491,275], [497,264], [490,255],
  [472,241], [461,243], [451,251], [429,259], [416,267],
  [410,284], [400,294], [382,305], [360,328], [339,347], [312,368],
  [285,388], [269,396], [247,395], [224,389], [200,378], [183,365],
  [168,344], [145,325], [117,301], [101,285], [89,272], [84,258], [78,247],
  [62,232], [47,219], [41,207], [42,197], [49,180], [54,167],
  [67,156], [77,149], [81,142],
];

// The long grass island has a scalloped north bank, a blunter eastern end,
// and a continuous channel between its back wall and the campus road.
const ISLAND = [
  [104,222], [110,210], [122,201], [138,201], [156,205], [175,217],
  [190,222], [207,221], [220,227], [233,236], [247,243], [262,258],
  [280,266], [293,276], [302,288], [321,298], [329,309], [328,326],
  [320,340], [305,353], [289,358], [272,356], [251,349], [231,339],
  [210,331], [190,314], [163,305], [143,296], [128,284], [117,264],
  [106,251], [102,236],
];

function trace(points) {
  return points.map(([u, v]) => fromPhoto(u, v));
}

// Cut each corner once, preserving both ends of the straight bridge opening.
function roundedBank(points, closed) {
  const bank = [];
  for (let i = 0; i < points.length; i++) {
    const [x, z] = points[i];
    if (!closed && (i === 0 || i === points.length - 1)) {
      bank.push(fromPhoto(x, z));
      continue;
    }
    for (const offset of [-1, 1]) {
      const [a, b] = points[(i + offset + points.length) % points.length];
      bank.push(fromPhoto(x + 0.2 * (a - x), z + 0.2 * (b - z)));
    }
  }
  return bank;
}
export const LAKE_SHORE_3D = roundedBank(OUTER, false);
export const GRASS_ISLAND_3D = roundedBank(ISLAND, true);
export const PAVILION_PLATFORM_3D = trace([
  [347,112], [383,117], [385,142], [373,154], [347,149],
]);
const [px, pz] = fromPhoto(370.5, 134);
export const PAVILION_3D = { x: px, y: 0.44, z: pz, radius: 2.08, scale: 0.72 };

// The yellow bridge is in front of the court and left of the bamboo in
// image4/image5. Its precise ends under the tree crowns are inferred.
function archBridge([ax, az], [bx, bz], width) {
  return {
    x: (ax + bx) / 2, y: 0, z: (az + bz) / 2,
    span: Math.hypot(bx - ax, bz - az),
    width, angle: Math.atan2(az - bz, bx - ax),
  };
}
export const ARCH_BRIDGE_3D = archBridge(LAKE_SHORE_3D[0], LAKE_SHORE_3D.at(-1), 3.25);

// One road. The two approaches start at opposite ends of the bridge and
// follow its tangent before bending along the shore. All distances are in metres.
const northLanding=fromPhoto(499.4,213.2), southLanding=fromPhoto(474.2,245.4);
export const AVENUE_BRIDGE_3D=archBridge(northLanding,southLanding,3.2);
const bridgeDir=[Math.cos(AVENUE_BRIDGE_3D.angle),-Math.sin(AVENUE_BRIDGE_3D.angle)];
function approach(landing,side,bends){
  const along = d=>landing.map((v,i)=>v+side*d*bridgeDir[i]);
  const points=[landing,along(.6),along(2.1)];
  if(side>0){
    // Ease around the bulge in the bank. Both kerbs and both rows of trees
    // follow this same curve, tangent to the deck and the next straight.
    const a=points[2], b=along(4.1), c=fromPhoto(462,279), d=fromPhoto(450,290);
    for(let i=1;i<=14;i++){
      const t=i/14, s=1-t;
      points.push(a.map((v,j)=>s**3*v+3*s*s*t*b[j]+3*s*t*t*c[j]+t**3*d[j]));
    }
  }
  return points.concat(trace(bends));
}
export const AVENUE_APPROACHES_3D=[
  approach(northLanding,-1,[[526,180],[554,157],[664,91],[795,18]]),
  approach(southLanding,1,[[402,334],[342,389],[294,433],[219,502]]),
];
export function avenueDistance(x,z) {
  let best=Infinity;
  for(const points of AVENUE_APPROACHES_3D) for(let i=1;i<points.length;i++){
    const [a,b]=points[i-1],dx=points[i][0]-a,dz=points[i][1]-b;
    const t=Math.min(1,Math.max(0,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz)));
    best=Math.min(best,Math.hypot(x-a-dx*t,z-b-dz*t));
  }
  return best;
}

// The inside row starts past the tight bend, where there is sufficient lawn.
// Measure spacing along the road so both rows follow every change in direction.
function avenueRow(points,offset,start,stop) {
  const trees=[];
  let station=start, distance=0;
  for(let i=1;i<points.length;i++){
    const [x,z]=points[i-1], dx=points[i][0]-x,dz=points[i][1]-z;
    const length=Math.hypot(dx,dz);
    while(station<=Math.min(stop,distance+length)){
      const t=(station-distance)/length;
      trees.push([x+t*dx+offset*dz/length,z+t*dz-offset*dx/length]);
      station+=2.65;
    }
    distance+=length;
  }
  return trees;
}
const treeOffset=AVENUE_BRIDGE_3D.width/2+.62;
const [northRoad,southRoad]=AVENUE_APPROACHES_3D;
export const PLANE_AVENUE_3D=avenueRow(southRoad,treeOffset,2.0,42);
export const AVENUE_ROWS_3D=[
  [...avenueRow(northRoad,-treeOffset,3.6,9.3).reverse(),...PLANE_AVENUE_3D],
  [...avenueRow(northRoad,treeOffset,4.55,7.3).reverse(),...avenueRow(southRoad,-treeOffset,6.25,42)],
];

// Retain the low stone coping but leave the whole strip behind it unpaved.
const [lawnMinX,lawnMinZ]=fromPhoto(268,162);
export function isAvenueBank(x,z){return x>lawnMinX && z>lawnMinZ;}

// The court is rotated relative to both the aerial and the lake.
const [courtX,courtZ]=fromPhoto(-18,64);
export const COURT_3D={x:courtX,z:courtZ,angle:1.02,length:32,width:14};
const courtCos=Math.cos(COURT_3D.angle), courtSin=Math.sin(COURT_3D.angle);
export function courtPoint(u,v){
  return [courtX+u*courtCos+v*courtSin,courtZ-u*courtSin+v*courtCos];
}
export function insideCourt(x,z,clearance=0){
  const dx=x-courtX,dz=z-courtZ;
  return Math.abs(dx*courtCos-dz*courtSin)<=COURT_3D.length/2+clearance &&
    Math.abs(dx*courtSin+dz*courtCos)<=COURT_3D.width/2+clearance;
}

const bridgePiers = [ARCH_BRIDGE_3D, AVENUE_BRIDGE_3D].map(bridge => ({
  ...bridge, cos: Math.cos(bridge.angle), sin: Math.sin(bridge.angle),
}));

// Exact distance to the two oriented pier boxes under each arch bridge.
export function bridgePierDistance(x,z,best,normal){
  for(const b of bridgePiers){
    const dx=x-b.x,dz=z-b.z;
    const along=dx*b.cos-dz*b.sin, across=dx*b.sin+dz*b.cos;
    const offset=along-Math.sign(along||1)*b.span*.145;
    const u=Math.abs(offset)-b.span*.033,v=Math.abs(across)-b.width*.52;
    if(Math.max(u,v)>=best)continue;
    const d=u>0 && v>0?Math.sqrt(u*u+v*v):Math.max(u,v);
    if(d>=best)continue;
    best=d;
    if(normal){
      const a=Math.sign(offset||1)*(u>0 && v>0?u/d:+(u>=v));
      const c=Math.sign(across||1)*(u>0 && v>0?v/d:+(v>u));
      normal.x=a*b.cos+c*b.sin;
      normal.z=c*b.cos-a*b.sin;
    }
  }
  return best;
}

// The two inner piers run the full depth of each bridge. Leave all three
// openings clear for both the wave solver and the fish.
export function isBridgePier(x, z, margin = 0, correction = null) {
  for (const b of bridgePiers) {
    const dx = x - b.x, dz = z - b.z;
    const along = dx * b.cos - dz * b.sin;
    const across = dx * b.sin + dz * b.cos;
    const offset = along - Math.sign(along || 1) * b.span * 0.145;
    const side = b.span * 0.033 + margin - Math.abs(offset);
    const end = b.width * 0.52 + margin - Math.abs(across);
    if (side <= 0 || end <= 0) continue;
    if (correction) {
      const u = side < end ? Math.sign(offset || 1) * side : 0;
      const v = side < end ? 0 : Math.sign(across || 1) * end;
      correction.x = u * b.cos + v * b.sin;
      correction.z = v * b.cos - u * b.sin;
    }
    return true;
  }
  return false;
}

const [ix, iz] = fromPhoto(202, 93);
export const BAMBOO_ISLET_3D = {
  x: ix, y: 0, z: iz, rx: 3.4, rz: 2.25, wallTopY: 0.54,
};

export const DISC_TOP_Y = 0.34;
export const DISC_THICKNESS = 0.11;
// Keep stable indices for the perched birds, pick targets and stone ripples.
// Short branches at the four bends are separate from the main crossing.
const discs = trace([
  [340,156], [346,154], [352,153], [358,154], [363,157],
  [365,162], [365,168], [366,174], [367,180], [367,186], [364,190], [369.5,190.5],
  [359,193], [354,196], [349,198.5], [344,201], [338.5,203], [333,204.5],
  [327.5,206], [322,208], [317.5,212], [315,217.5], [313.5,223], [314,228.5],
  [307,222.5], [300.5,221.5], [294,220.5], [374,194],
  [315,234], [315,239.5], [315,245], [315,250.5], [314,256], [308.5,255],
  [315,261.5], [303,255], [297.5,255], [292,255], [287.5,259],
  [290.5,249.5], [285,247], [279.5,245],
]);

export const STEPPING_STONES_3D = discs.map(([x, z], index) => {
  let pitch = Infinity;
  for (const [sx, sz] of discs) {
    if (sx !== x || sz !== z) pitch = Math.min(pitch, Math.hypot(sx - x, sz - z));
  }
  const r = Math.min(0.52, pitch * 0.445);
  return { index, x, y: DISC_TOP_Y, z, r, pillarRadius: r * 0.31 };
});

const [fx, fz] = fromPhoto(285.3, 261.3);
const [tx, tz] = fromPhoto(277, 267);
export const FOOTBRIDGE_3D = { x0: fx, z0: fz, x1: tx, z1: tz, y: 0.38, width: 1.34 };

// Give the GPU enough padding on all four sides, including the back channel.
export const WATER_DOMAIN = {
  minX: -37, maxX: 57, minZ: -24, maxZ: 44,
  get width() { return this.maxX - this.minX; },
  get depth() { return this.maxZ - this.minZ; },
};

export function worldToWaterUV(x, z) {
  return {
    u: (x - WATER_DOMAIN.minX) / WATER_DOMAIN.width,
    v: (z - WATER_DOMAIN.minZ) / WATER_DOMAIN.depth,
  };
}

// Precompute the segments once. Both the CPU fish controller and the GPU
// water/bed mask sample this field frequently, including 512² initial texels.
function makeRing(points, hole) {
  const edges = points.map(([x, z], i) => {
    const [x2, z2] = points[(i + 1) % points.length];
    const dx = x2 - x, dz = z2 - z;
    return { x, z, dx, dz, z2, invLen2: 1 / (dx * dx + dz * dz) };
  });
  return { edges, hole };
}

const rings = [
  makeRing(LAKE_SHORE_3D, false),
  makeRing(GRASS_ISLAND_3D, true),
  makeRing(PAVILION_PLATFORM_3D, true),
  makeRing(Array.from({ length: 32 }, (_, i) => {
    const a = i * Math.PI / 16;
    return [ix + Math.cos(a) * BAMBOO_ISLET_3D.rx, iz + Math.sin(a) * BAMBOO_ISLET_3D.rz];
  }), true),
];

export function pointInPoly2D(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[i], [bx, bz] = poly[j];
    if ((az > z) !== (bz > z) && x < ax + (bx - ax) * (z - az) / (bz - az)) inside = !inside;
  }
  return inside;
}

// Positive on water. Optional normal points locally into the water, including
// on the far side of an island where steering toward the lake centre fails.
export function signedDistToShore(x, z, normal) {
  let best = Infinity, nx = 0, nz = 0, water = true;
  for (const ring of rings) {
    let inside = false;
    for (const e of ring.edges) {
      const rx = x - e.x, rz = z - e.z;
      if ((e.z > z) !== (e.z2 > z) && rx < e.dx * rz / e.dz) inside = !inside;
      const t = Math.min(1, Math.max(0, (rx * e.dx + rz * e.dz) * e.invLen2));
      const dx = rx - e.dx * t, dz = rz - e.dz * t;
      const d2 = dx * dx + dz * dz;
      if (d2 < best) {
        best = d2;
        nx = dx;
        nz = dz;
        if (d2 < 1e-16 && normal) {
          const sign = ring.hole ? -1 : 1;
          normal.x = -e.dz * Math.sqrt(e.invLen2) * sign;
          normal.z = e.dx * Math.sqrt(e.invLen2) * sign;
        }
      }
    }
    if (inside === ring.hole) water = false;
  }
  const distance = Math.sqrt(best) * (water ? 1 : -1);
  if (normal && best >= 1e-16) {
    normal.x = nx / distance;
    normal.z = nz / distance;
  }
  return distance;
}

export function lakeBedDepthAt(x, z, sd = signedDistToShore(x, z)) {
  if (sd <= 0) return 0.15;
  const shelf = Math.min(1.0, sd / 3.6);
  const smooth = shelf * shelf * (3 - 2 * shelf);
  const micro = 0.06 * Math.sin(x * 0.45 + z * 0.35) + 0.04 * Math.cos(x * 0.8 - z * 0.6);
  return -(0.32 + smooth * 1.08 + micro);
}

export function isNavigableWater3D(x, z, margin = 0.45) {
  if (signedDistToShore(x, z) < margin || isBridgePier(x, z, margin)) return false;
  for (const st of STEPPING_STONES_3D) {
    if (Math.hypot(x - st.x, z - st.z) < st.pillarRadius + margin * 0.72) return false;
  }
  return true;
}

export function waterSteeringForce3D(x, z) {
  const n = {};
  const sd = signedDistToShore(x, z, n);
  const push = sd <= 0 ? 3.2 : 2 * Math.pow(Math.max(0, 1 - sd / 1.8), 1.5);
  let fx = n.x * push, fz = n.z * push;
  for (const st of STEPPING_STONES_3D) {
    const dx = x - st.x, dz = z - st.z;
    const d = Math.hypot(dx, dz), avoidR = st.pillarRadius + 0.88;
    if (d < avoidR && d > 1e-4) {
      const strength = Math.pow((avoidR - d) / avoidR, 1.35) * 2.8;
      fx += (dx / d) * strength;
      fz += (dz / d) * strength;
    }
  }
  return { fx, fz };
}

export function randomOpenWater3D(rand = Math.random, preferForeground = false) {
  for (let i = 0; i < 80; i++) {
    const x = preferForeground ? 1.8 + rand() * 10 : WATER_DOMAIN.minX + rand() * WATER_DOMAIN.width;
    const z = preferForeground ? 3.4 + rand() * 8.8 : WATER_DOMAIN.minZ + rand() * WATER_DOMAIN.depth;
    if (isNavigableWater3D(x, z, 0.85)) return { x, z };
  }
  return { x: 0.0, z: 5.0 };
}
