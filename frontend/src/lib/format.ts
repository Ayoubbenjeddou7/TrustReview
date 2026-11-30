import { formatEther } from "ethers";

/** "150000000000000000" -> "0,15" (French decimal comma, trailing zeros trimmed) */
export function eth(wei: string | bigint | null | undefined, maxDecimals = 4): string {
  if (wei == null) return "0";
  const s = formatEther(BigInt(wei));
  const [int, dec = ""] = s.split(".");
  const trimmed = dec.slice(0, maxDecimals).replace(/0+$/, "");
  return trimmed ? `${int},${trimmed}` : int;
}

export const shortHash = (h: string | null | undefined, head = 6, tail = 4) =>
  !h ? "—" : h.length <= head + tail + 2 ? h : `${h.slice(0, head + 2)}…${h.slice(-tail)}`;

export const shortAddress = (a: string | null | undefined) => shortHash(a, 4, 4);

const dateFmt = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric" });
const dateTimeFmt = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const monthFmt = new Intl.DateTimeFormat("fr-FR", { month: "short" });

export const date = (d: string | Date | null | undefined) => (d ? dateFmt.format(new Date(d)) : "—");
export const dateTime = (d: string | Date | null | undefined) => (d ? dateTimeFmt.format(new Date(d)) : "—");
export const monthLabel = (ym: string) => monthFmt.format(new Date(`${ym}-01T12:00:00`)).replace(".", "");

export function relative(d: string | Date): string {
  const diff = (new Date(d).getTime() - Date.now()) / 1000;
  const abs = Math.abs(diff);
  const rtf = new Intl.RelativeTimeFormat("fr", { numeric: "auto" });
  if (abs < 60) return rtf.format(Math.round(diff), "second");
  if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
  return rtf.format(Math.round(diff / 86400), "day");
}

export const rating = (avg: number | null) => (avg === null ? "—" : avg.toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }));

/** UTF-8 size, the unit the contract limits (an "é" counts for 2). */
export const utf8Bytes = (s: string) => new TextEncoder().encode(s).length;

export const REASON_LABEL: Record<string, string> = {
  ABUSE: "Propos injurieux",
  PERSONAL_DATA: "Données personnelles",
  SPAM: "Spam / publicité",
  OFF_TOPIC: "Hors sujet",
};

/** Contract enum index of a hide reason (TrustReview.sol HideReason). */
export const REASON_INDEX: Record<string, number> = { ABUSE: 1, PERSONAL_DATA: 2, SPAM: 3, OFF_TOPIC: 4 };
