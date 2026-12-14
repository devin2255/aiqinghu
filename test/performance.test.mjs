import test from "node:test";
import assert from "node:assert/strict";
import {AdaptivePerformance, graphicsTier, pixelRatio, profiles} from "../web/world3d/performance.js";

function feed(g, fps, seconds, start=0, desktop=false) {
  let time=start;
  for(let i=0;i<fps*seconds;i++){
    time+=1000/fps;
    const elapsed=g.next(time,desktop);
    if(elapsed)g.sample(time,elapsed,3,desktop);
  }
  return time;
}
test("brief stalls do not switch presets, sustained load steps down and recovery waits",()=>{
  const g=new AdaptivePerformance("auto");
  let t=feed(g,20,3);
  assert.equal(g.profile.id,"balanced");
  t=feed(g,20,3,t);
  assert.equal(g.profile.id,"smooth");
  t=feed(g,60,20,t);
  assert.equal(g.profile.id,"smooth");
  feed(g,60,15,t);
  assert.equal(g.profile.id,"balanced");
});
test("wallpaper honors the intentional 30 Hz ceiling at different display refresh rates",()=>{
  for(const hz of [60,75,120,144]){
    const g=new AdaptivePerformance("auto");
    let n=0;
    for(let i=1;i<=hz*10;i++) if(g.next(i*1000/hz,true)) n++;
    assert.ok(Math.abs(n-300)<2);
    g.reset();
    feed(g,hz,30,0,true);
    assert.equal(g.profile.id,"balanced");
  }
});
test("manual choices stay fixed, the lowest tier caps both weather and pixel cost",()=>{
  for(const p of profiles){
    const g=new AdaptivePerformance(p.id);
    feed(g,10,35);
    assert.equal(g.profile,p);
    assert.ok(pixelRatio(p,3840,2160,2)**2*3840*2160<=p.maxPixels+1);
  }
  const g=new AdaptivePerformance("auto");
  feed(g,12,15);
  assert.equal(g.profile.id,"eco");
  assert.equal(g.limit(true),24);
  assert.ok(g.profile.weather<.5 && !g.profile.bloom);
  g.reset();
  assert.ok(g.next(120000,true)<50);
});
test("graphics capability checks cover missing HDR, software rasterizers and iGPUs",()=>{
  const gpu=name=>({getExtension:()=>({}),getParameter:()=>name});
  assert.equal(graphicsTier(null),"lite");
  assert.equal(graphicsTier({getExtension:()=>null}),"lite");
  assert.equal(graphicsTier(gpu("ANGLE SwiftShader")),"software");
  assert.equal(graphicsTier(gpu("Intel UHD 620")),"smooth");
  assert.equal(graphicsTier(gpu("GeForce")),"balanced");
});
