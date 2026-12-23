/** @file 多开窗口配置、运行状态和可编辑字段的共享类型。 */
/** 一个窗口配置，标题按窗口顺序生成。 */
export interface WindowProfile {
  /** 稳定的实例目录标识。 */
  id: string;
  /** 可选绑定账号档案；缺失时使用原有常规多开。 */
  accountId?: string;
  /** 是否参与批量启动和排列。 */
  selected: boolean;
  /** 自定义标题；为空时使用绑定角色与原区服，未绑定时按顺序命名。 */
  title: string;
  /** 游戏画面宽高，不含标题栏和边框。 */
  width: number;
  height: number;
  /** 预览临时使用的可见边框，不写入窗口配置。 */
  borderLeft?: number;
  borderRight?: number;
  /** 上下细边框不包含标题栏，用于保留单层接缝。 */
  borderTop?: number;
  borderBottom?: number;
  /** 预览临时保留的设定客户区；宽高补齐外框后仍用此值展示设定。 */
  clientWidth?: number;
  clientHeight?: number;
  /** 自定义布局相对主工作区的坐标。 */
  x: number;
  y: number;
}
/** 游戏实际接受的画面尺寸。 */
export interface ResizeOutcome {
  /** 实际宽度和高度，单位为物理像素。 */ client_width: number;
  client_height: number;
  /** 可选的原生诊断，使用前单独校验；兼容旧版本及不提供诊断的替身。 */ native_timing?: unknown;
}
/** 后端校正后的可见窗口坐标，包含被拖窗口及参与接缝校正的邻窗。 */
export interface WindowPosition {
  /** 稳定标识与相对工作区坐标。 */ id: string;
  x: number;
  y: number;
}
/** 松手后完成真实窗口移动和接缝校正的结果。 */
export interface MoveOutcome {
  /** 是否找到目标窗口及最终涉及的坐标。 */ moved: boolean;
  positions: WindowPosition[];
}
/** 单实例进程状态；运行不代表登录成功。 */
export interface InstanceStatus {
  /** 当前进程编号；停止时为空。 */ pid: number | null;
  /** 是否仍在运行。 */ running: boolean;
  /** 从上次运行记录恢复时保留游戏当前尺寸，兼容旧状态返回值。 */ recovered?: boolean;
}
/** 窗口允许编辑的持久化字段。 */
export type WindowChange = Partial<
  Pick<WindowProfile, 'title' | 'width' | 'height' | 'x' | 'y' | 'accountId'>
>;
