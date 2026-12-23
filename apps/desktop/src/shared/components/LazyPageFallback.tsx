/** @file 按需页面共用的 2.0 同构骨架屏占位：对齐四类页面骨架并保留屏幕阅读器状态播报。 */
import { PageContainer, SkeletonScreen, type PageSkeletonKind } from '@zaiji/ui';

/** LazyPageFallback 的输入契约。 */
export interface LazyPageFallbackProps {
  /** 待加载页面的中文名称，用于无障碍状态播报。 */
  readonly label: string;
  /** 目标页面所属的四类骨架预设，默认 'catalog'。 */
  readonly skeleton?: PageSkeletonKind;
}

/** 渲染带同构骨架屏的懒加载占位，确保加载切换过程 CLS = 0 且保持单一无障碍状态节点。 */
export function LazyPageFallback({ label, skeleton = 'catalog' }: LazyPageFallbackProps) {
  const statusText = `正在加载${label}…`;
  return (
    <PageContainer skeleton={skeleton} className="content">
      <div role="status" aria-live="polite" aria-busy="true">
        <span
          style={{
            position: 'absolute',
            width: 1,
            height: 1,
            overflow: 'hidden',
            clipPath: 'inset(50%)',
            whiteSpace: 'nowrap',
          }}
        >
          {statusText}
        </span>
        <div aria-hidden="true">
          <SkeletonScreen preset={skeleton} delayMs={0} label={statusText} />
        </div>
      </div>
    </PageContainer>
  );
}
