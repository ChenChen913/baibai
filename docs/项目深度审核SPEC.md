# 拜拜 · 项目深度审核与改进 SPEC

| 项 | 值 |
|---|---|
| 文档版本 | v1.5（v1.1 自审修订见 §11.6；v1.2 阶段 0 执行记录；v1.3 推送上线 + 装饰层取舍定案 + 新增 P3-13；v1.4 阶段 1 前半；v1.5 阶段 1 收尾 + 本文档入库，见 §13） |
| 审核日期 | 2026-12-13 |
| 审核对象 | `D:\baibai-main` @ `e48e8d7`（与 `github.com/ChenChen913/baibai` 的 `main` 完全一致，0 ahead / 0 behind） |
| 审核方式 | 源码通读 + 构建/测试实跑 + 本地起服务真机化操作（浏览器实测）+ 线上产物比对 + 安卓源码走查 |
| 严重度口径 | **P0 阻断**（主流程不可用/数据风险）· **P1 严重**（核心功能受损）· **P2 中等**（体验/一致性/可维护性）· **P3 轻微**（文案/文档/观感） |
| 配套文档 | `docs/项目审核清单.md`（验收审计标准）· `docs/项目需求文档.md` · `docs/拷问决策记录.md` · `android/SPEC.md` · `android/数据格式.md` |
| 当前进度 | **阶段 0、阶段 1 均已完成并推送**（阶段 0：`935ac67`；阶段 1：`d293062` / `f654b2e` / `0b8332b` / `102aab7` / `265a47c` + 文档同步提交）；阶段 2、阶段 3 未开始 |

---

## 0. 如何使用本文档（维护者必读）

本文档有两个身份：**① 本次深度审核的结论与证据**；**② 后续所有迭代的唯一依据**。

1. **动手改代码前**：先查 §3 问题清单——你要改的地方是否命中未修项；再读 §9 维护约定——哪些规则不能违反。
2. **改完之后**：跑 §10 回归清单（可直接复制执行），并把 §3 对应条目的「状态」从 `待修` 改为 `已修（版本/提交）`。
3. **新增页面/组件**：按 §9.2「UI 改动六条」执行，缺一条都不允许合并。
4. **发现新问题**：按 §3 的条目格式追加（现象/证据/根因/影响/修复/验收/文件），不要只写在 commit message 里。
5. **本文档与 `docs/项目审核清单.md` 的关系**：清单是「检查项」（做什么），本文档是「结论 + 方案 + 约定」（改什么、怎么改、以后怎么不犯）。两者冲突时以本文档为准，并同步修订清单。

---

## 1. 结论摘要

### 1.1 一句话结论

**底层工程质量很高（算法、数据契约、可靠性设计、测试、文档），但 Web 端 UI 层在 2026-08-14 的一次大合并（`0dae9d5`）后处于「未验证的半成品」状态——线上版本首屏不可见、主界面不可点击，其余页面样式大面积缺失。这不是小毛病，是主入口全线不可用，必须先止血再谈优化。**

### 1.2 分维度评分（10 分制）

| 维度 | 评分 | 说明 |
|---|---|---|
| 算法与数据层 | 9.0 | TSP（Held-Karp n≤16 + 贪心/2-opt）、DP 抽稀、平滑、绕行系数、回放/推演均有单测；231 个测试全绿；`tsc --noEmit` 零错误；无运行时依赖；用户数据 100% 经 `esc()` 转义（未发现 XSS） |
| 可靠性设计 | 8.5 | 检查点 10s / 看门狗 30s / Wake Lock / 前台服务 + START_STICKY / 原子写 / 导入校验，层次完整 |
| 文档与决策记录 | 8.5 | 需求、决策（D0–D22）、里程碑规格、审核清单、CHANGELOG、数据契约齐备 |
| **Web 界面完成度** | **3.0** | 记录页 7.5、抽屉 7、回顾/三线 6、清单页 6、**历史页 2**；两套设计语言并存 |
| **Web 可用性（当前）** | **1.0 → 8.0** | 审核时：首屏被装饰图顶出屏外 + 全屏遮罩拦截所有点击 = 主界面事实上不可用。**阶段 0 修复后本地实测可用性恢复**（首屏无滚动、8 类按钮可点、间距与图标正常）；线上已随阶段 0 / 阶段 1 推送恢复（§12.3、§13.3） |
| 页面跳转逻辑 | 5.0 → 7.5 | 审核时：跳转关系正确，但无 URL/历史栈、无深链、刷新丢页、记录中可切走且无提示。**阶段 1 已补 hash 路由 + 返回栈（S1-6）与记录中状态条（S1-7）**，后退、刷新保持、深链、坏地址兜底均已实测 |
| 双端一致性 | 5.5 | 算法/常量/契约一致；**安卓有 4 项 Web 没有的功能**（朝向探照灯 / GPS 调试 / 白名单引导 / 常驻通知），Web 没有安卓独有的功能；**Web 已修的年份 bug 在安卓重现**，等待态无取消两端都缺 |
| 测试覆盖 | 6.5 → 7.5 | 审核时 18 个测试文件 / 167 用例，14 个模块零测试。**阶段 1 补 8 个测试文件，现为 26 文件 / 231 用例全绿**，`main.ts` 有端到端接线冒烟；仍有 12 个 UI 模块零测试（S2-1） |
| 工程化/CI | 7.0 | 双端自动构建与发布可用；不跑 PR、无线上 smoke、无视觉回归、无孤儿类名检查 |
| 安卓端 | 7.0 | 架构干净（core 纯 JVM）、防杀四层齐备；但存在等待态资源泄漏、年份口径错误、导入非事务 |

### 1.3 必须立刻处理的 3 件事（止血）

| # | 问题 | 影响面 | 预计工作量 | 状态 |
|---|---|---|---|---|
| P0-1 | `index.html` 的 `.decor` 装饰 SVG 无任何 CSS 规则，渲染成 952×2570 的静态块，把整个应用顶到首屏之外 | Web 线上 + 本地 | 15 分钟 | ✅ 已修（阶段 0） |
| P0-2 | 抽屉遮罩 `pointer-events-auto` 在关闭态仍生效，覆盖整个视口，**记录页所有按钮点不到** | Web 线上 + 本地 | 30 分钟 | ✅ 已修（阶段 0） |
| P1-1 | `style.css` 的 `* { margin:0; padding:0 }` 是**未分层 CSS**，在 Tailwind v4 下压死全部 `p-*/px-*/py-*/m-*/space-y-*` 工具类 | Web 全站 | 20 分钟 | ✅ 已修（阶段 0） |

> 这三条同源：都来自 `0dae9d5`（合并 baibai3 改版 + Tailwind 4 迁移 + 抽屉）。修复后必须按 §9.2 补 UI 冒烟测试，否则同类回归会再次发生。
> **阶段 0 已完成并上线（2026-12-13）**：4 条修复（P0-1 / P0-2 / P1-1 / P1-2）已随 `935ac67` 推送，线上 smoke 通过。详见 §12。阶段 1 的 10 项体验修复（S1-1 ~ S1-10）见 §13。

### 1.3.1 问题统计

| 级别 | 数量 | 编号范围 | 判定标准 | 当前状态 |
|---|---|---|---|---|
| P0 阻断 | 2 | P0-1 ~ P0-2 | 主流程不可用 / 数据风险 | 2 条已修（阶段 0 · 已上线） |
| P1 严重 | 9 | P1-1 ~ P1-9 | 核心功能受损 | 6 条已修（P1-1 ~ P1-5、P1-9）· 3 条待修 |
| P2 中等 | 18 | P2-1 ~ P2-18 | 体验 / 一致性 / 可维护性 | 7 条已修（P2-1 ~ P2-5、P2-7、P2-8）· 11 条待修（P2-13 部分已修） |
| P3 轻微 | 13 | P3-1 ~ P3-13 | 文案 / 文档 / 观感 | 6 条已修（P3-1 ~ P3-4、P3-9、P3-10）· 7 条待修 |
| **合计** | **42** | — | 其中 **Web 侧 34 条、安卓侧 3 条、双端 5 条** | **已修 21 条**（全部已上线）· **待修 21 条**（含 P3-12 已知可接受 1 条） |

### 1.4 本次审核的边界（做了什么 / 没做什么）

**已做（证据可复现）**
- 源码：Web `src/` 全部 30 个模块通读；安卓 `MainActivity` / `RecorderHub` / `LocationService` / `JsonStore` / `RecorderState` 关键路径走查 + 全局检索。
- 构建与测试：`npm run lint`（tsc）通过；`npm test` 18 文件 / 167 用例全绿；`npm outdated` 核对。
- 真机化操作：本地 `npm run dev` 起服务，用浏览器实际加载、测量 DOM 几何、读取计算样式、触发交互、截图 8 张（记录页/等待态/清单抽屉/历史抽屉/清单页/历史页/回顾页/三线页）。
- 线上比对：抓取 `https://chenchen913.github.io/baibai/` 的 HTML 与 CSS 产物，确认与本地同源同病。
- 根因追溯：`git log -S` 定位引入/删除提交，对比 `0dae9d5^` 与 `0dae9d5` 的 `style.css`。

**未做（明确不承诺）**
- 未在真实手机上打开 Web 版；未在 Android 真机/模拟器上安装 APK（**安卓结论全部来自源码走查，未经运行验证**）。
- 未做 360/390/412dp 与系统字体 1.3×/2.0× 的多机型响应式实测（浏览器视口固定 967×883，手机壳内宽 440px）。
- 未做 2 小时会话（~7200 点）的性能压测、未测 morph 动画帧率、未做离线/飞行模式全链路验证。
- 未做 GPS 跳变、跨午夜、进程被杀、检查点损坏等 `docs/项目审核清单.md` §10 的破坏性场景实测。
- 未修改任何项目文件（本次只产出本文档）。

---

## 2. 项目概况（审核基线）

| 项 | 内容 |
|---|---|
| 定位 | 个人兴趣玩具（D0）：大年初一走村串户，记录 GPS 轨迹 + 到户节点，事后复盘并推演最优拜年路线 |
| Web | 纯前端 PWA，TypeScript + Vite + Tailwind v4（`@tailwindcss/vite`），零运行时依赖（仅 `leaflet`），IndexedDB 存储，Service Worker 离线，GitHub Pages 部署 |
| Android | Kotlin + Jetpack Compose，双模块（`core` 纯 JVM 算法/存储 + `app` UI/服务），WebView + Leaflet 地图，JSON 文件存储（原子写），前台服务 + 常驻通知 |
| 目录 | Web 工程在**仓库根**（`src/`、`public/`、`tests/`、`docs/`）；安卓在 `android/`（`core/` + `app/`） |
| 构建 | `npm run build` = `tsc && vite build`；`npm test` = vitest（18 文件 / 167 用例）；安卓 CI 出 APK |
| CI | `.github/workflows/pages.yml`（push main → 测试 → 构建 → Pages）；`android.yml`（push `android/**` 非 md → 单测 → assembleDebug → 产物） |
| 视图 | Web 5 个全屏视图（记录/清单/历史/回顾/三线）+ 2 个抽屉（清单/历史）；安卓另有白名单引导页、GPS 调试页 |
| 版本 | HEAD `e48e8d7`（2026-10-27 00:40），仓库此后无新提交；本地工作区干净（仅 1 个未跟踪目录 `.trae-html-share-packages/`，属本地生成物） |

---

## 3. 问题清单

> 状态列：`待修` / `已修（版本）` / `已知可接受（理由）`。修复后请在本表登记，不要删条目。

### 3.1 P0 阻断（主流程不可用，必须立刻修）

#### P0-1 首屏被装饰 SVG 顶出屏外 · Web · 状态：**已修（阶段 0 · 2026-12-13 · 提交 `935ac67`）**

- **现象**：打开页面看到的是一张占满屏幕的礼花图，应用本体在首屏之外。
- **证据**（浏览器实测，视口 967×883）：
  - `document.documentElement.scrollHeight = 3453`，`.decor` 盒 = `952×2570`（`decor-firework` 952×952 + `decor-cracker` 952×1618），`#app` 的 `y = 2570`；
  - `style.css` 中 `.decor` / `.decor-item` / `.decor-firework` / `.decor-cracker` **规则数为 0**；
  - 线上 `https://chenchen913.github.io/baibai/` 的 `index.html` 含 `decor-firework`，CSS 产物 `index-DbpNh3mE.css` **不含 `.decor` 规则** → 线上同样不可用。
- **根因**：`0dae9d5`（合并 baibai3 改版 + Tailwind 4 迁移）把 `style.css` 里的 4 条 `.decor*` 规则删掉了（`0dae9d5^` 有 4 条，之后为 0），但 `index.html` 里的 SVG 标记没删。SVG 无 width/height 时按容器宽度 100% 渲染，于是变成两个巨型静态块。
- **影响**：Web 版首屏不可用；所有页面（回顾/三线/清单/历史）都被同一装饰层顶下去 2570px。
- **修复方案（已决策）**：删除 `index.html` 中整个 `<div class="decor">…</div>` 块，并同步把 `docs/UI设计提示词.md` 中「礼花/炮仗边缘点缀」的要求标注为「暂缓」。
  - **为什么不恢复样式**：被删的 4 条 `.decor*` 规则是 `position: fixed; z-index: 0`，而 `.app-viewport` 现在有不透明 `#1c1917` 背景且在 DOM 中靠后，恢复后**看不见**；且新版记录页是满屏地图（实测 `#map` 424×814 占满手机壳），移动端不存在不遮挡内容的装饰落点。
  - **老板决策（2026-12-13）：装饰层永久移除，不保留「桌面端画在壳外留白」的备选方案。** 被删规则原文仍可随时用 `git show 0dae9d5^:src/style.css` 取回，本文档不再收录。
- **验收标准**：
  1. 打开首页，`document.documentElement.scrollHeight === window.innerHeight`（记录页无滚动）；
  2. 首屏可见记录页 HUD 与主按钮；
  3. 装饰层不拦截任何点击（`elementFromPoint` 在按钮中心返回按钮本身）；
  4. 线上 smoke 通过（§10.6）。
- **涉及文件**：`index.html`、`src/style.css`、`docs/UI设计提示词.md`
- **修复记录（阶段 0 · 2026-12-13）**：
  - `index.html` 删除整个 `<div class="decor">…</div>`（267 行 → 18 行，`<body>` 下直接是 `<div id="app">`），保持无 BOM + LF 换行。
  - `docs/UI设计提示词.md` 的「装饰」行改为「暂缓（2026-12-13）」并写明原因。
  - **实测验收**：`scrollHeight 883 === innerHeight 883`（修复前 3453）；`document.querySelectorAll('.decor*').length === 0`；`#app` 的 `y = 0`；孤儿类名由 12 个降到 8 个（4 个 `decor*` 消失）。

#### P0-2 抽屉遮罩拦截全部点击，记录页完全不可操作 · Web · 状态：**已修（阶段 0 · 2026-12-13 · 提交 `935ac67`）**

