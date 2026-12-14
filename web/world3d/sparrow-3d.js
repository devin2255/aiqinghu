import * as THREE from "../vendor/three.module.min.js";
import { DISC_TOP_Y } from "./lake-layout-3d.js";

const plumage = new THREE.MeshStandardMaterial({vertexColors:true, roughness:.79});
// Fine barbs follow the rest surface even while the neck turns or the wings flap.
plumage.onBeforeCompile=shader=>{
  shader.vertexShader="varying vec3 vFeather;\n"+shader.vertexShader.replace(
    "#include <begin_vertex>","#include <begin_vertex>\nvFeather=position;");
  shader.fragmentShader="varying vec3 vFeather;\n"+shader.fragmentShader.replace(
    "#include <color_fragment>",`#include <color_fragment>
    vec3 p=vFeather*632.;
    float shaft=p.y+.61*p.z+.28*p.x+sin(.25*p.x+p.y*.14)*.94;
    float fine=sin(shaft*2.4)*cos(.77*p.x+sin(shaft))+.57*cos(shaft*4.+sin(p.x*.41));
    float detail=1.-smoothstep(.28,1.94,fwidth(shaft));
    diffuseColor.rgb*=1.+.134*fine*detail+.062*cos(shaft*.52)*sin(.29*p.x+.32*p.z);`);
};
const warm = new THREE.Color();
const cool = new THREE.Color();
const mix = (a,b,t) => warm.set(a).lerp(cool.set(b),THREE.MathUtils.clamp(t,0,1));

// Merge the surfaces sharing each joint. Axes are forward, up and left.
function section() {
  const position=[], color=[], indices=[];
  function form(x,y,z,a,b,c,paint,roll=0,yaw=0,taper=0,n=12) {
    const geo=new THREE.SphereGeometry(1,n,Math.max(6,Math.round(n*.67)));
    const p=geo.attributes.position, v=new THREE.Vector3();
    const rot=new THREE.Euler(0,yaw,roll,"YXZ"), start=position.length/3;
    for(let i=0;i<p.count;i++){
      v.fromBufferAttribute(p,i);
      const dye=typeof paint==="function" ? paint(v) : warm.set(paint);
      const down=1+.041*Math.cos(19*v.x+9*v.y)*Math.sin(27*v.y-4*v.z);
      color.push(dye.r*down,dye.g*down,dye.b*down);
      const width=1+v.x*taper;
      v.set(v.x*a, v.y*width*b, v.z*width*c).applyEuler(rot);
      position.push(v.x+x,v.y+y,v.z+z);
    }
    for(const k of geo.index.array) indices.push(start+k);
    geo.dispose();
  }
  function finish(parent,x=0,y=0,z=0) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position",new THREE.Float32BufferAttribute(position,3));
    geo.setAttribute("color",new THREE.Float32BufferAttribute(color,3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo,plumage);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.position.set(x,y,z);
    parent.add(mesh);
    return mesh;
  }
  return {form,finish};
}

