# 巷口天气（静态 GitHub Pages 版）

精确到路的实时天气。安静的纸面排版，大号气温，未来 120 分钟分钟级降水色条。

本目录是 **纯静态** 站点：浏览器直连天气与地理接口，**无后端、无 API Key、无 Python 服务**。可放到 GitHub Pages，任意手机用长期有效的 HTTPS 打开。

不要用 `file://` 直接打开 `index.html`（定位与部分跨域会失败）。请用任意静态服务器，或发布到 Pages。

## 本地预览

```bash
cd street-weather-pages
python3 -m http.server 8790
```

浏览器打开 <http://127.0.0.1:8790/> 。

## 发布到 GitHub Pages

1. 在 GitHub 新建一个仓库（例如 `street-weather`）。不必添加 README。
2. 把本目录里的全部文件放到仓库**根目录**（`index.html` 必须在根上）：
   - `index.html` `404.html` `styles.css` `app.js` `icon.svg` `manifest.json` `README.md`
3. 打开仓库 **Settings → Pages**：
   - Source：Deploy from a branch
   - Branch：`main`（或 `master`）
   - Folder：`/ (root)`
   - 保存
4. 等待约 1 分钟，访问：
   - 项目站点：`https://<用户名>.github.io/<仓库名>/`
   - 若仓库名是 `<用户名>.github.io`，则地址是 `https://<用户名>.github.io/`
5. GitHub Pages **强制 HTTPS**，链接可长期使用，任意手机浏览器都能打开。建议把该地址添加到主屏幕。

相对路径资源，放在子目录仓库根即可，不必改代码。`404.html` 与首页相同，避免未知路径白屏。

## 行为

- 默认使用浏览器定位；拒绝定位时回退到北京（39.90, 116.41）并提示。
- 天气每 2 分钟由页面自行请求，不整页刷新。
- 网络失败只显示明确错误，不会用假天气充当正常状态。
- 主标题是路名（路 / 街 / 巷 / 大街等），次行是行政区（省 市 区）。没有路名时显示「某某附近」，不只落到区。

## 数据来源（浏览器直连，支持 CORS）

| 用途 | 接口 | 说明 |
| --- | --- | --- |
| 中国优先天气 | [Open-Meteo CMA GRAPES](https://api.open-meteo.com/v1/cma) | 中国气象局全球模式 |
| 实况 / 逐小时 / 7 天 / 15 分钟 | [Open-Meteo Forecast](https://api.open-meteo.com/v1/forecast) | `current` + `hourly` + `daily` + `minutely_15`，15 分钟展开为 120 个一分钟点 |
| 空气质量 | [Open-Meteo Air Quality](https://air-quality-api.open-meteo.com) | AQI、PM2.5 等 |
| 路名（逆地理） | Nominatim `zoom=18` → [Photon](https://photon.komoot.io) → Open-Meteo 地理（仅城市级，最后才用） | Nominatim 浏览器端有时被 CORS 拦截；Photon 一般允许跨域且能返回中国路名 |
| 地点搜索 | Photon / Nominatim（CORS 可用时）→ Open-Meteo 地理搜索 | 优先路名结果 |
| 天气备用 | [MET Norway Locationforecast 2.0](https://api.met.no/) | 仅当 Open-Meteo 失败时尝试；若浏览器 CORS 拦截则跳过备用，并显示明确错误 |

不抓取彩云 / 和风 / 高德。不使用任何需注册的 Key。

## 许可

天气：[Open-Meteo](https://open-meteo.com/) CC BY 4.0；路名：© OpenStreetMap 贡献者。
