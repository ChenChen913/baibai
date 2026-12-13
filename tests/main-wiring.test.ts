// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * main.ts 接线层端到端冒烟（jsdom + fake-indexeddb + 可编程假定位）：
 * 真实导入 main.ts、用真实 DOM 事件点击，验证「路由 → 视图」「记录中状态条」「录制闭环」三条接线。
 * 抽出来的纯逻辑（router / rec-bar / storage-guard / download）各有单测；
 * 这里是唯一覆盖 main.ts 顶层装配的测试——回归几乎都发生在这一层。
 */

const HOME = { lat: 36.7095, lng: 118.9118 };

/** 假定位：pos / acc 可改，emit() 手动推一个 fix */
const geo = {
  pos: { ...HOME },
  acc: 5,
  watching: false,
  emit: (): void => {},
};

function installFakeGeolocation(): void {
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    writable: true,
    value: {
      watchPosition(
        ok: (p: { coords: { latitude: number; longitude: number; accuracy: number } }) => void,
      ): number {
        geo.watching = true;
        geo.emit = (): void =>
          ok({ coords: { latitude: geo.pos.lat, longitude: geo.pos.lng, accuracy: geo.acc } });
        geo.emit(); // watchPosition 一注册就推第一个 fix
        return 1;
      },
      clearWatch(): void {
        geo.watching = false;
        geo.emit = (): void => {};
      },
    },
  });
}

const settle = (ms = 30): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function waitFor(check: () => boolean, label: string, timeoutMs = 2000): Promise<void> {
  const t0 = Date.now();
  while (!check()) {
    if (Date.now() - t0 > timeoutMs) throw new Error(`等待超时：${label}`);
    await settle(10);
  }
}

const q = (sel: string): Element | null => document.querySelector(sel);
const $ = (sel: string): HTMLElement => {
  const el = q(sel);
  if (!el) throw new Error(`找不到元素：${sel}`);
  return el as HTMLElement;
};
const recBarText = (): string => q('#rec-bar-text')?.textContent ?? '';
const clickText = (text: string): void => {
  const btn = Array.from(document.querySelectorAll('button')).find((b) => b.textContent === text);
  if (!btn) throw new Error(`找不到按钮：${text}`);
  btn.click();
};

/** 本次启动期间加到 window 上的监听（router / 错误兜底等），用例结束后统一摘掉 */
const captured: [string, EventListener][] = [];
let realAdd: typeof window.addEventListener;

async function boot(hash = ''): Promise<void> {
  vi.resetModules();
  document.body.innerHTML = '<div id="app"></div>';
  document.body.className = '';
  history.replaceState(null, '', hash ? `/${hash}` : '/');
  await import('../src/main.js');
  await settle();
}

beforeEach(() => {
  geo.pos = { ...HOME };
  geo.acc = 5;
  geo.watching = false;
  geo.emit = (): void => {};
  installFakeGeolocation();
  // 每个用例一套干净的 IndexedDB，避免上一场遗留的检查点弹「未完成记录」对话框
  (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory();
  // main.ts 顶层有两个 setInterval（1s 渲染 / 10s 检查点）：不推进就不会触发，避免跨用例串味
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });

  captured.length = 0;
  realAdd = window.addEventListener.bind(window);
  vi.spyOn(window, 'addEventListener').mockImplementation(((
    type: string,
    fn: EventListener,
    opts?: AddEventListenerOptions | boolean,
  ) => {
    captured.push([type, fn]);
    realAdd(type, fn, opts);
  }) as typeof window.addEventListener);
});

