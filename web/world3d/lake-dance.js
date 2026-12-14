// Choreography in metres in the open pool in front of the stepping stones.
// No replacement actors: slot assignment keeps the existing population.
import { swimClearance } from "./swim-navigation-3d.js";

const {sin,cos,hypot,PI}=Math, TAU=PI*2;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const wrap=a=>Math.atan2(sin(a),cos(a));
const cx=7.26, cz=5.43;
const world=(u,v)=>({x:cx+v,z:cz+u});
export const dances=["一湖心动","八字相逢","双环圆舞","清荷绽放"];
const order=[2,1,0,3];

function curve(k,a) {
  if(k===0) return [3.52*sin(a)**3+.64*sin(a),.239*(13*cos(a)-5*cos(2*a)-2*cos(3*a)-cos(4*a)+2.15)];
  if(k===1) return [4.32*sin(a),2.34*sin(2*a)];
  if(k===2) return [4.12*cos(a),3.73*sin(a)];
  if(k===4) return [2.57*cos(a),2.27*sin(a)];
  const r=3.02+1.02*cos(5*(a-PI*.5));
  return [r*cos(a),r*sin(a)];
}

// Arc-length lookup avoids bunching at the notch of the heart and petals.
function lookup(k) {
  const lengths=[0], steps=720;
  let before=curve(k,0);
  for(let i=1;i<=steps;i++){
    const p=curve(k,i*TAU/steps);
    lengths.push(lengths[i-1]+hypot(p[0]-before[0],p[1]-before[1]));
    before=p;
  }
  const angles=new Float64Array(steps+1);
  for(let i=0,j=1;i<=steps;i++){
    const s=lengths[steps]*(i/steps);
    while(j<steps && lengths[j]<s) j++;
    angles[i]=(j-1+(s-lengths[j-1])/(lengths[j]-lengths[j-1]))*TAU/steps;
  }
  return q=>{
    const t=(q-Math.floor(q))*steps,i=Math.floor(t);
    return angles[i]+(angles[i+1]-angles[i])*(t-i);
  };
}
const paths=Array.from({length:5},(_,i)=>lookup(i));

export function slot(k,i,n,beat) {
  const outer=k===2 && n>=10 ? Math.round(n*.62) : n;
  const inner=i>=outer;
  const lane=inner?4:k;
  const q=(i+.25)/(inner?n-outer:outer)+beat*(inner?-.032:.019);
  const a=paths[lane](q);
  const [x,y]=curve(lane,a);
  let r=1+.008*cos(beat*PI-2*a);
  if (k===2) r+=.033*sin(beat*PI/2+(inner?PI:0));
  if (k===3) r+=.057*sin(beat*PI/2-.2);
  const b=k===3?beat*.042:0;
  const p=world(r*(x*cos(b)-y*sin(b)),r*(x*sin(b)+y*cos(b)));
  // The two visits to the centre of the figure eight differ by 36 cm.
  p.depth=k===1?.34+.18*cos(a):.185+.026*sin(beat+i);
  return p;
}

const distance=(p,q)=>hypot(p.x-q.x,p.z-q.z);
function cast(fishes,size,k,beat=0,radius=16) {
  const wanted=Math.min([34,36,38,42][k],Math.round(39/Math.max(1,size)));
  const candidates=fishes.filter(f=>distance(f,{x:cx,z:cz})<radius)
    .sort((a,b)=>hypot(a.x-cx,a.z-cz)-hypot(b.x-cx,b.z-cz)).slice(0,wanted);
  const spots=candidates.map((_,i)=>slot(k,i,candidates.length,beat));
  // Shorten crossing routes by exchanging pairs of destinations.
  for(let pass=0;pass<3;pass++) for(let i=0;i<candidates.length;i++) for(let j=0;j<i;j++){
    const a=candidates[i],b=candidates[j],p=spots[i],q=spots[j];
    if(distance(a,q)+distance(b,p)+.02<distance(a,p)+distance(b,q)){
      candidates[i]=b;candidates[j]=a;
    }
  }
  return new Map(candidates.map((f,i)=>[f,i]));
}

