import type { TrailPoint } from "@/hooks/useGpsTracker";
import { formatDistance, formatDuration, formatShortDate, formatSpeed } from "./formatters";

export type JourneyExportData = {
  id: number;
  startedAt: Date | string | number;
  endedAt: Date | string | number;
  distanceMeters: number;
  durationSeconds: number;
  avgSpeedKmhX100: number;
  maxSpeedKmhX100: number;
  path: TrailPoint[];
};

export type ManualPrivacyMask = {
  id?: number;
  center: { lat: number; lng: number };
  radiusMeters: number;
};

export type ShareImageFormat = "landscape" | "story" | "post" | "square";

export const shareImageFormats: Record<ShareImageFormat, {
  label: string;
  aspectLabel: string;
  width: number;
  height: number;
  filenameSuffix: string;
}> = {
  landscape: { label: "橫式", aspectLabel: "16:9", width: 1200, height: 630, filenameSuffix: "landscape" },
  story: { label: "IG 限動", aspectLabel: "9:16", width: 1080, height: 1920, filenameSuffix: "ig-story" },
  post: { label: "IG 貼文", aspectLabel: "4:5", width: 1080, height: 1350, filenameSuffix: "ig-post" },
  square: { label: "方形", aspectLabel: "1:1", width: 1080, height: 1080, filenameSuffix: "square" },
};

type SafeJourneyExportData = JourneyExportData & { pathSegments: TrailPoint[][] };
type Rectangle = { x: number; y: number; width: number; height: number };
type ShareImageLayout = {
  headerX: number;
  eyebrowY: number;
  titleY: number;
  titleFontSize: number;
  routeFrame: Rectangle;
  watermarkPanel: Rectangle;
  metricsFrame: Rectangle;
  footerX: number;
  footerY: number;
  metricPanelGap: number;
};

/** 匯出與分享時，從起點和終點各移除的軌跡距離。 */
export const EXPORT_PRIVACY_RADIUS_METERS = 250;

function segmentDistanceMeters(from: TrailPoint, to: TrailPoint) {
  const earthRadiusMeters = 6_371_000;
  const toRadians = (value: number) => (value * Math.PI) / 180;
  const latDelta = toRadians(to.lat - from.lat);
  const lngDelta = toRadians(to.lng - from.lng);
  const latitudeA = toRadians(from.lat);
  const latitudeB = toRadians(to.lat);
  const haversine = Math.sin(latDelta / 2) ** 2 + Math.cos(latitudeA) * Math.cos(latitudeB) * Math.sin(lngDelta / 2) ** 2;
  return earthRadiusMeters * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

/**
 * 回傳可安全分享的軌跡。原始行程不會被修改；若行程過短，結果可能為空陣列，
 * 以確保不會透過座標暴露起終點位置。
 */
export function maskPathForExport(path: TrailPoint[], radiusMeters = EXPORT_PRIVACY_RADIUS_METERS) {
  if (path.length < 2) return [];
  let firstVisibleIndex = 0;
  let traveledFromStart = 0;
  while (firstVisibleIndex < path.length - 1 && traveledFromStart < radiusMeters) {
    traveledFromStart += segmentDistanceMeters(path[firstVisibleIndex], path[firstVisibleIndex + 1]);
    firstVisibleIndex += 1;
  }
  let lastVisibleIndex = path.length - 1;
  let traveledFromEnd = 0;
  while (lastVisibleIndex > 0 && traveledFromEnd < radiusMeters) {
    traveledFromEnd += segmentDistanceMeters(path[lastVisibleIndex], path[lastVisibleIndex - 1]);
    lastVisibleIndex -= 1;
  }
  return firstVisibleIndex <= lastVisibleIndex ? path.slice(firstVisibleIndex, lastVisibleIndex + 1) : [];
}

export function isPointInsidePrivacyMask(point: TrailPoint, mask: ManualPrivacyMask) {
  return segmentDistanceMeters(point, { ...mask.center, recordedAt: point.recordedAt }) <= mask.radiusMeters;
}

/** 將落在手動遮罩內的點位移除，並以分段避免輸出用直線跨越敏感區域。 */
export function splitPathByPrivacyMasks(path: TrailPoint[], masks: ManualPrivacyMask[] = []) {
  if (masks.length === 0) return path.length > 0 ? [path] : [];
  const segments: TrailPoint[][] = [];
  let currentSegment: TrailPoint[] = [];
  path.forEach(point => {
    if (masks.some(mask => isPointInsidePrivacyMask(point, mask))) {
      if (currentSegment.length > 0) segments.push(currentSegment);
      currentSegment = [];
      return;
    }
    currentSegment.push(point);
  });
  if (currentSegment.length > 0) segments.push(currentSegment);
  return segments;
}

export function getPrivacySafeJourneyExport(journey: JourneyExportData, masks: ManualPrivacyMask[] = []): SafeJourneyExportData {
  const endpointMaskedPath = maskPathForExport(journey.path);
  const pathSegments = splitPathByPrivacyMasks(endpointMaskedPath, masks);
  return { ...journey, path: pathSegments.flat(), pathSegments };
}

function escapeXml(value: string) {
  return value.replace(/[<>&'\"]/g, character => ({
    "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", "\"": "&quot;",
  })[character] ?? character);
}

