/** @file 将前台音量、游戏窗口画面设置与游戏内默认设置集中在同一弹框。 */
import { settingHelpCopy } from '../model/setting-help-copy';
import { AudioSettings, useAudioSettings } from './AudioSettings';
import { GameDefaultSettings } from './GameDefaultSettings';
import { MultiSetupDialog } from './MultiSetupDialog';
import { SettingOptionLabel } from './SettingOptionLabel';
import { WindowPureMode } from './WindowPureMode';
import { WindowSizeLock } from './WindowSizeLock';

/** WindowPreferences 的输入与交互契约，各字段保留业务说明。 */
interface WindowPreferencesProps {
  /** 当前显示偏好，控制 16:9 画面保持与新窗口的高 DPI 渲染。 */
  readonly fixedRatio: boolean;
  readonly highDpi: boolean;
  /** 常驻页面当前是否可见。 */
  readonly active: boolean;
  /** 游戏安装目录，用于保存游戏内默认设置时同步未运行实例。 */
  readonly root?: string;
  /** 更新 16:9 画面保持与新窗口 DPI 设置。 */
  readonly onRatio: (value: boolean) => void;
  readonly onHighDpi: (value: boolean) => void;
}

/** 收纳声音管理、画面设置和游戏内默认设置，关闭弹框后保持音量管理挂载。
 * @param props 比例、DPI 开关、目录及原有持久化回调。
 * @returns 声音与画面设置入口和弹框。
 */
export function WindowPreferences({
  fixedRatio,
  highDpi,
  active,
  root,
  onRatio,
  onHighDpi,
}: WindowPreferencesProps) {
  /** 音量控制器常驻父层，确保关闭设置弹框时仍持续与后端同步音量偏好。 */
  const audio = useAudioSettings();
  return (
    <MultiSetupDialog
      title="声音与画面设置"
      summary="前台音量 · 画面比例 · 游戏默认"
      active={active}
    >
      <AudioSettings controller={audio} />
      <div className="multi-display-options">
        <h3>画面设置</h3>
        <SettingOptionLabel
          text="保持游戏画面 16:9"
          checked={fixedRatio}
          onChange={onRatio}
          help={settingHelpCopy.aspectRatio16x9}
        />
        <SettingOptionLabel
          text="高 DPI 清晰显示"
          checked={highDpi}
          onChange={onHighDpi}
          help={settingHelpCopy.highDpi}
        />
        <WindowSizeLock />
        <WindowPureMode />
        <span>
          窗口尺寸以游戏实际内容画面为准，标题栏与边框另计；「游戏纯享模式」下无标题栏，建议通过「窗口排列」调整位置，点击问号可查看详细说明。
        </span>
      </div>
      <GameDefaultSettings root={root} />
    </MultiSetupDialog>
  );
}