export class LakeDance {
  constructor() {
    this.enabled=true;
    this.signal={};
    this.age=Infinity;
    this.manual=-1;
    this.active=false;
    this.amount=0;
    this.bpm=96;
    this.accent=0;
    this.cast=new Map();
    this.kind=2;
    this.beat=0;
  }
  receive(data) {
    if(!this.enabled)return;
    this.age=0;
    this.signal=data;
  }
  enable(value) {
    this.enabled=value;
    this.signal={};
    this.age=Infinity;
    if(!value)this.manual=-1;
  }
  preview(value) {
    this.manual=Number.isInteger(value)&&dances[value]?value:-1;
    this.timer=65;
  }
  start(k) {
    this.kind=k;
    this.beat=0;
    this.elapsed=0;
    this.population=null;
  }
  tick(dt,actors,water) {
    this.age+=dt;
    if(this.manual>=0 && (this.timer-=dt)<=0)this.manual=-1;
    const demo=this.manual>=0;
    const playing=demo || (this.enabled && this.age<1 && this.signal.playing===true);
    if(playing&&!this.active){
      this.start(demo?this.manual:2);
      this.prevBeat=-1;
      this.power=.5;
    }
    this.active=playing;
    this.amount=clamp(this.amount+(playing?dt/1.85:-dt/2.8),0,1);
    this.accent*=Math.exp(-dt*5);
    if(!this.amount){this.cast.clear();return;}
    const bpm=demo?96:clamp(Number(this.signal.bpm)||96,65,172);
    this.bpm+=(bpm-this.bpm)*(1-Math.exp(-dt*2));
    const energy=demo?.52:clamp(Number(this.signal.energy)||0,0,1);
    this.power+=(energy-this.power)*dt*.33;
    this.elapsed+=dt;
    this.beat+=dt*this.bpm/60;
    if(demo && this.manual!==this.kind)this.start(this.manual);
    if(!demo && playing && this.elapsed>12){
      // Prefer a sustained lift for the heart, with a musical phrase fallback.
      const lift=this.kind===1 && energy>this.power+.22;
      if((lift && this.beat>=16)||this.beat>=28)
        this.start(order[(order.indexOf(this.kind)+1)%order.length]);
    }
    const beatId=demo?Math.floor(this.beat):this.signal.beat;
    if(playing && beatId!==this.prevBeat){
      this.prevBeat=beatId;
      this.accent=demo?.75:clamp(Number(this.signal.bass)||.18,.15,1);
      if(this.accent>.34 && this.amount>.5)
        water?.addWorldImpulse(cx,cz,.58,.006+.011*this.accent);
    }
    if(this.population!==actors.fishes || this.size!==actors.globalSizeMul){
      this.population=actors.fishes;this.size=actors.globalSizeMul;
      this.cast=cast(this.population,this.size,this.kind,this.beat);
      this.assembled=false;
    }else if(!this.assembled && this.elapsed>6 && playing){
      // A distant fish can be behind a pier. Close ranks with those who
      // reached the stage instead of leaving a moving hole for the whole song.
      this.assembled=true;
      const nearby=cast(this.population,this.size,this.kind,this.beat,6.1);
      if(nearby.size>=8 && [...this.cast.keys()].some(f=>!nearby.has(f)))this.cast=nearby;
    }
  }
  target(f) {
    const i=this.cast.get(f);
    if(i===undefined)return null;
    const p=slot(this.kind,i,this.cast.size,this.beat);
    const next=slot(this.kind,i,this.cast.size,this.beat+.08);
    p.vx=(next.x-p.x)*this.bpm/4.8;
    p.vz=(next.z-p.z)*this.bpm/4.8;
    return p;
  }
}

