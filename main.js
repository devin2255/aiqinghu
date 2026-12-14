const {
  app,
  BrowserWindow,
  Menu,
  ipcMain,
  Tray,
  globalShortcut,
  nativeImage,
  screen,
  clipboard,
  shell,
  dialog,
} = require("electron");
const { spawn, spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { matchDisplays, targetAt, normalizedPoint } = require("./desktop-layout");

app.setName("爱情湖");

function isDirWritable(dir) {
  if (!dir) return false;
  try {
    fs.mkdirSync(dir, { recursive: true });
    const probe = path.join(dir, `.probe-${process.pid}-${Date.now()}`);
    fs.writeFileSync(probe, "ok");
    fs.unlinkSync(probe);
    return true;
  } catch {
    return false;
  }
}

function pickWritableUserData() {
  const exeHostDir = path.dirname(process.env.PORTABLE_EXECUTABLE_FILE || process.execPath);
  const candidates = [];
  if (process.env.AIQINGHU_DATA_DIR) candidates.push(process.env.AIQINGHU_DATA_DIR);
  try { candidates.push(path.join(app.getPath("appData"), "aiqinghu-desktop")); } catch { /* ignore */ }
  candidates.push(path.join(exeHostDir, "aiqinghu-data"));
  try { candidates.push(path.join(os.tmpdir(), "aiqinghu-desktop")); } catch { /* ignore */ }
  for (const dir of candidates) {
    if (isDirWritable(dir)) return dir;
  }
  return candidates[0];
}

const resolvedUserData = pickWritableUserData();
app.setPath("userData", resolvedUserData);
// Ensure temp path is also writable even if Windows security software blocks AppData\Local\Temp
if (!isDirWritable(os.tmpdir())) {
  const fallbackTemp = path.join(resolvedUserData, "tmp");
  if (isDirWritable(fallbackTemp)) {
    process.env.TEMP = fallbackTemp;
    process.env.TMP = fallbackTemp;
    try { app.setPath("temp", fallbackTemp); } catch { /* ignore */ }
  }
}
app.commandLine.appendSwitch("disable-features", "CalculateNativeWinOcclusion");

const startupLogPath = path.join(resolvedUserData, "startup.log");
function logStartup(stage, detail = "") {
  const line = `${new Date().toISOString()} [pid=${process.pid}] ${stage}${detail ? " | " + detail : ""}\n`;
  try { fs.appendFileSync(startupLogPath, line, "utf8"); } catch { /* ignore */ }
}

logStartup("boot", `execPath=${process.execPath} userData=${resolvedUserData} portable=${process.env.PORTABLE_EXECUTABLE_FILE || ""}`);

process.on("uncaughtException", (err) => {
  logStartup("uncaughtException", String((err && err.stack) || err));
  try { dialog.showErrorBox("爱情湖启动异常", `发生未捕获错误：\n${err && err.message || err}\n\n日志位置：${startupLogPath}`); } catch { /* ignore */ }
});
process.on("unhandledRejection", (reason) => {
  logStartup("unhandledRejection", String((reason && reason.stack) || reason));
});

const loginArgument = "--aiqinghu-login";
const previewChoices = {
  weather: ["auto", "clear", "wind", "rain", "snow", "drizzle"],
  season: ["auto", "spring", "summer", "autumn", "winter"],
  time: ["auto", "dawn", "noon", "dusk", "night", "fast"],
};

let win = null;
let tray = null;
let wallpaperOn = false;
let wallpaperStarting = false;
let savedBounds = null;
let savedMaximized = false;
let savedMinimumSize = null;
let toggleBusy = false;
let detachDone = false;
let applicationQuitting = false;
let displayRefreshTimer = null;
let displayRefreshBusy = false;
let deskHover = null;
let deskProc = null;
let deskBuf = "";
let deskRetry = null;
let deskFailures = 0;

const wallpaperWindows = new Map();
const previewPath = path.join(app.getPath("userData"), "scene-preview.json");
const previewState = readPreviewState();

function broadcast(channel, value) {
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed() && !w.webContents.isDestroyed()) {
      w.webContents.send(channel, value);
    }
  }
}

