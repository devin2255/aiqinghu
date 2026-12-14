import { blendPair,swanDuet } from "./lake-dance.js";
import { swanPose,planSwanRoute,safeSwanPose } from "./swan-route-3d.js";
export { swanPose };
import * as THREE from "../vendor/three.module.min.js";

// Dimensions in lake metres. Local +X follows the bill, Y=0 is the waterline.
const TAU=Math.PI*2, {sin,cos}=Math;
const ivory=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.83});
// White down scatters light around the silhouette. Use diffuse skylight
// from the scene, so the bounce disappears at night and never casts shadows.
ivory.onBeforeCompile=shader=>{
  shader.vertexShader="varying vec3 vPlumage;\n"+shader.vertexShader.replace(
    "#include <begin_vertex>","#include <begin_vertex>\n vPlumage = position;");
  shader.fragmentShader="varying vec3 vPlumage;\n"+shader.fragmentShader.replace(
    "#include <opaque_fragment>", `#if NUM_HEMI_LIGHTS > 0
      vec3 bounce=hemisphereLights[0].skyColor;
      float light=dot(bounce,vec3(.36,.5,.14));
      #if NUM_DIR_LIGHTS == 0
        float skyFacing=clamp(.5+.5*dot(normal,hemisphereLights[0].direction),0.,1.);
        light*=.23+.51*skyFacing;
      #endif
      outgoingLight+=diffuseColor.rgb*light*vec3(.375,.36,.316);
    #endif
    float line=(vPlumage.y-.19*vPlumage.x+.15*vPlumage.z)*582.;
    float detail=1.-smoothstep(.8,3.2,fwidth(line));
    outgoingLight*=1.+.05*detail*sin(line+.31*sin(vPlumage.x*140.));
    #include <opaque_fragment>`);
};
const bill=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.38});
// Tint only the submerged fragments, including the moving head and bill.
for(const material of [ivory,bill]){
  const shade=material.onBeforeCompile;
  material.onBeforeCompile=function(shader,renderer){
    shade.call(this,shader,renderer);
    shader.vertexShader="varying float vDepthSwan;\n"+shader.vertexShader.replace(
      "#include <project_vertex>", "#include <project_vertex>\nvDepthSwan=-(modelMatrix*vec4(transformed,1.)).y;");
    shader.fragmentShader="varying float vDepthSwan;\n"+shader.fragmentShader.replace(
      "#include <opaque_fragment>", `outgoingLight*=exp(-max(0.,vDepthSwan)*vec3(1.55,.81,1.05));
      #include <opaque_fragment>`);
  };
  material.customProgramCacheKey=()=>material===ivory?"swan_feathers":"swan_bill";
}
const white=0xfffcf3, shadow=0xb4c1cd, black=0x18191d;

// A ring at each station of a swept cross section. Weld the seam so highlights
// wrap continuously around the neck. Only the neck changes shape during animation.
function surface(rows,sides) {
  const g=new THREE.BufferGeometry();
  for(const name of ["position","color"])
    g.setAttribute(name,new THREE.BufferAttribute(new Float32Array(rows*sides*3),3));
  const indices=[];
  for(let i=0;i<rows-1;i++) for(let j=0;j<sides;j++){
    const a=i*sides+j,b=i*sides+(j+1)%sides;
    indices.push(a,b,a+sides,b,b+sides,a+sides);
  }
  g.setIndex(indices);
  return g;
}

// Vary width, depth and colour along the keel instead of stretching one sphere.
function loft(profile,light,dark,segments=24) {
  const g=surface(profile.length,segments);
  const c=new THREE.Color(),a=new THREE.Color(dark),b=new THREE.Color(light);
  profile.forEach(([x,y,h,w],i)=>{
    for(let j=0;j<segments;j++){
      const angle=TAU*j/segments, u=cos(angle), v=sin(angle), k=i*segments+j;
      g.attributes.position.setXYZ(k,x,y+h*u,w*v);
      c.lerpColors(a,b,.5+.5*u);
      g.attributes.color.setXYZ(k,c.r,c.g,c.b);
    }
  });
  return g;
}

