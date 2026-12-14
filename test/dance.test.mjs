import test from "node:test";
import assert from "node:assert/strict";
import {Group,Object3D} from "../web/vendor/three.module.min.js";
import {LakeDance,slot,swanDuet} from "../web/world3d/lake-dance.js";
import {swimClearance} from "../web/world3d/swim-navigation-3d.js";
import {ActorsAndWeather3D} from "../web/world3d/actors-weather-3d.js";
import {SwanPair,swanPose} from "../web/world3d/swans-3d.js";
import {safeSwanPose} from "../web/world3d/swan-route-3d.js";
import {planLotusBeds} from "../web/world3d/lotus-3d.js";

const empty={fishes:[],globalSizeMul:1};
test("live audio cycles through the four dances, ripples once per accent and fades on signal loss",()=>{
  const d=new LakeDance(),seen=new Set();
  let ripples=0;
  const water={addWorldImpulse(){ripples++;}};
  for(let i=0;i<1200;i++){
    d.receive({playing:true,bpm:120,energy:.55,beat:Math.floor(i/10),bass:.75});
    d.tick(.05,empty,water);
    seen.add(d.kind);
  }
  assert.deepEqual([...seen],[2,1,0,3]);
  assert.ok(ripples>=115 && ripples<=120);
  assert.ok(Math.abs(d.bpm-120)<1);
  for(let i=0;i<22;i++)d.tick(.05,empty);
  assert.ok(!d.active && d.amount>0);
  for(let i=0;i<60;i++)d.tick(.05,empty);
  assert.equal(d.amount,0);
});

test("disable ignores live data, allows timed preview and never strands old actors",()=>{
  const d=new LakeDance();
  d.enable(false);
  d.receive({playing:true});
  d.tick(.05,empty);
  assert.equal(d.active,false);
  d.preview(0);
  const lake={fishes:[{x:7,z:5}],globalSizeMul:1};
  d.tick(.05,lake);
  assert.ok(d.active && d.target(lake.fishes[0]));
  d.tick(.05,empty);
  assert.equal(d.cast.size,0);
  for(let i=0;i<1380;i++)d.tick(.05,empty);
  assert.equal(d.manual,-1);
  assert.equal(d.amount,0);
});

test("paths clear the shore and pylons, with two swimming depths at the crossing",()=>{
  for(let k=0;k<4;k++)for(let beat=0;beat<105;beat+=.25){
    for(let i=0;i<38;i++){
      const p=slot(k,i,38,beat);
      assert.ok(swimClearance(p.x,p.z)>.8 && p.depth>.12);
    }
    const [a,b]=swanDuet({kind:k,beat});
    assert.ok(Math.hypot(a.x-b.x,a.z-b.z)>1.7);
  }
  const a=slot(1,0,36,0),b=slot(1,18,36,0);
  assert.ok(Math.hypot(a.x-b.x,a.z-b.z)<.32 && Math.abs(a.depth-b.depth)>.35);
});

test("fish assemble, close a gap left by a distant swimmer, and keep eating during a dance",()=>{
  const world=Object.create(ActorsAndWeather3D.prototype);
  const fishes=Array.from({length:34},(_,i)=>({
    mesh:new Object3D(),mat:{userData:{fishUniforms:{uSwimPhase:{value:0},uSwimAmp:{value:1},uTurnBend:{value:0}}}},
    x:7+3*Math.sin(i),y:-.25,z:5+3*Math.cos(i),heading:0,baseLen:.55,indivScale:1,
    cruiseDepth:-.22,swimPhase:0,speed:.58,baseSpeed:.68,turnRate:0,wanderPhase:i,wakeTimer:0,burstTimer:0,eaten:0
  }));
  Object.assign(world,{fishes,globalSizeMul:1,totalEaten:0,pelletGroup:new Group(),pellets:[],dance:new LakeDance()});
  world._initPellets();
  const dt=.05;
  let time=0;
  for(const k of [2,1,0,3]){
    world.dance.preview(k);
    for(let i=0;i<280;i++){
      if(i===116)Object.assign(fishes[0],{x:18,z:8});
      world.dance.tick(dt,world,null);
      time+=dt;
      world._updatePelletsAndFish(dt,time,null,{summer:1});
    }
    assert.ok(world.dance.cast.size>=32);
    assert.equal(world.dance.target(fishes[0]),null);
    for(const f of world.dance.cast.keys()){
      const p=world.dance.target(f);
      assert.ok(Math.hypot(f.x-p.x,f.z-p.z)<.25);
    }
  }
  const f=fishes[1];
  world.pellets.push({x:f.x+.22*Math.cos(f.heading),z:f.z+.22*Math.sin(f.heading),y:0,age:0,angle:0,size:1});
  world._updatePelletsAndFish(dt,time+dt,null,{summer:1});
  assert.equal(world.totalEaten,1);
});

test("both swans finish a dive, meet without clipping, and return to their original patrol",()=>{
  let seed=718;
  const plants=planLotusBeds(()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296));
  const pair=new SwanPair(new Group(),plants);
  assert.equal(pair.birds.length,2);
  let time=0;
  while(swanPose(0,time,pair.route).dive<.9 && time<180)time+=.1;
  assert.ok(time<180);
  pair.update(time);
  const d=new LakeDance();
  d.preview(0);
  let joined=false,raised=false;
  for(let i=0;i<1300;i++){
    d.tick(.05,empty);
    pair.update(time+=.05,null,d);
    if(i===0)assert.ok(!pair.anchor);
    if(!pair.anchor)continue;
    joined=true;
    for(const pose of pair.pair){
      assert.ok(safeSwanPose(pose,plants));
      if(pose.wing>.8)raised=true;
    }
  }
  assert.ok(joined && raised);
  d.preview(-1);
  for(let i=0;i<180;i++){
    d.tick(.05,empty);
    pair.update(time+=.05,null,d);
  }
  assert.ok(!pair.anchor);
});
