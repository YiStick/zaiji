/** @file 扇形/径向快捷菜单 FanMenu 的公共几何与条目类型定义。 */
import type { ReactNode } from "react";

/** 扇形菜单展开拓扑：折扇弧面（fan）或全圆星环（ring）。 */
export type FanMenuSpread = "fan" | "ring";

/** 单个扇叶菜单项契约（支持 children 二级子扇面钻取与单选勾选语义）。 */
export interface FanMenuItem {
  readonly id: string;
  readonly label: string;
  readonly icon?: ReactNode;
  readonly badgeText?: string;
  readonly role?: "menuitem" | "menuitemradio";
  readonly checked?: boolean;
  readonly danger?: boolean;
  readonly disabled?: boolean;
  readonly onSelect?: () => void;
  readonly children?: readonly FanMenuItem[];
}

/** 单片扇叶的几何绘制、中心位移与弦宽约束参数。 */
export interface FanBladeGeometry {
  readonly startDeg: number;
  readonly endDeg: number;
  readonly midDeg: number;
  readonly dx: number;
  readonly dy: number;
  readonly maxWidthPx: number;
  readonly sectorPath: string;
}

/** 完整扇面布局计算结果。 */
export interface FanLayoutResult {
  readonly diameterPx: number;
  readonly centerX: number;
  readonly centerY: number;
  readonly innerRadiusPx: number;
  readonly outerRadiusPx: number;
  readonly blades: readonly FanBladeGeometry[];
}

/** FanMenu 组件属性契约。 */
export interface FanMenuProps {
  /** 是否展开扇形菜单。 */
  readonly open: boolean;
  /** 扇形菜单中心锚点视口坐标。 */
  readonly anchorPoint: { readonly x: number; readonly y: number };
  /** 点击外部、按下 Esc 或点击根层圆心枢轴时的关闭回调。 */
  readonly onClose: () => void;
  /** 当前根层扇叶条目集合。 */
  readonly items: readonly FanMenuItem[];
  /** 展开拓扑形态（折扇 fan 或星环 ring）。 */
  readonly spread?: FanMenuSpread;
  /** 扇叶外径像素值。 */
  readonly radiusPx?: number;
  /** 根层圆心枢轴标签与无障碍名称。 */
  readonly centerLabel?: string;
  /** 根层圆心图标节点（未传入 centerAvatar 时生效）。 */
  readonly centerIcon?: ReactNode;
  /** 根层圆心自定义头像节点（如式神头像，主扇面铺满展示、进入子扇面自动隐藏）。 */
  readonly centerAvatar?: ReactNode;
  /** 是否采用文档流内联挂载（Playground / 静态预览模式）。 */
  readonly inline?: boolean;
  /** 菜单整体无障碍标签。 */
  readonly ariaLabel?: string;
}
