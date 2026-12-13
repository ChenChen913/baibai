/**
 * P2-8：触发浏览器下载一个 Blob。
 *
 * 不能立刻吊销 objectURL——Safari / iOS 是异步去取 blob 的，点击后马上 revoke 会下载失败。
 * 延迟 revokeDelayMs 再释放（导出文件不大，10s 足够浏览器把下载排上队）。
 */

export const REVOKE_DELAY_MS = 10_000;

export function downloadBlob(blob: Blob, filename: string, revokeDelayMs = REVOKE_DELAY_MS): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), revokeDelayMs);
}
