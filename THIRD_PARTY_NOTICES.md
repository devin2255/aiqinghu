# 第三方组件与数据

- [Three.js r170](https://github.com/mrdoob/three.js/tree/r170) 和 OrbitControls 位于 `web/vendor/`，保留 [MIT 许可](web/vendor/LICENSE-three.txt)。
- [Microsoft.Web.WebView2 1.0.2903.40](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.2903.40) 用于 Windows 原生宿主。参见 [SDK 许可](native/packages/webview2/LICENSE.txt) 和 [第三方声明](native/packages/webview2/NOTICE.txt)。系统安装的 WebView2 Runtime 由 Microsoft 单独提供。
- 天气数据来自 [Open-Meteo](https://open-meteo.com/)，按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 标注。应用把天气代码映射为湖面的光照、雨雪和风力效果。
- Electron 仅用于可选的开发预览。开发依赖版本见 package-lock.json。
