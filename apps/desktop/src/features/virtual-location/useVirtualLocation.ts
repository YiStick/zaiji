/** @file 虚拟定位的页面状态：窗口多选、坐标、批量应用与还原，并按窗口记录结果。 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameClient } from '../../shared/types/account-types';
import { formatCurrent } from './location-format';
import type { MessageTone } from './location-presets';
import { describeStatus } from './location-presets';
import { validCoordinate } from './location-search';
import type { LocationAction } from './location-service';
import { detectLocationClients, locationAvailable, requestLocation } from './location-service';

/** 单个窗口的最近一次结果文案。 */
export interface WindowResult {
  /** 展示语气，决定提示配色。 */
  readonly tone: MessageTone;
  /** 面向用户的中文说明。 */
  readonly text: string;
}

/** 提供页面需要的状态与动作。@returns 状态与操作函数。 */
export function useVirtualLocation() {
  /** clients 为最近一次检测到的游戏窗口，selected 为勾选的进程编号。 */
  const [clients, setClients] = useState<GameClient[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  /** lat、lng 为输入框文本（十进制度数 WGS84），保存文本避免输入被格式化打断。 */
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  /** note 为地点备注，仅用于界面展示，不写入游戏。 */
  const [note, setNote] = useState('');
  /** busy 表示原生操作进行中，期间禁用所有操作，保证同一时刻只有一个。 */
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const selectedRef = useRef<number[]>([]);
  selectedRef.current = selected;
  /** results、current、applied 都按进程编号记录：结果文案、游戏当前坐标文本、是否保留还原记录。 */
  const [results, setResults] = useState<Record<number, WindowResult>>({});
  const [current, setCurrent] = useState<Record<number, string>>({});
  const [applied, setApplied] = useState<Record<number, boolean>>({});
  /** error 为页面级失败说明（检测失败、坐标无效），与单窗口结果分开展示。 */
  const [error, setError] = useState('');
  /** available 为是否运行在桌面客户端；浏览器联调时不假装可操作。 */
  const available = locationAvailable();

  /** 重新检测窗口；失败时保留旧列表，已不存在的窗口自动取消勾选，并返回过滤后的有效选中列表。 */
  const refresh = useCallback(async (): Promise<number[]> => {
    try {
      const found = await detectLocationClients();
      const filtered = selectedRef.current.filter((pid) => found.some((item) => item.pid === pid));
      setClients(found);
      setSelected(filtered);
      selectedRef.current = filtered;
      setError('');
      return filtered;
    } catch (reason) {
      setError(String(reason));
      return selectedRef.current;
    }
  }, []);
  useEffect(() => {
    if (available) void refresh();
  }, [available, refresh]);

  /** 对所有勾选窗口依次执行同一操作；单个窗口失败不影响其他窗口。 */
  const runAll = async (
    action: LocationAction,
    latitude?: number,
    longitude?: number,
    overridePids?: readonly number[],
  ) => {
    const targets = overridePids ?? selectedRef.current;
    if (busyRef.current || targets.length === 0) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      for (const pid of targets) {
        try {
          const outcome = await requestLocation({ pid, action, lat: latitude, lng: longitude });
          const base = describeStatus(outcome.status);
          // 脚本异常时附带游戏内给出的原因，便于定位。
          const message = outcome.error
            ? { ...base, text: `${base.text}（${outcome.error}）` }
            : base;
          const overwritten = outcome.status === 'ok' && outcome.matches === false;
          const syncNotice: WindowResult | null =
            outcome.status !== 'ok' || outcome.synced === undefined
              ? null
              : outcome.synced
                ? { tone: 'good', text: '操作成功，已通知游戏同步位置。' }
                : {
                    tone: 'warn',
                    text: outcome.sync_error
                      ? `本地位置已更新，但未能通知游戏同步服务端（${outcome.sync_error}）。`
                      : '本地位置已更新，但未能通知游戏同步服务端。',
                  };
          // 刷新状态成功时只更新坐标，不用“操作成功”覆盖窗口原有结果。
          if (action !== 'probe' || outcome.status !== 'ok') {
            setResults((old) => ({
              ...old,
              [pid]: overwritten
                ? {
                    tone: 'warn',
                    text: '游戏已重新获取定位并覆盖了写入的位置，需要时请重新应用。',
                  }
                : (syncNotice ?? message),
            }));
          }
          setApplied((old) => ({ ...old, [pid]: outcome.applied }));
          const text = formatCurrent(outcome);
          if (text) setCurrent((old) => ({ ...old, [pid]: text }));
        } catch (reason) {
          setResults((old) => ({ ...old, [pid]: { tone: 'bad', text: String(reason) } }));
        }
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  /** 刷新窗口列表，并按最新有效勾选列表重新读取游戏当前坐标。 */
  const refreshAll = async () => {
    const validPids = await refresh();
    await runAll('probe', undefined, undefined, validPids);
  };

  /** 启用：先校验坐标，再对勾选窗口写入。 */
  const apply = () => {
    const latitude = lat.trim() === '' ? Number.NaN : Number(lat);
    const longitude = lng.trim() === '' ? Number.NaN : Number(lng);
    if (!validCoordinate(latitude, longitude)) {
      setError(describeStatus('bad-request').text);
      return Promise.resolve();
    }
    return runAll('apply', latitude, longitude);
  };

  /** 应用选点：同时设置坐标与备注。 */
  const setPlace = (name: string, latitude: number, longitude: number) => {
    setLat(latitude.toFixed(6));
    setLng(longitude.toFixed(6));
    setNote(name);
    setError('');
  };

  return {
    available,
    clients,
    selected,
    lat,
    lng,
    note,
    busy,
    results,
    current,
    applied,
    error,
    setLat,
    setLng,
    setNote,
    setSelected,
    setPlace,
    refresh,
    apply,
    restore: () => runAll('restore'),
    readStatus: () => runAll('status'),
    refreshAll,
  };
}
