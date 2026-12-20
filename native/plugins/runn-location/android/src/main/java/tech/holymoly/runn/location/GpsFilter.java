package tech.holymoly.runn.location;

/** Products bounds and uncertainty gates, not a claim about hardware accuracy. */
final class GpsFilter {
    static final long GAP_MS = 30_000L;
    static final double MAX_ACCURACY = 30;
    private static final double EARTH_M = 6_371_008.8;

    record Point(double lat, double lon, long t, double accuracy, Double altitude, Float verticalAccuracy, boolean isBreak) {
        boolean valid() {
            return Double.isFinite(lat) && Math.abs(lat) <= 90 && Double.isFinite(lon) && Math.abs(lon) <= 180
                && t > 0 && Double.isFinite(accuracy) && accuracy > 0 && accuracy <= MAX_ACCURACY;
        }
        Point withBreak(boolean value) { return new Point(lat, lon, t, accuracy, altitude, verticalAccuracy, value); }
        Point withAltitude(Double value) { return new Point(lat, lon, t, accuracy, value, verticalAccuracy, isBreak); }
    }

    static double distance(Point a, Point b) {
        final double latA = Math.toRadians(a.lat), latB = Math.toRadians(b.lat);
        final double lat = Math.sin((latB-latA)/2);
        final double lon = Math.sin(Math.toRadians(b.lon-a.lon)/2);
        final double h = lat*lat + Math.cos(latA)*Math.cos(latB)*lon*lon;
        return 2*EARTH_M*Math.asin(Math.sqrt(Math.max(0, Math.min(1,h))));
    }

    static Point accept(Point previous, Point candidate, boolean breakBefore, boolean isWalk) {
        if (!candidate.valid()) return null;
        Double z = candidate.altitude;
        if (z == null || !Double.isFinite(z) || z < -12_000 || z > 10_000 ||
            candidate.verticalAccuracy == null || candidate.verticalAccuracy <= 0 ||
            candidate.verticalAccuracy > 18) z = null;
        Point fix = candidate.withAltitude(z);
        if (previous == null) return fix.withBreak(true);
        final long delta = candidate.t - previous.t;
        if (delta <= 0) return null;
        if (breakBefore || delta >= GAP_MS) return fix.withBreak(true);
        final double travelled = distance(previous,candidate);
        final double jitter = Math.min(10, Math.max(3, .35*(previous.accuracy+candidate.accuracy)));
        if (travelled < jitter || travelled*1_000/delta > (isWalk?5:12)) return null;
        return fix.withBreak(false);
    }
}
