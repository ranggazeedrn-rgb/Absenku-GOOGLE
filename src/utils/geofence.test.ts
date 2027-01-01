import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_GEOFENCE_CENTER_LAT,
  DEFAULT_GEOFENCE_CENTER_LNG,
  buildGeofenceCircleGeoJSON,
  calculateDistanceMeters,
  clampGeofenceRadius,
  evaluateGeofence,
  parseDynamicQrPayload,
} from './geofence.js';
import {
  DYNAMIC_QR_WINDOW_SECONDS,
  generateDynamicQrToken,
  verifyDynamicQrToken,
} from '../lib/security.js';

test('calculateDistanceMeters returns 0 for identical coordinates', () => {
  assert.equal(calculateDistanceMeters(-7.3308, 108.2236, -7.3308, 108.2236), 0);
});

test('evaluateGeofence detects inside and outside radius accurately', () => {
  // ~111m per 0.001 degree latitude
  const inside = evaluateGeofence(-7.3308, 108.2236, -7.3312, 108.2236, 100);
  assert.equal(inside.withinRadius, true);
  assert.ok(inside.distanceMeters < 60);

  const outside = evaluateGeofence(-7.3308, 108.2236, -7.3338, 108.2236, 100);
  assert.equal(outside.withinRadius, false);
  assert.ok(outside.distanceMeters > 250);
});

test('parseDynamicQrPayload distinguishes static vs dynamic QR payloads', () => {
  const stat = parseDynamicQrPayload('umb-unit-tipd-01');
  assert.equal(stat.isDynamic, false);
  assert.equal(stat.barcodeCode, 'UMB-UNIT-TIPD-01');

  const dyn = parseDynamicQrPayload('UMB-DYN|UMB-UNIT-TIPD-01|12345|abcdef123456');
  assert.equal(dyn.isDynamic, true);
  assert.equal(dyn.barcodeCode, 'UMB-UNIT-TIPD-01');
  assert.equal(dyn.windowIndex, 12345);
  assert.equal(dyn.signature, 'abcdef123456');
});

test('generateDynamicQrToken and verifyDynamicQrToken validate current window, 15s grace, and reject expired or tampered', () => {
  assert.equal(DYNAMIC_QR_WINDOW_SECONDS, 600);
  const now = 1_760_000_000_000;
  const token = generateDynamicQrToken('UMB-UNIT-TIPD-01', now);

  assert.equal(verifyDynamicQrToken(token.payload, 'UMB-UNIT-TIPD-01', now).valid, true);
  // Grace is time-based: still accepted shortly after the window expires...
  assert.equal(
    verifyDynamicQrToken(token.payload, 'UMB-UNIT-TIPD-01', token.expiresAtMs + 10_000).valid,
    true
  );
  // ...but not a full extra window later.
  const expiredRes = verifyDynamicQrToken(
    token.payload,
    'UMB-UNIT-TIPD-01',
    token.expiresAtMs + 60_000
  );
  assert.equal(expiredRes.valid, false);
  assert.equal(expiredRes.expired, true);

  // Wrong unit -> rejected
  assert.equal(verifyDynamicQrToken(token.payload, 'UMB-UNIT-BAAK-02', now).valid, false);

  // Tampered signature -> rejected
  assert.equal(verifyDynamicQrToken(`${token.payload}x`, 'UMB-UNIT-TIPD-01', now).valid, false);
});

test('buildGeofenceCircleGeoJSON creates a closed geodesic ring around the center', () => {
  const feature = buildGeofenceCircleGeoJSON(
    DEFAULT_GEOFENCE_CENTER_LAT,
    DEFAULT_GEOFENCE_CENTER_LNG,
    250
  );
  const ring = feature.geometry.coordinates[0];
  assert.equal(ring.length, 65);
  assert.deepEqual(ring[0], ring[ring.length - 1]);
  for (const point of ring.slice(0, 4)) {
    const distance = calculateDistanceMeters(
      DEFAULT_GEOFENCE_CENTER_LAT,
      DEFAULT_GEOFENCE_CENTER_LNG,
      point[1],
      point[0]
    );
    assert.ok(distance >= 245 && distance <= 255, `expected ~250m, got ${distance}`);
  }
});

test('clampGeofenceRadius keeps values within backend bounds', () => {
  assert.equal(clampGeofenceRadius(5), 20);
  assert.equal(clampGeofenceRadius(9000), 5000);
  assert.equal(clampGeofenceRadius(250.4), 250);
});
