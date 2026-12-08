import { format } from "date-fns"

/** PDF reports omit decorative emoji; the source records remain untouched. */
export function pdfText(value: string, trim = true): string {
  const cleaned = value.normalize("NFC")
    .replace(/\p{Extended_Pictographic}|\p{Regional_Indicator}|[\u{1F3FB}-\u{1F3FF}]|\uFE0E|\uFE0F|\u200D|\u20E3/gu, "")
    .replace(/[\u2010-\u2015]/g, "-").replace(/[\t ]+/g, " ")
  if (!cleaned.trim() && value.trim()) return "-"
  return trim ? cleaned.trim() || "-" : cleaned
}
export function reportFilename(type: "personal" | "group" | "vault", subject: string, now = new Date()) {
  const slug = pdfText(subject).normalize("NFKC").replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 70).toLowerCase() || "records"
  return `SplitXL-${type === "group" ? "split" : type === "vault" ? "savings-goal" : type}-${slug}-${format(now, "yyyy-MM-dd_HH-mm-ssxx")}.pdf`
}
export function reportDateTime(value: string) {
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? value : format(parsed, "dd MMM yyyy, HH:mm")
}
export function generatedTime(value: string) { return format(new Date(value), "dd MMM yyyy, HH:mm:ss xxx") }
