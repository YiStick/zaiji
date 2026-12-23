/** @file 核对 NSIS 输入清单、组件架构及依赖，生成测试包哈希记录，不执行系统安装。 */
import { ok, deepStrictEqual } from 'node:assert/strict';
import { readFileSync, writeFileSync, statSync } from 'node:fs';
import { resolve, basename } from 'node:path';
import { createHash } from 'node:crypto';
import { nsisPayloadSha256 } from './nsis-payload.ts';
import { readTestInstallerPaths } from './test-installer-paths.ts';

/**
 * 读取 Windows PE 的直接依赖，确认读取组件不依赖额外 VC 运行库。
 * @param data 完整程序文件字节。
 * @returns 程序架构和导入 DLL 名称。
 */
function peImports(data: Buffer): { machine: number; imports: string[] } {
  /** pe、optional、size 为 PE 头与可选头位置；count 是节数量。 */
  const pe = data.readUInt32LE(60);
  ok(data.toString('ascii', pe, pe + 4) === 'PE\0\0', '不是有效 PE 程序');
  const optional = pe + 24;
  const size = data.readUInt16LE(pe + 20);
  const count = data.readUInt16LE(pe + 6);
  /** sections 用于将虚拟地址映射到文件内偏移。 */
  const sections = Array.from({ length: count }, (_, index) => {
    /** position 为当前节头的起点。 */
    const position = optional + size + index * 40;
    return {
      size: Math.max(data.readUInt32LE(position + 8), data.readUInt32LE(position + 16)),
      rva: data.readUInt32LE(position + 12),
      raw: data.readUInt32LE(position + 20),
    };
  });
  /** 映射 PE 虚拟地址。@param rva 文件声明的虚拟地址。@returns 文件偏移。 */
  function offset(rva: number): number {
    /** section 为包含该地址的节，头部地址按原偏移处理。 */
    const section = sections.find((item) => rva >= item.rva && rva < item.rva + item.size);
    return section ? section.raw + rva - section.rva : rva;
  }
  /** directory、imports 分别为导入目录和最终依赖名称。 */
  const directory = optional + (data.readUInt16LE(optional) === 0x20b ? 112 : 96);
  const imports: string[] = [];
  /** position 逐个遍历固定长度的导入描述符，零地址表示结束。 */
  let position = offset(data.readUInt32LE(directory + 8));
  while (position && data.readUInt32LE(position + 12)) {
    /** start、end 是本条依赖的 NUL 结尾名称范围。 */
    const start = offset(data.readUInt32LE(position + 12));
    const end = data.indexOf(0, start);
    ok(end >= start, 'PE 依赖名称未结束');
    imports.push(data.toString('ascii', start, end));
    position += 20;
  }
  return { machine: data.readUInt16LE(pe + 4), imports };
}

