import { describe, expect, it } from 'vitest';
import swRaw from '../public/sw.js?raw';

/**
 * `public/sw.js` 由浏览器直接加载（不经 Vite 转译），必须是**纯 JS**。
 * 一旦混入 TypeScript 语法（例如 `async function f(): Promise<void>`），
 * 浏览器会在注册阶段报「ServiceWorker script evaluation failed」，
 * 离线缓存与瓦片预载整体失效——`npm run build` 与单测都抓不到，只有线上冒烟能发现。
 * `new Function(src)` 只编译不执行，正好用来当语法闸门。
 */
describe('Service Worker 脚本（PWA 离线）', () => {
  it('是合法的纯 JS，不含 TS 注解', () => {
    expect(() => new Function(swRaw)).not.toThrow();
  });

  it('仍保留运行时缓存与瓦片缓存的注册', () => {
    expect(swRaw).toContain("addEventListener('fetch'");
    expect(swRaw).toContain('baibai-tiles-v1');
  });
});
