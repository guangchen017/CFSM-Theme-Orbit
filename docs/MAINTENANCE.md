# CFSM Orbit 维护与交接

CFSM Orbit 是面向 CF-Server-Monitor 的独立 React 主题，从 CFSM-Theme-LuminaPlus 分出。当前版本以 [package.json](../package.json) 为准，改动见 [更新日志](../CHANGELOG.md)。源码仓库为 [guangchen017/CFSM-Theme-Orbit](https://github.com/guangchen017/CFSM-Theme-Orbit)，站点从构建产物部署。

## 本地开发

GitHub Actions 使用 Node.js 22。初次启动时在仓库根目录运行：

```sh
npm ci
npm run dev
```

打开 `http://localhost:5173/?mock=1&lang=zh`。端口以 Vite 输出为准。模拟 API 提供节点、汇率和访客地区，方便验证页面而无需后端。模拟访客定位为中国，生产构建使用当前站点的 Cloudflare Trace。

需要对接真实 CFSM 实例时，按 [.env.example](../.env.example) 设置 `API_BASE`。跨域开发需要 CFSM 允许开发地址访问。由 CFSM 托管的正式主题使用同源 API。

## 代码入口与数据口径

| 功能 | 代码入口 | 维护说明 |
| --- | --- | --- |
| 首页和地区筛选 | [NodeGrid.tsx](../src/components/node/NodeGrid.tsx)、[home.css](../src/styles/home.css) | 先按节点可见性筛选，再按分组和地区筛选。地球仪读取当前分组内的可见节点，共用地区标签的选中状态。宽屏与总览并排，窄屏在总览上方。 |
| 地球仪绘制 | [NodeGlobe.tsx](../src/components/node/NodeGlobe.tsx)、[node-globe.css](../src/styles/node-globe.css) | Canvas 绘制球面和方向弧线，DOM 标记负责点击、筛选和速率。调整球体半径时同步检查 Canvas 的半径比例和 CSS 标记层直径。 |
| 地图坐标 | [globeGeography.json](../src/components/node/globeGeography.json)、[geo.ts](../src/utils/geo.ts) | 底图和标记点来自 Natural Earth。CFSM 的地区值统一为地区代码，再定位到代表点。缺少坐标的节点仍可出现在节点列表。 |
| 方向弧线 | [NodeGlobe.tsx](../src/components/node/NodeGlobe.tsx) 的 `loadVisitorRegion` 和 `drawDirection` | 从同源 `/cdn-cgi/trace` 响应中只取 `loc`。弧线从节点地区指向访客的近似地区。地图使用地区坐标，弧线仅表达方向。没有可用访客地区时，球面和节点标记仍可用。 |
| 上下行脉冲 | [wsStore.ts](../src/services/wsStore.ts) 的 `getHomeNodeSummariesSnapshot`，以及 [NodeGlobe.tsx](../src/components/node/NodeGlobe.tsx) | 按地区汇总在线节点的网卡速率。青绿表示上行，蓝色表示下行。连接断开时保留最近读数，停掉流量动画。 |
| 人民币价格 | [cost.ts](../src/utils/cost.ts)、[useNodeCardModel.ts](../src/hooks/useNodeCardModel.ts) | 节点卡和资产统计共用汇率及币种符号映射。卡片保留原计费周期，外币折算标记为估算，缺少对应汇率时显示「汇率缺失」。 |
| 主题入口与版本 | [router.tsx](../src/router.tsx)、[vite.config.ts](../vite.config.ts)、[versionCheck.ts](../src/services/versionCheck.ts) | 主题使用 Hash 路由。构建把版本写入 `theme-version`，并将 MIT 许可写进 `assets/LICENSE.txt`。CI 为更新检查设置 `VITE_ORBIT_REPOSITORY`。 |

地图的箭头高度由 `drawDirection` 中的 `lift` 控制。v0.1.2 使用 `Math.min(angle * 0.17, 0.20)`。球面背面会遮挡弧线，检查裁切时要区分正常遮挡和画布边缘切断。

## 验证与发布

```sh
npm run typecheck
npm run lint
npm test
npm run build
git diff --check
```

改动首页时至少在本地模拟数据下检查宽屏、手机、浅色和深色模式。选择地图上的一个地区，确认下方节点和地区标签一起更新，再点清除筛选。调整弧线后检查初始视角和多个旋转角度，确认弧线和箭头留在画布内。涉及价格时同时检查人民币、外币、免费和缺汇率。

1. 在 `package.json` 和 `package-lock.json` 更新版本，并在 `CHANGELOG.md` 添加对应标题及说明。
2. 检查 `git status` 和 `git ls-files -ci --exclude-standard`，避免将环境配置、依赖、缓存或本地产物带入源码分支。
3. 推送 `main` 后，[Build theme](../.github/workflows/build-theme.yml) 运行类型检查、Lint、测试和构建，再将 `index.html` 与 `assets/` 追加到 `dist`。推送 `preview` 则发布到 `dist-preview`。同版本有不同产物时，正式发布会被阻止。
4. 在 Actions 确认构建成功。核对 `dist` 的产物提交、`index.html` 的 `theme-version`，以及该 HTML 引用的 JS 和 CSS 都来自同一提交。将 `tree/<产物提交 SHA>` 作为固定安装地址。

## 部署、回退和排障

- **部署**　把新版产物地址填进 CFSM 后台的「主题地址」。使用固定 SHA 时，每次升级都要更新后台地址。使用 `tree/dist` 时，CFSM Worker 的分支缓存可能让旧版暂时继续显示。
- **回退**　后台填回上个已验证的产物 SHA。正式发布保留 `dist` 历史，回退站点无需改写 Git 历史。v0.1.2 的回退点为 [v0.1.1 固定产物](https://github.com/guangchen017/CFSM-Theme-Orbit/tree/d4b52a6c4d025b87d87e59659a7857cf6d0f0f3a)。
- **空白或模块加载失败**　先确认后台地址指向产物提交。在浏览器 Network 看失败的 `/assets/…` 请求的 HTTP 状态和 Content-Type，并对照产物 HTML 的版本号和引用文件。
- **有球体、无方向弧线**　检查同源 `/cdn-cgi/trace` 是否可访问、是否返回可映射的 `loc`，并确认当前分组有可定位节点。提交排障信息时只记录状态码和必需字段，避免分享完整 Trace 响应。
- **节点卡显示汇率缺失**　核对 CFSM 返回的 `currency`、主题中的符号映射，以及汇率接口是否返回对应币种和 `CNY`。

## 交接基线

v0.1.2 这批改动已在本地模拟页面验证宽屏并排、窄屏上下布局、深色模式、地区筛选和清除筛选。降低弧线后检查了初始视角和四个旋转角度，画布边缘未截断可见弧线。实机侧应在替换主题地址后验证访客地区、箭头和资源加载。

维护时将真实站点的配置、凭据和个人数据留在本地。保留 [LICENSE](../LICENSE) 中的上游版权声明，发布包继续携带许可文本。
