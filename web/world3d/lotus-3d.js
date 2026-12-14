import * as THREE from "../vendor/three.module.min.js";
import { fromPhoto, lakeBedDepthAt, signedDistToShore, STEPPING_STONES_3D, FOOTBRIDGE_3D, ARCH_BRIDGE_3D, AVENUE_BRIDGE_3D } from "./lake-layout-3d.js";

const TAU = Math.PI * 2;
const beds = [
  [429,169,7.5,4.1,137,6], [451,201,4.8,3.75,82,4],
  [362,246,5.45,5.15,120,5], [351,284,4.5,4.65,86,4],
  [310,141,3.8,2.9,52,3], [266,245,3.42,2.56,59,3], [239,227,3.35,2.15,40,2],
];
const posts = [[378,185],[315,268]].map(p=>fromPhoto(...p));
const fb = FOOTBRIDGE_3D;
export function freeLotusSite(x,z,r) {
  if (signedDistToShore(x,z) < r + .18) return false;
  for (const st of STEPPING_STONES_3D)
    if ((st.x-x)**2+(st.z-z)**2 < (st.r+r+.17)**2) return false;
  for (const [sx,sz] of posts) if (Math.hypot(sx-x,sz-z)<r+.27) return false;
  const dx=fb.x1-fb.x0,dz=fb.z1-fb.z0;
  const t=Math.min(1,Math.max(0,((x-fb.x0)*dx+(z-fb.z0)*dz)/(dx*dx+dz*dz)));
  if (Math.hypot(x-fb.x0-dx*t,z-fb.z0-dz*t) < fb.width/2+r+.08) return false;
  for(const b of [ARCH_BRIDGE_3D, AVENUE_BRIDGE_3D]){
    const c=Math.cos(b.angle), s=Math.sin(b.angle);
    if (Math.abs((x-b.x)*c-(z-b.z)*s)<b.span/2+r+.7 &&
        Math.abs((x-b.x)*s+(z-b.z)*c)<b.width/2+r+.15) return false;
  }
  return true;
}

// Reserve a horizontal disk for each leaf or independent flower, across all
// beds. It bounds the full-grown mesh even at maximum wind and tilt.
export function planLotusBeds(random) {
  const plants=[];
  for (const [u,v,rx,rz,count,blooms] of beds) {
    const [cx,cz]=fromPhoto(u,v);
    let placed=0;
    for(let trial=0; trial<count*24 && placed<count; trial++) {
      const angle=random()*TAU, f=Math.sqrt(random()), flower=placed<blooms;
      const x=cx+Math.cos(angle)*rx*f,z=cz+Math.sin(angle)*rz*f;
      const r=flower ? .204 : .174 + .255 * random()**.82;
      if (!freeLotusSite(x,z,r) || plants.some(p=>(p.x-x)**2+(p.z-z)**2<(r+p.r+.026)**2)) continue;
      const raised=flower || random()<.32;
      plants.push({x,z,r,flower,raised,bed:lakeBedDepthAt(x,z)-.06,phase:random()*TAU,yaw:random()*TAU,
        lift:flower ? .31+.24*random() : raised ? .14+.20*random() : .018, shade:random()});
      placed++;
    }
  }
  return plants;
}

function veinMap(random) {
  const c=document.createElement("canvas");
  c.width=c.height=512;
  const ctx=c.getContext("2d");
  const g=ctx.createRadialGradient(256,256,2,256,256,251);
  for (const [t,col] of [[0,"#eff0a0"],[.045,"#b7d17f"],[.23,"#89b66c"],[.68,"#699957"],[.94,"#81a458"],[1,"#b5bf71"]])
    g.addColorStop(t,col);
  ctx.fillStyle=g;ctx.fillRect(0,0,512,512);
  ctx.translate(256,256);
  for (let i=0;i<22;i++) {
    ctx.rotate(TAU/22);
    const curve=(random()-.5)*19;
    ctx.beginPath();ctx.moveTo(0,0);ctx.quadraticCurveTo(110,curve,257,0);
    ctx.strokeStyle="rgba(39,79,30,0.38)";ctx.lineWidth=3;ctx.stroke();
    ctx.strokeStyle="rgba(230,244,157,0.78)";ctx.lineWidth=1.45;ctx.stroke();
    for(let j=0;j<17;j++){
      const u=18+13*j, side=j%2?1:-1, y=curve*2*(u/256)*(1-u/256);
      ctx.beginPath();ctx.moveTo(u,y);
      ctx.quadraticCurveTo(u+18,y+side*3,u+32,y+side*(u*.13+4));
      ctx.lineWidth=.55+random()*.62;ctx.strokeStyle="rgba(205,228,135,.50)";ctx.stroke();
    }
  }
  for(let i=0;i<4700;i++){
    const a=random()*TAU,r=Math.sqrt(random())*256;
    ctx.fillStyle=i%3?"rgba(35,63,25,.09)":"rgba(226,241,154,.16)";
    ctx.beginPath();ctx.arc(Math.cos(a)*r,Math.sin(a)*r,.25+random()**3*3.6,0,TAU);ctx.fill();
  }
  const map=new THREE.CanvasTexture(c);map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;return map;
}

