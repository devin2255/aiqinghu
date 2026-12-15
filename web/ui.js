(function () {
  "use strict";

  const CITY_KEY = "aiqinghu.city.v1";
  const TASKS_KEY = "aiqinghu.tasks.v1";
  const NOTES_KEY = "aiqinghu.notes.v1";

  const DEFAULT_CITY = {
    name: "淮南",
    province: "安徽",
    lat: 32.6255,
    lon: 116.9998,
    tz: "Asia/Shanghai",
  };

  const QUICK_CITIES = [
    DEFAULT_CITY,
    { name: "合肥", province: "安徽", lat: 31.8206, lon: 117.2272, tz: "Asia/Shanghai" },
    { name: "南京", province: "江苏", lat: 32.0603, lon: 118.7969, tz: "Asia/Shanghai" },
    { name: "杭州", province: "浙江", lat: 30.2741, lon: 120.1551, tz: "Asia/Shanghai" },
    { name: "上海", province: "上海", lat: 31.2304, lon: 121.4737, tz: "Asia/Shanghai" },
    { name: "北京", province: "北京", lat: 39.9042, lon: 116.4074, tz: "Asia/Shanghai" },
    { name: "深圳", province: "广东", lat: 22.5431, lon: 114.0579, tz: "Asia/Shanghai" },
  ];

  const DEFAULT_NOTES = [
    {
      id: "seed-1",
      text: "北校区爱情湖的那一串圆形石墩，夏天满池荷叶，秋天满树法桐。走过很多地方的湖，最怀念的还是这里。",
      tag: "安理北校 · 纪念",
      date: "旧时光",
    },
    {
      id: "seed-2",
      text: "晚自习下课吹着湖风从六角亭边经过，水面上映着灯光，愿今天的你也能被这片湖水温柔接住。",
      tag: "六角亭畔",
      date: "致今日",
    },
  ];

  const WMO_MAP = {
    0: ["晴", "clear"], 1: ["少云", "clear"], 2: ["多云", "clear"], 3: ["阴", "overcast"],
    45: ["雾", "fog"], 48: ["霜雾", "fog"],
    51: ["小毛毛雨", "drizzle"], 53: ["细雨", "drizzle"], 55: ["密雨", "rain"],
    56: ["冻毛雨", "drizzle"], 57: ["冻毛雨", "rain"],
    61: ["小雨", "drizzle"], 63: ["中雨", "rain"], 65: ["大雨", "rain"],
    66: ["冻雨", "rain"], 67: ["冻雨", "rain"],
    71: ["小雪", "snow"], 73: ["中雪", "snow"], 75: ["大雪", "snow"],
    80: ["阵雨", "rain"], 81: ["骤雨", "rain"], 82: ["暴雨", "rain"],
    77: ["雪粒", "snow"], 85: ["阵雪", "snow"], 86: ["强阵雪", "snow"],
    95: ["雷阵雨", "rain"], 96: ["雷雨伴冰雹", "rain"], 99: ["强雷雨伴冰雹", "rain"],
  };

  let wallpaperOn = false;
  let preview = { season: "auto", weather: "auto", time: "auto" };
  let liveWeather = { effect: "clear", wind: 0 };
  let city = loadCity();
  let tasks = loadTasks();
  let notes = loadNotes();

  // Focus timer (25 min Pomodoro)
  let timerSec = 25 * 60;
  let timerRunning = false;
  let timerHandle = null;

  const $ = (id) => document.getElementById(id);

  function toast(msg) {
    const el = $("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.add("hidden"), 2600);
  }

  function loadCity() {
    try {
      const saved = JSON.parse(localStorage.getItem(CITY_KEY) || "null");
      if (saved && Number.isFinite(saved.lat) && Number.isFinite(saved.lon)) return saved;
    } catch { /* ignore */ }
    return { ...DEFAULT_CITY };
  }

  function saveCity(next) {
    city = next;
    try { localStorage.setItem(CITY_KEY, JSON.stringify(city)); } catch { /* ignore */ }
  }

  function loadTasks() {
    try {
      const arr = JSON.parse(localStorage.getItem(TASKS_KEY) || "[]");
      return Array.isArray(arr) ? arr : [];
    } catch { return []; }
  }

  function saveTasks() {
    try { localStorage.setItem(TASKS_KEY, JSON.stringify(tasks)); } catch { /* ignore */ }
  }

  function loadNotes() {
    try {
      const arr = JSON.parse(localStorage.getItem(NOTES_KEY) || "null");
      if (Array.isArray(arr) && arr.length) return arr;
    } catch { /* ignore */ }
    return DEFAULT_NOTES.slice();
  }

  function saveNotes() {
    try { localStorage.setItem(NOTES_KEY, JSON.stringify(notes)); } catch { /* ignore */ }
  }

  // ---- Clock & Season Pill ----
  function tickClock() {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    $("clock").textContent = `${hh}:${mm}`;
    const weeks = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
    $("date-label").textContent = `${now.getMonth() + 1}月${now.getDate()}日 · ${weeks[now.getDay()]}`;

    const sw = AiqingLake.getSeasonWeights();
    const dominant = Object.entries(sw).sort((a, b) => b[1] - a[1])[0]?.[0] || "summer";
    const labels = { spring: "春 · 垂柳", summer: "夏 · 荷香", autumn: "秋 · 梧桐", winter: "冬 · 飞雪" };
    $("season-pill").textContent = labels[dominant] || "四季";
  }

  // ---- Weather via Open-Meteo ----
  let weatherRequest;
  async function fetchWeather() {
    weatherRequest?.abort();
    const ctrl = weatherRequest = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    $("place-label").textContent = city.province && city.province !== city.name ? `${city.province} · ${city.name}` : city.name;
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${city.lat}&longitude=${city.lon}&current=temperature_2m,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=${encodeURIComponent(city.tz || "Asia/Shanghai")}&forecast_days=3`;
      const res = await fetch(url, { signal: ctrl.signal });
      if (!res.ok) throw new Error("weather");
      const data = await res.json();
      if (ctrl !== weatherRequest) return;
      const code = data.current?.weather_code;
      if (!WMO_MAP[code] || !Number.isFinite(data.current.temperature_2m)) throw new Error("missing weather");
      const [desc, effect] = WMO_MAP[code];
      const temp = Math.round(data.current.temperature_2m);
      const wind = Number(data.current?.wind_speed_10m || 0) / 18;
      liveWeather = { effect, wind };
      $("now-label").textContent = `${desc} · ${temp}°C`;

      const daysEl = $("days");
      const dayNames = ["今天", "明天", "后天"];
      const dCodes = data.daily?.weather_code || [];
      const dMax = data.daily?.temperature_2m_max || [];
      const dMin = data.daily?.temperature_2m_min || [];
      daysEl.innerHTML = dayNames.map((dn, i) => {
        const [dd] = WMO_MAP[dCodes[i]] || ["—"];
        const range = Number.isFinite(dMin[i]) && Number.isFinite(dMax[i])
          ? Math.round(dMin[i]) + "°/" + Math.round(dMax[i]) + "°" : "—";
        return `<div class="day"><b>${dn}</b><div>${dd}</div><span>${range}</span></div>`;
      }).join("");
      syncAtmosphere();
    } catch {
      if (ctrl !== weatherRequest) return;
      $("now-label").textContent = "天气暂不可用";
      $("days").innerHTML = `<div class="day"><b>今天</b><span>离线模式</span></div><div class="day"><b>明天</b><span>—</span></div><div class="day"><b>后天</b><span>—</span></div>`;
    } finally {
      clearTimeout(timer);
      if (ctrl === weatherRequest) weatherRequest = null;
    }
  }

  function syncAtmosphere(instantSeason = false) {
    AiqingLake.setSeasonMode(preview.season, instantSeason);
    AiqingLake.setTimeMode(preview.time);
    // Keep the winter demo's flurries, but respect explicit clear skies.
    const flurry = preview.season === "winter" && preview.weather === "auto" && liveWeather.effect === "clear";
    const eff = flurry ? "flurry" : preview.weather === "auto" ? liveWeather.effect : preview.weather;
    const wind = preview.weather === "wind"
      ? 1.55
      : (preview.weather === "rain" ? Math.max(0.65, liveWeather.wind)
        : (preview.weather === "snow" ? Math.max(0.45, liveWeather.wind) : liveWeather.wind));
    AiqingLake.setAtmosphere({ effect: eff, wind, tz: city.tz || "Asia/Shanghai", latitude: city.lat });
  }

  // ---- Demo Menu (Season / Weather / Time) ----
  function renderDemoMenu() {
    const groups = [
      { key: "season", label: "四季切换", items: [["auto", "跟随节气"], ["spring", "春"], ["summer", "夏"], ["autumn", "秋"], ["winter", "冬"]] },
      { key: "weather", label: "天气演示", items: [["auto", "实时天气"], ["clear", "晴"], ["wind", "大风"], ["drizzle", "细雨"], ["rain", "骤雨"], ["snow", "飞雪"]] },
      { key: "time", label: "天光时段", items: [["auto", "当前时间"], ["dawn", "晨"], ["noon", "午"], ["dusk", "暮"], ["night", "夜"], ["fast", "快进"]] },
    ];
    const el = $("demo-menu");
    el.innerHTML = groups.map((g) => `
      <div class="demo-group">
        <div class="demo-label">${g.label}</div>
        <div class="demo-pills">
          ${g.items.map(([v, label]) => `<button type="button" data-k="${g.key}" data-v="${v}" class="${preview[g.key] === v ? "active" : ""}">${label}</button>`).join("")}
        </div>
      </div>
    `).join("");

    el.querySelectorAll("button").forEach((btn) => {
      btn.addEventListener("click", () => {
        const k = btn.dataset.k, v = btn.dataset.v;
        preview[k] = v;
        window.scenePreview?.set(k, v);
        syncAtmosphere(false);
        tickClock();
        renderDemoMenu();
      });
    });
  }

  // ---- Today's Tasks ----
  function renderTasks() {
    const list = $("task-list");
    const empty = $("task-empty");
    list.innerHTML = "";
    empty.hidden = tasks.length > 0;
    tasks.forEach((tk, idx) => {
      const li = document.createElement("li");
      if (tk.done) li.className = "done";
      li.innerHTML = `<input type="checkbox" ${tk.done ? "checked" : ""} /><span></span><button type="button" title="删除">×</button>`;
      li.querySelector("span").textContent = tk.text;
      li.querySelector("input").addEventListener("change", (e) => {
        tasks[idx].done = e.target.checked;
        saveTasks();
        renderTasks();
      });
      li.querySelector("button").addEventListener("click", () => {
        tasks.splice(idx, 1);
        saveTasks();
        renderTasks();
      });
      list.appendChild(li);
    });
  }

  // ---- Focus Timer ----
  function formatTimer(s) {
    return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  }

  function updateTimerUI() {
    $("timer-status").textContent = timerRunning
      ? `专注进行中 · ${formatTimer(timerSec)}`
      : (timerSec < 25 * 60 ? `已暂停 · ${formatTimer(timerSec)}` : "专注未开始 · 25:00");
    $("timer-toggle").textContent = timerRunning ? "暂停" : (timerSec < 25 * 60 ? "继续" : "开始 25 分钟");
    $("timer-reset").hidden = !timerRunning && timerSec === 25 * 60;
  }

  function toggleTimer() {
    if (timerRunning) {
      timerRunning = false;
      clearInterval(timerHandle);
      timerHandle = null;
    } else {
      timerRunning = true;
      timerHandle = setInterval(() => {
        timerSec--;
        if (timerSec <= 0) {
          timerSec = 25 * 60;
          timerRunning = false;
          clearInterval(timerHandle);
          timerHandle = null;
          toast("25 分钟专注完成！来喂一把爱情湖的鱼休息一下吧。");
          AiqingLake.feedBurst();
        }
        updateTimerUI();
      }, 1000);
    }
    updateTimerUI();
  }

  // ---- Overlays ----
  function openOverlay(id) {
    document.querySelectorAll(".overlay").forEach((o) => o.classList.add("hidden"));
    $("demo-menu").classList.add("hidden");
    $("menu").classList.add("hidden");
    $(id)?.classList.remove("hidden");
  }

  function closeOverlays() {
    document.querySelectorAll(".overlay").forEach((o) => o.classList.add("hidden"));
  }

  // ---- Ranking ----
  function renderRanking() {
    const r = AiqingLake.getRanking();
    const list = $("rank-list");
    list.innerHTML = r.list.map((f, i) => `
      <li>
        <span><strong>#${i + 1}</strong> ${f.name} <small style="color:#6c7b74">· ${FishRenderer.nameFor(f.species)}${f.custom ? " · 自绘" : ""}</small></span>
        <strong>${f.eaten} 粒</strong>
      </li>
    `).join("");
    $("rank-foot").textContent = `当前湖中共有 ${r.guests} 条鱼 · 累计投喂吃掉 ${r.total} 粒鱼粮`;
  }

  // ---- Pavilion Time Capsule Notes ----
  function renderNotes() {
    const el = $("notes-list");
    el.innerHTML = "";
    notes.forEach((n, idx) => {
      const card = document.createElement("div");
      card.className = "note-card";
      card.innerHTML = `<p></p><div class="note-meta"><span></span><button type="button">删除</button></div>`;
      card.querySelector("p").textContent = n.text;
      card.querySelector(".note-meta span").textContent = `${n.tag || "六角亭留言"} · ${n.date || ""}`;
      card.querySelector("button").addEventListener("click", () => {
        notes.splice(idx, 1);
        saveNotes();
        renderNotes();
      });
      el.appendChild(card);
    });
  }

  // ---- Lake Settings Modal ----
  let draftCounts = {};
  function renderSettingsModal() {
    const s = AiqingLake.getSettings();
    draftCounts = { ...s.counts };
    $("fish-size").value = s.size;
    $("fish-size-value").textContent = s.size + "%";
    $("fish-info").checked = s.fishInfoVisible;
    $("lantern-mode").value = s.lanternMode;
    $("perf-mode").value = s.perfMode;
    $("music-dance").checked = s.musicDance;
    $("dance-status").textContent = AiqingLake.danceStatus();
    const perf = AiqingLake.performanceInfo();
    $("perf-status").textContent = perf.lite ? "轻量壁纸 · 雨雪动画，切换模式会重新载入" :
      `当前${perf.label} · 上限 ${perf.fps} 帧/秒`;

    const wrap = $("fish-counts");
    wrap.innerHTML = "";
    FishRenderer.SPECIES.forEach((sp) => {
      const row = document.createElement("div");
      row.className = "fish-row";
      row.innerHTML = `
        <div class="fish-row-left">
          <img src="${AiqingLake.thumbnail(sp.id)}" alt="${sp.name}" />
          <div><strong>${sp.name}</strong><small>${sp.desc}</small></div>
        </div>
        <div class="stepper">
          <button type="button" data-d="-1">−</button>
          <span class="cnt">${draftCounts[sp.id] || 0}</span>
          <button type="button" data-d="1">+</button>
        </div>
      `;
      row.querySelectorAll("button").forEach((b) => {
        b.addEventListener("click", () => {
          const next = Math.max(0, Math.min(sp.max, (draftCounts[sp.id] || 0) + Number(b.dataset.d)));
          draftCounts[sp.id] = next;
          row.querySelector(".cnt").textContent = next;
          updateTotalHint();
        });
      });
      wrap.appendChild(row);
    });
    updateTotalHint();
  }

  function updateTotalHint() {
    const total = Object.values(draftCounts).reduce((a, b) => a + b, 0);
    $("fish-total-hint").textContent = `当前普通鱼共 ${total} 条（自绘鱼另计）`;
  }

  // ---- Custom Fish Studio ----
  const SWATCHES = ["#e34222", "#f4b938", "#1e2226", "#ffffff", "#ff8c42", "#2d64d6", "#e65b8c", "#3fb8a8"];
  let paintColor = SWATCHES[0];
  let paintTool = "brush";
  let painting = false;
  let paintLayer = null;

  function initCustomStudio() {
    const sel = $("custom-species");
    sel.innerHTML = FishRenderer.SPECIES.map((sp) => `<option value="${sp.id}">${sp.name}</option>`).join("");

    const sw = $("swatches");
    sw.innerHTML = "";
    SWATCHES.forEach((col, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.style.background = col;
      if (i === 0) b.classList.add("on");
      b.addEventListener("click", () => {
        paintColor = col;
        paintTool = "brush";
        sw.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
        document.querySelectorAll(".tool-btns button[data-tool]").forEach((x) => x.classList.toggle("on", x.dataset.tool === "brush"));
      });
      sw.appendChild(b);
    });

    paintLayer = document.createElement("canvas");
    paintLayer.width = 256;
    paintLayer.height = 128;

    const view = $("koi-canvas");
    const vctx = view.getContext("2d");

    function redrawStudio() {
      vctx.clearRect(0, 0, view.width, view.height);
      const baked = AiqingLake.bakePreview(sel.value, paintLayer);
      vctx.drawImage(baked, 0, 0, view.width, view.height);
    }

    function paintAt(e) {
      const rect = view.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * paintLayer.width;
      const y = ((e.clientY - rect.top) / rect.height) * paintLayer.height;
      const pctx = paintLayer.getContext("2d");
      const r = Number($("brush-size").value) * 0.55;
      pctx.save();
      if (paintTool === "eraser") {
        pctx.globalCompositeOperation = "destination-out";
        pctx.fillStyle = "#000";
      } else {
        pctx.fillStyle = paintColor;
      }
      pctx.beginPath();
      pctx.arc(x, y, r, 0, Math.PI * 2);
      pctx.fill();
      pctx.restore();
      redrawStudio();
    }

    view.addEventListener("pointerdown", (e) => { painting = true; paintAt(e); });
    window.addEventListener("pointermove", (e) => { if (painting) paintAt(e); });
    window.addEventListener("pointerup", () => { painting = false; });

    sel.addEventListener("change", redrawStudio);
    $("custom-scale").addEventListener("input", () => {
      $("custom-scale-val").textContent = $("custom-scale").value + "%";
    });
    document.querySelectorAll(".tool-btns button[data-tool]").forEach((btn) => {
      btn.addEventListener("click", () => {
        paintTool = btn.dataset.tool;
        document.querySelectorAll(".tool-btns button[data-tool]").forEach((x) => x.classList.toggle("on", x === btn));
      });
    });
    $("btn-clear-paint").addEventListener("click", () => {
      paintLayer.getContext("2d").clearRect(0, 0, paintLayer.width, paintLayer.height);
      redrawStudio();
    });
    $("btn-rand-name").addEventListener("click", () => {
      $("koi-name").value = AiqingLake.randomFishName();
    });
    $("btn-release").addEventListener("click", () => {
      const def = AiqingLake.addCustomFish({
        name: $("koi-name").value.trim(),
        species: sel.value,
        scale: Number($("custom-scale").value) / 100,
        src: paintLayer.toDataURL("image/png"),
      });
      $("koi-name").value = "";
      renderCustomGallery();
      toast(`「${def.name}」已经游进爱情湖啦！`);
    });
    $("btn-import-card").addEventListener("click", async () => {
      try {
        const raw = (await window.fishCard?.readText()) || "";
        const match = raw.match(/AIQINGHU-FISH:([A-Za-z0-9+/=]+)/);
        if (!match) { toast("剪贴板里没有找到爱情湖鱼卡码"); return; }
        const json = decodeURIComponent(escape(atob(match[1])));
        const parsed = JSON.parse(json);
        if (!parsed.src) throw new Error("invalid");
        const added = AiqingLake.addCustomFish({
          name: parsed.name,
          species: parsed.species,
          scale: parsed.scale,
          src: parsed.src,
        });
        renderCustomGallery();
        toast(`成功收下朋友送的「${added.name}」！`);
      } catch {
        toast("鱼卡解析失败，请确认复制了完整分享消息");
      }
    });

    redrawStudio();
  }

  function renderCustomGallery() {
    const list = AiqingLake.getCustomFish();
    const wrap = $("custom-gallery");
    if (!list.length) {
      wrap.innerHTML = `<p class="sub" style="margin:0">还没有自绘鱼，在上方画布涂抹花纹后点击「放入爱情湖」即可。</p>`;
      return;
    }
    wrap.innerHTML = "";
    list.forEach((f) => {
      const card = document.createElement("div");
      card.className = "g-item";
      const thumb = AiqingLake.bakePreview(f.species, Object.assign(new Image(), { src: f.src }));
      card.innerHTML = `
        <img src="${thumb.toDataURL("image/png")}" alt="${f.name}" />
        <strong>${f.name} · ${FishRenderer.nameFor(f.species)}</strong>
        <div class="g-item-foot">
          <button type="button" class="share">复制鱼卡</button>
          <button type="button" class="del">移出</button>
        </div>
      `;
      // Ensure async loaded custom paint refreshes thumbnail cleanly
      const im = new Image();
      im.onload = () => {
        const c2 = AiqingLake.bakePreview(f.species, im);
        card.querySelector("img").src = c2.toDataURL("image/png");
      };
      im.src = f.src;

      card.querySelector(".share").addEventListener("click", async () => {
        const payload = btoa(unescape(encodeURIComponent(JSON.stringify({
          name: f.name, species: f.species, scale: f.scale, src: f.src,
        }))));
        const text = `送你一条我画的爱情湖小鱼「${f.name}」：AIQINGHU-FISH:${payload}`;
        if (window.fishCard) await window.fishCard.copyText(text);
        else navigator.clipboard?.writeText(text);
        toast("鱼卡已复制！朋友在自绘鱼里点「粘贴收鱼」即可放养。");
      });
      card.querySelector(".del").addEventListener("click", () => {
        AiqingLake.removeCustomFish(f.id);
        renderCustomGallery();
      });
      wrap.appendChild(card);
    });
  }

  // ---- City picker: the bundled index works offline in both render modes. ----
  function selectCity(next) {
    saveCity(next);
    liveWeather = {effect: "clear", wind: 0};
    $("now-label").textContent = "更新中…";
    $("days").replaceChildren();
    syncAtmosphere();
    fetchWeather();
    closeOverlays();
    toast("已切换至 " + next.name);
  }

  function initCityPicker() {
    const input = $("city-input"), region = $("city-region"), group = $("city-group");
    const box = $("city-results"), summary = $("city-summary");
    const places = window.PondCities;
    const groups = new Map();
    let timer;

    function renderResults() {
      clearTimeout(timer);
      const q = input.value.trim();
      box.replaceChildren();
      box.scrollTop = 0;
      if (!q && !region.value) {
        summary.textContent = "常用地点";
        return;
      }
      const hits = places.search(q, Infinity, region.value, group.value);
      summary.textContent = hits.length ? "共 " + hits.length + " 个地点，点击查看天气" :
        "没有匹配地点，请检查地区筛选或试试其他名称。";
      let shown = 0;
      function appendPage() {
        const page = document.createDocumentFragment();
        for (const place of hits.slice(shown, shown + 40)) {
          const b = document.createElement("button");
          b.type = "button";
          b.textContent = place.fullName;
          if (place.context) {
            const path = document.createElement("small");
            path.textContent = place.context;
            b.appendChild(path);
          }
          b.addEventListener("click", () => selectCity({
            name: place.fullName, province: place.context,
            lat: place.latitude, lon: place.longitude, tz: place.timezone,
          }));
          page.appendChild(b);
          shown++;
        }
        if (shown < hits.length) {
          const more = document.createElement("button");
          more.type = "button";
          more.textContent = "显示更多（还有 " + (hits.length - shown) + " 个）";
          more.addEventListener("click", () => { more.remove(); appendPage(); });
          page.appendChild(more);
        }
        box.appendChild(page);
      }
      appendPage();
    }

    function updateGroups() {
      const names = groups.get(region.value);
      group.replaceChildren(new Option("全部市县", ""));
      group.disabled = !names?.size;
      if (names) for (const name of names) group.add(new Option(name, name));
      renderResults();
    }

    $("btn-city").addEventListener("click", () => {
      // Build the text index only when the picker is first opened.
      if (!groups.size) {
        region.add(new Option("全国", ""));
        for (const r of places.all()) {
          if (!groups.has(r.region)) {
            groups.set(r.region, new Set());
            region.add(new Option(r.region, r.region));
          }
          if (r.group) groups.get(r.region).add(r.group);
        }
      }
      input.value = region.value = "";
      updateGroups();
      openOverlay("overlay-city");
      input.focus();
    });
    region.addEventListener("change", updateGroups);
    group.addEventListener("change", renderResults);
    $("city-search").addEventListener("click", renderResults);
    input.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(renderResults, 120);
    });
    input.addEventListener("keydown", e => {
      if (e.key === "Enter" && !e.isComposing) renderResults();
    });
    for (const c of QUICK_CITIES) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = c.name === "淮南" ? "淮南（安理北校）" : c.name;
      b.addEventListener("click", () => selectCity(c));
      $("city-chips").appendChild(b);
    }
  }

  // ---- Right-Click Context Menu ----
  function openContextMenu(x, y) {
    const menu = $("menu");
    const journalHidden = $("journal").classList.contains("hidden-card");
    const items = [
      { label: wallpaperOn ? "恢复窗口 (F11)" : "铺到桌面 (F11)", fn: () => window.wallpaper?.toggle() },
      ...(!wallpaperOn && !AiqingLake.performanceInfo().lite ? [
        { label: "复位经典视角", fn: () => AiqingLake.resetCamera?.() },
        { label: "全湖航拍", fn: () => AiqingLake.focusLandmark?.("aerial") },
        { label: "近赏飞檐六角亭", fn: () => AiqingLake.focusLandmark?.("pavilion") },
        { label: "近看白天鹅", fn: () => AiqingLake.focusLandmark?.("swans") },
        { label: "共舞视角", fn: () => AiqingLake.focusLandmark("dance") },
        { label: "近观石墩与游鱼", fn: () => AiqingLake.focusLandmark?.("koi") },
      ] : []),
      ...(!AiqingLake.performanceInfo().lite ? [{ label: "投喂一把鱼粮", fn: () => AiqingLake.feedBurst() }] : []),
      { sep: true },
      { label: "四季 · 春（垂柳）", fn: () => { preview.season = "spring"; syncAtmosphere(); renderDemoMenu(); } },
      { label: "四季 · 夏（荷香）", fn: () => { preview.season = "summer"; syncAtmosphere(); renderDemoMenu(); } },
      { label: "四季 · 秋（梧桐）", fn: () => { preview.season = "autumn"; syncAtmosphere(); renderDemoMenu(); } },
      { label: "四季 · 冬（飞雪）", fn: () => { preview.season = "winter"; syncAtmosphere(); renderDemoMenu(); } },
      { label: "恢复真实节气", fn: () => { preview.season = "auto"; syncAtmosphere(); renderDemoMenu(); } },
      { sep: true },
      { label: "爱情岛时光纸条", fn: () => { renderNotes(); openOverlay("overlay-notes"); } },
      ...(!AiqingLake.performanceInfo().lite ? [{ label: "自绘鱼 / 收鱼卡", fn: () => { renderCustomGallery(); openOverlay("overlay-koi"); } }] : []),
      { label: "湖池设置", fn: () => { renderSettingsModal(); openOverlay("overlay-fish"); } },
      { label: journalHidden ? "显示湖畔旧记" : "隐藏湖畔旧记", fn: () => $("journal").classList.toggle("hidden-card") },
    ];
    menu.innerHTML = items.map((it, i) => it.sep ? `<div class="sep"></div>` : `<button type="button" data-i="${i}">${it.label}</button>`).join("");
    menu.querySelectorAll("button").forEach((b) => {
      b.addEventListener("click", () => {
        menu.classList.add("hidden");
        items[Number(b.dataset.i)].fn();
      });
    });
    menu.classList.remove("hidden");
    const mw = menu.offsetWidth, mh = menu.offsetHeight;
    menu.style.left = Math.min(x, window.innerWidth - mw - 12) + "px";
    menu.style.top = Math.min(y, window.innerHeight - mh - 12) + "px";
  }

  function syncCamBarUI(preset) {
    const bar = $("cam-bar");
    if (!bar) return;
    bar.classList.toggle("hidden-card", wallpaperOn || new URLSearchParams(location.search).get("hud") === "0");
    bar.querySelectorAll("button[data-cam]").forEach((btn) => {
      const k = btn.dataset.cam;
      if (k === "classic" && preset === "custom") {
        btn.textContent = "↺ 复位经典视角";
        btn.classList.remove("active");
      } else {
        if (k === "classic") btn.textContent = "经典视角";
        btn.classList.toggle("active", k === preset);
      }
    });
  }

  // ---- Bootstrap ----
  let booted = false;
  function boot() {
    if (booted || typeof window.AiqingLake === "undefined") return;
    booted = true;

    AiqingLake.init($("pond"));
    if (AiqingLake.performanceInfo().lite) {
      for (const id of ["cam-bar","btn-rank","btn-koi","dance-card"]) $(id).style.display="none";
      $("hint").textContent = "轻量壁纸 · 保留天气、专注与纸条 · 按 F11 铺到桌面";
      if (AiqingLake.getSettings().perfMode !== "lite") toast("未检测到可用的 3D 加速，已切换到轻量壁纸");
    }
    AiqingLake.on("onEat", () => {
      if (!$("overlay-rank").classList.contains("hidden")) renderRanking();
    });
    AiqingLake.on("onPavilionClick", () => {
      renderNotes();
      openOverlay("overlay-notes");
    });
    AiqingLake.on("onToast", (msg) => {
      if (msg) toast(msg);
    });
    AiqingLake.on("onCameraPresetChange", (preset) => {
      syncCamBarUI(preset);
    });

    $("cam-bar")?.querySelectorAll("button[data-cam]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.dataset.cam;
        if (target === "classic") AiqingLake.resetCamera?.();
        else AiqingLake.focusLandmark?.(target);
      });
    });

    // Support URL preview params for quick testing/screenshotting (?season=winter&time=dusk&hud=0)
    const params = new URLSearchParams(location.search);
    if (params.get("season")) preview.season = params.get("season");
    if (params.get("weather")) preview.weather = params.get("weather");
    if (params.get("time")) preview.time = params.get("time");
    if (params.get("hud") === "0") {
      $("journal").classList.add("hidden-card");
      $("cam-bar")?.classList.add("hidden-card");
      $("hint").classList.add("fade");
    }
    syncCamBarUI(AiqingLake.getActiveCameraPreset ? AiqingLake.getActiveCameraPreset() : "classic");

    // Auto-fade bottom hint after 9s so the 3D lake view stays clean
    setTimeout(() => $("hint")?.classList.add("fade"), 9000);

    syncAtmosphere(true);
    tickClock();
    setInterval(tickClock, 15000);
    renderDemoMenu();
    renderTasks();
    initCityPicker();
    initCustomStudio();
    updateTimerUI();
    // Run external weather fetch after window.onload so slow/offline networks never hold WebView2 NavigationCompleted!
    setTimeout(fetchWeather, 120);
    setInterval(fetchWeather, 30 * 60 * 1000);

    // Journal controls
    $("journal-toggle").addEventListener("click", () => {
      const detail = $("journal-detail");
      const open = detail.hidden;
      detail.hidden = !open;
      $("journal-toggle").textContent = open ? "▴" : "▾";
      $("journal-toggle").setAttribute("aria-expanded", String(open));
    });
    $("journal-hide").addEventListener("click", () => {
      $("journal").classList.add("hidden-card");
      toast("已隐藏湖畔旧记，右键湖面可随时找回");
    });
    $("btn-demo").addEventListener("click", (e) => {
      e.stopPropagation();
      $("demo-menu").classList.toggle("hidden");
    });
    $("task-add").addEventListener("click", () => {
      const form = $("task-form");
      form.hidden = !form.hidden;
      if (!form.hidden) $("task-input").focus();
    });
    $("task-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const val = $("task-input").value.trim();
      if (!val) return;
      tasks.unshift({ text: val, done: false });
      saveTasks();
      $("task-input").value = "";
      $("task-form").hidden = true;
      renderTasks();
    });

    $("timer-toggle").addEventListener("click", toggleTimer);
    $("timer-reset").addEventListener("click", () => {
      timerRunning = false;
      clearInterval(timerHandle);
      timerHandle = null;
      timerSec = 25 * 60;
      updateTimerUI();
    });

    // Bottom journal action buttons
    $("btn-rank").addEventListener("click", () => { renderRanking(); openOverlay("overlay-rank"); });
    $("btn-notes").addEventListener("click", () => { renderNotes(); openOverlay("overlay-notes"); });
    $("btn-koi").addEventListener("click", () => { renderCustomGallery(); openOverlay("overlay-koi"); });
    $("btn-fish").addEventListener("click", () => { renderSettingsModal(); openOverlay("overlay-fish"); });

    // Time capsule form
    $("note-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const text = $("note-text").value.trim();
      if (!text) return;
      const now = new Date();
      notes.unshift({
        id: "note-" + Date.now(),
        text,
        tag: $("note-tag").value.trim() || "六角亭畔",
        date: `${now.getFullYear()}.${now.getMonth() + 1}.${now.getDate()}`,
      });
      saveNotes();
      $("note-text").value = "";
      $("note-tag").value = "";
      renderNotes();
      toast("时光纸条已藏进六角亭");
    });

    // Music settings are immediate so stopping the monitor never waits for Save.
    $("music-dance").addEventListener("change",e=>{
      AiqingLake.setMusicDance(e.target.checked);
      $("dance-status").textContent=AiqingLake.danceStatus();
    });
    window.addEventListener("dance:auto",e=>{ $("music-dance").checked=!!e.detail; });
    $("dance-start").addEventListener("click",()=>{
      closeOverlays();
      AiqingLake.previewDance(Number($("dance-choice").value));
    });
    $("dance-stop").addEventListener("click",()=>AiqingLake.previewDance(-1));
    setInterval(()=>{
      if(!$("overlay-fish").classList.contains("hidden"))
        $("dance-status").textContent=AiqingLake.danceStatus();
    },500);

    // Settings modal events
    $("fish-size").addEventListener("input", () => {
      $("fish-size-value").textContent = $("fish-size").value + "%";
    });
    $("fish-save").addEventListener("click", () => {
      AiqingLake.applySettings({
        counts: draftCounts,
        size: Number($("fish-size").value),
        fishInfoVisible: $("fish-info").checked,
        lanternMode: $("lantern-mode").value,
        perfMode: $("perf-mode").value,
      });
      closeOverlays();
      toast("湖池设置已保存");
    });
    $("fish-defaults").addEventListener("click", () => {
      AiqingLake.resetSettings();
      renderSettingsModal();
      toast("已恢复默认鱼群配置");
    });

    // Modal close buttons & backdrop click
    document.querySelectorAll("[data-close]").forEach((btn) => {
      btn.addEventListener("click", () => $(btn.dataset.close)?.classList.add("hidden"));
    });
    document.querySelectorAll(".overlay").forEach((ov) => {
      ov.addEventListener("click", (e) => { if (e.target === ov) ov.classList.add("hidden"); });
    });

    // Context menu & dismiss
    $("pond").addEventListener("contextmenu", (e) => {
      e.preventDefault();
      openContextMenu(e.clientX, e.clientY);
    });
    document.addEventListener("pointerdown", (e) => {
      if (!$("menu").contains(e.target)) $("menu").classList.add("hidden");
      if (!$("demo-menu").contains(e.target) && !$("btn-demo").contains(e.target)) {
        $("demo-menu").classList.add("hidden");
      }
    });

    // Native C# WebView2 / Wallpaper host bridge sync
    if (window.wallpaper) {
      window.wallpaper.state().then((on) => {
        wallpaperOn = !!on;
        syncCamBarUI(AiqingLake.getActiveCameraPreset?.() || "classic");
      });
      window.wallpaper.onChange((on) => {
        wallpaperOn = !!on;
        syncCamBarUI(AiqingLake.getActiveCameraPreset?.() || "classic");
      });
      window.wallpaper.onNotice((msg) => toast(msg));
    }
    if (window.scenePreview) {
      window.scenePreview.state().then((s) => {
        if (s && !params.get("season") && !params.get("time")) {
          preview = { ...preview, ...s };
          syncAtmosphere();
          renderDemoMenu();
        }
      });
      window.scenePreview.onChange((s) => {
        preview = { ...preview, ...s };
        syncAtmosphere();
        renderDemoMenu();
      });
    }
  }

  function tryBoot() {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", boot, { once: true });
    } else {
      boot();
    }
  }
  window.addEventListener("aiqinghu:engine-ready", tryBoot, { once: true });
  tryBoot();
})();