function psExe() {
  return path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
}

function scriptFile() {
  const source = fs.readFileSync(path.join(__dirname, "wallpaper.ps1"));
  const stamp = crypto.createHash("sha256").update(source).digest("hex").slice(0, 16);
  const runtimeDir = path.join(resolvedUserData, "runtime");
  fs.mkdirSync(runtimeDir, { recursive: true });
  const dest = path.join(runtimeDir, "aiqinghu-wallpaper-" + stamp + ".ps1");
  if (!fs.existsSync(dest)) {
    try { fs.writeFileSync(dest, source, { flag: "wx" }); }
    catch (err) { if (err.code !== "EEXIST") throw err; }
  }
  return dest;
}

function hwndOf(target) {
  const buf = target.getNativeWindowHandle();
  if (buf.length >= 8) return buf.readBigInt64LE(0).toString();
  return String(buf.readInt32LE(0));
}

function runPs(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(psExe(), [
      "-NoProfile",
      "-NonInteractive",
      "-ExecutionPolicy", "Bypass",
      "-File", scriptFile(),
      ...args,
    ], { windowsHide: true });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => { out += d.toString("utf8"); });
    child.stderr.on("data", (d) => { err += d.toString("utf8"); });
    child.on("error", reject);
    child.on("close", (code) => {
      const line = out.trim().split(/\r?\n/).filter(Boolean).pop() || "";
      if (code !== 0 || line.startsWith("ERR")) reject(new Error((line || err || ("exit " + code)).trim()));
      else resolve(line);
    });
  });
}

function prefPath() {
  return path.join(app.getPath("userData"), "wallpaper.json");
}

function backupPath() {
  return path.join(app.getPath("userData"), "wallpaper-backup.txt");
}

function readPref() {
  try { return JSON.parse(fs.readFileSync(prefPath(), "utf8")).on === true; }
  catch { return false; }
}

function writePref(on) {
  try {
    fs.mkdirSync(path.dirname(prefPath()), { recursive: true });
    fs.writeFileSync(prefPath(), JSON.stringify({ on: !!on }));
  } catch { /* ignore */ }
}

function readPreviewState() {
  let saved;
  try { saved = JSON.parse(fs.readFileSync(previewPath, "utf8")); }
  catch { saved = null; }
  return Object.fromEntries(
    Object.entries(previewChoices).map(([k, vals]) => [k, vals.includes(saved?.[k]) ? saved[k] : "auto"])
  );
}

function savePreviewState() {
  try {
    fs.mkdirSync(path.dirname(previewPath), { recursive: true });
    fs.writeFileSync(previewPath, JSON.stringify(previewState));
  } catch { /* ignore */ }
}

function logWallpaperError(err) {
  try {
    fs.mkdirSync(app.getPath("userData"), { recursive: true });
    fs.writeFileSync(
      path.join(app.getPath("userData"), "wallpaper-error.log"),
      new Date().toISOString() + "\n" + String((err && err.stack) || err)
    );
  } catch { /* ignore */ }
}

let cachedAppIcon = null;
function appIcon() {
  if (!cachedAppIcon) {
    cachedAppIcon = nativeImage.createFromBuffer(
      fs.readFileSync(path.join(__dirname, "assets", "aiqinghu-icon.png"))
    );
  }
  return cachedAppIcon;
}

function makeTrayIcon() {
  return appIcon().resize({ width: 32, height: 32, quality: "best" });
}

function balloon(content) {
  if (!tray || tray.isDestroyed()) return;
  try { tray.displayBalloon({ title: "爱情湖", content }); } catch { /* ignore */ }
}

