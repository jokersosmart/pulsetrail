import { useAuth } from "@/_core/hooks/useAuth";
import { TrailMap } from "@/components/TrailMap";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useGpsTracker, type TrailPoint } from "@/hooks/useGpsTracker";
import { downloadGpx, downloadJourneyShareImage, shareImageFormats, type ManualPrivacyMask, type ShareImageFormat } from "@/lib/journeyExport";
import { formatDistance, formatDuration, formatShortDate, formatSpeed, getLocalActivityDate } from "@/lib/formatters";
import { trpc } from "@/lib/trpc";
import { achievementCatalog } from "@shared/game";
import { startLogin } from "@/const";
import {
  Award,
  ChevronRight,
  CirclePause,
  Compass,
  Download,
  Footprints,
  Gauge,
  History,
  ImageDown,
  Loader2,
  MapPin,
  Medal,
  Navigation,
  Pause,
  Play,
  Route,
  Sparkles,
  Timer,
  Trophy,
  Trash2,
  Zap,
} from "lucide-react";
import React, { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

type View = "journey" | "dashboard" | "history";

type PrivacyMaskRecord = ManualPrivacyMask & { id: number; label: string; createdAt: Date };

const socialShareFormats: ShareImageFormat[] = ["story", "post", "square"];

const navItems: Array<{ id: View; label: string; icon: typeof Route }> = [
  { id: "journey", label: "即時行程", icon: Route },
  { id: "dashboard", label: "我的總覽", icon: Compass },
  { id: "history", label: "足跡回顧", icon: History },
];

function getIcon(name: string) {
  const icons = { Sparkles, Medal, Map: MapPin, Trophy, Zap };
  return icons[name as keyof typeof icons] ?? Award;
}

function parsePath(value: string | null): TrailPoint[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function downsamplePoints(points: TrailPoint[], maximum = 100) {
  if (points.length <= maximum) return points;
  const interval = (points.length - 1) / (maximum - 1);
  return Array.from({ length: maximum }, (_, index) => points[Math.round(index * interval)]);
}

function StatCard({
  label,
  value,
  hint,
  icon: Icon,
}: {
  label: string;
  value: string;
  hint: string;
  icon: typeof Route;
}) {
  return (
    <Card className="surface-interactive border-[#E7E1D7] bg-white/80 shadow-[0_10px_28px_rgba(16,42,67,0.06)]">
      <CardContent className="p-5">
        <div className="mb-7 flex items-start justify-between">
          <span className="text-xs font-semibold tracking-[0.12em] text-[#718096] uppercase">{label}</span>
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#F7F3EA] text-[#B7791F]">
            <Icon className="h-4 w-4" />
          </span>
        </div>
        <p className="font-serif text-2xl font-medium tracking-tight text-[#102A43]">{value}</p>
        <p className="mt-1.5 text-xs text-[#718096]">{hint}</p>
      </CardContent>
    </Card>
  );
}

type SpeedChallenge = {
  title: string;
  targetKmhX100: number;
  rewardXp: number;
  progressValue: number;
  progressPercent: number;
  completed: boolean;
  completedAt: Date | null;
};

export function SpeedChallengeCard({ speedChallenge }: { speedChallenge?: SpeedChallenge }) {
  return <div className={`surface-interactive rounded-[1.35rem] border p-5 ${speedChallenge?.completed ? "border-[#D4A854]/40 bg-[#FFF8E7]" : "border-[#DCE5E4] bg-[#DCE5E4]/60"}`}><div className="flex gap-3"><Gauge aria-hidden="true" className={`mt-0.5 h-4 w-4 shrink-0 ${speedChallenge?.completed ? "text-[#B7791F]" : "text-[#52766F]"}`} /><div className="min-w-0 flex-1"><div className="flex items-center justify-between gap-2"><p className="text-sm font-semibold">速度挑戰 · {speedChallenge?.title ?? "疾行時刻"}</p>{speedChallenge?.completed && <Badge className="bg-[#D4A854] text-[#102A43] hover:bg-[#D4A854]">已完成</Badge>}</div><p className="mt-1.5 text-xs leading-5 text-[#52766F]">{speedChallenge?.completed ? `已於 ${formatShortDate(speedChallenge.completedAt!)} 解鎖，獲得 +${speedChallenge.rewardXp} XP。` : `單次最高速度達 ${formatSpeed(speedChallenge?.targetKmhX100 ?? 2_000)}，即可解鎖 +${speedChallenge?.rewardXp ?? 50} XP。`}</p><div className="mt-3"><div className="mb-1.5 flex justify-between text-[11px] text-[#52766F]"><span>{formatSpeed(speedChallenge?.progressValue ?? 0)}</span><span>{speedChallenge?.progressPercent ?? 0}%</span></div><Progress value={speedChallenge?.progressPercent ?? 0} aria-label="速度挑戰進度" className="h-1.5 bg-white/70 [&>div]:bg-[#52766F]" /></div></div></div></div>;
}

export function DashboardErrorState({ message, retrying, onRetry }: { message?: string; retrying: boolean; onRetry: () => void }) {
  return <div className="grid min-h-screen place-items-center bg-[#F7F3EA] p-5"><Card className="w-full max-w-md border-[#D79A89]/35 bg-white shadow-xl"><CardContent className="p-8 text-center"><span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[#FFF2EE] text-[#B55245]"><MapPin aria-hidden="true" className="h-5 w-5" /></span><h1 className="mt-5 font-serif text-3xl">暫時無法開啟地圖冊</h1><p role="alert" className="mt-3 text-sm leading-6 text-[#718096]">{message || "請確認網路連線後，再重新載入你的移動資料。"}</p><Button className="mt-6 bg-[#102A43]" onClick={onRetry}><Loader2 aria-hidden="true" className={`mr-2 h-4 w-4 ${retrying ? "animate-spin" : ""}`} />重新嘗試</Button></CardContent></Card></div>;
}

export function ExportPrivacyNotice() {
  return <div id="export-privacy-status" role="status" className="mb-5 flex items-start gap-3 rounded-2xl border border-[#D4A854]/35 bg-[#FFF8E7] px-4 py-3 text-sm leading-6 text-[#5D4A22]"><MapPin aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-[#B7791F]" /><p><span className="font-semibold">分享隱私已啟用。</span> 匯出 PNG 或 GPX 時，系統會自動移除起點與終點各 250 公尺內的座標；完整路徑僅保存在你的私人足跡中。</p></div>;
}

export function linkExportControlsToPrivacyNotice(scope: ParentNode = document) {
  const controls = scope.querySelector('[aria-label="匯出此行程"]');
  controls?.querySelectorAll<HTMLButtonElement>("button").forEach(button => button.setAttribute("aria-describedby", "export-privacy-status"));
}

export function PrivacyMaskWorkspace({ path, masks, onCreate, onDelete, saving, deletingId }: { path: TrailPoint[]; masks: PrivacyMaskRecord[]; onCreate: (mask: Omit<ManualPrivacyMask, "id">) => void; onDelete: (maskId: number) => void; saving: boolean; deletingId: number | null }) {
  return <Card className="mb-6 overflow-hidden border-[#E3D5BD] bg-[#FFFCF5] shadow-[0_12px_30px_rgba(16,42,67,0.06)]"><CardContent className="p-0"><div className="flex flex-col gap-4 border-b border-[#E9DEC8] px-5 py-5 sm:flex-row sm:items-start sm:justify-between"><div><p className="text-xs font-semibold tracking-[0.15em] text-[#B7791F]">MANUAL PRIVACY MASKS</p><h2 className="mt-2 font-serif text-2xl">把私密地點留在地圖之外。</h2><p id="manual-mask-help" className="mt-2 max-w-2xl text-sm leading-6 text-[#718096]">選擇下方已收錄的行程後，在地圖左上角點選圓形工具並拖曳圈選敏感區域。所有 PNG 與 GPX 匯出都會自動排除落入這些區域的軌跡點。</p></div><Badge className="self-start border border-[#D4A854]/35 bg-[#FFF8E7] text-[#8D6514] hover:bg-[#FFF8E7]">已保護 {masks.length} 區</Badge></div><div className="h-[340px] p-2"><TrailMap rawPoints={path} snappedPoints={path} privacyMasks={masks} enablePrivacyMaskDrawing={path.length > 0} onPrivacyMaskDraw={onCreate} className="h-full" emptyLabel="請先從下方選擇一段足跡，再在地圖上圈選要隱藏的區域。" /></div><div className="border-t border-[#E9DEC8] px-5 py-4">{path.length === 0 ? <p className="text-sm text-[#718096]">尚未選擇行程，因此暫時無法圈選新區域。</p> : saving ? <p role="status" className="text-sm text-[#B7791F]">正在保存新的隱私區域…</p> : null}{masks.length > 0 && <ul aria-label="已保存的手動隱私遮罩" className="mt-3 grid gap-2 sm:grid-cols-2">{masks.map(mask => <li key={mask.id} className="flex items-center justify-between gap-3 rounded-xl border border-[#E9DEC8] bg-white px-3 py-2.5"><div><p className="text-sm font-semibold text-[#102A43]">{mask.label}</p><p className="mt-0.5 text-xs text-[#718096]">半徑 {mask.radiusMeters} 公尺 · 匯出時自動隱藏</p></div><Button aria-label={`移除 ${mask.label}`} size="icon" variant="ghost" disabled={deletingId === mask.id} onClick={() => onDelete(mask.id)} className="shrink-0 text-[#9B4F43] hover:bg-[#FFF2EE] hover:text-[#8D463A]"><Trash2 aria-hidden="true" className={`h-4 w-4 ${deletingId === mask.id ? "animate-pulse" : ""}`} /></Button></li>)}</ul>}</div></CardContent></Card>;
}

function EmptyState({ onLogin }: { onLogin: () => void }) {
  return (
    <div className="relative isolate min-h-screen overflow-hidden bg-[#102A43] px-5 py-6 text-[#F7F3EA]">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_82%_15%,rgba(212,168,84,0.26),transparent_27%),radial-gradient(circle_at_8%_96%,rgba(82,118,111,0.28),transparent_30%)]" />
      <main className="relative mx-auto flex min-h-[calc(100vh-48px)] max-w-6xl flex-col justify-between">
        <header className="flex items-center justify-between">
          <Brand dark />
          <Button onClick={onLogin} variant="outline" className="border-[#F7F3EA]/30 bg-transparent text-[#F7F3EA] hover:bg-[#F7F3EA] hover:text-[#102A43]">
            登入
          </Button>
        </header>
        <section className="grid items-end gap-10 py-16 lg:grid-cols-[1.25fr_0.75fr]">
          <div>
            <Badge className="mb-6 border border-[#D4A854]/35 bg-[#D4A854]/10 px-3 py-1 text-[#F4D28F] hover:bg-[#D4A854]/10">THE MOVEMENT GAME</Badge>
            <h1 className="max-w-3xl font-serif text-5xl font-medium leading-[1.06] tracking-tight sm:text-7xl">
              每一步，都是值得收藏的足跡。
            </h1>
            <p className="mt-7 max-w-xl text-base leading-8 text-[#DCE5E4]">
              PulseTrail 將你的日常移動化為可回顧的路線、可成長的里程與值得解鎖的成就。從通勤開始，抵達屬於自己的探索節奏。
            </p>
            <Button onClick={onLogin} size="lg" className="mt-9 bg-[#D4A854] px-6 text-[#102A43] hover:bg-[#F4D28F]">
              開始記錄我的移動 <ChevronRight className="ml-1 h-4 w-4" />
            </Button>
          </div>
          <div className="rounded-[2rem] border border-white/15 bg-white/[0.07] p-6 backdrop-blur-sm sm:p-8">
            <div className="flex items-center justify-between text-xs font-semibold tracking-[0.13em] text-[#F4D28F]">TODAY&apos;S PROMISE <Sparkles className="h-4 w-4" /></div>
            <p className="mt-12 font-serif text-3xl leading-tight">讓下一段移動，成為一條新的金色路徑。</p>
            <div className="mt-12 grid grid-cols-3 gap-3 border-t border-white/15 pt-5 text-center">
              <div><p className="font-serif text-xl">GPS</p><p className="mt-1 text-[10px] tracking-wide text-[#B8C7C5]">即時定位</p></div>
              <div><p className="font-serif text-xl">XP</p><p className="mt-1 text-[10px] tracking-wide text-[#B8C7C5]">探索成長</p></div>
              <div><p className="font-serif text-xl">MAP</p><p className="mt-1 text-[10px] tracking-wide text-[#B8C7C5]">道路足跡</p></div>
            </div>
          </div>
        </section>
        <p className="text-xs text-[#B8C7C5]">請以支援 HTTPS 與定位權限的瀏覽器開啟，以取得最佳追蹤體驗。</p>
      </main>
    </div>
  );
}

function Brand({ dark = false }: { dark?: boolean }) {
  return (
    <div className={`flex items-center gap-3 ${dark ? "text-[#F7F3EA]" : "text-[#102A43]"}`}>
      <span className={`grid h-9 w-9 place-items-center rounded-xl ${dark ? "bg-[#D4A854] text-[#102A43]" : "bg-[#102A43] text-[#F4D28F]"}`}><Route className="h-4 w-4" /></span>
      <div><p className="font-serif text-lg leading-none">PulseTrail</p><p className={`mt-1 text-[9px] font-semibold tracking-[0.18em] ${dark ? "text-[#B8C7C5]" : "text-[#718096]"}`}>MOVE WITH PURPOSE</p></div>
    </div>
  );
}

export default function Home() {
  const { user, loading, isAuthenticated } = useAuth();
  const [view, setView] = useState<View>("journey");
  const [dashboardInput] = useState(() => ({ activityDate: getLocalActivityDate() }));
  const activityDate = dashboardInput.activityDate;
  const [snappedPoints, setSnappedPoints] = useState<TrailPoint[]>([]);
  const [selectedJourneyId, setSelectedJourneyId] = useState<number | null>(null);
  const [exporting, setExporting] = useState<"gpx" | "image" | null>(null);
  const [shareImageFormat, setShareImageFormat] = useState<ShareImageFormat>("post");
  const tracker = useGpsTracker();
  const utils = trpc.useUtils();
  const dashboardQuery = trpc.tracker.dashboard.useQuery(dashboardInput, { enabled: isAuthenticated });
  const privacyMasksQuery = trpc.tracker.privacyMasks.useQuery(undefined, { enabled: isAuthenticated });
  const snapMutation = trpc.tracker.snapToRoads.useMutation();
  const [deletingMaskId, setDeletingMaskId] = useState<number | null>(null);
  const createPrivacyMaskMutation = trpc.tracker.createPrivacyMask.useMutation({ onSuccess: () => utils.tracker.privacyMasks.invalidate() });
  const deletePrivacyMaskMutation = trpc.tracker.deletePrivacyMask.useMutation({ onSuccess: () => utils.tracker.privacyMasks.invalidate() });
  const finishMutation = trpc.tracker.finishJourney.useMutation({
    onSuccess: async result => {
      await utils.tracker.dashboard.invalidate({ activityDate });
      toast.success(`本次足跡已收錄，獲得 ${result.earnedXp} XP。`);
      if (result.unlockedAchievementKeys.length) {
        toast.success(`解鎖新成就：${result.unlockedAchievementKeys.length} 枚`);
      }
      setView("dashboard");
    },
    onError: error => toast.error(error.message || "無法儲存本次移動，請稍後再試。"),
  });

  const dashboard = dashboardQuery.data;
  const selectedJourney = useMemo(
    () => dashboard?.recentJourneys.find(journey => journey.id === selectedJourneyId) ?? null,
    [dashboard?.recentJourneys, selectedJourneyId],
  );
  const selectedPath = useMemo(
    () => parsePath(selectedJourney?.snappedPathJson ?? selectedJourney?.rawPathJson ?? null),
    [selectedJourney],
  );
  const privacyMasks = privacyMasksQuery.data ?? [];

  useEffect(() => {
    if (view === "history" && selectedJourney) linkExportControlsToPrivacyNotice();
  }, [view, selectedJourney, exporting]);

  const handleStart = () => {
    setSnappedPoints([]);
    tracker.start();
  };

  const handleStop = async () => {
    const snapshot = tracker.stop();
    if (!snapshot) return;
    if (snapshot.points.length < 2 || snapshot.distanceMeters < 5) {
      toast.message("足跡未儲存", { description: "請先等待定位至少取得兩個有效位置點。" });
      return;
    }
    let snapped: TrailPoint[] = [];
    try {
      snapped = await snapMutation.mutateAsync({ points: downsamplePoints(snapshot.points) });
      setSnappedPoints(snapped);
    } catch {
      toast.message("暫時無法吸附道路", { description: "本次仍會以原始 GPS 足跡安全收錄。" });
    }
    try {
      await finishMutation.mutateAsync({
        sessionKey: snapshot.sessionKey,
        activityDate,
        startedAt: snapshot.startedAt,
        endedAt: snapshot.endedAt,
        distanceMeters: Math.round(snapshot.distanceMeters),
        durationSeconds: snapshot.durationSeconds,
        avgSpeedKmhX100: Math.round(snapshot.avgSpeedKmh * 100),
        maxSpeedKmhX100: Math.round(snapshot.maxSpeedKmh * 100),
        rawPath: snapshot.points,
        snappedPath: snapped,
      });
    } catch {
      toast.error("無法儲存本次移動", { description: "請確認網路連線後再進行新的追蹤。" });
    }
  };

  const getJourneyExport = (path: TrailPoint[]) => selectedJourney ? ({
    id: selectedJourney.id,
    startedAt: selectedJourney.startedAt,
    endedAt: selectedJourney.endedAt,
    distanceMeters: selectedJourney.distanceMeters,
    durationSeconds: selectedJourney.durationSeconds,
    avgSpeedKmhX100: selectedJourney.avgSpeedKmhX100,
    maxSpeedKmhX100: selectedJourney.maxSpeedKmhX100,
    path,
  }) : null;

  const handleCreatePrivacyMask = async (mask: Omit<ManualPrivacyMask, "id">) => {
    try {
      await createPrivacyMaskMutation.mutateAsync({ label: `私密區域 ${privacyMasks.length + 1}`, ...mask });
      toast.success("已啟用手動隱私遮罩", { description: "此區域內的軌跡點不會出現在 PNG 或 GPX 匯出中。" });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "無法保存隱私遮罩，請稍後再試。");
    }
  };

  const handleDeletePrivacyMask = async (maskId: number) => {
    setDeletingMaskId(maskId);
    try {
      await deletePrivacyMaskMutation.mutateAsync({ id: maskId });
      toast.success("已移除手動隱私遮罩");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "無法移除隱私遮罩，請稍後再試。");
    } finally {
      setDeletingMaskId(null);
    }
  };

  const handleGpxExport = () => {
    const journey = getJourneyExport(parsePath(selectedJourney?.rawPathJson ?? null));
    if (!journey || journey.path.length < 2) {
      toast.error("此行程沒有足夠的 GPS 點位可匯出。");
      return;
    }
    setExporting("gpx");
    try {
      downloadGpx(journey, privacyMasks);
      toast.success("GPX 軌跡檔已開始下載，已套用起終點與手動隱私遮罩。");
    } catch {
      toast.error("無法建立 GPX 軌跡檔，請稍後再試。");
    } finally {
      setExporting(null);
    }
  };

  const handleImageExport = async () => {
    const journey = getJourneyExport(selectedPath);
    if (!journey || journey.path.length < 2) {
      toast.error("此行程沒有足夠的 GPS 點位可產生分享圖片。");
      return;
    }
    setExporting("image");
    try {
      await downloadJourneyShareImage(journey, privacyMasks, shareImageFormat);
      toast.success(`${shareImageFormats[shareImageFormat].label}分享圖片已開始下載，已套用起終點與手動隱私遮罩。`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "無法產生分享圖片，請稍後再試。");
    } finally {
      setExporting(null);
    }
  };

  if (loading) return <div className="grid min-h-screen place-items-center bg-[#F7F3EA]"><Loader2 className="h-5 w-5 animate-spin text-[#B7791F]" /></div>;
  if (!user || !isAuthenticated) return <EmptyState onLogin={() => startLogin()} />;
  if (dashboardQuery.error) return <DashboardErrorState message={dashboardQuery.error.message} retrying={dashboardQuery.isFetching} onRetry={() => dashboardQuery.refetch()} />;

  const profile = dashboard?.profile;
  const level = dashboard?.level;
  const totalAverage = profile && profile.totalDurationSeconds > 0 ? (profile.totalDistanceMeters / profile.totalDurationSeconds) * 3.6 : 0;
  const unlockedKeys = new Set(dashboard?.achievements.map(item => item.achievementKey) ?? []);
  const mission = dashboard?.mission;
  const speedChallenge = dashboard?.speedChallenge;
  const isSaving = snapMutation.isPending || finishMutation.isPending;
  const liveMissionValue =
    mission?.kind === "speed"
      ? Math.max(mission.progress.value, Math.round(tracker.maxSpeedKmh * 100))
      : (mission?.progress.value ?? 0) + tracker.distanceMeters;
  const liveMissionPercent = mission
    ? Math.min(100, Math.round((liveMissionValue / mission.targetValue) * 100))
    : 0;
  const liveAverageSpeedKmh =
    tracker.elapsedSeconds > 0 ? (tracker.distanceMeters / tracker.elapsedSeconds) * 3.6 : 0;

  return (
    <div className="min-h-screen bg-[#F7F3EA] text-[#102A43]">
      <header className="sticky top-0 z-30 border-b border-[#E7E1D7]/80 bg-[#F7F3EA]/90 backdrop-blur-xl">
        <div className="mx-auto flex h-[74px] max-w-[1440px] items-center justify-between px-5 lg:px-8">
          <Brand />
          <nav aria-label="主要導覽" className="hidden items-center rounded-full border border-[#E7E1D7] bg-white/70 p-1 md:flex">
            {navItems.map(item => {
              const Icon = item.icon;
              const active = view === item.id;
              return <button key={item.id} onClick={() => setView(item.id)} aria-current={active ? "page" : undefined} className={`flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition-all ${active ? "bg-[#102A43] text-[#F7F3EA] shadow-sm" : "text-[#718096] hover:text-[#102A43]"}`}><Icon aria-hidden="true" className="h-3.5 w-3.5" />{item.label}</button>;
            })}
          </nav>
          <div className="flex items-center gap-3"><div className="hidden text-right sm:block"><p className="text-sm font-medium">{user.name || "探索者"}</p><p className="mt-0.5 text-[10px] font-semibold tracking-[0.12em] text-[#B7791F]">{level ? `LV. ${level.level} · ${level.title}` : "同步中"}</p></div><div className="grid h-9 w-9 place-items-center rounded-full bg-[#DCE5E4] text-sm font-semibold text-[#102A43]">{user.name?.slice(0, 1).toUpperCase() || "M"}</div></div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-5 py-7 lg:px-8 lg:py-9">
        <div aria-label="行程頁面切換" className="mb-5 flex gap-2 overflow-x-auto pb-1 md:hidden">
          {navItems.map(item => <Button key={item.id} size="sm" variant={view === item.id ? "default" : "outline"} onClick={() => setView(item.id)} aria-pressed={view === item.id} className={view === item.id ? "bg-[#102A43]" : "border-[#D9D3C7]"}>{item.label}</Button>)}
        </div>
        {dashboardQuery.isLoading ? <div role="status" aria-live="polite" className="grid min-h-[60vh] place-items-center"><Loader2 className="h-5 w-5 animate-spin text-[#B7791F]" /><span className="sr-only">正在載入移動資料</span></div> : null}
        {!dashboardQuery.isLoading && view === "journey" && (
          <section className="app-reveal grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
            <div className="space-y-6">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="text-xs font-semibold tracking-[0.16em] text-[#B7791F] uppercase">Live movement</p><h1 className="mt-2 font-serif text-4xl tracking-tight">讓每次出發，都有方向。</h1></div><p className="max-w-xs text-sm leading-6 text-[#718096]">以 GPS 精準捕捉移動，完成後自動將軌跡吸附至道路並累積你的探索歷程。</p></div>
              <Card className="surface-interactive overflow-hidden border-[#E7E1D7] bg-white shadow-[0_16px_42px_rgba(16,42,67,0.09)]"><div className="h-[min(58vh,590px)] min-h-[390px] p-2"><TrailMap rawPoints={tracker.points} snappedPoints={snappedPoints} className="h-full" /></div><CardContent className="border-t border-[#EEE8DD] p-5"><div className="grid grid-cols-2 gap-4 sm:grid-cols-5"><div><p className="text-[10px] font-bold tracking-[0.14em] text-[#718096]">本次距離</p><p className="mt-2 font-serif text-2xl">{formatDistance(tracker.distanceMeters)}</p></div><div><p className="text-[10px] font-bold tracking-[0.14em] text-[#718096]">移動時間</p><p className="mt-2 font-serif text-2xl">{formatDuration(tracker.elapsedSeconds)}</p></div><div><p className="text-[10px] font-bold tracking-[0.14em] text-[#718096]">平均速度</p><p className="mt-2 font-serif text-2xl">{liveAverageSpeedKmh.toFixed(1)}<span className="ml-1 font-sans text-xs text-[#718096]">km/h</span></p></div><div><p className="text-[10px] font-bold tracking-[0.14em] text-[#718096]">目前速度</p><p className="mt-2 font-serif text-2xl">{tracker.currentSpeedKmh.toFixed(1)}<span className="ml-1 font-sans text-xs text-[#718096]">km/h</span></p></div><div><p className="text-[10px] font-bold tracking-[0.14em] text-[#718096]">最高速度</p><p className="mt-2 font-serif text-2xl">{tracker.maxSpeedKmh.toFixed(1)}<span className="ml-1 font-sans text-xs text-[#718096]">km/h</span></p></div></div></CardContent></Card>
              {tracker.error && <div role="alert" className="rounded-2xl border border-[#D79A89]/35 bg-[#FFF2EE] px-4 py-3 text-sm leading-6 text-[#8D463A]">{tracker.error}</div>}
            </div>
            <aside className="space-y-5">
              <Card className="border-0 bg-[#102A43] text-[#F7F3EA] shadow-[0_16px_38px_rgba(16,42,67,0.20)]"><CardContent className="p-6"><div className="flex items-center justify-between"><span className="text-xs font-semibold tracking-[0.15em] text-[#F4D28F]">追蹤控制台</span><span className={`h-2.5 w-2.5 rounded-full ${tracker.status === "tracking" ? "bg-[#8FC4B6] animate-pulse" : "bg-[#708A9B]"}`} /></div><p className="mt-6 font-serif text-3xl">{tracker.status === "tracking" ? "正在記錄足跡" : tracker.status === "paused" ? "已暫停，等待續行" : "準備好出發了嗎？"}</p><p className="mt-3 text-sm leading-6 text-[#C1D1CE]">{tracker.status === "tracking" ? "GPS 正在捕捉你的位置；請保持瀏覽器開啟。" : "請先允許位置存取，追蹤會使用你的裝置 GPS。"}</p><div className="mt-7 grid grid-cols-2 gap-3">{tracker.status !== "tracking" ? <Button onClick={handleStart} disabled={isSaving} className="col-span-2 bg-[#D4A854] text-[#102A43] hover:bg-[#F4D28F]"><Play className="mr-2 h-4 w-4" />{tracker.status === "paused" ? "繼續追蹤" : "開始追蹤"}</Button> : <Button onClick={tracker.pause} variant="outline" className="border-white/20 bg-white/5 text-[#F7F3EA] hover:bg-white/10 hover:text-white"><Pause className="mr-2 h-4 w-4" />暫停</Button>}<Button onClick={handleStop} disabled={tracker.status === "idle" || isSaving} variant={tracker.status === "tracking" ? "outline" : "secondary"} className={tracker.status === "tracking" ? "border-white/20 bg-white/5 text-[#F7F3EA] hover:bg-white/10 hover:text-white" : "bg-[#F7F3EA] text-[#102A43]"}>{isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CirclePause className="mr-2 h-4 w-4" />}結束並收錄</Button></div></CardContent></Card>
              <Card className="border-[#E7E1D7] bg-[#FFFCF5]"><CardContent className="p-6"><div className="flex items-center justify-between"><div><p className="text-xs font-semibold tracking-[0.14em] text-[#B7791F]">今日任務</p><p className="mt-2 font-serif text-xl">{mission?.kind === "speed" ? "突破速度節奏" : "展開三公里探索"}</p></div><Sparkles className="h-5 w-5 text-[#D4A854]" /></div><p className="mt-3 text-sm leading-6 text-[#718096]">{mission?.kind === "speed" ? `最高速度達 ${formatSpeed(mission.targetValue)}` : `今日累積移動 ${formatDistance(mission?.targetValue ?? 0, 1)}`}</p><div className="mt-5"><div className="mb-2 flex justify-between text-xs"><span className="text-[#718096]">{mission?.kind === "speed" ? formatSpeed(liveMissionValue) : formatDistance(liveMissionValue, 2)}</span><span className="font-semibold text-[#B7791F]">+{mission?.rewardXp ?? 0} XP</span></div><Progress value={liveMissionPercent} className="h-2 bg-[#ECE3D4] [&>div]:bg-[#D4A854]" /></div></CardContent></Card>
              <SpeedChallengeCard speedChallenge={speedChallenge} />
            </aside>
          </section>
        )}

        {!dashboardQuery.isLoading && view === "dashboard" && (
          <section className="space-y-7"><div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end"><div><p className="text-xs font-semibold tracking-[0.16em] text-[#B7791F] uppercase">Personal atlas</p><h1 className="mt-2 font-serif text-4xl tracking-tight">你的移動，正在成為地圖。</h1></div><Button variant="outline" onClick={() => setView("journey")} className="border-[#D9D3C7]"><Navigation className="mr-2 h-4 w-4" />開始新行程</Button></div><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><StatCard label="累積里程" value={formatDistance(profile?.totalDistanceMeters ?? 0)} hint="所有已收錄行程" icon={Footprints} /><StatCard label="總移動時間" value={formatDuration(profile?.totalDurationSeconds ?? 0)} hint="實際追蹤中的時間" icon={Timer} /><StatCard label="平均速度" value={`${totalAverage.toFixed(1)} km/h`} hint="依累積里程計算" icon={Gauge} /><StatCard label="已解鎖成就" value={`${dashboard?.achievements.length ?? 0} / ${Object.keys(achievementCatalog).length}`} hint="繼續探索更多里程碑" icon={Trophy} /></div><div className="grid gap-6 xl:grid-cols-[0.9fr_1.1fr]"><Card className="border-[#E7E1D7] bg-[#102A43] text-[#F7F3EA]"><CardContent className="p-7"><div className="flex items-start justify-between"><div><p className="text-xs font-semibold tracking-[0.16em] text-[#F4D28F]">LEVEL PROGRESSION</p><h2 className="mt-3 font-serif text-4xl">Level {level?.level ?? 1}</h2><p className="mt-1 text-sm text-[#C1D1CE]">{level?.title ?? "啟程旅人"}</p></div><div className="grid h-14 w-14 place-items-center rounded-full border border-[#D4A854]/40 text-[#F4D28F]"><Medal className="h-6 w-6" /></div></div><div className="mt-12"><div className="mb-3 flex justify-between text-xs text-[#C1D1CE]"><span>{Math.max(0, (profile?.totalXp ?? 0) - (level?.currentLevelXp ?? 0))} XP</span><span>{Math.max(0, (level?.nextLevelXp ?? 100) - (level?.currentLevelXp ?? 0))} XP</span></div><Progress value={level?.progressPercent ?? 0} className="h-2.5 bg-white/15 [&>div]:bg-[#D4A854]" /><p className="mt-3 text-xs text-[#B8C7C5]">完成移動、每日任務與成就即可持續獲得經驗值。</p></div></CardContent></Card><Card className="border-[#E7E1D7] bg-white"><CardContent className="p-7"><div className="flex items-center justify-between"><div><p className="text-xs font-semibold tracking-[0.16em] text-[#B7791F]">COLLECTION</p><h2 className="mt-2 font-serif text-2xl">成就陳列室</h2></div><span className="rounded-full bg-[#F7F3EA] px-3 py-1 text-xs font-semibold text-[#B7791F]">{dashboard?.achievements.length ?? 0} 枚</span></div><div className="mt-6 grid gap-3 sm:grid-cols-2">{Object.entries(achievementCatalog).map(([key, achievement]) => { const unlocked = unlockedKeys.has(key); const Icon = getIcon(achievement.icon); return <div key={key} className={`flex items-center gap-3 rounded-2xl border p-3.5 ${unlocked ? "border-[#D4A854]/35 bg-[#FFFCF5]" : "border-[#ECE6DB] bg-[#FAF9F6] opacity-55 grayscale"}`}><span className={`grid h-9 w-9 place-items-center rounded-xl ${unlocked ? "bg-[#F7E6BA] text-[#B7791F]" : "bg-[#E7E8E6] text-[#718096]"}`}><Icon className="h-4 w-4" /></span><div><p className="text-sm font-semibold">{achievement.title}</p><p className="mt-0.5 text-[11px] leading-4 text-[#718096]">{achievement.description}</p></div></div>; })}</div></CardContent></Card></div></section>
        )}

        {!dashboardQuery.isLoading && view === "history" && <ExportPrivacyNotice />}
        {!dashboardQuery.isLoading && view === "history" && <PrivacyMaskWorkspace path={selectedPath} masks={privacyMasks} onCreate={handleCreatePrivacyMask} onDelete={handleDeletePrivacyMask} saving={createPrivacyMaskMutation.isPending} deletingId={deletingMaskId} />}

        {!dashboardQuery.isLoading && view === "history" && (
          <section className="space-y-7"><div><p className="text-xs font-semibold tracking-[0.16em] text-[#B7791F] uppercase">Movement archive</p><h1 className="mt-2 font-serif text-4xl tracking-tight">每一段路，都有被記住的價值。</h1></div><div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]"><Card className="order-2 border-[#E7E1D7] bg-white xl:order-1"><CardContent className="p-2"><TrailMap rawPoints={selectedPath} snappedPoints={selectedPath} className="h-[460px]" emptyLabel="從右側選擇一段已收錄的行程，回看當時的足跡。" />{selectedJourney && <div className="m-2 rounded-[1.25rem] border border-[#E7E1D7] bg-[#FFFCF5] p-5"><div className="flex flex-col gap-5"><div><p className="text-xs font-semibold tracking-[0.14em] text-[#B7791F]">SHARE THIS TRAIL</p><h2 className="mt-2 font-serif text-2xl">帶著這段足跡，繼續前進。</h2><p id="journey-export-help" className="mt-2 text-xs leading-5 text-[#718096]">PNG 會產生社群分享圖；GPX 可匯入支援標準軌跡格式的地圖或運動服務。</p></div><div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><p className="mb-2 text-[10px] font-bold tracking-[0.14em] text-[#718096]">分享圖片比例</p><div role="group" aria-label="選擇分享圖片比例" className="flex flex-wrap gap-2">{socialShareFormats.map(format => { const selected = shareImageFormat === format; return <Button key={format} type="button" size="sm" variant="outline" aria-pressed={selected} onClick={() => setShareImageFormat(format)} className={`min-h-10 border px-3 text-xs transition-all ${selected ? "border-[#B7791F] bg-[#102A43] text-[#F7F3EA] shadow-sm hover:bg-[#17485A] hover:text-white" : "border-[#D9D3C7] bg-white/70 text-[#52616E] hover:border-[#D4A854] hover:bg-[#FFF8E7]"}`}><span aria-hidden="true" className={`mr-2 inline-block rounded-[2px] border ${format === "story" ? "h-5 w-3" : format === "post" ? "h-5 w-4" : "h-4 w-4"}`} />{shareImageFormats[format].label}<span className="ml-1 text-[10px] opacity-70">{shareImageFormats[format].aspectLabel}</span></Button>; })}</div></div><div aria-label="匯出此行程" className="flex flex-wrap gap-2"><Button onClick={handleImageExport} disabled={exporting !== null} className="bg-[#102A43]"><ImageDown aria-hidden="true" className={`mr-2 h-4 w-4 ${exporting === "image" ? "animate-pulse" : ""}`} />{exporting === "image" ? "產生圖片中" : `匯出 ${shareImageFormats[shareImageFormat].label}`}</Button><Button onClick={handleGpxExport} disabled={exporting !== null} aria-describedby="journey-export-help" variant="outline" className="border-[#D9D3C7]"><Download aria-hidden="true" className={`mr-2 h-4 w-4 ${exporting === "gpx" ? "animate-pulse" : ""}`} />{exporting === "gpx" ? "建立 GPX 中" : "下載 GPX"}</Button></div></div></div></div>}</CardContent></Card><aside className="order-1 xl:order-2"><Card className="border-[#E7E1D7] bg-white"><CardContent className="p-5"><div className="mb-3 flex items-center justify-between"><h2 className="font-serif text-2xl">足跡清單</h2><Badge variant="outline" className="border-[#D9D3C7]">{dashboard?.recentJourneys.length ?? 0} 趟</Badge></div>{dashboard?.recentJourneys.length ? <div className="max-h-[400px] space-y-2 overflow-y-auto pr-1">{dashboard.recentJourneys.map(journey => <button key={journey.id} onClick={() => setSelectedJourneyId(journey.id)} aria-pressed={selectedJourneyId === journey.id} className={`w-full rounded-2xl border p-4 text-left transition-all ${selectedJourneyId === journey.id ? "border-[#D4A854]/60 bg-[#FFFCF5] shadow-sm" : "border-transparent hover:border-[#E7E1D7] hover:bg-[#FAF9F6]"}`}><div className="flex items-start justify-between"><div><p className="text-sm font-semibold">{formatShortDate(journey.startedAt)}</p><p className="mt-1 text-xs text-[#718096]">{formatDuration(journey.durationSeconds)} · 平均 {formatSpeed(journey.avgSpeedKmhX100)}</p></div><p className="font-serif text-lg text-[#B7791F]">{formatDistance(journey.distanceMeters)}</p></div></button>)}</div> : <div className="rounded-2xl bg-[#F7F3EA] p-5 text-sm leading-6 text-[#718096]">還沒有已收錄的足跡。完成第一趟追蹤，這裡便會成為你的移動檔案。</div>}</CardContent></Card></aside></div></section>
        )}
      </main>
    </div>
  );
}
