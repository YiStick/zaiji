/** @file 布局参数、显示器和实测窗口的纯数据契约，不依赖 React 生命周期。 */

/** 整齐网格的三种子排布方式：工作区均分列槽、紧凑集中成组或按单元格自适应缩放。 */
export type GridStyle = 'columns' | 'compact' | 'autofit';

/** 整齐网格在水平或垂直方向上的对齐锚点。 */
export type GridAlign = 'start' | 'center' | 'end';

/** 允许用户编辑的布局参数。 */
export interface LayoutSettings {
  /** 网格、错落或自定义位置。 */
  mode: 'grid' | 'cascade' | 'custom';
  /** 网格列数与间距。 */
  columns: number;
  gap: number;
  /** 网格或错落排列距工作区边缘的留白。 */
  margin: number;
  /** 整齐网格排布方式；旧方案缺失时保持紧凑模式兼容。 */
  gridStyle?: GridStyle;
  /** 水平对齐：均分列槽下为列内对齐，紧凑集中下为整行对齐。 */
  alignX?: GridAlign;
  /** 垂直对齐：整组（或自适应单元格内）靠上、居中或靠下。 */
  alignY?: GridAlign;
  /** 自适应网格下是否保持 16:9 游戏画面比例（默认 true）。 */
  keepAspect?: boolean;
}

/** 显示器级别的默认窗口装饰估算，单位为物理像素。 */
export interface EstimatedWindowFrame {
  /** 完整可见尺寸相对客户区的增量，顶部包含标题栏。 */
  readonly extraWidth: number;
  readonly extraHeight: number;
  /** 上下左右可见细边框厚度。 */
  readonly borderLeft: number;
  readonly borderRight: number;
  readonly borderTop: number;
  readonly borderBottom: number;
}

/** 一个显示器工作区，坐标为虚拟桌面物理像素。 */
export interface LayoutMonitor {
  /** Windows 显示设备名，用于重新选择同一显示器。 */ id: string;
  /** 是否为主显示器。 */ primary: boolean;
  /** 显示器完整区域，包含任务栏；字段名与后端返回一致。 */
  screen_left: number;
  screen_top: number;
  screen_width: number;
  screen_height: number;
  /** 相对虚拟桌面的工作区原点与大小。 */ left: number;
  top: number;
  width: number;
  height: number;
  /** 显示器真实有效 DPI（如 96、120、144、192）；旧后端或测试夹具可省略。 */
  dpi?: number;
  /** 依据显示器真实 DPI 与系统标题栏/DWM 边框计算的默认装饰占位。 */
  estimated_frame?: EstimatedWindowFrame;
}

/** 实际可见边界；与用户设置的目标外框尺寸分开保存。 */
export interface Geometry {
  /** 实例标识。 */ id: string;
  /** 当前所在显示器设备名；旧后端或测试数据缺失时按实际边界判断。 */ monitor_id?: string;
  /** 可见窗口的屏幕坐标与宽高。 */ left: number;
  top: number;
  width: number;
  height: number;
  /** 实际游戏画面大小。 */ client_width: number;
  client_height: number;
  /** 左右边框的可见厚度，用于紧贴排列。 */ border_left: number;
  border_right: number;
  /** 上下细边框与标题栏高度，缺失时不猜测可重叠区域。 */ border_top?: number;
  border_bottom?: number;
  title_height?: number;
  /** 是否处于系统最大化态；旧后端或测试夹具缺失时按常规窗口处理。 */ maximized?: boolean;
}