function loginMenuItem() {
  if (!app.isPackaged || process.platform !== "win32") return null;
  const executable = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
  const options = { path: `"${executable}"`, args: [loginArgument] };
  const name = "AiqinghuDesktopLake";
  const isEnabled = () => app.getLoginItemSettings(options).launchItems.some(
    (item) => item.name === name && item.scope === "user" && item.enabled
  );
  return {
    type: "checkbox",
    label: "开机自启并铺到桌面",
    checked: isEnabled(),
    click: (item) => {
      try {
        app.setLoginItemSettings({ ...options, name, openAtLogin: item.checked, enabled: item.checked });
      } catch (err) {
        logWallpaperError(err);
        balloon("开机自启设置失败，请重试。");
      }
      refreshTrayMenu();
    },
  };
}

function refreshTrayMenu() {
  if (!tray || tray.isDestroyed()) return;
  const login = loginMenuItem();
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: wallpaperOn ? "恢复窗口" : "铺到桌面 (F11)", click: () => toggleWallpaper() },
    ...(login ? [login] : []),
    { type: "separator" },
    { label: `检查更新（当前 v${app.getVersion()}）`, click: () =>
      shell.openExternal("https://github.com/devin2255/aiqinghu/releases/latest") },
    { label: "退出爱情湖", click: () => app.quit() },
  ]));
}

function ensureTray() {
  if (tray && !tray.isDestroyed()) return;
  try {
    tray = new Tray(makeTrayIcon());
    tray.setToolTip("爱情湖 · 安理北校四季养鱼桌面（单击恢复/显示窗口）");
    tray.on("click", () => {
      if (wallpaperOn) toggleWallpaper();
      else if (win && !win.isDestroyed()) {
        if (win.isMinimized()) win.restore();
        win.show();
        win.focus();
      }
    });
    refreshTrayMenu();
  } catch (err) {
    tray = null;
    logWallpaperError(err);
  }
}

function parseOk(line) {
  const out = {};
  String(line).replace(/\b([a-zA-Z]+)=(-?\d+)/g, (_, k, v) => {
    out[k] = v;
    return _;
  });
  return out;
}

