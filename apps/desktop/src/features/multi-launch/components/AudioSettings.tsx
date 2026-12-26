/** @file 多开窗口的前台音量设置面板视图组件。 */
import { Slider } from '@zaiji/ui';
import {
  useAudioSettings,
  type AudioSettingsController,
  type AudioSettingsValue,
} from '../hooks/useAudioSettings';
import { settingHelpCopy } from '../model/setting-help-copy';
import { SettingOptionLabel } from './SettingOptionLabel';

export { useAudioSettings };
export type { AudioSettingsController, AudioSettingsValue };

interface AudioSettingsProps {
  /** 可选外部控制器；缺省时由组件自行挂载状态与后台同步。 */
  readonly controller?: AudioSettingsController;
}

/** 展示并保存音量偏好，窗口隐藏或最小化时自动暂停后台轮询。 */
export function AudioSettings({ controller }: AudioSettingsProps = {}) {
  const local = useAudioSettings(!controller);
  const { settings, setSettings, error, backendError, routeMismatches } = controller ?? local;
  return (
    <section className="multi-audio" aria-label="声音管理">
      <div className="multi-section-heading">
        <h3>声音管理</h3>
        <span className="multi-audio-mode">
          {settings.enabled ? '跟随前台窗口' : '保留原有音量'}
        </span>
      </div>
      <div className="multi-audio-controls">
        <SettingOptionLabel
          text="仅前台游戏出声"
          checked={settings.enabled}
          onChange={(nextEnabled) =>
            setSettings((previous) => ({ ...previous, enabled: nextEnabled }))
          }
          help={settingHelpCopy.foregroundAudio}
        />
        <label className="multi-volume">
          <span>
            前台音量 <output>{settings.volume}%</output>
          </span>
          <Slider
            min={0}
            max={100}
            step={1}
            value={settings.volume}
            disabled={!settings.enabled}
            showValue={false}
            ariaLabel="前台游戏音量"
            onChange={(volume) => setSettings((previous) => ({ ...previous, volume }))}
          />
        </label>
      </div>
      <p>
        {settings.enabled
          ? '仅管理崽记已关联的游戏：前台窗口按设定音量播放，其他窗口静音；切到其他软件时全部静音。'
          : '自动音量控制已关闭，各游戏恢复原音量。'}
      </p>
      {error && (
        <p role="alert" className="notice error">
          {error}
        </p>
      )}
      {backendError && (
        <p role="alert" className="notice error">
          {backendError}
        </p>
      )}
      {routeMismatches > 0 && (
        <p role="status">
          {routeMismatches} 个游戏仍在其他输出设备上。如需使用系统当前输出，请重新启动对应游戏窗口。
        </p>
      )}
    </section>
  );
}