function surface(verts,uv,indices,colors) {
  const geo=new THREE.BufferGeometry();
  geo.setAttribute("position",new THREE.Float32BufferAttribute(verts,3));
  geo.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));
  geo.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  geo.setIndex(indices);geo.computeVertexNormals();
  return geo;
}

export function lotusLeafGeometry(variant) {
  const verts=[0,0,0],uv=[.5,.5],colors=[1,1,1],indices=[];
  const sectors=66, rings=7;
  for(let j=1;j<=rings;j++) {
    const t=j/rings;
    for(let i=0;i<sectors;i++) {
      const a=TAU*i/sectors;
      const fold=Math.cos(5*a+variant)+.65*Math.sin(9*a-variant)+.25*Math.sin(17*a);
      const rad=t*(.925+.021*fold+.016*Math.cos(3*a+variant));
      const lift=.06*t+(.075+.055*variant)*t*t+(.031*fold+.045*Math.sin(2*a+variant))*t**3;
      const rib=.009*Math.cos(22*a)*Math.sin(Math.PI*t);
      verts.push(rad*Math.cos(a),lift+rib,rad*Math.sin(a)*(.94-.024*variant));
      uv.push(.5+.49*t*Math.cos(a),.5+.49*t*Math.sin(a));
      const c=.91+.065*fold+.08*Math.cos(22*a);
      colors.push(c,c,c);
      const p=1+(j-1)*sectors+i,q=1+(j-1)*sectors+(i+1)%sectors;
      if(j===1)indices.push(0,q,p);
      else indices.push(p-sectors,q-sectors,q,p-sectors,q,p);
    }
  }
  // A curled rim can become the outermost point when the stem tilts.
  // Bound the 3D length, which is invariant under the wind rotation.
  let radius=1;
  for(let i=0;i<verts.length;i+=3) radius=Math.max(radius,Math.hypot(verts[i],verts[i+1],verts[i+2]));
  const geo=surface(verts,uv,indices,colors);
  const scale=.997/radius;
  return geo.scale(scale,scale,scale);
}

function blossom(open) {
  const pos=[],uv=[],idx=[],colors=[];
  const pink=new THREE.Color(0xed6792),ivory=new THREE.Color(0xfff4dd);
  for(let ring=0;ring<3;ring++) {
    const petals=10-2*ring;
    for(let p=0;p<petals;p++) {
      const a=p*TAU/petals+.47*ring;
      const base=pos.length/3;
      for(let i=0;i<=9;i++)for(let j=0;j<=6;j++){
        const u=i/9,v=j/3-1;
        const width=(.038-.004*ring)*Math.sin(Math.PI*u)**.76;
        const dist=.012+.095*u*open*(1-.35*ring)+.013*Math.sin(Math.PI*u)-.008*v*v;
        const height=(.050+.028*ring+.055*(1-open))*u + .026*u*u + width*v*v*.48;
        pos.push(dist*Math.cos(a)-v*width*Math.sin(a),height,dist*Math.sin(a)+v*width*Math.cos(a));
        const color=ivory.clone().lerp(pink,Math.min(1,.09+.79*u*u+.1*v*v+.065*Math.sin(j*4+p)));
        colors.push(color.r,color.g,color.b);uv.push(u,v);
        const k=base+i*7+j;
        if(i&&j)idx.push(k-8,k-1,k,k-8,k,k-7);
      }
    }
  }
  return surface(pos,uv,idx,colors);
}

