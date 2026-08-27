const BEIJING = { lat: 39.90, lng: 116.41 };
const REFRESH_MS = 2 * 60 * 1000;
const TZ = "Asia/Shanghai";
const UA = "XiangWeather/1.0 (https://github.com/duochilv/xiang-weather)";

const $ = (id) => document.getElementById(id);
const statusEl = $("status");
const noteEl = $("note");
const errorEl = $("error");
const mainEl = $("main");

let current = { lat: BEIJING.lat, lng: BEIJING.lng, fallback: false };
let timer = null;
let searchTimer = null;
let lastQuery = "";
let eqIndex = -1;

const WMO_ZH = {
  0: "晴", 1: "晴间多云", 2: "多云", 3: "阴",
  45: "雾", 48: "霜雾",
  51: "小毛毛雨", 53: "毛毛雨", 55: "大毛毛雨",
  56: "冻毛毛雨", 57: "强冻毛毛雨",
  61: "小雨", 63: "中雨", 65: "大雨",
  66: "冻雨", 67: "强冻雨",
  71: "小雪", 73: "中雪", 75: "大雪", 77: "雪粒",
  80: "小阵雨", 81: "阵雨", 82: "强阵雨",
  85: "小阵雪", 86: "强阵雪",
  95: "雷阵雨", 96: "雷阵雨伴冰雹", 99: "强雷暴冰雹",
};
const WIND_DIR = ["北","北东北","东北","东东北","东","东东南","东南","南东南","南","南西南","西南","西西南","西","西西北","西北","北西北"];
const WX_ICON = { clear: "晴", cloud: "云", fog: "雾", rain: "雨", snow: "雪", storm: "雷" };
const SRC_MAP = {
  cma: "中国气象局 CMA GRAPES",
  forecast: "Open-Meteo 预报",
  "air-quality": "Open-Meteo 空气质量",
  "open-meteo-minutely_15": "Open-Meteo 15分钟",
  "open-meteo-hourly": "Open-Meteo 逐小时均摊",
  photon: "Photon / OpenStreetMap",
};

