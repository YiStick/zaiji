/** @file 核对仓库文件边界、大小写、JSON 和本地文档链接，不写源码或读取仓库外资料。 */
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';

/** 仓库文件检查的计数与逐项错误，不包含文件正文或凭据。 */
export interface RepositoryAudit {
  /** 结构、数据格式、链接或管理范围错误。 */
  errors: string[];
  /** 已解析的 JSON 和 Markdown 文件数量。 */
  jsonCount: number;
  markdownCount: number;
}

/** 判断路径是否在根目录内。@param root 明确的仓库根。@param target 目标路径。@returns 是否未越出仓库。 */
function inside(root: string, target: string): boolean {
  /** local 保留平台路径语义，不通过字符串前缀混淆相邻目录。 */
  const local = relative(root, target);
  return local !== '..' && !local.startsWith(`..${sep}`) && !isAbsolute(local);
}

/** 检查当前源文件集合。@param root 仓库根目录。@param paths Git 管理和新增的文件。@returns 错误及实际检查计数。 */
export function auditRepositoryFiles(root: string, paths: readonly string[]): RepositoryAudit {
  /** files 去重，aliases 识别 Windows 上会发生覆盖的大小写同名路径。 */
  const files = new Set(paths);
  const aliases = new Map<string, string>();
  const result: RepositoryAudit = { errors: [], jsonCount: 0, markdownCount: 0 };
  for (const file of files) {
    /** location 在读取前限制到仓库；alias、previous 用于跨平台同名核对。 */
    const location = resolve(root, file);
    const alias = file.normalize('NFC').toLowerCase();
    const previous = aliases.get(alias);
    aliases.set(alias, file);
    if (previous && previous !== file)
      result.errors.push(`大小写或 Unicode 路径冲突：${previous} / ${file}`);
    if (isAbsolute(file) || !inside(root, location)) {
      result.errors.push(`源文件越出仓库：${file}`);
      continue;
    }
    if (
      /(^|\/)(node_modules|target(?:-[^/]*)?|dist|coverage|\.asset-cache|\.ruff_cache|\.git)\//.test(
        file,
      ) ||
      /^crates\/live-reader\/[^/]+\.(json|txt|png|done|start)$/.test(file) ||
      /^crates\/live-reader\/.+\/results\//.test(file) ||
      /(^|\/)(result-.*\.json|launch-\d+\.txt|team-presets-\d+\.json|preset-members-\d+\.json|identity-.*\.(json|lock)|[0-9]+\.(done|start))$/i.test(
        file,
      ) ||
      /\.(exe|dll|pdb|obj|lib|exp|etl|pem)$/i.test(file) ||
      /(^|\/)updater-private/i.test(file) ||
      (/(^|\/)\.env(?:$|\.)/.test(file) && !file.endsWith('.env.example'))
    )
      result.errors.push(`运行数据、依赖或产物进入源码清单：${file}`);
    if (!existsSync(location) || !lstatSync(location).isFile()) {
      result.errors.push(`源文件缺失或不是普通文件：${file}`);
      continue;
    }
    if (!/\.(md|json|rs|ts|tsx|ps1|py|cjs)$/.test(file)) continue;
    /** text 只用于本地结构检查，不在错误信息中输出账号或配置正文。 */
    const text = readFileSync(location, 'utf8');
    if (
      /\.(rs|ts|tsx|ps1|py|cjs)$/.test(file) &&
      /[A-Z]:[/\\]+workpace[/\\]+(?:zaiji[/\\]+)?(?:apps[/\\]+desktop|crates[/\\]+live-reader|crates[/\\]+multi-launch|yys-helper|yys-live-reader|resource-probe|hunling-render-probe|reader-probe|yys-reader-probe)[/\\]/.test(
        text,
      )
    )
      result.errors.push(`维护代码使用固定工作区路径：${file}`);
    if (file.endsWith('.json')) {
      result.jsonCount++;
      try {
        JSON.parse(text.replace(/^\uFEFF/, ''));
      } catch {
        result.errors.push(`JSON 格式无效：${file}`);
      }
    }
    if (!file.endsWith('.md')) continue;
    result.markdownCount++;
    /** 历史归档目录 docs/archive/ 只读冻结，不校验指向历史路径的相对链接。 */
    if (file.startsWith('docs/archive/')) continue;
    for (const match of text.matchAll(/\]\(([^)]+)\)/g)) {
      /** link 去除锚点并统一为 POSIX 斜杠；网络来源和明确的外部协议不当作本地源码依赖。 */
      const link = match[1].replace(/^<|>$/g, '').split('#')[0].replaceAll('\\', '/');
      if (!link || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(link)) continue;
      /** target 和 local 是实际目标及 Git 相对位置，不能借用仓库外或被忽略的旧产物。 */
      const target = resolve(dirname(location), link);
      const local = relative(root, target).replaceAll('\\', '/');
      const directory = existsSync(target) && lstatSync(target).isDirectory();
      const trackedDirectory =
        directory && (!local || [...files].some((entry) => entry.startsWith(`${local}/`)));
      if (!inside(root, target) || (!files.has(local) && !trackedDirectory) || !existsSync(target))
        result.errors.push(`本地链接目标未随仓库交付：${file} -> ${link}`);
    }
  }
  return result;
}
