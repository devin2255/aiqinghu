import test from "node:test";
import assert from "node:assert/strict";
import { Vector2, Vector4, PerspectiveCamera, Color, Group, Matrix4, Object3D, Vector3, Box3 } from "../web/vendor/three.module.min.js";
import { LotusGarden, planLotusBeds, freeLotusSite } from "../web/world3d/lotus-3d.js";
import { resolveLighting } from "../web/world3d/lighting-3d.js";
import { rainCover, RainField, RAIN_MODES } from "../web/world3d/rain-3d.js";
import { worldToWaterUV, ARCH_BRIDGE_3D, AVENUE_BRIDGE_3D, FOOTBRIDGE_3D, PAVILION_3D } from "../web/world3d/lake-layout-3d.js";
import { CLASSIC_CAMERA, DISC_TOP_Y, lakeBedDepthAt, signedDistToShore, isNavigableWater3D, STEPPING_STONES_3D } from "../web/world3d/lake-layout-3d.js";
import { SPECIES_3D_PROFILES, buildSculptedFishGeometry } from "../web/world3d/fish-models-3d.js";
import { ActorsAndWeather3D, FEED_COUNT, scatterFeed } from "../web/world3d/actors-weather-3d.js";
import { moveFish, swimClearance } from "../web/world3d/swim-navigation-3d.js";
import { planSwanRoute, safeSwanPose } from "../web/world3d/swan-route-3d.js";
import { SwanPair, swanPose } from "../web/world3d/swans-3d.js";
import { makeSparrow, poseSparrow } from "../web/world3d/sparrow-3d.js";
import { WaterSim3D, waveClock } from "../web/world3d/water-sim-3d.js";

function seeded(a=1314) {
  return ()=>{
    a=(a+0x6d2b79f5)|0;
    let t=Math.imul(a^(a>>>15),1|a);
    t=(t+Math.imul(t^(t>>>7),61|t))^t;
    return ((t^(t>>>14))>>>0)/4294967296;
  };
}

test("full-grown lotus disks clear every neighbour, structure and shoreline",()=>{
  const beds=planLotusBeds(seeded());
  assert.ok(beds.length>500 && beds.filter(p=>p.flower).length>=24);
  for(const [i,p] of beds.entries()){
    assert.ok(freeLotusSite(p.x,p.z,p.r));
    for(let j=0;j<i;j++){
      const q=beds[j];
      assert.ok(Math.hypot(p.x-q.x,p.z-q.z) >= p.r+q.r+.026);
    }
  }
});

test("moving petals and leaf edges stay within reserved space and above the highest crest",()=>{
  // The geometric test needs the actual instance matrices, but no DOM or texture rasterization.
  const ctx=new Proxy({createRadialGradient:()=>({addColorStop(){}})},{get:(o,k)=>o[k]??(()=>{})});
  const saved=globalThis.document;
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  let garden;
  try { garden=new LotusGarden(new Group(),seeded()); }
  finally { if (saved===undefined) delete globalThis.document; else globalThis.document=saved; }
  const v=new Vector3(),m=new Matrix4();
  const p0=garden.plants.find(p=>!p.raised);
  for (const growth of [.036,.22,.65,1]) for (const t of [.2,1.05,2.1,3.4]) {
    garden.update(t,2,growth,0,{time:.17,rings:[{x:p0.x+.2,z:p0.z,start:0,power:.139}]});
    for(const p of garden.plants) {
      const mesh=p.flower?garden.flowers[p.index%2]:garden.leaves[p.variant];
      mesh.getMatrixAt(p.flower?p.index>>1:p.index,m);
      const a=mesh.geometry.attributes.position;
      let yMin=Infinity,maxSq=0;
      for(let i=0;i<a.count;i++){
        v.fromBufferAttribute(a,i).applyMatrix4(m);
        yMin=Math.min(yMin,v.y);
        maxSq=Math.max(maxSq,(v.x-p.x)**2+(v.z-p.z)**2);
      }
      assert.ok(yMin>.012,"edge below wave crest: "+yMin);
      assert.ok(maxSq<=p.r**2,"projection beyond reserved radius: "+Math.sqrt(maxSq));
    }
  }
  garden.update(0,0,0,0);
  assert.equal(garden.group.visible,false);
});

