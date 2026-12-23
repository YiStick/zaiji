/** @file 将单角色原地读取的真实任务阶段映射为诚实的进度百分比与状态文案。 */

/** 单角色原地读取弹框的互斥生命周期阶段。 */
export type SingleRoleReadStage =
  'scanning' | 'empty' | 'scan-error' | 'ambiguous' | 'reading' | 'success' | 'partial' | 'failed';

/** 单角色原地读取向界面输出的只读进度模型。 */
export interface SingleRoleReadProgress {
  /** 是否展示进度条区域。 */
  readonly visible: boolean;
  /** 当前阶段对应的真实里程碑百分比（0~100）。 */
  readonly percent: number;
  /** 当前读取阶段主标题文案。 */
  readonly label: string;
  /** 状态角标短文案。 */
  readonly badge: string;
}

/**
 * 将当前阶段与原生实时进度映射为阶段百分比、标题与角标。
 * @param stage 弹框当前阶段。
 * @param targetPid 当前正在读取的单个进程编号。
 * @param currentPid 原生进度事件报告的正在读取进程编号。
 * @returns 可直接渲染的进度摘要。
 */
export function buildSingleRoleProgress(
  stage: SingleRoleReadStage,
  targetPid: number | null,
  currentPid: number | null | undefined,
): SingleRoleReadProgress {
  if (stage === 'scanning') {
    return {
      visible: true,
      percent: 20,
      label: '正在检测运行中的游戏窗口…',
      badge: '检测中',
    };
  }
  if (stage === 'reading') {
    /** readingStarted 表示原生读取器已收到并开始读取该进程。 */
    const readingStarted = targetPid != null && currentPid === targetPid;
    return {
      visible: true,
      percent: readingStarted ? 75 : 45,
      label: readingStarted ? '正在读取当前角色数据…' : '正在连接目标窗口并准备读取…',
      badge: readingStarted ? '读取中' : '准备中',
    };
  }
  if (stage === 'success') {
    return { visible: true, percent: 100, label: '角色数据读取完成', badge: '已完成' };
  }
  if (stage === 'partial') {
    return { visible: true, percent: 100, label: '角色数据部分读取完成', badge: '部分完成' };
  }
  if (stage === 'ambiguous') {
    return { visible: false, percent: 0, label: '请选择目标游戏窗口', badge: '待选择窗口' };
  }
  if (stage === 'empty') {
    return { visible: false, percent: 0, label: '未检测到运行中的游戏窗口', badge: '未检测到窗口' };
  }
  if (stage === 'scan-error') {
    return { visible: false, percent: 0, label: '检测游戏窗口失败', badge: '检测失败' };
  }
  return { visible: false, percent: 0, label: '读取失败', badge: '读取失败' };
}
