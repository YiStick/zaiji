/** @file 桌宠按需模型管理与下载引擎的 Tauri IPC 桥接，字段命名与 Rust 侧 camelCase 契约一致。 */
import { Channel, invoke } from '@tauri-apps/api/core';
import { getClientCategoryLogger } from '../../../shared/logging/client-logger';
import { BUILTIN_PET_CHARACTER_IDS, builtinPetSeeds } from '../model/pet-catalog';
import { isValidPetModelId } from '../model/pet-model-url';
import { isPetDesktop } from './pet-bridge';

export {
  choosePetModelStorageDir,
  getPetModelStorageDir,
  setPetModelStorageDir,
  type PetModelMigrationResult,
  type PetModelStorageDir,
} from './pet-model-dir-bridge';

/** 已安装在本地磁盘的模型包元数据。 */
export interface InstalledPetModel {
  /** 模型包唯一标识。 */
  id: string;
  /** 已安装版本号。 */
  version: string;
  /** 本地已解压占用字节数。 */
  sizeBytes: number;
  /** 模型压缩包 SHA-256 摘要。 */
  sha256: string;
  /** 来源说明（例如 `github-release` / `dev-import`）。 */
  source: string;
  /** 安装时间戳（ISO 字符串或毫秒文本）。 */
  installedAt: string;
}

/** 模型下载流水线的阶段状态。 */
export type PetDownloadStage = 'downloading' | 'verifying' | 'extracting' | 'done';

/** Rust 通过 Tauri Channel 流式推送的下载进度事件。 */
export interface PetDownloadProgress {
  /** 目标模型标识。 */
  modelId: string;
  /** 当前所处阶段。 */
  stage: PetDownloadStage;
  /** 已下载字节数。 */
  downloadedBytes: number;
  /** 文件总字节数，服务器未返回 Content-Length 时为 `null`。 */
  totalBytes: number | null;
}

/** 触发 Rust 下载引擎时的输入参数。 */
export interface DownloadPetModelInput {
  /** 目标模型标识。 */
  modelId: string;
  /** 完整 HTTPS 压缩包下载地址（支持镜像前缀）。 */
  url: string;
  /** 期望的 64 位十六进制 SHA-256 摘要（原生下载引擎强制校验）。 */
  sha256: string;
  /** 期望安装版本号。 */
  version: string;
  /** 可选体积上限（字节），防止恶意超大包耗尽磁盘。 */
  maxBytes?: number;
}

/** 校验并规范化单条已安装模型记录。@param value 未知对象。@returns 已校验记录。 */
function parseInstalledModel(value: unknown): InstalledPetModel {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw new Error('已安装模型记录格式无效');
  const item = value as Record<string, unknown>;
  if (
    !isValidPetModelId(item.id) ||
    typeof item.version !== 'string' ||
    typeof item.sizeBytes !== 'number' ||
    !Number.isFinite(item.sizeBytes) ||
    typeof item.sha256 !== 'string' ||
    typeof item.source !== 'string' ||
    typeof item.installedAt !== 'string'
  )
    throw new Error('已安装模型元数据字段不完整');
  return {
    id: item.id,
    version: item.version,
    sizeBytes: item.sizeBytes,
    sha256: item.sha256,
    source: item.source,
    installedAt: item.installedAt,
  };
}

/** 校验原生返回的已安装模型数组。@param value 未知值。@returns 已校验列表。 */
function parseInstalledList(value: unknown): InstalledPetModel[] {
  if (!Array.isArray(value)) throw new Error('已安装模型列表返回格式无效');
  return value.map(parseInstalledModel);
}

/** 网页开发预览模式返回三款内置模拟记录，方便无 Tauri 环境预览完整交互。@returns 模拟已安装列表。 */
function webPreviewInstalledModels(): InstalledPetModel[] {
  return BUILTIN_PET_CHARACTER_IDS.map((id) => ({
    id,
    version: '1.0.0',
    sizeBytes: builtinPetSeeds[id].estimatedSizeBytes ?? 0,
    sha256: '',
    source: 'web-preview',
    installedAt: new Date(0).toISOString(),
  }));
}