test("all fish have finite geometry with distinct indexed skin, fins and eyes",()=>{
  for(const species of Object.keys(SPECIES_3D_PROFILES)){
    const g=buildSculptedFishGeometry(species);
    for(const a of Object.values(g.attributes)) assert.ok(a.array.every(Number.isFinite),species);
    assert.deepEqual(g.groups.map(g=>g.materialIndex),[0,1,2]);
    assert.equal(g.groups.reduce((n,g)=>n+g.count,0),g.index.count);
    assert.ok(g.index.array.every(i=>i<g.attributes.position.count));
  }
});

test("fish swim with continuous turns, respect the bed and feed near the mouth",()=>{
  const world=Object.create(ActorsAndWeather3D.prototype);
  const uniforms={uSwimPhase:{value:0},uSwimAmp:{value:1},uTurnBend:{value:0}};
  const f={mesh:new Object3D(),mat:{userData:{fishUniforms:uniforms}},x:5,y:-.17,z:7,heading:0,
    baseLen:.74,indivScale:1,cruiseDepth:-.22,swimPhase:0,speed:.58,baseSpeed:.68,
    turnRate:0,wanderPhase:.7,wakeTimer:0,burstTimer:0,eaten:0};
  Object.assign(world,{fishes:[f],globalSizeMul:1,totalEaten:0,pelletGroup:new Group(),
    pellets:[{x:5.34,y:0,z:7,age:0,angle:0,size:1}]});
  world._initPellets();
  world._syncGrains();
  assert.equal(world.grains.count,1);
  for(let k=0;k<1800;k++){
    const heading=f.heading;
    world._updatePelletsAndFish(1/30,k/30,null,{summer:1});
    assert.ok(Math.abs(f.heading-heading)<=4.2/30);
    assert.ok(signedDistToShore(f.x,f.z)>.25);
    assert.ok(f.y<-.1 && f.y>lakeBedDepthAt(f.x,f.z));
    assert.ok(Math.abs(uniforms.uTurnBend.value)<=1);
    assert.ok(f.mesh.quaternion.toArray().every(Number.isFinite));
  }
  assert.equal(world.totalEaten,1);
  assert.equal(world.grains.count,0);
  assert.equal(world.pellets.length,0);

  // Given a choice, eat at the mouth before turning back toward a grain by the tail.
  const ahead={x:5.3,z:7,age:0,angle:0,size:1};
  const behind={...ahead,x:4.89};
  Object.assign(f,{x:5,y:-.17,z:7,heading:0});
  world.pellets.push(behind,ahead);
  world._updatePelletsAndFish(1/30,61,null,{summer:1});
  assert.deepEqual(world.pellets,[behind]);
  assert.equal(world.grains.count,1);
});

test("perched sparrow feet meet the stone, wings extend in flight and fold on landing",()=>{
  const sp={...makeSparrow(),state:"perched",timer:5,hopPhase:0,flightDur:1,flightT:0};
  poseSparrow(sp,0,1,0);
  const box=new Box3().setFromObject(sp.group);
  assert.ok(Math.abs(box.min.y-DISC_TOP_Y)<.004);
  assert.ok(!sp.wingL.visible && sp.left.visible);
  sp.state="flying";sp.fromPos=sp.group.position.clone();sp.toPos=new Vector3(6,DISC_TOP_Y,2);
  poseSparrow(sp,.5,.5,0);
  assert.ok(sp.wingL.visible && !sp.left.visible && sp.group.position.y>1);
  poseSparrow(sp,.5,1,0);
  assert.equal(sp.state,"perched");
  assert.ok(sp.group.position.distanceTo(sp.toPos)<1e-6);
  assert.ok(!sp.wingR.visible && sp.right.visible);
});

test("water clock advances equally at different refresh rates and bounds catch-up",()=>{
  for(const fps of [24,30,60,75,90,120,144]){
    let total=0, carry=0;
    for(let i=0;i<fps*3;i++){
      const clock=waveClock(carry,1/fps);
      carry=clock.remainder;
      total+=clock.steps;
    }
    assert.equal(total,180);
  }
  assert.equal(waveClock(0,10).steps,6);
});

