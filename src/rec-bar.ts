/**
 * P2-5：记录中状态条（从 main.ts 抽出，便于单测）。
 *
 * 记录中切到全屏页（清单 / 历史 / 回顾 / 三线）时，录制仍在后台继续——顶部挂一条常驻状态条，
 * 说明「录制没停」，并给出回记录页 / 暂停·继续 / 结束入口。
 * 四个全屏页统一以 .wrap 作根节点，状态条显示时给 body 加 rec-bar-on 把内容整体下移，
 * 避免盖住各页自己的页头。
 */

/** 状态条只关心会话快照的三个字段（结构化类型，SessionData 可直接传入） */
export interface RecBarSnapshot {
  state: string; // SessionState：IDLE / WALKING / PAUSED / FINISHED
  nodes: { length: number };
  finished: boolean;
}

export interface RecBarDeps {
  /** 点主体：回到记录页 */
  onMain(): void;
  /** 暂停 / 继续 */
  onToggle(): void;
  /** 结束复盘 */
  onFinish(): void;
}

export interface RecBar {
  el: HTMLElement;
  /** 按当前会话快照与所在视图刷新（记录页 / 无会话 / 已结束 → 隐藏） */
  update(snap: RecBarSnapshot | null, view: string): void;
}

export function mountRecBar(host: HTMLElement, deps: RecBarDeps): RecBar {
  const el = document.createElement('div');
  el.id = 'rec-bar';
  el.className = 'rec-bar';
  el.hidden = true;
  // 标记是固定文案，不含任何用户数据
  el.innerHTML = `
    <button type="button" class="rec-bar-main" id="rec-bar-main" aria-label="回到记录页">
      <span class="rec-bar-dot" id="rec-bar-dot"></span>
      <span class="rec-bar-text" id="rec-bar-text"></span>
      <span class="rec-bar-chevron">›</span>
    </button>
    <button type="button" class="rec-bar-btn" id="rec-bar-toggle"></button>
    <button type="button" class="rec-bar-btn danger" id="rec-bar-finish">结束</button>
  `;
  host.appendChild(el);

  el.querySelector('#rec-bar-main')?.addEventListener('click', () => deps.onMain());
  el.querySelector('#rec-bar-toggle')?.addEventListener('click', () => deps.onToggle());
  el.querySelector('#rec-bar-finish')?.addEventListener('click', () => deps.onFinish());

  function update(snap: RecBarSnapshot | null, view: string): void {
    const show = view !== 'record' && !!snap && !snap.finished;
    el.hidden = !show;
    document.body.classList.toggle('rec-bar-on', show);
    if (!show || !snap) return;
    const paused = snap.state === 'PAUSED';
    const text = el.querySelector('#rec-bar-text');
    if (text) text.textContent = `${paused ? '已暂停' : '记录中'} · 已拜访 ${snap.nodes.length} 户`;
    el.querySelector('#rec-bar-dot')?.classList.toggle('paused', paused);
    const toggle = el.querySelector('#rec-bar-toggle');
    if (toggle) toggle.textContent = paused ? '继续' : '暂停';
  }

  return { el, update };
}
