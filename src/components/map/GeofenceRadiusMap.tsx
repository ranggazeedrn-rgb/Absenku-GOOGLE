import React, { useEffect, useRef, useState } from 'react';
import {
  AttributionControl,
  Map as MapLibreMap,
  Marker as MapLibreMarker,
  NavigationControl,
  setWorkerUrl,
  type GeoJSONSource,
} from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  AlertTriangle,
  Box,
  Info,
  Loader2,
  LocateFixed,
  MapPin,
  RefreshCw,
  RotateCcw,
  Save,
} from 'lucide-react';
import {
  GEOFENCE_RADIUS_MAX_METERS,
  GEOFENCE_RADIUS_MIN_METERS,
  GEOFENCE_RADIUS_PRESETS,
  buildGeofenceCircleGeoJSON,
} from '../../utils/geofence.js';

// MapLibre GL v6 memuat worker lewat URL terpisah; bundler Vite harus
// menerbitkan worker-nya agar tidak jatuh ke URL 404 di build produksi.
setWorkerUrl(workerUrl);

const OPENFREEMAP_LIBERTY_STYLE = 'https://tiles.openfreemap.org/styles/liberty';
const GEOFENCE_SOURCE_ID = 'geofence-circle';
const GEOFENCE_FILL_LAYER_ID = 'geofence-circle-fill';
const GEOFENCE_LINE_LAYER_ID = 'geofence-circle-line';
// Fallback otomatis ke raster gratis bila OpenFreeMap gagal/timeout (> 8 detik).
const MAP_LOAD_TIMEOUT_MS = 8_000;

export type GeofenceMapViewMode = '2d' | '3d';
export type GeofenceMapStyleMode = 'vector' | 'raster';

const RASTER_FALLBACK_STYLE = {
  version: 8 as const,
  sources: {
    'carto-voyager-raster': {
      type: 'raster' as const,
      tiles: [
        'https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png',
        'https://a.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png',
        'https://b.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png',
        'https://c.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png',
      ],
      tileSize: 256,
      maxzoom: 20,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
    },
  },
  layers: [
    {
      id: 'carto-voyager-raster',
      type: 'raster' as const,
      source: 'carto-voyager-raster',
      paint: { 'raster-opacity': 1 },
    },
  ],
};

export interface GeofenceRadiusMapProps {
  radiusInput: string;
  radiusMeters: number;
  radiusError: string;
  centerLat: number;
  centerLng: number;
  savedCenterLat: number;
  savedCenterLng: number;
  recenterSignal: number;
  isDirty: boolean;
  isSaving: boolean;
  onRadiusInputChange: (value: string) => void;
  onRadiusSelect: (value: number) => void;
  onCenterChange: (lat: number, lng: number) => void;
  onResetCenter: () => void;
  onSave: () => void;
}