// Bake the feathers and facial detail into static, shared geometry. Three
// static draw calls and one articulated neck per swan, including both eyes.
function parts() {
  const vertices=[],colors=[],indices=[];
  function add(g,x=0,y=0,z=0,roll=0,yaw=0,pitch=0){
    const offset=vertices.length/3;
    g.rotateX(pitch).rotateZ(roll).rotateY(yaw).translate(x,y,z);
    vertices.push(...g.attributes.position.array);
    colors.push(...g.attributes.color.array);
    for(const k of g.index.array)indices.push(offset+k);
    g.dispose();
  }
  function oval(x,y,z,rx,ry,rz,top,bottom=top,angle=0,yaw=0,taper=0,detail=12){
    const rings=[];
    for(let i=0;i<=detail;i++){
      const t=i*Math.PI/detail,u=-cos(t),s=Math.max(.001,sin(t))*(1+taper*u);
      rings.push([rx*u,0,ry*s,rz*s]);
    }
    add(loft(rings,top,bottom,detail+4),x,y,z,angle,yaw);
  }
  function finish(){
    const g=new THREE.BufferGeometry();
    g.setAttribute("position",new THREE.Float32BufferAttribute(vertices,3));
    g.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
    g.setIndex(indices);
    g.computeVertexNormals();
    return g;
  }
  return {add,oval,finish};
}

function plumage(wing=0){
  const p=parts();
  if(!wing){
  p.add(loft([
    [-.672,.136,.002,.002],[-.56,.098,.07,.104],[-.46,.081,.128,.167],
    [-.31,.073,.177,.218],[-.15,.065,.202,.244],[.02,.064,.21,.246],
    [.17,.08,.205,.23],[.30,.11,.198,.198],[.39,.121,.164,.154],
    [.456,.122,.092,.099],[.484,.126,.037,.046],[.491,.13,.001,.001]
  ],white,0x96a8b3,36));
  // Tapering fan and layered folded primaries, with faint cool shadow at the roots.
  for(let k=-4;k<=4;k++)
    p.oval(-.491+.014*Math.abs(k),.13,.017*k,.226,.039,.051,0xf8f6ed,shadow,-.18,.067*k,.24);
  }
  for(const side of (wing?[wing]:[])){
    p.oval(-.108,.181,.133*side,.403,.136,.11,white,shadow,-.111,0,.20,24);
    for(let k=0;k<9;k++){
      const t=k/8;
      p.oval(-.337+.16*t,.249-.115*t,side*(.104+.123*t),
        .264-.08*t,.049,.054,k%2?white:0xf2f2ea,0xbcc6cc,-.36+.36*t,-side*.062,.32);
    }
    for(let k=0;k<8;k++){
      const t=k/7;
      p.oval(-.157+.175*t,.288-.139*t,side*(.129+.101*t+.029*sin(t*3.14)),
        .212-.065*t,.041,.036,white,0xc6d1db,-.33+.19*t,-side*.07,.19);
    }
    for(let k=0;k<8;k++){
      const t=k/7;
      p.oval(.012+.115*t,.279-.14*t,side*(.129+.105*t+.031*sin(t*Math.PI)),
        .161-.05*t,.043,.034,white,0xc4cdd2,-.26+.05*t,.101*side,.17);
    }
    p.oval(.11,.184,.156*side,.18,.10,.072,white,0xc3ced6,-.21,.106*side,.02,18);
  }
  return p.finish();
}

function face(){
  const skull=parts(),mask=parts();
  skull.oval(.018,0,0,.124,.087,.079,white,0xd3d3c7,-.092,0,-.05,24);
  skull.oval(.06,-.025,0,.083,.056,.066,0xfff8e9,0xded7c9,-.22,0,0,18);
  // Orange bill with dark nail, chin seam, basal knob and black lores.
  mask.add(loft([[.092,-.012,.032,.05],[.13,-.026,.032,.044],
    [.18,-.047,.02,.034],[.216,-.06,.015,.032],[.235,-.066,.009,.021],
    [.24,-.068,.001,.001]],0xff8131,0xc44718));
  mask.oval(.216,-.071,0,.025,.008,.029,black,black,-.2);
  mask.oval(.157,-.061,0,.071,.006,.035,black,black,-.249);
  mask.oval(.115,.014,0,.035,.037,.043,0x26232a,black,-.33);
  for(const s of [-1,1]){
    mask.oval(.093,-.004,.052*s,.058,.027,.012,black,black,-.36,.40*s,.36);
    mask.oval(.046,.009,.075*s,.015,.014,.009,0x3a261f,black);
    mask.oval(.048,.01,.082*s,.009,.009,.004,0x090806);
    mask.oval(.051,.014,.086*s,.0026,.0026,.0014,0xffffff);
    mask.oval(.169,-.03,.03*s,.012,.004,.004,0x75210e,black,-.39);
  }
  return [skull.finish(),mask.finish()];
}

