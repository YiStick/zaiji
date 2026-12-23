/** @file 桌宠模型自定义存储目录查询、系统目录选择与自动迁移的 Tauri IPC 桥接。 */
import { invoke } from '@tauri-apps/api/core';
import { getClientCategoryLogger } from '../../../shared/logging/client-logger';
import { isPetDesktop } from './pet-bridge';

/** 当前生效的模型存储目录状态。 */
export interface PetModelStorageDir {
  /** 当前实际使用的模型根目录绝对路径。 */
  readonly currentDir: string;
  /** 应用默认模型根目录绝对路径。 */
  readonly defaultDir: string;
  /** 当前是否启用了用户自定义目录。 */
  readonly isCustom: boolean;
}

/** 切换或恢复模型存储目录并完成数据迁移后的原生返回结果。 */
export interface PetModelMigrationResult {
  /** 切换后生效的模型根目录绝对路径。 */
  readonly currentDir: string;
  /** 应用默认模型根目录绝对路径。 */
  readonly defaultDir: string;
  /** 切换后是否为自定义目录。 */
  readonly isCustom: boolean;
  /** 本次自动迁移成功的模型数量。 */
  readonly migratedCount: number;
  /** 本次自动迁移的总字节数。 */
  readonly migratedBytes: number;
}

/** 校验原生返回的存储目录对象。@param value 未知载荷。@returns 已校验的目录信息。 */
function parseStorageDir(value: unknown): PetModelStorageDir {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw new Error('模型存储目录信息格式无效');
  const item = value as Record<string, unknown>;
  if (
    typeof item.currentDir !== 'string' ||
    item.currentDir.trim().length === 0 ||
    typeof item.defaultDir !== 'string' ||
    item.defaultDir.trim().length === 0 ||
    typeof item.isCustom !== 'boolean'
  )
    throw new Error('模型存储目录字段不完整');
  return {
    currentDir: item.currentDir,
    defaultDir: item.defaultDir,
    isCustom: item.isCustom,
  };
}

/** 校验原生返回的目录迁移结果对象。@param value 未知载荷。@returns 已校验的迁移结果。 */
function parseMigrationResult(value: unknown): PetModelMigrationResult {
  const base = parseStorageDir(value);
  const item = value as Record<string, unknown>;
  if (
    typeof item.migratedCount !== 'number' ||
    !Number.isFinite(item.migratedCount) ||
    item.migratedCount < 0 ||
    typeof item.migratedBytes !== 'number' ||
    !Number.isFinite(item.migratedBytes) ||
    item.migratedBytes < 0
  )
    throw new Error('模型目录迁移统计字段无效');
  return {
    ...base,
    migratedCount: item.migratedCount,
    migratedBytes: item.migratedBytes,
  };
}

/**
 * 读取当前模型存储目录与默认目录状态；网页预览模式返回 `null`。
 * @returns 目录配置或 `null`。
 */
export async function getPetModelStorageDir(): Promise<PetModelStorageDir | null> {
  if (!isPetDesktop()) return null;
  return parseStorageDir(await invoke<unknown>('get_pet_model_storage_dir'));
}

/**
 * 打开系统目录选择对话框，供用户挑选新的模型存储根目录；取消或非桌面端返回 `null`。
 * @returns 用户选中的目录绝对路径或 `null`。
 */
export async function choosePetModelStorageDir(): Promise<string | null> {
  if (!isPetDesktop()) return null;
  const picked: unknown = await invoke<unknown>('choose_pet_model_storage_dir');
  if (picked === null || picked === '') return null;
  if (typeof picked !== 'string') throw new Error('所选模型存储目录格式无效');
  return picked;
}

/**
 * 切换模型存储目录并自动迁移现有已下载模型；传入 `null` 表示恢复默认目录并迁回数据。
 * @param targetDir 目标目录绝对路径，或 `null` 恢复默认目录。
 * @returns 切换后的目录信息与本次迁移数量、字节统计。
 */
export async function setPetModelStorageDir(
  targetDir: string | null,
): Promise<PetModelMigrationResult> {
  if (!isPetDesktop()) throw new Error('仅桌面客户端支持更改模型存储目录');
  if (targetDir !== null && targetDir.trim().length === 0)
    throw new Error('目标存储目录路径不能为空');
  const logger = getClientCategoryLogger('storage');
  try {
    const result = parseMigrationResult(
      await invoke<unknown>('set_pet_model_storage_dir', { targetDir }),
    );
    logger.info('桌宠模型存储目录切换完成', {
      context: {
        isCustom: result.isCustom,
        migratedCount: result.migratedCount,
        migratedBytes: result.migratedBytes,
      },
    });
    return result;
  } catch (error) {
    logger.captureError(error, '桌宠模型存储目录切换失败', { restoreDefault: targetDir === null });
    throw error;
  }
}
