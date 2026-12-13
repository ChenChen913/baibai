import { describe, expect, it } from 'vitest';
import manifestRaw from '../public/manifest.webmanifest?raw';

interface Manifest {
  name: string;
  short_name: string;
  background_color: string;
  theme_color: string;
  icons: { src: string; sizes: string; type: string }[];
}

const manifest = JSON.parse(manifestRaw) as Manifest;
/** public/ 下真实存在的图标（Vite glob，测试里不引入 node:fs） */
const iconFiles = Object.keys(import.meta.glob('../public/icons/*.png'));

/**
 * P3-3：manifest 的 background_color 曾是 #fff7ec，而 body 是 #1c1917 → 启动闪白。
 * 这里只断言 manifest 侧；「与 body 实际背景一致」这一半在浏览器冒烟里用
 * getComputedStyle(document.body).backgroundColor 复核（vitest 默认把 CSS 导入置空，读不到样式）。
 */
describe('PWA manifest（P3-3）', () => {
  it('background_color 与应用外壳的深色背景一致，不再是暖白', () => {
    expect(manifest.background_color.toLowerCase()).toBe('#1c1917');
  });

  it('声明的图标文件都存在', () => {
    expect(manifest.icons.length).toBeGreaterThan(0);
    for (const icon of manifest.icons) {
      expect(iconFiles, icon.src).toContain(`../public/${icon.src}`);
    }
  });
});
