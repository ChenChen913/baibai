/** M1 入口：状态机 + GPS + IndexedDB + UI 全流程接线（含 记录/历史/回顾 视图路由） */

import './style.css';
import 'leaflet/dist/leaflet.css';
import { RecorderState } from './state.js';
import { GpsTracker, type GpsErrorKind } from './gps.js';
import { mountUi, type Ui } from './ui.js';
import { mountMap, type MapController } from './map-ui.js';
import { mountReviewView } from './review-ui.js';
import { mountOptimizeView } from './optimize-ui.js';
import { mountPlanView } from './plan-ui.js';
import { mountHistoryView } from './history-ui.js';
import { generateDemoSession } from './demo.js';
import { analyze, analyzeSync, type AnalyzeResult } from './compute.js';
import type { SessionData } from './state.js';
import {
  clearActive,
  exportAllJson,
  getSession,
  importAllJson,
  listSessions,
  loadActive,
  loadPlan,
  saveActive,
  savePlan,
  saveSession,
} from './db.js';
import type { Fix } from './geo.js';
import { cnyLabel, fromDateStr, toDateStr } from './cny.js';
import type { Plan } from './plan.js';
import { preloadCoverage, preloadTileListFor } from './tiles.js';
// E-16：对话框与转义函数抽到公共模块（原先 main/ui/review-ui/optimize-ui/plan-ui 各自复制了一份）
import { confirmDialog, showToast } from './dialog.js';

const app = document.querySelector<HTMLElement>('#app')!;
const gps = new GpsTracker();

// 拜年日期（默认今天；用户可改——初一/初二/初三……哪一天拜年都行）
const BIZ_DATE_KEY = 'baibai_biz_date';
function loadBizDate(): Date {
  try {
    const s = localStorage.getItem(BIZ_DATE_KEY);
    if (s) {
      const d = fromDateStr(s);
      if (!Number.isNaN(d.getTime())) return d;
    }
  } catch {
    /* 存储不可用则忽略 */
  }
  return new Date();
}
let bizDate = loadBizDate();

/** P11：所有插入 innerHTML 的用户/外部数据一律转义（实现见 dialog.ts 的 esc） */
let recorder: RecorderState | null = null;
let pendingStart = false;
// 首个定位的缓冲：攒 3 个 fix（或 3 秒）取中位数定 Home——单个 fix 噪声大（±10m+）
const pendingFixes: Fix[] = [];
let pendingStartAt = 0;
// R9（定位只做一次）：最近一次 fix 到达时刻 + 缓存的 fix 本体——
// 再次点「开始」时若缓存够新（10 分钟内）直接复用定 Home，不再重新等待定位
let lastFixArrivedAt = 0;
// E-19：定位复用时效。原为 10 分钟——但复用是拿"上次的定位"直接当 Home，
// 若用户结束后已经走远（10 分钟足够骑车数公里），整场记录的 Home 都会错。
// 收紧到 3 分钟：既保住"结束一次再开始一次"的秒开体验（拜年场景通常间隔几分钟内），
// 又把"走远后 Home 定错"的风险压到步行 ~250m / 骑行 ~700m 以内。
const FIX_REUSE_MS = 3 * 60 * 1000;
let wakeLock: { release: () => Promise<void> } | null = null;
let view: 'record' | 'history' | 'review' | 'optimize' | 'plan' = 'record';
let mapCtrl: MapController | null = null;

const now = (): number => Date.now();
// D19 R3：震动 + 轻音效（默认开启，可关——P6）
const FEEDBACK_KEY = 'baibai_feedback';
const feedbackOn = (): boolean => {
  try {
    return localStorage.getItem(FEEDBACK_KEY) !== 'off';
  } catch {
    return true;
  }
};
const vibrate = (): void => {
  if (feedbackOn()) navigator.vibrate?.(50);
};
function beep(): void {
  if (!feedbackOn()) return;
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 880;
    gain.gain.value = 0.06;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.05);
    window.setTimeout(() => {
      void ctx.close();
    }, 200);
  } catch {
    /* 不支持音频则静默 */
  }
}

let gpsWatchdog: number | undefined;

/** 定位错误 → 用户能看懂的中文提示（之前静默吞掉是"手机无法定位"的元凶之一） */
function handleGpsError(kind: GpsErrorKind): void {
  if (view !== 'record') return;
  const tips: Record<GpsErrorKind, string> = {
    unsupported: '此浏览器不支持定位，请换系统浏览器（如 Safari / Chrome）打开',
    denied:
      '定位权限被拒绝：请点浏览器地址栏旁的锁形图标 → 允许定位，然后重新按「开始拜年」',
    unavailable:
      '无法获取定位：请确认系统定位服务已开启、人在开阔处；室内可能搜不到卫星',
    timeout:
      '定位超时：请到室外开阔处重试；若在微信内打开，请改用系统浏览器（微信内置浏览器常拦截定位）',
  };
  ui.toast(tips[kind]);
}