export function makeSparrow() {
  const group=new THREE.Group(), torso=new THREE.Group();
  group.add(torso);
  torso.position.y=.091;
  const body=section(), face=section(), feet=section(), fan=section(), fold=section(), flight=section();
  body.form(0,0,0,.102,.058,.054,v=>mix(0xe4d5bb,0x774623,.55+v.y*.8-.25*v.x),.27,0,.2,32);
  body.form(.048,.026,0,.048,.051,.045,v=>mix(0xe6d7ba,0x916443,.29+.58*v.y-.3*v.x),.33,0,0,22);
  face.form(0,0,0,.051,.046,.046,v=>mix(0xe2d6bb,0x743c22,.5+6*(v.y-.18+.19*v.x)),0,0,.02,32);
  face.form(.03,-.023,0,.018,.026,.023,0x302221,-.28,0,0,16);
  face.form(.057,-.002,0,.024,.010,.012,0x302b27,-.18,0,-.7,18);
  face.form(.056,-.010,0,.021,.005,.01,0x87644c,.02,0,-.67,14);
  for(const side of [-1,1]) {
    const z=side*.039;
    face.form(.028,.003,z*.86,.023,.009,.0065,0x291f1a,-.11,side*.51);
    face.form(-.009,-.009,z,.011,.010,.0075,0x342725,.28);
    face.form(.021,.005,z,.0089,.009,.0057,0x35251d);
    face.form(.022,.005,z*1.055,.0069,.0072,.0053,0x0c0d0e);
    face.form(.024,.0076,z*1.18,.0017,.0016,.0012,0xfbf6e2,0,0,0,8);
    feet.form(-.006,.048,.019*side,.022,.0042,.0043,0x725140,.83);
    feet.form(-.009,.021,.019*side,.023,.003,.003,0xa17053,-1.22);
    for (const a of [-.47,0,.54,Math.PI]) {
      const r = a===Math.PI ? .009 : .014;
      feet.form(-.002+r*Math.cos(a),.003,.019*side-r*Math.sin(a),r+.0025,.0024,.0024,0x865a40,0,a,-.4,8);
    }
  }
  for(let i=-3;i<=3;i++)
    fan.form(-.053,.002-Math.abs(i)*.0015,.005*i,.062,.0032,.0083,
      v=>mix(0x47372e,0x92725a,Math.abs(v.z)**4),0,.039*i,-.14);
  // Folded primaries sit close to the flanks, under two rows of barred coverts.
  for(let i=0;i<8;i++){
    const f=i/7;
    fold.form(-.043+f*.024,.019-.042*f,.038+.007*f,.081-.017*f,.0088,.007,
      v=>mix(0x41332d,0xa28059,Math.abs(v.y)**3),.075+f*.31,-.22,.12,16);
  }
  for(let j=0;j<2;j++)for(let i=0;i<6;i++){
    const f=i/5;
    fold.form(-.018+j*.027,.03-.044*f,.044+.007*Math.sin(Math.PI*f)+.0014*j,.039-j*.009,.009,.006,
      v=>mix(j?0x714126:0x50372c,0xd9b986,Math.max((-v.x-.68)*4,Math.abs(v.y)**4)),
      .11+.34*f,-.14,.09,16);
  }
  // A cambered fan narrows towards the wrist. The outer flight feathers sweep aft.
  for(let i=0;i<14;i++) {
    const f=i/13, span=.203-.115*f, back=.022+.124*f;
    const yaw=Math.atan2(span,back);
    flight.form(-back*.49,.011-.023*f,span*.49,Math.hypot(span,back)*.56,.0042,.015,
      v=>mix(0x513a2a,0xb6956e,Math.abs(v.z)**4),-.08,yaw,.23);
    flight.form(-back*.26,.016-.014*f,span*.25,Math.hypot(span,back)*.32,.006,.013,
      v=>mix(0x835336,0xe6caa5,Math.max(0,-v.x)**5),-.12,yaw,.15);
  }
  body.finish(torso);
  const head=face.finish(torso,.065,.056), tail=fan.finish(torso,-.058,-.012);
  const legs=feet.finish(group), left=fold.finish(torso), right=left.clone();
  right.scale.z=-1;
  torso.add(right);
  const wingL=flight.finish(torso,.027,.018,.031),wingR=wingL.clone();
  wingR.position.z*=-1;
  wingR.scale.z=-1;
  torso.add(wingR);
  wingL.visible=wingR.visible=false;
  return {group,torso,head,tail,legs,left,right,wingL,wingR};
}

export function poseSparrow(sp,dt,time,snow) {
  const {group,head,tail,legs,torso,wingL,wingR,left,right}=sp;
  const clock=time+sp.hopPhase;
  const ground=DISC_TOP_Y+snow*.025;
  let open=0;
  if(sp.state==="perched") {
    const hop=Math.max(0,1-((clock%6.7-3.9)/.102)**2);
    const peck=Math.max(0,1-((clock%5.4-2.6)/.31)**2)**2;
    const glance=Math.tanh(4*Math.sin(clock*1.82)+2*Math.cos(clock*3.8));
    group.position.y=ground+hop*.049;
    group.rotation.z=0;
    head.rotation.set(.085*glance,.53*glance*(1-peck),-.43*peck+.043*Math.sin(clock*4.5));
    torso.rotation.z=-.62*peck+.023*Math.sin(clock*3.4);
    torso.position.y=.091+.0015*Math.sin(clock*4.6)-.015*peck;
    tail.rotation.z=-.21+.085*Math.sin(clock*4.4)+.14*hop;
    sp.timer-=dt;
  }else{
    const t=sp.flightT=Math.min(1,sp.flightT+dt/sp.flightDur);
    const dx=sp.toPos.x-sp.fromPos.x, dz=sp.toPos.z-sp.fromPos.z;
    const distance=Math.hypot(dx,dz)||1;
    const arc=Math.sin(Math.PI*t), slope=Math.PI*Math.cos(Math.PI*t);
    const sway=.16*Math.sin(sp.hopPhase), climb=Math.min(2.1,.78+.12*distance);
    group.position.lerpVectors(sp.fromPos,sp.toPos,t);
    group.position.x-=dz*sway*arc;
    group.position.z+=dx*sway*arc;
    group.position.y+=arc*climb;
    group.rotation.y=-Math.atan2(dz+dx*sway*slope,dx-dz*sway*slope);
    open=THREE.MathUtils.smoothstep(arc,0,.29);
    torso.position.y=.091;
    torso.rotation.z=open*(.60*Math.atan2(climb*slope,distance)-.21);
    head.rotation.set(0,0,-.5*torso.rotation.z);
    tail.rotation.z=.04-.24*arc;
    const flap=clock*48+.62*Math.sin(clock*7);
    wingL.rotation.x= -(.22+.97*Math.sin(flap))*open;
    wingR.rotation.x= -wingL.rotation.x;
    wingL.rotation.y= -(1-open)*1.23-.18*Math.cos(flap);
    wingR.rotation.y= -wingL.rotation.y;
    if(t>=1) {
      group.position.y=ground;
      sp.state="perched";
      sp.timer=6+Math.random()*12;
    }
  }
  legs.scale.y=1-.93*open;
  legs.position.y=.085*open;
  left.visible=right.visible=open<.4;
  wingL.visible=wingR.visible=open>.025;
}