function pointTime(point: TrailPoint, fallback: Date) {
  const timestamp = Number.isFinite(point.recordedAt) ? point.recordedAt : fallback.getTime();
  return new Date(timestamp).toISOString();
}

function dateKey(value: Date | string | number) {
  return new Date(value).toISOString().slice(0, 10);
}

export function getJourneyExportFilename(journey: JourneyExportData, extension: "gpx" | "png", format?: ShareImageFormat) {
  const shareSuffix = extension === "png" && format ? `-${shareImageFormats[format].filenameSuffix}` : "";
  return `pulsetrail-${dateKey(journey.startedAt)}-journey-${journey.id}${shareSuffix}.${extension}`;
}

export function createGpx(journey: JourneyExportData | SafeJourneyExportData) {
  const startedAt = new Date(journey.startedAt);
  const pathSegments = "pathSegments" in journey ? journey.pathSegments : (journey.path.length > 0 ? [journey.path] : []);
  const trackSegments = pathSegments.filter(segment => segment.length > 0).map(segment => `    <trkseg>\n${segment.map(point => `      <trkpt lat="${point.lat.toFixed(7)}" lon="${point.lng.toFixed(7)}"><time>${pointTime(point, startedAt)}</time></trkpt>`).join("\n")}\n    </trkseg>`).join("\n");
  const trackName = escapeXml(`PulseTrail ${dateKey(journey.startedAt)} · ${formatDistance(journey.distanceMeters)}`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="PulseTrail" xmlns="http://www.topografix.com/GPX/1/1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd">
  <metadata><time>${startedAt.toISOString()}</time></metadata>
  <trk>
    <name>${trackName}</name>
    <desc>Distance: ${journey.distanceMeters.toFixed(0)}m; Duration: ${journey.durationSeconds}s; Average speed: ${(journey.avgSpeedKmhX100 / 100).toFixed(2)}km/h</desc>
${trackSegments}
  </trk>
</gpx>`;
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function downloadGpx(journey: JourneyExportData, masks: ManualPrivacyMask[] = []) {
  const safeJourney = getPrivacySafeJourneyExport(journey, masks);
  const blob = new Blob([createGpx(safeJourney)], { type: "application/gpx+xml;charset=utf-8" });
  downloadBlob(blob, getJourneyExportFilename(safeJourney, "gpx"));
}

function getShareImageLayout(format: ShareImageFormat): ShareImageLayout {
  switch (format) {
    case "story":
      return { headerX: 54, eyebrowY: 76, titleY: 132, titleFontSize: 44, routeFrame: { x: 54, y: 214, width: 972, height: 764 }, watermarkPanel: { x: 54, y: 1042, width: 972, height: 312 }, metricsFrame: { x: 54, y: 1416, width: 972, height: 122 }, footerX: 54, footerY: 1854, metricPanelGap: 16 };
    case "post":
      return { headerX: 54, eyebrowY: 76, titleY: 132, titleFontSize: 44, routeFrame: { x: 54, y: 204, width: 972, height: 520 }, watermarkPanel: { x: 54, y: 780, width: 972, height: 262 }, metricsFrame: { x: 54, y: 1090, width: 972, height: 118 }, footerX: 54, footerY: 1292, metricPanelGap: 16 };
    case "square":
      return { headerX: 54, eyebrowY: 72, titleY: 126, titleFontSize: 42, routeFrame: { x: 54, y: 192, width: 972, height: 346 }, watermarkPanel: { x: 54, y: 594, width: 972, height: 224 }, metricsFrame: { x: 54, y: 856, width: 972, height: 108 }, footerX: 54, footerY: 1034, metricPanelGap: 16 };
    case "landscape":
    default:
      return { headerX: 72, eyebrowY: 76, titleY: 122, titleFontSize: 44, routeFrame: { x: 72, y: 144, width: 1056, height: 260 }, watermarkPanel: { x: 778, y: 166, width: 350, height: 214 }, metricsFrame: { x: 72, y: 450, width: 1056, height: 106 }, footerX: 72, footerY: 595, metricPanelGap: 32 };
  }
}

function drawRoute(context: CanvasRenderingContext2D, pathSegments: TrailPoint[][], frame: Rectangle) {
  const path = pathSegments.flat();
  if (path.length < 2) return;
  const lats = path.map(point => point.lat);
  const lngs = path.map(point => point.lng);
  const latRange = Math.max(Math.max(...lats) - Math.min(...lats), 0.0001);
  const lngRange = Math.max(Math.max(...lngs) - Math.min(...lngs), 0.0001);
  const padding = Math.max(28, Math.min(52, Math.min(frame.width, frame.height) * 0.12));
  const toCanvasPoint = (point: TrailPoint) => ({
    x: frame.x + padding + ((point.lng - Math.min(...lngs)) / lngRange) * (frame.width - padding * 2),
    y: frame.y + padding + ((Math.max(...lats) - point.lat) / latRange) * (frame.height - padding * 2),
  });
  context.save();
  context.strokeStyle = "rgba(255,255,255,0.10)";
  context.lineWidth = 1;
  const verticalGridStep = Math.max(76, Math.round(frame.width / 11));
  const horizontalGridStep = Math.max(58, Math.round(frame.height / 5));
  for (let x = frame.x; x <= frame.x + frame.width; x += verticalGridStep) { context.beginPath(); context.moveTo(x, frame.y); context.lineTo(x, frame.y + frame.height); context.stroke(); }
  for (let y = frame.y; y <= frame.y + frame.height; y += horizontalGridStep) { context.beginPath(); context.moveTo(frame.x, y); context.lineTo(frame.x + frame.width, y); context.stroke(); }
  pathSegments.filter(segment => segment.length >= 2).forEach(segment => {
    context.beginPath();
    segment.forEach((point, index) => {
      const position = toCanvasPoint(point);
      if (index === 0) context.moveTo(position.x, position.y);
      else context.lineTo(position.x, position.y);
    });
    context.strokeStyle = "rgba(244, 210, 143, 0.24)";
    context.lineWidth = 18;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.stroke();
    context.strokeStyle = "#F4D28F";
    context.lineWidth = 6;
    context.stroke();
  });
  const visibleSegments = pathSegments.filter(segment => segment.length > 0);
  const start = toCanvasPoint(visibleSegments[0][0]);
  const end = toCanvasPoint(visibleSegments[visibleSegments.length - 1].at(-1)!);
  const markerOuterRadius = Math.max(12, Math.min(16, Math.min(frame.width, frame.height) / 18));
  const markerInnerRadius = Math.max(7, markerOuterRadius - 5);
  [[start, "#8FC4B6"], [end, "#F4D28F"]].forEach(([point, color]) => {
    const marker = point as { x: number; y: number };
    context.beginPath(); context.arc(marker.x, marker.y, markerOuterRadius, 0, Math.PI * 2); context.fillStyle = "#102A43"; context.fill();
    context.beginPath(); context.arc(marker.x, marker.y, markerInnerRadius, 0, Math.PI * 2); context.fillStyle = color as string; context.fill();
  });
  context.restore();
}

function drawAchievementWatermark(context: CanvasRenderingContext2D, journey: JourneyExportData | SafeJourneyExportData, panel: Rectangle) {
  const distance = formatDistance(journey.distanceMeters);
  const speed = formatSpeed(journey.avgSpeedKmhX100);
  const duration = formatDuration(journey.durationSeconds);
  const compact = panel.width < 600;
  const padding = compact ? 24 : 38;
  const badgeRadius = compact ? 36 : 48;
  const dividerY = panel.y + panel.height * (compact ? 0.63 : 0.60);
  const labelY = dividerY + (compact ? 26 : 34);
  const valueY = panel.y + panel.height - (compact ? 26 : 34);
  const headlineY = panel.y + (compact ? 90 : 124);
  const distanceFont = compact ? 50 : 68;
  const statsSecondColumn = panel.x + panel.width * (compact ? 0.52 : 0.60);
  context.save();
  context.fillStyle = "rgba(7, 27, 42, 0.80)";
  context.fillRect(panel.x, panel.y, panel.width, panel.height);
  context.fillStyle = "rgba(244, 210, 143, 0.95)";
  context.fillRect(panel.x, panel.y, 5, panel.height);
  context.strokeStyle = "rgba(244, 210, 143, 0.28)";
  context.lineWidth = 1;
  const badgeX = panel.x + panel.width - padding - badgeRadius;
  const badgeY = panel.y + padding + badgeRadius;
  context.beginPath(); context.arc(badgeX, badgeY, badgeRadius, 0, Math.PI * 2); context.stroke();
  context.beginPath(); context.arc(badgeX, badgeY, badgeRadius - 11, 0, Math.PI * 2); context.stroke();
  context.fillStyle = "#F4D28F";
  context.font = "700 10px sans-serif";
  context.fillText("TRAIL", badgeX - 15, badgeY - 4);
  context.fillText("ACHIEVED", badgeX - 26, badgeY + 9);
  context.fillStyle = "#B8C7C5";
  context.font = "700 11px sans-serif";
  context.fillText("MOVEMENT MILESTONE", panel.x + padding, panel.y + (compact ? 30 : 42));
  context.fillStyle = "#F7F3EA";
  context.font = `600 ${distanceFont}px serif`;
  context.fillText(distance, panel.x + padding, headlineY);
  context.fillStyle = "#D7A854";
  context.font = "700 10px sans-serif";
  context.fillText("DISTANCE LOGGED", panel.x + padding, headlineY + (compact ? 22 : 26));
  context.fillStyle = "rgba(255,255,255,0.12)";
  context.fillRect(panel.x + padding, dividerY, panel.width - padding * 2, 1);
  context.fillStyle = "#B8C7C5";
  context.font = "700 10px sans-serif";
  context.fillText("AVG. SPEED", panel.x + padding, labelY);
  context.fillText("MOVING TIME", statsSecondColumn, labelY);
  context.fillStyle = "#F7F3EA";
  context.font = `600 ${compact ? 19 : 25}px serif`;
  context.fillText(speed, panel.x + padding, valueY);
  context.fillText(duration, statsSecondColumn, valueY);
  context.restore();
}

function drawShareMetrics(context: CanvasRenderingContext2D, journey: JourneyExportData | SafeJourneyExportData, metricsFrame: Rectangle, gap: number) {
  const metrics = [["DISTANCE", formatDistance(journey.distanceMeters)], ["DURATION", formatDuration(journey.durationSeconds)], ["AVG. SPEED", formatSpeed(journey.avgSpeedKmhX100)]];
  const panelWidth = (metricsFrame.width - gap * 2) / 3;
  const labelY = metricsFrame.y + Math.min(32, metricsFrame.height * 0.30);
  const valueY = metricsFrame.y + Math.min(metricsFrame.height - 20, metricsFrame.height * 0.74);
  const valueFont = metricsFrame.height >= 118 ? 31 : 28;
  metrics.forEach(([label, value], index) => {
    const x = metricsFrame.x + index * (panelWidth + gap);
    context.fillStyle = "rgba(255,255,255,0.10)";
    context.fillRect(x, metricsFrame.y, panelWidth, metricsFrame.height);
    context.fillStyle = "#D7A854";
    context.font = "700 11px sans-serif";
    context.fillText(label, x + 22, labelY);
    context.fillStyle = "#F7F3EA";
    context.font = `600 ${valueFont}px serif`;
    context.fillText(value, x + 22, valueY);
  });
}

export async function createJourneyShareImage(journey: JourneyExportData | SafeJourneyExportData, format: ShareImageFormat = "landscape") {
  const imageFormat = shareImageFormats[format];
  const layout = getShareImageLayout(format);
  const canvas = document.createElement("canvas");
  canvas.width = imageFormat.width;
  canvas.height = imageFormat.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("此瀏覽器無法建立分享圖片。");
  const background = context.createLinearGradient(0, 0, canvas.width, canvas.height);
  background.addColorStop(0, "#102A43");
  background.addColorStop(0.56, "#17485A");
  background.addColorStop(1, "#0F263A");
  context.fillStyle = background;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "rgba(212, 168, 84, 0.12)";
  context.beginPath(); context.arc(canvas.width - 12, 46, Math.max(260, canvas.width * 0.26), 0, Math.PI * 2); context.fill();
  context.fillStyle = "#F4D28F";
  context.font = "600 18px sans-serif";
  context.fillText("PULSETRAIL  /  MOVEMENT ARCHIVE", layout.headerX, layout.eyebrowY);
  context.fillStyle = "#F7F3EA";
  context.font = `500 ${layout.titleFontSize}px serif`;
  context.fillText("讓每一段移動，都值得分享。", layout.headerX, layout.titleY);
  drawRoute(context, "pathSegments" in journey ? journey.pathSegments : [journey.path], layout.routeFrame);
  drawAchievementWatermark(context, journey, layout.watermarkPanel);
  drawShareMetrics(context, journey, layout.metricsFrame, layout.metricPanelGap);
  context.fillStyle = "#B8C7C5";
  context.font = "500 15px sans-serif";
  context.fillText(`${formatShortDate(new Date(journey.startedAt))}  ·  #MoveWithPurpose  ·  PRIVATE ROUTE`, layout.footerX, layout.footerY);
  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("分享圖片產生失敗。")), "image/png");
  });
}

export async function downloadJourneyShareImage(journey: JourneyExportData, masks: ManualPrivacyMask[] = [], format: ShareImageFormat = "landscape") {
  const safeJourney = getPrivacySafeJourneyExport(journey, masks);
  const image = await createJourneyShareImage(safeJourney, format);
  downloadBlob(image, getJourneyExportFilename(safeJourney, "png", format));
}