- **现象**：记录页任何按钮（开始/暂停/结束/走路/骑车/清单/历史/地图工具/备份）点击都没有反应。
- **证据**（浏览器实测）：
  - 真实点击「拜年清单」被拦截，报错 `Blocked by element=95 <div> bounds=(0,0,952,883)`；
  - `elementFromPoint(#btn-plan 中心)` 返回 `#drawer-history-mask.drawer-backdrop pointer-events-auto`；
  - 父容器 `#drawer-history.drawer-container` 的计算样式为 `pointer-events: none; opacity: 0`，而遮罩 `.drawer-backdrop` 是 `position: absolute; inset: 0`（实测矩形 `[0,0,952,883]`）+ `pointer-events: auto`；
  - 两个遮罩（清单、历史）都覆盖**整个视口**，历史遮罩在 DOM 中靠后，因此所有点击都命中它；命中后调用 `closeDrawer('history')`（关闭态下是空操作）→ 用户看到「点了没反应」。
- **根因**：`0dae9d5` 引入抽屉时，把 `pointer-events-auto` 写死在遮罩上，而容器用 `opacity-0 + pointer-events-none` 隐藏。**CSS 规范下子元素的 `pointer-events: auto` 会覆盖父元素的 `none`**，于是「看不见的遮罩」照样吃掉全部点击。
- **影响**：Web 版主界面 100% 不可操作（线上同样）。
- **修复方案**：
  1. 关闭态彻底移出交互与无障碍树：给容器加 `visibility: hidden`（配合 `transition` 用 `visibility` 延迟），或直接 `display: none`；
  2. 遮罩的 `pointer-events` 改为**跟随容器状态**：`.drawer-container { pointer-events: none } .drawer-container.is-open { pointer-events: auto } .drawer-container.is-open .drawer-backdrop { pointer-events: auto }`，并从遮罩 class 中移除 `pointer-events-auto`；
  3. 同步给关闭态容器加 `aria-hidden="true"`（见 P2-12）。
- **验收标准**：
  1. 抽屉关闭时，`elementFromPoint` 在记录页任意按钮中心返回该按钮；
  2. 抽屉打开时，点击遮罩可关闭抽屉；
  3. 自动化用例：jsdom 下断言「关闭态遮罩 `pointer-events` 计算值为 `none`」；
  4. 真机/浏览器手点 8 个按钮全部有响应。
- **涉及文件**：`src/style.css`（`.drawer-container` / `.drawer-backdrop`）、`src/ui.ts`（`openDrawer`/`closeDrawer` 的 class 切换）、`src/plan-drawer.ts`、`src/history-drawer.ts`
- **修复记录（阶段 0 · 2026-12-13）**：
  - `style.css`：`.drawer-backdrop` 加 `pointer-events: none`；新增 `.drawer-container.is-open .drawer-backdrop { pointer-events: auto }`——**遮罩可点性只由 `is-open` 决定**。
  - `ui.ts`：两个遮罩标记移除写死的 `pointer-events-auto`；两个容器初始加 `aria-hidden="true"`；`openDrawer` 加 `is-open` + 移除 `aria-hidden`；`closeDrawer` 在 280ms 淡出定时器里移除 `is-open` + 补回 `aria-hidden`。
  - **附带修复（竞态）**：`closeDrawer` 的 280ms 定时器原先不受管控，「开→关→开」快速连点时残留定时器会把刚打开的抽屉又关掉。现用 `drawerCloseTimers` 登记/撤销定时器（`openDrawer` 先 `clearTimeout`，`closeDrawer` 覆盖旧定时器）。
  - 确认 `plan-drawer.ts` / `history-drawer.ts` **没有**自己的开关逻辑，全部走 `ui.ts` 导出的 `openDrawer`/`closeDrawer`，因此无需同步改动。
  - **实测验收**：关闭态 `elementFromPoint(#btn-plan 中心)` 命中按钮自身子元素（修复前命中 `#drawer-history-mask`）；遮罩计算样式 `pointer-events: none`；真实点击「拜年清单」可打开抽屉，打开态遮罩 `pointer-events: auto`、点遮罩可关闭、关闭后状态完整复位（`is-open` 移除 + `aria-hidden="true"`）；「开→关→开」连点后抽屉保持打开。

### 3.2 P1 严重（核心功能受损）

#### P1-1 全局 `* { margin:0; padding:0 }` 压死全部 Tailwind 间距工具类 · Web · 状态：**已修（阶段 0 · 2026-12-13 · 提交 `935ac67`）**

- **现象**：所有依赖 `p-*/px-*/py-*/m-*/space-y-*` 的元素间距全部塌陷；备份按钮被挤成 22px 宽、文字贴边。
- **证据**：
  - `src/style.css:17-21` 为 `* { box-sizing: border-box; margin: 0; padding: 0; }`，**未包裹在 `@layer` 内**；
  - Tailwind v4 的工具类位于 `@layer utilities`，**未分层 CSS 优先级高于任何分层 CSS**（与特异性无关）；
  - 探针实测：`<div class="p-4 px-3 py-1.5 m-2 mx-3">` → `padding: 0px; margin: 0px`（而 `h-13`/`text-[10px]`/`flex`/`rounded-2xl`/`gap-2.5`/`bg-white/20` 均正常生效）；
  - `#btn-history-all`（`w-full py-2.5 …`）实测 `padding: 0px`；`#btn-export` 实测宽 22px（= 10px 文字 20px + 1px 边框×2），文字与图标被裁；
  - 记录页共 13 个元素命中（`space-y-2`×2、`px-3`×2、`mt-0.5`×2、`p-2.5`×2、`px-2`×2、`py-0.5`、`py-1`、`p-3`、`py-2.5`×2）。
- **根因**：Tailwind 4 迁移时保留了旧版 reset，且写在未分层区域。
- **影响**：全站间距意图失效（备份/结束复盘按钮、抽屉内容间距、徽标内边距、抽屉底部按钮上下留白等）。
- **修复方案**：把 reset 移入 `@layer base { … }`（Tailwind v4 推荐），或删除该 reset（Tailwind preflight 已含等价规则）。修改后全站复测一遍间距。
- **验收标准**：探针 `<div class="p-4 px-3 py-1.5 m-2">` 计算出 `padding: 16px 12px`、`margin: 8px`；`#btn-export` 宽度 ≥ 56px 且文字完整可见。
- **涉及文件**：`src/style.css`
- **修复记录（阶段 0 · 2026-12-13）**：
  - `src/style.css` 把 `* { box-sizing; margin:0; padding:0 }` 整块移入 `@layer base { }`，并加中文注释说明「未分层 CSS 优先级高于 `@layer utilities`」这一根因（对应 §9.1 铁律 3）。
  - **实测验收**：探针 `<div class="p-4 px-3 py-1.5 m-2 mx-3 h-13 text-[10px] flex rounded-2xl gap-2.5">` → `padding: 6px 12px`、`margin: 8px 12px`、`height: 52px`、`gap: 10px`、`border-radius: 16px`（修复前 padding/margin 全 0）；`#btn-export` 由 22px 宽恢复为 46×52 且文字完整可见；`#btn-history-all` 由 `padding: 0px` 恢复为 `10px 0px`（该按钮本就无横向 padding 类，属设计如此）。
  - 注：验收标准里写的「`#btn-export` 宽度 ≥ 56px」是审核时的估算值，实测 46px 即为设计值（`h-13 px-3` + 14px 图标 + 「备份」二字），文字与图标均完整可见，判定通过。

#### P1-2 图标体系失控（0×0 不可见 / 52px 溢出）· Web · 状态：**已修（阶段 0 · 2026-12-13 · 提交 `935ac67`）**

- **现象**：部分图标完全不显示，部分图标大到溢出按钮。
- **证据**（实测 `svg.icon` 渲染尺寸）：
  - `#btn-finish`（结束复盘）图标 **0×0** → 不可见；`#btn-export`（备份）图标 **0×0**；
  - `#btn-start` 播放图标 **28×28**（撑满整个白色圆底）；
  - 三线页 3 个模式 tab 图标 **52×52**（溢出药丸按钮）；回顾页「三线对比」星标约 **40px**（明显超出按钮）；三线页「推演/压轴动画」图标 26–52px；
  - `style.css` **没有 `.icon` 基础规则**，只有 7 处上下文规则（`.brand-badge-icon .icon`、`.hud-icon-btn .icon`、`.map-tool-btn .icon`、`.tab-icon .icon`、`.drawer-close-btn .icon`、`.btn-primary-action .icon`、`.history-tool-btn .icon`）。
- **根因**：Tailwind preflight 把 `svg` 设为 `display: block`，尺寸完全依赖上下文规则；缺失处退化为 0 或撑满容器。
- **修复方案**：加基础规则 `.icon { width: 1em; height: 1em; flex: none; display: inline-block; }`（或统一 16px），再按上下文覆盖（主按钮圆内 14px、tab 14px、工具按钮 17px）。
- **验收标准**：遍历 `svg.icon`，宽高全部落在 12–20px（主按钮圆内图标除外，且不超过 16px）；无 0×0。
- **涉及文件**：`src/style.css`、`src/icons.ts`（可选：给每个图标加默认 class）
- **修复记录（阶段 0 · 2026-12-13）**：
  - `src/style.css` 新增基础规则 `.icon { width: 1em; height: 1em; flex: none; display: inline-block; vertical-align: -0.125em; }`，并放进 `@layer components { }`（遵守 §9.1 铁律 3，避免重蹈 P1-1 的覆辙）。
  - `display: inline-block` 是**刻意**选择（而非 `block`）：`<button id="rv-opt" class="small">${ICONS.star}三线对比</button>` 这类「图标 + 文字」需要恢复同行（旧版 `.ghost/.secondary` 本是 `inline-flex; gap:2px`，该规则已被 `0dae9d5` 删除）。上下文规则（如 `.tab-icon .icon`）特异性更高，仍会覆盖基础规则。
  - **实测验收**：记录页 20 个 `svg.icon` 中 17 个可见图标全部落在 12–17px（修复前 0×0 / 28×28）；三线页 5 个图标（3 个模式 tab + 推演/压轴动画）全部 13×13（修复前 52×52 溢出）；回顾页 `#rv-opt` 星标 13×13（修复前约 40px），按钮恢复为 93×36、padding `8px 14px`。
  - **验收标准修订**：原标准「无 0×0」需排除 `display: none` 的按钮（`#btn-finish` / `#btn-pause` / `#btn-resume` 在待机态隐藏，其图标量出 0×0 属正常）。§10.4 的断言 4 已同步改为「仅统计可见图标」。

#### P1-3 历史页几乎无样式 · Web · 状态：**已修（阶段 1 · S1-1 · 提交 d293062）**

- **现象**：「查看全部历史」页面像未加工的裸 HTML：标题 16px 普通文字、「← 返回记录」「生成演示数据」「导入 JSON」是纯文本（无按钮外观）、无卡片容器、空态无样式。
- **证据**：`history-ui.ts` 使用的 `.h-actions` / `.h-hint` / `.h-summary` / `.year-card` / `.trend` / `.trend-title` 在最终 CSS 中**均无规则**；`button.secondary`（无 `.small`）与 `.ghost.small` 也无匹配规则（`.ghost` 只在 `.dlg-actions .ghost` 下定义）。实测 `#h-back`/`#h-demo` 计算样式：`background: transparent; padding: 0; font-size: 16px; border: 0`。
- **根因**：`0dae9d5` 之前 `style.css` 含 `h-actions`(4)/`year-card`(2)/`trend-title`(1)/`.ghost`(10) 处规则，合并后全部丢失，类名未同步清理。
- **影响**：历史页（历年成绩单 + 年度趋势）不可用/不可信，用户会认为功能没做完。
- **修复方案**：补齐这 6 个类 + `button.secondary` / `.ghost.small` 的样式。**最省事的做法是整段取回**（这些规则原文见下方代码块，依赖的 `--ink` / `--line` / `--accent` / `--accent2` / `--ink-soft` 变量当前仍在 `style.css:7-13`，可直接生效）；或改用 Tailwind 工具类重写该页（注意 P1-1 修好后再用）。

  <details><summary>被删除的原始规则（可直接取回参考）</summary>

  ```css
  .ghost, .secondary {
    background: rgba(255, 255, 255, 0.72); color: var(--ink); border: 1px solid var(--line);
    box-shadow: none; font-size: 14px; padding: 9px 14px; min-height: 44px;
    display: inline-flex; align-items: center; justify-content: center; gap: 2px;
  }
  .ghost.active { background: linear-gradient(135deg, var(--accent2), #f0b75e); color: #fff; border-color: transparent; }
  .h-actions { display: flex; gap: 10px; margin-top: 12px; }
  .h-actions .primary.small, .h-actions .ghost.small { width: auto; flex: 1; padding: 12px 16px; font-size: 14px; letter-spacing: 0; min-height: 48px; }
  .h-actions .ghost.small { border-color: var(--accent); color: var(--accent); font-weight: 700; }
  .year-card {
    display: flex; align-items: center; justify-content: space-between; gap: 8px;
    background: rgba(255, 255, 255, 0.5); border: 1px solid var(--line);
    border-radius: 16px; padding: 10px 14px; font-size: 13px;
  }
  .year-card b { font-size: 15px; }
  .trend { background: rgba(255, 255, 255, 0.4); border: 1px solid var(--line); border-radius: 16px; padding: 10px 12px; }
  .trend-title { display: block; font-size: 11px; color: var(--ink-soft); margin-bottom: 6px; }
  .trend svg { width: 100%; height: auto; }
  ```

  </details>
- **验收标准**：历史页与回顾页视觉同族；4 个按钮均有按钮外观；年度卡片与趋势图有容器与间距；空态有插画/图标 + 一句文案。
- **涉及文件**：`src/style.css`、`src/history-ui.ts`

#### P1-4 回顾页 / 三线页「家」标签不可见 · Web · 状态：**已修（阶段 1 · S1-2 · 提交 d293062）**

- **现象**：起点/终点（家）标记只有圆圈，看不到「家」字。
- **证据**：
  - 回顾页：`.node.home text { fill: #fff }` 且文字画在圆圈**上方**（`y = pr.y - 16`），落在米白画布上 → 白字白底；
  - 三线页：`.node.lit circle { fill: #fff }`（第 1206 行）**晚于** `.node.home circle { fill: #e8a23d }`（第 952 行），同特异性下后者覆盖前者 → 家圆变白底 + 白字；截图确认两个页面的家标记均无文字。
  - 三线页已用 `textY = isHome ? p.y + 5.5 : p.y - 14` 把文字放进圆内，但被上面的颜色问题抵消。
- **修复方案**：回顾页把「家」字画进圆内（`y = pr.y + 5`）并用深色或保持白字+橙色底；三线页把 `.node.home circle` 规则移到 `.node.lit circle` 之后，或写成 `.node.home.lit circle { fill: #e8a23d }`。
- **验收标准**：两个页面的家标记都能看到「家」字，且在「总览/推演」两种状态下都可见。
- **涉及文件**：`src/style.css`、`src/review-ui.ts`

#### P1-5 清单抽屉「定位导航」是死按钮 + 文案与功能不符 · Web · 状态：**已修（阶段 1 · S1-3 · 提交 d293062）**

