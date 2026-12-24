/** Client-safe formatting helpers shared across pages. */

const DATE_OPTS: Intl.DateTimeFormatOptions = {
  day: "numeric",
  month: "short",
  year: "numeric",
};

export function formatDate(value?: string | Date | null): string {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-GB", DATE_OPTS);
}

export function formatDateTime(value?: string | Date | null): string {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return `${date.toLocaleDateString("en-GB", DATE_OPTS)}, ${date.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
  })}`;
}

export function formatTime(value?: string | Date | null): string {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

export function timeAgo(value?: string | Date | null): string {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  const seconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? "" : "s"} ago`;
  return formatDate(date);
}

export function toLocalInput(value?: string | Date | null): string {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

export type TimeLeft = {
  label: string;
  expired: boolean;
  soon: boolean;
  ms: number;
};

export function timeLeft(until?: string | Date | null, now = Date.now()): TimeLeft {
  if (!until) return { label: "—", expired: true, soon: false, ms: 0 };
  const date = until instanceof Date ? until : new Date(until);
  const ms = date.getTime() - now;
  if (Number.isNaN(ms)) return { label: "—", expired: true, soon: false, ms: 0 };
  if (ms <= 0) return { label: "Expired", expired: true, soon: false, ms: 0 };
  const minutes = Math.floor(ms / 60000);
  if (minutes < 60) {
    return { label: `${Math.max(1, minutes)} min left`, expired: false, soon: minutes <= 60, ms };
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    const rest = minutes % 60;
    return {
      label: `${hours}h${rest ? ` ${rest}m` : ""} left`,
      expired: false,
      soon: hours < 3,
      ms,
    };
  }
  const days = Math.floor(hours / 24);
  return { label: `${days} day${days === 1 ? "" : "s"} left`, expired: false, soon: false, ms };
}

export function humanizeStatus(status?: string | null): string {
  if (!status) return "—";
  return status
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function initials(name?: string | null): string {
  if (!name) return "K";
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p.charAt(0).toUpperCase()).join("") || "K";
}

export function km(value?: number | null): string {
  if (value === undefined || value === null) return "—";
  if (value < 1) return `${Math.round(value * 1000)} m`;
  return `${value.toFixed(1)} km`;
}
