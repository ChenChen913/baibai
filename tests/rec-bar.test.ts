// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { mountRecBar, type RecBarSnapshot } from '../src/rec-bar.js';

const snap = (over: Partial<RecBarSnapshot> = {}): RecBarSnapshot => ({
  state: 'WALKING',
  nodes: { length: 3 },
  finished: false,
  ...over,
});

let onMain: Mock<() => void>;
let onToggle: Mock<() => void>;
let onFinish: Mock<() => void>;
let bar: ReturnType<typeof mountRecBar>;

beforeEach(() => {
  document.body.innerHTML = '<div id="app"></div>';
  document.body.className = '';
  onMain = vi.fn<() => void>();
  onToggle = vi.fn<() => void>();
  onFinish = vi.fn<() => void>();
  bar = mountRecBar(document.body, { onMain, onToggle, onFinish });
});

describe('记录中状态条（P2-5）', () => {
  it('挂载后默认隐藏，不把页面内容往下推', () => {
    expect(bar.el.hidden).toBe(true);
    expect(document.body.classList.contains('rec-bar-on')).toBe(false);
  });

  it.each([
    ['在记录页', 'record', snap()],
    ['没有会话', 'history', null],
    ['录制已结束', 'history', snap({ state: 'FINISHED', finished: true })],
  ])('%s 时隐藏', (_label, view, s) => {
    bar.update(s, view);
    expect(bar.el.hidden).toBe(true);
    expect(document.body.classList.contains('rec-bar-on')).toBe(false);
  });

  it('记录中切到全屏页：显示状态条 + 文案 + body 下移', () => {
    bar.update(snap(), 'history');
    expect(bar.el.hidden).toBe(false);
    expect(document.body.classList.contains('rec-bar-on')).toBe(true);
    expect(bar.el.querySelector('#rec-bar-text')!.textContent).toBe('记录中 · 已拜访 3 户');
    expect(bar.el.querySelector('#rec-bar-toggle')!.textContent).toBe('暂停');
    expect(bar.el.querySelector('#rec-bar-dot')!.classList.contains('paused')).toBe(false);
  });

  it('暂停态：文案与按钮切换为「继续」，圆点变灰', () => {
    bar.update(snap({ state: 'PAUSED' }), 'review');
    expect(bar.el.querySelector('#rec-bar-text')!.textContent).toBe('已暂停 · 已拜访 3 户');
    expect(bar.el.querySelector('#rec-bar-toggle')!.textContent).toBe('继续');
    expect(bar.el.querySelector('#rec-bar-dot')!.classList.contains('paused')).toBe(true);
  });

  it('四个全屏页都显示；户数变化会刷新文案', () => {
    for (const v of ['plan', 'history', 'review', 'optimize']) {
      bar.update(snap({ nodes: { length: 7 } }), v);
      expect(bar.el.hidden, v).toBe(false);
      expect(bar.el.querySelector('#rec-bar-text')!.textContent).toBe('记录中 · 已拜访 7 户');
    }
  });

  it('三个按钮各回传一次（回记录页 / 暂停·继续 / 结束）', () => {
    bar.update(snap(), 'history');
    bar.el.querySelector<HTMLButtonElement>('#rec-bar-main')!.click();
    bar.el.querySelector<HTMLButtonElement>('#rec-bar-toggle')!.click();
    bar.el.querySelector<HTMLButtonElement>('#rec-bar-finish')!.click();
    expect(onMain).toHaveBeenCalledTimes(1);
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  it('回到记录页后再次隐藏并撤掉 body 下移', () => {
    bar.update(snap(), 'history');
    bar.update(snap(), 'record');
    expect(bar.el.hidden).toBe(true);
    expect(document.body.classList.contains('rec-bar-on')).toBe(false);
  });

  it('结束录制后隐藏（不会留下「记录中」的假象）', () => {
    bar.update(snap(), 'review');
    bar.update(snap({ state: 'FINISHED', finished: true }), 'review');
    expect(bar.el.hidden).toBe(true);
    expect(document.body.classList.contains('rec-bar-on')).toBe(false);
  });
});
