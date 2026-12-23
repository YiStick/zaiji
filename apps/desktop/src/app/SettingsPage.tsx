/** @file 按需加载的 2.0 设置页面（utility 骨架）：统筹 5 大直观通用设置分区。 */
import type { ArchiveController } from '../features/account-read/archives';
import { DataStorageSettings } from '../features/settings/DataStorageSettings';
import { LayoutSettingsCard } from '../features/settings/LayoutSettingsCard';
import { StartupPageSettings } from '../features/settings/StartupPageSettings';
import { ThemeSettingsCard } from '../features/settings/ThemeSettingsCard';
import { TypographySettingsCard } from '../features/settings/TypographySettingsCard';
import type { ThemeId } from '../features/settings/theme-options';
import { PageFrame } from '../shared/components/PageFrame';
import { pageDefinitions } from '../shared/page-definitions';
import '../shared/styles/theme-settings.css';
import '../shared/styles/settings-sections.css';

/** 主题和归档设置直接消费应用持有的状态。 */
interface SettingsPageProps {
  /** 当前主题与已授权的用户选择回调。 */
  readonly theme: ThemeId;
  readonly onTheme: (theme: ThemeId) => void;
  /** 由应用持有的本机归档控制器。 */
  readonly archive: ArchiveController;
  /** 账号读取期间禁止变更归档上限。 */
  readonly busy: boolean;
}

/** 展示 5 分区设置中心（启动与常规 / 主题设置 / 布局设置 / 字体设置 / 数据与存储）。 */
export function SettingsPage({ theme, onTheme, archive, busy }: SettingsPageProps) {
  return (
    <PageFrame page={pageDefinitions.settings} skeleton="utility" headerVariant="integrated">
      <StartupPageSettings />
      <ThemeSettingsCard theme={theme} selectTheme={onTheme} />
      <LayoutSettingsCard />
      <TypographySettingsCard />
      <DataStorageSettings archive={archive} busy={busy} />
    </PageFrame>
  );
}
