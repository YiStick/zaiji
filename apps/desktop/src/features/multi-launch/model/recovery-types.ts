/** @file 多开冷启动恢复摘要、确定性进程认领与孤儿账号目录诊断的数据契约与校验工具。 */

/** 确定性进程认领置信等级，与后端 `ClaimConfidence` 序列化枚举一致。 */
export type ClaimConfidence = 'full_deterministic' | 'legacy_account_only';

/** 多开进程启动模式，区分账号窗、常规窗与专用扫码绑定窗。 */
export type LaunchMode = 'account' | 'standard' | 'binding';

/** 经系统核实的运行中游戏进程身份快照。 */
export interface RecoveredAccountProcess {
  /** 系统进程编号。 */
  readonly pid: number;
  /** 进程创建时间（Windows FILETIME）。 */
  readonly created: number;
  /** 可执行文件实际路径。 */
  readonly image: string;
  /** 已核实的窗口 UUID；仅确定账号目录的历史旧进程为空串。 */
  readonly window_id: string;
}

/** 冷启动恢复诊断与异常丢失守卫摘要。 */
export interface RecoverySummary {
  /** 是否触发配置异常丢失防覆盖守卫。 */
  readonly config_loss_guard: boolean;
  /** 本次从同目录 `.previous.json` 自愈的文件槽位清单。 */
  readonly restored_from_previous: readonly string[];
  /** 本次是否从 L2 跨目录影子快照还原了缺失配置。 */
  readonly restored_from_snapshot: boolean;
  /** 通过完整确定性指纹自动接管的窗口 UUID 列表。 */
  readonly auto_claimed_windows: readonly string[];
  /** 仅确定账号目录、尚待认领绑定的账号 UUID 列表。 */
  readonly pending_claim_accounts: readonly string[];
  /** 未在正式档案中登记的残存孤儿账号目录 UUID 列表。 */
  readonly orphan_account_ids: readonly string[];
  /** 权限不足无法读取环境块的候选进程 PID 列表。 */
  readonly access_denied_pids: readonly number[];
  /** 同账号或同窗口命中多进程的冲突说明列表。 */
  readonly conflicts: readonly string[];
  /** 恢复阶段的明确错误信息（若有）。 */
  readonly error: string | null;
}

/** 单条经内核特征交叉校验通过的可认领运行中游戏进程。 */
export interface ClaimedProcess {
  /** 经系统核实的进程身份。 */
  readonly process: RecoveredAccountProcess;
  /** 确定的隔离账号 UUID；常规未绑定窗口为 null。 */
  readonly account_id: string | null;
  /** 进程启动模式。 */
  readonly mode: LaunchMode;
  /** 确定性认领等级。 */
  readonly confidence: ClaimConfidence;
  /** 隔离账号实体目录。 */
  readonly profile_dir: string | null;
  /** 独立游戏实例工作目录。 */
  readonly instance_dir: string;
}

/** 一次按需扫描的完整诚实诊断报告。 */
export interface ClaimScanReport {
  /** 通过确定性交叉校验的候选进程。 */
  readonly claimed: readonly ClaimedProcess[];
  /** 冲突说明（不自动猜测认领）。 */
  readonly conflicts: readonly string[];
  /** 权限不足无法查证的进程 PID。 */
  readonly access_denied_pids: readonly number[];
  /** 确认不属于本客户端的外部游戏进程 PID。 */
  readonly ignored_external_pids: readonly number[];
}

/** 提交给后端的显式进程认领条目。 */
export interface ClaimRequest {
  /** 目标进程编号。 */
  readonly pid: number;
  /** 绑定的窗口 UUID。 */
  readonly window_id: string;
}

/** 后端确认接管成功后的窗口摘要。 */
export interface ClaimedWindow {
  /** 接管后的窗口 UUID。 */
  readonly window_id: string;
  /** 关联的隔离账号 UUID（常规窗为 null）。 */
  readonly account_id: string | null;
  /** 已接管的进程 PID。 */
  readonly pid: number;
}

/** 孤儿账号目录重挂时的实例壳层修复摘要。 */
export interface InstanceRepairReport {
  /** 本次补建的共享联接相对路径清单。 */
  readonly created_junctions: readonly string[];
  /** 因已有实体目录主动跳过保护的路径清单。 */
  readonly skipped_existing_dirs: readonly string[];
  /** 本次补拷的顶层文件数。 */
  readonly copied_files: number;
  /** 是否补回了实例就绪标记。 */
  readonly marker_restored: boolean;
}

