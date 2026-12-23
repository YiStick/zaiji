/** @file 启动页本机偏好的智能默认规则、白名单解析与跨组件订阅存储。 */
import {
  readClientSetting,
  removeClientSetting,
  writeClientSetting,
} from '../../shared/preferences/client-settings';

/** 持久化启动页偏好的客户端设置键，前后端白名单保持一致。 */
export const startupPageStorageKey = 'zaiji-startup-page-v1';

/** 用于判断用户是否已配置多开方案的客户端设置键，避免引入跨功能依赖。 */
const multiPresetsStorageKey = 'zaiji-multi-presets-v1';
const legacyMultiStorageKey = 'pinganchong-multi-v1';

/** 允许固定为启动页的主要功能页面，保持稳定顺序与文案。 */
export const startupPageOptions = [
  {
    id: 'windows',
    label: '多开窗口',
    description: '打开直接进入多开方案配置与窗口排列管理。',
  },
  {
    id: 'workbench',
    label: '工作台',
    description: '打开即在标题栏快捷启动多开方案，查看每日任务与活动。',
  },
  {
    id: 'reading',
    label: '数据档案',
    description: '打开即查看角色资产与本机历史记录。',
  },
  {
    id: 'desktop-pet',
    label: '桌崽',
    description: '打开直接管理桌面陪伴形象与开关。',
  },
] as const;

/** 单条可选启动页的展示与标识契约。 */
export type StartupPageOption = (typeof startupPageOptions)[number];

/** 合法启动页编号联合类型。 */
export type StartupPageId = StartupPageOption['id'];

/** 启动页偏好：自动智能推荐或显式指定页面。 */
export type StartupPagePreference = 'auto' | StartupPageId;

/** 新用户未配置多开方案时的默认启动页。 */
export const newUserDefaultStartupPage: StartupPageId = 'windows';

/** 已配置多开方案用户的默认启动页。 */
export const configuredDefaultStartupPage: StartupPageId = 'workbench';

/** 订阅变更回调，确保设置页状态实时一致。 */
const listeners = new Set<() => void>();

/** 判断候选值是否属于白名单启动页。@param value 未知外部输入。@returns 是否为合法启动页编号。 */
export function isStartupPageId(value: unknown): value is StartupPageId {
  return typeof value === 'string' && startupPageOptions.some((option) => option.id === value);
}

/** 判断候选值是否为合法启动页偏好（含自动模式）。@param value 未知外部输入。@returns 是否合法。 */
export function isStartupPagePreference(value: unknown): value is StartupPagePreference {
  return value === 'auto' || isStartupPageId(value);
}

/** 检查单个旧版窗口条目是否包含用户自定义配置。@param item 未知窗口条目。@returns 是否存在自定义字段。 */
function hasCustomLegacyProfile(item: unknown): boolean {
  if (typeof item !== 'object' || item === null) return false;
  const record = item as Record<string, unknown>;
  if (typeof record.title === 'string' && record.title.trim().length > 0) return true;
  if (typeof record.accountId === 'string' && record.accountId.trim().length > 0) return true;
  if (typeof record.width === 'number' && record.width !== 1280) return true;
  if (typeof record.height === 'number' && record.height !== 720) return true;
  if (typeof record.x === 'number' && record.x !== 0) return true;
  if (typeof record.y === 'number' && record.y !== 0) return true;
  return record.selected === false;
}

/** 判断本机是否已配置多开方案或旧版多开目录/自定义窗口。@returns 是否属于已配置多开方案的用户。 */
export function hasConfiguredMultiLaunch(): boolean {
  try {
    const presetsRaw = readClientSetting(multiPresetsStorageKey);
    if (presetsRaw !== null) {
      const parsed: unknown = JSON.parse(presetsRaw);
      if (
        typeof parsed === 'object' &&
        parsed !== null &&
        'presets' in parsed &&
        Array.isArray(parsed.presets) &&
        parsed.presets.length > 0
      ) {
        return true;
      }
    }
  } catch {
    /* 损坏的方案文本不影响继续判断旧版多开配置。 */
  }
  try {
    const legacyRaw = readClientSetting(legacyMultiStorageKey);
    if (legacyRaw !== null) {
      const parsed: unknown = JSON.parse(legacyRaw);
      if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
        const record = parsed as Record<string, unknown>;
        if (typeof record.root === 'string' && record.root.trim().length > 0) return true;
        if (Array.isArray(record.profiles) && record.profiles.length > 0) {
          if (record.profiles.length !== 2 || record.profiles.some(hasCustomLegacyProfile)) {
            return true;
          }
        }
      }
    }
  } catch {
    /* 损坏的旧版文本按未配置处理。 */
  }
  return false;
}

/** 计算自动模式当前实际生效的启动页。@returns 新用户为多开窗口，已配置多开方案用户为工作台。 */
export function resolveAutoStartupPage(): StartupPageId {
  return hasConfiguredMultiLaunch() ? configuredDefaultStartupPage : newUserDefaultStartupPage;
}

/** 解析存储中的启动页偏好，缺失或无效时回退为自动模式。@param raw 原始设置文本。@returns 启动页偏好。 */
export function resolveStartupPagePreference(raw: string | null): StartupPagePreference {
  if (raw === null) return 'auto';
  const trimmed = raw.trim();
  return isStartupPageId(trimmed) ? trimmed : 'auto';
}

/** 解析最终生效的启动页，缺失或无效值按自动规则决定。@param raw 原始设置文本。@returns 最终启动页编号。 */
export function resolveStartupPage(raw: string | null): StartupPageId {
  const preference = resolveStartupPagePreference(raw);
  return preference === 'auto' ? resolveAutoStartupPage() : preference;
}

/** 读取当前启动页偏好（自动或显式指定）。@returns 已校验的启动页偏好。 */
export function readStartupPagePreference(): StartupPagePreference {
  try {
    return resolveStartupPagePreference(readClientSetting(startupPageStorageKey));
  } catch {
    return 'auto';
  }
}

/** 读取当前实际生效的启动页编号，供应用初始化首屏使用。@returns 合法启动页编号。 */
export function readStartupPage(): StartupPageId {
  const preference = readStartupPagePreference();
  return preference === 'auto' ? resolveAutoStartupPage() : preference;
}

/** 写入启动页偏好；选自动模式时清空显式覆盖键。@param preference 目标偏好。@returns 是否提交成功。 */
export function writeStartupPagePreference(preference: StartupPagePreference): boolean {
  if (!isStartupPagePreference(preference)) return false;
  try {
    if (preference === 'auto') removeClientSetting(startupPageStorageKey);
    else writeClientSetting(startupPageStorageKey, preference);
  } catch {
    return false;
  }
  listeners.forEach((listener) => listener());
  return true;
}

/** 显式写入固定启动页编号。@param page 目标启动页编号。@returns 是否提交成功。 */
export function writeStartupPage(page: StartupPageId): boolean {
  return writeStartupPagePreference(page);
}

/** 订阅启动页偏好变更，同时监听跨窗口 storage 同步。@param listener 通知回调。@returns 取消订阅函数。 */
export function subscribeStartupPage(listener: () => void): () => void {
  listeners.add(listener);
  /** 仅响应启动页与多开配置相关键变更。@param event 存储事件。@returns 无返回值。 */
  function handleStorage(event: StorageEvent): void {
    if (
      event.key !== null &&
      event.key !== startupPageStorageKey &&
      event.key !== multiPresetsStorageKey &&
      event.key !== legacyMultiStorageKey
    ) {
      return;
    }
    listener();
  }
  window.addEventListener('storage', handleStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', handleStorage);
  };
}
