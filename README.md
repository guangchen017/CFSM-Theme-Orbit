# CFSM Orbit

CFSM Orbit 是 [CF-Server-Monitor](https://github.com/huilang-me/CF-Server-Monitor) 的独立监控主题。首页把节点总览和可交互地球仪放在一起，支持按地区巡检节点，并以人民币查看节点费用。

![CFSM Orbit 首页，使用本地模拟数据](docs/preview.png)

## 功能

- **全球节点分布**　点阵地球仪按国家和地区聚合节点。拖动可查看不同区域，点击标记可筛选下方节点列表，和首页的地区标签联动。宽屏上地球仪与总览并排，手机上地球仪位于总览上方。
- **地区速率和访客方向**　标记旁显示在线节点汇总后的上下行速率。青绿脉冲表示上行，蓝色表示下行。站点的 Cloudflare Trace 能识别访客地区时，地球仪显示由节点地区指向该地区的弧线。地图使用地区代表点，弧线用于表达地理方向。实时连接断开时，脉冲暂停，标记提示会将读数标注为最近快照。
- **节点监控**　首页提供大卡、小卡、迷你卡和列表四种视图，支持按分组、地区筛选。节点详情包含资源和 Ping 历史，可用线路和时段取决于后端配置及访问权限。
- **人民币价格与资产统计**　节点卡保留原计费周期，外币折算加 `≈`，缺少可用汇率时显示「汇率缺失」。资产页汇总年化支出、月均费用和剩余价值。
- **主题设置**　快捷栏可切换浅色、深色及视图。主题设置支持调整首页、卡片、费用和延迟展示。访客的改动保存在当前浏览器，登录站长可将站点配置同步到 CFSM。界面支持简体中文、English 和 Español。

## 安装与更新

在 CFSM 后台的「主题地址」填入 Orbit 的产物地址：

<https://github.com/guangchen017/CFSM-Theme-Orbit/tree/dist>

`dist` 指向最近一次发布。希望锁定版本时，从 [GitHub Releases](https://github.com/guangchen017/CFSM-Theme-Orbit/releases) 复制对应版本的固定产物地址。升级或回退时，在后台换成目标版本的固定地址并刷新页面。可从页面源码的 `theme-version` 确认正在加载的版本。

## 本地预览

使用 Node.js 22，在仓库根目录运行：

```sh
npm ci
npm run dev
```

打开 [模拟数据预览](http://localhost:5173/?mock=1&lang=zh)。若 Vite 提示了其他端口，以终端输出为准。连接真实后端时按 [.env.example](.env.example) 设置 `API_BASE`，并在 CFSM 一侧允许开发环境的跨域访问。

## 开发和维护

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

`npm run build` 生成 CFSM 可安装的 `dist/index.html` 和 `dist/assets/`。推送 `main` 后由 GitHub Actions 发布产物。关键代码、数据口径、发布流程和排障步骤见 [维护与交接](docs/MAINTENANCE.md)，版本变更见 [更新日志](CHANGELOG.md)。

## 来源与许可

Orbit 由 [guangchen017](https://github.com/guangchen017) 开发和维护。Orbit 原创部分 © 2026 guangchen017，沿用的 LuminaPlus 代码保留原作者的版权声明。

项目基于 [CFSM-Theme-LuminaPlus](https://github.com/volcano-1025/CFSM-Theme-LuminaPlus)，后者移植自 [Komari-Theme-LuminaPlus](https://github.com/shanyang242/Komari-Theme-LuminaPlus)。地球底图和地区代表点使用 [Natural Earth](https://www.naturalearthdata.com/) 公共领域数据。主题遵循 [MIT 许可证](LICENSE)，版权声明随源码和构建产物分发。