/**
 * 列出本地所有已安装桌宠 3D 模型。
 * @returns 已安装模型元数据列表。
 */
export async function listInstalledPetModels(): Promise<InstalledPetModel[]> {
  if (!isPetDesktop()) return webPreviewInstalledModels();
  return parseInstalledList(await invoke<unknown>('list_installed_pet_models'));
}

/**
 * 从本地磁盘删除指定已安装模型并释放空间。
 * @param modelId 待删除模型标识。
 * @returns 删除任务。
 */
export async function removePetModel(modelId: string): Promise<void> {
  if (!isValidPetModelId(modelId)) throw new Error('待删除的模型标识无效');
  if (!isPetDesktop()) return;
  try {
    await invoke<void>('remove_pet_model', { modelId });
    getClientCategoryLogger('storage').info('已删除本地桌宠模型', { context: { modelId } });
  } catch (error) {
    getClientCategoryLogger('storage').captureError(error, '删除本地桌宠模型失败', { modelId });
    throw error;
  }
}

/**
 * 清理残留的未完成下载临时目录，返回释放的字节数。
 * @returns 释放的字节数。
 */
export async function clearPetModelStaging(): Promise<number> {
  if (!isPetDesktop()) return 0;
  const freed: unknown = await invoke<unknown>('clear_pet_model_staging');
  if (typeof freed !== 'number' || !Number.isFinite(freed) || freed < 0)
    throw new Error('清理缓存返回字节数无效');
  return freed;
}

/**
 * 开发模式快捷导入仓库 `public/assets/pets/*-3d` 到本机模型存储目录。
 * @returns 导入后的已安装模型列表。
 */
export async function importDevPetModels(): Promise<InstalledPetModel[]> {
  if (!isPetDesktop()) return webPreviewInstalledModels();
  return parseInstalledList(await invoke<unknown>('import_dev_pet_models'));
}

/**
 * 通过原生下载引擎按需下载、断点续传、校验并解压模型包。
 * @param input 下载地址、摘要与版本参数。
 * @param onProgress 可选流式进度回调。
 * @returns 安装完成后的模型元数据。
 */
export async function downloadPetModel(
  input: DownloadPetModelInput,
  onProgress?: (progress: PetDownloadProgress) => void,
): Promise<InstalledPetModel> {
  if (!isValidPetModelId(input.modelId)) throw new Error('下载模型标识无效');
  if (!isPetDesktop()) throw new Error('仅桌面客户端支持按需下载模型包');
  /** onEvent 通过 Tauri Channel 接收高频流式进度，避免全局事件广播开销。 */
  const onEvent = new Channel<PetDownloadProgress>();
  if (onProgress) {
    onEvent.onmessage = (message) => {
      if (message && typeof message.modelId === 'string') onProgress(message);
    };
  }
  const logger = getClientCategoryLogger('network');
  logger.info('开始下载桌宠模型包', {
    context: { modelId: input.modelId, version: input.version },
  });
  try {
    const result: unknown = await invoke<unknown>('download_pet_model', {
      input,
      onEvent,
    });
    const parsed = parseInstalledModel(result);
    logger.info('桌宠模型包下载安装完成', {
      context: {
        modelId: parsed.id,
        version: parsed.version,
        sizeBytes: parsed.sizeBytes,
      },
    });
    return parsed;
  } catch (error) {
    logger.captureError(error, '桌宠模型包下载失败', {
      modelId: input.modelId,
      version: input.version,
    });
    throw error;
  }
}

/**
 * 取消正在进行的指定模型下载任务。
 * @param modelId 目标模型标识。
 * @returns 是否成功命中并取消进行中的任务。
 */
export async function cancelPetModelDownload(modelId: string): Promise<boolean> {
  if (!isValidPetModelId(modelId)) return false;
  if (!isPetDesktop()) return false;
  const cancelled: unknown = await invoke<unknown>('cancel_pet_model_download', { modelId });
  return Boolean(cancelled);
}
