/**
 * @file 阵容配置视图模式（专业工作台 / 沉浸一图流）的 localStorage 持久化辅助。
 */
import { LINEUP_VIEW_MODE_STORAGE_KEY } from '../services/lineup-storage';

/** 阵容配置支持的两种工作台布局模式。 */
export type LineupViewMode = 'studio' | 'immersive';

/** 读取上次选择的视图模式；缺省或非法时回退至「专业工作台」。@returns 当前视图模式。 */
export function loadLineupViewMode(): LineupViewMode {
  try {
    const raw = localStorage.getItem(LINEUP_VIEW_MODE_STORAGE_KEY);
    return raw === 'immersive' ? 'immersive' : 'studio';
  } catch {
    return 'studio';
  }
}

/** 持久化当前视图模式到 localStorage。@param mode 目标视图模式。 */
export function saveLineupViewMode(mode: LineupViewMode): void {
  try {
    localStorage.setItem(LINEUP_VIEW_MODE_STORAGE_KEY, mode);
  } catch {
    /** 忽略受限存储环境下的写入异常。 */
  }
}