function roundCoordinate(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function formatNumber(value: number, maximumFractionDigits = 0): string {
  return new Intl.NumberFormat('id-ID', { maximumFractionDigits }).format(value);
}

function formatCoverage(radiusMeters: number): string {
  const diameter = radiusMeters * 2;
  const area = Math.PI * radiusMeters * radiusMeters;
  let areaLabel: string;
  if (area >= 1_000_000) {
    areaLabel = `${formatNumber(area / 1_000_000, 2)} km²`;
  } else if (area >= 10_000) {
    areaLabel = `${formatNumber(area / 10_000, 2)} ha`;
  } else {
    areaLabel = `${formatNumber(area)} m²`;
  }
  return `Estimasi diameter ± ${formatNumber(diameter)} m · cakupan ± ${areaLabel}`;
}

function getCameraForViewMode(viewMode: GeofenceMapViewMode) {
  return viewMode === '3d'
    ? { pitch: 55, bearing: -24 }
    : { pitch: 0, bearing: 0 };
}

function setBuildingLayersForViewMode(map: MapLibreMap, viewMode: GeofenceMapViewMode): void {
  const layers = map.getStyle()?.layers ?? [];
  for (const layer of layers) {
    if (layer.type !== 'fill-extrusion') continue;
    try {
      map.setLayoutProperty(layer.id, 'visibility', viewMode === '3d' ? 'visible' : 'none');
    } catch {
      // Style layers can briefly be unavailable while a map is loading or retrying.
    }
  }
}

function updateCircleSource(
  map: MapLibreMap,
  centerLat: number,
  centerLng: number,
  radiusMeters: number
): void {
  const source = map.getSource(GEOFENCE_SOURCE_ID) as GeoJSONSource | undefined;
  if (!source) return;
  source.setData(buildGeofenceCircleGeoJSON(centerLat, centerLng, radiusMeters));
}

function createMarkerElement(): HTMLDivElement {
  const element = document.createElement('div');
  element.setAttribute('aria-label', 'Titik pusat absensi. Geser pin untuk memindahkan koordinat.');
  element.title = 'Geser pin untuk memindahkan titik pusat absensi';
  element.style.width = '42px';
  element.style.height = '48px';
  element.style.display = 'flex';
  element.style.alignItems = 'center';
  element.style.justifyContent = 'center';
  element.style.cursor = 'grab';
  element.style.filter = 'drop-shadow(0 8px 12px rgba(4, 120, 87, 0.38))';
  element.innerHTML = `
    <svg width="38" height="46" viewBox="0 0 38 46" fill="none" aria-hidden="true">
      <path d="M19 1.5C9.9 1.5 2.5 8.9 2.5 18c0 11.8 14.4 24.4 15 25 .3.3.7.5 1.5.5s1.2-.2 1.5-.5c.6-.6 15-13.2 15-25 0-9.1-7.4-16.5-16.5-16.5Z" fill="#047857" stroke="#ffffff" stroke-width="2.5"/>
      <circle cx="19" cy="18" r="6" fill="#ffffff"/>
      <circle cx="19" cy="18" r="2.4" fill="#047857"/>
    </svg>
  `;
  return element;
}

function fitMapToGeofence(
  map: MapLibreMap,
  centerLat: number,
  centerLng: number,
  radiusMeters: number,
  viewMode: GeofenceMapViewMode,
  duration: number
): void {
  const circle = buildGeofenceCircleGeoJSON(centerLat, centerLng, radiusMeters);
  const ring = circle.geometry.coordinates[0];
  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const [lng, lat] of ring) {
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }
  const bounds: [[number, number], [number, number]] = [
    [minLng, minLat],
    [maxLng, maxLat],
  ];
  const camera = map.cameraForBounds(bounds, { padding: 42, maxZoom: 17.5 });
  if (camera?.center && typeof camera.zoom === 'number') {
    map.easeTo({
      center: camera.center,
      zoom: camera.zoom,
      ...getCameraForViewMode(viewMode),
      duration,
      essential: true,
    });
    return;
  }
  map.easeTo({
    center: [centerLng, centerLat],
    zoom: 16,
    ...getCameraForViewMode(viewMode),
    duration,
    essential: true,
  });
}

