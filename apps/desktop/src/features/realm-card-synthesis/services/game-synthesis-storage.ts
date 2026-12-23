/** @file 将已核对的游戏方案按角色保存，读取时重新校验方案码。 */
import { decodeGameSynthesisCode } from '../model/game-synthesis-code';
import type { GameSynthesisScheme } from '../model/game-synthesis-code';

/** 最近一次导入的游戏方案清单。 */
export interface SavedGameSynthesis {
  /** 依游戏导出的顺序保留的方案。 */
  readonly schemes: readonly GameSynthesisScheme[];
  /** 崽记收到方案码的 UTC 时刻，与库存读取时间独立。 */
  readonly importedAt: string;
}

/** 本地方案以稳定的区服与角色编号分开，旧版本可按前缀迁移。 */
const STORAGE_PREFIX = 'yys-helper.realm-card-synthesis.v1.';

/** 加载角色的最近导入。@param role 当前角色的档案键。@returns 未曾导入时为空。 */
export function loadGameSynthesis(role: string): SavedGameSynthesis | null {
  /** source 是已保存的代码及导入时刻。 */
  const source = localStorage.getItem(STORAGE_PREFIX + role);
  if (source === null) return null;
  /** record 经过运行时校验后才参与解析。 */
  const record: unknown = JSON.parse(source);
  if (
    !record ||
    typeof record !== 'object' ||
    !('payload' in record) ||
    !('importedAt' in record) ||
    typeof record.payload !== 'string' ||
    typeof record.importedAt !== 'string' ||
    !Number.isFinite(Date.parse(record.importedAt))
  )
    throw new Error('本地结界卡方案记录无效。');
  return {
    schemes: decodeGameSynthesisCode(record.payload).schemes,
    importedAt: record.importedAt,
  };
}

/** 用新导入替换当前角色的清单。@param role 当前档案键。@param input 游戏分享文本。@returns 已成功保存的方案。 */
export function saveGameSynthesis(role: string, input: string): SavedGameSynthesis {
  /** decoded 先校验所有记录，解析失败时保留此前方案。 */
  const decoded = decodeGameSynthesisCode(input);
  const importedAt = new Date().toISOString();
  try {
    localStorage.setItem(
      STORAGE_PREFIX + role,
      JSON.stringify({ payload: decoded.payload, importedAt }),
    );
  } catch {
    throw new Error('无法保存本地方案，请检查存储空间后重试。');
  }
  return { schemes: decoded.schemes, importedAt };
}