test("water merges nearby rings and preserves a strong splash during a shower",()=>{
  const water=Object.assign(Object.create(WaterSim3D.prototype),{time:0,pendingImpulses:[],rings:[]});
  water.addWorldImpulse(5,7,.45,-.032);
  water.addWorldImpulse(5.07,7,.45,.014);
  assert.equal(water.rings.length,1);
  for(let i=0;i<17;i++)water.addWorldImpulse(6+i*.65,7,.28,.016);
  assert.ok(water.rings.length<=10 && water.rings.some(r=>r.x===5 && r.power<0));
});


test("a click scatters 15 distinct grains even by the shore or a stepping stone",()=>{
  assert.equal(FEED_COUNT,15);
  const st=STEPPING_STONES_3D[8];
  const random=seeded();
  for(const [x,z] of [[5,7],[-10,9.87],[0,-14.61],[10,-6.5],[st.x,st.z+st.r+.03]]){
    assert.ok(isNavigableWater3D(x,z,.25));
    for(let n=0;n<25;n++){
      const handful=scatterFeed(x,z,FEED_COUNT,random);
      assert.equal(handful.length,15);
      for(const [i,p] of handful.entries()){
        assert.ok(isNavigableWater3D(p.x,p.z,.25));
        assert.ok(Math.hypot(p.x-x,p.z-z)<.46);
        for(const q of handful.slice(0,i))assert.ok(Math.hypot(p.x-q.x,p.z-q.z)>=.057);
      }
    }
  }
  assert.deepEqual(scatterFeed(st.x,st.z),[]);
});

test("repeated feed clicks share a bounded mesh and expired food disappears",()=>{
  const world=Object.assign(Object.create(ActorsAndWeather3D.prototype),{
    pelletGroup:new Group(),pellets:[],fishes:[]
  });
  world._initPellets();
  let splashes=0;
  const water={addWorldImpulse(){splashes++}};
  assert.equal(world.dropFeed(-70,70,water),0);
  assert.ok(world.grains.geometry.parameters.radius<=.016);
  for(let i=1;i<=15;i++){
    assert.equal(world.dropFeed(5,7,water),15);
    assert.equal(world.grains.count,Math.min(i,12)*15);
    assert.equal(world.grains.count,world.pellets.length);
    assert.equal(world.pelletGroup.children.length,1);
    assert.equal(splashes,i);
  }
  world._updatePelletsAndFish(17,17,null,{summer:1});
  assert.equal(world.grains.count,0);
  assert.equal(world.pellets.length,0);
});

test("rain, snow, fog and overcast suppress all solar paths including at twilight",()=>{
  for(const time of ["dawn","noon","dusk","night","fast"]){
    for(const hour of time==="fast" ? Array.from({length:48},(_,i)=>i/2) : [0]){
      const clear=resolveLighting(time,hour/1.4,"clear");
      assert.ok(clear.sunIntensity>0 && clear.sunColor.r>0 && clear.causticStrength>0);
      for(const effect of ["rain","drizzle","snow","flurry","fog","overcast"]){
        const light=resolveLighting(time,hour/1.4,effect);
        assert.equal(light.sunIntensity,0);
        assert.deepEqual(light.sunColor.toArray(),[0,0,0]);
        assert.equal(light.causticStrength,0);
        assert.ok(light.hemiIntensity>0 && light.skyTop.b>0);
        assert.equal(light.nightFactor,clear.nightFactor);
        assert.ok(light.cloudiness>clear.cloudiness);
      }
      assert.deepEqual(resolveLighting(time,hour/1.4,"clear"),clear);
    }
  }
  for(const effect of ["rain","drizzle","snow"]){
    const sky=time=>resolveLighting(time,0,effect).skyHorizon;
    assert.ok(sky("dawn").b>sky("night").b && sky("dusk").b<sky("noon").b);
    assert.ok(sky("dawn").r/sky("dawn").b < sky("dusk").r/sky("dusk").b);
  }
});