/** 计算完整内容哈希。@param data 文件字节。@returns SHA-256 十六进制值。 */
function sha256(data: Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

/** version、installer 共用版本目录契约，验收不再读取 NSIS 根目录中的散包。 */
const { version, installer } = readTestInstallerPaths(resolve('.'));
/** appConfig 提供对外主程序名称，不根据内部 Cargo 工程名猜测交付文件名。 */
const appConfig: unknown = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8'));
ok(
  appConfig &&
    typeof appConfig === 'object' &&
    'mainBinaryName' in appConfig &&
    typeof appConfig.mainBinaryName === 'string',
);
const binaryName = appConfig.mainBinaryName;
ok(
  binaryName.trim().length > 0 &&
    !/[\\/]/.test(binaryName) &&
    !binaryName.toLowerCase().endsWith('.exe'),
  '主程序名称必须是不带扩展名的文件名',
);
/** script 为本次明确的 x64 NSIS 构建输入清单。 */
const script = readFileSync('src-tauri/target/release/nsis/x64/installer.nsi', 'utf8');
ok(
  script.includes(`!define MAINBINARYNAME "${binaryName}"`) &&
    script.includes('!define INSTALLDIRNAME "Zaiji"'),
  '安装包主程序名称或英文默认安装目录与配置不一致',
);
ok(
  script.includes('!insertmacro ZaijiChooseDefaultMaintenanceOption') &&
    script.includes('!insertmacro ZaijiReadMaintenanceOption') &&
    script.includes('!insertmacro ZaijiOverrideZhCnStrings'),
  '安装脚本未接入覆盖升级维护页与中文引导文案',
);
ok(
  script.includes('!insertmacro ZaijiPrepareSafeOldUninstall') &&
    script.includes('!insertmacro ZaijiAppendSafeOldUninstallArgs') &&
    script.includes('!insertmacro ZaijiPurgeAfterReinstallUninstall') &&
    script.includes('!insertmacro NSIS_HOOK_POSTUNINSTALL'),
  '安装脚本未接入安全卸载前置护盾、旧版升级参数兜底与程序残留清理钩子',
);
ok(
  !script.includes('ZaijiInitUninstallConfirm') &&
    !script.includes('ZaijiForceUninstallDeleteData'),
  '卸载流程严禁默认强制勾选或强制置位删除用户数据',
);
/** hooksScript 为随安装包并入的 NSIS 钩子脚本，需与主模板一并校验零危险递归删除。 */
const hooksScript = readFileSync('src-tauri/windows/installer-hooks.nsh', 'utf8');
/** unsafeRmDirPattern 匹配任何带 /r 递归标志的 RMDir（含与 /REBOOTOK 组合），允许非递归 RMDir /REBOOTOK。 */
const unsafeRmDirPattern = /rmdir(?:\s+\/rebootok)*\s+\/r\b/i;
ok(
  !unsafeRmDirPattern.test(script),
  '生成的 installer.nsi 严禁包含会穿透 NTFS Junction 的递归 RMDir',
);
ok(
  !unsafeRmDirPattern.test(hooksScript),
  'installer-hooks.nsh 严禁包含会穿透 NTFS Junction 的递归 RMDir',
);
ok(
  script.includes('!insertmacro DEFINE_ZAIJI_SAFE_RMDIR_TREE ""') &&
    script.includes('!insertmacro DEFINE_ZAIJI_SAFE_RMDIR_TREE "un."') &&
    script.includes('ZaijiSafeRmDirTree') &&
    script.includes('un.ZaijiSafeRmDirTree'),
  '安装脚本未展开安装/卸载双版重解析点安全递归删除函数',
);
/** expectedReaders 为允许携带的读取组件；expectedPetAssets 为内置默认桌崽模型（不知火 · 蝶步韶华）运行期资源。 */
const expectedReaders = [
  'readers/zaiji-live-launcher.exe',
  'readers/zaiji_identity_agent_v1.dll',
  'readers/zaiji_live_agent_v1.dll',
  'readers/zaiji_location_agent_v1.dll',
];
const expectedPetAssets = [
  'pet-models/shiranui/animations.json',
  'pet-models/shiranui/backdrop/flow-mask.png',
  'pet-models/shiranui/backdrop/flow-noise-a.png',
  'pet-models/shiranui/backdrop/flow-noise-b.png',
  'pet-models/shiranui/backdrop/lantern-sprites.png',
  'pet-models/shiranui/backdrop/lantern.glb',
  'pet-models/shiranui/backdrop/lantern.png',
  'pet-models/shiranui/backdrop/light-streak.png',
  'pet-models/shiranui/backdrop/light.png',
  'pet-models/shiranui/backdrop/moon.png',
  'pet-models/shiranui/backdrop/ripple.png',
  'pet-models/shiranui/backdrop/water-flow.glb',
  'pet-models/shiranui/butterfly/book2-butterfly.glb',
  'pet-models/shiranui/butterfly/book2-butterfly.png',
  'pet-models/shiranui/shiranui.glb',
  'pet-models/shiranui/texture-0.png',
  'pet-models/shiranui/texture-1.png',
];
const expected = [...expectedReaders, ...expectedPetAssets];
/** resources 直接解析 NSIS 的文件指令，而非只依赖配置中的期望值。 */
const resources = [...script.matchAll(/^\s*File \/a "\/oname=([^"]+)" "([^"]+)"/gm)].map(
  (match) => ({ name: match[1].replaceAll('\\', '/'), source: resolve(match[2]) }),
);
deepStrictEqual(
  resources.map((item) => item.name).sort(),
  [...expected].sort(),
  '安装清单包含额外文件或缺少读取组件/内置桌崽资源',
);
ok(!script.includes('access_probe.exe'), '开发权限探针进入了安装包');
/** main、readerNames、records 为主程序与资源输入摘要，不保存开发机绝对路径。 */
const main = resolve('src-tauri/target/release', `${binaryName}.exe`);
const readerNames = new Set(expectedReaders);
const records = [{ name: basename(main), source: main }, ...resources].map((item) => {
  /** data 为实际输入字节；仅主程序与读取组件做 PE 架构与运行库校验，静态模型资源核对非空字节。 */
  const data = readFileSync(item.source);
  ok(data.length > 0, `组件或资源文件为空：${item.name}`);
  if (item.source === main || readerNames.has(item.name)) {
    const pe = peImports(data);
    ok(pe.machine === 0x8664, `组件不是 x64：${item.name}`);
    ok(
      !pe.imports.some((name) => /^(vcruntime|msvcp)\d/i.test(name)),
      `组件仍依赖额外 VC 运行库：${item.name}`,
    );
  }
  /** sourceSha256 对应构建输入；包内主程序采用 NSS 标记，需单独计算哈希。 */
  const sourceSha256 = sha256(data);
  return {
    name: item.name,
    bytes: data.length,
    sha256: item.source === main ? nsisPayloadSha256(data) : sourceSha256,
    ...(item.source === main ? { sourceSha256 } : {}),
  };
});
/** packageData、record 分别为最终安装程序及验证记录；本步骤不等同于完整安装验收。 */
const packageData = readFileSync(installer);
ok(packageData.subarray(0, 2).toString() === 'MZ', '安装程序头部无效');
ok(statSync(installer).size > 1_000_000, '安装程序大小异常');
const record = {
  version,
  platform: 'windows-x64',
  build: 'release-test',
  signed: false,
  installer: { name: basename(installer), bytes: packageData.length, sha256: sha256(packageData) },
  components: records,
  verified: [
    'nsis-input-allowlist',
    'x64-components',
    'no-extra-vc-runtime',
    'bundled-default-pet-model',
  ],
  fullInstallTested: false,
};
writeFileSync(`${installer}.manifest.json`, JSON.stringify(record, null, 2) + '\n');
console.info(JSON.stringify(record, null, 2));
