import React from "react";
import { act, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

describe("MapView 的 Google Maps SDK 載入", () => {
  afterEach(() => {
    document.getElementById("pulsetrail-google-maps-sdk")?.remove();
    Reflect.deleteProperty(window, "google");
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it("同時掛載多張地圖時只會插入一個 Google Maps 指令碼", async () => {
    const appendChild = vi.spyOn(document.head, "appendChild");
    const mapConstructor = vi.fn(() => ({}) as google.maps.Map);
    window.google = { maps: { Map: mapConstructor } } as unknown as typeof google;
    Reflect.deleteProperty(window, "google");
    const { MapView } = await import("./Map");

    render(<><MapView /><MapView /></>);

    const mapsScripts = Array.from(document.head.querySelectorAll("script")).filter(script => script.id === "pulsetrail-google-maps-sdk");
    expect(mapsScripts).toHaveLength(1);
    expect(appendChild).toHaveBeenCalledTimes(1);

    window.google = { maps: { Map: mapConstructor } } as unknown as typeof google;
    await act(async () => { mapsScripts[0].dispatchEvent(new Event("load")); });

    await waitFor(() => expect(mapConstructor).toHaveBeenCalledTimes(2));
  });
});
