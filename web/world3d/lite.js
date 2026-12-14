// Reuse a captured lake view behind a small 2D weather layer. Never request
// a second context type from the original WebGL canvas.
export function startLite(canvas, atmosphere, paused) {
  const layer = canvas.cloneNode(false);
  canvas.replaceWith(layer);
  layer.style.background = 'center / cover no-repeat url("assets/lake-lite.jpg")';
  const ctx = layer.getContext("2d");
  const drops = Array.from({length:160},()=>[Math.random(),Math.random(),Math.random()]);
  let last=0, active=false;
  function resize() {
    layer.width=Math.min(innerWidth,960);
    layer.height=Math.round(layer.width*innerHeight/Math.max(1,innerWidth));
  }
  resize();
  window.addEventListener("resize",resize);
  function draw() {
    if (document.hidden || paused()) return;
    const now=performance.now(), dt=Math.min(.1,(now-last)/1000);
    last=now;
    const effect=atmosphere().effect;
    const snow=effect==="snow", light=effect==="drizzle";
    const visible=snow || light || effect==="rain";
    if (!visible && !active) return;
    active=visible;
    const w=layer.width, h=layer.height;
    ctx.clearRect(0,0,w,h);
    if (!visible) return;
    ctx.fillStyle=snow?"rgba(255,255,255,.75)":"rgba(227,244,255,.35)";
    for(const p of drops.slice(0,light?55:160)) {
      p[0]=(p[0]+dt*.025)%1;
      p[1]=(p[1]+dt*(snow?.06:light?.55:1.1)*(.6+p[2]))%1;
      if(snow) {
        ctx.beginPath();
        ctx.arc(p[0]*w,p[1]*h,.6+p[2]*1.5,0,Math.PI*2);
        ctx.fill();
      } else ctx.fillRect(p[0]*w,p[1]*h,1,light?4:10);
    }
  }
  setInterval(draw,1000/15);
  window.chrome?.webview?.postMessage({type:"engine:lite-ready",payload:"2d"});
}
