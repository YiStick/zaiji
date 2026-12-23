/** @file 博主平台速览抽屉：复用 CreatorPlatformCard 展示 4 平台实线直达与虚线检索名录。 */
import { CreatorPlatformCard } from '@zaiji/game-assets';
import { Drawer } from '@zaiji/ui';
import {
  CREATOR_PLATFORMS,
  buildPlatformSearchUrl,
  getPlatformSearchKeyword,
} from '../model/creator-catalog';
import type { CreatorProfile } from '../model/creator-types';

/** CreatorQuickDirectoryDrawer 属性。 */
export interface CreatorQuickDirectoryDrawerProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly creators: readonly CreatorProfile[];
}

/** 渲染紧凑 4 平台彩色图标与实/虚线链接语义抽屉。 */
export function CreatorQuickDirectoryDrawer({
  open,
  onClose,
  creators,
}: CreatorQuickDirectoryDrawerProps) {
  return (
    <Drawer open={open} onClose={onClose} title="全平台博主速达名录" size="md">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {creators.map((creator) => {
          const links = CREATOR_PLATFORMS.flatMap((platform) => {
            const entry = creator.platforms[platform];
            if (!entry) return [];
            const isVerified = entry.status === 'verified';
            const url = isVerified
              ? entry.url
              : buildPlatformSearchUrl(platform, getPlatformSearchKeyword(creator, platform));
            return [
              {
                platform,
                linkKind: isVerified ? ('direct-home' as const) : ('site-search' as const),
                onOpen: () => {
                  window.open(url, '_blank', 'noopener,noreferrer');
                },
              },
            ];
          });
          return (
            <CreatorPlatformCard
              key={creator.id}
              authorName={creator.name}
              specialty={creator.roleLabel}
              links={links}
            />
          );
        })}
      </div>
    </Drawer>
  );
}