function delay(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitUnmaximize() {
  if (win.isFullScreen()) {
    await Promise.race([
      new Promise((r) => { win.once("leave-full-screen", r); win.setFullScreen(false); }),
      delay(800),
    ]);
  }
  if (win.isMaximized()) {
    await Promise.race([
      new Promise((r) => { win.once("unmaximize", r); win.unmaximize(); }),
      delay(800),
    ]);
  }
}

function registerWallpaperHotkey() {
  if (globalShortcut.isRegistered("F11")) return true;
  try {
    return globalShortcut.register("F11", () => {
      if (wallpaperOn) toggleWallpaper();
    });
  } catch (err) {
    logWallpaperError(err);
    return false;
  }
}

function unregisterWallpaperHotkey() {
  try {
    if (globalShortcut.isRegistered("F11")) globalShortcut.unregister("F11");
  } catch { /* ignore */ }
}

const DESK_BOOT = `window.__desk=function(type,x,y,b){
  if(type==="leave"){
    var lake=document.getElementById("pond");
    if(lake) lake.dispatchEvent(new PointerEvent("pointerleave",{bubbles:true}));
    return;
  }
  var el=document.elementFromPoint(x,y);
  if(!el) return;
  var base={bubbles:true,cancelable:true,composed:true,clientX:x,clientY:y,button:b,view:window};
  if(type==="tap"){
    if(el.id!=="pond") return;
    window.__desk("down",x,y,0);
    window.__desk("up",x,y,0);
    return;
  }
  if(type==="cancel"){
    window.dispatchEvent(new PointerEvent("pointercancel",base));
    return;
  }
  if(type==="move"){
    el.dispatchEvent(new PointerEvent("pointermove",Object.assign({},base,{buttons:0})));
    el.dispatchEvent(new MouseEvent("mousemove",Object.assign({},base,{buttons:0})));
    return;
  }
  if(type==="down"){
    var down=Object.assign({},base,{buttons:b===2?2:1});
    el.dispatchEvent(new PointerEvent("pointerdown",down));
    el.dispatchEvent(new MouseEvent("mousedown",down));
    return;
  }
  if(type==="up"){
    el.dispatchEvent(new PointerEvent("pointerup",base));
    el.dispatchEvent(new MouseEvent("mouseup",base));
    if(b===2) el.dispatchEvent(new MouseEvent("contextmenu",base));
    else el.dispatchEvent(new MouseEvent("click",base));
    return;
  }
  if(type==="wheel"){
    if(!el.dispatchEvent(new WheelEvent("wheel",Object.assign({},base,{deltaY:b})))) return;
    for(var target=el;target;target=target.parentElement){
      var style=getComputedStyle(target);
      if(!/^(auto|scroll)$/.test(style.overflowY)) continue;
      var before=target.scrollTop;
      target.scrollTop+=b;
      if(target.scrollTop!==before || style.overscrollBehaviorY!=="auto") break;
    }
  }
};
undefined;`;

function installDeskClient(target = win) {
  if (!target || target.isDestroyed()) return Promise.resolve();
  if (deskProc) target.webContents.send("wallpaper:track-controls", true);
  return target.webContents.executeJavaScript(DESK_BOOT).catch(() => {});
}

function hookExe() {
  const dir = app.getPath("userData");
  fs.mkdirSync(dir, { recursive: true });
  const source = fs.readFileSync(path.join(__dirname, "desk-input.cs"));
  const stamp = crypto.createHash("sha256").update(source).digest("hex").slice(0, 16);
  const exe = path.join(dir, "desk-input-" + stamp + ".exe");
  if (fs.existsSync(exe)) return exe;

  const tempBase = path.join(dir, "desk-input-build-" + stamp + "-" + process.pid);
  const srcCopy = tempBase + ".cs";
  const tempExe = tempBase + ".exe";
  fs.writeFileSync(srcCopy, source);
  const csc = path.join(process.env.SystemRoot || "C:\\Windows", "Microsoft.NET", "Framework64", "v4.0.30319", "csc.exe");
  try {
    const result = spawnSync(csc, ["/nologo", "/optimize+", "/out:" + tempExe, srcCopy], {
      windowsHide: true,
      timeout: 30000,
    });
    if (result.status !== 0) {
      throw new Error(((result.stdout && result.stdout.toString()) || "") + ((result.stderr && result.stderr.toString()) || "") || "编译桌面交互助手失败");
    }
    try { fs.renameSync(tempExe, exe); }
    catch (err) { if (!fs.existsSync(exe)) throw err; }
  } finally {
    try { fs.unlinkSync(srcCopy); } catch { /* ignore */ }
    try { fs.unlinkSync(tempExe); } catch { /* ignore */ }
  }
  return exe;
}

function stopDeskInput() {
  if (deskRetry) { clearTimeout(deskRetry); deskRetry = null; }
  const proc = deskProc;
  deskProc = null;
  deskBuf = "";
  deskHover = null;
  for (const entry of wallpaperWindows.values()) {
    if (!entry.window.isDestroyed()) entry.window.webContents.send("wallpaper:track-controls", false);
  }
  if (proc) {
    try { proc.kill(); } catch { /* ignore */ }
  }
}

function sendDeskRegions() {
  if (!deskProc?.stdin.writable) return;
  const regions = [];
  for (const { rect, controlRegions = [] } of wallpaperWindows.values()) {
    for (const [l, t, r, b] of controlRegions) {
      regions.push([
        Math.floor(rect.x + l * rect.width),
        Math.floor(rect.y + t * rect.height),
        Math.ceil(rect.x + r * rect.width),
        Math.ceil(rect.y + b * rect.height),
      ].join(","));
    }
  }
  deskProc.stdin.write(regions.join(";") + "\n");
}

function deskSend(entry, type, x, y, extra) {
  if (!entry || !entry.window || entry.window.isDestroyed()) return;
  const target = entry.window;
  const js = "window.__desk&&window.__desk(" + JSON.stringify(type) + "," + Number(x) + "*innerWidth," + Number(y) + "*innerHeight," + (extra | 0) + ")";
  if (type !== "move") {
    target.webContents.executeJavaScript(js).catch(() => {});
    return;
  }
  entry.movePending = js;
  if (entry.moveBusy) return;
  const run = () => {
    if (!entry.movePending || target.isDestroyed()) {
      entry.moveBusy = false;
      return;
    }
    const code = entry.movePending;
    entry.movePending = null;
    entry.moveBusy = true;
    target.webContents.executeJavaScript(code).catch(() => {}).then(run);
  };
  run();
}

function onDeskLine(line) {
  const parts = String(line).trim().split(/\s+/);
  if (!parts[0]) return;
  if (parts[0] === "ready") { deskFailures = 0; return; }
  if (parts[0] === "origin") return;
  if (parts[0] === "leave") {
    if (deskHover) { deskHover.movePending = null; deskSend(deskHover, "leave", 0, 0, 0); deskHover = null; }
    return;
  }
  const sx = Number(parts[1]), sy = Number(parts[2]);
  if (!Number.isFinite(sx) || !Number.isFinite(sy)) return;
  const entry = targetAt([...wallpaperWindows.values()], sx, sy);
  if (entry !== deskHover) {
    if (deskHover) { deskHover.movePending = null; deskSend(deskHover, "leave", 0, 0, 0); }
    deskHover = entry;
  }
  if (!entry) return;
  const [x, y] = normalizedPoint(entry.rect, sx, sy);
  if (parts[0] === "wheel") {
    const delta = Number(parts[3]) || 0;
    deskSend(entry, "wheel", x, y, delta > 0 ? -80 : 80);
    return;
  }
  deskSend(entry, parts[0], x, y, Number(parts[3]) || 0);
}

function retryDeskInput(error) {
  if (error) logWallpaperError(error);
  if (!wallpaperOn || deskRetry) return;
  const wait = Math.min(30000, 2000 * (1 + deskFailures++));
  deskRetry = setTimeout(() => { deskRetry = null; if (wallpaperOn) startDeskInput(); }, wait);
}

function startDeskInput() {
  stopDeskInput();
  try {
    const exe = hookExe();
    const entries = [...wallpaperWindows.values()].filter((e) => !e.window.isDestroyed());
    if (!entries.length) return;
    const screens = entries.map(({ window: w, rect }) => [hwndOf(w), rect.x, rect.y, rect.width, rect.height].join(",")).join(";");
    const proc = spawn(exe, [hwndOf(entries[0].window), String(process.pid), screens], {
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
    });
    deskProc = proc;
    proc.stdin.on("error", () => {});
    sendDeskRegions();
    for (const entry of entries) entry.window.webContents.send("wallpaper:track-controls", true);
    let errOut = "";
    proc.stderr.on("data", (chunk) => { errOut = (errOut + chunk.toString("utf8")).slice(-4000); });
    proc.stdout.setEncoding("utf8");
    proc.stdout.on("data", (chunk) => {
      if (deskProc !== proc) return;
      deskBuf += chunk;
      let idx;
      while ((idx = deskBuf.indexOf("\n")) >= 0) {
        const line = deskBuf.slice(0, idx);
        deskBuf = deskBuf.slice(idx + 1);
        onDeskLine(line);
      }
    });
    proc.on("error", (err) => { if (deskProc === proc) { deskProc = null; retryDeskInput(err); } });
    proc.on("exit", (code) => {
      if (deskProc === proc) {
        deskProc = null;
        retryDeskInput(new Error("桌面交互助手退出 (" + code + ") " + errOut));
      }
    });
  } catch (err) {
    retryDeskInput(err);
  }
}

async function getWallpaperDisplays() {
  const line = await runPs(["-Action", "monitors"]);
  if (!line.startsWith("OK displays=")) throw new Error("无法枚举显示器: " + line);
  const monitors = line.slice("OK displays=".length).split(";").map((part) => {
    const [x, y, width, height] = part.split(",").map(Number);
    return { x, y, width, height };
  });
  const displays = matchDisplays(screen.getAllDisplays(), monitors, (pt) => screen.dipToScreenPoint(pt));
  const primary = screen.getPrimaryDisplay().id;
  displays.sort((a, b) => (a.id === primary ? -1 : 0) - (b.id === primary ? -1 : 0));
  return displays;
}

function positionArgs(rect) {
  return ["-Left", String(rect.x), "-Top", String(rect.y), "-Width", String(rect.width), "-Height", String(rect.height)];
}

function actualRect(info) {
  return { x: Number(info.x), y: Number(info.y), width: Number(info.w), height: Number(info.h) };
}

async function attachWallpaperWindow(target, display) {
  const line = await runPs(["-Action", "attach", "-Hwnd", hwndOf(target), ...positionArgs(display.rect), "-Backup", backupPath()]);
  const info = parseOk(line);
  if (info.style == null || info.ex == null) throw new Error("缺少窗口样式: " + line);
  const entry = { id: display.id, window: target, style: info.style, ex: info.ex, rect: actualRect(info), bounds: display.bounds };
  wallpaperWindows.set(display.id, entry);
  await installDeskClient(target);
  target.webContents.executeJavaScript("window.dispatchEvent(new Event('resize'))").catch(() => {});
  return entry;
}

async function moveWallpaperWindow(entry, display) {
  const info = parseOk(await runPs(["-Action", "move", "-Hwnd", hwndOf(entry.window), ...positionArgs(display.rect)]));
  entry.rect = actualRect(info);
  entry.bounds = display.bounds;
  entry.window.webContents.executeJavaScript("window.dispatchEvent(new Event('resize'))").catch(() => {});
}

async function detachWallpaperWindow(entry, restore = false) {
  if (!entry || !entry.window || entry.window.isDestroyed()) return;
  const args = ["-Action", "detach", "-Hwnd", hwndOf(entry.window), "-Style", String(entry.style), "-Ex", String(entry.ex), "-Backup", backupPath()];
  if (!restore) args.push("-NoRestore");
  await runPs(args);
}

async function createWallpaperWindow(display) {
  const target = new BrowserWindow({
    ...display.bounds,
    frame: false,
    show: false,
    skipTaskbar: true,
    focusable: false,
    backgroundColor: "#1b4445",
    autoHideMenuBar: true,
    icon: appIcon(),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  target.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  try {
    await target.loadFile(path.join(__dirname, "web", "index.html"));
    target.webContents.on("did-finish-load", () => installDeskClient(target));
    await attachWallpaperWindow(target, display);
    target.showInactive();
    await moveWallpaperWindow(wallpaperWindows.get(display.id), display);
    return target;
  } catch (err) {
    if (!target.isDestroyed()) target.destroy();
    throw err;
  }
}

async function clearWallpaperWindows(restoreWall = false) {
  const entries = [...wallpaperWindows.values()];
  wallpaperWindows.clear();
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const shouldRestore = restoreWall && i === entries.length - 1;
    try { await detachWallpaperWindow(entry, shouldRestore); } catch (err) { logWallpaperError(err); }
    if (entry.window !== win && !entry.window.isDestroyed()) entry.window.destroy();
  }
}

async function enterWallpaper(atLogin = false) {
  if (process.platform !== "win32") throw new Error("桌面壁纸模式仅支持 Windows");
  savedBounds = win.getNormalBounds();
  savedMaximized = win.isMaximized() || win.isFullScreen();
  savedMinimumSize = win.getMinimumSize();
  await waitUnmaximize();
  win.setMinimumSize(1, 1);
  win.setSkipTaskbar(true);
  win.setAlwaysOnTop(false);
  win.setMenuBarVisibility(false);
  wallpaperStarting = true;
  try {
    const displays = await getWallpaperDisplays();
    if (!displays.length) throw new Error("未检测到显示器");
    win.setBounds(displays[0].bounds);
    for (let attempt = 0; ; attempt++) {
      try {
        await attachWallpaperWindow(win, displays[0]);
        break;
      } catch (err) {
        if (err.message !== "ERR no-host" || attempt >= (atLogin ? 5 : 2)) throw err;
        await delay(1000);
        if (applicationQuitting || !win || win.isDestroyed()) return;
      }
    }
    for (const display of displays.slice(1)) await createWallpaperWindow(display);
    win.showInactive();
    await moveWallpaperWindow(wallpaperWindows.get(displays[0].id), displays[0]);
    wallpaperOn = true;
    detachDone = false;
    writePref(true);
    ensureTray();
    refreshTrayMenu();
    const okF11 = registerWallpaperHotkey();
    broadcast("wallpaper-state", true);
    startDeskInput();
    const notice = okF11
      ? "爱情湖已铺到桌面，按 F11 或点击托盘图标可恢复窗口。"
      : "爱情湖已铺到桌面，点击托盘图标可恢复窗口。";
    broadcast("wallpaper:notice", notice);
    balloon(notice);
  } catch (err) {
    await clearWallpaperWindows(false);
    if (savedMinimumSize && win && !win.isDestroyed()) win.setMinimumSize(...savedMinimumSize);
    throw err;
  } finally {
    wallpaperStarting = false;
  }
}

async function leaveWallpaper() {
  stopDeskInput();
  unregisterWallpaperHotkey();
  wallpaperOn = false;
  writePref(false);
  await clearWallpaperWindows(true);
  detachDone = true;
  if (win && !win.isDestroyed()) {
    win.setSkipTaskbar(false);
    if (savedMinimumSize) win.setMinimumSize(...savedMinimumSize);
    if (savedBounds) win.setBounds(savedBounds);
    win.show();
    if (savedMaximized) win.maximize();
    win.focus();
  }
  refreshTrayMenu();
  broadcast("wallpaper-state", false);
}

async function toggleWallpaper() {
  if (toggleBusy || !win || win.isDestroyed()) return wallpaperOn;
  toggleBusy = true;
  try {
    if (wallpaperOn) await leaveWallpaper();
    else await enterWallpaper(false);
  } catch (err) {
    logWallpaperError(err);
    broadcast("wallpaper:notice", "铺到桌面失败：" + err.message);
  } finally {
    toggleBusy = false;
  }
  return wallpaperOn;
}

function scheduleDisplayRefresh() {
  if (displayRefreshTimer) clearTimeout(displayRefreshTimer);
  displayRefreshTimer = setTimeout(async () => {
    displayRefreshTimer = null;
    if (!wallpaperOn || toggleBusy || displayRefreshBusy || wallpaperStarting) return;
    displayRefreshBusy = true;
    stopDeskInput();
    try {
      const displays = await getWallpaperDisplays();
      if (!displays.length) return;
      for (const display of displays) {
        const entry = wallpaperWindows.get(display.id);
        if (entry) await moveWallpaperWindow(entry, display);
      }
    } catch (err) {
      logWallpaperError(err);
    } finally {
      displayRefreshBusy = false;
      if (wallpaperOn) startDeskInput();
    }
  }, 500);
}

function createWindow() {
  logStartup("createWindow:start");
  win = new BrowserWindow({
    width: 1360,
    height: 820,
    minWidth: 880,
    minHeight: 540,
    show: true,
    title: "爱情湖 · 安理北校四季养鱼桌面",
    backgroundColor: "#1b4445",
    autoHideMenuBar: true,
    icon: appIcon(),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  win.setMenuBarVisibility(false);
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));

  win.webContents.on("did-fail-load", (_e, code, desc, url) => {
    logStartup("did-fail-load", `code=${code} desc=${desc} url=${url}`);
  });
  win.webContents.on("render-process-gone", (_e, details) => {
    logStartup("render-process-gone", JSON.stringify(details));
  });
  win.once("ready-to-show", () => {
    logStartup("ready-to-show");
    if (!wallpaperOn && win && !win.isDestroyed()) {
      win.show();
      win.focus();
    }
  });

  win.webContents.on("before-input-event", (event, input) => {
    if (input.type === "keyDown" && input.key === "F11" && !input.control && !input.alt && !input.meta) {
      event.preventDefault();
      toggleWallpaper();
    }
  });

  const indexHtml = path.join(__dirname, "web", "index.html");
  logStartup("loadFile", indexHtml);
  win.loadFile(indexHtml).catch((err) => {
    logStartup("loadFile:error", String((err && err.stack) || err));
    dialog.showErrorBox("爱情湖页面加载失败", `${err.message}\n\n日志：${startupLogPath}`);
  });
  win.webContents.on("did-finish-load", () => {
    logStartup("did-finish-load");
    installDeskClient(win);
    win.webContents.send("wallpaper-state", wallpaperOn);
    win.webContents.send("scene:preview", previewState);
  });

  win.on("closed", () => { win = null; });
  ensureTray();
  logStartup("createWindow:done");
}

ipcMain.handle("wallpaper:toggle", () => toggleWallpaper());
ipcMain.handle("wallpaper:state", () => wallpaperOn);
ipcMain.handle("scene:preview-state", () => previewState);
ipcMain.on("scene:preview", (_event, key, value) => {
  if (!previewChoices[key] || !previewChoices[key].includes(value)) return;
  previewState[key] = value;
  savePreviewState();
  broadcast("scene:preview", previewState);
});

ipcMain.on("wallpaper:control-regions", (event, regions) => {
  if (!Array.isArray(regions) || regions.length > 32) return;
  const entry = [...wallpaperWindows.values()].find((e) => !e.window.isDestroyed() && e.window.webContents === event.sender);
  if (!entry) return;
  entry.controlRegions = regions;
  sendDeskRegions();
});

ipcMain.handle("clipboard:write", (_event, text) => {
  clipboard.writeText(String(text || ""));
  return true;
});
ipcMain.handle("clipboard:read", () => clipboard.readText());

let gotLock = true;
try {
  gotLock = app.requestSingleInstanceLock();
  logStartup("singleInstanceLock", `gotLock=${gotLock}`);
} catch (err) {
  logStartup("singleInstanceLock:error", String(err));
  gotLock = true;
}

if (!gotLock) {
  logStartup("exit:second-instance");
  app.quit();
} else {
  app.on("second-instance", () => {
    logStartup("second-instance:focus");
    if (wallpaperOn) toggleWallpaper();
    else if (win && !win.isDestroyed()) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    }
  });

  app.whenReady().then(async () => {
    logStartup("whenReady");
    createWindow();
    screen.on("display-metrics-changed", scheduleDisplayRefresh);
    screen.on("display-added", scheduleDisplayRefresh);
    screen.on("display-removed", scheduleDisplayRefresh);

    const atLogin = process.argv.includes(loginArgument);
    if (atLogin || readPref()) {
      setTimeout(() => {
        if (!applicationQuitting && win && !win.isDestroyed() && !wallpaperOn) {
          enterWallpaper(atLogin).catch(logWallpaperError);
        }
      }, atLogin ? 1200 : 400);
    }
  }).catch((err) => {
    logStartup("whenReady:error", String((err && err.stack) || err));
  });

  app.on("before-quit", (event) => {
    logStartup("before-quit", `wallpaperOn=${wallpaperOn}`);
    applicationQuitting = true;
    stopDeskInput();
    unregisterWallpaperHotkey();
    if (wallpaperOn && !detachDone) {
      event.preventDefault();
      detachDone = true;
      clearWallpaperWindows(true).finally(() => app.exit(0));
    }
  });

  app.on("window-all-closed", () => {
    logStartup("window-all-closed", `wallpaperOn=${wallpaperOn}`);
    if (!wallpaperOn) app.quit();
  });
}