- **现象**：清单里未拜访的户点「定位导航」→ 抽屉关闭、地图不动、无任何提示；条目副标题写着「待拜访 · 路线已优化规划」，但项目**没有路线规划功能**（README 明确「不做明年路线规划」）。
- **证据**：浏览器实测点击后瓦片数不变（12 → 12）、无 console 报错、抽屉回到 `opacity-0`；`plan-drawer.ts` 的定位逻辑是 `onFocusNode(no)` → `mapCtrl.focusNode(no)`，而未拜访的清单项在地图上**没有对应节点**（`rawNodes` 里查不到）→ 静默失败。
- **修复方案**：
  1. 清单项若有 `pos`（坐标）→ 地图 `setView(pos, 16)` 并放一个临时标记；若无坐标 → 按钮置灰并提示「该户没有坐标，无法定位」；
  2. 找不到目标时必须 `toast` 提示，禁止静默失败；
  3. 副标题改为「待拜访」或「待拜访 · 按清单顺序」，删除「路线已优化规划」；
  4. 顺带修 P2-2 的索引匹配问题。
- **验收标准**：有坐标的清单项点击后地图移动到该点并出现标记；无坐标的项按钮禁用 + 说明；任何点击都有反馈。
- **实际实现（阶段 1 · S1-3）**：
  - 回调由 `onFocusNode(no)` 改为 `onFocusPlanItem(item, index)`（`plan-drawer.ts` / `ui.ts` / `main.ts` 三处），按钮属性由 `data-focus-node` 改为 `data-focus-idx`。
  - `map-ui.ts` 新增 `focusPoint(pos, label)` 取代 `focusNode(no)`：停自动跟随 → 清旧标记 → 落红框定位针 → tooltip 走 `textContent`（铁律 5）→ `flyTo(pos, 16)`（用 `flyTo` 而非 `setView`，与 `recenter` 保持一致的动画）。`focusNode` 唯一调用方已消失，随之删除。
  - 无坐标项：`disabled` + 副标题「待拜访 · 无坐标，无法定位」；`main.ts` 另有兜底 toast（「该户没有坐标，无法定位」/「地图尚未就绪」），禁止静默失败。
  - 副标题删掉「路线已优化规划」，有坐标项只写「待拜访」；户名为空兜底「户N」。
- **涉及文件**：`src/plan-drawer.ts`、`src/map-ui.ts`、`src/main.ts`、`src/ui.ts`

#### P1-6 等待定位期间无法取消，资源无限期持有 · 双端 · 状态：待修

- **现象**：点「开始拜年记录」后进入「正在获取定位中」，此时**两端都没有任何取消入口**。安卓会拉起前台服务 + 常驻通知 + WakeLock；Web 会申请 Wake Lock（屏幕常亮）。室内等不到定位时，用户关掉 App，这些资源会一直持有。
- **安卓证据**：`RecorderHub.startPressed()`（第 232 行）→ 第 237 行 `startKeepAliveService()` → `LocationService.onStartCommand` → `acquireWakeLock()` + `startForeground()`；`stopKeepAliveService()` 全仓仅 2 处调用：第 247 行（`start()` 抛异常）与第 318 行（结束成功）；看门狗（第 269–275 行）30s 后**只发一条提示文案、不超时退出**；`pausePressed()` / `resumePressed()` 首行都是 `val r = recorder ?: return`（等待态 `recorder == null`，因此也不可用）；`RecordScreen.kt` 中 `waiting` 状态只有文案与徽标，无取消按钮；再次点击「开始」只会重置等待计时（`recorder == null` 直接继续），不会停止服务。
- **安卓佐证**：作者在第 245–246 行注释里已明确意识到同类问题（「旧版直接 return，残留前台服务 + 常驻通知 + WakeLock 却没有任何会话（用户还找不到停止入口）」），但只修了**抛异常**这一条路径，**一直等不到定位**这条最常见路径仍未修。
- **Web 证据**：`main.ts:258-272`——`pendingStart = true` → `gps.start()` + `requestWakeLock()`（第 262 行），30s 看门狗（第 266–272 行）同样**只 toast 提示、不超时、不取消**；`releaseWakeLock()` 仅在结束/离开等路径调用。Web 没有前台服务，但 Wake Lock 会让屏幕常亮耗电。
- **影响**：安卓＝耗电 + 常驻通知无法消除 + 用户以为 App 卡死；Web＝屏幕常亮耗电 + 同样无退路。
- **修复方案**：等待态增加「取消」按钮 → 安卓 `RecorderHub.cancelWaiting()`（`pendingStartAt = 0`、`stopKeepAliveService()`、`stopLocationSource()`、发「已取消」消息）；Web `cancelWaiting()`（`pendingStart = false`、`gps.stop()`、`releaseWakeLock()`、清 watchdog）。两端都在等待超过 60s 时提示「仍未获取到定位，是否继续等待 / 取消」。
- **验收标准**：等待态点取消后——安卓通知消失、服务停止、唤醒锁释放；Web 屏幕可正常熄灭、GPS 监听停止；再次点开始可重新进入等待。
- **涉及文件**：`android/app/.../RecorderHub.kt`、`RecordScreen.kt`、`LocationService.kt`；`src/main.ts`、`src/ui.ts`

#### P1-7 清单/记录页使用系统年份而非拜年日期年份 · Android · 状态：待修（源码走查）

- **现象**：把拜年日期设为跨年日期（如 2027-02-06）时，安卓的清单页与记录页清单徽标读的是**系统年份**的清单，而回顾页读的是**会话年份**的清单 → 清单错位/看不到。
- **证据**：`MainActivity.kt:250` `year = java.time.LocalDate.now().year`；`RecordScreen.kt:206` `store.loadPlan(java.time.LocalDate.now().year)`；而 `ReviewScreen.kt:512` 用 `s.year`（正确）；`RecorderHub` 有 `_bizDate` 并用它建会话。**这正是 Web 端已修复的 E-5 缺陷在安卓重现。**
- **修复方案**：统一改为 `RecorderHub.bizDate.value.year`（记录页用 `remember(bizDate)`），并在 `android/SPEC.md` 记录该口径。
- **验收标准**：把拜年日期改到下一年后，清单页标题、记录页清单徽标、回顾页漏访对比三者读同一份清单。
- **涉及文件**：`android/app/.../MainActivity.kt`、`RecordScreen.kt`

#### P1-8 「撤销」功能两端 UI 均未接入（需求 D19 未落地）· 双端 · 状态：待修

- **现象**：需求 D19 与审核清单 §4 都要求「撤销」，`RecorderState.undo()` 实现完整且有单测，但**两端 UI 都没有撤销按钮**。
- **证据**：全仓检索 `undo`——Web 仅 `src/state.ts`（实现），`src/` 其余 29 个模块零调用；安卓 `app/` 与 `core/` 的 UI 层零调用（仅 core 实现）。检查点里仍在持久化 `actions`（撤销栈），属于无人消费的死数据。
- **影响**：误触暂停/误操作无法回滚（审核清单 §10「误触暂停：撤销是否真正回滚」无从验证）；检查点体积无谓增大。
- **修复方案**：二选一并写进需求文档：① 接入 UI（记录页工具区加「撤销」按钮，置灰矩阵按 D19）；② 明确从需求中移除，并删除 `actions` 持久化与相关测试，避免死代码。
- **验收标准**：要么按钮可用且真回滚（含节点/轨迹/计时），要么代码与文档中彻底无撤销痕迹。
- **涉及文件**：`src/state.ts`、`src/ui.ts`、`src/main.ts`、`android/.../RecorderState.kt`、`RecordScreen.kt`、`docs/项目需求文档.md`、`docs/拷问决策记录.md`

#### P1-9 Service Worker 脚本混入 TypeScript 注解，线上注册失败 → PWA 离线全废 · Web · 状态：**已修（本轮 · 提交 265a47c）**

- **现象**：线上站点控制台报 `[sw] TypeError: Failed to register a ServiceWorker for scope ('https://chenchen913.github.io/baibai/') with script ('…/sw.js'): ServiceWorker script evaluation failed`，Service Worker 从未注册成功。
- **证据**：`public/sw.js:37` 写着 `async function trimTiles(): Promise<void> {`——`sw.js` 由浏览器直接加载、**不经 Vite 转译**，返回类型注解是 TS 语法，浏览器在注册阶段直接抛 `SyntaxError: Unexpected token ':'`（`node --check public/sw.js` 可复现）。`git log` 显示该行来自 2026-08 的瓦片预缓存提交，HEAD（`935ac67`）就已存在，非本轮引入。
- **影响**：离线缓存、首页 network-first、瓦片预载（`startTilePreload` / `maybePreloadTiles` 都依赖 `navigator.serviceWorker.controller`）与断网兜底**全部失效**——乡村弱网场景下这是核心能力。而 `npm run build` 与单测都照常通过（开发环境不注册 SW，产物也不做语法校验），只有线上冒烟能发现。
- **修复方案**：删掉注解；并补一道语法闸门测试（`tests/sw.test.ts`，用 `new Function(src)` 只编译不执行）。
- **验收标准**：线上控制台无 `[sw]` 报错；`navigator.serviceWorker.ready` 可 resolve 且 `controller` 非空；`node --check public/sw.js` 通过。
- **涉及文件**：`public/sw.js`、`tests/sw.test.ts`
- **修复记录**：阶段 1 线上冒烟时发现，当轮修复并推送（提交 `265a47c`），回归闸门见 `tests/sw.test.ts`。

### 3.3 P2 中等（体验 / 一致性 / 可维护性）

| # | 问题 | 证据 | 修复要点 | 状态 |
|---|---|---|---|---|
| P2-1 | 回顾页编辑后不更新 `updatedAt` → 历史列表统计不刷新 | `review.ts` 的改名/合并/拆分/删点都返回 `{...s, ...}` 且不调 `touch()`；`main.ts:676` 缓存键为 `${s.id}:${s.updatedAt}` | `review-ui.ts` 的 `mutate()` 里统一 `s.updatedAt = Date.now()` 后再 `onSave` | **已修（S1-4 · 提交 d293062）** |
| P2-2 | 清单抽屉按**索引**判断已拜访 | `plan-drawer.ts` 用 `visitedCount = s.nodes.length` 切分 `planItems[i]`，假设「拜访顺序 = 清单顺序」；合并/拆分/乱序拜访后错位；`plan.ts` 已有 `matchPlan()` 却没用 | 改用 `matchPlan(s, plan)` 的匹配结果渲染（**注意签名是 `(s, plan)`，本表原文写反了**） | **已修（S1-5 · 提交 d293062）** |
| P2-3 | 无路由 / 无历史栈 | 5 个视图共用一个 URL；浏览器后退直接退出应用；刷新回到记录页；无法深链、无法分享某个回顾 | 引入 hash 路由（`#/record`、`#/review/:id`…）+ `popstate`；或至少保证刷新后回到原视图 | **已修（S1-6 · 提交 d293062；模块化见 f654b2e）** |
| P2-4 | Web 无系统返回处理（安卓已接 `BackHandler`） | `main.ts` 无 `popstate`/hash 监听 | 与 P2-3 一并解决 | **已修（S1-6 · 提交 d293062）** |
| P2-5 | 记录中可切到清单页/历史页，录制继续但无任何状态提示 | `leaveRecord()` 只销毁地图，不停 GPS/录制；清单页/历史页无录制状态条 | 记录中禁止进入全屏页（抽屉可用），或全屏页顶部加「记录中 · 已拜访 N 户」状态条 + 暂停/结束入口 | **已修（S1-7 · 提交 d293062；模块化见 f654b2e）** |
| P2-6 | 检查点每 10s 全量写（整会话 + 撤销栈） | `main.ts:746` `setInterval(flush, 10_000)`；`db.ts` 每次开库/写全量；`RecorderState.checkpoint()` 深拷贝 | 改为「状态变更即写 + 最长 30s 兜底」，或只写增量点；`saveActive` 复用连接 | 待修 |
| P2-7 | 未申请持久化存储，IndexedDB 可能被系统回收 | 全仓无 `navigator.storage.persist()` / `estimate()` | 启动时 `persist()`；存储占用 > 80% 时提示导出备份 | **已修（S1-9 · 提交 d293062）** |
| P2-8 | 导出后立即 `revokeObjectURL` | `main.ts:564-567` 点击后立刻吊销 | 延迟 1s 以上再吊销（Safari/iOS 会下载失败） | **已修（S1-8 · 提交 d293062，延迟 10s）** |
| P2-9 | 安卓导入非事务、坏会话文件静默跳过 | `JsonStore.importAllJson()` 逐条 `saveSession`，中途失败留半截；无字段级校验（Web 有 `assertSessionShape`）；`listSessions()` 坏文件直接丢弃且不留备份（`loadPlan` 已有 `.corrupt` 备份机制） | 导入先全量校验再写；失败整体回滚；坏会话文件改名为 `.corrupt` 并提示 | 待修 |
| P2-10 | 设计语言割裂 | 记录页=玻璃拟态 HUD + 灵动岛 + 渐变 CTA；其余页=暖纸卡片；图标混用 emoji（📋📜✨🎉🧧）与 SVG | 统一到一套设计 token（颜色/圆角/阴影/字号/图标），emoji 全部替换为 SVG | 待修 |
| P2-11 | 桌面端回顾/三线/清单/历史页不进手机壳 | 480px 裸列 + 两侧黑边；记录页是 440px 手机壳 | 统一外框策略（都用手机壳，或都不用） | 待修 |
| P2-12 | 无障碍薄弱 | 全站仅 10 处 `aria-*`/`role`；抽屉关闭态仍在无障碍树中（AX 实测可读出关闭的抽屉内容）；toast 无 `aria-live`；`confirmDialog`/`alertDialog` 无 ESC、无焦点陷阱；`button.small` 无背景（看着不像按钮） | 抽屉关闭态 `aria-hidden`；toast `role="status"`；对话框统一 ESC + 焦点管理；补齐按钮态样式 | 待修 |
| P2-13 | UI 层零测试，回归全落在这里 | 审核时：18 个测试文件覆盖 16 个算法/数据模块；**14 个模块无对应测试文件**（`compute`、`worker`、`main`、`map-ui`、`review-ui`、`optimize-ui`、`plan-ui`、`history-ui`、`plan-drawer`、`history-drawer`、`dialog`、`confetti`、`icons`、`demo`），`ui.ts` 仅有挂载 smoke。本次 4 个 P0/P1 全部出在这些模块。**阶段 1 后**：`router` / `rec-bar` / `storage-guard` / `download` / `history-drawer` 已有独立单测，`main.ts` 有端到端接线冒烟（`main-wiring.test.ts`）；**仍零测试 12 个**：`compute`、`worker`、`map-ui`、`review-ui`、`optimize-ui`、`plan-ui`、`history-ui`、`plan-drawer`、`dialog`、`confetti`、`icons`、`demo` | 每个 UI 模块至少 1 个 mount + 关键交互 + 关闭态断言（见 §9.2） | **部分已修（提交 102aab7：167 → 229 用例；265a47c 再 +2）** · 其余归 S2-1 |
| P2-14 | 依赖与工具链落后约 2 年 | Web（`npm outdated` 实测）：vite 8.2.1→8.4.2、vitest 4.1.10→**5.1.2（跨大版本）**、tailwindcss 4.3.3→4.3.5、jsdom 30.0.1→31.2.0、@types/leaflet 1.9.22→1.9.23、fake-indexeddb 6.2.5→6.2.9；安卓：AGP 8.5.2、Kotlin 2.0.21、compileSdk/targetSdk 34、Compose BOM 2024.09.03 | 制定升级窗口（先 Web 后安卓），vitest 跨大版本单独验证；每次升级跑全量测试 + 真机复核 | 待修 |
| P2-15 | CI 不跑 PR、无 lint、无线上 smoke | 两个 workflow 都只有 `push` 触发；`pages.yml` 未单独跑 `npm run lint`（靠 build 里的 tsc 兜底） | 加 `pull_request` 触发 + 独立 lint + 部署后 smoke（§10.6） | 待修 |
| P2-16 | 三线页/回顾页部分按钮无按钮外观 | 「合并所选两户」「推演」「压轴动画」用 `button.small`（无背景），与同排的 `.secondary.small` 药丸不一致 | 统一按钮体系（primary/secondary/ghost/text 四档） | 待修 |
| P2-17 | 回顾页节点标签压在轨迹上、彼此重叠 | 截图可见「四姨家」「六婶家」与连线重叠 | 标签加描边/半透明底，或沿法线方向避让 | 待修 |
| P2-18 | iOS/Safari 不支持 Wake Lock 时**静默降级，用户无感知** | `main.ts:545-547`：`nav.wakeLock ? await nav.wakeLock.request('screen') : null`，注释写「iOS Safari 不支持，部署文档注明手动设自动锁定=永不」——但**应用内没有任何提示**；记录过程中锁屏会导致 GPS 停止，用户只会看到轨迹断掉 | 开始记录时检测 `navigator.wakeLock` 缺失 → toast/横幅提示「当前浏览器无法保持亮屏，请到系统设置把自动锁定设为『永不』，否则锁屏后轨迹会中断」；并在记录页常驻一个「亮屏未保持」小标识 | 待修 |

