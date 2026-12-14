import * as THREE from "../vendor/three.module.min.js";
import {
  WATER_DOMAIN as bounds, ARCH_BRIDGE_3D, AVENUE_BRIDGE_3D, FOOTBRIDGE_3D,
  STEPPING_STONES_3D, PAVILION_3D,
} from "./lake-layout-3d.js";

// Drop flight, splash and decaying wave share one world-space landing point.
// A negative age is time to impact. No per-frame lottery or impulse limit.
export const RAIN_MODES = {
  drizzle: { count: 19500, speed: 4.1, energy: .48, opacity: .29, shutter: .049 },
  rain:    { count: 42000, speed: 8.4, energy: .92, opacity: .32, shutter: .047 },
};

const fb=FOOTBRIDGE_3D;
const decks = [ARCH_BRIDGE_3D, AVENUE_BRIDGE_3D, {
  x:(fb.x0+fb.x1)/2, z:(fb.z0+fb.z1)/2, width:fb.width,
  span:Math.hypot(fb.x1-fb.x0,fb.z1-fb.z0), y:fb.y,
  angle:Math.atan2(fb.z0-fb.z1,fb.x1-fb.x0),
}].map(b=>({...b, c:Math.cos(b.angle), s:Math.sin(b.angle)}));

// Sky exposure differs from navigability: water under a deck stays open
// to fish and waves but drops must stop on the deck or on top of the discs.
export function rainCover({data,width,height}, plants, growth) {
  const dx=bounds.width/width, dz=bounds.depth/height;
  const top=new Float32Array(width*height);
  for(let i=0;i<top.length;i++) top[i]=data[i*4] ? 0 : .96;
  function stamp(x,z,r,y,inside) {
    const u=(x-bounds.minX)/dx-.5, v=(z-bounds.minZ)/dz-.5;
    const i0=Math.max(0,Math.ceil(u-r/dx)), j0=Math.max(0,Math.ceil(v-r/dz));
    for(let j=j0;j<=v+r/dz && j<height;j++)for(let i=i0;i<=u+r/dx && i<width;i++){
      const a=(i-u)*dx, b=(j-v)*dz;
      if(inside ? inside(a,b) : a*a+b*b<=r*r) top[j*width+i]=y;
    }
  }
  if(growth>.05) for(const p of plants) {
    if(!p.flower) stamp(p.x,p.z,p.r*(.18+.82*growth),p.raised?p.lift*growth+.02:.022);
  }
  for(const p of STEPPING_STONES_3D)stamp(p.x,p.z,p.r+.035,p.y);
  for(const b of decks)stamp(b.x,b.z,Math.hypot(b.span,b.width)*.5+.2,b.y||1.25,
    (a,d)=>Math.abs(a*b.c-d*b.s)<=b.span*.5+.1 && Math.abs(a*b.s+d*b.c)<=b.width*.5+.06);
  stamp(PAVILION_3D.x,PAVILION_3D.z,PAVILION_3D.radius,3.4);
  return {width,height,top};
}

