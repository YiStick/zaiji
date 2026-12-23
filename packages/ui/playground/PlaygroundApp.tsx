/** @file @zaiji/ui 全量 16 路由活体设计系统工作台（History URL 深链 + 种子基因 × 中性表面）。 */
import { useEffect, useRef, useState } from "react";
import {
  Badge,
  PageContainer,
  Sidebar,
  ensureDialogOriginTracker,
  type OperationNoticeItem,
} from "@zaiji/ui";
import {
  PlaygroundActiveView,
  PlaygroundShellOverlays,
} from "./PlaygroundActiveView.tsx";
import { PLAYGROUND_COMPONENT_REGISTRY } from "./playground-registry.ts";
import {
  buildPlaygroundHref,
  usePlaygroundRoute,
} from "./playground-router.ts";
import {
  PLAYGROUND_NAV_ITEMS,
  PLAYGROUND_VIEW_META,
  PlaygroundTopBar,
} from "./playground-routes.tsx";
import {
  PlaygroundThemeCard,
  type ViewportPreset,
} from "./sections/PlaygroundThemeCard.tsx";
import { usePlaygroundAppearance } from "./use-playground-appearance.ts";

/** 渲染行业标准分类导航、History URL 路由与零溢出响应式预览工作台。 */
export function PlaygroundApp() {
  const ap = usePlaygroundAppearance();
  const [viewport, setViewport] = useState<ViewportPreset>("100%");
  const [collapsed, setCollapsed] = useState(() => window.innerWidth <= 860);
  const [skeletonDemo, setSkeletonDemo] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notices, setNotices] = useState<readonly OperationNoticeItem[]>([]);
  const mainRef = useRef<HTMLElement>(null);

  const { activeView, navigate } = usePlaygroundRoute(ap.appearanceMemo);
  const meta = PLAYGROUND_VIEW_META[activeView];

  useEffect(() => {
    ensureDialogOriginTracker();
    const mq = window.matchMedia("(max-width: 860px)");
    const onMq = (ev: MediaQueryListEvent): void => setCollapsed(ev.matches);
    mq.addEventListener("change", onMq);
    return () => mq.removeEventListener("change", onMq);
  }, []);

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [activeView]);

  const pushNotice = (message: string): void => {
    const id = `${Date.now()}-${Math.random()}`;
    setNotices((prev) => [
      { id, tone: "success", message },
      ...prev.slice(0, 3),
    ]);
  };

  return (
    <div
      style={{
        display: "flex",
        width: "100%",
        maxWidth: "100vw",
        minHeight: "100vh",
        overflowX: "clip",
        background: "transparent",
      }}
    >
      <Sidebar
        brandTitle="崽记 Design 2.0"
        brandSlot={
          <Badge tone="brand">{PLAYGROUND_COMPONENT_REGISTRY.length}</Badge>
        }
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((c) => !c)}
        activeId={activeView}
        onSelect={navigate}
        items={PLAYGROUND_NAV_ITEMS}
      />

      <main
        ref={mainRef}
        style={{
          flex: 1,
          minWidth: 0,
          maxWidth: "100%",
          overflowX: "clip",
          overflowY: "auto",
        }}
      >
        <div style={{ width: viewport, maxWidth: "100%", margin: "0 auto" }}>
          <PageContainer skeleton={meta.skeleton}>
            <PlaygroundTopBar
              meta={meta}
              shareHref={buildPlaygroundHref(activeView, ap.appearanceMemo)}
              skeletonDemo={skeletonDemo}
              onToggleSkeleton={() => setSkeletonDemo((s) => !s)}
              onOpenDrawer={() => setDrawerOpen(true)}
              onOpenTour={() => setTourOpen(true)}
              onNavigate={navigate}
              onNotify={pushNotice}
            />

            <PlaygroundThemeCard
              style={ap.style}
              onStyleChange={ap.setStyle}
              density={ap.density}
              onDensityChange={ap.setDensity}
              radius={ap.radius}
              onRadiusChange={ap.setRadius}
              fontStyle={ap.fontStyle}
              onFontStyleChange={ap.setFontStyle}
              fontSizePx={ap.fontSizePx}
              onFontSizePxChange={ap.setFontSizePx}
              viewport={viewport}
              onViewportChange={setViewport}
              activePrimaryHex={ap.activeRecipe.seeds.primary}
              onSelectSeed={ap.selectSeed}
              neutralSurface={ap.neutralSurface}
              onNeutralSurfaceChange={ap.setNeutralSurface}
            />

            <PlaygroundActiveView
              activeView={activeView}
              loading={skeletonDemo}
              style={ap.style}
              recipe={ap.activeRecipe}
              neutralSurface={ap.resolvedNeutral}
              onSelectRecipe={ap.setActiveRecipe}
              onNavigate={navigate}
              onOpenDrawer={() => setDrawerOpen(true)}
              onOpenTour={() => setTourOpen(true)}
              onNotify={pushNotice}
            />
          </PageContainer>
        </div>
      </main>

      <PlaygroundShellOverlays
        drawerOpen={drawerOpen}
        onCloseDrawer={() => setDrawerOpen(false)}
        tourOpen={tourOpen}
        onCloseTour={() => setTourOpen(false)}
        onFinishTour={() => pushNotice("已完成漫游导览")}
        notices={notices}
        onDismissNotice={(id) =>
          setNotices((prev) => prev.filter((x) => x.id !== id))
        }
        summaryText={`路由：${meta.path} · 风格：${ap.style} · 种子：${ap.activeRecipe.name} · 字风：${ap.fontStyle} · 字号：${ap.fontSizePx}px · 密度：${ap.density}`}
      />
    </div>
  );
}
