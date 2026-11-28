import { useQueryClient } from "@tanstack/react-query";
import {
  getGetAppQueryKey,
  getGetManifestSummaryQueryKey,
  getGetVersionsQueryKey,
  getListAppsQueryKey,
} from "@workspace/api-client-react";

export function errStatus(e: unknown): number | undefined {
  if (e && typeof e === "object" && "status" in e && typeof (e as { status: unknown }).status === "number") {
    return (e as { status: number }).status;
  }
  return undefined;
}

export function errMsg(e: unknown, fallback = "Something went wrong."): string {
  if (!e) return fallback;
  if (typeof e === "object" && e && "data" in e) {
    const data = (e as { data: unknown }).data;
    if (data && typeof data === "object") {
      for (const k of ["error", "message", "detail"]) {
        const v = (data as Record<string, unknown>)[k];
        if (typeof v === "string" && v.trim()) return v;
      }
    }
    if (typeof data === "string" && data.trim()) return data;
  }
  if (e instanceof Error && e.message) return e.message;
  return fallback;
}

export function useInvalidateApps() {
  const qc = useQueryClient();
  return (id?: string) => {
    qc.invalidateQueries({ queryKey: getListAppsQueryKey() });
    qc.invalidateQueries({ queryKey: getGetManifestSummaryQueryKey() });
    if (id) {
      qc.invalidateQueries({ queryKey: getGetAppQueryKey(id) });
      qc.invalidateQueries({ queryKey: getGetVersionsQueryKey(id) });
    }
  };
}

export const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

export function apiUrl(path: string) {
  return `${basePath}/api${path}`.replace(/^\/\//, "/");
}

export const PENDING_PROMPT_KEY = "manifest.pendingPrompt";

export function relTime(iso: string) {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "";
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d} d ago`;
  return new Date(iso).toLocaleDateString();
}