### 3.4 P3 轻微（文案 / 文档 / 观感）

| # | 问题 | 证据 | 修复要点 | 状态 |
|---|---|---|---|---|
| P3-1 | 「已累计记录 N 年拜年轨迹」实际是**场次** | `history-drawer.ts` 用 `sessions.length` | 改为「N 场」或按 `year` 去重计数 | **已修（S1-10 · 提交 d293062，按年份去重）** |
| P3-2 | 待机文案「GPS 信号极佳」在无定位时误导 | 记录页灵动岛与徽标 | 无定位时改为「待机就绪 · 未开始定位」 | **已修（S1-10 · 提交 d293062）** |
| P3-3 | manifest `background_color: #fff7ec` 与 `body` 的 `#1c1917` 不一致 | 启动会闪白 | 统一为 `#1c1917`（或把 body 改回暖色） | **已修（S1-10 · 提交 d293062）** |
| P3-4 | 孤儿类名（无任何规则） | `island-text`、`actual-card`、`ready`（另有 12 个由 P0-1/P1-3 覆盖） | 清理或补规则 | **已修（S1-10 · 提交 d293062，§10.3 脚本实测 0）** |
| P3-5 | 文档漂移 | 审核清单称「未接 BackHandler」（安卓已接）；测试数写 158（审核时实际 167，现为 231）；`android/SPEC.md` 未提朝向探照灯 / GPS 调试页 / 离线瓦片缓存 / 白名单引导 | 同步修订 3 份文档 | 待修 |
| P3-6 | 崩溃日志读取后即删，却提示「已记录日志」 | `MainActivity.readCrashLogAndClear()` | 保留最近 3 份日志，或改为「日志已复制到剪贴板」 | 待修 |
| P3-7 | 「合并所选两户」等禁用按钮像纯文本 | 见 P2-16 | 同 P2-16 | 待修 |
| P3-8 | 回顾页节点标签重叠 | 见 P2-17 | 同 P2-17 | 待修 |
| P3-9 | 记录页「清单对表 ›」与 dock「拜年清单」双入口文案不一致 | `ui.ts` | 统一为一个入口或统一文案 | **已修（S1-10 · 提交 d293062）** |
| P3-10 | 历史页空态文案「还没有记录。大年初一，出发！」出现在非春节期间 | `history-ui.ts` | 按当前日期判断文案 | **已修（S1-1 顺带 · 提交 d293062）** |
| P3-11 | 存储表名与需求 D2 不一致 | D2 写「IndexedDB 三表（nodes/tracks/sessions）」，实际是 `active`（检查点）/ `sessions` / `plans`（`db.ts:19-25`，DB_VERSION=2） | 修订 `docs/拷问决策记录.md` 的 D2 表述 | 待修 |
| P3-12 | 地图默认中心硬编码 | `map-ui.ts:40` 默认 `[36.7095, 118.9118]`（注释「默认潍坊昌乐附近」） | 个人玩具可接受；若要通用化，改为「上次定位 / 用户手动选点」 | 已知可接受（个人使用） |
| P3-13 | **本地未跟踪文档会污染 Tailwind 扫描**，导致本地 CSS 与 CI 产物不一致 | 阶段 0 线上 smoke 实测：本地 `dist` 含 `.m-2`、线上产物不含；原因是 `docs/项目深度审核SPEC.md`（未跟踪）里写了 `m-2`，被 Tailwind v4 的自动源码探测扫到并生成了该工具类 | ① 回归断言只用**源码里真实存在**的类名（见 §10.4 断言 3 修订）；② 若要本地/CI 产物一致，把本地文档移出项目根，或在 `tailwind` 配置里收窄 `@source` 范围 | **已修（本轮）**：① 已执行；② 本文档已入库，本地与 CI 的 Tailwind 扫描范围一致（仓库内仅剩的未跟踪内容是 `.trae-html-share-packages/index.html.zip`，压缩包不参与扫描）。**注意**：以后不要再把本地文档放回项目根且不入库，否则同类漂移会复发 |

---

## 4. 界面与视觉审核（逐页）

### 4.1 整体设计语言

- **现状**：项目里同时存在**两套设计语言**——
  - 「全景地图驾驶舱」（记录页 + 两个抽屉）：玻璃拟态 HUD、灵动岛、渐变主按钮、底部 dock、暖白 + 品牌红 `#c8402f` + 石色；
  - 「暖纸卡片」（清单页/历史页/回顾页/三线页）：米白底、圆角卡片、红色描边芯片、宋体感标题。
- **评价**：两套都干净、克制、符合「白天暖色年味」的 D21 定位，但**并存即割裂**：从记录页进回顾页像换了个 App。图标体系也混用 emoji 与 SVG。
- **建议**：确立一套 token（`--brand`/`--ink`/`--paper`/`--glass`/`--radius`/`--shadow`/`--font`），记录页保留驾驶舱风格，其余页面沿用同一 token 重做（不要简单地把回顾页改成玻璃拟态——数据密度高的页面更适合卡片）。

### 4.2 记录页（完成度最高，7.5/10）

**优点**：五段结构清晰（灵动岛 → 品牌/日期/铃铛/GPS 徽标 → 三格统计 → 地图 + 右侧工具 → 主按钮 + dock）；信息密度合理；主按钮在拇指热区；地图默认中心为潍坊昌乐附近（`map-ui.ts:40` 硬编码，见 P3-12）；日期徽标在非春节期正确回退为「12月13日」。

**问题**：
1. 备份按钮被挤成 22px、文字与图标被裁（P1-1 + P1-2）；
2. 结束复盘按钮图标 0×0 不可见（P1-2）；
3. 主按钮内的播放图标 28×28 撑满白色圆底（P1-2）；
4. 待机文案误导（P3-2）；
5. 地图右侧 4 个浮动工具按钮与顶部 HUD 视觉重量偏重，挤占地图可视区；
6. 桌面端手机壳外的黑边 + 壳内圆角裁切，视觉上像「模拟器」而非成品（可接受，但需与其它页统一，见 P2-11）。

### 4.3 清单抽屉 / 历史抽屉（7/10）

**优点**：把手、标题、副标题、关闭按钮、工具按钮、空态、底部主次按钮齐备；空态有图标 + 一句引导；底部「查看全部历史 · 导出/导入」与「返回实时地图」主次分明。

**问题**：抽屉内所有 Tailwind 间距失效（P1-1），导致内容贴边；关闭态遮罩拦截点击（P0-2）；清单抽屉的「定位导航」死按钮 + 虚假文案（P1-5）；历史抽屉汇总文案错误（P3-1）。

### 4.4 清单页（6/10）· 历史页（2/10）

- **清单页**：结构可用（返回 / 标题 / 说明 / 两个按钮 / 空态），但按钮体系与记录页不一致，条目行在窄屏未验证。
- **历史页**：**未完成**。标题、返回、生成演示数据、导入 JSON 全部是无样式文本，列表区无容器，年度卡片与趋势图样式缺失（P1-3）。这是全站最需要重做的页面。

### 4.5 回顾页（6/10）

**优点**：顶部返回 + 日期标题 + 三线对比入口；统计行（户数/到访/路程/用时）信息完整；SVG 轨迹 + 节点标签 + 家标记；播放控制（播放/重置/总览/1×2×4×8×）+ 进度文案；节点行（户号 + 改名 + 到访次数 + 拆分）清晰；合并两户、异常跳变点、漏访、套名四个区块齐全。

**问题**：三线对比星标过大（P1-2）；「家」字不可见（P1-4）；标签压线（P2-17）；「合并所选两户」不像按钮（P2-16）；与记录页设计语言不一致（P2-10）；桌面端不进手机壳（P2-11）；编辑后统计缓存不刷新（P2-1）。

### 4.6 三线页（6.5/10）

**优点**：四张成绩单卡片（今年实走 / 时间最优 / 距离最优 / 如果能飞）配色区分明确、数字醒目、节省比例徽标直观；画布用实线/虚线区分「实走」与「估算」；底部有图例说明。

**问题**：3 个模式 tab 图标 52×52 溢出（P1-2）；「推演/压轴动画」按钮无按钮外观（P2-16）；「家」字不可见（P1-4）；卡片中混用 emoji 与 SVG（P2-10）。

### 4.7 响应式 / 无障碍 / 动效

- **响应式**：**未实测** 360/390/412dp 与字体放大（见 §1.4）。已知风险点：记录页 `.tier1-actions` 在 360dp 下主按钮 + 备份按钮会更挤；回顾页 480px 画布在 320dp 下的缩放未验证；历史页/清单页在窄屏的换行未验证。
- **无障碍**：仅 10 处 `aria-*`；抽屉关闭态仍在无障碍树；toast 无 `aria-live`；对话框 ESC/焦点不统一；`button.small` 无背景导致「可点击」语义弱；触控热区未逐一测量（审核清单要求 ≥48dp）。
- **动效**：回放/推演/morph 均已实现，本次**未验证帧率与取消逻辑**（审核清单 §7 要求真机验证）。

### 4.8 视觉评分汇总

| 页面 | 完成度 | 主要扣分项 |
|---|---|---|
| 记录页 | 7.5 | 备份/结束按钮、图标尺寸、待机文案 |
| 清单抽屉 | 7.0 | 间距失效、死按钮、文案 |
| 历史抽屉 | 7.0 | 间距失效、汇总文案 |
| 三线页 | 6.5 | tab 图标、家标签、按钮体系、emoji 混用 |
| 回顾页 | 6.0 | 星标、家标签、标签重叠、按钮体系、设计语言 |
| 清单页 | 6.0 | 设计语言、按钮体系、窄屏未验证 |
| 历史页 | **2.0** | **几乎无样式** |
| 整体一致性 | **4.0** | 两套设计语言 + 两套图标体系 |

---

## 5. 页面跳转与导航逻辑审核

### 5.1 现状跳转矩阵（Web）

| 从 | 触发 | 到 | 返回路径 | 备注 |
|---|---|---|---|---|
| 记录页 | HUD「清单对表 ›」/ dock「拜年清单」 | 清单抽屉 | 关闭按钮 / 遮罩 / 返回地图 → 记录页 | 两个入口文案不一致（P3-9） |
| 记录页 | dock「往年历史」 | 历史抽屉 | 关闭 / 返回实时地图 → 记录页 | — |
| 清单抽屉 | 手动添加新拜访户 | 清单页（全屏） | ← 返回 → 记录页 | **抽屉状态丢失**，需重新打开 |
| 清单抽屉 | 导入去年 | 记录页（直接导入） | — | — |
| 历史抽屉 | 生成演示数据 | 回顾页 | ← 返回 → 记录页 | 演示数据不落库 |
| 历史抽屉 | 查看全部历史 | 历史页（全屏） | ← 返回记录 → 记录页 | — |
| 历史页 | 点击某场会话 | 回顾页 | ← 返回 → 历史页 | 正确 |
| 记录页 | 结束拜年 | 回顾页 | ← 返回 → 记录页 | 正确 |
| 回顾页 | 三线对比 | 三线页 | ← 复盘 → 回顾页 | 正确 |
| 任意页 | 浏览器后退 | **直接退出应用** | — | 无历史栈（P2-3/4） |
| 任意页 | 刷新 | **记录页** | — | 当前视图丢失（P2-3） |

### 5.2 导航缺陷

1. **无 URL / 无历史栈**：5 个视图共用一个 URL，后退即退出、刷新即回首页、无法深链（分享某个回顾页做不到）。安卓已用 `BackHandler` 解决返回栈，**Web 没有等价物**。
2. **记录中可切走且无提示**：从抽屉进入清单页/历史页后，录制与 GPS 仍在继续，但页面上没有任何录制状态、也没有暂停/结束入口（P2-5）。
3. **抽屉 ↔ 全屏页双入口**：清单与历史都同时有「抽屉」和「全屏页」两种形态，功能重叠、状态不互通（抽屉里点「手动添加」跳到全屏页，返回后抽屉是关的）。
4. **返回时重建地图**：`leaveRecord()` 销毁地图，返回时 `mountRecord()` 重新初始化 → 每次返回都要重新拉瓦片（有可见重建开销；离线时依赖 SW 缓存）。
5. **安卓回顾页每次保存都重建整个 Screen**：`onSave` 里 `screen = Screen.Review(s2, …)` → 改名/合并/拆分后整页重组，播放状态与滚动位置丢失。
6. **崩溃恢复弹窗**：Web 有检查点恢复逻辑（`loadActive`），但未验证「继续/放弃」两条路径；安卓 `autoResumeFromCheckpoint()` 走 `START_STICKY` 静默恢复，两端策略不同（Web 弹窗 / 安卓静默）——需在文档中明确。

### 5.3 目标态（建议）

- 引入 hash 路由：`#/record`、`#/plan`、`#/history`、`#/review/:id`、`#/optimize/:id`；`popstate` 驱动视图切换，后退按栈返回。
- 记录中禁止进入全屏页（抽屉可用），或全屏页顶部常驻「记录中」状态条。
- 抽屉与全屏页二选一：建议保留抽屉（轻量）+ 清单页仅作为「批量编辑」入口，并保证返回后抽屉状态恢复。
- 返回记录页时复用地图实例（不销毁），避免重复拉瓦片。

