/** @file 多开窗口的前台音量设置与后端状态。 */
import { invoke } from '@tauri-apps/api/core';
import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { Slider } from '@zaiji/ui';
import { settingHelpCopy } from '../model/setting-help-copy';
import { SettingOptionLabel } from './SettingOptionLabel';

/** 前台音量设置，仅影响由崽记启动及重启后核实恢复的游戏。 */
interface AudioSettingsValue {
  /** 是否只让前台游戏发声。 */ enabled: boolean;
  /** 前台游戏音量，范围为 0 至 100。 */ volume: number;
}

/** 读取已保存设置，缺省为开启和5%；已有自定义音量继续优先。
 * @returns 经过校验的音量配置。
 */
function loadSettings(): AudioSettingsValue {
  try {
    /** raw 来自本机存储，使用前验证。 */
    const raw: unknown = JSON.parse(localStorage.getItem('pinganchong-multi-audio-v1') ?? 'null');
    if (
      typeof raw === 'object' &&
      raw !== null &&
      'enabled' in raw &&
      'volume' in raw &&
      typeof raw.enabled === 'boolean' &&
      typeof raw.volume === 'number' &&
      Number.isInteger(raw.volume) &&
      raw.volume >= 0 &&
      raw.volume <= 100
    ) {
      return { enabled: raw.enabled, volume: raw.volume };
    }
  } catch {
    /* 损坏的设置回退到默认值。 */
  }
  return { enabled: true, volume: 5 };
}

/** 前台音量控制器返回值，允许父级在弹框关闭时继续维持后台音量同步。 */
export interface AudioSettingsController {
  /** 当前音量设置。 */
  readonly settings: AudioSettingsValue;
  /** 更新本地音量配置。 */
  readonly setSettings: Dispatch<SetStateAction<AudioSettingsValue>>;
  /** 保存或配置失败提示。 */
  readonly error: string;
  /** 后台音频状态检查错误。 */
  readonly backendError: string;
  /** 仍停留在旧输出设备的游戏数量。 */
  readonly routeMismatches: number;
}

/** 挂载并同步前台音量设置与后台状态轮询。
 * @param enabled 为 false 时跳过副作用（由外部传入控制器时使用）。
 * @returns 音量状态与更新器。
 */
export function useAudioSettings(enabled = true): AudioSettingsController {
  /** settings 为本地配置，error 为后端管理失败提示。 */
  const [settings, setSettings] = useState<AudioSettingsValue>(loadSettings);
  const [error, setError] = useState('');
  /** 后台扫描错误独立于设置和存储错误。 */
  const [backendError, setBackendError] = useState('');
  /** 与系统当前默认输出不一致的活动游戏数量，不把音量管理误当成设备切换。 */
  const [routeMismatches, setRouteMismatches] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    try {
      localStorage.setItem('pinganchong-multi-audio-v1', JSON.stringify(settings));
    } catch {
      setError('音量设置无法保存，重启后可能丢失。');
    }
    void invoke('configure_audio', { ...settings }).catch((reason: unknown) =>
      setError(`音量设置失败：${String(reason)}`),
    );
  }, [enabled, settings]);
  useEffect(() => {
    if (!enabled) return;
    /** active 防止组件卸载后更新状态。 */
    let active = true;
    /** 获取后台音量控制错误，不依赖页面保持打开。
     * @returns 状态查询操作。
     */
    async function refresh() {
      try {
        /** result 是后台最近一次检查的错误。 */
        const result = await invoke<{ error?: string | null; route_mismatches?: number }>(
          'audio_status',
        );
        if (active) {
          setBackendError(result?.error ?? '');
          setRouteMismatches(result?.route_mismatches ?? 0);
        }
      } catch (reason) {
        if (active) setBackendError(`音量状态不可用：${String(reason)}`);
      }
    }
    void refresh();
    /** timer 定时检查音频设备状态。 */
    const timer = window.setInterval(() => {
      void refresh();
    }, 3000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [enabled]);
  return { settings, setSettings, error, backendError, routeMismatches };
}

/** AudioSettings 的输入契约。 */
interface AudioSettingsProps {
  /** 可选外部控制器；缺省时由组件自行挂载状态与后台同步。 */
  readonly controller?: AudioSettingsController;
}

/** 展示并保存音量偏好，后台不依赖页面持续挂载。
 * @param props 可选的外部音量控制器。
 * @returns 自动音量控制面板。
 */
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
          onChange={(enabled) => setSettings((previous) => ({ ...previous, enabled }))}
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
