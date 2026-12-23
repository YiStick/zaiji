/** @file 虚拟定位的地点搜索状态：粘贴坐标直接定位，其他文本走名称查询。 */
import { useState } from 'react';
import type { Place } from './location-search';
import { parseCoordinateText, searchPlace } from './location-search';

/**
 * 管理搜索框、进行状态和提示。
 * @param onFound 找到位置后的回调，由页面把位置写入坐标与地图。
 * @returns 搜索框状态与提交函数。
 */
export function usePlaceSearch(onFound: (place: Place) => void) {
  /** query 为搜索框文本；searching 防止重复提交；notice 为失败或无结果的提示。 */
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [notice, setNotice] = useState('');

  /** 提交搜索：空文本不处理；粘贴的坐标不访问网络。 */
  const submit = async () => {
    const text = query.trim();
    if (text === '' || searching) return;
    setNotice('');
    const pasted = parseCoordinateText(text);
    if (pasted) {
      onFound(pasted);
      return;
    }
    setSearching(true);
    try {
      const place = await searchPlace(text);
      if (place) onFound(place);
      else setNotice('没有找到该地点，请换个关键词或粘贴“纬度, 经度”。');
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSearching(false);
    }
  };

  return { query, setQuery, searching, notice, setNotice, submit };
}
