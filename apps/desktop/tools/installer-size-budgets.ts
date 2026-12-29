/** @file 安装包与关键组件体积预算门禁（零第三方依赖），配合 nsis-lzma-guard 统一守护包体红线。 */
import { ok } from 'node:assert/strict';

const MIB = 1024 * 1024;

/** 安装包及核心组件体积预算上限（单位：字节）。 */
export interface InstallerSizeBudgets {
  /** 最终 NSIS 安装包体积上限（严格低于历史 zlib 基线 133.91 MiB，兼容单发与全量瘦身阶段）。 */
  readonly installerMaxBytes: number;
  /** 主程序 Zaiji.exe 体积上限（含内置 Brotli 前端资源）。 */
  readonly mainBinaryMaxBytes: number;
  /** 内置默认桌崽资源（pet-models/shiranui/*）总字节上限。 */
  readonly petModelsMaxBytes: number;
  /** 读取器组件（readers/*）总字节上限，拦截 Debug 产物误入。 */
  readonly readersMaxBytes: number;
}

/** 单项体积校验输入组件。 */
export interface InstallerComponentSize {
  /** 规范化相对路径或主程序文件名。 */
  readonly name: string;
  /** 文件实际字节数。 */
  readonly bytes: number;
}

/** 体积预算评估输入。 */
export interface InstallerSizeBudgetInput {
  /** 最终安装包字节数。 */
  readonly installerBytes: number;
  /** 主程序带扩展名文件名（如 Zaiji.exe）。 */
  readonly mainBinaryName: string;
  /** 安装包组件列表（包含主程序与全部资源文件）。 */
  readonly components: readonly InstallerComponentSize[];
}

/** 写入 manifest.json 的扁平体积汇总（深度 1，兼容 PowerShell ConvertTo-Json）。 */
export interface InstallerSizeSummary {
  readonly installerBytes: number;
  readonly installerMaxBytes: number;
  readonly mainBinaryBytes: number;
  readonly mainBinaryMaxBytes: number;
  readonly petModelsBytes: number;
  readonly petModelsMaxBytes: number;
  readonly readersBytes: number;
  readonly readersMaxBytes: number;
}

/**
 * 默认生产与测试安装包体积红线：
 * - 单发 LZMA 阶段（字体/图片/GLB 瘦身合入前）：实测包体 ~131.2–131.8 MiB，须严格低于历史 133.91 MiB zlib 基线；
 * - 全部瘦身 PR 合入后实测将进一步下探至 ~102–108 MiB，后续可继续收紧。
 */
export const INSTALLER_SIZE_BUDGETS: InstallerSizeBudgets = {
  installerMaxBytes: 133 * MIB,
  mainBinaryMaxBytes: 128 * MIB,
  petModelsMaxBytes: 18 * MIB,
  readersMaxBytes: 3 * MIB,
};