test("rain stops on decks, stones and grown leaves even over swimmable water",()=>{
  const water=new WaterSim3D({
    getContext:()=>({getExtension:()=>null}),getRenderTarget:()=>null,
    getClearAlpha:()=>1,getClearColor:c=>c,setClearColor(){},setRenderTarget(){},clear(){}
  });
  const image=water.obstacleTex.image;
  const plants=[{x:5,z:7,r:.42,raised:true,lift:.34}];
  const grown=rainCover(image,plants,1), dormant=rainCover(image,plants,0);
  const heightAt=({top,width,height},x,z)=>{
    const {u,v}=worldToWaterUV(x,z);
    return top[Math.floor(v*height)*width+Math.floor(u*width)];
  };
  assert.equal(heightAt(dormant,5,7),0);
  assert.ok(heightAt(grown,5,7)>.34);
  assert.ok(heightAt(grown,-35,-22)>0);
  for(const p of [ARCH_BRIDGE_3D,AVENUE_BRIDGE_3D,PAVILION_3D,...STEPPING_STONES_3D]){
    assert.ok(heightAt(grown,p.x,p.z)>0);
  }
  const b=FOOTBRIDGE_3D;
  assert.ok(heightAt(grown,(b.x0+b.x1)/2,(b.z0+b.z1)/2)>0);
});

test("rain flight and wave share one point and clock across the contact frame",()=>{
  const image={width:128,height:128,data:new Uint8Array(128*128*4).fill(255)};
  const sky=new Color(0xa7b7c0),wind={x:.8,y:.6};
  const field=new RainField([],seeded());
  const update=(dt,effect)=>field.update(dt,image,effect,wind,.65,0,sky);
  const stats={};
  for(const effect of ["rain","drizzle"]){
    update(0,effect);
    const count=field.streaks.geometry.instanceCount;
    assert.equal(count,RAIN_MODES[effect].count);
    const d=field.drops.array,m=field.motion.array;
    let energy=0,speed=0,hits=0,contact=-1;
    for(let i=0;i<count*4;i+=4){
      if(d[i+2]<0 && d[i+2]>-.04 && m[i+3]===0)contact=i;
      if(d[i+2]>=0 && m[i+3]===0)hits++;
      energy+=d[i+3];
      speed-=m[i+1];
    }
    stats[effect]={count,hits,energy:energy/count,speed:speed/count};
    assert.ok(contact>=0 && m[contact]>0 && m[contact+1]<0);
    const [x,z,age,e]=d.slice(contact,contact+4);
    update(.05,effect);
    assert.equal(d[contact],x);
    assert.equal(d[contact+1],z);
    assert.equal(d[contact+3],e);
    assert.ok(d[contact+2]>0 && Math.abs(d[contact+2]-age-.05)<1e-6);
  }
  for(const key of Object.keys(stats.rain))assert.ok(stats.rain[key]>stats.drizzle[key],key);
  update(.05,"clear");
  assert.equal(field.streaks.visible,false);
  assert.equal(field.renderImpacts(),null);
});

test("rain and snow retain clear-air visibility without restoring solar light",()=>{
  for(const time of ["dawn","noon","dusk","night"]){
    const clear=resolveLighting(time,0,"clear");
    for(const weather of ["rain","drizzle","snow","flurry"]){
      const p=resolveLighting(time,0,weather);
      assert.equal(p.fogDensity,clear.fogDensity);
      assert.equal(p.sunIntensity,0);
      assert.ok(p.bloomStrength<clear.bloomStrength);
      assert.ok(p.exposure>=clear.exposure && p.exposure<2);
      if(time==="noon"){
        const sky=p.skyHorizon.clone().convertLinearToSRGB();
        assert.ok(Math.abs(sky.r-sky.b)<.04);
      }
    }
    assert.ok(resolveLighting(time,0,"fog").fogDensity>clear.fogDensity*5);
  }
});

