/**
 * P2-7：申请持久化存储，避免 IndexedDB 被系统回收；占用超 80% 时提示导出备份。
 * 从 main.ts 抽出——storage 与提示函数都由调用方注入，便于单测。
 */

export interface StorageLike {
  persist?: () => Promise<boolean>;
  persisted?: () => Promise<boolean>;
  estimate?: () => Promise<{ usage?: number; quota?: number }>;
}

/** 占用率超过这个比例就提示用户导出备份 */
export const STORAGE_WARN_RATIO = 0.8;

export async function ensureStoragePersistence(
  storage: StorageLike | null | undefined,
  warn: (msg: string) => void,
  log: (e: unknown) => void = () => {},
): Promise<void> {
  try {
    if (!storage?.persist) return; // 旧版 Safari / 非安全上下文不支持
    const already = storage.persisted ? await storage.persisted() : false;
    if (!already) await storage.persist();
    if (!storage.estimate) return;
    const est = await storage.estimate();
    if (est.quota && est.usage !== undefined && est.usage / est.quota > STORAGE_WARN_RATIO) {
      warn(`本地存储已用 ${Math.round((est.usage / est.quota) * 100)}%，建议尽快导出备份`);
    }
  } catch (e) {
    log(e); // 存储 API 不可用/被拒绝都不能影响启动
  }
}