// P0：瓦片预载（覆盖 Home + 已访户 + 今年清单坐标；覆盖框变化时才自动重载，手动按钮随时可再触发）
let preloadedFor = '';
let planCache: Plan | null = null;

function preloadPoints(s: SessionData | null = null): { lat: number; lng: number }[] {
  const snap = s ?? recorder?.snapshot ?? null;
  const pts: { lat: number; lng: number }[] = [];
  if (snap && (snap.home.lat !== 0 || snap.home.lng !== 0)) pts.push(snap.home);
  if (snap) for (const n of snap.nodes) pts.push(n.pos);
  // 清单上的目标户可能在旧版 ±2.2km 半径之外——纳入覆盖框，走远也不出界
  for (const it of planCache?.items ?? []) if (it.pos) pts.push(it.pos);
  return pts;
}

function startTilePreload(points: { lat: number; lng: number }[]): void {
  const tiles = preloadTileListFor(points);
  const ctrl = navigator.serviceWorker?.controller;
  if (!ctrl) {
    ui.toast('离线预载需要 Service Worker（线上版本可用）');
    return;
  }
  if (tiles.length === 0) {
    ui.toast('还没有可预载的坐标');
    return;
  }
  ctrl.postMessage({ type: 'baibai-preload', tiles });
  ui.toast('正在预载周边地图（' + tiles.length + ' 张）…');
}

function maybePreloadTiles(s: SessionData | null = null): void {
  // 首次加载时 SW 可能还没接管页面：自动预载静默跳过，等手动按钮或下次进入
  if (!navigator.serviceWorker?.controller) return;
  const pts = preloadPoints(s);
  const cov = preloadCoverage(pts);
  if (!cov) return;
  // 覆盖框只在小数点后 4 位变化时才重载：新增就近户不会反复触发整批预载
  const key =
    cov.lat.toFixed(4) +
    ',' +
    cov.lng.toFixed(4) +
    ',' +
    cov.dLat.toFixed(4) +
    ',' +
    cov.dLng.toFixed(4);
  if (key === preloadedFor) return;
  preloadedFor = key;
  startTilePreload(pts);
}

/** 把当前会话状态同步到地图（轨迹/节点/Home/当前位置） */
function syncMap(): void {
  if (!mapCtrl || !recorder) return;
  const s = recorder.snapshot;
  // E-15：地图不画跳变点（它们入库只为回顾页展示/剔除）——段起点下标基于过滤后的数组
  const pts = s.points.filter((p) => !p.jump);
  const breaks: number[] = [];
  let curSeg = '';
  pts.forEach((p, i) => {
    if (p.seg !== curSeg) {
      breaks.push(i);
      curSeg = p.seg;
    }
  });
  mapCtrl.setTrack(pts.map((p) => p.pos), breaks);
  mapCtrl.setNodes(s.home, s.nodes);
  if (s.home.lat !== 0 || s.home.lng !== 0) maybePreloadTiles(s);
  // E-15：跟随目标取"非跳变"的最后一个点——否则地图会被拉到 900m 外的坏点位置
  const last = pts[pts.length - 1];
  if (last) mapCtrl.follow(last.pos.lat, last.pos.lng);
  else mapCtrl.follow(s.home.lat, s.home.lng);
}

function leaveRecord(): void {
  mapCtrl?.destroy();
  mapCtrl = null;
}

// ==================== P2-3 / P2-4：hash 路由 + 返回栈 ====================
// 5 个视图各占一个 hash：#/record、#/plan、#/history、#/review/<id>、#/optimize/<id>。
// 应用内跳转一律走 navigate()（pushState 压栈），应用内「返回」按钮与浏览器后退都落到
// popstate——修复前 5 个视图共用一个 URL：后退直接退出应用、刷新一律回记录页、无法深链。
type Route =
  | { view: 'record' }
  | { view: 'plan' }
  | { view: 'history' }
  | { view: 'review'; id: string }
  | { view: 'optimize'; id: string };

function parseRoute(hash: string): Route {
  const m = /^#\/(record|plan|history|review|optimize)(?:\/([^/?#]+))?/.exec(hash);
  const name = m?.[1];
  const id = m?.[2] ? decodeURIComponent(m[2]) : '';
  if (name === 'plan') return { view: 'plan' };
  if (name === 'history') return { view: 'history' };
  if ((name === 'review' || name === 'optimize') && id) return { view: name, id };
  return { view: 'record' }; // 未知 / 残缺地址一律回记录页，绝不白屏
}

function routeHash(r: Route): string {
  return r.view === 'review' || r.view === 'optimize'
    ? `#/${r.view}/${encodeURIComponent(r.id)}`
    : `#/${r.view}`;
}

/** 当前条目的栈深：0 = 入口（刷新 / 深链 / 手改地址栏），应用内跳转逐层 +1 */
function navIdx(): number {
  const st = history.state as { idx?: number } | null;
  return typeof st?.idx === 'number' ? st.idx : 0;
}

