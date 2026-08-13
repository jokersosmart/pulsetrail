import "@testing-library/jest-dom/vitest";
import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { DashboardErrorState, ExportPrivacyNotice, linkExportControlsToPrivacyNotice, SpeedChallengeCard } from "./Home";

describe("首頁的關鍵狀態介面", () => {
  it("會呈現可朗讀的載入錯誤並允許重新嘗試", async () => {
    const onRetry = vi.fn();
    const user = userEvent.setup();
    render(<DashboardErrorState message="資料同步失敗" retrying={false} onRetry={onRetry} />);

    expect(screen.getByRole("alert")).toHaveTextContent("資料同步失敗");
    await user.click(screen.getByRole("button", { name: "重新嘗試" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("會呈現尚未完成的速度挑戰目標與進度", () => {
    render(<SpeedChallengeCard speedChallenge={{ title: "疾行時刻", targetKmhX100: 2_000, rewardXp: 50, progressValue: 1_250, progressPercent: 63, completed: false, completedAt: null }} />);

    expect(screen.getByText("速度挑戰 · 疾行時刻")).toBeInTheDocument();
    expect(screen.getByText("12.5 km/h")).toBeInTheDocument();
    expect(screen.getByText("63%")).toBeInTheDocument();
    expect(screen.getByLabelText("速度挑戰進度")).toBeInTheDocument();
  });

  it("會回饋速度挑戰完成與經驗值獎勵", () => {
    render(<SpeedChallengeCard speedChallenge={{ title: "疾行時刻", targetKmhX100: 2_000, rewardXp: 50, progressValue: 2_100, progressPercent: 100, completed: true, completedAt: new Date("2026-08-12T08:00:00.000Z") }} />);

    expect(screen.getByText("已完成")).toBeInTheDocument();
    expect(screen.getByText(/獲得 \+50 XP/)).toBeInTheDocument();
    expect(screen.getByText("100%")).toBeInTheDocument();
  });

  it("會在匯出前清楚說明起終點座標的隱私遮罩", () => {
    render(<ExportPrivacyNotice />);

    expect(screen.getByRole("status")).toHaveTextContent("分享隱私已啟用");
    expect(screen.getByRole("status")).toHaveTextContent("起點與終點各 250 公尺內的座標");
    expect(screen.getByRole("status")).toHaveTextContent("私人足跡");
  });

  it("會讓 PNG 與 GPX 匯出控制項連結至同一份隱私說明", () => {
    const controls = document.createElement("div");
    controls.setAttribute("aria-label", "匯出此行程");
    controls.innerHTML = "<button>匯出分享圖片</button><button>下載 GPX</button>";
    document.body.appendChild(controls);

    linkExportControlsToPrivacyNotice(document);

    controls.querySelectorAll("button").forEach(button => expect(button).toHaveAttribute("aria-describedby", "export-privacy-status"));
    controls.remove();
  });
});
