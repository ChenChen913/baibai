/**
 * P2-3 / P2-4：hash 路由 + 返回栈（从 main.ts 抽出的独立模块，便于单测）。
 *
 * 5 个视图各占一个 hash：#/record、#/plan、#/history、#/review/<id>、#/optimize/<id>。
 * 应用内跳转一律走 navigate()（pushState 压栈），应用内「返回」按钮与浏览器后退都落到
 * popstate——修复前 5 个视图共用一个 URL：后退直接退出应用、刷新一律回记录页、无法深链。
 */

export type Route =
  | { view: 'record' }
  | { view: 'plan' }
  | { view: 'history' }
  | { view: 'review'; id: string }
  | { view: 'optimize'; id: string };

/** 整段匹配：尾部只允许查询串/片段，路径多一层（如 #/review/a/b）视为非法地址 */
const ROUTE_RE = /^#\/(record|plan|history|review|optimize)(?:\/([^/?#]+))?(?:[?#].*)?$/;

/** 地址 → 路由。未知 / 残缺 / 编码损坏的地址一律回记录页，绝不白屏。 */
export function parseRoute(hash: string): Route {
  const m = ROUTE_RE.exec(hash);
  const name = m?.[1];
  if (name === 'plan') return { view: 'plan' };
  if (name === 'history') return { view: 'history' };
  if (name === 'review' || name === 'optimize') {
    const raw = m?.[2];
    if (!raw) return { view: 'record' }; // 缺会话 id
    try {
      const id = decodeURIComponent(raw);
      return id ? { view: name, id } : { view: 'record' };
    } catch {
      return { view: 'record' }; // %E0%A4%A 之类的坏编码会让 decodeURIComponent 抛错
    }
  }
  return { view: 'record' };
}

/** 路由 → 地址（会话 id 可能含 / ? # 等字符，必须编码） */
export function routeHash(r: Route): string {
  return r.view === 'review' || r.view === 'optimize'
    ? `#/${r.view}/${encodeURIComponent(r.id)}`
    : `#/${r.view}`;
}

export interface Router {
  /** 应用内跳转：压一条历史记录再渲染；replace=true 用于「原地换视图」（不留下可后退的旧条目） */
  navigate(r: Route, replace?: boolean): void;
  /** 应用内「返回」：有上一条就交给浏览器后退（与系统返回键同一条路），否则回记录页 */
  goBack(): void;
  /** 按当前 hash 渲染（同一个 hash 只渲染一次） */
  applyRoute(): void;
  /** 启动：把入口条目固定为栈底、渲染首屏、接上 popstate / hashchange */
  start(): void;
  /** 卸载监听（测试用；应用内路由常驻，不需要调用） */
  stop(): void;
}

export function createRouter(render: (r: Route) => void): Router {
  /** 最近渲染过的 hash：同一次跳转 popstate 与 hashchange 会各触发一次，第二次直接跳过 */
  let appliedHash = '';

  /** 当前条目的栈深：0 = 入口（刷新 / 深链 / 手改地址栏），应用内跳转逐层 +1 */
  const navIdx = (): number => {
    const st = history.state as { idx?: number } | null;
    return typeof st?.idx === 'number' ? st.idx : 0;
  };

  function applyRoute(): void {
    const hash = location.hash || '#/record';
    if (hash === appliedHash) return;
    appliedHash = hash;
    render(parseRoute(hash));
  }

  function navigate(r: Route, replace = false): void {
    const hash = routeHash(r);
    if (location.hash !== hash) {
      if (replace) history.replaceState({ idx: navIdx() }, '', hash);
      else history.pushState({ idx: navIdx() + 1 }, '', hash);
    }
    applyRoute();
  }

  function goBack(): void {
    if (navIdx() > 0) history.back();
    else navigate({ view: 'record' });
  }

  const onPop = (): void => applyRoute(); // 浏览器后退 / 前进
  const onHash = (): void => applyRoute(); // 手改地址栏 hash

  function start(): void {
    // 入口条目固定为栈底（idx=0）——刷新 / 深链 / 手改地址栏进来的都没有「上一条」
    if (!location.hash) history.replaceState({ idx: 0 }, '', '#/record');
    else if ((history.state as { idx?: number } | null)?.idx === undefined) {
      history.replaceState({ idx: 0 }, '', location.hash);
    }
    applyRoute();
    window.addEventListener('popstate', onPop);
    window.addEventListener('hashchange', onHash);
  }

  function stop(): void {
    window.removeEventListener('popstate', onPop);
    window.removeEventListener('hashchange', onHash);
  }

  return { navigate, goBack, applyRoute, start, stop };
}
