import { createJourneyShareImage, downloadJourneyShareImage, shareImageFormats, type JourneyExportData, type ShareImageFormat } from "./journeyExport";

import { afterEach, describe, expect, it, vi } from "vitest";

const journey: JourneyExportData = {
  id: 8,
  startedAt: "2026-08-12T08:00:00.000Z",
  endedAt: "2026-08-12T08:12:00.000Z",
  distanceMeters: 1240,
  durationSeconds: 720,
  avgSpeedKmhX100: 620,
  maxSpeedKmhX100: 1080,
  path: [
    { lat: 25.033964, lng: 121.564468, recordedAt: Date.parse("2026-08-12T08:00:00.000Z") },
    { lat: 25.035243, lng: 121.568051, recordedAt: Date.parse("2026-08-12T08:01:00.000Z") },
  ],
};

function mockCanvasContext() {
  const gradient = { addColorStop: vi.fn() };
  return {
    createLinearGradient: vi.fn(() => gradient),
    fillRect: vi.fn(), beginPath: vi.fn(), arc: vi.fn(), fill: vi.fn(), fillText: vi.fn(),
    save: vi.fn(), restore: vi.fn(), stroke: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(),
    fillStyle: "", strokeStyle: "", lineWidth: 0, lineCap: "butt", lineJoin: "miter", font: "",
  } as unknown as CanvasRenderingContext2D;
}

function mockCanvasToBlob(canvasSizes: Array<[number, number]>) {
  return vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (this: HTMLCanvasElement, callback: BlobCallback, type?: string) {
    canvasSizes.push([this.width, this.height]);
    callback(new Blob(["image"], { type: type || "image/png" }));
  });
}

describe("社群分享圖片匯出", () => {
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

  it("會以 Canvas 產生預設橫式 PNG，包含路線與成就浮水印", async () => {
    const context = mockCanvasContext();
    const canvasSizes: Array<[number, number]> = [];
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context);
    mockCanvasToBlob(canvasSizes);

    const image = await createJourneyShareImage(journey);

    expect(image).toBeInstanceOf(Blob);
    expect(image.type).toBe("image/png");
    expect(canvasSizes).toEqual([[1200, 630]]);
    expect(context.fillText).toHaveBeenCalledWith("讓每一段移動，都值得分享。", 72, 122);
    expect(context.fillText).toHaveBeenCalledWith("MOVEMENT MILESTONE", expect.any(Number), expect.any(Number));
    expect(context.fillText).toHaveBeenCalledWith("DISTANCE LOGGED", expect.any(Number), expect.any(Number));
    expect(context.fillText).toHaveBeenCalledWith("AVG. SPEED", expect.any(Number), expect.any(Number));
    expect(context.fillText).toHaveBeenCalledWith("MOVING TIME", expect.any(Number), expect.any(Number));
    expect(context.stroke).toHaveBeenCalled();
  });

  it.each([
    ["story", 1080, 1920],
    ["post", 1080, 1350],
    ["square", 1080, 1080],
  ] as const)("會產生 %s 比例，並繪製路線、浮水印與指標", async (format, width, height) => {
    const context = mockCanvasContext();
    const canvasSizes: Array<[number, number]> = [];
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context);
    mockCanvasToBlob(canvasSizes);

    await createJourneyShareImage(journey, format);

    expect(canvasSizes).toEqual([[width, height]]);
    expect(shareImageFormats[format]).toMatchObject({ width, height });
    expect(context.fillText).toHaveBeenCalledWith("MOVEMENT MILESTONE", expect.any(Number), expect.any(Number));
    expect(context.fillText).toHaveBeenCalledWith("DISTANCE", expect.any(Number), expect.any(Number));
    expect(context.fillText).toHaveBeenCalledWith("AVG. SPEED", expect.any(Number), expect.any(Number));
    expect(context.stroke).toHaveBeenCalled();
  });

  it("在瀏覽器無法建立 Canvas 情境時提供明確錯誤", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);

    await expect(createJourneyShareImage(journey)).rejects.toThrow("此瀏覽器無法建立分享圖片。");
  });

  it.each(["story", "post", "square"] as const)("下載 %s 圖片時會使用比例專屬的檔名", async format => {
    const context = mockCanvasContext();
    const canvasSizes: Array<[number, number]> = [];
    const downloadedNames: string[] = [];
    vi.useFakeTimers();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context);
    mockCanvasToBlob(canvasSizes);
    vi.stubGlobal("URL", { createObjectURL: vi.fn(() => "blob:pulse-trail"), revokeObjectURL: vi.fn(() => undefined) });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { downloadedNames.push(this.download); });

    await downloadJourneyShareImage(journey, [], format);
    await vi.runAllTimersAsync();

    expect(canvasSizes).toEqual([[shareImageFormats[format].width, shareImageFormats[format].height]]);
    expect(downloadedNames).toEqual([`pulsetrail-2026-08-12-journey-8-${shareImageFormats[format].filenameSuffix}.png`]);
  });

  it("所有社群比例在下載前都會先套用端點與手動隱私遮罩，避免將敏感路徑交給 Canvas", async () => {
    const context = mockCanvasContext();
    const spacedJourney = {
      ...journey,
      path: [
        { lat: 25, lng: 121, recordedAt: 0 },
        { lat: 25, lng: 121.003, recordedAt: 60_000 },
        { lat: 25, lng: 121.006, recordedAt: 120_000 },
        { lat: 25, lng: 121.009, recordedAt: 180_000 },
      ],
    };
    const formats: ShareImageFormat[] = ["story", "post", "square"];
    vi.useFakeTimers();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context);
    mockCanvasToBlob([]);
    vi.stubGlobal("URL", { createObjectURL: vi.fn(() => "blob:pulse-trail"), revokeObjectURL: vi.fn(() => undefined) });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);

    for (const format of formats) {
      await downloadJourneyShareImage(spacedJourney, [{ center: { lat: 25, lng: 121.003 }, radiusMeters: 90 }], format);
    }
    await vi.runAllTimersAsync();

    expect(context.lineTo).not.toHaveBeenCalled();
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledTimes(formats.length);
  });
});
