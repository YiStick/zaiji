/** @file 活体设计系统 16 路由视图分发器与全局浮层挂载区。 */
import {
  Button,
  Drawer,
  OperationNotice,
  Tour,
  type AppearanceRecipe,
  type DesignStyleId,
  type NeutralSurfaceId,
  type OperationNoticeItem,
} from "@zaiji/ui";
import {
  PLAYGROUND_TOUR_STEPS,
  type PlaygroundViewId,
} from "./playground-routes.tsx";
import { CompBaseDisplayCard } from "./sections/CompBaseDisplayCard.tsx";
import { CompBasePanel } from "./sections/CompBasePanel.tsx";
import { CompBusinessPanelA } from "./sections/CompBusinessPanelA.tsx";
import { CompBusinessPanelB } from "./sections/CompBusinessPanelB.tsx";
import { CompBusinessToolsCard } from "./sections/CompBusinessToolsCard.tsx";
import { CompCommonPanel } from "./sections/CompCommonPanel.tsx";
import { CompFeedbackView } from "./sections/CompFeedbackView.tsx";
import { CompNavigationView } from "./sections/CompNavigationView.tsx";
import { PlaygroundColorsView } from "./sections/PlaygroundColorsView.tsx";
import { PlaygroundComponentsView } from "./sections/PlaygroundComponentsView.tsx";
import { PlaygroundFoundationsView } from "./sections/PlaygroundFoundationsView.tsx";
import { PlaygroundIconsView } from "./sections/PlaygroundIconsView.tsx";
import { PlaygroundLayoutsView } from "./sections/PlaygroundLayoutsView.tsx";
import { PlaygroundStage3DView } from "./sections/PlaygroundStage3DView.tsx";
import { PlaygroundTypographyView } from "./sections/PlaygroundTypographyView.tsx";
import { PlaygroundWorkbenchView } from "./sections/PlaygroundWorkbenchView.tsx";

export interface PlaygroundActiveViewProps {
  readonly activeView: PlaygroundViewId;
  readonly loading: boolean;
  readonly style: DesignStyleId;
  readonly recipe: AppearanceRecipe;
  readonly neutralSurface?: NeutralSurfaceId;
  readonly onSelectRecipe: (recipe: AppearanceRecipe) => void;
  readonly onNavigate: (viewId: PlaygroundViewId) => void;
  readonly onOpenDrawer: () => void;
  readonly onOpenTour: () => void;
  readonly onNotify: (msg: string) => void;
}

/** 根据当前 URL 路由标识渲染对应分类文档与交互示例视图。 */
export function PlaygroundActiveView(p: PlaygroundActiveViewProps) {
  switch (p.activeView) {
    case "colors":
      return (
        <PlaygroundColorsView
          loading={p.loading}
          style={p.style}
          recipe={p.recipe}
          neutralSurface={p.neutralSurface}
          onSelectRecipe={p.onSelectRecipe}
        />
      );
    case "typography":
      return (
        <PlaygroundTypographyView loading={p.loading} onNotify={p.onNotify} />
      );
    case "foundations":
      return <PlaygroundFoundationsView loading={p.loading} style={p.style} />;
    case "icons":
      return <PlaygroundIconsView loading={p.loading} onNotify={p.onNotify} />;
    case "comp-overview":
      return (
        <PlaygroundComponentsView
          loading={p.loading}
          onNavigate={p.onNavigate}
          onNotify={p.onNotify}
        />
      );
    case "comp-general":
      return <CompBaseDisplayCard loading={p.loading} onNotify={p.onNotify} />;
    case "comp-layout":
      return (
        <PlaygroundLayoutsView loading={p.loading} onNotify={p.onNotify} />
      );
    case "comp-navigation":
      return <CompNavigationView loading={p.loading} onNotify={p.onNotify} />;
    case "comp-data-entry":
      return <CompBasePanel loading={p.loading} onNotify={p.onNotify} />;
    case "comp-data-display":
      return <CompCommonPanel loading={p.loading} onNotify={p.onNotify} />;
    case "comp-feedback":
      return (
        <CompFeedbackView
          loading={p.loading}
          onOpenDrawer={p.onOpenDrawer}
          onOpenTour={p.onOpenTour}
          onNotify={p.onNotify}
        />
      );
    case "dom-lineup-souls":
      return (
        <CompBusinessPanelA
          loading={p.loading}
          onOpenDrawer={p.onOpenDrawer}
          onNotify={p.onNotify}
        />
      );
    case "dom-account-assets":
      return (
        <CompBusinessPanelB
          loading={p.loading}
          onOpenDrawer={p.onOpenDrawer}
          onNotify={p.onNotify}
        />
      );
    case "dom-tools-scenes":
      return (
        <CompBusinessToolsCard loading={p.loading} onNotify={p.onNotify} />
      );
    case "stage3d":
      return (
        <PlaygroundStage3DView loading={p.loading} onNotify={p.onNotify} />
      );
    case "workbench":
      return (
        <PlaygroundWorkbenchView loading={p.loading} onNotify={p.onNotify} />
      );
  }
}

export interface PlaygroundShellOverlaysProps {
  readonly drawerOpen: boolean;
  readonly onCloseDrawer: () => void;
  readonly tourOpen: boolean;
  readonly onCloseTour: () => void;
  readonly onFinishTour: () => void;
  readonly notices: readonly OperationNoticeItem[];
  readonly onDismissNotice: (id: string) => void;
  readonly summaryText: string;
}

/** 挂载全局右侧抽屉、右上角通知与漫游引导层。 */
export function PlaygroundShellOverlays(p: PlaygroundShellOverlaysProps) {
  return (
    <>
      <Drawer
        open={p.drawerOpen}
        onClose={p.onCloseDrawer}
        title="式神快照与令牌参数详情"
        footer={
          <Button variant="primary" onClick={p.onCloseDrawer}>
            关闭抽屉
          </Button>
        }
      >
        <p style={{ margin: 0 }}>{p.summaryText}</p>
      </Drawer>
      <OperationNotice items={p.notices} onDismiss={p.onDismissNotice} />
      <Tour
        open={p.tourOpen}
        steps={PLAYGROUND_TOUR_STEPS}
        onClose={p.onCloseTour}
        onFinish={p.onFinishTour}
      />
    </>
  );
}
