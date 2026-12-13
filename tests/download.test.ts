// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { downloadBlob, REVOKE_DELAY_MS } from '../src/download.js';

type UrlStatics = Record<string, unknown>;

let createObjectURL: ReturnType<typeof vi.fn<(obj: Blob | MediaSource) => string>>;
let revokeObjectURL: ReturnType<typeof vi.fn<(url: string) => void>>;
let clicks: HTMLAnchorElement[];

beforeEach(() => {
  vi.useFakeTimers();
  clicks = [];
  createObjectURL = vi.fn(() => 'blob:mock-url');
  revokeObjectURL = vi.fn();
  (URL as unknown as UrlStatics).createObjectURL = createObjectURL;
  (URL as unknown as UrlStatics).revokeObjectURL = revokeObjectURL;
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    clicks.push(this);
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete (URL as unknown as UrlStatics).createObjectURL;
  delete (URL as unknown as UrlStatics).revokeObjectURL;
});

describe('导出下载（P2-8）', () => {
  it('点击即下载：blob URL 与文件名正确', () => {
    const blob = new Blob(['{}'], { type: 'application/json' });
    downloadBlob(blob, 'baibai-backup-2026-12-13.json');
    expect(createObjectURL).toHaveBeenCalledWith(blob);
    expect(clicks).toHaveLength(1);
    expect(clicks[0].download).toBe('baibai-backup-2026-12-13.json');
    expect(clicks[0].href).toBe('blob:mock-url');
  });

  it('点击后不立刻吊销，延迟到期才吊销（Safari / iOS 异步取 blob）', () => {
    downloadBlob(new Blob(['x']), 'a.json');
    expect(revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(REVOKE_DELAY_MS - 1);
    expect(revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(revokeObjectURL).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-url');
  });

  it('每次下载各自吊销自己的 URL，可自定义延迟', () => {
    createObjectURL.mockReturnValueOnce('blob:1').mockReturnValueOnce('blob:2');
    downloadBlob(new Blob(['1']), '1.json', 1000);
    downloadBlob(new Blob(['2']), '2.json', 2000);

    vi.advanceTimersByTime(1000);
    expect(revokeObjectURL).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenLastCalledWith('blob:1');

    vi.advanceTimersByTime(1000);
    expect(revokeObjectURL).toHaveBeenCalledTimes(2);
    expect(revokeObjectURL).toHaveBeenLastCalledWith('blob:2');
  });
});
