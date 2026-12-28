const EARTH_RADIUS_METERS = 6_371_000;

export const GEOFENCE_RADIUS_MIN_METERS = 20;
export const GEOFENCE_RADIUS_MAX_METERS = 5000;
export const GEOFENCE_RADIUS_PRESETS = [50, 100, 250, 500, 1000] as const;
// Kampus Universitas Mayasari Bakti, Jl. Tamansari No. 210, Kota Tasikmalaya.
export const DEFAULT_GEOFENCE_CENTER_LAT = -7.3308;
export const DEFAULT_GEOFENCE_CENTER_LNG = 108.2236;

export function clampGeofenceRadius(value: number): number {
  if (!Number.isFinite(value)) return GEOFENCE_RADIUS_MIN_METERS;
  return Math.min(
    GEOFENCE_RADIUS_MAX_METERS,
    Math.max(GEOFENCE_RADIUS_MIN_METERS, Math.round(value))
  );
}

export interface GeofenceCircleFeature {
  type: 'Feature';
  properties: { radiusMeters: number };
  geometry: {
    type: 'Polygon';
    coordinates: number[][][];
  };
}

export function buildGeofenceCircleGeoJSON(
  centerLat: number,
  centerLng: number,
  radiusMeters: number,
  steps = 64
): GeofenceCircleFeature {
  const safeLat = Number.isFinite(centerLat) ? centerLat : DEFAULT_GEOFENCE_CENTER_LAT;
  const safeLng = Number.isFinite(centerLng) ? centerLng : DEFAULT_GEOFENCE_CENTER_LNG;
  const safeRadius = Math.max(1, Number.isFinite(radiusMeters) ? radiusMeters : 100);
  const safeSteps = Math.max(16, Math.min(180, Math.round(steps)));
  const angularDistance = safeRadius / EARTH_RADIUS_METERS;
  const latRad = (safeLat * Math.PI) / 180;
  const lngRad = (safeLng * Math.PI) / 180;
  const ring: number[][] = [];

  for (let i = 0; i <= safeSteps; i += 1) {
    const bearing = (i / safeSteps) * Math.PI * 2;
    const nextLat = Math.asin(
      Math.sin(latRad) * Math.cos(angularDistance) +
        Math.cos(latRad) * Math.sin(angularDistance) * Math.cos(bearing)
    );
    const nextLng =
      lngRad +
      Math.atan2(
        Math.sin(bearing) * Math.sin(angularDistance) * Math.cos(latRad),
        Math.cos(angularDistance) - Math.sin(latRad) * Math.sin(nextLat)
      );
    ring.push([(nextLng * 180) / Math.PI, (nextLat * 180) / Math.PI]);
  }
  ring[ring.length - 1] = [...ring[0]];

  return {
    type: 'Feature',
    properties: { radiusMeters: safeRadius },
    geometry: {
      type: 'Polygon',
      coordinates: [ring],
    },
  };
}

export function calculateDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_METERS * c);
}

export interface GeofenceCheckResult {
  withinRadius: boolean;
  distanceMeters: number;
  radiusMeters: number;
}

export function evaluateGeofence(
  userLat: number,
  userLng: number,
  targetLat: number,
  targetLng: number,
  radiusMeters: number
): GeofenceCheckResult {
  if (!Number.isFinite(radiusMeters) || radiusMeters <= 0) {
    throw new RangeError('Radius geofence harus berupa angka positif.');
  }
  const safeRadius = Math.max(10, Math.round(radiusMeters));
  const distanceMeters = calculateDistanceMeters(userLat, userLng, targetLat, targetLng);
  return {
    withinRadius: distanceMeters <= safeRadius,
    distanceMeters,
    radiusMeters: safeRadius,
  };
}

export interface ParsedQrPayload {
  isDynamic: boolean;
  barcodeCode: string;
  windowIndex?: number;
  signature?: string;
}

/**
 * Parses either a static unit barcode (e.g., "UMB-UNIT-TIPD-01")
 * or a dynamic rotating kiosk QR payload ("UMB-DYN|UMB-UNIT-TIPD-01|39481234|a1b2c3d4e5f6").
 */
export function parseDynamicQrPayload(raw: string): ParsedQrPayload {
  const trimmed = raw.trim();
  if (!trimmed.toUpperCase().startsWith('UMB-DYN|')) {
    return {
      isDynamic: false,
      barcodeCode: trimmed.toUpperCase(),
    };
  }

  const parts = trimmed.split('|');
  if (parts.length !== 4) {
    return {
      isDynamic: false,
      barcodeCode: trimmed.toUpperCase(),
    };
  }

  const [, code, winStr, sig] = parts;
  const windowIndex = Number.parseInt(winStr, 10);
  if (!code || !Number.isFinite(windowIndex) || !sig || sig.length < 8) {
    return {
      isDynamic: false,
      barcodeCode: trimmed.toUpperCase(),
    };
  }

  return {
    isDynamic: true,
    barcodeCode: code.trim().toUpperCase(),
    windowIndex,
    signature: sig.trim().toLowerCase(),
  };
}
