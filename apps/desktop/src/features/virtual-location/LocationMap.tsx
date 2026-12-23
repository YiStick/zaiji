/** @file 虚拟定位的地图组件：Leaflet 加载 OpenStreetMap 瓦片，点击或拖动图钉得到 WGS84 坐标。 */
import { control, divIcon, map as createMap, marker, tileLayer } from 'leaflet';
import type { Map as LeafletMap, Marker } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef, useState } from 'react';
import './location-map.css';

/** 瓦片地址与署名；署名由 Leaflet 控件显示，符合 OpenStreetMap 使用要求。 */
const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_ATTRIBUTION = '© OpenStreetMap';
/** 尚未选点时地图的初始中心（上海）与缩放级别。 */
const INITIAL_VIEW = { lat: 31.2304, lng: 121.4737, zoom: 12 };
/** “居中”时至少放大到的级别，保证能看清街道。 */
const CENTER_ZOOM = 16;

/** 地图上的选点，没有选择时为空。 */
interface MapPosition {
  readonly lat: number;
  readonly lng: number;
}

/** 地图输入：当前位置、居中触发计数和选点回调。 */
interface LocationMapProps {
  /** 当前选中的位置；外部修改（输入框、搜索、预设）后图钉随之移动。 */
  readonly position: MapPosition | null;
  /** 每次递增一次，地图就居中到当前位置。 */
  readonly centerToken: number;
  /** 用户点击地图或拖动图钉后的新位置，经度已归一到 ±180。 */
  readonly onPick: (lat: number, lng: number) => void;
}

/** 图钉图标用 CSS 绘制，不依赖打包后的图片路径。 */
const pinIcon = divIcon({
  className: 'location-pin',
  html: '<span></span>',
  iconSize: [28, 36],
  iconAnchor: [14, 36],
});

/** 渲染可点击的地图。@param props 位置、居中计数与回调。@returns 地图容器。 */
export function LocationMap({ position, centerToken, onPick }: LocationMapProps) {
  const host = useRef<HTMLDivElement>(null);
  /** 地图与图钉实例只在本组件内创建，卸载时销毁。 */
  const mapRef = useRef<LeafletMap | null>(null);
  const pinRef = useRef<Marker | null>(null);
  /** pickRef 始终指向最新回调，避免地图事件持有过期闭包。 */
  const pickRef = useRef(onPick);
  /** initial 只在创建地图时使用一次。 */
  const [initial] = useState(position);

  useEffect(() => {
    pickRef.current = onPick;
  }, [onPick]);

  useEffect(() => {
    if (!host.current) return;
    const view = initial ?? INITIAL_VIEW;
    const instance = createMap(host.current, { zoomControl: false }).setView(
      [view.lat, view.lng],
      INITIAL_VIEW.zoom,
    );
    // 缩放按钮放在左下，避开左上的搜索条和右侧的应用面板。
    control.zoom({ position: 'bottomleft' }).addTo(instance);
    tileLayer(TILE_URL, { attribution: TILE_ATTRIBUTION, maxZoom: 19 }).addTo(instance);
    instance.on('click', (event) => {
      const point = event.latlng.wrap();
      pickRef.current(point.lat, point.lng);
    });
    mapRef.current = instance;
    // 容器尺寸随窗口变化时重算，避免出现灰块。
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => instance.invalidateSize());
    observer?.observe(host.current);
    return () => {
      observer?.disconnect();
      instance.remove();
      mapRef.current = null;
      pinRef.current = null;
    };
  }, [initial]);

  useEffect(() => {
    const instance = mapRef.current;
    if (!instance) return;
    if (!position) {
      pinRef.current?.remove();
      pinRef.current = null;
      return;
    }
    const latLng: [number, number] = [position.lat, position.lng];
    if (pinRef.current) {
      pinRef.current.setLatLng(latLng);
      return;
    }
    const pin = marker(latLng, { icon: pinIcon, draggable: true }).addTo(instance);
    pin.on('dragend', () => {
      const point = pin.getLatLng().wrap();
      pickRef.current(point.lat, point.lng);
    });
    pinRef.current = pin;
  }, [position]);

  useEffect(() => {
    if (centerToken === 0 || !position || !mapRef.current) return;
    mapRef.current.setView(
      [position.lat, position.lng],
      Math.max(mapRef.current.getZoom(), CENTER_ZOOM),
    );
    // 只响应居中计数；位置变化由图钉效果处理。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [centerToken]);

  return <div className="location-map" ref={host} role="application" aria-label="选点地图" />;
}