/** 应用内跳转：压一条历史记录再渲染；replace=true 用于「原地换视图」（不留下可后退的旧条目） */
function navigate(r: Route, replace = false): void {
  const hash = routeHash(r);
  if (location.hash !== hash) {
    if (replace) history.replaceState({ idx: navIdx() }, '', hash);
    else history.pushState({ idx: navIdx() + 1 }, '', hash);
  }
  applyRoute();
}

/** 应用内「返回」：有上一条就交给浏览器后退（与系统返回键同一条路），否则回记录页 */
function goBack(): void {
  if (navIdx() > 0) history.back();
  else navigate({ view: 'record' });
}

/** 最近渲染过的 hash：同一次跳转 popstate 与 hashchange 会各触发一次，第二次直接跳过 */
let appliedHash = '';

function applyRoute(): void {
  const hash = location.hash || '#/record';
  if (hash === appliedHash) return;
  appliedHash = hash;
  const r = parseRoute(hash);
  if (r.view === 'record') renderRecord();
  else if (r.view === 'plan') renderPlan();
  else if (r.view === 'history') void renderHistory();
  else void openSession(r.id, r.view);
}

/** 回顾 / 三线页要会话本体：先看内存缓存（演示会话不落库、编辑中的会话以内存为准），再查库 */
const SESSION_CACHE_MAX = 4;
const sessionCache = new Map<string, { sess: SessionData; persist: boolean }>();

function rememberSession(sess: SessionData, persist: boolean): void {
  sessionCache.delete(sess.id);
  sessionCache.set(sess.id, { sess, persist });
  while (sessionCache.size > SESSION_CACHE_MAX) {
    const oldest = sessionCache.keys().next().value;
    if (oldest === undefined) break;
    sessionCache.delete(oldest);
  }
}

async function openSession(id: string, target: 'review' | 'optimize'): Promise<void> {
  let hit = sessionCache.get(id) ?? null;
  if (!hit) {
    try {
      const found = await getSession(id);
      if (found) hit = { sess: found, persist: true };
    } catch (e) {
      console.warn('[db]', e);
    }
  }
  if (!hit) {
    showToast('这条记录已不存在（可能已被删除或覆盖）');
    navigate({ view: 'record' }, true); // 坏地址直接换成记录页，避免刷新后再次落空
    return;
  }
  if (target === 'review') renderReview(hit.sess, hit.persist);
  else renderOptimize(hit.sess);
}

/** 演示会话：生成 → 记住（不落库）→ 跳回顾页 */
function openDemo(): void {
  const demo = generateDemoSession();
  rememberSession(demo, false); // E-4：演示数据不落库
  navigate({ view: 'review', id: demo.id });
}

/** P2-5：暂停/继续/结束录制抽成模块级函数——记录页按钮与全屏页顶部的
 *  「记录中」状态条共用同一套逻辑（原先只存在于 mountRecord 的回调闭包里）。 */
function pauseRecording(): void {
  if (!recorder) return;
  try {
    recorder.pause(gps.recent(10), now());
    gps.stop(); // SPEC §7：PAUSED 停 GPS（省电 + 防屋内漂移）
    vibrate();
    beep();
    flush();
    syncMap();
  } catch (e) {
    showToast((e as Error).message);
  }
}

function resumeRecording(): void {
  if (!recorder) return;
  recorder.resume(now());
  try {
    gps.start({ onFix, onError: handleGpsError }); // 离开该户重新采样
  } catch (e) {
    showToast((e as Error).message);
  }
  vibrate();
  beep();
  flush();
  syncMap();
}

function finishRecording(): void {
  if (!recorder) return;
  const res = recorder.finish(gps.recent(10), now());
  if (!res.ok) {
    // P18：无定位时不显示 Infinity；P17：§7.8 文案与按钮
    const distText = Number.isFinite(res.distM)
      ? `当前位置距 Home 约 ${Math.round(res.distM)} 米`
      : '当前位置无法定位';
    void confirmDialog(app, '结束拜年', `${distText}，仍要结束吗？`, '强制结束', '取消').then((go) => {
      if (!go || !recorder) return;
      try {
        recorder.finish(gps.recent(10), now(), true);
        complete();
      } catch (e) {
        showToast((e as Error).message);
      }
    });
    return;
  }
  complete();
}

/** P2-5：记录中切到全屏页（清单 / 历史 / 回顾 / 三线）时，录制仍在后台继续——
 *  顶部挂一条常驻状态条，说明「录制没停」，并给出回记录页 / 暂停·继续 / 结束入口。
 *  四个全屏页统一以 .wrap 作根节点，状态条显示时给 body 加 rec-bar-on 把内容整体下移，
 *  避免盖住各页自己的页头。 */
let recBar: HTMLElement | null = null;