// Blend the desired velocity with ordinary steering. Well inside the open
// pool, damp tracking error directly without pushing fish through obstacles.
export function followSlot(f,p,dt,length,amount) {
  const dx=p.x-f.x,dz=p.z-f.z;
  const vx=dx*3.6+p.vx,vz=dz*3.6+p.vz;
  const speed=hypot(vx,vz);
  const limit=1.85;
  const scale=Math.min(1,limit/Math.max(.001,speed));
  const gain=1-Math.exp(-dt*11);
  const angle=wrap(Math.atan2(vz,vx)-f.heading);
  const turn=clamp(angle*8,-5,5);
  const x=f.x+vx*dt*scale,z=f.z+vz*dt*scale;
  const r=Math.max(.24,length*.46+.03);
  if(amount<.99 || hypot(f.x-cx,f.z-cz)>5.4 || swimClearance(x,z)<r) return false;
  f.turnRate+=(turn-f.turnRate)*gain;
  f.heading+=f.turnRate*dt;
  f.speed+=(speed*scale-f.speed)*gain;
  f.x=x;f.z=z;
  f.avoidTime=0;
  return true;
}

export function swanDuet(dance) {
  const b=dance.beat,k=dance.kind,phase=b*TAU;
  return [1,-1].map((sign,i)=>{
    let u,v,du,dv,reach=.14*(1-cos(phase/4-.5*i)),wing=0;
    if(k===0){
      const a=PI*b/6;
      u=sign*(.862+.47*(1+cos(a)));v=.25*sin(a);
      du=-sign;dv=.095*(1+cos(a));
      reach=.15+.11*(1+cos(phase/4));
      wing=(.5-.5*cos(a))**4;
    }else if(k===1){
      const a=.46*b;
      u=sign*(2.19+.68*cos(a));v=.74*sin(a);
      du=-sign*sin(a);dv=cos(a);
    }else{
      const a=b*(k===2?.4:.32);
      u=1.12*sign*cos(a);v=1.12*sign*sin(a);
      du=-sign*sin(a);dv=sign*cos(a);
      if(k===3) { reach=.19*(1-cos(phase/4));wing=.44*(1+sin(phase/4)); }
    }
    return {...world(u,v),fx:dv/hypot(du,dv),fz:du/hypot(du,dv),reach,wing};
  });
}

// Interpolate the pair's midpoint, radius and bearing separately. Even when
// trading sides they orbit one another instead of intersecting at the centre.
export function blendPair(from,to,dt) {
  const describe=([a,b])=>[(a.x+b.x)/2,(a.z+b.z)/2,distance(a,b)/2,Math.atan2(a.z-b.z,a.x-b.x)];
  const [x,z,r,theta]=describe(from),[tx,tz,tr,tt]=describe(to);
  const gap=hypot(tx-x,tz-z)+Math.abs(r-tr)+Math.abs(wrap(tt-theta))*Math.max(r,tr);
  const a=Math.min(1,dt*1.5/Math.max(.00001,gap));
  const angle=theta+wrap(tt-theta)*a;
  return from.map((p,i)=>{
    const t=to[i],radius=(i?-1:1)*(r+(tr-r)*a);
    const h=Math.atan2(p.fz,p.fx);
    const yaw=h+clamp(wrap(Math.atan2(t.fz,t.fx)-h),-dt*2.1,dt*2.1);
    return {...p,x:x+(tx-x)*a+radius*cos(angle),z:z+(tz-z)*a+radius*sin(angle),
      fx:cos(yaw),fz:sin(yaw),speed:.42,reach:p.reach+clamp(t.reach-p.reach,-dt,dt),
      wing:(p.wing||0)+clamp((t.wing||0)-(p.wing||0),-dt,dt),
      bow:p.bow+clamp((t.bow||0)-p.bow,-dt,dt)};
  });
}
