import { describe, expect, it, vi } from 'vitest';
import {
  ensureStoragePersistence,
  STORAGE_WARN_RATIO,
  type StorageLike,
} from '../src/storage-guard.js';

const granted: StorageLike = { persist: async () => true, persisted: async () => true };

describe('存储持久化（P2-7）', () => {
  it('不支持 Storage API：静默返回，不提示、不报错', async () => {
    const warn = vi.fn();
    const log = vi.fn();
    for (const st of [undefined, null, {} as StorageLike]) {
      await expect(ensureStoragePersistence(st, warn, log)).resolves.toBeUndefined();
    }
    expect(warn).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });

  it('未持久化 → 申请一次；已持久化 → 不重复申请', async () => {
    const persist = vi.fn(async () => true);
    const persisted = vi.fn(async () => false);
    await ensureStoragePersistence({ persist, persisted }, vi.fn());
    expect(persisted).toHaveBeenCalledTimes(1);
    expect(persist).toHaveBeenCalledTimes(1);

    const persist2 = vi.fn(async () => true);
    const persisted2 = vi.fn(async () => true);
    await ensureStoragePersistence({ persist: persist2, persisted: persisted2 }, vi.fn());
    expect(persisted2).toHaveBeenCalledTimes(1);
    expect(persist2).not.toHaveBeenCalled();
  });

  it('没有 persisted()（旧实现）也照常申请', async () => {
    const persist = vi.fn(async () => false);
    await ensureStoragePersistence({ persist }, vi.fn());
    expect(persist).toHaveBeenCalledTimes(1);
  });

  it('占用率超过 80% → 提示导出备份；未超过不提示', async () => {
    expect(STORAGE_WARN_RATIO).toBe(0.8);

    const warn = vi.fn();
    await ensureStoragePersistence(
      { ...granted, estimate: async () => ({ usage: 85, quota: 100 }) },
      warn,
    );
    expect(warn).toHaveBeenCalledWith('本地存储已用 85%，建议尽快导出备份');

    const warn2 = vi.fn();
    await ensureStoragePersistence(
      { ...granted, estimate: async () => ({ usage: 79, quota: 100 }) },
      warn2,
    );
    expect(warn2).not.toHaveBeenCalled();
  });

  it('恰好 80% 不提示（阈值是「超过」）', async () => {
    const warn = vi.fn();
    await ensureStoragePersistence(
      { ...granted, estimate: async () => ({ usage: 80, quota: 100 }) },
      warn,
    );
    expect(warn).not.toHaveBeenCalled();
  });

  it('quota / usage 缺失或为 0：不提示、不出现 NaN', async () => {
    for (const est of [{}, { usage: 5 }, { quota: 100 }, { usage: 0, quota: 0 }]) {
      const warn = vi.fn();
      await ensureStoragePersistence({ ...granted, estimate: async () => est }, warn);
      expect(warn).not.toHaveBeenCalled();
    }
  });

  it('没有 estimate()：只申请、不提示', async () => {
    const warn = vi.fn();
    const persist = vi.fn(async () => true);
    await ensureStoragePersistence({ persist, persisted: async () => false }, warn);
    expect(persist).toHaveBeenCalledTimes(1);
    expect(warn).not.toHaveBeenCalled();
  });

  it('API 抛错：记日志、不抛、不提示（不能影响启动）', async () => {
    const warn = vi.fn();
    const log = vi.fn();
    await expect(
      ensureStoragePersistence(
        {
          persist: async () => {
            throw new Error('denied');
          },
        },
        warn,
        log,
      ),
    ).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledTimes(1);
    expect(warn).not.toHaveBeenCalled();

    const log2 = vi.fn();
    await expect(
      ensureStoragePersistence(
        { ...granted, estimate: async () => Promise.reject(new Error('boom')) },
        vi.fn(),
        log2,
      ),
    ).resolves.toBeUndefined();
    expect(log2).toHaveBeenCalledTimes(1);
  });
});