afterEach(() => {
  for (const [type, fn] of captured) window.removeEventListener(type, fn);
  captured.length = 0;
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('启动与路由接线', () => {
  it('空地址启动：落到 #/record，记录页可用，状态条隐藏', async () => {
    await boot();
    expect(location.hash).toBe('#/record');
    expect(history.state).toEqual({ idx: 0 });
    expect(q('#btn-start')).toBeTruthy();
    expect($('#rec-bar').hidden).toBe(true);
    expect(document.body.classList.contains('rec-bar-on')).toBe(false);
  });

  it('深链启动：直接进历史页，入口条目是栈底', async () => {
    await boot('#/history');
    expect(q('#h-back')).toBeTruthy();
    expect(q('#btn-start')).toBeNull();
    expect(history.state).toEqual({ idx: 0 });
  });

  it('坏地址启动：不白屏，回记录页', async () => {
    await boot('#/review/%E0%A4%A');
    expect(q('#btn-start')).toBeTruthy();
  });

  it('深链到不存在的会话：提示后换成记录页（replace，不留坏条目）', async () => {
    await boot('#/review/no-such-session');
    await waitFor(() => location.hash === '#/record', '回记录页');
    expect(q('#btn-start')).toBeTruthy();
    expect(history.state).toEqual({ idx: 0 });
  });

  it('抽屉 → 清单页 → 应用内「返回」走历史栈回到记录页', async () => {
    await boot();
    $('#btn-plan').click(); // 打开清单抽屉
    $('#btn-plan-add').click(); // 手动添加新拜访户 → 清单页
    expect(location.hash).toBe('#/plan');
    expect(q('#pl-back')).toBeTruthy();
    expect(history.state).toEqual({ idx: 1 });

    $('#pl-back').click(); // 应用内「返回」= history.back()
    await settle(60);
    expect(location.hash).toBe('#/record');
    expect(q('#btn-start')).toBeTruthy();
  });
});

describe('记录中状态条（P2-5）端到端', () => {
  it('切到全屏页出现状态条；暂停/继续/回记录页/结束全部生效', async () => {
    await boot();

    // 开始录制：watchPosition 推第 1 个 fix，再补 2 个凑满 3 个定 Home
    $('#btn-start').click();
    geo.emit();
    geo.emit();
    expect(geo.watching).toBe(true);
    expect($('#rec-bar').hidden).toBe(true); // 记录页不显示状态条

    // 走到 200 多米外，暂停 → 新增 1 户（暂停取最近 10 个 fix 的中位数，远处的点要占多数）
    geo.pos = { lat: HOME.lat + 0.002, lng: HOME.lng };
    for (let i = 0; i < 5; i += 1) geo.emit();
    $('#btn-pause').click();
    expect(geo.watching).toBe(false);

    // 抽屉 → 完整历史页：状态条出现
    $('#btn-history').click();
    $('#btn-history-all').click();
    await waitFor(() => !!q('#h-back'), '历史页');
    expect(location.hash).toBe('#/history');
    expect($('#rec-bar').hidden).toBe(false);
    expect(document.body.classList.contains('rec-bar-on')).toBe(true);
    expect(recBarText()).toBe('已暂停 · 已拜访 1 户');
    expect(q('#rec-bar-toggle')?.textContent).toBe('继续');
    expect(q('#rec-bar-dot')?.classList.contains('paused')).toBe(true);

    // 状态条上继续 → 恢复定位，文案回到「记录中」
    $('#rec-bar-toggle').click();
    expect(geo.watching).toBe(true);
    expect(recBarText()).toBe('记录中 · 已拜访 1 户');
    expect(q('#rec-bar-toggle')?.textContent).toBe('暂停');

    // 点状态条主体 → 回记录页（同时压一条历史记录），状态条隐藏
    $('#rec-bar-main').click();
    expect(location.hash).toBe('#/record');
    expect(getComputedStyle($('#btn-start')).display).toBe('none'); // 录制中：开始按钮让位给暂停
    expect(getComputedStyle($('#btn-pause')).display).not.toBe('none');
    expect($('#rec-bar').hidden).toBe(true);
    expect(document.body.classList.contains('rec-bar-on')).toBe(false);

    // 再去历史页，从状态条结束：离家 200 多米 → 确认对话框 → 强制结束 → 回顾页
    $('#btn-history').click();
    $('#btn-history-all').click();
    await waitFor(() => !!q('#h-back'), '历史页');
    geo.emit();
    $('#rec-bar-finish').click();
    await waitFor(() => !!q('.dlg-overlay'), '结束确认对话框');
    expect(document.querySelector('.dlg-overlay')?.textContent).toContain('距 Home 约');
    clickText('强制结束');

    await waitFor(() => !!q('#rv-back'), '回顾页');
    expect(location.hash.startsWith('#/review/')).toBe(true);
    expect($('#rec-bar').hidden).toBe(true); // 录完了，不再显示「记录中」
    expect(document.body.classList.contains('rec-bar-on')).toBe(false);

    // 回顾页 → 三线对比 → 应用内「返回」回到回顾页
    $('#rv-opt').click();
    await waitFor(() => !!q('#opt-back'), '三线对比页');
    expect(location.hash.startsWith('#/optimize/')).toBe(true);
    $('#opt-back').click();
    await settle(60);
    expect(location.hash.startsWith('#/review/')).toBe(true);
    expect(q('#rv-back')).toBeTruthy();

    // 回顾页「返回」→ 回到上一条（记录页）
    $('#rv-back').click();
    await settle(60);
    expect(location.hash).toBe('#/record');
    expect(getComputedStyle($('#btn-start')).display).not.toBe('none'); // 已结束：回到待机态
  });
});