---

## 6. 代码与架构审核

### 6.1 架构与分层（优秀）

- Web：`state.ts`（纯状态机）→ `track/smooth/polyline/optimize/tsp/review/plan/playback`（纯算法）→ `db.ts`（存储）→ `*-ui.ts`（视图）→ `main.ts`（装配）。算法层零 DOM 依赖，可单测。
- 安卓：`core` 纯 JVM（无 `android.*`），`app` 只做 UI/服务；`JsonStore` 目录注入、原子写（tmp → fsync → rename）。
- 数据契约单一来源：`android/数据格式.md`。
- **未发现**：`console.log` / `TODO` / `FIXME` 残留（0 处）；34 处 `innerHTML` 中的**用户数据注入点全部核查**（节点名、清单名、会话 id、日期、统计文案），均经 `esc()` 转义，**未发现 XSS**；无远程字体/CDN。

### 6.2 数据与存储

- Web：IndexedDB 三表 `active`（检查点）/ `sessions` / `plans`（`db.ts:19-25`，DB_VERSION=2，与需求 D2 的表述不一致，见 P3-11）；`openDb()` 每次操作开关一次连接（可复用）；**未申请 `navigator.storage.persist()`**（P2-7）；检查点每 10s 全量写（P2-6）。
- 安卓：JSON 文件 + 原子写；`loadPlan` 有损坏备份机制，`listSessions` 没有（P2-9）；导入非事务（P2-9）。
- 导出：Web 立即吊销 objectURL（P2-8）；安卓走 FileProvider（目录已限定，安全）。

### 6.3 状态机与并发

- Web `RecorderState` 单线程；安卓 `RecorderState` 全入口 `@Synchronized`（对照 Web 的 `_infer_lock` 教训），设计正确。
- **安卓 `applyFix` 在 debug 模式下每次定位都做 2 次 `snapshot()`（全量深拷贝）** → 长时间会话下 O(n)/秒，建议改为只取末点与计数。
- `flushNow()`（10s 定时器，Dispatchers.Default）未加锁地调用 `r.checkpoint()`；`checkpoint()` 内部 `@Synchronized`，暂安全，但**依赖内部锁而非外层约定**，建议在 `RecorderHub` 层也加 `@Synchronized` 或改用单一线程。

### 6.4 错误处理

- Web：写盘失败有 `alertDialog` 提示（清单）、`console.warn`；导入有 `app/version/id` 校验与字段级校验；导出失败有提示。**缺口**：回顾页保存失败只 `console.warn`（用户无感）；地图瓦片失败有 OSM 回退。
- 安卓：`runCatching` 普遍使用，但 `MainActivity.onSave` 的 `runCatching { store.saveSession(s2) }` **静默吞掉保存失败**（Web 会提示）；`readCrashLogAndClear` 读完即删（P3-6）。

### 6.5 性能

- 计算已 Worker 化（`worker.ts` / `compute.ts`），TSP/平滑/抽稀有缓存（`analyzeCache` LRU 上限 50、`distCache`）。
- 风险点：检查点全量写（P2-6）；记录页每秒 `ui.render` 全量重写 textContent/className（DOM 变更较多，建议只更新变化节点）；回放/推演动画未验证帧率与取消。

### 6.6 测试覆盖

- **阶段 1 后：26 个测试文件 / 231 用例全绿**（`102aab7` 贡献 229，`265a47c` 再 +2），覆盖：`cny`、`db`、`download`、`geo`、`gps`、`history-drawer`、`optimize`、`plan`、`playback`、`polyline`、`projection`、`rec-bar`、`review`、`router`、`smooth`、`state`、`storage-guard`、`tiles`、`track`、`tsp`、`wgs2gcj`、`village-sim`、`manifest`、`sw`、`ui-smoke`、`main-wiring`。
- **仍零测试的 12 个模块**（P2-13）：`compute`、`worker`、`map-ui`、`review-ui`、`optimize-ui`、`plan-ui`、`history-ui`、`plan-drawer`、`dialog`、`confetti`、`icons`、`demo`；`ui.ts` 仍只有挂载 smoke，`main.ts` 由 `main-wiring.test.ts` 做端到端接线覆盖。
- 结论：**测试覆盖的是「不出错的部分」，出错的恰恰是没覆盖的部分**。这是本次审核最重要的工程教训。

### 6.7 依赖与工具链

- Web：`vite`（8.4.2 可升级）、`vitest`（5.1.2 可升级）、`typescript`、`tailwindcss` v4、`leaflet`；零运行时依赖（除 leaflet）。
- 安卓：AGP 8.5.2、Kotlin 2.0.21、compileSdk/targetSdk 34、Compose BOM 2024.09.03（约 2 年前）；`androidx.core`（FileProvider）依赖传递引入，建议显式声明。

### 6.8 CI

- `pages.yml`：`push main` → `npm ci` → `npm test` → `npm run build` → 部署 Pages。**缺**：PR 触发、独立 lint、部署后 smoke。
- `android.yml`：`push android/**`（排除 md）→ 单测 → `assembleDebug` → 上传 APK。**缺**：PR 触发、lint。

### 6.9 安全

- 未发现 XSS（用户数据全部 `esc()`；`esc()` 未转义单引号，但所有属性值均用双引号，当前安全——建议补上以防后续改动）。
- 无第三方统计/上传，轨迹数据全本地；SW 只缓存自家资源 + 瓦片。
- 权限最小化（定位 + 通知）；`allowBackup="false"`；导出走 FileProvider 限定目录；导入有 id 校验防路径穿越（Web 与安卓均有）。
- 建议补充：Web 端 CSP（当前无 CSP 头，GitHub Pages 无法自定义响应头，可在 meta 中加基础 CSP）。

---

## 7. 双端一致性审核（Web ↔ Android）

| 能力 | Web | Android | 结论 |
|---|---|---|---|
| 记录闭环（开始/暂停/继续/结束） | ✅ | ✅ | 一致 |
| 走路/骑车切换、到户自动回走路 | ✅ | ✅ | 一致 |
| **撤销** | ❌ 无 UI | ❌ 无 UI | **两端都缺**（P1-8） |
| 地图图层（高德街道 + OSM 回退 + Esri 卫星） | ✅ | ✅ | 一致 |
| 离线瓦片 | ✅ SW 预载（上限 800，缓存 2000） | ✅ TileCache（3 线程预载 + WebView 拦截） | 实现不同、能力对等 |
| 清单（导入去年/手动添加/漏访对比） | ✅ | ✅ | 一致（**年份口径安卓有 bug**，P1-7） |
| 回顾（改名/合并/拆分/删跳变点/套名） | ✅ | ✅ | 一致 |
| 三线对比 + 推演 + 压轴 morph | ✅ | ✅ | 一致 |
| 历史（年度成绩单 + 趋势） | ⚠️ 页面无样式 | ✅ | **Web 缺样式**（P1-3） |
| 导出/导入 JSON | ✅ 事务 + 字段校验 | ⚠️ 非事务、无字段校验 | **安卓弱**（P2-9） |
| 检查点续录 | ✅ 弹窗「继续/放弃」 | ✅ 静默恢复 + 白名单引导 | 策略不同，需文档化 |
| 等待定位取消 | ❌ 同样无取消（只持有 Wake Lock） | ❌ 无取消 + 服务泄漏 | **两端都缺**（P1-6） |
| 系统返回键 | ❌ 无 | ✅ BackHandler | **Web 弱**（P2-4） |
| 朝向探照灯（地图随朝向旋转） | ❌ | ✅ `HeadingSource` | 安卓独有 |
| GPS 调试页 | ❌ | ✅ `GpsDebugScreen` | 安卓独有 |
| 省电白名单引导 | ❌ | ✅ `WhitelistGuideScreen` | 安卓独有（Web 不需要） |
| 常驻通知 | ❌ | ✅ | 安卓独有（Web 不需要） |
| 文案/数字格式 | `X.XX km`、`Y 分 Z 秒`、`HH:MM:SS` | 同 | 一致（抽检通过） |
| 算法常量（10m / 1.3 / 1.35 & 4.0 m/s / n≤16 / DP 2m） | ✅ | ✅ | 一致 |

**结论**：算法与数据契约两端一致（这是项目最扎实的部分）；差异集中在「UI 完整性」与「可靠性边角」。Web 需补返回栈与历史页样式，安卓需补等待取消、年份口径、导入事务。

---

## 8. 改进路线图

### 阶段 0 · 止血（当天，合计约 1.5 小时）

| 编号 | 动作 | 文件 | 工作量 | 验收 | 状态 |
|---|---|---|---|---|---|
| S0-1 | 修 P0-1（装饰层） | `index.html` / `src/style.css` | 15 min | §3.1 验收 1–4 | ✅ 已完成（方案 B）· 本地验证通过 |
| S0-2 | 修 P0-2（遮罩拦截） | `src/style.css` / `src/ui.ts` | 30 min | §3.1 验收 1–4 | ✅ 已完成 · 本地验证通过（含竞态附带修复） |
| S0-3 | 修 P1-1（reset 分层） | `src/style.css` | 20 min | 探针 padding/margin 生效 | ✅ 已完成 · 本地验证通过 |
| S0-4 | 修 P1-2（图标基础尺寸） | `src/style.css` | 20 min | 无 0×0、无 >20px | ✅ 已完成 · 本地验证通过 |
| S0-5 | 线上 smoke（§10.6） | — | 10 min | 线上首屏可见 + 可点击 | ✅ 已完成（推送 `935ac67` 后 Pages 部署成功，线上 5 条断言全通过） |

> 阶段 0 的完整执行记录（改了什么、为什么、怎么验证、备份在哪）见 **§12**。

### 阶段 1 · 体验修复（1–2 天）

| 编号 | 动作 | 文件 | 验收 | 状态 |
|---|---|---|---|---|
| S1-1 | 历史页样式补齐（P1-3，顺带 P3-10） | `src/history-ui.ts` / `src/style.css` | 历史页与回顾页同族；4 个按钮有外观；年卡/趋势图有容器 | ✅ 已完成 · 浏览器实测通过 |
| S1-2 | 家标签可见（P1-4） | `src/review-ui.ts` / `src/style.css` | 回顾页 + 三线页（总览/推演）都能看到「家」字 | ✅ 已完成 · 浏览器实测通过 |
| S1-3 | 清单抽屉定位导航 + 文案（P1-5） | `src/plan-drawer.ts` / `src/ui.ts` / `src/map-ui.ts` / `src/main.ts` | 有坐标项点击后地图飞到该点并出标记；无坐标项禁用 + 说明；无静默失败 | ✅ 已完成 · 浏览器实测通过（真实点击） |
| S1-4 | `updatedAt` 与缓存（P2-1） | `src/review-ui.ts` | 回顾页编辑后历史列表统计刷新 | ✅ 已完成 · 单测断言 |
| S1-5 | 清单匹配改 `matchPlan`（P2-2） | `src/plan-drawer.ts` | 待拜访项与拜访顺序无关 | ✅ 已完成 · 单测断言（错位清单） |
| S1-6 | hash 路由 + 返回栈（P2-3/4） | `src/main.ts` | 浏览器后退按预期返回；刷新回到原视图 | ✅ 已完成 · 浏览器实测 + 28 条单测 |
| S1-7 | 记录中状态条（P2-5） | `src/main.ts` / 全屏页 | 记录中进全屏页有状态条 + 暂停/结束入口 | ✅ 已完成 · 浏览器实测 + 10 条单测 + 接线冒烟 |
| S1-8 | 导出吊销延迟（P2-8） | `src/main.ts` | Safari/iOS 导出不再失败 | ✅ 已完成 · 3 条单测（延迟 10s） |
| S1-9 | 存储持久化（P2-7） | `src/main.ts` | 启动时 `persist()`；占用 > 80% 提示备份 | ✅ 已完成 · 8 条单测 |
| S1-10 | 文案与孤儿类名（P3-1/2/3/4/9/10） | 多处 | 「N 场」/ 待机文案 / manifest 底色 / 孤儿类名清零 / 双入口文案统一 | ✅ 已完成 · 孤儿类名 0 + 文案单测 |

> 阶段 1 的完整执行记录（改了什么、为什么、怎么验证、备份在哪）见 **§13**。阶段 1 改动**已提交并推送**（`d293062` / `f654b2e` / `0b8332b` / `102aab7`）。

### 阶段 2 · 质量基建（3–5 天）

S2-1 UI 冒烟测试补齐（剩余 12 个零测试模块 + `ui.ts` 交互断言，P2-13）· S2-2 孤儿类名 CI 检查（§9.1 铁律 3）· S2-3 视觉回归截图（6 页 × 2 视口）· S2-4 CI 加 PR 触发 + lint + 部署后 smoke（P2-15）· S2-5 无障碍改造（P2-12）· S2-6 设计 token 统一与 emoji 替换（P2-10/11/16/17）· S2-7 iOS 亮屏提示（P2-18）

### 阶段 3 · 长期演进（按需）

S3-1 撤销功能决策与落地（P1-8）· S3-2 等待态取消（P1-6，双端）· S3-3 安卓两项修复（P1-7 年份口径 / P2-9 导入事务）· S3-4 检查点增量写（P2-6）· S3-5 依赖与工具链升级（P2-14）· S3-6 多机型响应式实测（360/390/412dp + 字体 2.0×）· S3-7 性能与破坏性场景实测（审核清单 §7/§10）

---

## 9. 维护约定（后续每次更新必须遵守）

### 9.1 铁律（违反即回滚）

1. **合并大分支前必须做「样式完整性检查」**：任何出现在 `src/*.ts` / `index.html` 里的 class，必须能在最终 CSS 中找到规则。合并后必须跑 §10.3 的孤儿类名脚本，结果必须为空。
2. **禁止覆盖式合并 `style.css`**：合并时必须逐条比对被删除的规则，确认对应标记已同步删除或规则已补回（本次 4 个 P0/P1 全部源于此）。
3. **CSS 分层纪律**：自定义 reset/基础样式一律写进 `@layer base`；组件样式写进 `@layer components`；**禁止在未分层区域写会与 Tailwind 工具类冲突的属性**（`margin`/`padding`/`display`/`position` 等）。
4. **交互元素必须可点**：任何「隐藏但仍在 DOM」的浮层，关闭态必须 `pointer-events: none`（或 `display: none` / `visibility: hidden`）+ `aria-hidden="true"`。
5. **用户数据一律 `esc()`** 后才能进 `innerHTML`；新增 `innerHTML` 必须同时加单测断言恶意输入不执行。
6. **改 UI 必须加测试**（见 9.2），否则不允许合并。
7. **改数据字段必须同步**：`src/state.ts`（或 `core/model`）+ `android/数据格式.md` + 两端导入校验，三处同时改。

### 9.1.1 环境约束（老板明确要求，2026-12-13）

