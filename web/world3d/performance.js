// The clock measures presented frames, including intentional pacing. A slow
// driver must stay slow for two windows before a quality change is allowed.
export const profiles = [
  { id:"eco", label:"节能", scale:.68, maxPixels:960*600,   reflection:4, shadow:12, weather:.35, ao:false, bloom:false, fps:24 },
  { id:"smooth", label:"流畅", scale:.85, maxPixels:1440*900, reflection:2, shadow:4, weather:.65, ao:false, bloom:true, fps:60 },
  { id:"balanced", label:"均衡", scale:1, maxPixels:1920*1200, reflection:2, shadow:2, weather:.85, ao:true, bloom:true, fps:60 },
  { id:"quality", label:"高画质", scale:1, maxPixels:3840*2160, reflection:1, shadow:1, weather:1, ao:true, bloom:true, fps:60 },
];

export function pixelRatio(profile,w,h,dpr) {
  return Math.min(Math.min(dpr || 1,2)*profile.scale, Math.sqrt(profile.maxPixels/(w*h)));
}

export function graphicsTier(gl) {
  if (!gl || !(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"))) return "lite";
  const debug = gl.getExtension("WEBGL_debug_renderer_info");
  const name = debug ? String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)) : "";
  if (/swiftshader|llvmpipe|microsoft basic render|software rasterizer/i.test(name)) return "software";
  if (/intel.*(hd graphics|uhd|iris)|vega [0-9]/i.test(name)) return "smooth";
  return "balanced";
}

export class AdaptivePerformance {
  constructor(mode, tier="balanced") {
    this.tier=tier;
    this.select(mode);
  }
  select(mode) {
    this.auto=mode==="auto";
    const start=this.auto ? this.tier : mode;
    this.index=profiles.findIndex(p=>p.id===start);
    if(this.index<0) this.index=2;
    this.noUpgradeUntil=0;
    this.lastUpgrade=-Infinity;
    this.reset();
  }
  get profile(){ return profiles[this.index]; }
  limit(desktop) {
    return desktop && this.auto ? Math.min(30,this.profile.fps) : this.profile.fps;
  }
  reset() {
    this.last=0;
    this.due=0;
    this.slow=this.fast=0;
    this.samples=this.duration=this.cpu=0;
  }
  next(now,desktop) {
    const period=1000/this.limit(desktop);
    if(now+0.8<this.due) return 0;
    const elapsed=this.last ? now-this.last : period;
    if(elapsed>1000) this.reset();
    this.due=Math.max(this.due+period,now+0.1);
    if(this.due<=now+0.8) this.due=now+period;
    this.last=now;
    return Math.min(100,elapsed);
  }
  sample(now,elapsed,cost,desktop) {
    if(!this.auto) return false;
    this.duration+=elapsed;
    this.samples++;
    this.cpu+=cost;
    if(this.duration<2500) return false;
    const fps=1000*this.samples/this.duration;
    const target=this.limit(desktop);
    this.slow=fps<target*.74 ? this.slow+1 : 0;
    this.fast=fps>target*.93 && this.cpu/this.samples<650/target ? this.fast+1 : 0;
    this.samples=this.duration=this.cpu=0;
    if(this.slow>=2 && this.index>0) {
      this.index--;
      this.noUpgradeUntil=now+(now-this.lastUpgrade<12000 ? 120000 : 30000);
    } else if(this.fast>=6 && this.index<(desktop ? 2 : 3) && now>=this.noUpgradeUntil) {
      this.index++;
      this.lastUpgrade=now;
    } else return false;
    this.reset();
    return true;
  }
}
