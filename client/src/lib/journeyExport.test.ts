import { describe, expect, it } from "vitest";
import { createGpx, getJourneyExportFilename, getPrivacySafeJourneyExport, maskPathForExport, splitPathByPrivacyMasks, type JourneyExportData } from "./journeyExport";

const journey: JourneyExportData = {
  id: 42,
  startedAt: "2026-08-12T08:00:00.000Z",
  endedAt: "2026-08-12T08:32:00.000Z",
  distanceMeters: 3450,
  durationSeconds: 1920,
  avgSpeedKmhX100: 647,
  maxSpeedKmhX100: 1250,
  path: [
    { lat: 25.033964, lng: 121.564468, recordedAt: Date.parse("2026-08-12T08:00:00.000Z") },
    { lat: 25.035243, lng: 121.568051, recordedAt: Date.parse("2026-08-12T08:01:00.000Z") },
  ],
};

describe("行程匯出", () => {
  it("會產生包含 GPS 點位、時間與摘要的標準 GPX 1.1 文件", () => {
    const gpx = createGpx(journey);

    expect(gpx).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(gpx).toContain('<gpx version="1.1" creator="PulseTrail"');
    expect(gpx).toContain('<trkpt lat="25.0339640" lon="121.5644680"><time>2026-08-12T08:00:00.000Z</time></trkpt>');
    expect(gpx).toContain('<trkpt lat="25.0352430" lon="121.5680510"><time>2026-08-12T08:01:00.000Z</time></trkpt>');
    expect(gpx).toContain("Distance: 3450m; Duration: 1920s; Average speed: 6.47km/h");
    expect(gpx).toContain("</gpx>");
  });

  it("會使用不含個人資訊且可辨識的下載檔名", () => {
    expect(getJourneyExportFilename(journey, "gpx")).toBe("pulsetrail-2026-08-12-journey-42.gpx");
    expect(getJourneyExportFilename(journey, "png")).toBe("pulsetrail-2026-08-12-journey-42.png");
  });

  it("會自動移除起點與終點各 250 公尺內的座標，且不修改原始路徑", () => {
    const path = Array.from({ length: 9 }, (_, index) => ({ lat: 0, lng: index * 0.001, recordedAt: index * 60_000 }));
    const masked = maskPathForExport(path);

    expect(masked).toHaveLength(3);
    expect(masked[0]).toEqual(path[3]);
    expect(masked[masked.length - 1]).toEqual(path[5]);
    expect(path).toHaveLength(9);

    const safeJourney = getPrivacySafeJourneyExport({ ...journey, path });
    const safeGpx = createGpx(safeJourney);
    expect(safeGpx).not.toContain('lon="0.0000000"');
    expect(safeGpx).not.toContain('lon="0.0080000"');
    expect(safeGpx).toContain('lon="0.0030000"');
  });

  it("在行程不足以安全保留中段時不輸出任何座標", () => {
    expect(maskPathForExport(journey.path)).toEqual([]);
  });

  it("會移除手動圓形遮罩中的座標，並分段避免 GPX 以直線跨越敏感區域", () => {
    const path = Array.from({ length: 16 }, (_, index) => ({ lat: 0, lng: index * 0.001, recordedAt: index * 60_000 }));
    const masks = [{ center: { lat: 0, lng: 0.007 }, radiusMeters: 75 }];
    const segments = splitPathByPrivacyMasks(path, masks);
    const safeJourney = getPrivacySafeJourneyExport({ ...journey, path }, masks);
    const gpx = createGpx(safeJourney);

    expect(segments).toHaveLength(2);
    expect(segments.flat()).not.toContainEqual(path[7]);
    expect(safeJourney.pathSegments).toHaveLength(2);
    expect(gpx).toContain("<trkseg>");
    expect(gpx.match(/<trkseg>/g)).toHaveLength(2);
    expect(gpx).not.toContain('lon="0.0070000"');
  });
});