function mountRecBar(): void {
  const el = document.createElement('div');
  el.id = 'rec-bar';
  el.className = 'rec-bar';
  el.hidden = true;
  el.innerHTML = `
    <button type="button" class="rec-bar-main" id="rec-bar-main" aria-label="回到记录页">
      <span class="rec-bar-dot" id="rec-bar-dot"></span>
      <span class="rec-bar-text" id="rec-bar-text"></span>
      <span class="rec-bar-chevron">›</span>
    </button>
    <button type="button" class="rec-bar-btn" id="rec-bar-toggle"></button>
    <button type="button" class="rec-bar-btn danger" id="rec-bar-finish">结束</button>
  `;
  document.body.appendChild(el);
  recBar = el;
  el.querySelector('#rec-bar-main')?.addEventListener('click', () => {
    if (view === 'record') return;
    navigate({ view: 'record' }); // P2-3：走路由，回记录页同时压一条历史记录
  });
  el.querySelector('#rec-bar-toggle')?.addEventListener('click', () => {
    if (recorder?.snapshot.state === 'PAUSED') resumeRecording();
    else pauseRecording();
    updateRecBar();
  });
  el.querySelector('#rec-bar-finish')?.addEventListener('click', () => {
    finishRecording();
    updateRecBar();
  });
}

function updateRecBar(): void {
  if (!recBar) return;
  const s = recorder?.snapshot ?? null;
  const show = view !== 'record' && !!s && !s.finished;
  recBar.hidden = !show;
  document.body.classList.toggle('rec-bar-on', show);
  if (!show || !s) return;
  const paused = s.state === 'PAUSED';
  const text = recBar.querySelector('#rec-bar-text');
  if (text) text.textContent = `${paused ? '已暂停' : '记录中'} · 已拜访 ${s.nodes.length} 户`;
  recBar.querySelector('#rec-bar-dot')?.classList.toggle('paused', paused);
  const toggle = recBar.querySelector('#rec-bar-toggle');
  if (toggle) toggle.textContent = paused ? '继续' : '暂停';
}

function flush(): void {
  if (recorder) {
    void saveActive(recorder.checkpoint()).catch((e) => console.warn('[db]', e));
  }
}

function elapsedMs(): number {
  // R9：等定位期间也计时（从点击「开始」那刻起）——用户主诉"点开始后用时一直是 0"，
  // 根因是旧版 waiting 阶段返回 0、且会话 createdAt 从拿到定位才起算，室内等 30 秒全程 00:00:00
  if (!recorder) {
    return pendingStart ? Math.max(0, now() - pendingStartAt) : 0;
  }
  // t0 用会话创建时刻（= 点击「开始」时刻，onFix 创建时显式传入），不用 points[0].t——
  // 首点迟到会让计时倒退（实机复现：定位稀疏时时间回跳/停滞）
  return Math.max(0, now() - recorder.snapshot.createdAt);
}

async function refreshHistoryDrawer(): Promise<void> {
  const sessions = (await listSessions()).sort((a, b) => b.createdAt - a.createdAt);
  const statsMap = new Map<string, string>();
  for (const s of sessions) {
    statsMap.set(s.id, await statFor(s));
  }
  ui.setHistorySessions(sessions, statsMap);
}