/** 允许打包的内置默认桌崽模型运行期资源白名单。 */
export const EXPECTED_PET_ASSETS: readonly string[] = [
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

/** 将字节数格式化为 MiB 便于报错定位。 */
function formatMiB(bytes: number): string {
  return `${(bytes / MIB).toFixed(2)} MiB`;
}

/** 判断数值是否为严格正安全整数。 */
function isPositiveInt(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0;
}

/**
 * 评估安装包总大小及主程序/桌崽/读取器分项体积是否满足预算上限；对重复项、未归类路径与非法上限一律 fail-closed。
 * @param input 安装包与组件字节清单。
 * @param budgets 预算阈值，默认使用 INSTALLER_SIZE_BUDGETS。
 * @returns 扁平体积汇总与违规说明列表。
 */
export function evaluateInstallerSizeBudgets(
  input: InstallerSizeBudgetInput,
  budgets: InstallerSizeBudgets = INSTALLER_SIZE_BUDGETS,
): { summary: InstallerSizeSummary; violations: string[] } {
  const violations: string[] = [];
  for (const [key, limit] of Object.entries(budgets)) {
    if (!isPositiveInt(limit)) {
      violations.push(`预算上限非法（须为正整数）：${key}=${String(limit)}`);
    }
  }

  let mainBinaryBytes = 0;
  let mainFound = false;
  let petModelsBytes = 0;
  let petFound = false;
  let readersBytes = 0;
  let readersFound = false;
  const seen = new Set<string>();

  for (const comp of input.components) {
    if (seen.has(comp.name)) {
      violations.push(`组件清单存在重复条目：${comp.name}`);
      continue;
    }
    seen.add(comp.name);
    if (!isPositiveInt(comp.bytes)) {
      violations.push(`组件字节数异常（须为正整数）：${comp.name}=${String(comp.bytes)}`);
      continue;
    }
    if (comp.name === input.mainBinaryName) {
      mainFound = true;
      mainBinaryBytes += comp.bytes;
    } else if (comp.name.startsWith('pet-models/')) {
      petFound = true;
      petModelsBytes += comp.bytes;
    } else if (comp.name.startsWith('readers/')) {
      readersFound = true;
      readersBytes += comp.bytes;
    } else {
      violations.push(`组件清单包含未归类组件路径：${comp.name}`);
    }
  }

  if (!isPositiveInt(input.installerBytes) || input.installerBytes <= 1_000_000) {
    violations.push(`安装包字节数异常：${String(input.installerBytes)}`);
  } else if (
    isPositiveInt(budgets.installerMaxBytes) &&
    input.installerBytes > budgets.installerMaxBytes
  ) {
    violations.push(
      `安装包体积 ${formatMiB(input.installerBytes)} 超出预算上限 ${formatMiB(budgets.installerMaxBytes)}`,
    );
  }
  if (!mainFound) {
    violations.push(`组件清单缺少主程序：${input.mainBinaryName}`);
  } else if (
    isPositiveInt(budgets.mainBinaryMaxBytes) &&
    mainBinaryBytes > budgets.mainBinaryMaxBytes
  ) {
    violations.push(
      `主程序 ${input.mainBinaryName} 体积 ${formatMiB(mainBinaryBytes)} 超出预算上限 ${formatMiB(budgets.mainBinaryMaxBytes)}`,
    );
  }
  if (!petFound) {
    violations.push('组件清单缺少内置桌崽资源（pet-models/*）');
  } else if (
    isPositiveInt(budgets.petModelsMaxBytes) &&
    petModelsBytes > budgets.petModelsMaxBytes
  ) {
    violations.push(
      `内置桌崽资源总大小 ${formatMiB(petModelsBytes)} 超出预算上限 ${formatMiB(budgets.petModelsMaxBytes)}`,
    );
  }
  if (!readersFound) {
    violations.push('组件清单缺少读取组件（readers/*）');
  } else if (isPositiveInt(budgets.readersMaxBytes) && readersBytes > budgets.readersMaxBytes) {
    violations.push(
      `读取组件总大小 ${formatMiB(readersBytes)} 超出预算上限 ${formatMiB(budgets.readersMaxBytes)}（请排查是否误打入 Debug 产物）`,
    );
  }

  return {
    summary: {
      installerBytes: input.installerBytes,
      installerMaxBytes: budgets.installerMaxBytes,
      mainBinaryBytes,
      mainBinaryMaxBytes: budgets.mainBinaryMaxBytes,
      petModelsBytes,
      petModelsMaxBytes: budgets.petModelsMaxBytes,
      readersBytes,
      readersMaxBytes: budgets.readersMaxBytes,
    },
    violations,
  };
}

/**
 * 断言安装包及分项体积全部满足预算，并返回可写入构建清单的汇总对象。
 * @param input 安装包与组件字节清单。
 * @param budgets 可选预算覆写。
 * @returns 扁平体积汇总。
 */
export function assertInstallerSizeBudgets(
  input: InstallerSizeBudgetInput,
  budgets: InstallerSizeBudgets = INSTALLER_SIZE_BUDGETS,
): InstallerSizeSummary {
  const { summary, violations } = evaluateInstallerSizeBudgets(input, budgets);
  ok(violations.length === 0, violations.join('\n'));
  return summary;
}
