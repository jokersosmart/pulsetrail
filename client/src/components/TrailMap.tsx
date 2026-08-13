import { MapView } from "@/components/Map";
import type { TrailPoint } from "@/hooks/useGpsTracker";
import { useEffect, useRef, useState } from "react";

type TrailMapProps = {
  rawPoints: TrailPoint[];
  snappedPoints?: TrailPoint[];
  className?: string;
  emptyLabel?: string;
  privacyMasks?: Array<{ id: number; label: string; center: { lat: number; lng: number }; radiusMeters: number }>;
  enablePrivacyMaskDrawing?: boolean;
  onPrivacyMaskDraw?: (mask: { center: { lat: number; lng: number }; radiusMeters: number }) => void;
};

const taipei = { lat: 25.033, lng: 121.5654 };

export function TrailMap({
  rawPoints,
  snappedPoints = [],
  className,
  emptyLabel = "開始記錄後，足跡將在這裡展開。",
  privacyMasks = [],
  enablePrivacyMaskDrawing = false,
  onPrivacyMaskDraw,
}: TrailMapProps) {
  const mapRef = useRef<google.maps.Map | null>(null);
  const rawLineRef = useRef<google.maps.Polyline | null>(null);
  const snappedLineRef = useRef<google.maps.Polyline | null>(null);
  const startMarkerRef = useRef<google.maps.Marker | null>(null);
  const endMarkerRef = useRef<google.maps.Marker | null>(null);
  const privacyCirclesRef = useRef<google.maps.Circle[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !window.google) return;
    rawLineRef.current?.setMap(null);
    snappedLineRef.current?.setMap(null);
    startMarkerRef.current?.setMap(null);
    endMarkerRef.current?.setMap(null);

    const path = snappedPoints.length > 1 ? snappedPoints : rawPoints;
    if (path.length === 0) return;
    const coordinates = path.map(point => ({ lat: point.lat, lng: point.lng }));

    if (rawPoints.length > 1 && snappedPoints.length > 1) {
      rawLineRef.current = new google.maps.Polyline({
        path: rawPoints,
        map,
        strokeColor: "#92A4B7",
        strokeOpacity: 0.36,
        strokeWeight: 3,
      });
    }
    snappedLineRef.current = new google.maps.Polyline({
      path: coordinates,
      map,
      strokeColor: "#D4A854",
      strokeOpacity: 0.96,
      strokeWeight: 5,
      geodesic: true,
    });
    startMarkerRef.current = new google.maps.Marker({
      map,
      position: coordinates[0],
      title: "起點",
      icon: {
        path: google.maps.SymbolPath.CIRCLE,
        scale: 7,
        fillColor: "#102A43",
        fillOpacity: 1,
        strokeColor: "#F7F3EA",
        strokeWeight: 3,
      },
    });
    endMarkerRef.current = new google.maps.Marker({
      map,
      position: coordinates.at(-1),
      title: "目前位置",
      icon: {
        path: google.maps.SymbolPath.CIRCLE,
        scale: 6,
        fillColor: "#D4A854",
        fillOpacity: 1,
        strokeColor: "#102A43",
        strokeWeight: 3,
      },
    });
    if (coordinates.length === 1) {
      map.panTo(coordinates[0]);
      map.setZoom(16);
      return;
    }
    const bounds = new google.maps.LatLngBounds();
    coordinates.forEach(point => bounds.extend(point));
    map.fitBounds(bounds, 56);
  }, [rawPoints, ready, snappedPoints]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !window.google) return;
    privacyCirclesRef.current.forEach(circle => circle.setMap(null));
    privacyCirclesRef.current = privacyMasks.map(mask => new google.maps.Circle({
      map,
      center: mask.center,
      radius: mask.radiusMeters,
      clickable: false,
      strokeColor: "#B55245",
      strokeOpacity: 0.92,
      strokeWeight: 2,
      fillColor: "#D97863",
      fillOpacity: 0.18,
      zIndex: 6,
    }));
  }, [privacyMasks, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !window.google?.maps.drawing || !enablePrivacyMaskDrawing) return;
    const drawingManager = new google.maps.drawing.DrawingManager({
      drawingMode: null,
      drawingControl: true,
      drawingControlOptions: {
        position: google.maps.ControlPosition.TOP_LEFT,
        drawingModes: [google.maps.drawing.OverlayType.CIRCLE],
      },
      circleOptions: {
        fillColor: "#D97863",
        fillOpacity: 0.18,
        strokeColor: "#B55245",
        strokeOpacity: 0.92,
        strokeWeight: 2,
        clickable: false,
        editable: false,
        draggable: false,
      },
    });
    drawingManager.setMap(map);
    const listener = google.maps.event.addListener(drawingManager, "circlecomplete", (circle: google.maps.Circle) => {
      const center = circle.getCenter();
      const radiusMeters = Math.round(circle.getRadius());
      circle.setMap(null);
      drawingManager.setDrawingMode(null);
      if (center && radiusMeters >= 50) onPrivacyMaskDraw?.({ center: { lat: center.lat(), lng: center.lng() }, radiusMeters });
    });
    return () => {
      listener.remove();
      drawingManager.setMap(null);
    };
  }, [enablePrivacyMaskDrawing, onPrivacyMaskDraw, ready]);

  return (
    <div className="relative h-full overflow-hidden rounded-[1.5rem] bg-[#DFE5DE]" role="region" aria-label="GPS 足跡地圖">
      <MapView
        className={className ?? "h-full min-h-[360px]"}
        initialCenter={taipei}
        initialZoom={13}
        ariaLabel={rawPoints.length ? "顯示目前 GPS 足跡的互動地圖" : "等待開始記錄的互動地圖"}
        onMapReady={map => {
          mapRef.current = map;
          setReady(true);
        }}
      />
      {rawPoints.length === 0 && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center p-6">
          <div className="max-w-[230px] rounded-2xl border border-white/60 bg-white/80 px-5 py-4 text-center text-sm leading-6 text-[#425466] shadow-lg backdrop-blur-sm">
            {emptyLabel}
          </div>
        </div>
      )}
      {snappedPoints.length > 1 && (
        <div className="absolute left-4 top-4 rounded-full border border-[#D4A854]/30 bg-[#102A43]/90 px-3 py-1.5 text-[11px] font-semibold tracking-wide text-[#FFF7E7] shadow-sm">
          已吸附至道路
        </div>
      )}
    </div>
  );
}
