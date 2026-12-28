/** @file 虚拟定位的页面状态：窗口多选、坐标、只读状态恢复、批量应用与还原，并按窗口记录结果。 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameClient } from '../../shared/types/account-types';
import { formatCurrent } from './location-format';
import type { MessageTone } from './location-presets';
import { describeStatus } from './location-presets';
import { validCoordinate } from './location-search';
import type { LocationAction } from './location-service';
import {
  bumpLocationSelectionEpoch,
  detectLocationClients,
  locationAvailable,
  pruneExitedPidRecord,
  requestLocation,
  resolveLocationOutcomeNotice,
} from './location-service';

/** 单个窗口的最近一次结果文案。 */
export interface WindowResult {
  /** 展示语气，决定提示配色。 */
  readonly tone: MessageTone;
  /** 面向用户的中文说明。 */
  readonly text: string;
}

/** 提供虚拟定位页面需要的状态与动作。@returns 状态与操作函数。 */
export function useVirtualLocation() {
  const [clients, setClients] = useState<GameClient[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [lat, setLatState] = useState('');
  const [lng, setLngState] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const mountedRef = useRef(true);
  const refreshSeqRef = useRef(0);
  const selectedRef = useRef<number[]>([]);
  selectedRef.current = selected;
  const [results, setResults] = useState<Record<number, WindowResult>>({});
  const [current, setCurrent] = useState<Record<number, string>>({});
  const [applied, setApplied] = useState<Record<number, boolean>>({});
  const [error, setError] = useState('');
  const available = locationAvailable();

  /** 重新检测窗口；带单调序号防乱序覆盖，过期或失败时返回 null 供后续只读探测短路。 */
  const refreshWithAlive = useCallback(async (): Promise<number[] | null> => {
    const seq = ++refreshSeqRef.current;
    try {
      const found = await detectLocationClients();
      if (!mountedRef.current || seq !== refreshSeqRef.current) return null;
      const aliveList = found.map((item) => item.pid);
      const alivePids = new Set(aliveList);
      const filtered = selectedRef.current.filter((pid) => alivePids.has(pid));
      setClients(found);
      setSelected(filtered);
      selectedRef.current = filtered;
      setApplied((old) => pruneExitedPidRecord(old, alivePids));
      setResults((old) => pruneExitedPidRecord(old, alivePids));
      setCurrent((old) => pruneExitedPidRecord(old, alivePids));
      setError('');
      return aliveList;
    } catch (reason) {
      if (mountedRef.current && seq === refreshSeqRef.current) setError(String(reason));
      return null;
    }
  }, []);

  /** 对目标窗口依次执行同一操作；背景探测恢复生效态并清理退登/换号后的陈旧成功徽标与坐标。 */
  const runAll = useCallback(
    async (
      action: LocationAction,
      latitude?: number,
      longitude?: number,
      overridePids?: readonly number[],
      silentBackground = false,
    ) => {
      const targets = overridePids ?? selectedRef.current;
      if (busyRef.current || targets.length === 0) return;
      busyRef.current = true;
      setBusy(true);
      if (!silentBackground) setError('');
      try {
        for (const pid of targets) {
          if (!mountedRef.current) break;
          try {
            const outcome = await requestLocation({ pid, action, lat: latitude, lng: longitude });
            if (!mountedRef.current) break;
            const overwritten =
              outcome.status === 'ok' && Boolean(outcome.applied) && outcome.matches === false;
            setResults((old) => {
              if (!silentBackground) {
                return action === 'probe' && outcome.status === 'ok'
                  ? old
                  : { ...old, [pid]: resolveLocationOutcomeNotice(outcome) };
              }
              if (overwritten || outcome.status === 'character-changed') {
                return { ...old, [pid]: resolveLocationOutcomeNotice(outcome) };
              }
              const keepGood =
                outcome.status === 'ok' && Boolean(outcome.applied) && old[pid]?.tone === 'good';
              if (!keepGood && Object.hasOwn(old, pid)) {
                const next = { ...old };
                delete next[pid];
                return next;
              }
              return old;
            });
            setApplied((old) => ({ ...old, [pid]: Boolean(outcome.applied) }));
            const text = outcome.status === 'ok' ? formatCurrent(outcome) : '';
            setCurrent((old) => {
              if (text) return { ...old, [pid]: text };
              if (!Object.hasOwn(old, pid)) return old;
              const next = { ...old };
              delete next[pid];
              return next;
            });
          } catch (reason) {
            if (mountedRef.current && !silentBackground) {
              setResults((old) => ({ ...old, [pid]: { tone: 'bad', text: String(reason) } }));
            }
          }
        }
      } finally {
        busyRef.current = false;
        if (mountedRef.current) setBusy(false);
      }
    },
    [],
  );

  /** 仅刷新窗口列表并返回当前仍存活的有效勾选 PID。 */
  const refresh = useCallback(async (): Promise<number[]> => {
    await refreshWithAlive();
    return selectedRef.current;
  }, [refreshWithAlive]);
  /** 刷新窗口列表并对全部存活窗口执行只读探测，恢复既有 applied 还原态并清理过期提示。 */
  const refreshAll = useCallback(async () => {
    const alivePids = await refreshWithAlive();
    if (alivePids && alivePids.length > 0)
      await runAll('status', undefined, undefined, alivePids, true);
  }, [refreshWithAlive, runAll]);
  useEffect(() => {
    mountedRef.current = true;
    if (available) void refreshAll();
    return () => {
      mountedRef.current = false;
    };
  }, [available, refreshAll]);

  /** 更新纬度输入并递增跨面板选点世代号。 */
  const setLat = (v: string) => (bumpLocationSelectionEpoch(), setLatState(v));
  /** 更新经度输入并递增跨面板选点世代号。 */
  const setLng = (v: string) => (bumpLocationSelectionEpoch(), setLngState(v));
  /** 应用选点：同时设置坐标与备注并作废在途慢解析。 */
  const setPlace = (name: string, latitude: number, longitude: number) => {
    bumpLocationSelectionEpoch();
    setLatState(latitude.toFixed(6));
    setLngState(longitude.toFixed(6));
    setNote(name);
    setError('');
  };
  /** 启用虚拟定位：先校验坐标，再对勾选窗口依次写入。 */
  const apply = () => {
    const [la, ln] = [lat.trim() === '' ? NaN : Number(lat), lng.trim() === '' ? NaN : Number(lng)];
    if (!validCoordinate(la, ln))
      return (setError(describeStatus('bad-request').text), Promise.resolve());
    return runAll('apply', la, ln);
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
