<div align="center">

# 爱情湖

**毕业后，我把母校的湖搬上了电脑桌面。**

一座可以喂鱼、看雪、藏纸条的 Windows 3D 动态桌面

[![Windows x64](https://img.shields.io/badge/Windows-x64-176b9c?style=flat-square)](https://github.com/devin2255/aiqinghu/releases)
[![Three.js](https://img.shields.io/badge/Three.js-WebGL_2-17665f?style=flat-square)](https://threejs.org/)
[![MIT](https://img.shields.io/badge/License-MIT-b77b31?style=flat-square)](LICENSE)

[**下载安装包**](https://github.com/devin2255/aiqinghu/releases/latest)　·　[湖边漫游](#湖边漫游)　·　[从源码运行](#从源码运行)　·　[安装包下载趋势](#安装包下载趋势)　·　[请作者喝杯咖啡](#请作者喝杯咖啡)

<img src="docs/images/lake.jpg" width="100%" alt="夏日的爱情湖，六角亭旁的圆石墩穿过荷塘，两只白天鹅在前景并游">

<sub>夏日 · 从六角亭望向三孔桥　｜　以下画面均取自项目的实时 3D 场景</sub>

</div>

## 湖边漫游

偶然刷到一篇写母校爱情湖的文章，我又想起安徽理工大学北校区。梧桐大道旁有座三孔桥，从六角亭出去，一串圆石墩弯弯绕绕地伸进湖里。

我照着老照片和航拍图，把记得的湖岸、亭子和那 **42 块圆石墩** 一点点搭了回来。后来又添了两只白天鹅。它们偶尔会潜到石墩下面，等你往桥那边看，才发现它们已经游到了另一头。

<table>
<tr>
<td width="50%"><img src="docs/images/swans.jpg" alt="两只白天鹅在石墩前低头相望"><br><b>双鹅巡湖</b><br>选「近看天鹅」，看它们靠近、低头，再一前一后潜过石墩。</td>
<td width="50%"><img src="docs/images/koi.jpg" alt="清澈的湖底、卵石和游动的锦鲤"><br><b>水下游鱼</b><br>轻点水面撒一把鱼粮，看看哪条鱼最先游过来。</td>
</tr>
<tr>
<td><img src="docs/images/pavilion.jpg" alt="黄昏时梧桐树下的六角亭"><br><b>六角亭的黄昏</b><br>点亮亭灯，双击亭子，把今天想说的话留在时光纸条里。</td>
<td><img src="docs/images/snow.jpg" alt="雪覆盖了六角亭和环湖的石墩"><br><b>梧桐大道的初雪</b><br>切换季节与天气，看雪一点点落在亭顶和石墩上。</td>
</tr>
</table>

## 把湖搬到桌面

**[下载 Windows x64 安装程序](https://github.com/devin2255/aiqinghu/releases/latest/download/Aiqinghu-Setup-x64.exe)**　·　[版本记录与 SHA-256 校验值](https://github.com/devin2255/aiqinghu/releases/latest)

双击安装程序，在中文向导里选择目录和快捷方式。默认装在当前用户的 `%LOCALAPPDATA%\Programs\Aiqinghu`，需要 [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)。

- **从 v1.0.0 升级**　先从旧版托盘退出，再手动运行一次安装程序。默认沿用同一 Windows 用户的本地数据。旧版便携文件不会自动删除。
- **在线更新**　右键右下角托盘图标，选择「检查更新（当前 v1.2.2）」。仅在点击时查询 GitHub 正式版，确认后下载并核对大小与 SHA-256，校验通过才会退出应用并打开安装向导。
- **卸载**　在 Windows「设置 → 应用 → 已安装的应用」中搜索「爱情湖」。卸载时移除快捷方式和对应的开机启动项，保留本地纸条、待办和自绘鱼。

启动后按 **F11**，湖面就会铺在桌面图标下方。再按一次 **F11** 或单击系统托盘图标，回到窗口。右键托盘图标可以设置开机自启，也可以彻底退出。升级前请先退出旧版。

### 国内网络如何更新

v1.2.2 起，右键托盘图标，点击 **检查更新** 即可。无需手动配置代理。仍在使用 v1.2.1 或更早版本时，如果旧版更新失败，请退出旧版，下载新版安装包并安装到原目录一次。

- 优先访问 GitHub Releases。版本查询失败时，应用自动读取[项目更新清单](docs/update.json)，同时尝试 jsDelivr 和三个公开加速服务。仅有第三方响应时，需要至少两处返回相同版本、大小及 SHA-256。
- 你确认更新后，应用才会下载。直连超时或文件校验失败时会换线重试。加速服务为 gh-proxy.org、ghfast.top 和 ghproxy.net，服务可用性因网络和缓存而异。
- 如果无法核对版本或安装包，应用会保留当前版本。重新打开托盘菜单可查看进度。排查时可查看启动日志中的 `update:route` 和 `update:error` 记录。

### 切换城市天气

展开右上角的湖畔旧记，点 **切换城市**。可以直接输入地名、拼音或首字母，也可以先选省级地区，再选城市和区县。结果旁会显示上级地区，方便区分同名地点。

- 支持 34 个省级地区，共 3,604 个可选地点，含县、县级市、市辖区、自治县、旗和林区等。可试试「安徽淮南寿县」「长春市朝阳区」「准格尔旗」。
- 在「中国台湾」下可选 22 个县市和 368 个乡镇市区，支持「臺北市信義區」「新竹縣竹北市」等繁体输入。香港、澳门也可细分选择。
- 地名查询可离线使用。选择后按当地代表点的经纬度和时区联网查询实况及三天预报，每 30 分钟刷新。相邻地区可能落在同一预报网格。所选地点会保存在本机。

### 湖畔共舞

在 Windows 安装版的 3D 湖景里放一首歌。等几秒，附近的鱼会游到石墩前，跟着节拍排成队。正在潜泳的天鹅会先游过障碍，再赶来领舞。音乐停下，鱼群散开，两只天鹅继续巡湖。

<img src="docs/images/dance.jpg" width="100%" alt="共舞视角实拍，鱼群围成爱心，两只天鹅相对展翅">

| 队形 | 湖面上的动作 |
| --- | --- |
| 一湖心动 | 鱼群沿爱心轮廓游动，天鹅靠近、低头、展翅 |
| 八字相逢 | 两只天鹅各领一边，鱼群在交叉处上下错层游过 |
| 双环圆舞 | 鱼群分成内外两圈，逆向绕着天鹅游动 |
| 清荷绽放 | 五瓣花随节拍舒展、收拢，天鹅在花心旋转 |

- 自动共舞默认开启。打开**设置 → 湖畔共舞**或右键托盘图标，可以随时关闭，也可以不放音乐，选一支舞试演 65 秒。试舞结束后恢复自动设置。
- 窗口里可点**共舞视角**俯看队形。自动起舞和 F11 桌面模式都不会移动镜头。鱼太少时轮廓会变稀，投喂或惊鱼会让附近的鱼暂时离队。
- 应用仅在本机分析 Windows 默认播放设备的节拍和音量，不打开麦克风，不保存或上传音频。关闭自动共舞或暂停渲染时停止分析。视频里的节奏声也可能触发，节奏较弱的音乐有时不会触发。
- 轻量壁纸没有 3D 共舞。Electron 开发预览可手动试舞，自动识别需要 Windows 原生宿主。

### 画面性能

「设置 → 画面性能」默认选择**自适应**。系统根据图形能力和持续帧率调整分辨率、倒影、阴影、后期处理和雨雪密度。切到桌面时自适应模式最高 30 帧/秒，最小化或当前屏幕工作区被前台窗口覆盖时暂停渲染。

| 模式 | 使用场景 |
| --- | --- |
| 自适应 | 日常使用。持续掉帧时逐级降低负载，稳定后再恢复 |
| 画质优先 / 均衡 | 拍摄湖景，或在清晰度和常驻开销之间取舍 |
| 流畅优先 / 节能 | 核显或电池供电。节能模式最高 24 帧/秒 |
| 轻量壁纸 | 固定湖景配合雨雪动画，保留天气、待办、专注和纸条，关闭实时 3D 互动 |

3D 场景需要可用的 WebGL 2 和浮点颜色缓冲。自适应模式检测到软件渲染或缺少所需能力时会使用轻量壁纸。切入或离开轻量壁纸时会重新载入页面，请先保存手头的纸条或画作。

### 在湖边试试这些

| 操作 | 湖上的变化 |
| --- | --- |
| 单击 / 双击水面 | 撒下 15 颗鱼粮 / 惊动附近的鱼群 |
| 单击圆石墩 | 惊飞停在上面的麻雀 |
| 单击 / 双击六角亭 | 开关暖灯 / 写下或翻看时光纸条 |
| 在窗口中拖动、滚动滚轮 | 环绕湖面、拉近看鱼。用「经典视角」复位 |
| 打开「自绘鱼」 | 画一条独一无二的鱼放进湖里，还可以把鱼卡分享给朋友 |
| 打开「四季与天气预览」 | 试试清晨的细雨、傍晚的落叶，或盛夏里的一场雪 |

> **等一等那两只天鹅。** 正常动画速度下，约 40 秒后它们会穿过长排石墩，约 1 分 40 秒后游到三孔桥前。沿梧桐大道一侧结伴返回，一圈约 3 分 42 秒。

湖畔面板还可以记待办、开一轮 25 分钟专注、查看鱼儿的「干饭榜」。城市、待办、纸条和自绘鱼保存在本机。实时天气会将所选城市的经纬度发给 [Open-Meteo](https://open-meteo.com/) 获取预报。

## 安装包下载趋势

<img src="docs/stats/downloads.svg" alt="最近 90 天 Windows 安装包累计下载次数" width="100%">

[每日记录](docs/stats/downloads.json) · [更新任务](https://github.com/devin2255/aiqinghu/actions/workflows/downloads.yml)

发布成功时及每天定时采集 GitHub 正式版安装包下载次数，计入历史便携 EXE 和绿色 ZIP。图表覆盖最近 90 天，保留的版本发生变化时总数也可能变化。重复下载会计入，源码压缩包与校验文件不计入。首日只显示总数，第二次按日采集后绘制曲线。

## 从源码运行

使用 Node.js 24。当前场景与测试直接读取项目内的 Three.js 资源。

```bash
git clone https://github.com/devin2255/aiqinghu.git
cd aiqinghu
npm test
```

**开发预览**　需要 Electron 时再安装依赖。

```bash
npm ci
npm start
```

**Windows 原生打包**　在装有 64 位 .NET Framework 4.8 编译器、Windows PowerShell 5.1 和 Inno Setup 6.7.1 的 Windows 上执行。

```powershell
npm run dist
```

首次构建从 NuGet 获取 WebView2 SDK，从 Inno Setup 源码仓库获取简体中文语言包，并核对三个 DLL 与语言包的 SHA-256。对外发布的安装程序位于 `dist/Aiqinghu-Setup-x64.exe`。

<details>
<summary><b>如果想改造这片湖，可以从这里开始</b></summary>

| 内容 | 入口 |
| --- | --- |
| 湖岸、岛屿、桥梁与汀步坐标 | [lake-layout-3d.js](web/world3d/lake-layout-3d.js) |
| 实时水面、倒影与波纹 | [water-sim-3d.js](web/world3d/water-sim-3d.js) |
| 鱼群避障与天鹅巡游 | [swim-navigation-3d.js](web/world3d/swim-navigation-3d.js) · [swan-route-3d.js](web/world3d/swan-route-3d.js) |
| 天气、待办和时光纸条 | [ui.js](web/ui.js) |
| Windows 桌面宿主 | [AiqinghuHost.cs](native/AiqinghuHost.cs) |

</details>

## 请作者喝杯咖啡

<div align="center">

如果你也喜欢本项目，欢迎请作者喝杯咖啡 ☕

<img src="docs/images/alipay.webp" width="228" alt="打开支付宝扫一扫，支持爱情湖的开发">

也欢迎在 [Issues](https://github.com/devin2255/aiqinghu/issues) 留下你记忆里的爱情湖。

</div>

---

[MIT License](LICENSE) © 2026 devin2255　·　[第三方组件与数据](THIRD_PARTY_NOTICES.md)