- **禁止在本地电脑下载/安装 Android Studio**（电脑内存不足，带不动）。安卓相关改动的验证方式只能是：**push → GitHub Actions 出 APK → 侧载真机**，或由老板自行在别处验证；不得以「本地跑一下安卓」为由安装任何安卓工具链。
- 同理，不得在本地安装大型 IDE/模拟器；Web 端验证用现有 Node 环境 + 浏览器即可。

### 9.2 UI 改动六条

1. 新增/修改任何视图 → 补一个 `tests/<view>.test.ts`：mount 后断言关键节点存在、关键交互生效、**关闭态不可点击**（`getComputedStyle(...).pointerEvents === 'none'` 或元素不在 DOM）。
2. 改动涉及布局 → 至少在 2 个视口（360×740、1280×800）截图对比，确认无横向滚动（`scrollWidth === clientWidth`）。
3. 改动涉及图标 → 断言所有 `svg.icon` 宽高在 12–20px。
4. 改动涉及首屏 → 断言 `document.documentElement.scrollHeight === window.innerHeight`（记录页）。
5. 改动涉及文案 → 两端文案一字不差核对（安卓同步改）。
6. 改动涉及颜色/圆角/阴影 → 只改 token 变量，不写散落硬编码。

### 9.3 数据契约

- `SessionData` / `Checkpoint` / `Plan` / `ExportFile` 的字段、类型、单位以 `android/数据格式.md` 为唯一来源；常量（10m / 1.3 / 1.35 & 4.0 m/s / n≤16 / DP 2m / 检查点 10s / 看门狗 30s / morph 3s）两端必须同名同值。
- 任何字段变更必须递增 `ExportFile.version`，并写明升级迁移路径。

### 9.4 文档同步

每次功能改动后同步更新：`docs/项目需求文档.md`（需求）· `docs/拷问决策记录.md`（决策）· `android/数据格式.md`（契约）· `docs/CHANGELOG.md`（变更）· **本文档 §3 状态列**（问题状态）· `docs/项目审核清单.md`（新增检查项）。

### 9.5 提交与发布

- 提交信息沿用现有风格（`fix:` / `feat:` / `chore:` / `合并 …`），**每个提交只做一件事**；禁止「合并 + 重构 + 改样式」混在一个提交里（本次 `0dae9d5` 即反面教材）。
- 发布前必须过：§10.1–10.6 全绿 + 线上 smoke + 至少 1 台真机（安卓涉及 UI 时）。
- 发布后 24 小时内复查线上首屏与主流程（本次的直接教训：`main` 分支自 2026-08-14 起就带着首屏不可用 + 不可点击的缺陷，线上当前版本同样带病，而发布后无人复看——**「构建通过 ≠ 页面能用」**）。

---

## 10. 回归测试清单（可直接复制执行）

### 10.1 类型检查与单测

```powershell
cd D:\baibai-main
npm run lint          # tsc --noEmit，必须 0 错误
npm test              # 26 文件 / 231 用例，必须全绿
```

### 10.2 构建产物检查

```powershell
npm run build
# 产物必须含 index.html + assets/*.css + assets/*.js + sw.js + manifest.webmanifest + icons/
```

### 10.3 孤儿类名检查（对应铁律 1）

```powershell
$built = Get-Content dist\assets\*.css -Raw
$used = @{}
Get-ChildItem src\*.ts, index.html | ForEach-Object {
  $t = Get-Content $_.FullName -Raw
  [regex]::Matches($t, 'class="([^"]*)"') | ForEach-Object {
    $_.Groups[1].Value -split '\s+' | Where-Object { $_ -and $_ -notmatch '[${}?:'']' } | ForEach-Object { $used[$_] = 1 }
  }
}
$orphans = $used.Keys | Where-Object { $built -notmatch ('\.' + [regex]::Escape($_) + '(?![\w-])') -and $_ -notmatch '[./\[\]]' }
$orphans   # 必须为空
```

### 10.4 浏览器冒烟（本地）

```powershell
npm run dev   # http://localhost:3000
```

在浏览器控制台执行（全部必须为 `true`）：

```js
// 1. 首屏无滚动（记录页）
document.documentElement.scrollHeight === window.innerHeight
// 2. 关闭态遮罩不拦截点击
document.elementFromPoint(
  ...(() => { const b = document.querySelector('#btn-start').getBoundingClientRect(); return [b.x + b.width/2, b.y + b.height/2]; })()
).closest('#btn-start') !== null
// 3. Tailwind 间距生效（必须用源码里真实存在的类名！Tailwind v4 只生成用到的工具类，
//    探针若用 p-4 m-2 这类源码中不存在的类名，线上产物会没有规则 → 误判为失败，见 P3-13）
(() => { const d = document.createElement('div'); d.className = 'px-3 py-2.5 h-13'; d.style.cssText = 'position:absolute;left:-9999px'; document.body.appendChild(d); const c = getComputedStyle(d); const ok = c.padding === '10px 12px' && c.height === '52px'; d.remove(); return ok; })()
// 4. 图标尺寸正常（仅统计可见图标；display:none 的按钮量出 0×0 属正常）
Array.from(document.querySelectorAll('svg.icon')).filter(s => s.getBoundingClientRect().width > 0).every(s => { const b = s.getBoundingClientRect(); return b.width >= 12 && b.width <= 20; })
// 5. 无横向滚动
document.documentElement.scrollWidth === document.documentElement.clientWidth
```

### 10.5 手工走查（8 步）

1. 记录页：开始 → 等待定位文案正确 → 取消/重试路径可用；
2. 记录页：暂停 → 继续 → 结束 → 自动进回顾页；
3. 清单抽屉：打开 → 关闭 → 再打开（确认可点）；
4. 清单页：添加一户 → 返回 → 抽屉状态正确；
5. 历史抽屉：生成演示数据 → 回顾页 → 三线对比 → 返回 → 返回；
6. 历史页：4 个按钮可点、列表可滚、点某场进回顾、返回回历史；
7. 回顾页：改名 → 回历史页确认统计已更新；
8. 全程按浏览器后退，确认按栈返回而不是直接退出。

### 10.6 线上 smoke

```powershell
$html = (Invoke-WebRequest "https://chenchen913.github.io/baibai/" -UseBasicParsing).Content
$css  = (Invoke-WebRequest ("https://chenchen913.github.io/baibai/" + ([regex]::Match($html,'assets/[^"]+\.css').Value)) -UseBasicParsing).Content
"index.html 含 decor 标记: " + ($html -match 'decor-firework')     # 期望 False（若采用方案 B）
"CSS 含 .decor 规则: "       + ($css  -match '\.decor')            # 方案 A 期望 True / 方案 B 期望 False
```

然后用浏览器打开线上地址，重复 §10.4 的 5 条断言。

---

## 11. 附录

### 11.1 证据索引

| 证据 | 获取方式 |
|---|---|
| `.decor` 盒 952×2570、`#app` y=2570、`scrollHeight` 3453 | 浏览器 `getBoundingClientRect` 实测 |
| 真实点击被 `drawer-history-mask` 拦截 | 浏览器点击报错 + `elementFromPoint` |
| `svg.icon` 尺寸清单（0×0 / 28×28 / 52×52） | 浏览器遍历 `svg.icon` 实测 |
| Tailwind 间距失效 | 探针元素计算样式 + `#btn-export` 22px 实测 |
| 历史页无样式 | 计算样式 + 截图 |
| 线上同病 | 抓取线上 HTML/CSS 与本地 `dist` 同哈希（`index-DbpNh3mE.css`） |
| 根因提交 | `git log -S` 定位 `0dae9d5`；对比 `0dae9d5^` 与 `0dae9d5` 的 `style.css`（`.decor` 4→0、`h-actions` 4→0、`year-card` 2→0、`trend-title` 1→0、`.ghost` 10→0） |
| 孤儿类名 12 个 | §10.3 脚本（**阶段 0 后为 8 个**，4 个 `decor*` 已随标记删除消失） |
| 测试 167 全绿 / tsc 0 错误 | `npm test` / `npm run lint` 实跑（**阶段 0 修复后复跑仍为 167 全绿 / 0 错误**） |
| 阶段 0 修复效果 | 浏览器实测：首屏 `scrollHeight 883 === innerHeight`；`elementFromPoint` 命中按钮；探针 padding/margin 生效；可见图标 12–17px；无横向滚动 |
| 阶段 1 测试规模 | `npm test` 实跑 | ✅ 26 文件 / 231 用例全绿（167 → 229 → 231），`tsc --noEmit` 0 错误 |
| 阶段 1 路由 / 返回栈 | 浏览器实测（本地 dev server） | ✅ 空地址落 `#/record`；抽屉→清单页 `#/plan`、浏览器后退回 `#/record`；历史页刷新保持；坏地址 `#/review/%E0%A4%A` 回记录页不白屏；不存在的会话被 replace 为 `#/record` |
| 阶段 1 记录中状态条 | 浏览器实测（主世界注入假定位） | ✅ 历史页顶部状态条 `[416,8,448,42]`、背景 `rgba(28,25,23,0.94)`，页头返回按钮下移未被遮挡；暂停 / 继续生效（文案最终「已暂停 · 已拜访 1 户」）；结束→确认→强制结束→回顾页 `#/review/s_mxlxt8ex_1` 后状态条隐藏 |
| 阶段 1 孤儿类名 | §10.3 脚本对最新构建产物 | ✅ 孤儿类名数量 = 0 |
| 阶段 1 回归断言 | §10.4 五条断言 | ✅ 全部通过（无整页滚动、开始按钮中心命中自身、`px-3 py-2.5 h-13` → `10px 12px` / `52px`、17 个图标 12–17px、无横向滚动） |
| 安卓问题 | 源码走查（`RecorderHub.kt`、`MainActivity.kt`、`RecordScreen.kt`、`JsonStore.kt`、`RecorderState.kt`），**未经运行验证** |

### 11.2 孤儿类名清单（最终 CSS 中无任何规则）

**审核时（`e48e8d7`）12 个**：`decor`、`decor-item`、`decor-firework`、`decor-cracker`（→ P0-1）· `h-actions`、`h-hint`、`h-summary`、`year-card`、`trend`、`trend-title`（→ P1-3）· `island-text`、`actual-card`、`ready`（→ P3-4）

**阶段 0 修复后 8 个**（`decor*` 4 个已随 `index.html` 标记删除而消失）：

`h-actions`、`h-hint`、`h-summary`、`year-card`、`trend`、`trend-title`（→ P1-3，历史页，阶段 1 的 S1-1）· `island-text`、`actual-card`（→ P3-4）

> `ready` 不再出现在脚本结果中（该类名由 `classList` 动态切换，不在 `class="…"` 字面量里，脚本本就统计不到）。

**阶段 1 修复后 0 个**（S1-1 补齐历史页 6 个类；S1-10 里 `island-text` 从标记删除、`actual-card` 补规则、`ready` 补规则）。§10.3 脚本实测输出「孤儿类名数量 = 0」。

### 11.3 常用命令

```powershell
git -C D:\baibai-main fetch origin --prune
git -C D:\baibai-main rev-list --left-right --count main...origin/main
npm run dev / npm run lint / npm test / npm run build
```

### 11.4 术语

- **户/节点**：一次到访停留点（≤10m 合并为同一节点）
- **边**：相邻两次到访之间的路段
- **三线**：实走 / 时间最优 / 距离最优（另加「如果能飞」直线参考）
- **检查点**：录制中的会话快照，用于崩溃恢复
- **bizDate**：拜年日期（可跨年，与系统日期不同）

### 11.5 变更记录

| 版本 | 日期 | 变更 |
|---|---|---|
| v1.0 | 2026-12-13 | 首次深度审核：2 个 P0、8 个 P1、17 个 P2、10 个 P3；含界面/跳转/代码/双端一致性/路线图/维护约定 |
| v1.1 | 2026-12-13 | 自审修订：修正 7 处事实性断言（P2-13 模块数 13→14、P2-14 版本号、存储表名、innerHTML 表述、线上故障时长表述、默认中心表述、**P1-6 由「安卓独有」更正为「双端都缺」**）；新增 P2-18（iOS 无 Wake Lock 无提示）、P3-11（存储表名与 D2 不一致）、P3-12（默认中心硬编码）；P0-1/P1-3 补入被删样式的原文与「直接恢复会看不见」的关键提醒；P1-6 补入行号、作者注释佐证与 Web 端证据 |
| v1.2 | 2026-12-13 | **阶段 0 执行与验证记录**：P0-1 / P0-2 / P1-1 / P1-2 状态改为「已修」并各补「修复记录」；§1.2 可用性评分补修复后实测；§8 阶段 0 表加状态列；**新增 §12 阶段 0 执行记录**（改动明细 / 验证结果 / 备份回滚 / 收尾）；§10.4 断言 4 修订为「仅统计可见图标」（`display:none` 按钮量出 0×0 属正常）；§11.1 补阶段 0 证据；§11.2 孤儿类名 12 → 8；P1-2 的上下文规则数由「6 处」订正为「7 处」（补 `.history-tool-btn .icon`）；`docs/UI设计提示词.md` 装饰行标注暂缓 |
| v1.3 | 2026-12-13 | **阶段 0 上线收尾**：commit `935ac67` 推送 `origin/main`，Pages 部署成功，线上 smoke 通过（§12.3）；4 条问题状态改为「已修（提交 935ac67）」；**老板决策：装饰层永久移除**，§3.1 P0-1 删除方案 A 与被删规则原文；**新增 P3-13**（本地未跟踪文档污染 Tailwind 扫描，导致本地 CSS 与 CI 产物不一致）；§10.4 断言 3 改用源码真实类名（`px-3 py-2.5 h-13`）；问题统计 40 → 41（P3 12 → 13） |
| v1.4 | 2026-12-13 | **阶段 1（进行中）**：S1-1 ~ S1-5 完成并本地验证（tsc 0 错误 / 167 全绿 / build 无警告 / 浏览器实测）；P1-3、P1-4、P1-5、P2-1、P2-2、P3-10 状态改为「已修（未提交）」；§3.2 P1-5 补「实际实现」；**订正 P2-2 修复要点里写反的 `matchPlan` 参数顺序**（实为 `(s, plan)`）；§8 阶段 1 由一行文字改为带状态列的表；**新增 §13 阶段 1 执行记录**；记录阶段 0 遗留缺陷（`style.css` 注释里出现 `*/` 打断 CSS 解析）及其修复 |
| v1.5 | 2026-12-13 | **阶段 1 收尾 + 本文档入库**：核对发现工作区已含 S1-6 ~ S1-10 的实现但文档仍写「未开始」，本轮补齐模块化（`router` / `rec-bar` / `storage-guard` / `download`）、8 个测试文件（167 → 231）、修掉新测试抓到的回顾页异步回调 bug；S1-6 ~ S1-10 状态改为「已完成」，P2-3/4/5/7/8、P3-1/2/3/4/9/13 状态改为「已修」，P2-13 改为「部分已修」；问题统计已修 10 → 21（总数 41 → 42，新增 P1-9）；§1.2 跳转逻辑 5.0 → 7.5、测试覆盖 6.5 → 7.5；§6.6、§11.1 按实测更新；§13 重写为完整执行记录；**线上冒烟发现并修复 P1-9（`sw.js` 混入 TS 注解导致 Service Worker 注册失败，提交 `265a47c`）**；本文档由未跟踪改为入库（同时消解 P3-13） |