function mountRecord(): Ui {
  ui = mountUi(app, {
    onStart() {
      if (recorder) return;
      pendingStartAt = now();
      // R9（定位只做一次）：10 分钟内已有定位 → 直接复用定 Home，秒开记录，不再重新等待。
      // 用户主诉：结束一次后再点「开始」又要重新等定位——拜年场景两次开始间隔通常只有几分钟
      const cached = gps.lastFix;
      if (cached && lastFixArrivedAt > 0 && now() - lastFixArrivedAt <= FIX_REUSE_MS) {
        const r = new RecorderState({
          date: toDateStr(bizDate),
          year: bizDate.getFullYear(),
          createdAt: pendingStartAt, // R9：用时从点击「开始」起算
        });
        try {
          r.start([cached], now(), cached);
        } catch (e) {
          ui.toast((e as Error).message);
          return;
        }
        recorder = r;
        pendingStart = false;
        window.clearTimeout(gpsWatchdog);
        vibrate();
        beep();
        flush();
        syncMap();
        // 复用只省「定 Home 的等待」；WALKING 的轨迹记录仍需立即恢复持续定位
        gps.start({ onFix, onError: handleGpsError });
        void requestWakeLock();
        ui.toast('定位已复用，开始记录！到一户按「暂停」');
        return;
      }
      pendingStart = true;
      pendingFixes.length = 0;
      try {
        gps.start({ onFix, onError: handleGpsError });
        void requestWakeLock();
        ui.toast('正在获取定位…');
        // 30 秒看门狗：还没拿到定位就给提示，绝不无声卡住
        window.clearTimeout(gpsWatchdog);
        gpsWatchdog = window.setTimeout(() => {
          if (pendingStart && !recorder) {
            ui.toast(
              '还没拿到定位：请检查定位权限/是否在室内；如在微信内请改用系统浏览器打开',
            );
          }
        }, 30000);
      } catch (e) {
        pendingStart = false;
        ui.toast(e instanceof Error ? e.message : '定位启动失败');
      }
    },
    onPause: pauseRecording,
    onResume: resumeRecording,
    onFinish: finishRecording,
    onMode(m) {
      if (!recorder) return;
      recorder.setMode(m, now());
      flush();
      ui.toast(m === 'bike' ? '下一段将骑行前往，到户自动回走路' : '已切回步行');
    },
    onExport() {
      void doExport()
        .then(() => ui.toast('已导出备份 JSON'))
        .catch((e: unknown) => ui.toast(e instanceof Error ? e.message : '导出失败'));
    },
    onHistory() {
      void refreshHistoryDrawer();
    },
    onPlan() {
      void loadPlan(bizDate.getFullYear()).then((p) => {
        planCache = p ?? null;
        ui.setPlan(planCache);
        maybePreloadTiles();
      });
    },
    onFeedbackToggle() {
      toggleFeedback();
    },
    onDatePick() {
      pickBizDate();
    },
    onPreload() {
      const pts = preloadPoints();
      if (pts.length > 0) startTilePreload(pts);
      else ui.toast('先开始拜年拿到定位，再点「预载」');
    },
    onRecenter() {
      mapCtrl?.recenter();
    },
    onFitBounds() {
      mapCtrl?.fitBounds();
    },
    onLayerSwitch() {
      const next = mapCtrl?.switchTileLayer();
      ui.toast(next === 'sat' ? '已切换至高德卫星影像' : '已切换至高德矢量地图');
    },
    onFocusPlanItem(item, index) {
      // P1-5：未拜访清单项在地图上没有节点，必须按清单项自带坐标飞往并放临时标记；
      // 无坐标的项在抽屉里已置灰，这里再兜一层提示，禁止静默失败
      if (!item.pos) {
        ui.toast('该户没有坐标，无法定位');
        return;
      }
      if (!mapCtrl) {
        ui.toast('地图尚未就绪');
        return;
      }
      mapCtrl.focusPoint(item.pos, `${index + 1}. ${item.name || `户${index + 1}`}`);
    },
    onAddHouse() {
      navigate({ view: 'plan' });
    },
    onImportPlan() {
      navigate({ view: 'plan' });
    },
    onSelectHistory(id) {
      void listSessions().then((list) => {
        const found = list.find((s) => s.id === id);
        if (found) {
          rememberSession(found, true);
          navigate({ view: 'review', id: found.id }); // 抽屉点开 → 后退回记录页（栈里上一条就是记录页）
        }
      });
    },
    onDemoHistory() {
      openDemo(); // E-4：演示数据不落库
    },
    onImportJson(file) {
      const reader = new FileReader();
      reader.onload = () => {
        importAllJson(String(reader.result ?? ''))
          .then(async (n) => {
            ui.toast(`已导入 ${n} 场拜年记录`);
            await refreshHistoryDrawer();
          })
          .catch((e: unknown) => ui.toast(e instanceof Error ? e.message : '导入失败'));
      };
      reader.onerror = () => ui.toast('读取文件失败');
      reader.readAsText(file);
    },
    onShowAllHistory() {
      navigate({ view: 'history' }); // 抽屉「查看全部历史」→ 完整历史页（导出/导入/成绩单全量版）
    },
  });
  mapCtrl = mountMap(
    app.querySelector<HTMLElement>('#map')!,
    recorder ? recorder.snapshot.home : null,
  );
  syncMap();
  ui.setFeedbackOn(feedbackOn());
  ui.setDateLabel(cnyLabel(bizDate));
  void loadPlan(bizDate.getFullYear()).then((p) => {
    planCache = p ?? null;
    ui.setPlan(planCache);
    maybePreloadTiles();
  });
  return ui;
}

/** 拜年日期选择对话框（原生 date 输入 → 手机自带日期选择器） */
function pickBizDate(): void {
  const overlay = document.createElement('div');
  overlay.className = 'dlg-overlay';
  const el = document.createElement('div');
  el.className = 'dlg';
  const h = document.createElement('h3');
  h.textContent = '选择拜年日期';
  const p = document.createElement('p');
  p.textContent = '初一、初二、初三……选哪天拜年都行，本次记录与回放都会用这个日期。';
  const input = document.createElement('input');
  input.type = 'date';
  input.value = toDateStr(bizDate);
  input.className = 'date-input';
  const actions = document.createElement('div');
  actions.className = 'dlg-actions';
  const ok = document.createElement('button');
  ok.className = 'primary small';
  ok.textContent = '确定';
  const cancel = document.createElement('button');
  cancel.className = 'ghost small';
  cancel.textContent = '取消';
  actions.append(ok, cancel);
  el.append(h, p, input, actions);
  overlay.appendChild(el);
  const done = (): void => overlay.remove();
  ok.addEventListener('click', () => {
    if (!input.value) return;
    bizDate = fromDateStr(input.value);
    try {
      localStorage.setItem(BIZ_DATE_KEY, toDateStr(bizDate));
    } catch {
      /* 存储不可用则忽略 */
    }
    ui.setDateLabel(cnyLabel(bizDate));
    ui.toast('拜年日期已设为 ' + cnyLabel(bizDate));
    done();
  });
  cancel.addEventListener('click', done);
  app.appendChild(overlay);
}

