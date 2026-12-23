/** @file 工作台预览复用真实顶栏和角色组件，外观调试控件收纳到独立设置入口。 */
import { AppTopbar } from '../../../src/shared/components/AppTopbar';
import { RoleSwitcher } from '@zaiji/game-assets';
import { resolveTheme, themes } from '../../../src/features/settings/theme-options';
import type { ThemeId } from '../../../src/features/settings/theme-options';
import { previewRoles } from './task-samples';

/** 虚构角色只用于页面交互，不接入正式账号或读取。 */
interface WorkbenchTopbarProps {
  /** 当前虚构角色及其切换函数。 */
  readonly roleId: string;
  readonly onRoleChange: (id: string) => void;
  /** 当前主题与字号，仅影响预览。 */
  readonly theme: ThemeId;
  readonly textScale: number;
  /** 外观控制回调。 */
  readonly onThemeChange: (theme: ThemeId) => void;
  readonly onTextScaleChange: (scale: number) => void;
}

/** 展示精简预览顶栏。@param props 虚构角色和外观状态。@returns 面包屑右侧的统一角色切换入口。 */
export function WorkbenchTopbar({
  roleId,
  onRoleChange,
  theme,
  textScale,
  onThemeChange,
  onTextScaleChange,
}: WorkbenchTopbarProps) {
  return (
    <AppTopbar
      breadcrumbs={['崽记', '工作台']}
      roleSwitcher={
        <RoleSwitcher
          onRead={() => {}}
          value={roleId}
          onChange={onRoleChange}
          options={previewRoles.map((role) => ({
            value: role.id,
            label: `${role.name} · ${role.server}`,
          }))}
        />
      }
      actions={
        <details className="wb-preview-settings">
          <summary>预览设置</summary>
          <div className="wb-preview-settings-menu">
            <p>布局预览 · 任务进度为示例</p>
            <label>
              主题
              <select
                value={theme}
                onChange={(event) => onThemeChange(resolveTheme(event.target.value))}
              >
                {themes.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              文字大小
              <select
                value={textScale}
                onChange={(event) => onTextScaleChange(Number(event.target.value))}
              >
                {[100, 125, 150, 200].map((scale) => (
                  <option key={scale} value={scale}>
                    {scale}%
                  </option>
                ))}
              </select>
            </label>
          </div>
        </details>
      }
    />
  );
}
