export function formatDistance(meters: number, precision = 2) {
  if (meters < 1_000) return `${Math.round(meters)} m`;
  return `${(meters / 1_000).toFixed(precision)} km`;
}

export function formatDuration(seconds: number) {
  const hours = Math.floor(seconds / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  const remainingSeconds = seconds % 60;
  if (hours > 0) return `${hours} 小時 ${minutes} 分`;
  if (minutes > 0) return `${minutes} 分 ${remainingSeconds.toString().padStart(2, "0")} 秒`;
  return `${remainingSeconds} 秒`;
}

export function formatSpeed(kmhX100: number) {
  return `${(kmhX100 / 100).toFixed(1)} km/h`;
}

export function formatShortDate(date: Date | string) {
  return new Intl.DateTimeFormat("zh-TW", { month: "short", day: "numeric", weekday: "short" }).format(
    new Date(date),
  );
}

export function getLocalActivityDate() {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}