function toggleFeedback(): void {
  const next = !feedbackOn();
  try {
    localStorage.setItem(FEEDBACK_KEY, next ? 'on' : 'off');
  } catch {
    /* 隐私模式等存储不可用则忽略 */
  }
  ui.setFeedbackOn(next);
  ui.toast(next ? '提示音与震动已开启' : '提示音与震动已关闭');
}

let ui: Ui; // 由 renderRecord() 赋值（启动时按 hash 决定首屏；深链到别的视图时保持未赋值）

function onFix(f: Fix): void {
  lastFixArrivedAt = now(); // R9：记录 fix 到达时刻（供下次「开始」判断缓存时效）
  if (pendingStart && !recorder) {
    // 攒 3 个 fix（或 3 秒）→ 中位数定 Home；单个 fix 噪声太大
    pendingFixes.push(f);
    // E-2 附带修复：等待定位期间也实时显示当前位置（follow 已不再往轨迹里塞原始点，
    // 可以安全调用）——恢复 README 宣称的"等待定位期间也实时显示当前位置"
    if (view === 'record' && mapCtrl) mapCtrl.follow(f.pos.lat, f.pos.lng, f.acc);
    if (pendingFixes.length >= 3 || now() - pendingStartAt >= 3000) {
      recorder = new RecorderState({
        date: toDateStr(bizDate),
        year: bizDate.getFullYear(),
        createdAt: pendingStartAt, // R9：用时从点击「开始」起算（含等定位阶段）
      });
      try {
        recorder.start(pendingFixes, now(), f);
      } catch (e) {
        recorder = null;
        pendingFixes.length = 0;
        ui.toast((e as Error).message);
        return;
      }
      pendingFixes.length = 0;
      pendingStart = false;
      window.clearTimeout(gpsWatchdog);
      vibrate();
      beep();
      flush();
      syncMap();
      ui.toast('开始记录！到一户按「暂停」');
    }
    return;
  }
  if (recorder) {
    try {
      // E-2：只把"真正入库"的点画到地图上（状态机六道过滤闸门之后），
      // 与回放/成绩单口径一致——修复前 mapCtrl.follow() 无条件画原始 fix，
      // 静止抖动也会画线，按「暂停」后又被本函数重建纠正，前后不一致
      const before = recorder.pointCount;
      recorder.addPoint(f.pos, f.acc, now());
      if (view === 'record' && mapCtrl) {
        if (recorder.pointCount > before) {
          const p = recorder.lastPoint;
          // E-15：跳变点也入库（供回顾页剔除），但不画到地图上
          if (p && !p.jump) mapCtrl.appendTrackPoint(p.pos);
        }
        mapCtrl.follow(f.pos.lat, f.pos.lng, f.acc);
      }
    } catch {
      /* 非 WALKING 状态，忽略 */
    }
  }
}

function complete(): void {
  if (!recorder) return;
  gps.stop();
  void releaseWakeLock();
  const saved = recorder.snapshot;
  recorder = null;
  void saveSession(saved).catch((e) => console.warn('[db]', e));
  void clearActive();
  vibrate();
  beep();
  // 刚结束复盘 → 返回键回记录页，可立即开始下一场。
  // 从状态条结束（当前不在记录页）时用 replace 换掉当前条目，避免后退回到已结束的现场。
  rememberSession(saved, true); // 先入缓存：saveSession 是异步的，路由解析不能等它
  navigate({ view: 'review', id: saved.id }, view !== 'record');
}

async function requestWakeLock(): Promise<void> {
  const nav = navigator as Navigator & {
    wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> };
  };
  try {
    wakeLock = nav.wakeLock ? await nav.wakeLock.request('screen') : null;
  } catch {
    wakeLock = null; // iOS Safari 不支持，部署文档注明手动设自动锁定=永不
  }
}

async function releaseWakeLock(): Promise<void> {
  try {
    await wakeLock?.release();
  } catch {
    /* 忽略 */
  }
  wakeLock = null;
}

