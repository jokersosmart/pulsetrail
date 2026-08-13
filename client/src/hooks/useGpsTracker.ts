import { useCallback, useEffect, useRef, useState } from "react";

export type TrailPoint = {
  lat: number;
  lng: number;
  recordedAt: number;
};

export type TrackingStatus = "idle" | "tracking" | "paused" | "stopped";

export type TrackingSnapshot = {
  sessionKey: string;
  startedAt: number;
  endedAt: number;
  points: TrailPoint[];
  distanceMeters: number;
  durationSeconds: number;
  avgSpeedKmh: number;
  maxSpeedKmh: number;
};

function calculateDistanceMeters(a: TrailPoint, b: TrailPoint) {
  const radius = 6_371_000;
  const toRadians = (value: number) => (value * Math.PI) / 180;
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const latA = toRadians(a.lat);
  const latB = toRadians(b.lat);
  const haversine =
    Math.sin(dLat / 2) ** 2 + Math.cos(latA) * Math.cos(latB) * Math.sin(dLng / 2) ** 2;
  return radius * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

function createSessionKey() {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function useGpsTracker() {
  const [status, setStatus] = useState<TrackingStatus>("idle");
  const [points, setPoints] = useState<TrailPoint[]>([]);
  const [distanceMeters, setDistanceMeters] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [currentSpeedKmh, setCurrentSpeedKmh] = useState(0);
  const [maxSpeedKmh, setMaxSpeedKmh] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const watchIdRef = useRef<number | null>(null);
  const timerIdRef = useRef<number | null>(null);
  const startedAtRef = useRef<number | null>(null);
  const activeSegmentStartedRef = useRef<number | null>(null);
  const elapsedBaseRef = useRef(0);
  const pointsRef = useRef<TrailPoint[]>([]);
  const distanceRef = useRef(0);
  const maxSpeedRef = useRef(0);
  const sessionKeyRef = useRef("");

  const stopWatch = useCallback(() => {
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (timerIdRef.current !== null) {
      window.clearInterval(timerIdRef.current);
      timerIdRef.current = null;
    }
  }, []);

  const updateElapsed = useCallback(() => {
    if (!activeSegmentStartedRef.current) return;
    const seconds = Math.floor((Date.now() - activeSegmentStartedRef.current) / 1_000);
    setElapsedSeconds(elapsedBaseRef.current + seconds);
  }, []);

  const startWatch = useCallback(() => {
    if (!("geolocation" in navigator)) {
      setError("此瀏覽器不支援定位服務，請改用支援 GPS 的瀏覽器。");
      setStatus("idle");
      return;
    }

    activeSegmentStartedRef.current = Date.now();
    timerIdRef.current = window.setInterval(updateElapsed, 1_000);
    watchIdRef.current = navigator.geolocation.watchPosition(
      position => {
        const { latitude, longitude, accuracy, speed } = position.coords;
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || accuracy > 80) return;

        const point = { lat: latitude, lng: longitude, recordedAt: position.timestamp };
        const previous = pointsRef.current.at(-1);
        const deltaMeters = previous ? calculateDistanceMeters(previous, point) : 0;
        const secondsSincePrevious = previous ? (point.recordedAt - previous.recordedAt) / 1_000 : 0;
        const derivedSpeedKmh =
          secondsSincePrevious > 0 ? (deltaMeters / secondsSincePrevious) * 3.6 : 0;
        const measuredSpeedKmh = speed !== null && speed >= 0 ? speed * 3.6 : derivedSpeedKmh;

        // Reject isolated GPS spikes while accepting realistic movement at any transport mode.
        if (previous && secondsSincePrevious > 0 && derivedSpeedKmh > 180) return;

        pointsRef.current = [...pointsRef.current, point];
        setPoints(pointsRef.current);
        if (previous) {
          distanceRef.current += deltaMeters;
          setDistanceMeters(distanceRef.current);
        }
        const safeSpeed = Math.max(0, measuredSpeedKmh);
        setCurrentSpeedKmh(safeSpeed);
        maxSpeedRef.current = Math.max(maxSpeedRef.current, safeSpeed);
        setMaxSpeedKmh(maxSpeedRef.current);
        setError(null);
      },
      positionError => {
        const messages: Record<number, string> = {
          1: "定位權限未開啟。請在瀏覽器設定中允許此網站使用位置資訊。",
          2: "目前無法取得位置。請確認 GPS 與網路連線皆已開啟。",
          3: "定位逾時。請移至訊號較佳的位置後再試一次。",
        };
        setError(messages[positionError.code] ?? "定位服務暫時無法使用。");
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
    );
  }, [updateElapsed]);

  const start = useCallback(() => {
    if (status === "tracking") return;
    setError(null);
    if (status === "idle" || status === "stopped") {
      const now = Date.now();
      startedAtRef.current = now;
      elapsedBaseRef.current = 0;
      pointsRef.current = [];
      distanceRef.current = 0;
      maxSpeedRef.current = 0;
      sessionKeyRef.current = createSessionKey();
      setPoints([]);
      setDistanceMeters(0);
      setElapsedSeconds(0);
      setCurrentSpeedKmh(0);
      setMaxSpeedKmh(0);
    }
    setStatus("tracking");
    startWatch();
  }, [startWatch, status]);

  const pause = useCallback(() => {
    if (status !== "tracking") return;
    updateElapsed();
    if (activeSegmentStartedRef.current) {
      elapsedBaseRef.current += Math.floor((Date.now() - activeSegmentStartedRef.current) / 1_000);
    }
    activeSegmentStartedRef.current = null;
    stopWatch();
    setCurrentSpeedKmh(0);
    setStatus("paused");
  }, [status, stopWatch, updateElapsed]);

  const stop = useCallback((): TrackingSnapshot | null => {
    if (status === "idle" || !startedAtRef.current) return null;
    if (status === "tracking") pause();
    const durationSeconds =
      elapsedBaseRef.current +
      (activeSegmentStartedRef.current
        ? Math.floor((Date.now() - activeSegmentStartedRef.current) / 1_000)
        : 0);
    const finalDuration = Math.max(durationSeconds, elapsedSeconds);
    const avgSpeedKmh = finalDuration > 0 ? (distanceRef.current / finalDuration) * 3.6 : 0;
    const snapshot: TrackingSnapshot = {
      sessionKey: sessionKeyRef.current,
      startedAt: startedAtRef.current,
      endedAt: Date.now(),
      points: pointsRef.current,
      distanceMeters: distanceRef.current,
      durationSeconds: finalDuration,
      avgSpeedKmh,
      maxSpeedKmh: maxSpeedRef.current,
    };
    stopWatch();
    activeSegmentStartedRef.current = null;
    setCurrentSpeedKmh(0);
    setStatus("stopped");
    return snapshot;
  }, [elapsedSeconds, pause, status, stopWatch]);

  useEffect(() => () => stopWatch(), [stopWatch]);

  return {
    status,
    points,
    distanceMeters,
    elapsedSeconds,
    currentSpeedKmh,
    maxSpeedKmh,
    error,
    start,
    pause,
    stop,
  };
}
