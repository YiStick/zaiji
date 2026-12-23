/** @file 窗口卡片的配置与交互契约。 */
import type { useMultiAccounts } from '../hooks/useMultiAccounts';
import type { Geometry } from '../model/layout-types';
import type { WindowChange, WindowProfile } from '../model/window-types';
/** MultiWindowCard 的输入与交互契约，各字段保留业务说明。 */
export interface MultiWindowCardProps {
  /** 窗口配置与列表序号。 */ profile: WindowProfile;
  index: number;
  /** 未查询到状态时为空，运行仅代表进程状态。 */ running?: boolean;
  /** 运行中窗口的实测几何，缺失或未运行时展示设定尺寸。 */ geometry?: Geometry;
  /** 全局操作与尺寸操作是否正在进行。 */ busy: boolean;
  resizing: boolean;
  /** 是否联动宽高，以及是否显示自定义坐标。 */ fixedRatio: boolean;
  custom: boolean;
  /** 更新批量选择。 */ onSelect: (selected: boolean) => void;
  /** 修改本窗口可编辑字段。 */ onUpdate: (change: WindowChange) => void;
  /** 共享档案、核对动作和账号操作状态。 */
  accountController: Pick<
    ReturnType<typeof useMultiAccounts>,
    'accounts' | 'loaded' | 'busy' | 'error' | 'message' | 'identify'
  >;
  /** 其他窗口配置参与绑定占用检查。 */
  profiles: WindowProfile[];
  /** 单窗口启动、关闭、尺寸应用（可携带规整后的客户区宽高）与配置移除。 */ onStart: () => void;
  onClose: () => void;
  onResize: (size?: { readonly width: number; readonly height: number }) => void;
  onRemove: () => void;
  /** 自适应网格模式下实时同步的计划客户区尺寸（非自适应模式为空）。 */
  plannedSize?: { readonly width: number; readonly height: number };
  /** 当前窗口是否在排列预览中处于前置高亮态。 */ previewFocused?: boolean;
  /** 将当前窗口在排列预览中置顶，方便选中被遮挡窗口重新拖动。 */ onFocusPreview?: () => void;
}
