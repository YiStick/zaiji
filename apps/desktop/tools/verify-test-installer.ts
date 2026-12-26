/** @file 核对 NSIS 输入清单、组件架构及依赖，生成测试包或正式包哈希记录，不执行系统安装。 */
import { deepStrictEqual, ok } from 'node:assert/strict';
import { existsSync, lstatSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { nsisPayloadSha256 } from './nsis-payload.ts';
import { peImports, sha256, verifyUpdaterPublicKeyFile } from './pe-imports.ts';
import { readTestInstallerPaths } from './test-installer-paths.ts';

/** isRelease 为真时按 tauri.conf.json 校验正式版安装包与 Ed25519 更新公钥；否则校验测试包。 */
const isRelease = process.argv.includes('--release');

/** appConfig 提供对外主程序名与正式版本号，不根据内部 Cargo 工程名猜测交付文件名。 */
const appConfig: unknown = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8'));
ok(
  appConfig &&
    typeof appConfig === 'object' &&
    'mainBinaryName' in appConfig &&
    typeof appConfig.mainBinaryName === 'string' &&
    'version' in appConfig &&
    typeof appConfig.version === 'string',
);
const binaryName = appConfig.mainBinaryName;
ok(
  binaryName.trim().length > 0 &&
    !/[\\/]/.test(binaryName) &&
    !binaryName.toLowerCase().endsWith('.exe'),
  '主程序名称必须是不带扩展名的文件名',
);

let version: string;
let installer: string;
if (isRelease) {
  version = appConfig.version.trim();
  ok(
    /^\d+\.\d+\.\d+(?:-(?:alpha|beta|rc)\.[1-9]\d*)?$/.test(version),
    `发布版本号必须为标准 x.y.z 或预发布 x.y.z-(alpha|beta|rc).N SemVer，实际为 ${version}`,
  );
  verifyUpdaterPublicKeyFile(resolve('src-tauri/updater.pub'));
  installer = join(
    resolve('src-tauri/target/release/bundle/nsis'),
    `崽记_${version}_x64-setup.exe`,
  );
  ok(
    existsSync(installer) &&
      lstatSync(installer).isFile() &&
      !lstatSync(installer).isSymbolicLink(),
    `未找到正式安装包实体文件：${installer}`,
  );
} else {
  const testPaths = readTestInstallerPaths(resolve('.'));
  version = testPaths.version;
  installer = testPaths.installer;
}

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
ok(
  script.includes('!define INSTALLWEBVIEW2MODE "embedBootstrapper"') &&
    script.includes('InitPluginsDir') &&
    script.includes('"$PLUGINSDIR\\MicrosoftEdgeWebview2Setup.exe"') &&
    script.includes('ExecWait `"$6" ${WEBVIEW2INSTALLERARGS} /install` $1') &&
    !script.includes('$TEMP\\MicrosoftEdgeWebview2Setup.exe') &&
    !script.includes('$TEMP\\MicrosoftEdgeWebView2RuntimeInstaller.exe'),
  '安装脚本未启用内嵌 WebView2 引导器或未收口至私密 $PLUGINSDIR 双引号执行',
);
const bootstrapperMatch = /^!define WEBVIEW2BOOTSTRAPPERPATH "([^"]+)"$/m.exec(script);
ok(bootstrapperMatch?.[1], '安装脚本缺少内嵌 WebView2 引导程序路径定义');
const bootstrapperData = readFileSync(resolve(bootstrapperMatch[1]));
ok(
  bootstrapperData.subarray(0, 2).toString() === 'MZ' && bootstrapperData.length > 100_000,
  '内嵌 WebView2 引导程序不是有效的 Windows PE 可执行文件',
);

/** expectedReaders 为允许携带的读取组件；expectedPetAssets 为内置默认桌崽模型运行期资源。 */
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
const resources = [...script.matchAll(/^\s*File \/a "\/oname=([^"]+)" "([^"]+)"/gm)].map(
  (match) => ({ name: match[1].replaceAll('\\', '/'), source: resolve(match[2]) }),
);
deepStrictEqual(
  resources.map((item) => item.name).sort(),
  [...expected].sort(),
  '安装清单包含额外文件或缺少读取组件/内置桌崽资源',
);
ok(!script.includes('access_probe.exe'), '开发权限探针进入了安装包');

const main = resolve('src-tauri/target/release', `${binaryName}.exe`);
const readerNames = new Set(expectedReaders);
const records = [{ name: basename(main), source: main }, ...resources].map((item) => {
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
  const sourceSha256 = sha256(data);
  return {
    name: item.name,
    bytes: data.length,
    sha256: item.source === main ? nsisPayloadSha256(data) : sourceSha256,
    ...(item.source === main ? { sourceSha256 } : {}),
  };
});

const packageData = readFileSync(installer);
ok(packageData.subarray(0, 2).toString() === 'MZ', '安装程序头部无效');
ok(statSync(installer).size > 1_000_000, '安装程序大小异常');
const verified = [
  'nsis-input-allowlist',
  'x64-components',
  'no-extra-vc-runtime',
  'bundled-default-pet-model',
  'embedded-webview2-bootstrapper',
  ...(isRelease ? ['updater-ed25519-pubkey'] : []),
];
const record = {
  version,
  platform: 'windows-x64',
  build: isRelease ? (version.includes('-') ? 'prerelease' : 'release') : 'release-test',
  signed: false,
  installer: { name: basename(installer), bytes: packageData.length, sha256: sha256(packageData) },
  components: records,
  verified,
  fullInstallTested: false,
};
writeFileSync(`${installer}.manifest.json`, JSON.stringify(record, null, 2) + '\n');
console.info(JSON.stringify(record, null, 2));
