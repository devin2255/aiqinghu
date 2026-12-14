import { CatmullRomCurve3, Vector3, MathUtils } from "../vendor/three.module.min.js";
import { STEPPING_STONES_3D, lakeBedDepthAt } from "./lake-layout-3d.js";
import { swimClearance } from "./swim-navigation-3d.js";

const {smoothstep:smooth,euclideanModulo:mod}=MathUtils;
const {sin,cos,hypot}=Math;
const pulse=(d,hold,edge)=>1-smooth(Math.abs(d),hold,edge);

// A crossing is aligned with the gap between two columns. Parameterise
// every event by distance along the curve so extending a leg cannot shift
// the dive relative to the stone caps.
function lane(index,direction=1){
  const a=STEPPING_STONES_3D[index],b=STEPPING_STONES_3D[index+1];
  const x=(a.x+b.x)/2,z=(a.z+b.z)/2;
  const k=direction/hypot(b.x-a.x,b.z-a.z);
  return d=>[x+d*k*(b.z-a.z),z+d*k*(a.x-b.x)];
}

function track(points,gates=[],bowAt=null,returnAt=null){
  const curve=new CatmullRomCurve3(points.map(([x,z])=>new Vector3(x,0,z)),true);
  const steps=80;
  curve.arcLengthDivisions=points.length*steps;
  const lengths=curve.getLengths(),length=curve.getLength();
  const mark=p=>lengths[points.indexOf(p)*steps];
  const p=new Vector3();
  const point=d=>curve.getPointAt(mod(d,length)/length,p);
  return {length,point,gates:gates.map(mark),bow:bowAt?mark(bowAt):length-13.4,returnAt:returnAt?mark(returnAt):null};
}

const short=lane(24),out=lane(17),home=lane(19,-1);
const nearGate=short(0),outGate=out(0),homeGate=home(0);
const greeting=[5.04,4.71];
const near=[nearGate,short(1.15),short(1.9),[9.36,13.34],[8.48,13.12],
  [7.47,11.94],[6.5,10.36],[4.95,8.86],[4.65,6.18],greeting,[5.51,3.99],
  [7.64,3.05],[9.86,3.85]];
const finish=[short(-2.1),short(-1.16)];
const avenue=[27.26,14.62];
const route=track([...near,
  [12.69,5.14],out(-1.44),out(-.73),outGate,out(.74),out(1.13),
  [15.23,9.35],[16.7,8.80],[18.64,8.35],[21.36,8.03],
  // Swim along the opening between the two lotus beds, then turn in
  // front of the avenue bridge, well short of the masonry and the piers.
  [24.35,7.88],[27.12,8.5],[29.57,10.92],[32.08,12.25],
  [32.89,12.27],[33.39,12.39],[33.56,12.79],[33.21,13.18],[31.56,13.6],
  [29.32,14.31],avenue,[25.97,13.34],[24.67,10.42],[21.44,8.72],
  [18.4,8.69],[16.35,9.18],[15.1,9.61],[14.15,10.07],home(-1.51),home(-1.1),home(-.57),
  homeGate,home(.64),home(1.32),[10.82,6.82],[10.29,7.29],...finish],
  [nearGate,outGate,homeGate],greeting,avenue);
const shortRoute=track([...near,[10.75,5.89],...finish],[nearGate],greeting);
const relative=(path,d,mark)=>mod(d-mark+path.length/2,path.length)-path.length/2;
// Vary the formation by arc distance. One bird waits for the other, they
// swim abreast and bow in turn, then queue for the narrow crossing.
function formation(path,index,d){
  const sign=index?-1:1;
  const phase=relative(path,d,path.bow);
  const far=path.returnAt===null?0:pulse(relative(path,d,path.returnAt),.65,5.6);
  const pair=smooth(phase,-5.6,-1.4)*(1-smooth(phase,3.4,8.6));
  const bow=pulse(phase-index*.42,.25,1.65);
  const station=d+sign*(1-pair-.67*far)*1.23;
  const back=path.point(station-.53), bx=back.x, bz=back.z;
  const front=path.point(station+.53);
  const offset=sign*(pair*(.87-bow*.33)+.55*far)/1.06;
  const ox=-(front.z-bz)*offset, oz=(front.x-bx)*offset;
  const pos=path.point(station);
  return {x:pos.x+ox,z:pos.z+oz,station,bow};
}

function sample(path,index,d,pace){
  const {x,z,station,bow}=formation(path,index,d);
  const prev=formation(path,index,d-.105),next=formation(path,index,d+.105);
  const dx=next.x-prev.x,dz=next.z-prev.z,ds=hypot(dx,dz);
  let s=Infinity;
  for(const gate of path.gates){
    const delta=relative(path,station,gate);
    if(Math.abs(delta)<Math.abs(s))s=delta;
  }
  const gate=smooth(s,-2.62,-1.16)*(1-smooth(s,.92,2.28));
  const freeDist=relative(path,station,path.gates.length?(index?8.42:7.65):1.4);
  const dive=Math.max(gate,pulse(freeDist,.29,1.44));
  const dip=Math.max(pulse(relative(path,station,path.bow)-(index?2.04:3.62),.08,.68),
    path.returnAt===null?0:pulse(relative(path,station,path.returnAt),.14,.84));
  return {x,z,fx:dx/ds,fz:dz/ds,speed:pace*ds/.21,
    dive,gate,bow,reach:dip*(1-bow),depth:.68*dive,
    pitch:Math.sign(gate?s:freeDist)*.29*sin(Math.PI*dive)};
}

// Validate each candidate route against the current lake and the actual lotus
// layout before committing to a crossing. Test the long neck and tail as
// well as the centre so a clear centreline cannot hide a clipped bill.
export function safeSwanPose(p,plants=[]){
  const above=p.dive<.56;
  for(const step of [-.64,-.34,0,.33,.62,.89,1.22]){
    if(step>.8 && p.dive<.06 && p.reach<.05)break;
    const x=p.x+p.fx*step,z=p.z+p.fz*step;
    const r=Math.abs(step)<.4?.306:.16;
    if(swimClearance(x,z,null,above)<r)return false;
    if(p.depth>.1 && -lakeBedDepthAt(x,z)<p.depth+.2-step*p.pitch)return false;
    for(const plant of plants){
      if((plant.x-x)**2+(plant.z-z)**2<(r+plant.r+.045)**2)return false;
    }
  }
  return true;
}

const backup=track([[9.8,8.1],[7.1,9.1],[4.7,8],[4.3,5.55],
  [6,3.53],[8.45,3.17],[10.47,5],[10.53,6.89]]);
export function planSwanRoute(plants){
  const nearby=plants.filter(p=>p.x>2 && p.x<39 && p.z>0 && p.z<18);
  for(const path of [route,shortRoute,backup]){
    let ok=true;
    for(let d=0;d<path.length && ok;d+=.065){
      for(let i=0;i<2;i++)if(!safeSwanPose(sample(path,i,d,1),nearby)){ok=false;break;}
    }
    if(ok)return path;
  }
  return null;
}

export function swanPose(index,time,path=route){
  const d=.36*time+.11*sin(.31*time)+path.bow-2.8;
  const pace=.36+.0341*cos(.31*time);
  return sample(path,index,d,pace);
}