const ATTRIBUTES = `
  attribute vec4 drop;    // x, z, seconds since impact, relative energy
  attribute vec4 motion;  // flight velocity xyz, elevation of the hit
`;
const STREAK_VERTEX = ATTRIBUTES + `
  uniform float uShutter, uPixelHeight;
  varying vec2 vShape;
  varying float vOpacity;
  void main() {
    float t=drop.z, e=drop.w;
    vec3 p=vec3(drop.x,motion.w,drop.y);
    vec3 velocity=motion.xyz;
    float width=.003+.005*e;
    float shutter=uShutter*(.7+.38*e);
    float opacity=.54+.42*e;
    if(t>=0.) {
      // Only larger drops eject a short-lived secondary bead.
      float lift=1.06*e-.43;
      if(motion.w>0. || lift<.28 || t>lift/4.905){
        gl_Position=vec4(2.,2.,2.,1.); return;
      }
      velocity=vec3(.18*motion.x,lift,.18*motion.z);
      p+=velocity*t;
      p.y-=4.905*t*t;
      velocity.y-=9.81*t;
      width*=1.35;
      shutter=.014;
      opacity*=.68*(1.-smoothstep(.0,lift/4.905,t));
    } else {
      p+=velocity*t;
      opacity*=1.-smoothstep(12.,16.,p.y);
    }
    vec4 head=viewMatrix*vec4(p,1.);
    vec3 dv=mat3(viewMatrix)*velocity;
    // Always face the lens. Project the direction of travel, including
    // perspective, so a side view cannot make the falling lines disappear.
    vec2 along=dv.xy*head.z-head.xy*dv.z;
    vec2 side=vec2(-along.y,along.x)/max(.001,length(along));
    float pixel=2.*max(.1,-head.z)/(projectionMatrix[1][1]*uPixelHeight);
    float halfW=clamp(width,.86*pixel,1.75*pixel);
    float trail=.5+.5*position.y;
    if(t<0.) shutter*=.42+.58*smoothstep(3.,20.,-head.z);
    head.xyz-=dv*shutter*trail;
    head.xy+=side*position.x*halfW;
    vShape=vec2(position.x,trail);
    vOpacity=opacity*smoothstep(.45,2.7,-head.z)*(1.-smoothstep(43.,86.,-head.z));
    gl_Position=projectionMatrix*head;
  }
`;
const STREAK_FRAGMENT = `
  varying vec2 vShape;
  varying float vOpacity;
  uniform float uOpacity;
  uniform vec3 uTint;
  void main() {
    float blur=exp(-3.2*vShape.x*vShape.x);
    float fall=smoothstep(.0,.095,vShape.y)*(1.-smoothstep(.12,1.,vShape.y));
    gl_FragColor=vec4(uTint,blur*fall*vOpacity*uOpacity);
  }
`;

const WAVE_VERTEX = ATTRIBUTES + `
  varying vec2 vOffset;
  varying float vAge,vEnergy;
  void main(){
    if(drop.z<0. || motion.w>0.){
      gl_Position=vec4(2.,2.,2.,1.); return;
    }
    vAge=drop.z;
    vEnergy=drop.w;
    vOffset=position.xy*(.15+.65*vAge);
    vec3 p=vec3(drop.x+vOffset.x,0.,drop.y+vOffset.y);
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  }
`;
const WAVE_FRAGMENT = `
  varying vec2 vOffset;
  varying float vAge,vEnergy;
  void main(){
    float d=length(vOffset), t=vAge, e=vEnergy;
    float front=d-t*(.42+.13*e);
    float sigma=.048+.061*t;
    float envelope=exp(-.5*front*front/(sigma*sigma)-2.05*t);
    float k=58.-13.*e;
    float footprint=max(length(dFdx(vOffset)),length(dFdy(vOffset)));
    float aa=1.-smoothstep(.05,.16,footprint);
    // The expanding front trails progressively shorter capillary waves.
    float crest=sin(front*(k-39.*front)+t*4.8);
    float dimple=exp(-d*d/.0017-t*34.);
    float slope=(.14*crest*envelope+.18*dimple)*e*aa
                *(1.-smoothstep(.49+.34*e,.68+.34*e,t));
    vec2 g=slope*vOffset/max(d,.016);
    // Add positive and negative slopes separately. Superposed waves
    // can cancel. No white paint or emissive rings on the surface.
    gl_FragColor=3.*vec4(max(g,vec2(0.)),max(-g,vec2(0.)));
  }
`;