const rows=33, sides=16;
function neckMesh(){
  const g=surface(rows,sides), dye=new THREE.Color(), cream=new THREE.Color(0xe8e1cf);
  g.attributes.position.setUsage(THREE.DynamicDrawUsage);
  g.boundingSphere=new THREE.Sphere(new THREE.Vector3(.62,.43,0),.87);
  for(let i=0;i<rows;i++){
    const t=i/(rows-1);
    dye.set(white).lerp(cream,t*t);
    for(let j=0;j<sides;j++){
      const shade=.95+.05*cos(TAU*j/sides);
      g.attributes.color.setXYZ(i*sides+j,dye.r*shade,dye.g*shade,dye.b*shade);
    }
  }
  return g;
}

const upright=[[.263,.118,.164],[.345,.288,.122],[.454,.449,.074],
  [.423,.6,.063],[.376,.747,.057],[.421,.857,.057],[.52,.884,.065]];
const feeding=[[.263,.118,.164],[.414,.261,.122],[.563,.323,.074],
  [.708,.35,.063],[.862,.327,.057],[.98,.246,.057],[1.027,.14,.065]];

function rig(parent,index,geometries,route){
  const group=new THREE.Group(), head=new THREE.Group();
  group.name=index?"白天鹅 · 伴游":"白天鹅 · 领游";
  group.scale.setScalar(index ? .94 : 1.035);
  parent.add(group);
  group.add(head);
  const wings=[-1,1].map((side,i)=>{
    const joint=new THREE.Group();
    joint.position.set(.08,.14,.08*side);
    const mesh=new THREE.Mesh(geometries[i+3],ivory);
    mesh.position.copy(joint.position).negate();
    mesh.castShadow=mesh.receiveShadow=true;
    joint.add(mesh);group.add(joint);
    return joint;
  });
  const neck=neckMesh();
  for(const [joint,geo,material] of [[group,geometries[0],ivory],[group,neck,ivory],
      [head,geometries[1],ivory],[head,geometries[2],bill]]){
    const m=new THREE.Mesh(geo,material);
    m.castShadow=m.receiveShadow=true;
    joint.add(m);
  }
  const path=new THREE.CatmullRomCurve3(upright.map(()=>new THREE.Vector3()));
  const tangent=new THREE.Vector3(), normal=new THREE.Vector3(),side=new THREE.Vector3();
  const pt=new THREE.Vector3(),axis=new THREE.Vector3(0,0,1);
  const tip=new THREE.Vector3();
  function animate(time,water,pose=swanPose(index,time,route)){
    const lift=pose.wing||0;
    wings.forEach((joint,i)=>{
      joint.rotation.x=(i?-1:1)*lift*.93;
      joint.rotation.z=-.74*lift;
      joint.rotation.y=(i?1:-1)*lift*.48;
    });
    const {x,z,fx,fz,reach,speed,dive,depth,pitch,bow}=pose, phase=time+index*4.71;
    const bob=.009*sin(2.12*phase)+.005*sin(3.71*phase);
    const rest=(1-reach)*(1-dive);
    group.position.set(x,bob*rest-depth,z);
    group.rotation.set(.014*sin(1.28*phase),-Math.atan2(fz,fx),
      pitch+.013*sin(1.51*phase)*rest,"YZX");
    // Partners face inward and answer one another with a staggered bow.
    // Fold the S curve forward on descent and keep the bill level underwater.
    const turn=(.32*sin(.6*phase)+.14*cos(1.19*phase))*(1-bow)*(1-dive)
      +(index?1:-1)*1.08*bow;
    const stretch=reach+dive+.24*bow;
    for(let i=0;i<upright.length;i++){
      const [ux,uy]=upright[i],[hx,hy]=feeding[i], f=i/6;
      path.points[i].set(ux+(hx-ux)*stretch+.048*f*sin(.85*phase)*rest,
        uy+(hy-uy)*stretch+f*(.025*cos(.62*phase)*rest-.085*dive-.06*bow),
        .24*f*f*turn);
    }
    head.position.copy(path.points[6]);
    head.rotation.set(.04*cos(.93*phase),-turn,
      (-.11+.106*sin(1.24*phase))*(1-dive)-.53*reach-.23*bow,"YZX");
    const p=neck.attributes.position;
    for(let i=0;i<rows;i++){
      const u=i/(rows-1), seg=Math.min(5,Math.floor(6*u)), f=6*u-seg;
      path.getPoint(u,pt);
      path.getTangent(u,tangent);
      normal.crossVectors(axis,tangent).normalize();
      side.crossVectors(tangent,normal);
      const r=(1-f)*upright[seg][2]+f*upright[seg+1][2];
      for(let k=0;k<sides;k++){
        const q=k*TAU/sides, v=r*cos(q), w=r*sin(q);
        p.setXYZ(i*sides+k,pt.x+normal.x*v+side.x*w,pt.y+normal.y*v+side.y*w,pt.z+normal.z*v+side.z*w);
      }
    }
    p.needsUpdate=true;
    neck.computeVertexNormals();
    // Blend into the breast at the neck root instead of a visible hard collar.
    const normals=neck.attributes.normal;
    for(let i=0;i<6*sides;i++){
      pt.fromBufferAttribute(p,i);
      normal.set((pt.x-.19)*.63,pt.y-.098,pt.z).normalize();
      tangent.fromBufferAttribute(normals,i).lerp(normal,.84*(1-i/(6*sides))).normalize();
      normals.setXYZ(i,tangent.x,tangent.y,tangent.z);
    }
    head.localToWorld(tip.set(.238,-.066,0));
    if(water){
      const u=water.surfaceMat.uniforms;
      u.uSwans.value[index].set(x,z,fx,fz);
      u.uSwim.value.setComponent(index,Math.min(1,speed*2.4)*(1-THREE.MathUtils.smoothstep(depth,0,.38)));
      if(tip.y<=0 && !this.dipping)water.addWorldImpulse(tip.x,tip.z,.23,.013);
      if(this.submerged!==undefined && this.submerged!==(depth>.26)){
        water.addWorldImpulse(x,z,.52,depth>.26?-.023:.019);
      }
    }
    this.dipping=tip.y<=0;
    this.submerged=depth>.26;
  }
  return {group,head,neck,tip,animate,dipping:false};
}