### 11.6 自审记录（本文档的自我核查）

自审方法：把文档中的**每一条可验证断言**回到源码/工具输出复核，共核对 25 项，其中 7 项发现偏差并已修正（见 v1.1）。核对清单：

| 断言 | 核对方式 | 结果 |
|---|---|---|
| 测试 18 文件 / 167 用例全绿、tsc 0 错误 | `npm test`、`npm run lint` 实跑 | ✅ 属实 |
| 孤儿类名 12 个 | §10.3 脚本（排除 Tailwind 转义类） | ✅ 属实 |
| `* { margin:0; padding:0 }` 压死 Tailwind 间距 | 探针元素计算样式 + `#btn-export` 实测 22px | ✅ 属实 |
| 遮罩拦截点击 | 真实点击报错 + `elementFromPoint` | ✅ 属实 |
| 装饰层 952×2570 | `getBoundingClientRect` 实测 | ✅ 属实 |
| 根因提交 `0dae9d5` 及删除的规则数 | `git log -S` + `git show 0dae9d5^` | ✅ 属实（并补入规则原文） |
| 线上同病 | 抓取线上 CSS（同哈希 `index-DbpNh3mE.css`） | ✅ 属实 |
| `applyFix` debug 模式 2 次 `snapshot()` | `RecorderHub.kt:432/438` | ✅ 属实 |
| `flushNow()` 未加 `@Synchronized` | `RecorderHub.kt:373` 是唯一 `@Synchronized` | ✅ 属实 |
| 安卓等待态无取消 + 服务不释放 | `startPressed` 第 237 行起 + `stopKeepAliveService` 仅 247/318 两处 | ⚠️ v1.0 判为「安卓独有」，复核 `main.ts:258-272` 后确认 **Web 同样无取消**（只持有 Wake Lock），v1.1 已改为双端问题并补 Web 证据 |
| 安卓用系统年份 | `MainActivity.kt:250`、`RecordScreen.kt:206` | ✅ 属实 |
| 撤销无 UI 调用 | 全仓 `undo` 检索 | ✅ 属实 |
| 用户数据全部转义 | 34 处 `innerHTML` 注入点逐一核查 | ✅ 属实（表述已收紧为「注入点」） |
| 无 console/TODO 残留 | `Select-String` 全量检索 | ✅ 属实 |
| 依赖版本号 | `npm outdated` | ⚠️ v1.0 写错（把 latest 当 current），v1.1 已改 |
| 零测试模块数 | 测试文件 vs `src` 模块逐一比对 | ⚠️ v1.0 写 13，实为 14，v1.1 已改 |
| 存储表名 | `db.ts:19-25` | ⚠️ v1.0 未写实际表名，v1.1 已补并新增 P3-11 |
| 线上故障时长 | 追溯提交日期 | ⚠️ v1.0 表述过强，v1.1 改为「main 分支自 2026-08-14 起带病」 |
| 地图默认中心 | `map-ui.ts:40` | ⚠️ v1.0 表述为「老家」，v1.1 改为硬编码坐标 + 新增 P3-12 |
| 恢复 `.decor` 规则即可修复 | 核对 `.app-viewport` 背景 | ❌ v1.0 判断有误：不透明深色背景会盖住装饰层，v1.1 已补「直接恢复会看不见」及正确做法 |
| iOS Wake Lock 降级 | `main.ts:545-547` | ⚠️ v1.0 遗漏，v1.1 新增 P2-18 |
| 严重度分级是否合理 | 逐条问「丢数据吗 / 主流程不可用吗」 | ✅ P0 两条均为「主流程不可用」，P1 八条均为「核心功能受损」 |
| 修复方案是否可执行 | 每条是否给出文件 + 改法 + 验收 | ✅ 全部具备；P0-1/P1-3 额外给出可直接取回的原文 |
| 是否覆盖用户要求（代码 / 界面 / 跳转 / SPEC / 可维护） | 对照原始需求 | ✅ §3+§6 代码、§4 界面、§5 跳转、§8 路线图、§9 维护约定、§10 回归 |
| 是否有未验证却写成结论的内容 | 逐条标注 | ✅ 安卓全部标注「源码走查，未实机验证」；响应式/性能/破坏性场景在 §1.4 明确列为未做 |

---

## 12. 阶段 0 执行记录（2026-12-13）

> 本节是**可追溯档案**：阶段 0 改了什么、为什么这么改、怎么验证的、怎么回滚。后续阶段照此格式追加。

### 12.1 执行概览

| 项 | 内容 |
|---|---|
| 执行日期 | 2026-12-13 |
| 修复范围 | S0-1（P0-1）· S0-2（P0-2）· S0-3（P1-1）· S0-4（P1-2）共 4 条 |
| 改动文件 | `index.html`（+0 / −249）· `src/style.css`（+35 / −4）· `src/ui.ts`（+24 / −5）· `docs/UI设计提示词.md`（+1 / −1）；合计 +60 / −259 |
| 备份位置 | `D:\baibai-backup\2026-12-13-P0\`（修复前原文 + `修改日志.md`） |
| 验证结论 | **本地 + 线上全部通过**（tsc 0 错误 / 167 用例全绿 / build 成功 / 本地浏览器 §10.4 五条断言全 true / 抽屉开合与竞态实测 / 截图复检 / **线上 Pages 部署成功且 5 条断言全通过**） |
| 未完成 | 无（阶段 0 四条全部完成并上线）；S0-5 线上 smoke 已跑，见 §12.3 |
| 提交状态 | **已提交并推送**：commit `935ac67` → `origin/main`（2026-12-13），GitHub Pages 自动部署成功 |

### 12.2 逐条改动

#### ① `index.html` —— 删除装饰层（P0-1，方案 B）

- **改动**：删除整个 `<div class="decor">…</div>`（礼花 + 炮仗两个 SVG），文件由 267 行降到 18 行，`<body>` 下直接是 `<div id="app">加载中…</div>`。
- **为什么选方案 B**：方案 A（恢复被删的 4 条 `.decor*` 规则）在实测中已被否决——`.app-viewport` 现在有不透明 `#1c1917` 背景且在 DOM 中靠后，装饰层（`position:fixed; z-index:0`）会被完全盖住；而新版记录页是满屏地图（`#map` 实测 424×814 占满手机壳），移动端没有不遮挡内容的落点。
- **编码保护**：用 .NET `WriteAllText` + `UTF8Encoding($false)` 写回，保持**无 BOM + LF 换行**（与原文件一致），避免引入整文件 diff 噪音。
- **文档同步**：`docs/UI设计提示词.md` 的「装饰」行改为「暂缓（2026-12-13）」，写明原因与恢复条件（只能画在地图之外的留白区，桌面端手机壳外侧，移动端不做）。

#### ② `src/style.css` —— 三处

| 位置 | 改动 | 对应问题 |
|---|---|---|
| 顶部 `* { … }` | 整块移入 `@layer base { }` + 中文注释说明根因 | P1-1 |
| 新增 `.icon` 基础规则 | 放进 `@layer components { }`：`width:1em; height:1em; flex:none; display:inline-block; vertical-align:-0.125em` | P1-2 |
| `.drawer-backdrop` | 加 `pointer-events: none`；新增 `.drawer-container.is-open .drawer-backdrop { pointer-events: auto }` | P0-2 |

- `.icon` 用 `inline-block` 而非 `block` 的原因：`<button id="rv-opt" class="small">${ICONS.star}三线对比</button>` 这类「图标 + 文字」需要恢复同行（旧版 `.ghost/.secondary` 的 `inline-flex; gap:2px` 已被 `0dae9d5` 删除）。上下文规则（`.tab-icon .icon` 等）特异性更高，不受影响。
- `.icon` 放进 `@layer components` 而非未分层区的原因：**遵守本文档 §9.1 铁律 3**（禁止在未分层区域写会与 Tailwind 工具类冲突的属性）。分层后图标上将来挂 Tailwind 工具类（如 `size-5`）能正常覆盖；已有的 7 条上下文规则仍位于未分层区、优先级更高，行为不变（已实测复核：可见图标 12–17px、图标与文字同行）。

#### ③ `src/ui.ts` —— 抽屉状态机（P0-2）

- 两个遮罩标记移除写死的 `pointer-events-auto`；两个容器初始加 `aria-hidden="true"`。
- `openDrawer`：`classList.add('is-open')` + `removeAttribute('aria-hidden')`。
- `closeDrawer`：在 280ms 淡出定时器里 `classList.remove('is-open')` + `setAttribute('aria-hidden','true')`。
- **附带修复（竞态）**：新增 `drawerCloseTimers: Map<'plan'|'history', number>`；`openDrawer` 先 `clearTimeout` 撤销残留定时器，`closeDrawer` 覆盖旧定时器。修复前「开→关→开」快速连点，残留定时器会把刚打开的抽屉又关掉。
- 已确认 `plan-drawer.ts` / `history-drawer.ts` 无自己的开关逻辑，全部走 `ui.ts` 导出的 `openDrawer`/`closeDrawer`，无需同步改动。

### 12.3 验证结果

| 验证项 | 命令 / 方式 | 结果 |
|---|---|---|
| 类型检查 | `npm run lint`（`tsc --noEmit`） | ✅ 0 错误 |
| 单元测试 | `npm test` | ✅ 18 文件 / 167 用例全绿（与修复前基线一致） |
| 生产构建 | `npm run build` | ✅ 成功；`dist/index.html` 由 ~15 KB 降到 0.82 kB |
| §10.4 断言 1 首屏无滚动 | 浏览器 | ✅ `scrollHeight 883 === innerHeight 883`（修复前 3453） |
| §10.4 断言 2 关闭态遮罩不拦截 | 浏览器 | ✅ `elementFromPoint(#btn-start 中心).closest('#btn-start') !== null` |
| §10.4 断言 3 Tailwind 间距生效 | 浏览器探针 | ✅ `padding: 6px 12px` / `margin: 8px 12px`（修复前全 0） |
| §10.4 断言 4 图标尺寸 | 浏览器 | ✅ 可见图标 12–17px；3 个 `display:none` 按钮的 0×0 已按修订口径排除 |
| §10.4 断言 5 无横向滚动 | 浏览器 | ✅ `scrollWidth 967 === clientWidth 967` |
| 抽屉开合（真实点击） | 浏览器真实点击 | ✅ 点「拜年清单」可打开（遮罩 `pointer-events: auto`）→ 点遮罩可关闭 → 状态完整复位（`is-open` 移除 + `aria-hidden` 恢复） |
| 抽屉竞态 | 浏览器连点 | ✅ 「开→关→开」后抽屉保持打开 |
| 三线页 / 回顾页 | 浏览器 | ✅ 5 个图标 13×13（修复前 52×52）；`#rv-opt` 星标 13×13、按钮 93×36 |
| §10.3 孤儿类名 | PowerShell 脚本 | ✅ 12 → 8（4 个 `decor*` 消失），其余 8 个均属阶段 1 待修项 |
| 截图复检 | 浏览器截图 | ✅ 记录页首屏满屏地图、HUD/主按钮/备份/底栏均正常；清单抽屉正常 |
| **线上 smoke（§10.6）** | 推送后抓取线上产物 + 浏览器实测 | ✅ Pages 部署成功（run `935ac67`，conclusion=success）；线上 CSS 由 `index-DbpNh3mE.css` 换成 `index-url_aYQc.css`；`index.html` 812 字符（修复前 ~15 KB）、**不含** `decor-firework`；CSS **不含** `.decor`、**含** `@layer base` / `@layer components{.icon}` / `.drawer-container.is-open .drawer-backdrop`；浏览器 5 条断言：首屏无滚动 ✅、遮罩不拦截 ✅、间距生效 ✅（`px-3 py-2.5 h-13` → `10px 12px` / `52px`）、图标 12–17px ✅、无横向滚动 ✅ |

**验证中发现但未修（均属阶段 1，非阶段 0 范围）**：

- **P1-4「家」标签不可见**：复测确认仍存在，且根因与 SPEC 诊断一致——回顾页 `.node.home text { fill:#fff }`（`style.css:984`）把字画在圆圈**上方**（`review-ui.ts:159` 的 `y = pr.y - 16`）→ 白字落在米白画布上；三线页 `.node.lit circle { fill:#fff }`（`style.css:1233`）覆盖 `.node.home circle { fill:#e8a23d }`（`style.css:979`）→ 家圆变白底 + 白字。→ S1-2。
- **P1-3 历史页几乎无样式**：复测确认仍存在（`#h-back` / `#h-demo` 仍是裸文本按钮）。→ S1-1。
- **P3-13（新增）本地文档污染 Tailwind 扫描**：线上 smoke 时发现断言 3（`p-4 m-2` 探针）在本地通过、线上失败。排查确认：Tailwind v4 自动扫描项目根下未被 gitignore 的文本文件，本地未跟踪的 `docs/项目深度审核SPEC.md` 里写了 `m-2`，于是本地 `dist` 生成了 `.m-2`、CI 产物没有。**线上间距本身正常**（`px-3 py-2.5 h-13` 探针实测 `10px 12px` / `52px`）。已修订 §10.4 断言 3 只用源码真实类名。

### 12.4 备份与回滚

```powershell
# 备份目录（含修复前原文 + 修改日志 + 完整补丁）
D:\baibai-backup\2026-12-13-P0\
  index.html  src\style.css  src\ui.ts  docs\UI设计提示词.md
  修改日志.md  阶段0-改动.patch

# 回滚单个文件
Copy-Item D:\baibai-backup\2026-12-13-P0\index.html D:\baibai-main\index.html -Force

# 或整体回滚（丢弃阶段 0 全部改动）
git -C D:\baibai-main checkout -- index.html src/style.css src/ui.ts "docs/UI设计提示词.md"

# 或用补丁反向回滚
git -C D:\baibai-main apply -R D:\baibai-backup\2026-12-13-P0\阶段0-改动.patch
```

修复前文件 SHA256（前 16 位）：`index.html` `7E66C9E2DA0837F1` · `src/style.css` `84A94F80093E19BD` · `src/ui.ts` `195A16A91F1F6E33` · `docs/UI设计提示词.md` `286E46CA181F8178`。

### 12.5 阶段 0 收尾（已完成）

1. **已提交并推送**：commit `935ac67` → `origin/main`（2026-12-13），GitHub Pages 自动部署成功，线上已恢复可用（§12.3 线上 smoke）。
2. **装饰层取舍已定**：老板确认（2026-12-13）**装饰层永久移除**，不保留「桌面端画在壳外留白」的备选方案。§3.1 P0-1 的方案 A 与被删规则原文已从本文档删除（需要时仍可 `git show 0dae9d5^:src/style.css` 取回）。
3. **提交范围**：只提交了 4 个修复文件（`index.html` / `src/style.css` / `src/ui.ts` / `docs/UI设计提示词.md`）。本 SPEC 文档**未入库**（`docs/项目深度审核SPEC.md` 仍为未跟踪），是否随仓库维护由老板决定。

