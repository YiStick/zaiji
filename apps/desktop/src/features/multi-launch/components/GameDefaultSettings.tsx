/** @file 游戏内默认设置区块：控制跳过登录动画、高清字体与御魂属性详情。 */
import { useGameSettings } from '../hooks/useGameSettings';
import { settingHelpCopy } from '../model/setting-help-copy';
import { SettingOptionLabel } from './SettingOptionLabel';

/** GameDefaultSettings 的输入契约。 */
interface GameDefaultSettingsProps {
  /** 当前游戏安装目录，保存设置时用于同步未运行实例的配置。 */
  readonly root?: string;
}

/** 渲染「游戏内默认设置」区块及保存状态反馈。
 * @param props 可选的游戏安装目录路径。
 * @returns 包含三项默认勾选开关与问号说明的设置分区。
 */
export function GameDefaultSettings({ root }: GameDefaultSettingsProps) {
  /** 读取与同步后端游戏内默认设置，非桌面端自动降级为本地演示态。 */
  const { settings, pending, status, error, available, update } = useGameSettings(root);
  return (
    <section className="multi-game-defaults" aria-label="游戏内默认设置">
      <h3>游戏内默认设置</h3>
      <div className="multi-game-defaults-options">
        <SettingOptionLabel
          text="跳过登录动画"
          checked={!settings.loginAnimation}
          disabled={pending}
          onChange={(checked) => void update({ ...settings, loginAnimation: !checked })}
          help={settingHelpCopy.skipLoginAnimation}
        />
        <SettingOptionLabel
          text="高清字体"
          checked={settings.hdFont}
          disabled={pending}
          onChange={(checked) => void update({ ...settings, hdFont: checked })}
          help={settingHelpCopy.hdFont}
        />
        <SettingOptionLabel
          text="御魂属性详情"
          checked={settings.soulAttributeDetails}
          disabled={pending}
          onChange={(checked) => void update({ ...settings, soulAttributeDetails: checked })}
          help={settingHelpCopy.soulAttributeDetails}
        />
      </div>
      {error && (
        <p role="alert" className="multi-game-defaults-error">
          {error}
        </p>
      )}
      {!error && status && (
        <p role="status" className="multi-game-defaults-note">
          {status}
        </p>
      )}
      {!error && !status && (
        <p className="multi-game-defaults-note">
          {available
            ? '修改后会自动同步到未运行窗口；运行中窗口需重启生效。'
            : '打开崽记桌面端后会自动写入各多开窗口的游戏配置。'}
        </p>
      )}
    </section>
  );
}
