const DEFAULT_ATTENDANCE_RADIUS_METERS = 100;

export function normalizeAttendanceRadiusMeters(value: unknown): number {
  const radiusMeters = Number(value);
  return Number.isFinite(radiusMeters) && radiusMeters > 0
    ? radiusMeters
    : DEFAULT_ATTENDANCE_RADIUS_METERS;
}

export function getSchoolRadiusMeters(school: { attendanceRadiusMeters?: number | null } | null | undefined): number {
  return school ? normalizeAttendanceRadiusMeters(school.attendanceRadiusMeters) : DEFAULT_ATTENDANCE_RADIUS_METERS;
}

export function isWithinAttendanceRadius(distanceMeters: number, radiusValue: unknown): boolean {
  return Number.isFinite(distanceMeters) && distanceMeters <= normalizeAttendanceRadiusMeters(radiusValue);
}
