const EARTH_RADIUS_METERS = 6_371_000;
export const BASE_GEOFENCE_RADIUS_METERS = 25;
export const INDOOR_DRIFT_RADIUS_METERS = 40;
export const GPS_DRIFT_ACCURACY_THRESHOLD_METERS = 15;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/**
 * Computes great-circle distance in meters between two WGS84 coordinates
 * using the Haversine formula.
 */
export function calculateHaversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);

  const phi1 = toRadians(lat1);
  const phi2 = toRadians(lat2);

  const sinHalfLat = Math.sin(dLat / 2);
  const sinHalfLng = Math.sin(dLng / 2);

  const a =
    sinHalfLat * sinHalfLat +
    Math.cos(phi1) * Math.cos(phi2) * sinHalfLng * sinHalfLng;

  const clampedA = Math.min(1, Math.max(0, a));
  const c = 2 * Math.asin(Math.sqrt(clampedA));
  return EARTH_RADIUS_METERS * c;
}

export interface GeofenceCheckInput {
  teacherLat: number;
  teacherLng: number;
  studentLat: number;
  studentLng: number;
  gpsAccuracy: number;
}

export interface GeofenceCheckResult {
  allowed: boolean;
  distanceMeters: number;
  maxAllowedMeters: number;
}

/**
 * Verifies that a student is within 25 meters of the teacher's live session
 * coordinates, allowing up to 40 meters only when browser GPS accuracy > 15m.
 */
export function isWithinGeofence({
  teacherLat,
  teacherLng,
  studentLat,
  studentLng,
  gpsAccuracy,
}: GeofenceCheckInput): GeofenceCheckResult {
  const distanceMeters = calculateHaversineDistanceMeters(
    teacherLat,
    teacherLng,
    studentLat,
    studentLng
  );

  const maxAllowedMeters =
    gpsAccuracy > GPS_DRIFT_ACCURACY_THRESHOLD_METERS
      ? INDOOR_DRIFT_RADIUS_METERS
      : BASE_GEOFENCE_RADIUS_METERS;

  return {
    allowed: distanceMeters <= maxAllowedMeters,
    distanceMeters,
    maxAllowedMeters,
  };
}
