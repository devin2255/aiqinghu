# 第三方组件与数据

- [Three.js r170](https://github.com/mrdoob/three.js/tree/r170) 和 OrbitControls 位于 `web/vendor/`，保留 [MIT 许可](web/vendor/LICENSE-three.txt)。
- [Microsoft.Web.WebView2 1.0.2903.40](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.2903.40) 用于 Windows 原生宿主。参见 [SDK 许可](native/packages/webview2/LICENSE.txt) 和 [第三方声明](native/packages/webview2/NOTICE.txt)。系统安装的 WebView2 Runtime 由 Microsoft 单独提供。
- 天气数据来自 [Open-Meteo](https://open-meteo.com/)，按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 标注。应用把天气代码映射为湖面的光照、雨雪和风力效果。
- Electron 仅用于可选的开发预览。开发依赖版本见 package-lock.json。

## 天气地点索引

[地点表](web/china-cities.js)沿用项目已有经纬度与拼音。地点是天气查询的代表点，不表示行政边界。

- 大陆省、市、区县全称与 [areacodes 2025 年区划表](https://github.com/yescallop/areacodes/blob/master/data/2025.txt)（[CC0](https://github.com/yescallop/areacodes/blob/master/LICENSE)）核对，另补入 [2026 年新设的岑岭县和草湖市](https://www.xzqh.org/show/china/2026/2026.html)。加格达奇区、大柴旦行政委员会作为额外查询地点保留。省直辖县级地点只显示一次。
- 台湾地区原有地点按[县市及乡镇市区名称对照](https://github.com/donma/TaiwanAddressCityAreaRoadChineseEnglishJSON/blob/master/CityCountyData.json)核对简繁体全称。
- 香港分区参考[香港地方行政区分界](https://portal.csdi.gov.hk/csdi-webpage/dataset/had_rcd_1634523272907_75218)及[天气地点坐标](https://github.com/HaoyueQin/weather-image-generator/blob/master/CITY_IDS.md)。澳门按[地籍资讯网](https://www.cadastre.gov.mo/)的七个堂区和路氹填海区提供查询。
