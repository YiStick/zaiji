/** @file 为打包脚本提供统一路径查询或原地归档入口，只有 organize 明确执行文件重命名。 */
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { organizeTestInstaller, readTestInstallerPaths } from './test-installer-paths.ts';

/** projectRoot 由脚本位置定位，action 只允许路径查询与归档两种固定操作。 */
const projectRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const action = process.argv[2] ?? 'paths';
if (action === 'paths') console.info(JSON.stringify(readTestInstallerPaths(projectRoot)));
else if (action === 'organize') console.info(organizeTestInstaller(projectRoot));
else throw new Error('仅支持 paths 或 organize 操作');
