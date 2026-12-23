/** @file 扇形菜单 FanMenu 内部 SVG 扇面切片、节点按钮与中心枢轴渲染视图。 */
import type { ReactNode } from "react";
import { UiIcon } from "../icons/UiIcon.tsx";
import type { FanLayoutResult, FanMenuItem } from "./fan-menu-geometry.ts";
import { useFanStageHit } from "./use-fan-stage-hit.ts";

/** FanMenuStage 视图属性。 */
export interface FanMenuStageProps {
  /** 几何引擎产出的扇面直径、内外径与切片列表。 */
  readonly layout: FanLayoutResult;
  /** 当前层级渲染的扇叶条目。 */
  readonly items: readonly FanMenuItem[];
  /** 当前激活（高亮）扇叶索引，无可用项时为 -1。 */
  readonly activeIdx: number;
  /** 是否正处于二级及以上子扇面堆栈中。 */
  readonly hasSubmenuStack: boolean;
  /** 当前子扇面标题（用于返回按钮无障碍描述）。 */
  readonly submenuTitle?: string;
  /** 根层圆心标签与头像模式底栏名称。 */
  readonly centerLabel: string;
  /** 根层圆心默认图标节点。 */
  readonly centerIcon?: ReactNode;
  /** 根层圆心自定义头像节点（主扇面铺满圆形枢轴，进入子扇面自动隐去）。 */
  readonly centerAvatar?: ReactNode;
  /** 悬停可用扇叶时的激活索引回调。 */
  readonly onHoverIndex: (index: number) => void;
  /** 点击可用扇叶时的触发回调。 */
  readonly onTriggerItem: (item: FanMenuItem) => void;
  /** 点击圆心枢轴（子扇面返回 / 根层收起）回调。 */
  readonly onHubClick: () => void;
}

/** 渲染环形扇面 SVG、合成层节点按钮与中心返回/收起圆枢。 */
export function FanMenuStage({
  layout,
  items,
  activeIdx,
  hasSubmenuStack,
  submenuTitle,
  centerLabel,
  centerIcon,
  centerAvatar,
  onHoverIndex,
  onTriggerItem,
  onHubClick,
}: FanMenuStageProps) {
  const showAvatar = !hasSubmenuStack && Boolean(centerAvatar);
  const {
    stageRef,
    resetPressedIdx,
    handleStageMouseDown,
    handleStageMouseMove,
    handleStageClick,
  } = useFanStageHit({ layout, items, activeIdx, onHoverIndex, onTriggerItem });

  return (
    <div
      ref={stageRef}
      className="z-fan-stage"
      onMouseDown={handleStageMouseDown}
      onMouseMove={handleStageMouseMove}
      onClick={handleStageClick}
    >
      <svg
        className="z-fan-svg"
        viewBox={`0 0 ${layout.diameterPx} ${layout.diameterPx}`}
        aria-hidden="true"
      >
        <circle
          className="z-fan-hit-area"
          cx={layout.diameterPx / 2}
          cy={layout.diameterPx / 2}
          r={layout.outerRadiusPx + 6}
        />
        <circle
          className="z-fan-ring"
          cx={layout.diameterPx / 2}
          cy={layout.diameterPx / 2}
          r={layout.outerRadiusPx + 3}
        />
        {layout.blades.map((blade, idx) => {
          const item = items[idx]!;
          const isDisabled = Boolean(item.disabled);
          const isActive = !isDisabled && idx === activeIdx;
          return (
            <path
              key={item.id}
              d={blade.sectorPath}
              className="z-fan-sector"
              data-fan-idx={idx}
              data-active={isActive ? "true" : "false"}
              data-danger={item.danger ? "true" : "false"}
              data-disabled={isDisabled ? "true" : "false"}
              onMouseEnter={() => {
                if (!isDisabled) onHoverIndex(idx);
              }}
              onClick={(e) => {
                e.stopPropagation();
                resetPressedIdx();
                if (!isDisabled) onTriggerItem(item);
              }}
            />
          );
        })}
      </svg>

      {layout.blades.map((blade, idx) => {
        const item = items[idx]!;
        const isDisabled = Boolean(item.disabled);
        const isActive = !isDisabled && idx === activeIdx;
        const hasChildren = Boolean(item.children && item.children.length > 0);
        const scale = isActive ? 1.04 : 1;
        return (
          <button
            key={item.id}
            type="button"
            role={item.role ?? "menuitem"}
            aria-checked={
              item.role === "menuitemradio" ? Boolean(item.checked) : undefined
            }
            aria-label={item.label}
            title={item.label}
            disabled={isDisabled}
            data-fan-idx={idx}
            data-active={isActive ? "true" : "false"}
            data-danger={item.danger ? "true" : "false"}
            data-disabled={isDisabled ? "true" : "false"}
            data-has-children={hasChildren ? "true" : "false"}
            className="z-fan-node z-focusable"
            style={{
              width: blade.maxWidthPx,
              maxWidth: blade.maxWidthPx,
              transform: `translate3d(calc(-50% + ${blade.dx}px), calc(-50% + ${blade.dy}px), 0) scale(${scale})`,
            }}
            onMouseEnter={() => {
              if (!isDisabled) onHoverIndex(idx);
            }}
            onClick={(e) => {
              e.stopPropagation();
              resetPressedIdx();
              if (!isDisabled) onTriggerItem(item);
            }}
          >
            {item.icon && (
              <span className="z-fan-node-icon" aria-hidden="true">
                {item.icon}
                {hasChildren && <span className="z-fan-sub-dot" />}
              </span>
            )}
            <span className="z-fan-node-label">{item.label}</span>
          </button>
        );
      })}

      <button
        type="button"
        title={showAvatar ? centerLabel : undefined}
        aria-label={
          hasSubmenuStack
            ? `返回上级菜单（当前：${submenuTitle ?? ""}）`
            : centerLabel
        }
        data-has-avatar={showAvatar ? "true" : undefined}
        className="z-fan-hub z-focusable"
        onClick={(e) => {
          e.stopPropagation();
          resetPressedIdx();
          onHubClick();
        }}
      >
        {hasSubmenuStack ? (
          <>
            <UiIcon name="arrow-left" size="sm" />
            <span>返回</span>
          </>
        ) : showAvatar ? (
          <>
            <span className="z-fan-hub-avatar">{centerAvatar}</span>
            <span className="z-fan-hub-caption">{centerLabel}</span>
          </>
        ) : (
          <>
            {centerIcon ?? <UiIcon name="close" size="sm" />}
            <span>{centerLabel}</span>
          </>
        )}
      </button>
    </div>
  );
}