function condOf(code) { return WMO_ZH[Number(code)] || "未知"; }
function themeOf(code) {
  const c = Number(code);
  if (c === 0 || c === 1) return "clear";
  if (c === 2 || c === 3) return "cloud";
  if (c === 45 || c === 48) return "fog";
  if ([71, 73, 75, 77, 85, 86].includes(c)) return "snow";
  if ([95, 96, 99].includes(c)) return "storm";
  if (c >= 51) return "rain";
  return "cloud";
}
function windDir(deg) {
  if (deg == null || Number.isNaN(Number(deg))) return "";
  const i = Math.round(((Number(deg) % 360) / 22.5)) % 16;
  return WIND_DIR[i] + "风";
}
function windLevel(kmh) {
  const v = Number(kmh) || 0;
  const t = [1,6,12,20,29,39,50,62,75,89,103,118];
  let lv = 0;
  for (const x of t) { if (v >= x) lv += 1; }
  return lv;
}
function windLabel(kmh, deg) {
  const d = windDir(deg);
  const lv = windLevel(kmh);
  if (d && lv) return `${d}${lv}级`;
  if (d) return d;
  if (kmh != null) return `${Math.round(kmh)} km/h`;
  return "";
}
function intensityOf(mmPerMin) {
  const mmh = (Number(mmPerMin) || 0) * 60;
  if (mmh < 0.05) return "无";
  if (mmh < 0.5) return "毛毛雨";
  if (mmh < 2.5) return "小雨";
  if (mmh < 8) return "中雨";
  if (mmh < 16) return "大雨";
  return "暴雨";
}
function aqiLabel(us) {
  const s = Number(us);
  if (!Number.isFinite(s)) return [null, ""];
  if (s <= 50) return [Math.round(s), "优"];
  if (s <= 100) return [Math.round(s), "良"];
  if (s <= 150) return [Math.round(s), "轻度污染"];
  if (s <= 200) return [Math.round(s), "中度污染"];
  if (s <= 300) return [Math.round(s), "重度污染"];
  return [Math.round(s), "严重污染"];
}
function setStatus(t) { statusEl.textContent = t || ""; }
function setNote(t) { noteEl.hidden = !t; noteEl.textContent = t || ""; }
function setError(t) { errorEl.hidden = !t; errorEl.textContent = t || ""; }
function fmtTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n) => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}
function fmtClock(iso) {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}时`;
}
function weekday(isoDate) {
  const names = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  const d = new Date(isoDate + "T12:00:00+08:00");
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
  if (isoDate === today) return "今天";
  return names[d.getDay()];
}
function visLabel(m) {
  if (m == null) return null;
  if (m >= 10000) return `${(m / 1000).toFixed(0)} 公里`;
  if (m >= 1000) return `${(m / 1000).toFixed(1)} 公里`;
  return `${Math.round(m)} 米`;
}
function phaseOf(isDay) { return isDay ? "day" : "night"; }

async function getJSON(url, opts = {}) {
  const r = await fetch(url, { cache: "no-store", ...opts });
  if (!r.ok) throw new Error(`请求失败（${r.status}）`);
  return r.json();
}

function roadFromPhoton(feat) {
  const p = (feat && feat.properties) || {};
  const street = p.street || p.name || p.road || "";
  const city = p.city || p.county || p.district || "";
  const state = p.state || p.country || "";
  const district = p.district || p.city || "";
  const locality = [state, city, district].filter((x, i, a) => x && a.indexOf(x) === i).join(" ");
  const looksRoad = /路|街|巷|大街|道|条/.test(street);
  return {
    street: street || (city ? city + "附近" : "未知地点"),
    locality: locality || p.country || "",
    name: street,
    road: looksRoad ? street : (p.street || ""),
    lat: feat && feat.geometry && feat.geometry.coordinates ? feat.geometry.coordinates[1] : null,
    lng: feat && feat.geometry && feat.geometry.coordinates ? feat.geometry.coordinates[0] : null,
  };
}

async function reversePlace(lat, lng) {
  try {
    const data = await getJSON(
      `https://photon.komoot.io/reverse?lon=${encodeURIComponent(lng)}&lat=${encodeURIComponent(lat)}&lang=zh`,
      { headers: { Accept: "application/json" } }
    );
    const feat = (data.features || [])[0];
    if (feat) return roadFromPhoton(feat);
  } catch (_) {}
  try {
    const data = await getJSON(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=18&accept-language=zh-CN&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`,
      { headers: { Accept: "application/json", "User-Agent": UA } }
    );
    const a = data.address || {};
    const street = a.road || a.pedestrian || a.residential || a.footway || data.name || "";
    const locality = [a.state, a.city || a.town, a.city_district || a.suburb].filter(Boolean).join(" ");
    return { street: street || ((a.suburb || a.city || "未知") + "附近"), locality, name: street, road: street, lat, lng };
  } catch (_) {}
  return { street: "当前位置", locality: "", lat, lng };
}

async function searchPlaces(q) {
  const data = await getJSON(
    `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lang=zh&limit=8`
  );
  return (data.features || []).map(roadFromPhoton).filter((p) => p.lat != null && p.lng != null);
}

function expandMinutely(times, precips, codes) {
  const now = Date.now();
  const bins = [];
  for (let i = 0; i < times.length; i++) {
    const t = new Date(times[i].includes("+") || times[i].endsWith("Z") ? times[i] : times[i] + "+08:00");
    if (t.getTime() + 15 * 60 * 1000 < now) continue;
    bins.push({ t, p: Number(precips[i]) || 0, code: codes[i] });
  }
  const out = [];
  let source = "open-meteo-minutely_15";
  let step = 15;
  if (!bins.length) return { minutely: out, source, step };
  const start = new Date(Math.ceil(now / 60000) * 60000);
  for (let m = 0; m < 120; m++) {
    const when = new Date(start.getTime() + m * 60000);
    let bin = bins[0];
    for (const b of bins) {
      if (when.getTime() >= b.t.getTime()) bin = b;
    }
    const perMin = bin.p / 15;
    out.push({
      time: when.toISOString(),
      minute_offset: m,
      precipitation: perMin,
      intensity: intensityOf(perMin),
      weather_code: bin.code,
    });
  }
  return { minutely: out, source, step };
}

function narrativeFrom(mins) {
  if (!mins.length) return "暂无近时降水数据";
  const rainy = mins.find((m) => (m.precipitation || 0) >= 0.0008);
  if (!rainy) return "未来120分钟不会下雨";
  if (rainy.minute_offset <= 5) return `正在或即将下雨（${rainy.intensity}），记得带伞。`;
  return `${rainy.minute_offset}分钟后转${rainy.intensity}，建议备伞。`;
}

async function fetchWeather(lat, lng) {
  const currentVars = [
    "temperature_2m","apparent_temperature","weather_code","relative_humidity_2m",
    "wind_speed_10m","wind_direction_10m","precipitation","pressure_msl","visibility",
    "uv_index","cloud_cover","is_day",
  ].join(",");
  const hourlyVars = [
    "temperature_2m","apparent_temperature","weather_code","precipitation","precipitation_probability",
    "relative_humidity_2m","wind_speed_10m","wind_direction_10m","pressure_msl","visibility","is_day",
  ].join(",");
  const dailyVars = [
    "weather_code","temperature_2m_max","temperature_2m_min","precipitation_sum",
  ].join(",");
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&timezone=${encodeURIComponent(TZ)}&forecast_days=7&current=${currentVars}&hourly=${hourlyVars}&daily=${dailyVars}&minutely_15=precipitation,weather_code&forecast_minutely_15=16`;
  const om = await getJSON(url);
  if (om.error) throw new Error(om.reason || "Open-Meteo 返回错误");
  const cur = om.current || {};
  const h = om.hourly || {};
  const d = om.daily || {};
  const m15 = om.minutely_15 || {};
  const now = Date.now();
  const hourly = [];
  const ht = h.time || [];
  for (let i = 0; i < ht.length && hourly.length < 48; i++) {
    const t = new Date(ht[i] + "+08:00");
    if (t.getTime() + 3600000 < now) continue;
    hourly.push({
      time: ht[i] + "+08:00",
      temperature: h.temperature_2m[i],
      weather_code: h.weather_code[i],
      precipitation: h.precipitation[i] || 0,
      pop: h.precipitation_probability ? h.precipitation_probability[i] : null,
      condition: condOf(h.weather_code[i]),
    });
  }
  const daily = (d.time || []).slice(0, 7).map((date, i) => ({
    date,
    weather_code: d.weather_code[i],
    condition: condOf(d.weather_code[i]),
    temp_max: d.temperature_2m_max[i],
    temp_min: d.temperature_2m_min[i],
    precipitation: d.precipitation_sum[i] || 0,
  }));
  const { minutely, source, step } = expandMinutely(m15.time || [], m15.precipitation || [], m15.weather_code || []);
  let air = null;
  try {
    const aq = await getJSON(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lng}&timezone=${encodeURIComponent(TZ)}&current=us_aqi,pm2_5,pm10`);
    const [idx, label] = aqiLabel(aq.current && aq.current.us_aqi);
    air = { index: idx, label, pm25: aq.current && aq.current.pm2_5 };
  } catch (_) {}
  const place = await reversePlace(lat, lng);
  const notes = [];
  return {
    ok: true,
    updated_at: new Date().toISOString(),
    sources: ["forecast", source, air ? "air-quality" : null, "photon"].filter(Boolean),
    notes,
    current: {
      temperature: cur.temperature_2m,
      feels_like: cur.apparent_temperature,
      weather_code: cur.weather_code,
      condition: condOf(cur.weather_code),
      humidity: cur.relative_humidity_2m,
      wind_speed: cur.wind_speed_10m,
      wind_direction: cur.wind_direction_10m,
      wind_label: windLabel(cur.wind_speed_10m, cur.wind_direction_10m),
      precipitation: cur.precipitation,
      pressure: cur.pressure_msl,
      visibility: cur.visibility,
      uv: cur.uv_index,
      is_day: cur.is_day,
      theme: themeOf(cur.weather_code),
      phase: phaseOf(cur.is_day),
    },
    hourly, daily, air,
    minutely, minutely_step_minutes: step, minutely_source: source,
    precip_narrative: narrativeFrom(minutely),
    place,
  };
}

function applyTheme(cur) {
  document.body.className = `phase-${cur.phase || "day"} wx-${cur.theme || themeOf(cur.weather_code)}`;
  const meta = document.querySelector("meta[name=theme-color]");
  const paper = getComputedStyle(document.body).getPropertyValue("--paper").trim() || "#f4f2ed";
  meta?.setAttribute("content", paper);
}
function barClass(intensity) {
  if (intensity === "暴雨" || intensity === "大雨") return "is-heavy";
  if (intensity === "中雨") return "is-mid";
  if (intensity === "小雨") return "is-light";
  if (intensity === "毛毛雨") return "is-drizzle";
  return "is-none";
}
function mmhOf(m) { return (Number(m.precipitation) || 0) * 60; }
function formatEqReadout(m, step) {
  if (!m) return "滑动查看每分钟降水";
  const label = m.intensity && m.intensity !== "无" ? m.intensity : "无降水";
  return `${fmtTime(m.time)}  ·  +${m.minute_offset} 分  ·  ${label}  ·  ${mmhOf(m).toFixed(1)} mm/h`;
}
function renderNowcast(data) {
  const mins = data.minutely || [];
  const step = data.minutely_step_minutes || 15;
  $("nowcastMeta").textContent = `步长 ${step} 分钟`;
  const eq = $("eq");
  if (!mins.length) { eq.innerHTML = ""; $("eqReadout").textContent = "暂无分钟降水序列"; return; }
  const frag = document.createDocumentFragment();
  mins.slice(0, 120).forEach((m, i) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `strip-bar ${barClass(m.intensity)}`;
    btn.dataset.i = String(i);
    btn.setAttribute("aria-label", formatEqReadout(m, step));
    frag.appendChild(btn);
  });
  eq.innerHTML = "";
  eq.appendChild(frag);
  const paint = (i) => {
    eqIndex = i;
    eq.querySelectorAll(".strip-bar").forEach((el, j) => el.classList.toggle("is-active", j === i));
    $("eqReadout").textContent = formatEqReadout(mins[i], step);
  };
  eq.onclick = (e) => { const b = e.target.closest(".strip-bar"); if (b) paint(Number(b.dataset.i)); };
  eq.onpointermove = (e) => { const b = e.target.closest(".strip-bar"); if (b) paint(Number(b.dataset.i)); };
  const seed = mins.findIndex((m) => (m.precipitation || 0) >= 0.0008);
  paint(seed >= 0 ? seed : 0);
}
function renderChips(data) {
  const c = data.current || {};
  const air = data.air;
  const items = [
    ["体感", c.feels_like != null ? `${Math.round(c.feels_like)}°` : "—"],
    ["风", c.wind_label || "—"],
    ["湿度", c.humidity != null ? `${Math.round(c.humidity)}%` : "—"],
    ["气压", c.pressure != null ? `${Math.round(c.pressure)} hPa` : "—"],
  ];
  const vis = visLabel(c.visibility);
  if (vis) items.push(["能见度", vis]);
  if (c.uv != null) items.push(["紫外线", `${c.uv}`]);
  if (air && (air.label || air.index != null)) {
    const txt = air.label ? `${air.label}${air.index != null ? " " + air.index : ""}` : String(air.index);
    items.push(["空气", txt, air.label ? `aqi-${air.label}` : ""]);
  }
  $("chips").innerHTML = items.map(([k, v, cls]) =>
    `<li><span class="k">${k}</span><span class="v ${cls || ""}">${v}</span></li>`
  ).join("");
}
function renderHours(hourly) {
  $("hours").innerHTML = (hourly || []).slice(0, 48).map((h) => {
    const ico = WX_ICON[themeOf(h.weather_code)] || "";
    const pop = h.pop != null ? `${Math.round(h.pop)}%` : (h.precipitation >= 0.1 ? `${h.precipitation.toFixed(1)}mm` : "");
    return `<div class="hour"><div>${fmtClock(h.time)}</div><div class="ico">${ico}</div><div class="h-temp">${h.temperature == null ? "—" : Math.round(h.temperature) + "°"}</div><div class="h-pop">${pop}</div></div>`;
  }).join("");
}
function renderChart(hourly) {
  const svg = $("chart");
  const data = (hourly || []).slice(0, 48);
  if (data.length < 2) { svg.innerHTML = ""; return; }
  const w = 640, h = 160, padL = 8, padR = 8, padT = 16, padB = 18;
  const temps = data.map((x) => x.temperature).filter((x) => x != null);
  const precips = data.map((x) => x.precipitation || 0);
  const tMin = Math.min(...temps) - 1, tMax = Math.max(...temps) + 1, pMax = Math.max(2, ...precips);
  const n = data.length;
  const x = (i) => padL + (i * (w - padL - padR)) / (n - 1);
  const yT = (t) => padT + (1 - (t - tMin) / (tMax - tMin)) * (h - padT - padB);
  const yP = (p) => (p / pMax) * (h - padT - padB);
  const bars = data.map((d, i) => {
    const bh = yP(d.precipitation || 0);
    const bw = Math.max(2, (w - padL - padR) / n * 0.5);
    return `<rect x="${x(i) - bw / 2}" y="${h - padB - bh}" width="${bw}" height="${bh}" fill="rgba(107,140,168,0.28)"/>`;
  }).join("");
  const pts = data.map((d, i) => `${x(i)},${yT(d.temperature == null ? (tMin + tMax) / 2 : d.temperature)}`).join(" ");
  svg.innerHTML = `${bars}<polyline fill="none" stroke="#1c1b19" stroke-width="1.5" points="${pts}" />`;
}
function renderDays(daily) {
  $("days").innerHTML = (daily || []).slice(0, 7).map((d) => {
    const prec = d.precipitation >= 0.1 ? `${d.precipitation.toFixed(1)}mm` : "";
    const tmax = d.temp_max == null ? "—" : Math.round(d.temp_max);
    const tmin = d.temp_min == null ? "—" : Math.round(d.temp_min);
    return `<li><span class="d-name">${weekday(d.date)}</span><span class="d-cond">${d.condition || ""}</span><span class="d-prec">${prec}</span><span class="d-temp">${tmax}° <span>/ ${tmin}°</span></span></li>`;
  }).join("");
}
function render(data) {
  const c = data.current || {};
  const place = data.place || {};
  applyTheme(c);
  $("street").textContent = place.street || place.road || place.name || "未知地点";
  $("locality").textContent = place.locality || " ";
  $("temp").textContent = c.temperature == null ? "--" : Math.round(c.temperature);
  $("cond").textContent = c.condition || "—";
  $("updated").textContent = `更新于 ${fmtTime(data.updated_at)} · 每 2 分钟自动刷新`;
  $("narrative").textContent = data.precip_narrative || "";
  renderNowcast(data);
  renderChips(data);
  renderHours(data.hourly || []);
  renderChart(data.hourly || []);
  renderDays(data.daily || []);
  $("sourceLine").textContent = "本次：" + (data.sources || []).map((s) => SRC_MAP[s] || s).join(" · ");
  const notes = (data.notes || []).slice();
  if (current.fallback) notes.unshift("未能获取定位，已显示北京市中心。");
  setNote(notes.join(" "));
  mainEl.hidden = false;
}

async function loadWeather(lat, lng) {
  setError("");
  setStatus("正在拉取实况天气…");
  try {
    const data = await fetchWeather(lat, lng);
    if (data.current == null || data.current.temperature == null) throw new Error("天气数据不完整");
    render(data);
    setStatus("");
  } catch (err) {
    mainEl.hidden = true;
    setError(err.message || "网络异常，无法获取天气。");
    setStatus("");
  }
}
function schedule() {
  if (timer) clearInterval(timer);
  timer = setInterval(() => loadWeather(current.lat, current.lng), REFRESH_MS);
}
function useLocation(lat, lng, fallback) {
  current = { lat, lng, fallback: !!fallback };
  loadWeather(lat, lng);
  schedule();
}
function locate() {
  setStatus("正在请求定位…");
  if (!navigator.geolocation) { useLocation(BEIJING.lat, BEIJING.lng, true); return; }
  navigator.geolocation.getCurrentPosition(
    (pos) => useLocation(pos.coords.latitude, pos.coords.longitude, false),
    () => useLocation(BEIJING.lat, BEIJING.lng, true),
    { enableHighAccuracy: true, timeout: 8000, maximumAge: 120000 }
  );
}
async function doSearch(q) {
  const box = $("suggest");
  if (!q || q.trim().length < 1) { box.hidden = true; box.innerHTML = ""; return; }
  try {
    const rows = await searchPlaces(q.trim());
    if (!rows.length) {
      box.innerHTML = `<li><div class="s-title">没有找到「${q}」</div></li>`;
      box.hidden = false;
      return;
    }
    box.innerHTML = rows.map((p, i) =>
      `<li data-i="${i}"><div class="s-title">${p.street || p.name}</div><div class="s-sub">${p.locality || ""}</div></li>`
    ).join("");
    box.hidden = false;
    box.querySelectorAll("li").forEach((li) => {
      li.addEventListener("click", () => {
        const p = rows[Number(li.dataset.i)];
        if (p.lat == null || p.lng == null) return;
        box.hidden = true;
        $("searchInput").value = p.street || p.name || q;
        useLocation(p.lat, p.lng, false);
      });
    });
  } catch (err) { setError(err.message); }
}
$("searchInput").addEventListener("input", (e) => {
  const q = e.target.value;
  lastQuery = q;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => { if (lastQuery === q) doSearch(q); }, 380);
});
$("searchForm").addEventListener("submit", (e) => { e.preventDefault(); doSearch($("searchInput").value); });
document.addEventListener("click", (e) => { if (!$("searchForm").contains(e.target)) $("suggest").hidden = true; });
$("gpsBtn").addEventListener("click", locate);
locate();