test("both swans clear the shore, stones, full-grown lotus and each other",()=>{
  const beds=planLotusBeds(seeded(412));
  const path=planSwanRoute(beds);
  assert.ok(path);
  const camera=new PerspectiveCamera(CLASSIC_CAMERA.fov,16/9,.25,360);
  camera.position.set(...CLASSIC_CAMERA.pos);
  camera.lookAt(...CLASSIC_CAMERA.target);
  camera.updateMatrixWorld();
  const pt=new Vector3();
  for(let i=0;i<3600;i++){
    const t=i*.25;
    const a=swanPose(0,t,path),b=swanPose(1,t,path);
    // The birds approach side by side to bow. Check the actual bills separately.
    assert.ok(Math.hypot(a.x-b.x,a.z-b.z)>1.0);
    for(const p of [a,b]){
      assert.ok(Math.abs(Math.hypot(p.fx,p.fz)-1)<1e-6);
      assert.ok(p.speed>.14 && p.speed<.70);
      assert.ok(signedDistToShore(p.x,p.z)>2);
      assert.ok(safeSwanPose(p,beds));
      for(const d of STEPPING_STONES_3D){
        const r=p.depth>.4?d.pillarRadius*1.08+.30:d.r+.32;
        assert.ok((d.x-p.x)**2+(d.z-p.z)**2>r*r);
      }
      pt.set(p.x,0,p.z).project(camera);
      assert.ok(Math.abs(pt.x)<.92 && Math.abs(pt.y)<.92);
    }
  }
});

test("articulated swans stay at the waterline and pulse once per bill contact",()=>{
  const root=new Group(),swans=new SwanPair(root),pulses=[];
  assert.equal(root.children.length,2);
  const uniforms={uSwans:{value:[new Vector4(),new Vector4()]},uSwim:{value:new Vector2()}};
  const water={surfaceMat:{uniforms},addWorldImpulse(x,z){pulses.push([x,z]);}};
  for(let i=0;i<=300;i++){
    swans.update(i*.08,water);
    for(const [j,bird] of swans.birds.entries()){
      const {position}=bird.group;
      const {x,y}=uniforms.uSwans.value[j];
      assert.ok(position.x===x && position.z===y && Math.abs(position.y)<.016);
      assert.ok(uniforms.uSwim.value.getComponent(j)>0);
      assert.ok(bird.neck.attributes.position.array.every(Number.isFinite));
      assert.ok(bird.neck.attributes.normal.array.every(Number.isFinite));
      assert.ok(bird.tip.y>-.1);
    }
  }
  assert.equal(pulses.length,2);
  for(const [x,z] of pulses)assert.ok(isNavigableWater3D(x,z,.4));
});

test("fish leave a head-on post, a bank and the tight platform corner without repeated stalls",()=>{
  const s=STEPPING_STONES_3D[26];
  const n={};
  const sd=signedDistToShore(-10,9.87,n);
  const bankX=-10-n.x*sd,bankZ=9.87-n.z*sd;
  for(const fps of [20,30,60,120]){
    for(const [x,z,heading] of [
      [s.x,s.z-.55,Math.PI/2],
      [bankX+n.x*.41,bankZ+n.z*.41,Math.atan2(-n.z,-n.x)],
      [18.88+1.5*Math.cos(3.36),1.5*Math.sin(3.36),3.36+Math.PI],
    ]){
      const f={x,z,heading,speed:1.3,turnRate:0,wanderPhase:.7};
      let stopped=0,travel=0;
      for(let i=0;i<fps*3;i++){
        const prev={...f};
        moveFish(f,1/fps,.74,heading,1.35,3.45);
        const step=Math.hypot(f.x-prev.x,f.z-prev.z);
        stopped=step*fps<.09?stopped+1:0;
        assert.ok(stopped/fps<.3,"pinned at "+x+","+z);
        assert.ok(step*fps<1.4 && Math.abs(f.heading-prev.heading)*fps<4.2);
        assert.ok(swimClearance(f.x,f.z)>.20);
        travel+=step;
      }
      assert.ok(travel>1.35 && Math.hypot(f.x-x,f.z-z)>.65);
    }
  }
});

