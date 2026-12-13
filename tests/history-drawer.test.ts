// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHistoryDrawer } from '../src/history-drawer.js';
import { generateDemoSession } from '../src/demo.js';

let list: HTMLElement;
let summary: HTMLElement;

beforeEach(() => {
  document.body.innerHTML = '<div id="list"></div><div id="summary"></div>';
  list = document.querySelector<HTMLElement>('#list')!;
  summary = document.querySelector<HTMLElement>('#summary')!;
});

describe('历史抽屉汇总（P3-1）', () => {
  it('同一年的多场记录不虚报年数', () => {
    const a = generateDemoSession();
    const b = { ...generateDemoSession(), id: 'demo-2025' };
    const c = { ...generateDemoSession(), id: 'demo-2026-b', year: 2026, date: '2026-02-18' };
    a.year = 2025;
    a.date = '2025-01-29';
    b.year = 2025;
    b.date = '2025-01-30';

    renderHistoryDrawer(list, summary, [a, b, c], new Map(), vi.fn());
    expect(summary.textContent).toContain('已累计记录 2 年拜年轨迹');
    expect(summary.textContent).not.toContain('3 年');
    expect(list.querySelectorAll('[data-history-id]')).toHaveLength(3);
  });

  it('空态：汇总清空、列表给引导文案', () => {
    summary.innerHTML = '<span>旧内容</span>';
    renderHistoryDrawer(list, summary, [], undefined, vi.fn());
    expect(summary.innerHTML).toBe('');
    expect(list.textContent).toContain('暂无往年拜年记录');
    expect(list.querySelectorAll('[data-history-id]')).toHaveLength(0);
  });

  it('点击卡片回传原会话 id（含引号/尖括号的 id 不破坏属性结构）', () => {
    const s = generateDemoSession();
    s.id = 's"1<';
    const onSelect = vi.fn();
    renderHistoryDrawer(list, summary, [s], new Map([[s.id, '8 户 · 1.00 km']]), onSelect);

    const btn = list.querySelector<HTMLElement>('[data-history-id]')!;
    expect(btn.dataset.historyId).toBe('s"1<');
    expect(list.querySelectorAll('img, script').length).toBe(0);
    expect(list.textContent).toContain('8 户 · 1.00 km');

    btn.click();
    expect(onSelect).toHaveBeenCalledWith('s"1<');
  });
});
