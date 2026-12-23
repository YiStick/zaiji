/** @file 验证虚拟定位地图组件 Leaflet 初始化、选点、图钉拖拽、居中缩放与 ResizeObserver 清理。 */
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const leafletMocks = vi.hoisted(() => {
  /** clickHandler 与 dragHandler 保存最近一次注册的地图和图钉事件回调。 */
  let clickHandler:
    ((event: { latlng: { wrap: () => { lat: number; lng: number } } }) => void) | null = null;
  let dragHandler: (() => void) | null = null;
  const mapInstance = {
    setView: vi.fn(),
    on: vi.fn(
      (
        event: string,
        handler: (payload: { latlng: { wrap: () => { lat: number; lng: number } } }) => void,
      ) => {
        if (event === 'click') clickHandler = handler;
      },
    ),
    invalidateSize: vi.fn(),
    remove: vi.fn(),
    getZoom: vi.fn(() => 12),
  };
  mapInstance.setView.mockReturnValue(mapInstance);
  const markerInstance = {
    addTo: vi.fn(),
    setLatLng: vi.fn(),
    remove: vi.fn(),
    on: vi.fn((event: string, handler: () => void) => {
      if (event === 'dragend') dragHandler = handler;
    }),
    getLatLng: vi.fn(() => ({ wrap: () => ({ lat: 30.25, lng: 120.15 }) })),
  };
  markerInstance.addTo.mockReturnValue(markerInstance);
  const zoomControl = { addTo: vi.fn() };
  const layer = { addTo: vi.fn() };
  return {
    mapInstance,
    markerInstance,
    zoomControl,
    layer,
    divIcon: vi.fn(() => ({ icon: 'pin' })),
    createMap: vi.fn(() => mapInstance),
    marker: vi.fn(() => markerInstance),
    tileLayer: vi.fn(() => layer),
    zoom: vi.fn(() => zoomControl),
    fireClick: (lat: number, lng: number) =>
      clickHandler?.({ latlng: { wrap: () => ({ lat, lng }) } }),
    fireDragEnd: () => dragHandler?.(),
    reset: () => {
      clickHandler = null;
      dragHandler = null;
      vi.clearAllMocks();
      mapInstance.setView.mockReturnValue(mapInstance);
      mapInstance.getZoom.mockReturnValue(12);
      markerInstance.addTo.mockReturnValue(markerInstance);
    },
  };
});

vi.mock('leaflet', () => ({
  control: { zoom: leafletMocks.zoom },
  divIcon: leafletMocks.divIcon,
  map: leafletMocks.createMap,
  marker: leafletMocks.marker,
  tileLayer: leafletMocks.tileLayer,
}));

import { LocationMap } from '../../src/features/virtual-location/LocationMap';

afterEach(() => {
  leafletMocks.reset();
  vi.unstubAllGlobals();
});

describe('LocationMap 地图组件', () => {
  it('完成初始化、点击选点、图钉创建/移动/拖拽、居中缩放与卸载销毁', () => {
    const resizeCallbacks: Array<() => void> = [];
    const disconnect = vi.fn();
    class MockResizeObserver {
      constructor(callback: () => void) {
        resizeCallbacks.push(callback);
      }
      observe(): void {}
      disconnect(): void {
        disconnect();
      }
    }
    vi.stubGlobal('ResizeObserver', MockResizeObserver);

    const onPick = vi.fn();
    const { rerender, unmount } = render(
      <LocationMap position={null} centerToken={0} onPick={onPick} />,
    );
    expect(screen.getByRole('application', { name: '选点地图' })).toBeTruthy();
    expect(leafletMocks.createMap).toHaveBeenCalledTimes(1);
    expect(leafletMocks.zoom).toHaveBeenCalledWith({ position: 'bottomleft' });

    resizeCallbacks.forEach((cb) => cb());
    expect(leafletMocks.mapInstance.invalidateSize).toHaveBeenCalledTimes(1);

    leafletMocks.fireClick(31.23, 121.47);
    expect(onPick).toHaveBeenCalledWith(31.23, 121.47);

    rerender(
      <LocationMap position={{ lat: 31.23, lng: 121.47 }} centerToken={0} onPick={onPick} />,
    );
    expect(leafletMocks.marker).toHaveBeenCalledTimes(1);
    leafletMocks.fireDragEnd();
    expect(onPick).toHaveBeenLastCalledWith(30.25, 120.15);

    rerender(<LocationMap position={{ lat: 39.9, lng: 116.4 }} centerToken={1} onPick={onPick} />);
    expect(leafletMocks.markerInstance.setLatLng).toHaveBeenCalledWith([39.9, 116.4]);
    expect(leafletMocks.mapInstance.setView).toHaveBeenLastCalledWith([39.9, 116.4], 16);

    rerender(<LocationMap position={null} centerToken={1} onPick={onPick} />);
    expect(leafletMocks.markerInstance.remove).toHaveBeenCalledTimes(1);

    unmount();
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(leafletMocks.mapInstance.remove).toHaveBeenCalledTimes(1);
  });
});
