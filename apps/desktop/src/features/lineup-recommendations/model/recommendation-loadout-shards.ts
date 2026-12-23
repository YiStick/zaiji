/**
 * @file 显式聚合全部已核实离线配装分片，避免热更新或测试缓存漏扫新增 JSON 分片。
 */
import loadouts001 from '../data/loadouts/001.json';
import loadouts002 from '../data/loadouts/002.json';
import loadouts003 from '../data/loadouts/003.json';
import loadouts004 from '../data/loadouts/004.json';
import loadouts005 from '../data/loadouts/005.json';
import loadouts006 from '../data/loadouts/006.json';
import loadouts007 from '../data/loadouts/007.json';
import loadouts008 from '../data/loadouts/008.json';
import loadouts009 from '../data/loadouts/009.json';
import loadouts010 from '../data/loadouts/010.json';
import loadouts011 from '../data/loadouts/011.json';
import loadouts012 from '../data/loadouts/012.json';
import loadouts013 from '../data/loadouts/013.json';
import loadouts014 from '../data/loadouts/014.json';
import loadouts015 from '../data/loadouts/015.json';
import type { RawLineupLoadout } from './recommendation-loadouts';

/** 全部已核实离线配装分片有序数组（001 至 015，覆盖 142 / 143 套推荐阵容）。 */
export const BUILTIN_LOADOUT_SHARDS: readonly Record<string, RawLineupLoadout>[] = [
  loadouts001,
  loadouts002,
  loadouts003,
  loadouts004,
  loadouts005,
  loadouts006,
  loadouts007,
  loadouts008,
  loadouts009,
  loadouts010,
  loadouts011,
  loadouts012,
  loadouts013,
  loadouts014,
  loadouts015,
];