export function GeofenceRadiusMap({
  radiusInput,
  radiusMeters,
  radiusError,
  centerLat,
  centerLng,
  savedCenterLat,
  savedCenterLng,
  recenterSignal,
  isDirty,
  isSaving,
  onRadiusInputChange,
  onRadiusSelect,
  onCenterChange,
  onResetCenter,
  onSave,
}: GeofenceRadiusMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markerRef = useRef<MapLibreMarker | null>(null);
  const draggingMarkerRef = useRef(false);
  const [viewMode, setViewMode] = useState<GeofenceMapViewMode>('2d');
  const latestRef = useRef({
    radiusMeters,
    centerLat,
    centerLng,
    viewMode,
  });
  latestRef.current = { radiusMeters, centerLat, centerLng, viewMode };
  const onCenterChangeRef = useRef(onCenterChange);
  onCenterChangeRef.current = onCenterChange;
  const [mapStatus, setMapStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [styleMode, setStyleMode] = useState<GeofenceMapStyleMode>('vector');
  const [tileWarning, setTileWarning] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [retryKey, setRetryKey] = useState(0);
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoError, setGeoError] = useState('');

  const centerDirty =
    Math.abs(centerLat - savedCenterLat) > 0.0000005 ||
    Math.abs(centerLng - savedCenterLng) > 0.0000005;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let disposed = false;
    let map: MapLibreMap | null = null;
    let marker: MapLibreMarker | null = null;
    let loadTimeoutId: number | undefined;
    let fallbackTimeoutId: number | undefined;
    let hasLoaded = false;
    let usingFallback = false;

    setMapStatus('loading');
    setTileWarning(false);
    setErrorMessage('');
    setStyleMode('vector');

    const describeError = (error: unknown): string => {
      if (error instanceof Error && error.message) return error.message;
      if (typeof error === 'string' && error.trim()) return error.trim();
      if (error && typeof error === 'object' && 'message' in error) {
        const message = (error as { message?: unknown }).message;
        if (typeof message === 'string' && message.trim()) return message.trim();
      }
      return 'Kesalahan peta tidak diketahui.';
    };

    const attachOverlay = (instance: MapLibreMap) => {
      instance.addSource(GEOFENCE_SOURCE_ID, {
        type: 'geojson',
        data: buildGeofenceCircleGeoJSON(
          latestRef.current.centerLat,
          latestRef.current.centerLng,
          latestRef.current.radiusMeters
        ),
      });
      instance.addLayer({
        id: GEOFENCE_FILL_LAYER_ID,
        type: 'fill',
        source: GEOFENCE_SOURCE_ID,
        paint: {
          'fill-color': '#047857',
          'fill-opacity': 0.16,
        },
      });
      instance.addLayer({
        id: GEOFENCE_LINE_LAYER_ID,
        type: 'line',
        source: GEOFENCE_SOURCE_ID,
        paint: {
          'line-color': '#047857',
          'line-width': 2.5,
          'line-opacity': 1,
        },
      });

      const markerElement = createMarkerElement();
      marker = new MapLibreMarker({
        element: markerElement,
        draggable: true,
        anchor: 'bottom',
      })
        .setLngLat([latestRef.current.centerLng, latestRef.current.centerLat])
        .addTo(instance);
      markerRef.current = marker;

      marker.on('dragstart', () => {
        draggingMarkerRef.current = true;
        markerElement.style.cursor = 'grabbing';
      });
      marker.on('drag', () => {
        if (!marker) return;
        const position = marker.getLngLat();
        const nextLat = roundCoordinate(position.lat);
        const nextLng = roundCoordinate(position.lng);
        updateCircleSource(instance, nextLat, nextLng, latestRef.current.radiusMeters);
        onCenterChangeRef.current(nextLat, nextLng);
      });
      marker.on('dragend', () => {
        draggingMarkerRef.current = false;
        markerElement.style.cursor = 'grab';
        if (!marker) return;
        const position = marker.getLngLat();
        const nextLat = roundCoordinate(position.lat);
        const nextLng = roundCoordinate(position.lng);
        updateCircleSource(instance, nextLat, nextLng, latestRef.current.radiusMeters);
        onCenterChangeRef.current(nextLat, nextLng);
      });

      setBuildingLayersForViewMode(instance, latestRef.current.viewMode);
      instance.resize();
      fitMapToGeofence(
        instance,
        latestRef.current.centerLat,
        latestRef.current.centerLng,
        latestRef.current.radiusMeters,
        latestRef.current.viewMode,
        0
      );
      window.requestAnimationFrame(() => {
        if (!disposed) {
          instance.resize();
        }
      });
      setMapStatus('ready');
    };

    const destroyCurrentMap = () => {
      if (loadTimeoutId) {
        window.clearTimeout(loadTimeoutId);
        loadTimeoutId = undefined;
      }
      if (fallbackTimeoutId) {
        window.clearTimeout(fallbackTimeoutId);
        fallbackTimeoutId = undefined;
      }
      marker?.remove();
      marker = null;
      markerRef.current = null;
      draggingMarkerRef.current = false;
      map?.remove();
      map = null;
      mapRef.current = null;
    };

    const initializeRasterFallback = (reason: string) => {
      if (disposed || usingFallback) return;
      usingFallback = true;
      destroyCurrentMap();
      hasLoaded = false;
      setStyleMode('raster');
      setTileWarning(false);
      setMapStatus('loading');
      setViewMode('2d');
      try {
        map = new MapLibreMap({
          container,
          style: RASTER_FALLBACK_STYLE,
          center: [latestRef.current.centerLng, latestRef.current.centerLat],
          zoom: 16.2,
          minZoom: 3,
          maxZoom: 20,
          attributionControl: false,
          cooperativeGestures: true,
        });
        mapRef.current = map;

        map.addControl(new NavigationControl({ showCompass: true }), 'top-left');
        map.addControl(new AttributionControl({ compact: true }), 'bottom-right');

        fallbackTimeoutId = window.setTimeout(() => {
          if (disposed || hasLoaded) return;
          setErrorMessage(`Raster fallback gagal dimuat (penyebab: ${reason}).`);
          setMapStatus('error');
        }, MAP_LOAD_TIMEOUT_MS);

        map.on('load', () => {
          if (disposed || !map) return;
          hasLoaded = true;
          if (fallbackTimeoutId) {
            window.clearTimeout(fallbackTimeoutId);
            fallbackTimeoutId = undefined;
          }
          attachOverlay(map);
        });

        map.on('error', (event) => {
          if (disposed) return;
          const message = describeError(event?.error);
          if (!hasLoaded) {
            setErrorMessage(message);
            setMapStatus('error');
            return;
          }
          // Setelah map siap, error tile/glyph/sprite individual bersifat sementara.
          setTileWarning(true);
        });
      } catch (error) {
        if (!disposed) {
          setErrorMessage(describeError(error));
          setMapStatus('error');
        }
      }
    };

    const initializeVectorMap = () => {
      try {
        map = new MapLibreMap({
          container,
          style: OPENFREEMAP_LIBERTY_STYLE,
          center: [latestRef.current.centerLng, latestRef.current.centerLat],
          zoom: 16.2,
          minZoom: 4,
          maxZoom: 20,
          maxPitch: 70,
          attributionControl: false,
          cooperativeGestures: true,
          ...getCameraForViewMode(latestRef.current.viewMode),
        });
        mapRef.current = map;

        map.addControl(new NavigationControl({ showCompass: true }), 'top-left');
        map.addControl(new AttributionControl({ compact: true }), 'bottom-right');

        loadTimeoutId = window.setTimeout(() => {
          if (disposed || hasLoaded) return;
          // OpenFreeMap lambat/tidak terjangkau: otomatis fallback ke raster gratis.
          initializeRasterFallback('timeout lebih dari 8 detik');
        }, MAP_LOAD_TIMEOUT_MS);

        map.on('load', () => {
          if (disposed || !map) return;
          hasLoaded = true;
          if (loadTimeoutId) {
            window.clearTimeout(loadTimeoutId);
            loadTimeoutId = undefined;
          }
          attachOverlay(map);
        });

        map.on('error', (event) => {
          if (disposed) return;
          if (!hasLoaded && !usingFallback) {
            // Style utama benar-benar gagal dimuat: langsung fallback, bukan fatal.
            initializeRasterFallback(describeError(event?.error));
            return;
          }
          // Setelah map siap, error tile/glyph/sprite individual tidak pernah fatal.
          setTileWarning(true);
        });
      } catch (error) {
        if (!disposed) {
          setErrorMessage(describeError(error));
          setMapStatus('error');
        }
      }
    };

    initializeVectorMap();

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            if (!disposed) {
              mapRef.current?.resize();
            }
          })
        : null;
    resizeObserver?.observe(container);

    return () => {
      disposed = true;
      resizeObserver?.disconnect();
      if (loadTimeoutId) window.clearTimeout(loadTimeoutId);
      if (fallbackTimeoutId) window.clearTimeout(fallbackTimeoutId);
      marker?.remove();
      markerRef.current = null;
      map?.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retryKey]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || mapStatus !== 'ready') return;
    updateCircleSource(map, centerLat, centerLng, radiusMeters);
    if (!draggingMarkerRef.current && markerRef.current) {
      const current = markerRef.current.getLngLat();
      if (
        Math.abs(current.lat - centerLat) > 0.0000001 ||
        Math.abs(current.lng - centerLng) > 0.0000001
      ) {
        markerRef.current.setLngLat([centerLng, centerLat]);
      }
    }
  }, [centerLat, centerLng, radiusMeters, mapStatus]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    setBuildingLayersForViewMode(map, viewMode);
    if (mapStatus !== 'ready') return;
    map.easeTo({
      ...getCameraForViewMode(viewMode),
      duration: 600,
      essential: true,
    });
  }, [viewMode, mapStatus]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || mapStatus !== 'ready') return;
    fitMapToGeofence(map, centerLat, centerLng, radiusMeters, viewMode, 450);
    // Only recenter when explicitly requested (reset button or settings reload).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recenterSignal]);

  const handleUseMyLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoError('Browser ini tidak mendukung Geolocation API.');
      return;
    }
    setGeoLoading(true);
    setGeoError('');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const nextLat = roundCoordinate(position.coords.latitude);
        const nextLng = roundCoordinate(position.coords.longitude);
        onCenterChange(nextLat, nextLng);
        setGeoLoading(false);
        const map = mapRef.current;
        if (map) {
          map.easeTo({
            center: [nextLng, nextLat],
            zoom: Math.max(map.getZoom(), 16.5),
            duration: 650,
            essential: true,
          });
        }
      },
      (error) => {
        setGeoLoading(false);
        if (error.code === error.PERMISSION_DENIED) {
          setGeoError('Izin lokasi ditolak. Aktifkan izin lokasi browser lalu coba lagi.');
        } else if (error.code === error.POSITION_UNAVAILABLE) {
          setGeoError('Lokasi saat ini tidak tersedia. Pastikan GPS / layanan lokasi aktif.');
        } else {
          setGeoError('Waktu pencarian lokasi habis. Coba lagi di area sinyal yang lebih baik.');
        }
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 0 }
    );
  };

  const handleRetryMap = () => {
    setRetryKey((value) => value + 1);
  };

  const loading = mapStatus === 'loading';
  const failed = mapStatus === 'error';

  return (
    <div className="space-y-3">
      <div className="relative isolate h-[340px] sm:h-[420px] w-full overflow-hidden rounded-2xl border border-brand-200/80 bg-slate-100 shadow-xs overscroll-contain">
        <div
          ref={containerRef}
          className="geofence-map relative z-0 h-[340px] sm:h-[420px] w-full"
          aria-label="Peta interaktif cakupan radius absensi kampus"
        />

        <div
          role="group"
          aria-label="Mode tampilan peta"
          className="absolute top-3 right-3 z-20 inline-flex items-center gap-1 rounded-xl border border-white/80 bg-white/85 p-1 shadow-sm backdrop-blur-md"
        >
          <button
            type="button"
            aria-pressed={viewMode === '2d'}
            onClick={() => setViewMode('2d')}
            className={`min-h-[38px] px-3 rounded-lg text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${
              viewMode === '2d'
                ? 'bg-[#047857] text-white shadow-xs'
                : 'text-slate-600 hover:bg-white hover:text-slate-900'
            }`}
          >
            2D
          </button>
          <button
            type="button"
            aria-pressed={viewMode === '3d'}
            disabled={styleMode === 'raster'}
            title={
              styleMode === 'raster'
                ? '3D tidak tersedia pada mode fallback'
                : 'Tampilan 3D dengan bangunan extrusion'
            }
            onClick={() => {
              if (styleMode !== 'raster') setViewMode('3d');
            }}
            className={`min-h-[38px] px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${
              styleMode === 'raster'
                ? 'text-slate-400 cursor-not-allowed'
                : viewMode === '3d'
                  ? 'bg-[#047857] text-white shadow-xs'
                  : 'text-slate-600 hover:bg-white hover:text-slate-900'
            }`}
          >
            <Box className="w-3.5 h-3.5" aria-hidden="true" />
            3D
          </button>
        </div>

        {!failed && (
          <div className="pointer-events-none absolute left-3 bottom-3 z-10 rounded-xl border border-white/80 bg-white/85 px-3 py-2 shadow-sm backdrop-blur-md">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#047857]">
              <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
              Pusat Absensi
            </div>
            <p className="mt-0.5 font-mono text-[10px] leading-relaxed text-slate-700 tabular-nums">
              {centerLat.toFixed(6)}, {centerLng.toFixed(6)}
            </p>
            <p className="font-mono text-[10px] text-slate-500 tabular-nums">
              Radius {formatNumber(radiusMeters)} m
            </p>
          </div>
        )}

        {loading && (
          <div
            role="status"
            aria-live="polite"
            className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-2 bg-white/75 px-5 text-center backdrop-blur-sm"
          >
            <Loader2 className="w-6 h-6 animate-spin text-[#047857]" aria-hidden="true" />
            <p className="text-xs font-bold text-slate-800">
              {styleMode === 'raster' ? 'Memuat peta raster fallback...' : 'Memuat peta vektor...'}
            </p>
            <p className="text-[11px] text-slate-500">
              {styleMode === 'raster'
                ? 'Menyiapkan tile CartoVoyager (OpenStreetMap/CARTO).'
                : 'Menyiapkan tile OpenFreeMap Liberty dan bangunan 3D. Fallback raster otomatis aktif bila koneksi lambat (> 8 detik).'}
            </p>
          </div>
        )}

        {failed && (
          <div
            role="alert"
            className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-brand-50 via-white to-emerald-50 px-6 text-center"
          >
            <div className="w-11 h-11 rounded-2xl bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center">
              <AlertTriangle className="w-5 h-5" aria-hidden="true" />
            </div>
            <p className="text-sm font-bold text-slate-900">Peta gagal dimuat</p>
            <p className="max-w-sm text-xs leading-relaxed text-slate-500">
              Peta vektor OpenFreeMap dan raster fallback (CartoVoyager/OpenStreetMap) sama-sama
              tidak dapat dijangkau. Periksa koneksi internet lalu muat ulang peta. Pengaturan
              radius dan koordinat tetap dapat disimpan.
            </p>
            {errorMessage && (
              <p className="max-w-sm font-mono text-[10px] leading-relaxed text-slate-400 break-words">
                Detail teknis: {errorMessage}
              </p>
            )}
            <button
              type="button"
              onClick={handleRetryMap}
              className="mt-1 min-h-[42px] px-4 rounded-xl bg-[#047857] hover:bg-brand-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              Coba Lagi
            </button>
          </div>
        )}
      </div>

      {styleMode === 'raster' && mapStatus === 'ready' && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-[11px] text-sky-800"
        >
          <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
          <span className="flex-1">
            OpenFreeMap tidak dapat dijangkau sehingga otomatis beralih ke mode raster fallback
            (CartoVoyager / OpenStreetMap). Peta 2D, lingkaran radius, dan pin geser tetap berfungsi
            penuh; 3D tidak tersedia pada mode fallback.
          </span>
        </div>
      )}

      {tileWarning && mapStatus === 'ready' && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800"
        >
          <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
          <span className="flex-1">
            Sebagian tile peta gagal dimuat. Anda tetap dapat mengatur radius dan titik pusat.
          </span>
          <button
            type="button"
            onClick={handleRetryMap}
            className="font-bold underline underline-offset-2"
          >
            Muat ulang
          </button>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <label htmlFor="set-radius" className="block text-xs font-semibold text-slate-700">
              Radius Absensi (meter)
            </label>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Sinkron dengan slider, preset, dan lingkaran geofence di peta.
            </p>
          </div>
          <span className="shrink-0 rounded-full border border-brand-200 bg-brand-50 px-2.5 py-1 text-[10px] font-bold text-[#047857] tabular-nums">
            {GEOFENCE_RADIUS_MIN_METERS}–{GEOFENCE_RADIUS_MAX_METERS} m
          </span>
        </div>

        <div className="flex items-center gap-3">
          <input
            id="set-radius"
            type="number"
            min={GEOFENCE_RADIUS_MIN_METERS}
            max={GEOFENCE_RADIUS_MAX_METERS}
            step={1}
            required
            inputMode="numeric"
            value={radiusInput}
            onChange={(event) => onRadiusInputChange(event.target.value)}
            aria-describedby="set-radius-help"
            aria-invalid={Boolean(radiusError)}
            className="w-[112px] min-h-[48px] px-3 rounded-xl border border-slate-200 bg-white text-sm font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-[#047857]"
          />
          <div className="flex-1 min-w-0">
            <input
              type="range"
              min={GEOFENCE_RADIUS_MIN_METERS}
              max={GEOFENCE_RADIUS_MAX_METERS}
              step={1}
              value={radiusMeters}
              onChange={(event) => onRadiusSelect(Number(event.target.value))}
              aria-label="Slider radius absensi"
              className="w-full h-2 cursor-pointer accent-[#047857]"
            />
            <div className="flex justify-between text-[10px] text-slate-400 tabular-nums mt-0.5">
              <span>{GEOFENCE_RADIUS_MIN_METERS} m</span>
              <span>{GEOFENCE_RADIUS_MAX_METERS} m</span>
            </div>
          </div>
        </div>

        {radiusError && (
          <p role="alert" className="text-xs text-rose-600">
            {radiusError}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Preset radius cepat">
          {GEOFENCE_RADIUS_PRESETS.map((preset) => {
            const active = radiusMeters === preset;
            return (
              <button
                key={preset}
                type="button"
                aria-pressed={active}
                onClick={() => onRadiusSelect(preset)}
                className={`min-h-[38px] px-3 rounded-xl border text-xs font-bold tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${
                  active
                    ? 'border-[#047857] bg-[#047857] text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-brand-300 hover:text-[#047857]'
                }`}
              >
                {preset}m
              </button>
            );
          })}
        </div>

        <p id="set-radius-help" className="text-[11px] text-slate-600">
          {formatCoverage(radiusMeters)}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-xl border border-slate-200/80 bg-white px-3 py-2">
          <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            Latitude
          </span>
          <span className="font-mono text-xs font-bold text-slate-800 tabular-nums">
            {centerLat.toFixed(6)}
          </span>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white px-3 py-2">
          <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            Longitude
          </span>
          <span className="font-mono text-xs font-bold text-slate-800 tabular-nums">
            {centerLng.toFixed(6)}
          </span>
        </div>
      </div>

      {geoError && (
        <p role="alert" className="text-xs text-rose-600">
          {geoError}
        </p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <button
          type="button"
          onClick={handleUseMyLocation}
          disabled={geoLoading}
          className="min-h-[46px] px-3.5 rounded-xl border border-brand-200 bg-white hover:bg-brand-50 text-[#047857] text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
        >
          {geoLoading ? (
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          ) : (
            <LocateFixed className="w-4 h-4" aria-hidden="true" />
          )}
          <span>{geoLoading ? 'Mencari Lokasi...' : 'Gunakan Lokasi Saya'}</span>
        </button>
        <button
          type="button"
          onClick={onResetCenter}
          disabled={!centerDirty}
          className="min-h-[46px] px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
        >
          <RotateCcw className="w-4 h-4" aria-hidden="true" />
          <span>Reset ke Koordinat Tersimpan</span>
        </button>
        <button
          type="button"
          onClick={onSave}
          disabled={!isDirty || isSaving || Boolean(radiusError)}
          className="min-h-[46px] px-4 rounded-xl bg-[#047857] hover:bg-brand-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
        >
          {isSaving ? (
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          ) : (
            <Save className="w-4 h-4" aria-hidden="true" />
          )}
          <span>{isSaving ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
        </button>
      </div>

      <p className="text-[11px] text-slate-500 leading-relaxed">
        Gunakan dua jari untuk menggeser atau pinch-zoom peta di HP agar tidak bentrok dengan
        scroll halaman. Geser pin emerald untuk memindahkan titik pusat absensi.
      </p>
    </div>
  );
}