// Leaves and flowers never share the same stem. Matrix batches keep the
// draw count independent of the number of plants.
export class LotusGarden {
  constructor(group, random) {
    this.group=group;
    this.plants=planLotusBeds(random);
    this.pose=new THREE.Object3D();
    const batch=(geometry,mat,n,shadow=true)=>{
      const mesh=new THREE.InstancedMesh(geometry,mat,n);
      mesh.frustumCulled=false;
      mesh.castShadow=shadow;
      mesh.receiveShadow=true;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      group.add(mesh);
      return mesh;
    };
    this.leafMaterial=new THREE.MeshStandardMaterial({map:veinMap(random),side:THREE.DoubleSide,
      vertexColors:true,roughness:.59,metalness:0});
    const petalMat=new THREE.MeshStandardMaterial({side:THREE.DoubleSide,vertexColors:true,roughness:.64});
    let nFlowers=0;
    const counts=[0,0,0];
    for (const p of this.plants){
      if(p.flower) p.index=nFlowers++;
      else {
        p.variant=p.raised?2:Math.floor(random()*2);
        p.index=counts[p.variant]++;
      }
    }
    this.leaves=counts.map((count,i)=>batch(lotusLeafGeometry(i),this.leafMaterial,count));
    this.flowers=[1,.45].map((open,i)=>batch(blossom(open),petalMat,Math.ceil((nFlowers-i)/2)));
    this.centres=batch(new THREE.CylinderGeometry(.026,.014,.029,12),
      new THREE.MeshStandardMaterial({color:0xf5b732}),nFlowers);
    this.stems=batch(new THREE.CylinderGeometry(.005,.007,1,6),
      new THREE.MeshStandardMaterial({color:0x65813a}),this.plants.filter(p=>p.raised).length,false);
    for (const p of this.plants) if (!p.flower) {
      const tint=new THREE.Color(0x7db696).lerp(new THREE.Color(0xfff5bc),p.shade);
      this.leaves[p.variant].setColorAt(p.index,tint);
    }
  }

  update(time,wind,presence,autumn,waves) {
    this.group.visible=presence>.035;
    if(!this.group.visible)return;
    this.leafMaterial.color.setHex(0xffffff).lerp(new THREE.Color(0xc79653),autumn*.82);
    const pose=this.pose,season=Math.sqrt(presence);
    let stem=0;
    for(const p of this.plants){
      const motion=Math.sin(time*1.52+p.phase+.39*p.x+.24*p.z);
      let ripple=0;
      if(!p.raised && waves) for (const ring of waves.rings) {
        const age=waves.time-ring.start, dx=p.x-ring.x, dz=p.z-ring.z;
        if(dx*dx+dz*dz>(1.46*age+.4)**2)continue;
        const f=Math.hypot(dx,dz)-1.46*age;
        ripple+=Math.cos(f*(28-6.5*f)+age*6.5)*ring.power*Math.exp(-f*f/(.069+age*.174)-age);
      }
      const y=p.raised?p.lift*season+.012:.022+.003*motion+THREE.MathUtils.clamp(.083*ripple,-.003,.009);
      pose.position.set(p.x,y,p.z);
      const tilt=p.raised ? .17*Math.cos(p.phase)+.064*motion*Math.min(1,wind):.018*motion+THREE.MathUtils.clamp(.15*ripple,-.014,.014);
      pose.rotation.set(tilt,p.yaw,tilt*.38);
      if (p.flower) {
        pose.scale.setScalar((.78+.41*p.shade)*season);
        pose.updateMatrix();
        this.flowers[p.index%2].setMatrixAt(p.index>>1,pose.matrix);
        pose.translateY(.03*season);pose.updateMatrix();
        this.centres.setMatrixAt(p.index,pose.matrix);
      } else {
        pose.scale.setScalar(p.r*(.18+.82*season));pose.updateMatrix();
        this.leaves[p.variant].setMatrixAt(p.index,pose.matrix);
      }
      if (p.raised){
        pose.rotation.set(0,0,0);
        pose.position.set(p.x,(y+p.bed)*.5,p.z);pose.scale.set(1,y-p.bed,1);
        pose.updateMatrix();this.stems.setMatrixAt(stem++,pose.matrix);
      }
    }
    for(const m of this.group.children)m.instanceMatrix.needsUpdate=true;
  }
}