test("both swans pass below the caps, surface beyond the row, then dive in open water",()=>{
  const pair=new SwanPair(new Group(),planLotusBeds(seeded(8)));
  const uniforms={uSwans:{value:[new Vector4(),new Vector4()]},uSwim:{value:new Vector2()}};
  const water={surfaceMat:{uniforms},addWorldImpulse(){}};
  const flags=[new Set(),new Set()],v=new Vector3();
  let minBill=Infinity;
  for(let i=0;i<=2300;i++){
    const t=i*.1;
    pair.update(t,water);
    minBill=Math.min(minBill,pair.birds[0].tip.distanceTo(pair.birds[1].tip));
    for(const [j,bird] of pair.birds.entries()){
      const {x,y,z}=bird.group.position;
      if(y<-.58){
        assert.equal(uniforms.uSwim.value.getComponent(j),0);
        if(Math.hypot(x-14.44,z-8.2)<.12)flags[j].add("out");
        if(Math.hypot(x-12.76,z-8.96)<.12)flags[j].add("return");
        if(Math.hypot(x-10.2,z-10.88)<.12)flags[j].add("cross");
        if(x<7)flags[j].add("open");
      }
      if(y>-.02 && z>12.8 && flags[j].has("cross"))flags[j].add("surface");
      if(z<6 || x<8)continue;
      const posts=STEPPING_STONES_3D.filter(s=>Math.hypot(x-s.x,z-s.z)<2.1);
      bird.group.updateMatrixWorld(true);
      bird.group.traverse(mesh=>{
        if(!mesh.isMesh)return;
        const vertices=mesh.geometry.attributes.position;
        for(let k=0;k<vertices.count;k+=5){
          v.fromBufferAttribute(vertices,k).applyMatrix4(mesh.matrixWorld);
          assert.ok(v.y>-.95);
          for(const s of posts){
            const r2=(s.x-v.x)**2+(s.z-v.z)**2;
            assert.ok(r2>(s.pillarRadius*1.08)**2);
            if(r2<s.r**2)assert.ok(v.y<.23);
          }
        }
      });
    }
  }
  assert.ok(minBill>.06 && minBill<.24);
  for(const f of flags)assert.deepEqual([...f],["out","return","cross","surface","open"]);
});

test("a blocked diving lane causes both birds to route around it",()=>{
  const plants=[{x:10.2,z:10.88,r:.5}];
  const path=planSwanRoute(plants);
  assert.ok(path);
  for(let t=0;t<90;t+=.2)for(const i of [0,1]){
    const p=swanPose(i,t,path);
    assert.equal(p.gate,0);
    assert.ok(safeSwanPose(p,plants));
  }
});

test("both swans visit the avenue side and the bridge on the surface, including in summer",()=>{
  const camera=new PerspectiveCamera(35,16/9,.25,360);
  camera.position.set(-3.1,4.65,7.45);
  camera.lookAt(9.2,.23,7.44);
  camera.updateMatrixWorld();
  const v=new Vector3();
  for(const beds of [[],planLotusBeds(seeded(1314)),planLotusBeds(seeded(412))]){
    const path=planSwanRoute(beds);
    for(const j of [0,1]){
      let seconds=0,bridge=Infinity,nearBank=false;
      for(let t=0;t<=230;t+=.25){
        const p=swanPose(j,t,path);
        v.set(p.x,.5-p.depth,p.z).project(camera);
        assert.ok(Math.max(Math.abs(v.x),Math.abs(v.y))<.94);
        if(p.dive>0 || p.x<21)continue;
        seconds+=.25;
        bridge=Math.min(bridge,Math.hypot(p.x-AVENUE_BRIDGE_3D.x,p.z-AVENUE_BRIDGE_3D.z));
        if(p.z>13.8 && p.x>26)nearBank=true;
      }
      assert.ok(seconds>65 && bridge<6.1 && nearBank);
    }
  }
});

test("a blocked far crossing preserves the safe near crossing",()=>{
  const path=planSwanRoute([{x:14.44,z:8.20,r:.25}]);
  assert.ok(path);
  for(const j of [0,1]){
    let dives=0;
    for(let t=0;t<80;t+=.1){
      const p=swanPose(j,t,path);
      assert.ok(p.x<13);
      if(p.gate>.95)dives++;
    }
    assert.ok(dives>10);
  }
});
