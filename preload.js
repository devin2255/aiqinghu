const { contextBridge, ipcRenderer } = require("electron");

// Report visible UI panel bounds to the native desktop mouse hook so clicks on
// UI cards stay in-app while clicks on open lake water feed fish without
// interfering with Windows desktop icons.
let stopDeskRegions = null;

ipcRenderer.on("wallpaper:track-controls", (_event, enabled) => {
  stopDeskRegions?.();
  stopDeskRegions = null;
  if (!enabled) return;

  const selector = "#journal, #demo-menu, #menu, .overlay:not(.hidden)";
  let lastKey = "";

  function report() {
    if (!innerWidth || !innerHeight) return;
    const regions = [];
    for (const el of document.querySelectorAll(selector)) {
      const r = el.getBoundingClientRect();
      if (r.width > 1 && r.height > 1) {
        regions.push([
          r.left / innerWidth,
          r.top / innerHeight,
          r.right / innerWidth,
          r.bottom / innerHeight,
        ]);
      }
    }
    const key = JSON.stringify(regions);
    if (key === lastKey) return;
    lastKey = key;
    ipcRenderer.send("wallpaper:control-regions", regions);
  }

  const resize = new ResizeObserver(report);
  const mutations = new MutationObserver(report);
  mutations.observe(document.body, { attributes: true, subtree: true, attributeFilter: ["class", "hidden", "data-view"] });
  for (const el of document.querySelectorAll("#journal, #demo-menu, #menu, .overlay")) {
    resize.observe(el);
  }
  window.addEventListener("resize", report);
  stopDeskRegions = () => {
    resize.disconnect();
    mutations.disconnect();
    window.removeEventListener("resize", report);
  };
  report();
});

contextBridge.exposeInMainWorld("wallpaper", {
  toggle: () => ipcRenderer.invoke("wallpaper:toggle"),
  state: () => ipcRenderer.invoke("wallpaper:state"),
  onNotice: (cb) => ipcRenderer.on("wallpaper:notice", (_event, message) => cb(message)),
  onChange: (cb) => ipcRenderer.on("wallpaper-state", (_event, on) => cb(!!on)),
});

contextBridge.exposeInMainWorld("scenePreview", {
  state: () => ipcRenderer.invoke("scene:preview-state"),
  set: (key, value) => ipcRenderer.send("scene:preview", key, value),
  onChange: (cb) => ipcRenderer.on("scene:preview", (_event, value) => cb(value)),
});

contextBridge.exposeInMainWorld("fishCard", {
  copyText: (text) => ipcRenderer.invoke("clipboard:write", String(text || "")),
  readText: () => ipcRenderer.invoke("clipboard:read"),
});
