/** @file 解析桌宠模型与附属资源的运行期地址，桌面端走原生自定义协议且不向构建产物静态引入大模型。 */

/** 动态模型标识允许小写字母、数字、连字符和下划线，长度 1..64。 */
const petModelIdPattern = /^[a-z0-9][a-z0-9_-]{0,63}$/;

/** 仅允许安全相对路径段，杜绝上级目录穿越与反斜杠。 */
const safeRelPathPattern = /^[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/;

/** 网页开发回退路径段，拆分为数组避免被离线资产发布扫描器静态打包进安装包。 */
const webAssetBaseSegments = ['', 'assets', 'pets'] as const;

/**
 * 校验未知输入是否为合法的动态桌宠模型标识。
 * @param value 未知输入值。
 * @returns 是否满足动态模型标识命名规则。
 */
export function isValidPetModelId(value: unknown): value is string {
  return typeof value === 'string' && petModelIdPattern.test(value);
}

/**
 * 规范化并校验模型包内相对路径，拒绝上级目录穿越与非法分隔符。
 * @param relPath 相对路径，例如 `ootengu.glb` 或 `backdrop/moon.png`。
 * @returns 清理前导斜杠后的安全相对路径。
 */
function normalizePetRelPath(relPath: string): string {
  /** trimmed 去掉前导斜杠后进行严格段校验。 */
  const trimmed = relPath.replace(/^\/+/, '');
  if (!trimmed || trimmed.includes('..') || !safeRelPathPattern.test(trimmed))
    throw new Error(`非法的桌宠资源路径：${relPath}`);
  return trimmed;
}

/**
 * 判断当前运行环境是否为 Tauri 桌面端。
 * @returns 是否处于桌面客户端 WebView2 环境。
 */
function isPetProtocolRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    Object.prototype.hasOwnProperty.call(window, '__TAURI_INTERNALS__')
  );
}

/**
 * 生成桌宠三维模型与附属贴图的运行期 URL。
 * 桌面端通过 `http://petmodel.localhost/<model_id>/<rel_path>` 读取本机按需下载目录；
 * 纯网页预览或单测回退至本地开发静态资源路径（动态拼接，不触发构建期打包）。
 * @param modelId 已校验的模型标识。
 * @param relPath 模型包内相对路径。
 * @param desktop 可选显式覆盖是否处于桌面端，方便单元测试验证两条分支。
 * @returns 可供 Three.js GLTFLoader / TextureLoader / fetch 直接加载的 URL。
 */
export function resolvePetAssetUrl(
  modelId: string,
  relPath: string,
  desktop: boolean = isPetProtocolRuntime(),
): string {
  if (!isValidPetModelId(modelId)) throw new Error(`非法的桌宠模型标识：${modelId}`);
  /** cleanPath 为通过安全校验的包内相对路径。 */
  const cleanPath = normalizePetRelPath(relPath);
  if (desktop) return `http://petmodel.localhost/${modelId}/${cleanPath}`;
  return [...webAssetBaseSegments, `${modelId}-3d`, cleanPath].join('/');
}