/** 单个未登记孤儿账号目录的只读诊断条目（不含任何登录凭据内容）。 */
export interface OrphanAccountProfile {
  /** 目录对应的 36 位账号 UUID。 */
  readonly account_id: string;
  /** `profile/` 目录是否存在。 */
  readonly has_profile_dir: boolean;
  /** `profile/game/` 目录是否存在。 */
  readonly has_game_dir: boolean;
  /** 就绪标记文件是否完好。 */
  readonly has_ready_marker: boolean;
  /** 是否检测到非空游戏登录缓存目录痕迹。 */
  readonly has_login_cache_hint: boolean;
  /** 检测到的 NTFS 联接数量。 */
  readonly junction_count: number;
  /** 目录最近修改时间戳（Unix 毫秒）。 */
  readonly last_modified_ms: number | null;
  /** 经内核核实正占用此目录的运行中进程。 */
  readonly running_process: RecoveredAccountProcess | null;
}

/** 孤儿账号目录重挂成功后的结果摘要。 */
export interface ReattachResult {
  /** 重挂回正式档案的账号 UUID。 */
  readonly account_id: string;
  /** 同步接管的窗口 UUID（未运行为 null）。 */
  readonly window_id: string | null;
  /** 同步接管的运行中进程 PID（未运行为 null）。 */
  readonly running_pid: number | null;
  /** 实例壳层修复报告（未提供游戏根目录或无残缺目录时为 null）。 */
  readonly shell_repaired: InstanceRepairReport | null;
}

/** 判断未知值是否为字符串数组。@param value 待校验值。@returns 是否为 string[]。 */
function isStringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

/** 判断未知值是否为数字数组。@param value 待校验值。@returns 是否为 number[]。 */
function isNumberList(value: unknown): value is number[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'number');
}

/** 运行时边界校验后端返回的恢复摘要，防止未知结构或测试替身误触发横幅。
 * @param raw 原生命令返回的未知载荷。
 * @returns 合法的 `RecoverySummary` 或 null。
 */
export function parseRecoverySummary(raw: unknown): RecoverySummary | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const data = raw as Record<string, unknown>;
  if (
    typeof data.config_loss_guard !== 'boolean' ||
    typeof data.restored_from_snapshot !== 'boolean' ||
    !isStringList(data.restored_from_previous) ||
    !isStringList(data.auto_claimed_windows) ||
    !isStringList(data.pending_claim_accounts) ||
    !isStringList(data.orphan_account_ids) ||
    !isNumberList(data.access_denied_pids) ||
    !isStringList(data.conflicts)
  ) {
    return null;
  }
  const error = typeof data.error === 'string' && data.error.length > 0 ? data.error : null;
  return {
    config_loss_guard: data.config_loss_guard,
    restored_from_previous: data.restored_from_previous,
    restored_from_snapshot: data.restored_from_snapshot,
    auto_claimed_windows: data.auto_claimed_windows,
    pending_claim_accounts: data.pending_claim_accounts,
    orphan_account_ids: data.orphan_account_ids,
    access_denied_pids: data.access_denied_pids,
    conflicts: data.conflicts,
    error,
  };
}

/** 判断当前恢复摘要是否存在需要提示或处理的异常/恢复项。
 * @param summary 冷启动恢复摘要。
 * @returns 存在异常或待治理项时返回 true，正常态返回 false。
 */
export function hasRecoveryAttention(summary: RecoverySummary | null): boolean {
  if (!summary) return false;
  return (
    summary.config_loss_guard ||
    summary.restored_from_snapshot ||
    summary.restored_from_previous.length > 0 ||
    summary.auto_claimed_windows.length > 0 ||
    summary.pending_claim_accounts.length > 0 ||
    summary.orphan_account_ids.length > 0 ||
    summary.access_denied_pids.length > 0 ||
    summary.conflicts.length > 0 ||
    summary.error !== null
  );
}

/** 按诚实状态生成恢复横幅精简摘要文案。
 * @param summary 冷启动恢复摘要。
 * @returns 可读中文说明。
 */
export function buildRecoveryBannerText(summary: RecoverySummary): string {
  const parts: string[] = [];
  if (summary.restored_from_snapshot) parts.push('已从跨目录备份还原缺失配置');
  if (summary.restored_from_previous.length > 0) parts.push('已从上一版备份自愈配置');
  if (summary.auto_claimed_windows.length > 0) {
    parts.push(`已自动接管 ${summary.auto_claimed_windows.length} 个运行中窗口`);
  }
  if (summary.pending_claim_accounts.length > 0) {
    parts.push(`发现 ${summary.pending_claim_accounts.length} 个待认领运行中账号进程`);
  }
  if (summary.orphan_account_ids.length > 0) {
    parts.push(`发现 ${summary.orphan_account_ids.length} 个未登记账号目录`);
  }
  if (summary.conflicts.length > 0) parts.push(`存在 ${summary.conflicts.length} 项归属冲突`);
  if (summary.access_denied_pids.length > 0) {
    parts.push(`${summary.access_denied_pids.length} 个高权限进程无法查证`);
  }
  if (summary.error) parts.push(`恢复异常：${summary.error}`);
  if (parts.length === 0 && summary.config_loss_guard) {
    parts.push('检测到配置异常缺失，已暂停自动写入默认空白窗口');
  }
  return `${parts.join('；')}。`;
}
