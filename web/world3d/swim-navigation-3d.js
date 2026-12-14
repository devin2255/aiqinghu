// Clearances in metres. Above water the stone caps block a swan's neck.
// Below them only the tapered supports, posts and masonry are solid.
import { STEPPING_STONES_3D, FOOTBRIDGE_3D, fromPhoto, signedDistToShore,
  bridgePierDistance } from "./lake-layout-3d.js";

const posts = [[378,185],[315,268]].map(pair=>{
  const [x,z]=fromPhoto(...pair);
  return {x,z,r:.22,pillarRadius:.024};
});
const b=FOOTBRIDGE_3D, dx=b.x1-b.x0, dz=b.z1-b.z0;
const offset=.45*b.width/Math.hypot(dx,dz);
for(const t of [.06,.42,.78]) for(const side of [-1,1]){
  posts.push({x:b.x0+t*dx+side*dz*offset,z:b.z0+t*dz-side*dx*offset,
    r:.45,pillarRadius:.088});
}
const piles=[...STEPPING_STONES_3D,...posts];

export function swimClearance(x,z,normal,surface=false){
  let dist=signedDistToShore(x,z,normal);
  dist=bridgePierDistance(x,z,dist,normal);
  for(const p of piles){
    const dx=x-p.x, dz=z-p.z;
    const radius=surface?p.r:p.pillarRadius*1.08;
    const d2=dx*dx+dz*dz;
    if(dist+radius<=0 || d2>=(dist+radius)**2)continue;
    const d=Math.sqrt(d2);
    dist=d-radius;
    if(normal){
      normal.x=d?dx/d:1;
      normal.z=d?dz/d:0;
    }
  }
  return dist;
}

const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));

// Only run the fan when the forward swept path is obstructed. Score whole
// exits, not individual normals (opposite pillars can cancel one another).
function escapeCourse(f,margin,range,goal,clear){
  let best=-Infinity, course=f.heading;
  const side=Math.sign(f.turnRate)||Math.sign(Math.sin(f.wanderPhase))||1;
  for(let k=1;k<=12;k++){
    const angle=f.heading+side*(k%2?1:-1)*Math.ceil(k/2)*Math.PI/6;
    const dx=Math.cos(angle), dz=Math.sin(angle);
    let score=.18*Math.cos(angle-goal)+.12*Math.cos(angle-f.heading);
    for(let i=1;i<=4;i++){
      const d=range*i/4;
      const gap=swimClearance(f.x+dx*d,f.z+dz*d)-margin;
      if(gap<Math.min(0,clear)-.001){score-=5-i;break;}
      score+=Math.min(gap,.6)*(i===1?2:1);
    }
    if(score>best){best=score;course=angle;}
  }
  return {course,best};
}

export function moveFish(f,dt,length,goal,targetSpeed,limit){
  const radius=Math.max(.22,length*.46+.025);
  const snug=Math.max(.16,.26*length+.018);
  const range=clamp(.33+.48*Math.max(f.speed,targetSpeed),.52,1.55);
  const n=f.contactNormal??={x:0,z:0};
  const clearance=swimClearance(f.x,f.z,n);
  if(clearance>=radius+.06)f.narrow=false;
  let margin=f.narrow?snug:radius;
  let gap=clearance-margin;
  f.avoidTime=Math.max(0,(f.avoidTime||0)-dt);
  if(!f.avoidTime && gap<range+.06){
    const hx=Math.cos(f.heading), hz=Math.sin(f.heading);
    let blocked=gap<.075 && hx*n.x+hz*n.z<.08;
    for(let i=1;!blocked && i<=4;i++){
      const step=range*i/4;
      blocked=swimClearance(f.x+hx*step,f.z+hz*step)-margin < Math.min(.055,gap+.015);
    }
    if(blocked){
      let exit=escapeCourse(f,margin,range,goal,gap);
      // A fish caught between two posts can fit lengthwise even when
      // there is no room to turn a full body-length circle.
      if(exit.best<0 && !f.narrow){
        const tight=escapeCourse(f,snug,range,goal,clearance-snug);
        if(tight.best>exit.best){
          f.narrow=true;
          margin=snug;
          gap=clearance-margin;
          exit=tight;
        }
      }
      f.exitHeading=exit.course;
      // Keep the same turn through the tangent, even with food behind a pier.
      f.avoidTime=.58+Math.abs(wrap(f.exitHeading-f.heading))*.32;
    }
  }
  const avoiding=f.avoidTime>0;
  if(avoiding)limit=4.15;
  const diff=avoiding?f.exitHeading-f.heading:wrap(goal-f.heading);
  const turn=clamp(diff*(avoiding?5:3.4),-limit,limit);
  f.turnRate+=(turn-f.turnRate)*(1-Math.exp(-dt*(avoiding?11:7.3)));
  f.heading+=f.turnRate*dt;
  targetSpeed*=1-.47*Math.min(1,Math.abs(diff));
  f.speed+=(targetSpeed-f.speed)*(1-Math.exp(-dt*(targetSpeed>f.speed?3.5:1.9)));

  // Brake only the inward component. Sliding tangentially lets a fish
  // escape a concave bank even while its body is still turning.
  let vx=Math.cos(f.heading)*f.speed, vz=Math.sin(f.heading)*f.speed;
  if(gap<.25){
    const inward=Math.min(0,vx*n.x+vz*n.z)*(1-clamp(gap/.25,0,1));
    vx-=inward*n.x;
    vz-=inward*n.z;
  }
  const prevX=f.x,prevZ=f.z;
  f.x+=vx*dt;
  f.z+=vz*dt;
  // Usually skipped. Covers resizing in place and simultaneous contacts.
  if(gap<=dt*f.speed+.001){
    for(let i=0;i<5;i++){
      const overlap=margin-swimClearance(f.x,f.z,n);
      if(overlap<=0)break;
      if(i===4 && gap>=0){
        f.x=prevX;
        f.z=prevZ;
        break;
      }
      f.x+=n.x*(overlap+.0001);
      f.z+=n.z*(overlap+.0001);
    }
  }
}