export class RainField {
  constructor(plants=[],random=Math.random) {
    this.random=random;
    this.plants=plants;
    this.mode=null;
    const geometry=new THREE.InstancedBufferGeometry();
    geometry.setAttribute("position",new THREE.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
    geometry.setIndex([0,1,2,0,2,3]);
    geometry.instanceCount=0;
    const buffer=()=>new THREE.InstancedBufferAttribute(new Float32Array(4*RAIN_MODES.rain.count),4)
      .setUsage(THREE.DynamicDrawUsage);
    this.drops=buffer();
    this.motion=buffer();
    geometry.setAttribute("drop",this.drops);
    geometry.setAttribute("motion",this.motion);
    const uniforms={
      uOpacity:{value:0},uShutter:{value:0},uPixelHeight:{value:720},uTint:{value:new THREE.Color()},
    };
    this.streaks=new THREE.Mesh(geometry,new THREE.ShaderMaterial({
      uniforms,vertexShader:STREAK_VERTEX,fragmentShader:STREAK_FRAGMENT,
      transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,
    }));
    this.streaks.visible=false;
    this.streaks.renderOrder=6;
    const waves=new THREE.Mesh(geometry,new THREE.ShaderMaterial({
      vertexShader:WAVE_VERTEX,fragmentShader:WAVE_FRAGMENT,
      depthTest:false,depthWrite:false,side:THREE.DoubleSide,transparent:true,forceSinglePass:true,
      blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneFactor,
    }));
    waves.frustumCulled=this.streaks.frustumCulled=false;
    this.waveScene=new THREE.Scene();
    this.waveScene.add(waves);
    this.clearColor=new THREE.Color();
  }

  update(dt,obstacles,effect,wind,strength,growth,sky) {
    const mode=RAIN_MODES[effect];
    this.streaks.visible=!!mode;
    if(!mode){this.mode=null;return;}
    // Quantize the seasonal growth only for the cached exposure mask.
    const bucket=Math.round(growth*10);
    if(this.bucket!==bucket || this.obstacles!==obstacles){
      this.obstacles=obstacles;
      this.cover=rainCover(obstacles,this.plants,bucket/10);
      this.bucket=bucket;
    }
    const {width,height,top}=this.cover;
    const uniforms=this.streaks.material.uniforms;
    uniforms.uOpacity.value=mode.opacity;
    uniforms.uShutter.value=mode.shutter;
    uniforms.uTint.value.copy(sky).multiplyScalar(.85).addScalar(.055);
    const drops=this.drops.array, velocity=this.motion.array, random=this.random;
    const start=this.mode!==mode;
    this.mode=mode;
    const count=Math.round(mode.count*(this.density ?? 1));
    const oldCount=this.streaks.geometry.instanceCount;
    this.streaks.geometry.instanceCount=count;
    for(let i=0;i<4*count;i+=4){
      const spawn=start || i>=4*oldCount;
      const age=drops[i+2]+dt;
      const life=.68+.34*drops[i+3];
      if(!spawn && age<life){
        drops[i+2]=age;
        continue;
      }
      const u=random(),v=random(),e=mode.energy*(.61+.64*random());
      const ground=top[Math.floor(v*height)*width+Math.floor(u*width)];
      const speed=mode.speed*(.76+.24*e/mode.energy);
      const drift=Math.min(4.7,strength*2.7)*(.75+.42*random());
      const flight=(16-ground)/speed;
      drops[i]=bounds.minX+u*bounds.width;
      drops[i+1]=bounds.minZ+v*bounds.depth;
      // Preserve the fractional time remaining in the current frame.
      drops[i+2]=spawn ? random()*(flight+.68+.34*e)-flight : age-life-flight;
      drops[i+3]=e;
      velocity[i]=wind.x*drift;
      velocity[i+1]=-speed;
      velocity[i+2]=wind.y*drift;
      velocity[i+3]=ground;
    }
    this.drops.needsUpdate=this.motion.needsUpdate=true;
  }

  renderImpacts(renderer,camera,width,height) {
    if(!this.streaks.visible || !this.streaks.parent?.visible)return null;
    this.streaks.material.uniforms.uPixelHeight.value=height;
    if(!this.target)this.target=new THREE.WebGLRenderTarget(width,height,{depthBuffer:false});
    this.target.setSize(width,height);
    const prev=renderer.getRenderTarget(), alpha=renderer.getClearAlpha();
    renderer.getClearColor(this.clearColor);
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0,0);
    renderer.clear(true,false,false);
    renderer.render(this.waveScene,camera);
    renderer.setClearColor(this.clearColor,alpha);
    renderer.setRenderTarget(prev);
    return this.target.texture;
  }
}
