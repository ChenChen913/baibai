/** M1 记录页界面：全景智驾地图 + 黄金双层底栏 + 顶部悬浮看板 + 实时抽屉 */

import type { Mode, SessionData } from './state.js';
import { ICONS } from './icons.js';
import { launchConfetti } from './confetti.js';
import type { Plan, PlanItem } from './plan.js';
import { buildEdges } from './track.js';
import { showToast } from './dialog.js';
import { createPlanDrawer } from './plan-drawer.js';
import { renderHistoryDrawer } from './history-drawer.js';

export interface UiCallbacks {
  onStart(): void;
  onPause(): void;
  onResume(): void;
  onFinish(): void;
  onMode(m: Mode): void;
  onExport(): void;
  onHistory(): void;
  onPlan(): void;
  onFeedbackToggle(): void;
  onDatePick(): void;
  onPreload(): void;
  onRecenter?(): void;
  onFitBounds?(): void;
  onLayerSwitch?(): void;
  /** P1-5：清单未拜访项的「定位导航」——按清单项（有坐标才可点）触发 */
  onFocusPlanItem?(item: PlanItem, index: number): void;
  onAddHouse?(): void;
  onImportPlan?(): void;
  onSelectHistory?(id: string): void;
  onDemoHistory?(): void;
  onImportJson?(file: File): void;
  onShowAllHistory?(): void;
}

export interface Ui {
  render(
    s: SessionData | null,
    elapsedMs: number,
    gpsInfo?: { acc: number | null; waiting: boolean },
  ): void;
  setPlan(plan: Plan | null): void;
  setHistorySessions(sessions: SessionData[], statsMap?: Map<string, string>): void;
  openDrawer(type: 'plan' | 'history'): void;
  closeDrawer(type: 'plan' | 'history'): void;
  toast(msg: string): void;
  setFeedbackOn(on: boolean): void;
  setDateLabel(label: string): void;
}

const STATE_LABEL: Record<string, string> = {
  IDLE: '待机就绪',
  WALKING: '行进记录中',
  PAUSED: '进门拜年中',
  FINISHED: '拜年已完成',
};