export class SwanPair {
  constructor(parent,plants=[]){
    const route=planSwanRoute(plants);
    this.route=route;
    this.localPlants=plants.filter(p=>p.x>1&&p.x<14&&p.z>-1&&p.z<12);
    this.birds=[];
    this.clock=0;this.last=0;this.pace=1;
    if(!route)return;
    const geometries=[plumage(),...face(),plumage(-1),plumage(1)];
    this.birds=[rig(parent,0,geometries,route),rig(parent,1,geometries,route)];
    this.update(0);
  }
  update(time,water,dance){
    if(!this.birds.length)return;
    const elapsed=Math.max(0,time-this.last),dt=Math.min(.1,elapsed);
    this.last=time;
    // Finish a dive or a distant leg on the verified patrol path. Leave and
    // rejoin at the same pair of safe surface positions, never across a pier.
    if(!this.anchor){
      const speed=dance?.active?4.5:1;
      this.pace+=(speed-this.pace)*(1-Math.exp(-2.4*dt));
      this.clock+=elapsed*this.pace;
      const poses=[0,1].map(i=>swanPose(i,this.clock,this.route));
      if(dance?.active && poses.every(p=>!p.dive && p.x>=4 && p.x<=9.6 && p.z>=2.65 && p.z<=7.96)){
        this.anchor=poses;
        this.pair=poses;
        this.pace=1;
      }
      this.birds.forEach((bird,i)=>bird.animate(time,water,poses[i]));
      return;
    }
    const target=dance?.active?swanDuet(dance):this.anchor;
    let pair=blendPair(this.pair,target,dt);
    if(!pair.every(p=>safeSwanPose(p,this.localPlants))) {
      pair=blendPair(this.pair,this.anchor,dt);
      if(!pair.every(p=>safeSwanPose(p,this.localPlants)))pair=this.pair;
    }
    this.pair=pair;
    this.birds.forEach((bird,i)=>bird.animate(time,water,pair[i]));
    if(!dance?.active && pair.every((p,i)=>{
      const q=this.anchor[i];
      return Math.hypot(q.x-p.x,q.z-p.z,q.fx-p.fx,q.fz-p.fz,p.reach-q.reach,p.wing)<.01;
    })) this.anchor=null;
  }
}