async function doExport(): Promise<void> {
  const json = await exportAllJson();
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `baibai-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  // P2-8：不能立刻吊销——Safari / iOS 是异步去取 blob 的，点击后马上 revoke 会下载失败。
  // 延迟 10s 再释放（导出文件不大，10s 足够浏览器把下载排上队）。
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** 记录页（栈底视图）：重建 UI + 地图，并立刻渲染一次（不等 1s 定时器） */
function renderRecord(): void {
  view = 'record';
  ui = mountRecord();
  ui.render(recorder?.snapshot ?? null, elapsedMs(), {
    acc: gps.lastFix?.acc ?? null,
    waiting: pendingStart,
  });
  updateRecBar();
}

/**
 * 回顾页：返回落点交给历史栈（onBack → goBack），不再靠 from 参数硬记来源——
 * 记录页抽屉点开 → 后退回记录页；历史页点开 → 后退回历史页；三线页 → 后退回回顾页。
 */
function renderReview(sess: SessionData, persist = true): void {
  leaveRecord();
  view = 'review';
  rememberSession(sess, persist);
  mountReviewView(app, sess, {
    onBack: goBack,
    // E-4：演示会话（id 固定 demo-*）不落库——修复前任何"收拾"操作都会把它写进
    // IndexedDB，永久占据历史列表并与其他年份的真实记录混淆
    onSave: (s2) => {
      rememberSession(s2, persist); // 后退 / 前进再回到本页时用最新内容
      if (!persist) return;
      void saveSession(s2).catch((e) => console.warn('[db]', e));
    },
    onOptimize: (s2) => {
      rememberSession(s2, persist);
      navigate({ view: 'optimize', id: s2.id });
    },
    loadPlan: (year) => loadPlan(year),
    loadPrev: async (year) => {
      const sessions = (await listSessions()).sort(
        (a, b) => b.createdAt - a.createdAt,
      );
      return sessions.find((x) => x.year < year);
    },
  });
  updateRecBar();
}

/** 三线对比页：只从回顾页进入，返回 = 后退（回到回顾页） */
function renderOptimize(sess: SessionData): void {
  leaveRecord();
  view = 'optimize';
  mountOptimizeView(app, sess, { onBack: goBack });
  updateRecBar();
}

function renderPlan(): void {
  leaveRecord();
  view = 'plan';
  // E-5：与记录页清单抽屉用同一个年份口径（拜年日期所在年）。
  // 修复前这里用系统当前年，跨年设置拜年日期时两处读写的不是同一份清单。
  mountPlanView(app, bizDate.getFullYear(), {
    onBack: goBack,
    loadPlan: (year) => loadPlan(year),
    savePlan: (p) => savePlan(p),
    listSessions: () => listSessions(),
  });
  updateRecBar();
}

async function renderHistory(): Promise<void> {
  leaveRecord();
  view = 'history';
  await mountHistoryView(app, {
    onBack: goBack,
    // 演示会话不落库，仅在内存中回放/收拾
    onDemo: () => openDemo(),
    onExport: () => {
      void doExport().catch((e: unknown) =>
        showToast(e instanceof Error ? e.message : '导出失败'),
      );
    },
    onImportFile: (f) => {
      const reader = new FileReader();
      reader.onload = () => {
        importAllJson(String(reader.result ?? ''))
          .then(async (n) => {
            showToast(`已导入 ${n} 场拜年记录`);
            await renderHistory(); // 原地重渲染（hash 不变、不压栈）
          })
          .catch((e: unknown) => showToast(e instanceof Error ? e.message : '导入失败'));
      };
      reader.onerror = () => showToast('读取文件失败');
      reader.readAsText(f);
    },
    onSelectSession: (s) => {
      rememberSession(s, true);
      navigate({ view: 'review', id: s.id }); // 历史页点开 → 后退回历史页
    },
    listSessions: () => listSessions(),
    statFor,
  });
  updateRecBar();
}

/** 会话统计（D22.1 Worker 化 + P26 内存缓存：同一会话多次进历史不重算）。
 *  E-6：缓存加上限（LRU 淘汰最旧）——修复前 Map 无界增长，长期使用会累积
 *  每场会话的 routes + planPts（几十 KB 级）。 */
const ANALYZE_CACHE_MAX = 50;
const analyzeCache = new Map<string, AnalyzeResult>();

function cacheAnalyze(key: string, ar: AnalyzeResult): void {
  if (analyzeCache.size >= ANALYZE_CACHE_MAX) {
    const oldest = analyzeCache.keys().next().value;
    if (oldest !== undefined) analyzeCache.delete(oldest);
  }
  analyzeCache.set(key, ar);
}

function statFor(s: SessionData): Promise<string> {
  const statOf = (ar: AnalyzeResult): string =>
    `${s.nodes.length} 户 · ${(ar.card.actualDistM / 1000).toFixed(2)} km · 绕路率 ${ar.card.savingsTimePct.toFixed(0)}%`;
  const key = `${s.id}:${s.updatedAt}`;
  const hit = analyzeCache.get(key);
  if (hit) return Promise.resolve(statOf(hit));
  const fill = (ar: AnalyzeResult): string => {
    cacheAnalyze(key, ar);
    return statOf(ar);
  };
  if (typeof Worker === 'undefined') {
    // E-7：同步路径也要兜底——导入的畸形数据会让 analyzeSync 抛错，
    // 修复前该异常会一路冒到 unhandledrejection（整页报错提示）
    try {
      return Promise.resolve(fill(analyzeSync(s)));
    } catch (e) {
      console.warn('[analyze]', e);
      return Promise.resolve(`${s.nodes.length} 户`);
    }
  }
  return analyze(s)
    .then(fill)
    .catch(() => `${s.nodes.length} 户`);
}

/** P2-7：申请持久化存储，避免 IndexedDB 被系统回收；占用超 80% 时提示导出备份 */
async function ensureStoragePersistence(): Promise<void> {
  try {
    const st = navigator.storage;
    if (!st?.persist) return; // 旧版 Safari / 非安全上下文不支持
    if (!(await st.persisted())) await st.persist();
    if (!st.estimate) return;
    const est = await st.estimate();
    if (est.quota && est.usage !== undefined && est.usage / est.quota > 0.8) {
      showToast(
        `本地存储已用 ${Math.round((est.usage / est.quota) * 100)}%，建议尽快导出备份`,
      );
    }
  } catch (e) {
    console.warn('[storage]', e);
  }
}

async function boot(): Promise<void> {
  try {
    const ck = await loadActive();
    if (ck && !ck.session.finished) {
      // P17：§7.8 规范对话框（标题/正文/继续/放弃）
      const resume = await confirmDialog(
        app,
        '检测到未完成的拜年记录',
        '继续记录，还是放弃？',
        '继续',
        '放弃',
      );
      if (resume) {
        recorder = RecorderState.restore(ck);
        if (recorder.state === 'WALKING') {
          gps.start({ onFix, onError: handleGpsError });
          void requestWakeLock(); // P7：恢复续录同样保亮屏
        }
        syncMap();
        showToast('已恢复未完成的记录'); // P2-3：首屏可能是深链进来的别的视图，不能依赖 ui
      } else {
        await clearActive();
      }
    }
  } catch (e) {
    console.warn('[db]', e);
    // P25：检查点损坏 → 明确提示而非静默
    showToast('上次未完成的记录读取失败，已忽略（可重新开始记录）');
  }
}

// P17：应用内确认对话框 —— 实现已抽到 src/dialog.ts（E-16），此处仅保留调用点

// 契约常量（数据格式 §9）：检查点落盘间隔 10s（P22 去魔法数字）
const CHECKPOINT_MS = 10_000;

setInterval(() => {
  if (view === 'record') {
    ui.render(recorder?.snapshot ?? null, elapsedMs(), {
      acc: gps.lastFix?.acc ?? null,
      waiting: pendingStart,
    });
  }
  updateRecBar(); // P2-5：全屏页顶部的「记录中」状态条每秒刷新
}, 1000);
setInterval(flush, CHECKPOINT_MS); // D22：每 10s 检查点落盘
mountRecBar(); // P2-5
// P2-3：入口条目固定为栈底（idx=0）——刷新 / 深链 / 手改地址栏进来的都没有"上一条"
if (!location.hash) history.replaceState({ idx: 0 }, '', '#/record');
else if ((history.state as { idx?: number } | null)?.idx === undefined) {
  history.replaceState({ idx: 0 }, '', location.hash);
}
applyRoute(); // 按当前 hash 渲染首屏：默认记录页；刷新 / 深链回到原视图
window.addEventListener('popstate', () => applyRoute()); // P2-4：浏览器后退 / 前进
window.addEventListener('hashchange', () => applyRoute()); // 手改地址栏 hash
void boot();
void ensureStoragePersistence(); // P2-7

// P7：页面切后台/锁屏会释放 Wake Lock，回到前台且记录中时重新请求
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && recorder) {
    void requestWakeLock();
  }
});

// PWA 离线：仅生产环境注册（开发环境不缓存，避免 HMR 污染）
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js')
      .catch((e) => console.warn('[sw]', e));
  });
}

// 地图折叠/展开后重算 Leaflet 尺寸（P5）
window.addEventListener('baibai-map-resize', () => {
  mapCtrl?.invalidateSize?.();
});

// P0：SW 预载完成回调 → 提示结果
navigator.serviceWorker?.addEventListener('message', (e) => {
  const d = e.data as { type?: string; ok?: number; total?: number } | null;
  if (d?.type === 'baibai-preload-done') {
    showToast(
      (d.ok ?? 0) > 0
        ? '已预载 ' + d.ok + ' 张瓦片，断网也能看地图'
        : '预载失败：请检查网络后重试',
    );
  }
});

// D22.5 全局错误边界：未捕获异常写日志 + 提示，绝不静默冻结（P3）
function reportUncaught(kind: string, detail: string): void {
  console.error(`[baibai][${kind}]`, detail);
  try {
    localStorage.setItem('baibai_last_error', `${new Date().toISOString()} ${kind}: ${detail}`);
  } catch {
    /* 存储不可用则忽略 */
  }
  showToast('出现异常：请稍后重试，必要时刷新页面（进行中的记录不会丢失）');
}

window.addEventListener('error', (e) => {
  reportUncaught('error', e.error instanceof Error ? e.error.stack ?? e.message : e.message);
});

window.addEventListener('unhandledrejection', (e) => {
  reportUncaught('unhandledrejection', e.reason instanceof Error ? e.reason.stack ?? e.reason.message : String(e.reason));
});
