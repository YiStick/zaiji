/** @file 将 `public/assets/pets/*-3d` 打包为独立模型 ZIP、计算 SHA-256 并生成 `pet-catalog.json` 及可选 Ed25519 签名信封 `pet-catalog.signed.json`。 */
import { createHash, createPrivateKey, sign } from 'node:crypto';
import {
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { KNOWN_PET_MODEL_META, parseAnimationsTsv } from './pack-pet-models-meta.ts';
import {
  DEFAULT_UPDATER_PUBKEY_PATH,
  PET_CATALOG_MANIFEST_KIND,
  assertPrivateKeyMatchesPubkey,
  validateReleaseSemver,
} from './updater/pack-update-verify.ts';
import { buildZipBuffer, type ZipEntryInput } from './zip-writer.ts';

/** 打包配置项。 */
export interface PackPetModelsOptions {
  /** 原始桌宠素材根目录，默认为 `public/assets/pets`。 */
  sourceDir?: string;
  /** 输出目录，用于存放 `<model_id>.zip` 与 `pet-catalog.json`。 */
  outDir?: string;
  /** 统一写入清单的模型包版本号。 */
  version?: string;
  /** 可选 Ed25519 PKCS#8 私钥 PEM 文本；提供后同步产出签名版 `pet-catalog.signed.json`。 */
  privateKeyPem?: string;
  /** 可选仓库验签公钥文件路径（签名时默认核对 `apps/desktop/src-tauri/updater.pub`）。 */
  pubkeyPath?: string;
}

/** 写入 `pet-catalog.json` 的单个模型元数据。 */
interface PackedModelRecord {
  id: string;
  shikigamiId?: string;
  hero: string;
  skin: string;
  badge: string;
  rarity: string;
  version: string;
  assetFile: string;
  sizeBytes: number;
  sha256: string;
  modelFile: string;
  actionCount: number;
}

const excludedFileNames = new Set(['source.json']);
const allowedExtensions = new Set('.glb,.gltf,.json,.png,.webp,.jpg,.jpeg,.bin,.tsv'.split(','));

/** 递归收集目录下所有符合白名单的实体运行期文件（拒绝符号链接与重解析点逃逸）。 */
function collectRuntimeFiles(
  rootDir: string,
  realRoot: string,
  currentDir: string,
): ZipEntryInput[] {
  const results: ZipEntryInput[] = [];
  for (const name of readdirSync(currentDir).sort()) {
    if (name.startsWith('.') || excludedFileNames.has(name) || name.endsWith('.bak')) continue;
    const fullPath = join(currentDir, name);
    const info = lstatSync(fullPath);
    if (info.isSymbolicLink()) throw new Error(`桌宠模型打包拒绝符号链接：${fullPath}`);
    const relReal = relative(realRoot, realpathSync(fullPath));
    if (relReal === '..' || relReal.startsWith(`..${sep}`) || isAbsolute(relReal)) {
      throw new Error(`桌宠模型打包检测到重解析点越界：${fullPath}`);
    }
    if (info.isDirectory()) {
      results.push(...collectRuntimeFiles(rootDir, realRoot, fullPath));
    } else if (info.isFile() && allowedExtensions.has(extname(name).toLowerCase())) {
      results.push({
        name: relative(rootDir, fullPath).replace(/\\/g, '/'),
        data: readFileSync(fullPath),
      });
    }
  }
  return results;
}

/** 扫描并打包所有 `*-3d` 模型目录，生成对应 ZIP 与 `pet-catalog.json`。 */
export function packPetModels(options: PackPetModelsOptions = {}): PackedModelRecord[] {
  const sourceDir = resolve(options.sourceDir ?? 'public/assets/pets');
  const outDir = resolve(options.outDir ?? 'dist-pet-models');
  const version = validateReleaseSemver(options.version ?? '1.0.0', '桌宠模型包版本号');
  if (options.privateKeyPem && options.privateKeyPem.trim().length > 0) {
    assertPrivateKeyMatchesPubkey(
      options.privateKeyPem,
      options.pubkeyPath ?? DEFAULT_UPDATER_PUBKEY_PATH,
    );
  }
  mkdirSync(outDir, { recursive: true });

  const modelDirs = readdirSync(sourceDir)
    .filter((name) => {
      if (!name.endsWith('-3d')) return false;
      const full = join(sourceDir, name);
      const info = lstatSync(full);
      if (info.isSymbolicLink()) throw new Error(`桌宠模型源目录拒绝符号链接：${full}`);
      return info.isDirectory();
    })
    .sort();

  const records: PackedModelRecord[] = [];
  for (const dirName of modelDirs) {
    const modelId = dirName.slice(0, -3);
    const fullDir = join(sourceDir, dirName);
    const entries = collectRuntimeFiles(fullDir, realpathSync(fullDir), fullDir);
    const modelFile =
      entries.find((item) => item.name === `${modelId}.glb`)?.name ??
      entries.find((item) => item.name.endsWith('.glb') && !item.name.includes('/'))?.name;
    if (!modelFile) throw new Error(`目录 ${dirName} 缺少主模型 .glb 文件`);

    let actionCount = 0;
    const animJsonEntry = entries.find((item) => item.name === 'animations.json');
    if (animJsonEntry) {
      const parsed: unknown = JSON.parse(animJsonEntry.data.toString('utf8'));
      actionCount = Array.isArray(parsed) ? parsed.length : 0;
    } else {
      const tsvEntry = entries.find((item) => item.name === 'animations.tsv');
      if (tsvEntry) {
        const clips = parseAnimationsTsv(tsvEntry.data.toString('utf8'));
        actionCount = clips.length;
        entries.push({
          name: 'animations.json',
          data: Buffer.from(`${JSON.stringify(clips, null, 2)}\n`, 'utf8'),
        });
      }
    }

    const zipBuffer = buildZipBuffer(entries);
    const assetFile = `${modelId}.zip`;
    writeFileSync(join(outDir, assetFile), zipBuffer);
    const sha256 = createHash('sha256').update(zipBuffer).digest('hex');
    const meta = KNOWN_PET_MODEL_META[modelId];
    records.push({
      id: modelId,
      shikigamiId: meta?.shikigamiId,
      hero: meta?.hero ?? modelId,
      skin: meta?.skin ?? '默认',
      badge: meta?.badge ?? '3D',
      rarity: meta?.rarity ?? 'SSR',
      version,
      assetFile,
      sizeBytes: zipBuffer.length,
      sha256,
      modelFile,
      actionCount,
    });
  }

  const catalog = {
    kind: PET_CATALOG_MANIFEST_KIND,
    version: 1,
    generatedAt: new Date().toISOString(),
    models: records,
  };
  writeFileSync(join(outDir, 'pet-catalog.json'), `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');
  if (options.privateKeyPem && options.privateKeyPem.trim().length > 0) {
    const payload = JSON.stringify(catalog);
    const privateKey = createPrivateKey(options.privateKeyPem);
    const signature = sign(null, Buffer.from(payload, 'utf8'), privateKey).toString('base64');
    const envelope = {
      format: 'zaiji-pet-catalog-envelope-v1',
      payload,
      signature,
    };
    writeFileSync(
      join(outDir, 'pet-catalog.signed.json'),
      `${JSON.stringify(envelope, null, 2)}\n`,
      'utf8',
    );
  }
  return records;
}

function runCli(): void {
  const args = process.argv.slice(2);
  const readFlag = (flag: string): string | undefined => {
    const idx = args.indexOf(flag);
    return idx >= 0 ? args[idx + 1] : undefined;
  };
  const keyFile = readFlag('--key');
  const privateKeyPem = keyFile
    ? readFileSync(resolve(keyFile), 'utf8')
    : process.env.ZAIJI_UPDATER_PRIVATE_KEY;
  const records = packPetModels({
    sourceDir: readFlag('--source'),
    outDir: readFlag('--out'),
    version: readFlag('--version'),
    privateKeyPem,
    pubkeyPath: readFlag('--pubkey'),
  });
  for (const item of records) {
    const mb = (item.sizeBytes / (1024 * 1024)).toFixed(2);
    console.log(`[pack-pet-models] ${item.assetFile} (${mb} MB) sha256=${item.sha256}`);
  }
  console.log(`[pack-pet-models] 已生成 pet-catalog.json，共 ${records.length} 个模型包。`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli();
}