function fmt(ms: number): string {
  const s = Math.floor(ms / 1000);
  const h = String(Math.floor(s / 3600)).padStart(2, '0');
  const m = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${h}:${m}:${ss}`;
}

/**
 * E-3：实走总距离（km）——与成绩单/历史列表同源（buildEdges 的平滑链）。
 * 记录页每秒 render 一次，用 (会话 id, 点数, 更新时间, 户数) 做键缓存：
 * 只有真正来了新的入库点或状态变化才重算，暂停/静止期间零开销。
 */
let distCacheKey = '';
let distCacheKm = 0;
function distKmOf(s: SessionData | null): number {
  if (!s || s.points.length < 2) return 0;
  const key = `${s.id}|${s.points.length}|${s.updatedAt}|${s.nodes.length}`;
  if (key !== distCacheKey) {
    distCacheKm = buildEdges(s).reduce((sum, e) => sum + e.distM, 0) / 1000;
    distCacheKey = key;
  }
  return distCacheKm;
}

export function mountUi(root: HTMLElement, cb: UiCallbacks): Ui {
  root.innerHTML = `
    <div class="app-viewport">
      <!-- 手机外框拟态 (桌面居中，移动端 100% 满屏) -->
      <div class="phone-mockup">
        <!-- 灵动岛 (顶部美学胶囊) -->
        <div class="island">
          <span class="island-dot"></span>
          <span id="island-text">GPS 定位已锁定</span>
        </div>

        <!-- 1. 底层 100% 满屏地图容器 -->
        <div id="map" class="map-viewport"></div>

        <!-- 2. 顶部悬浮看板 (Top HUD) -->
        <div class="top-hud-container pointer-events-none">
          <div class="pointer-events-auto space-y-2">
            <!-- 顶栏：品牌 + 实时 GPS 状态 + 提示音与日期 -->
            <div class="hud-top-bar">
              <div class="glass-hud hud-brand-chip">
                <div class="brand-badge-icon">${ICONS.fire}</div>
                <span class="brand-title font-cny-serif">拜拜</span>
                <button id="btn-date" class="date-chip-btn" aria-label="选择拜年日期">大年初一</button>
              </div>

              <div class="flex items-center gap-1.5">
                <button id="btn-feedback" class="glass-hud hud-icon-btn" aria-label="提示音与震动切换">
                  ${ICONS.bell}
                </button>
                <div id="gps-badge" class="glass-hud gps-pill">
                  <span class="gps-dot"></span>
                  <span id="gps-text">±3m 良好</span>
                </div>
              </div>
            </div>

            <!-- 数据聚合卡片 (Glass Dashboard) -->
            <div class="glass-hud hud-dashboard">
              <div class="dashboard-grid">
                <!-- 拜访进度 -->
                <div class="dash-item border-r border-stone-200/80">
                  <div class="dash-val-row">
                    <span id="stat-count" class="dash-val-main text-red-600">0</span>
                    <span id="stat-plan-total" class="dash-val-sub">/0户</span>
                  </div>
                  <div class="dash-label">已拜访</div>
                </div>

                <!-- 记录时间 -->
                <div class="dash-item border-r border-stone-200/80">
                  <span id="stat-time" class="dash-val-main font-mono text-stone-800">00:00:00</span>
                  <div class="dash-label">记录用时</div>
                </div>

                <!-- 距离 -->
                <div class="dash-item">
                  <div class="dash-val-row">
                    <span id="stat-dist" class="dash-val-main text-stone-800">0.0</span>
                    <span class="dash-val-sub">km</span>
                  </div>
                  <div class="dash-label">实走距离</div>
                </div>
              </div>

              <!-- 动态指示小条 (Sub Banner) -->
              <div class="hud-sub-banner">
                <div class="banner-status-wrap">
                  <span class="status-pulse-dot" id="banner-dot"></span>
                  <span id="banner-text" class="banner-text">从家门口出发，按「开始拜年」</span>
                </div>
                <button id="btn-banner-plan" class="banner-link-btn">
                  <!-- P3-9：与底栏「拜年清单」统一文案（原「清单对表」），两个入口指向同一个抽屉 -->
                  <span>拜年清单</span> <span class="text-[9px]">›</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- 3. 地图悬浮工具栏 (右侧快捷操作) -->
        <div class="map-floating-tools">
          <button id="map-recenter" title="定位回中" class="glass-hud map-tool-btn" aria-label="定位回中">
            ${ICONS.crosshair}
          </button>
          <button id="map-fit" title="总览全路线" class="glass-hud map-tool-btn" aria-label="总览全路线">
            ${ICONS.route}
          </button>
          <button id="map-layer-toggle" title="切换卫星/矢量地图" class="glass-hud map-tool-btn" aria-label="切换图层">
            ${ICONS.layers}
          </button>
          <button id="map-preload" title="离线预载周边地图" class="glass-hud map-tool-btn" aria-label="预载周边">
            ${ICONS.download}
          </button>
        </div>

        <!-- 4. 底部高级控制座舱 (Bottom Cockpit) -->
        <div class="bottom-cockpit-container pointer-events-none">
          <div class="pointer-events-auto space-y-2">
            
            <!-- ① 核心操作三连键 (Tier 1: Major Actions) -->
            <div class="tier1-actions">
              <!-- 结束拜年 (左侧辅助键) -->
              <button id="btn-finish" class="btn-sub-action h-13 px-3 rounded-2xl flex flex-col items-center justify-center text-stone-700 hover:text-red-600 transition" title="结束本次拜年">
                <div class="text-sm text-red-600">${ICONS.flag}</div>
                <span class="text-[10px] font-black mt-0.5 text-stone-700">结束复盘</span>
              </button>

              <!-- 核心大主按键 (中间主行动点，触控主热区) -->
              <button id="btn-start" class="btn-cny-cta flex-1 h-13 rounded-2xl text-white font-black flex items-center justify-center gap-2.5 shadow-xl">
                <div class="w-7 h-7 rounded-full bg-white/20 flex items-center justify-center text-sm">
                  ${ICONS.play}
                </div>
                <div class="text-left">
                  <div class="text-base font-black leading-tight tracking-wide">开始拜年记录</div>
                  <div class="text-[9px] opacity-85 font-normal">开启 GPS 轨迹与到户记录</div>
                </div>
              </button>

              <button id="btn-pause" class="btn-cny-cta flex-1 h-13 rounded-2xl text-white font-black flex items-center justify-center gap-2.5 shadow-xl" style="display:none">
                <div class="w-7 h-7 rounded-full bg-white/20 flex items-center justify-center text-sm">
                  ${ICONS.house}
                </div>
                <div class="text-left">
                  <div class="text-base font-black leading-tight tracking-wide">到一户了 · 记录停留</div>
                  <div class="text-[9px] opacity-85 font-normal">点击自动标记到访并暂停</div>
                </div>
              </button>

              <button id="btn-resume" class="btn-cny-resume flex-1 h-13 rounded-2xl text-white font-black flex items-center justify-center gap-2.5 shadow-xl" style="display:none">
                <div class="w-7 h-7 rounded-full bg-white/20 flex items-center justify-center text-sm">
                  ${ICONS.arrowRight}
                </div>
                <div class="text-left">
                  <div class="text-base font-black leading-tight tracking-wide">拜完了 · 继续出发</div>
                  <div class="text-[9px] opacity-85 font-normal">恢复 GPS 轨迹录制</div>
                </div>
              </button>

              <!-- 导出数据 (IDLE 态下备用键) -->
              <button id="btn-export" class="btn-sub-action h-13 px-3 rounded-2xl flex flex-col items-center justify-center text-stone-700 transition" style="display:none" title="导出数据备份">
                <div class="text-sm text-stone-700">${ICONS.download}</div>
                <span class="text-[10px] font-black mt-0.5 text-stone-700">备份</span>
              </button>
            </div>

            <!-- ② 底部常驻功能导航坞 (Tier 2: Bottom Navigation Dock) -->
            <div class="glass-dock bottom-dock-bar">
              <!-- 走路模式 -->
              <button id="btn-walk" class="tab-item tab-active">
                <span class="tab-icon">${ICONS.walk}</span>
                <span class="tab-text">走路</span>
              </button>

              <!-- 骑车模式 -->
              <button id="btn-bike" class="tab-item text-stone-500">
                <span class="tab-icon">${ICONS.bike}</span>
                <span class="tab-text">骑车</span>
              </button>

              <!-- 清单按钮 -->
              <button id="btn-plan" class="tab-item text-stone-700 relative">
                <div class="relative inline-flex">
                  <span class="tab-icon text-amber-600">${ICONS.plan}</span>
                  <span id="plan-badge-dot" class="badge-dot-red" style="display:none"></span>
                </div>
                <span class="tab-text font-black">拜年清单</span>
              </button>

              <!-- 历史按钮 -->
              <button id="btn-history" class="tab-item text-stone-700">
                <span class="tab-icon text-stone-600">${ICONS.history}</span>
                <span class="tab-text font-black">往年历史</span>
              </button>
            </div>

          </div>
        </div>

        <!-- ==================== 抽屉 1：拜年清单 (Plan Drawer) ==================== -->
        <div id="drawer-plan" class="drawer-container pointer-events-none opacity-0" aria-hidden="true">
          <div id="drawer-plan-mask" class="drawer-backdrop"></div>
          <div class="drawer-panel pointer-events-auto">
            <div class="drawer-handle"></div>

            <div class="drawer-header">
              <div>
                <h3 class="drawer-title font-cny-serif">
                  <span>📋 新春拜年路线清单</span>
                  <span id="drawer-plan-badge" class="drawer-badge-red">0 已拜</span>
                </h3>
                <p class="drawer-subtitle">按规划顺序拜访，到户自动对表打勾</p>
              </div>
              <button id="btn-close-plan" class="drawer-close-btn" aria-label="关闭清单">
                ${ICONS.xmark}
              </button>
            </div>

            <!-- 清单列表项 -->
            <div id="drawer-plan-list" class="drawer-list-body">
              <div class="p-3 text-center text-xs text-stone-400">正在读取今年清单…</div>
            </div>

            <!-- 底部新增户数快捷按钮 -->
            <div class="drawer-footer-actions">
              <button id="btn-plan-add" class="btn-primary-action">
                ${ICONS.plus} 手动添加新拜访户
              </button>
              <button id="btn-plan-import" class="btn-secondary-action">
                📥 导入去年
              </button>
              <button id="btn-plan-return" class="btn-secondary-action">
                返回地图
              </button>
            </div>
          </div>
        </div>

        <!-- ==================== 抽屉 2：往年历史 (History Drawer) ==================== -->
        <div id="drawer-history" class="drawer-container pointer-events-none opacity-0" aria-hidden="true">
          <div id="drawer-history-mask" class="drawer-backdrop"></div>
          <div class="drawer-panel pointer-events-auto">
            <div class="drawer-handle"></div>

            <div class="drawer-header">
              <div>
                <h3 class="drawer-title font-cny-serif">
                  <span>📜 历年拜年记录与复盘</span>
                </h3>
                <p class="drawer-subtitle">查看往年轨迹回放、用时分析与路线优化收益</p>
              </div>
              <button id="btn-close-history" class="drawer-close-btn" aria-label="关闭历史">
                ${ICONS.xmark}
              </button>
            </div>

            <!-- 顶部操作行 -->
            <div class="history-quick-tools">
              <button id="btn-history-export" class="history-tool-btn">
                ${ICONS.download} 导出 JSON
              </button>
              <button id="btn-history-import" class="history-tool-btn">
                ${ICONS.upload} 导入 JSON
              </button>
              <button id="btn-history-demo" class="history-tool-btn font-bold text-amber-700">
                ✨ 生成演示数据
              </button>
              <input id="history-file-input" type="file" accept="application/json,.json" style="display:none"/>
            </div>

            <!-- 历年成绩单与趋势图 -->
            <div id="drawer-history-summary" class="history-summary-box"></div>

            <!-- 历史记录卡片列表 -->
            <div id="drawer-history-list" class="drawer-list-body">
              <div class="p-3 text-center text-xs text-stone-400">正在读取历史记录…</div>
            </div>

            <div class="drawer-footer-actions">
              <button id="btn-history-all" class="w-full py-2.5 rounded-xl bg-amber-500 text-white font-bold text-xs">
                查看全部历史 · 导出/导入
              </button>
              <button id="btn-history-return" class="w-full py-2.5 rounded-xl bg-stone-200 text-stone-700 font-bold text-xs">
                返回实时地图
              </button>
            </div>
          </div>
        </div>

      </div>
    </div>
  `;

  const $ = (id: string): HTMLElement => root.querySelector<HTMLElement>('#' + id)!;

  // 绑定主行动按键
  $('btn-start').addEventListener('click', () => {
    launchConfetti(25);
    cb.onStart();
  });
  $('btn-pause').addEventListener('click', () => cb.onPause());
  $('btn-resume').addEventListener('click', () => cb.onResume());

  // 结束复盘：单击即触发（与安卓端一致）——距 Home >20m 时由 confirm 弹窗二次确认，防误触
  $('btn-finish').addEventListener('click', () => cb.onFinish());

  // 工具栏与操作栏
  $('btn-export').addEventListener('click', () => cb.onExport());
  $('btn-walk').addEventListener('click', () => cb.onMode('walk'));
  $('btn-bike').addEventListener('click', () => cb.onMode('bike'));
  $('btn-plan').addEventListener('click', () => {
    openDrawer('plan');
    cb.onPlan();
  });
  $('btn-history').addEventListener('click', () => {
    openDrawer('history');
    cb.onHistory();
  });
  $('btn-banner-plan').addEventListener('click', () => {
    openDrawer('plan');
    cb.onPlan();
  });
  $('btn-feedback').addEventListener('click', () => cb.onFeedbackToggle());
  $('btn-date').addEventListener('click', () => cb.onDatePick());
  $('map-preload').addEventListener('click', () => cb.onPreload());

  // 地图悬浮工具按钮
  $('map-recenter').addEventListener('click', () => cb.onRecenter?.());
  $('map-fit').addEventListener('click', () => cb.onFitBounds?.());
  $('map-layer-toggle').addEventListener('click', () => cb.onLayerSwitch?.());

  // 抽屉展开/关闭
  // 附带修复：关闭是延时 280ms 执行的，若期间又打开，残留的定时器会把刚打开的抽屉重新关掉
  // （快速「开→关→开」必现）。这里统一登记/撤销定时器。
  const drawerCloseTimers = new Map<'plan' | 'history', number>();

  function openDrawer(type: 'plan' | 'history'): void {
    const drawer = $('drawer-' + type);
    if (!drawer) return;
    const pending = drawerCloseTimers.get(type);
    if (pending !== undefined) {
      window.clearTimeout(pending);
      drawerCloseTimers.delete(type);
    }
    drawer.classList.remove('pointer-events-none', 'opacity-0');
    // P0-2 修复：is-open 是遮罩可点性的唯一开关（见 style.css .drawer-container.is-open .drawer-backdrop）
    drawer.classList.add('is-open');
    drawer.removeAttribute('aria-hidden');
    const panel = drawer.querySelector<HTMLElement>('.drawer-panel');
    if (panel) panel.classList.add('drawer-open');
  }

  function closeDrawer(type: 'plan' | 'history'): void {
    const drawer = $('drawer-' + type);
    if (!drawer) return;
    const panel = drawer.querySelector<HTMLElement>('.drawer-panel');
    if (panel) panel.classList.remove('drawer-open');
    const prev = drawerCloseTimers.get(type);
    if (prev !== undefined) window.clearTimeout(prev);
    const timer = window.setTimeout(() => {
      drawerCloseTimers.delete(type);
      drawer.classList.add('pointer-events-none', 'opacity-0');
      // P0-2 修复：与淡出动画同步撤掉 is-open，遮罩立即恢复「不可点」
      drawer.classList.remove('is-open');
      drawer.setAttribute('aria-hidden', 'true');
    }, 280);
    drawerCloseTimers.set(type, timer);
  }

  $('btn-close-plan').addEventListener('click', () => closeDrawer('plan'));
  $('drawer-plan-mask').addEventListener('click', () => closeDrawer('plan'));
  $('btn-plan-return').addEventListener('click', () => closeDrawer('plan'));

  $('btn-close-history').addEventListener('click', () => closeDrawer('history'));
  $('btn-history-all').addEventListener('click', () => cb.onShowAllHistory?.());
  $('drawer-history-mask').addEventListener('click', () => closeDrawer('history'));
  $('btn-history-return').addEventListener('click', () => closeDrawer('history'));

  // 抽屉内事件
  $('btn-plan-add').addEventListener('click', () => cb.onAddHouse?.());
  $('btn-plan-import').addEventListener('click', () => cb.onImportPlan?.());
  $('btn-history-export').addEventListener('click', () => cb.onExport());
  $('btn-history-demo').addEventListener('click', () => {
    closeDrawer('history');
    cb.onDemoHistory?.();
  });

  const historyFileInput = $('history-file-input') as HTMLInputElement;
  $('btn-history-import').addEventListener('click', () => historyFileInput.click());
  historyFileInput.addEventListener('change', () => {
    const file = historyFileInput.files?.[0];
    if (file) {
      cb.onImportJson?.(file);
      historyFileInput.value = '';
    }
  });

  function setFeedbackOn(on: boolean): void {
    const btn = $('btn-feedback');
    btn.innerHTML = on ? ICONS.bell : ICONS.bellOff;
    btn.classList.toggle('off', !on);
    btn.setAttribute('aria-label', on ? '关闭提示音与震动' : '开启提示音与震动');
  }

  // E-20：toast 走全局实现（dialog.ts 的 showToast，挂 body）——
  // 页面内的 #toast 会随视图切换被销毁，导致跨页/全局异常提示静默消失

  let currentPlan: Plan | null = null;
  let lastNodeCount = 0;

  // E-11：清单抽屉的模板与内容指纹缓存拆到 plan-drawer.ts（render 每秒跑一次，只在数据真变时重建）
  const planDrawer = createPlanDrawer(
    {
      list: $('drawer-plan-list'),
      badge: $('drawer-plan-badge'),
      dot: $('plan-badge-dot'),
    },
    (item, index) => {
      closeDrawer('plan');
      cb.onFocusPlanItem?.(item, index);
    },
  );

  function render(
    s: SessionData | null,
    elapsedMs: number,
    gpsInfo?: { acc: number | null; waiting: boolean },
  ): void {
    const st = s?.state ?? 'IDLE';
    const acc = gpsInfo?.acc ?? null;
    const gpsBadge = $('gps-badge');
    const gpsText = $('gps-text');
    const islandText = $('island-text');

    if (acc !== null) {
      const roundedAcc = Math.round(acc);
      if (acc <= 10) {
        gpsBadge.className = 'glass-hud gps-pill good';
        gpsText.textContent = `±${roundedAcc}m 良好`;
        islandText.textContent = `GPS 锁定 · 精度 ±${roundedAcc}m`;
      } else if (acc <= 30) {
        gpsBadge.className = 'glass-hud gps-pill fair';
        gpsText.textContent = `±${roundedAcc}m 一般`;
        islandText.textContent = `GPS 良好 · 精度 ±${roundedAcc}m`;
      } else {
        gpsBadge.className = 'glass-hud gps-pill weak';
        gpsText.textContent = `网络 ±${roundedAcc}m`;
        islandText.textContent = `网络粗略定位 ±${roundedAcc}m`;
      }
    } else if (gpsInfo?.waiting) {
      gpsBadge.className = 'glass-hud gps-pill weak';
      gpsText.textContent = '搜星中…';
      islandText.textContent = '正在获取卫星定位…';
    } else {
      // P3-2：待机态还没有任何定位 fix，写「GPS 信号极佳」是误导
      gpsBadge.className = 'glass-hud gps-pill ready';
      gpsText.textContent = '未定位';
      islandText.textContent = '待机就绪 · 未开始定位';
    }

    const currentCount = s?.nodes.length ?? 0;
    if (currentCount > 0 && currentCount % 10 === 0 && currentCount !== lastNodeCount) {
      launchConfetti(35);
    }
    lastNodeCount = currentCount;

    // 拜访户数与计划数
    $('stat-count').textContent = String(currentCount);
    const planTotal = currentPlan?.items.length ?? 0;
    $('stat-plan-total').textContent = planTotal > 0 ? `/${planTotal}户` : '户';
    $('stat-time').textContent = fmt(elapsedMs);

    // 实走总距离（km）——与成绩单/历史列表同源：buildEdges 的平滑链。
    // E-3：修复前这里用未平滑的原始点逐段 haversine 累加，比成绩单偏大（实测 +6.2%），
    // 同一场记录在「记录页」与「复盘页」显示两个不同数字。
    // 结果按 (轨迹点数, 更新时间, 户数) 缓存——记录中每来一个入库点才重算一次。
    $('stat-dist').textContent = distKmOf(s).toFixed(2);

    // 动态 Banner 指示文案
    const bannerText = $('banner-text');
    const bannerDot = $('banner-dot');

    if (st === 'IDLE') {
      bannerText.textContent = gpsInfo?.waiting
        ? '正在获取定位中，请稍候…'
        : '待机就绪 · 点击开始拜年记录';
      bannerDot.className = 'status-pulse-dot bg-amber-500';
    } else if (st === 'WALKING') {
      const nextNo = currentCount + 1;
      const nextPlanItem = currentPlan?.items[currentCount];
      const targetName = nextPlanItem?.name ? `(${nextPlanItem.name})` : '';
      bannerText.textContent = `正在前往第 ${nextNo} 户 ${targetName} 中…`;
      bannerDot.className = 'status-pulse-dot bg-emerald-500 animate-pulse';
    } else if (st === 'PAUSED') {
      const curNo = currentCount;
      const curPlanItem = currentPlan?.items[currentCount - 1];
      const curName = curPlanItem?.name ? `(${curPlanItem.name})` : '';
      bannerText.textContent = `正在第 ${curNo} 户 ${curName} 停留喝茶/拜年中…`;
      bannerDot.className = 'status-pulse-dot bg-red-600 animate-pulse';
    } else {
      bannerText.textContent = '本次拜年已完成保存，可复盘对比路线！';
      bannerDot.className = 'status-pulse-dot bg-stone-400';
    }

    // 按钮显隐切换
    $('btn-start').style.display = st === 'IDLE' ? 'flex' : 'none';
    $('btn-pause').style.display = st === 'WALKING' ? 'flex' : 'none';
    $('btn-resume').style.display = st === 'PAUSED' ? 'flex' : 'none';
    $('btn-finish').style.display = st === 'WALKING' || st === 'PAUSED' ? 'flex' : 'none';
    $('btn-export').style.display = st === 'IDLE' || st === 'FINISHED' ? 'flex' : 'none';

    // 出行方式切换
    const canMode = !!s && (st === 'WALKING' || st === 'PAUSED');
    ($('btn-walk') as HTMLButtonElement).disabled = !canMode;
    ($('btn-bike') as HTMLButtonElement).disabled = !canMode;
    $('btn-walk').className = (s?.currentMode ?? 'walk') === 'walk'
      ? 'tab-item tab-active'
      : 'tab-item text-stone-500';
    $('btn-bike').className = s?.currentMode === 'bike'
      ? 'tab-item tab-active'
      : 'tab-item text-stone-500';

    planDrawer.render(s, currentPlan);
  }

  function setPlan(p: Plan | null): void {
    currentPlan = p;
    planDrawer.invalidate(); // 清单变化 → 下次 render 强制重建列表
  }

  function setHistorySessions(sessions: SessionData[], statsMap?: Map<string, string>): void {
    renderHistoryDrawer(
      $('drawer-history-list'),
      $('drawer-history-summary'),
      sessions,
      statsMap,
      (id) => {
        closeDrawer('history');
        cb.onSelectHistory?.(id);
      },
    );
  }

  function setDateLabel(label: string): void {
    $('btn-date').textContent = label;
  }

  return {
    render,
    setPlan,
    setHistorySessions,
    openDrawer,
    closeDrawer,
    toast: showToast,
    setFeedbackOn,
    setDateLabel,
  };
}

