// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRouter, parseRoute, routeHash, type Route } from '../src/router.js';

/** jsdom 的历史栈遍历走两次 setTimeout(0)，等一拍即可收到 popstate / hashchange */
const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 20));

const idx = (): unknown => (history.state as { idx?: number } | null)?.idx;

let router: ReturnType<typeof createRouter>;
let render: ReturnType<typeof vi.fn<(r: Route) => void>>;
const last = (): Route => render.mock.calls[render.mock.calls.length - 1][0];

beforeEach(() => {
  // 每个用例都从「无 hash、无 state」的入口条目开始；更早的栈条目留在前面但不会被访问
  history.replaceState(null, '', '/');
  render = vi.fn<(r: Route) => void>();
  router = createRouter(render);
});

afterEach(() => {
  router.stop();
});

describe('parseRoute（地址 → 路由）', () => {
  it.each([
    ['#/record', { view: 'record' }],
    ['#/plan', { view: 'plan' }],
    ['#/history', { view: 'history' }],
    ['#/review/s-1', { view: 'review', id: 's-1' }],
    ['#/optimize/demo-2026', { view: 'optimize', id: 'demo-2026' }],
    ['#/review/a%20b', { view: 'review', id: 'a b' }],
    ['#/review/%E5%9B%9B%E5%A7%A8%E5%AE%B6', { view: 'review', id: '四姨家' }],
    ['#/review/s-1?from=history', { view: 'review', id: 's-1' }],
  ])('合法地址 %s', (hash, expected) => {
    expect(parseRoute(hash)).toEqual(expected);
  });

  // 「绝不白屏」：任何解析不了的地址都回记录页，而不是抛错或停在空视图
  it.each([
    ['', '空地址'],
    ['#', '只有 #'],
    ['#/foo', '未知视图'],
    ['#/review', '缺会话 id'],
    ['#/optimize/', 'id 为空'],
    ['#/review/a/b', '路径多一层'],
    ['#/review/%E0%A4%A', '坏编码（decodeURIComponent 会抛）'],
    ['record', '没有 #/ 前缀'],
  ])('非法 / 残缺地址 %s（%s）一律回记录页', (hash) => {
    expect(() => parseRoute(hash)).not.toThrow();
    expect(parseRoute(hash)).toEqual({ view: 'record' });
  });
});

describe('routeHash（路由 → 地址）', () => {
  it('与 parseRoute 往返一致（含特殊字符与中文 id）', () => {
    const routes: Route[] = [
      { view: 'record' },
      { view: 'plan' },
      { view: 'history' },
      { view: 'review', id: 's/1?x#y' },
      { view: 'optimize', id: '四姨家' },
    ];
    for (const r of routes) expect(parseRoute(routeHash(r))).toEqual(r);
  });

  it('会话 id 里的 / ? # 被编码，不会撑破地址结构', () => {
    expect(routeHash({ view: 'review', id: 's/1?x#y' })).toBe('#/review/s%2F1%3Fx%23y');
  });
});

describe('createRouter（hash 路由 + 返回栈）', () => {
  it('空地址启动：固定为 #/record + 栈底 idx=0，只渲染一次', () => {
    router.start();
    expect(location.hash).toBe('#/record');
    expect(idx()).toBe(0);
    expect(render).toHaveBeenCalledTimes(1);
    expect(last()).toEqual({ view: 'record' });
  });

  it('深链启动：按 hash 渲染首屏，入口条目是栈底（应用内「返回」不会退出应用）', () => {
    history.replaceState(null, '', '/#/history');
    router.start();
    expect(last()).toEqual({ view: 'history' });
    expect(idx()).toBe(0);

    const backSpy = vi.spyOn(history, 'back');
    router.goBack();
    expect(backSpy).not.toHaveBeenCalled(); // 栈底不后退，改为跳记录页
    backSpy.mockRestore();
    expect(location.hash).toBe('#/record');
    expect(last()).toEqual({ view: 'record' });
  });

  it('应用内跳转压栈；应用内「返回」与浏览器后退/前进走同一条栈', async () => {
    router.start();
    router.navigate({ view: 'plan' });
    expect(idx()).toBe(1);
    router.navigate({ view: 'history' });
    expect(idx()).toBe(2);
    expect(render).toHaveBeenCalledTimes(3);

    router.goBack(); // 应用内「返回」= 浏览器后退
    await tick();
    expect(location.hash).toBe('#/plan');
    expect(idx()).toBe(1);
    expect(last()).toEqual({ view: 'plan' });

    router.goBack();
    await tick();
    expect(location.hash).toBe('#/record');
    expect(idx()).toBe(0);
    expect(last()).toEqual({ view: 'record' });

    history.forward(); // 前进同样落到 popstate
    await tick();
    expect(location.hash).toBe('#/plan');
    expect(last()).toEqual({ view: 'plan' });
  });

  it('同一次后退只渲染一次（popstate 与 hashchange 会各触发一次）', async () => {
    let pops = 0;
    let hashes = 0;
    const onPop = (): void => void (pops += 1);
    const onHash = (): void => void (hashes += 1);
    window.addEventListener('popstate', onPop);
    window.addEventListener('hashchange', onHash);

    router.start();
    router.navigate({ view: 'plan' });
    expect(render).toHaveBeenCalledTimes(2);

    router.goBack();
    await tick();
    expect(pops).toBeGreaterThanOrEqual(1);
    expect(hashes).toBeGreaterThanOrEqual(1);
    expect(render).toHaveBeenCalledTimes(3); // 若不去重会是 4

    window.removeEventListener('popstate', onPop);
    window.removeEventListener('hashchange', onHash);
  });

  it('replace 原地换视图：不压栈、不留下可后退的旧条目', () => {
    router.start();
    router.navigate({ view: 'plan' }, true);
    expect(location.hash).toBe('#/plan');
    expect(idx()).toBe(0);
    expect(last()).toEqual({ view: 'plan' });

    const backSpy = vi.spyOn(history, 'back');
    router.goBack();
    expect(backSpy).not.toHaveBeenCalled();
    backSpy.mockRestore();
    expect(location.hash).toBe('#/record');
  });

  it('手改地址栏 hash → hashchange 触发渲染', async () => {
    router.start();
    location.hash = '#/plan';
    await tick();
    expect(last()).toEqual({ view: 'plan' });
  });

  it('重复跳到当前视图：不压栈、不重复渲染', () => {
    router.start();
    router.navigate({ view: 'record' });
    expect(render).toHaveBeenCalledTimes(1);
    expect(idx()).toBe(0);
  });

  it('坏地址启动：渲染记录页且不抛错', () => {
    history.replaceState(null, '', '/#/review/%E0%A4%A');
    expect(() => router.start()).not.toThrow();
    expect(last()).toEqual({ view: 'record' });
  });

  it('会话 id 含特殊字符：navigate 后地址可被还原', () => {
    router.start();
    router.navigate({ view: 'review', id: 's/1?x#y' });
    expect(location.hash).toBe('#/review/s%2F1%3Fx%23y');
    expect(last()).toEqual({ view: 'review', id: 's/1?x#y' });
  });

  it('stop 后不再响应 popstate / hashchange', async () => {
    router.start();
    router.stop();
    location.hash = '#/plan';
    await tick();
    expect(render).toHaveBeenCalledTimes(1);
  });
});
