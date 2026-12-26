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

function pruneExitedPidRecord<T>(
  record: Record<number, T>,
  alivePids: ReadonlySet<number>,
): Record<number, T> {
  let changed = false;
  const next: Record<number, T> = {};
  for (const [key, val] of Object.entries(record)) {
    const pid = Number(key);
    if (alivePids.has(pid)) {
      next[pid] = val;
    } else {
      changed = true;
    }
  }
  return changed ? next : record;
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
  const mountedRef = useRef(true);
  const refreshSeqRef = useRef(0);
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

  /** 重新检测窗口；带单调序号防乱序覆盖，已退出的旧 PID 同步从勾选、生效徽章与结果映射中剔除。 */
  const refresh = useCallback(async (): Promise<number[]> => {
    const seq = ++refreshSeqRef.current;
    try {
      const found = await detectLocationClients();
      if (!mountedRef.current || seq !== refreshSeqRef.current) {
        return selectedRef.current;
      }
      const alivePids = new Set(found.map((item) => item.pid));
      const filtered = selectedRef.current.filter((pid) => alivePids.has(pid));
      setClients(found);
      setSelected(filtered);
      selectedRef.current = filtered;
      setApplied((old) => pruneExitedPidRecord(old, alivePids));
      setResults((old) => pruneExitedPidRecord(old, alivePids));
      setCurrent((old) => pruneExitedPidRecord(old, alivePids));
      setError('');
      return filtered;
    } catch (reason) {
      if (mountedRef.current && seq === refreshSeqRef.current) {
        setError(String(reason));
      }
      return selectedRef.current;
    }
  }, []);
  useEffect(() => {
    mountedRef.current = true;
    if (available) void refresh();
    return () => {
      mountedRef.current = false;
    };
  }, [available, refresh]);

  /** 对所有勾选窗口依次执行同一操作；单个窗口失败不影响其他窗口，卸载时立即中止后续队列。 */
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
        if (!mountedRef.current) break;
        try {
          const outcome = await requestLocation({ pid, action, lat: latitude, lng: longitude });
          if (!mountedRef.current) break;
          const base = describeStatus(outcome.status);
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
          if (mountedRef.current) {
            setResults((old) => ({ ...old, [pid]: { tone: 'bad', text: String(reason) } }));
          }
        }
      }
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusy(false);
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