---

## 13. 阶段 1 执行记录（2026-12-13，已完成并推送）

### 13.1 执行概览

- **基线**：`HEAD = 935ac67`（阶段 0）。阶段 1 分两轮完成：**第一轮**（S1-1 ~ S1-5，8 个文件 +214 / −62）当时只做了本地验证、未提交；**第二轮**核对时发现工作区里其实已有 S1-6 ~ S1-10 的实现，但文档、备份与测试都没跟上（文档仍写「未开始」，旧备份只覆盖 8 个文件、漏了 `db.ts` / `history-drawer.ts` / `manifest.webmanifest`），本轮补齐模块化、测试、实测、文档与提交。
- **完成范围**：S1-1 ~ S1-10 全部完成（10 项）。
- **提交**：`d293062`（阶段 1 功能）· `f654b2e`（模块化）· `0b8332b`（回顾页异步回调修复）· `102aab7`（测试 167 → 229）· `265a47c`（线上冒烟发现的 SW 修复，见 ⑬）· 文档同步提交（本文件）。
- **改动量**：11 个既有文件 +639 / −170；新增 4 个模块 + 8 个测试文件 + 本文档；另有 `public/sw.js` 1 行修复（⑬）。
- **备份**：`D:\baibai-backup\2026-12-13-P1\`（第一轮）· `D:\baibai-backup\2026-12-13-P1b\`（第二轮：重构前快照 + 补丁 + 本轮完成态 + `修改日志.md`）。

### 13.2 逐条改动

#### ① S1-1 历史页样式补齐（P1-3，顺带 P3-10）· `src/history-ui.ts` + `src/style.css`

- `history-ui.ts` 改为与清单页/回顾页同族结构：标题栏 `.bar` + `.bar-title`、按钮行 `.pctrl`、提示 `.hint`，新增 `import { ICONS }`。
- 空态改为 `.history-empty`：28px 时钟图标 + 日期感知文案（1–2 月「大年初一，出发！」，其余「还没有记录。开始第一次拜年记录吧！」）。
- `style.css` 补回 `.ghost.small` / `.h-summary`（含 `:empty{display:none}`）/ `.year-card` / `.trend` / `.trend-title` / `.trend svg` / `.history-empty`。

#### ② S1-2 家标签可见（P1-4）· `src/review-ui.ts` + `src/style.css`

- 回顾页 `homeSvg` 文字由 `y = pr.y - 16`（圆上方）改为 `y = pr.y + 5.5`（画进金色圆内，与三线页一致）。
- `style.css` 在 `.node.lit circle` **之后**新增 `.node.home.lit circle { fill:#e8a23d; stroke:#d97706 }`（两条规则同特异性，写在后面者胜）。

#### ③ S1-3 清单抽屉定位导航（P1-5）· `src/plan-drawer.ts` + `src/ui.ts` + `src/map-ui.ts` + `src/main.ts`

详见 §3.2 P1-5 的「实际实现」。要点：回调改为 `onFocusPlanItem(item, index)`；`focusPoint(pos, label)` 取代 `focusNode(no)`（后者随唯一调用方一起删除）；无坐标项禁用 + 说明；`main.ts` 兜底 toast；删除「路线已优化规划」。

#### ④ S1-4 `updatedAt` 与缓存（P2-1）· `src/review-ui.ts`

`mutate()` 统一 `s = { ...next, updatedAt: Date.now() }` 后再 `onSave`——一处覆盖改名/合并/拆分/剔点全部编辑动作，`statFor` 的缓存键 `${s.id}:${s.updatedAt}` 因此能正确失效。

#### ⑤ S1-5 清单匹配改 `matchPlan`（P2-2）· `src/plan-drawer.ts`

渲染与徽标统一走 `matchPlan(s, plan)`；未拜访项取 `match.missing`，编号用 `planItems.indexOf(item)` 反查下标。**不能给 `MatchResult` 加字段**（`tests/plan.test.ts:113` 用 `toEqual` 严格断言整个返回对象）。

#### ⑥ 附带修复：阶段 0 遗留的 CSS 注释打断解析 · `src/style.css`

阶段 0 写的注释含 `p-*/px-*/py-*` 这类写法，第一个 `*/` 会提前结束注释、后面的文本变成非法 CSS，`npm run build` 每次报 `Unexpected token Delim('*')`。改写注释后构建无警告，产物里 `@layer base { * { … } }` 正常出现（修复前被吞掉），Tailwind 间距工具类照常生效。

#### ⑦ S1-6 hash 路由 + 返回栈（P2-3 / P2-4）· `src/main.ts` → `src/router.ts`

5 个视图各占一个地址（`#/record`、`#/plan`、`#/history`、`#/review/:id`、`#/lines/:id`），`pushState` 压栈 + `popstate` 回退；刷新按地址还原视图；深链可直接进某场回顾。地址解析改为**整段匹配**并兜住 `decodeURIComponent` 的抛错，坏地址 / 未知地址 / 残缺地址一律回记录页，不白屏；会话不存在时 `replaceState` 到 `#/record`。`db.ts` 配套新增 `getSession(id)`，深链 / 后退回回顾页时按 id 取单场，不再整库拉取。

#### ⑧ S1-7 记录中状态条（P2-5）· `src/main.ts` → `src/rec-bar.ts`

录制中切到清单页 / 历史页时，顶部常驻状态条「记录中 · 已拜访 N 户」，带「暂停 / 继续」「结束」两个入口；`body.rec-bar-on` 给全屏页让出顶部空间（页头不被遮挡）；录制结束后自动隐藏。

#### ⑨ S1-8 导出吊销延迟（P2-8）· `src/main.ts` → `src/download.ts`

`URL.revokeObjectURL` 由「点击后立刻」改为**延迟 10 秒**（Safari / iOS 立即吊销会下载失败）；多次导出互不干扰。

#### ⑩ S1-9 存储持久化（P2-7）· `src/main.ts` → `src/storage-guard.ts`

启动时 `navigator.storage.persist()` 申请持久化；`estimate()` 占用率 > 80% 时提示导出备份；API 缺失或抛错时按「未持久化」静默降级，不影响启动。

#### ⑪ S1-10 文案与孤儿类名（P3-1/2/3/4/9）· 多处

历史抽屉汇总由「N 年」改为按 `year` 去重后计「N 场」；无定位时待机文案改「待机就绪 · 未开始定位」；`manifest.webmanifest` 的 `background_color` 与 `body` 统一为 `#1c1917`（消除启动闪白）；记录页双入口文案统一；`island-text` 从标记删除、`actual-card` / `ready` 补规则，§10.3 脚本实测孤儿类名 = 0。

#### ⑫ 本轮模块化、测试与附带修复（提交 `f654b2e` / `0b8332b` / `102aab7`）

- `main.ts` 原本把路由解析、历史栈、状态条 DOM、存储申请、导出下载全部内联在顶层，既无法单测，也被细节淹没。按职责拆成 `router.ts` / `rec-bar.ts` / `storage-guard.ts` / `download.ts` 四个可单测模块，`main.ts` 只保留接线。
- 新增 7 个测试文件（`router` 28 / `rec-bar` 10 / `storage-guard` 8 / `download` 3 / `history-drawer` 3 / `manifest` 2 / `main-wiring` 6），`db.test.ts` 补 `getSession`，`ui-smoke.test.ts` 补 P3-2 / P3-9 文案断言，合计 167 → 229。
- `main-wiring.test.ts` 用 jsdom + fake-indexeddb + 可编程假定位**真实导入 `main.ts`**，以 DOM click 走通「启动 → 深链 → 坏地址 → 缺失会话 → 抽屉 → 清单 → 应用内返回 → 录制 → 状态条 → 暂停 / 继续 / 回记录页 / 结束 → 回顾页 → 三线 → 返回栈」。
- 这套测试抓到一条 SPEC 原 41 条之外的 bug：回顾页 `renderPlanSection` / `renderNameSection` 在 `loadPlan` / `loadPrev` 异步返回后，若用户已切到三线页或返回，会向已被其他视图接管的 root 写 DOM 并抛未捕获异常（线上表现为误弹「出错了」）。两处加挂载检查后不再有 unhandled rejection（提交 `0b8332b`）。

#### ⑬ 线上冒烟发现的附带修复：Service Worker 注册失败（P1-9，提交 `265a47c`）

线上冒烟时控制台报 `[sw] ServiceWorker script evaluation failed`：`public/sw.js:37` 混入了 TypeScript 返回类型注解（`async function trimTiles(): Promise<void>`），浏览器在注册阶段直接抛 `SyntaxError`，导致 PWA 离线缓存 / 瓦片预载 / 断网兜底全部失效。`HEAD`（`935ac67`）就已存在，非本轮引入；`npm run build` 与单测都抓不到（开发环境不注册 SW，产物也不做语法校验）。删掉注解，并新增 `tests/sw.test.ts` 用 `new Function(src)`（只编译不执行）做语法闸门。详见 §3.2 P1-9。

### 13.3 验证结果

| 验证项 | 方式 | 结果 |
|---|---|---|
| 类型检查 / lint | `npx tsc --noEmit`、`npm run lint` | ✅ 0 错误 |
| 单元测试 | `npm test` | ✅ **26 文件 / 231 用例全绿**（第一轮 167；本轮 +64，其中 `102aab7` +62、`265a47c` +2） |
| 生产构建 | `npm run build` | ✅ 成功且**无警告**（注释修复后） |
| S1-1 历史页 | 浏览器实测 | ✅ 4 个按钮均有按钮外观；年卡 448×44；趋势图容器 448×129 + SVG 422×84；空态图标 28px；无横向滚动 |
| S1-2 家标签 | 浏览器实测 | ✅ 回顾页 `insideCircle:true` + 金色圆白字；三线页总览/推演两种状态均可见 |
| S1-3 定位导航 | 浏览器**真实点击** | ✅ 抽屉关闭；定位针中心 (640,480) = 地图中心 (640,480)；tooltip「4. 四姨家」；瓦片切到目标区域；无坐标项按钮禁用且点击无回调 |
| S1-4 / S1-5 | 单测断言 | ✅ 改名后 `updatedAt` 变大；错位清单的待拜访下标为 `['0','1','10']`（索引逻辑会给出 `8/9/10`） |
| S1-6 路由 / 返回栈 | 浏览器实测 | ✅ 见 §11.1：空地址落 `#/record`、抽屉→清单→后退回 `#/record`、历史页刷新保持、坏地址回记录页不白屏、缺失会话 replace 为 `#/record` |
| S1-7 记录中状态条 | 浏览器实测（主世界注入假定位） | ✅ 显隐、位置、背景、页头避让均符合预期；暂停 / 继续 / 结束端到端可用（结束→确认→强制结束→回顾页） |
| S1-8 / S1-9 | 单测断言 | ✅ 导出延迟 10s 吊销、多次导出互不干扰；持久化申请幂等、> 80% 提示、API 缺失静默降级 |
| S1-10 | §10.3 脚本 + 单测 | ✅ 孤儿类名 0；「N 场」、待机文案、双入口文案、manifest 底色均有断言 |
| §10.4 五条回归断言 | 浏览器实测 | ✅ 全部通过（无整页滚动 / 开始按钮中心命中自身 / `px-3 py-2.5 h-13` → `10px 12px` + `52px` / 17 个图标 12–17px / 无横向滚动） |
| 线上站点 | §10.6 smoke（浏览器打开线上地址） | ✅ 通过：线上产物已含阶段 1 代码（`rec-bar` / `#/record` / 待机文案）；§10.4 五条断言全通过；坏地址不白屏、缺失会话 replace 为 `#/record`、历史页后退回 `#/record` 均在线上复现；`sw.js` 修复后 Service Worker 注册成功（`activated` + `controller` 就绪、缓存 `baibai-v5` 已建、控制台无 `[sw]` 报错）。**注意**：线上产物哈希与本地 Windows 构建不同（CI 在 Linux 构建，且本文档入库会改变 Tailwind 扫描范围），验收以产物内容与行为断言为准，不比哈希 |

浏览器实测用的会话与清单是注入 IndexedDB 的测试数据（3 节点 + 5 项清单），验证后随会话丢弃，不污染仓库。

### 13.4 备份与回滚

```powershell
# 第一轮备份（S1-1 ~ S1-5：修复前原文 + 修改日志 + 补丁）
D:\baibai-backup\2026-12-13-P1\
  src\history-ui.ts  src\main.ts  src\map-ui.ts  src\plan-drawer.ts
  src\review-ui.ts   src\style.css  src\ui.ts    tests\ui-smoke.test.ts
  修改日志.md  阶段1-改动.patch

# 第二轮备份（本轮重构前快照 + 补丁 + 本轮完成态 + 修改日志）
D:\baibai-backup\2026-12-13-P1b\
  src\（11 个既有文件的重构前状态）  public\manifest.webmanifest  tests\ui-smoke.test.ts
  阶段1-全量改动-S1-1至S1-10.patch   修改日志.md
  本轮完成态\（23 个文件的最终状态，含 4 个新模块与 7 个新测试）

# 整体回滚阶段 1（已推送 → 用 revert 留痕，按时间倒序）
git -C D:\baibai-main revert --no-edit 265a47c 102aab7 0b8332b f654b2e d293062

# 只回到阶段 0 的文件状态（不推荐，会与远端分叉）
git -C D:\baibai-main checkout 935ac67 -- src public tests

# 或用第一轮补丁反向回滚（可先 --check 预演）
git -C D:\baibai-main apply --check --reverse D:\baibai-backup\2026-12-13-P1\阶段1-改动.patch
git -C D:\baibai-main apply --reverse D:\baibai-backup\2026-12-13-P1\阶段1-改动.patch
```

修复前 SHA256（前 16 位）：`history-ui.ts` `3C85E2D8341DCD3C` · `main.ts` `A90211699B0FD24C` · `map-ui.ts` `57832AB207E2ECDF` · `plan-drawer.ts` `F886ED77B988873A` · `review-ui.ts` `BDB4C6D84774B304` · `style.css` `4AAD4C846DF79F69` · `ui.ts` `9D5594D46C3ABE61` · `tests/ui-smoke.test.ts` `05DD3119DE6C4D75`。

### 13.5 阶段 1 收尾（已完成）

1. **已提交并推送**：`d293062` / `f654b2e` / `0b8332b` / `102aab7` / `265a47c` 已上 `origin/main`，文档同步提交随后推送。推送触发 GitHub Pages 部署（两次均 `completed / success`），部署后已重跑 §10.6 线上 smoke（结果见 §13.3 最后一行）。
2. **SPEC 文档已入库**：`docs/项目深度审核SPEC.md` 由未跟踪改为随仓库提交（同时消解 P3-13 的本地 / CI 扫描漂移）。
3. **阶段 1 无剩余项**：S1-1 ~ S1-10 全部完成并验证；线上冒烟额外发现并修复 P1-9（⑬）。下一阶段为 **阶段 2 · 质量基建**（§8），未开始。
4. **未触碰的部分**：本轮没有改动 `android/`，没有安装 Android Studio（老板明确要求：电脑内存紧张），安卓相关结论仍全部来自源码走查。

