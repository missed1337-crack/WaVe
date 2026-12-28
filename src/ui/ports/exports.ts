import { toSnapshot } from "@/engine/snapshot";
import type { Track } from "@/engine/types";
import { useEffect, useState } from "react";
import { CORE_BASE_URL } from "@/engine/boot";
import { kickDownloads } from "@/engine/index";
import { createLocalClient, downloadProgress, type DownloadView } from "@/local/client";
import { translate } from "@/i18n";
import { useToastStore } from "@/ui/feedback/toastStore";
import { onWeb, phone } from "./platform";
import { refreshSavedSongs } from "./savedSongs";
import type { SaveDocumentRequest, SaveFilesRequest } from "@/shell/nuvoShell";

export type { SaveDocumentRequest, SaveFilesRequest };

const client = createLocalClient(CORE_BASE_URL);
const POLL_MS = 1000;
const ERROR_MS = 6000;
const started = new Set<() => void>();
let lastError: { text: string; at: number } | null = null;

function poke(): void {
  started.forEach((listener) => listener());
  void refreshSavedSongs();
}

function remember(error: string | null): string | null {
  if (error) {
    lastError = { text: error, at: Date.now() };
    poke();
  }
  return error;
}

export type SaveFormat = SaveFilesRequest["format"];
const FORMAT_KEY = "nuvo.saveFormat";

export function saveFormat(): SaveFormat {
  try {
    return localStorage.getItem(FORMAT_KEY) === "mp3" ? "mp3" : "original";
  } catch {
    return "original";
  }
}

export function setSaveFormat(format: SaveFormat): void {
  try {
    localStorage.setItem(FORMAT_KEY, format);
  } catch {
    // private storage off: saves stay in the original format
  }
}

/** One song: says that it started and how it ended, and never makes a second copy. */
export async function saveSong(track: Track): Promise<void> {
  if (starting.has(track.id)) return;
  starting.add(track.id);
  try {
    const result = await window.nuvoShell?.saveAsFiles({ trackIds: [track.id], tracks: [toSnapshot(track)], label: track.title, playlistFile: false, onlyNew: true, format: saveFormat() });
    if (!result) return;
    if ("error" in result) {
      if (result.error === ALL_SAVED) tell(translate("ui.export.one_there"), "success", track.title);
      else tell(translate("ui.export.all_failed"), "error", result.error);
      return;
    }
    kickDownloads();
    poke();
    tell(translate("ui.export.one_started"), "info", track.title);
    void follow(result.jobId, track.title);
  } finally {
    starting.delete(track.id);
  }
}

const ALL_SAVED = "every song is already saved in this folder";

function tell(message: string, variant: "success" | "error" | "info", description?: string): void {
  useToastStore.getState().show({ message, variant, description });
}

/** The folder and the space are the person's to mend; a song no service gives is said in other words. */
function because(reason: string | null | undefined, otherwise?: string): string | undefined {
  if (!reason) return otherwise;
  if (reason.startsWith("not enough free space")) return translate("ui.export.why_space");
  if (reason.startsWith("cannot write") || reason.startsWith("the folder")) return translate("ui.export.why_folder");
  if (reason === "the track could not be fetched") return translate("ui.export.why_source");
  return otherwise;
}

/** Says how a long save ended, wherever the page is by then. */
async function follow(jobId: string, title?: string): Promise<void> {
  for (;;) {
    await new Promise((resolve) => setTimeout(resolve, POLL_MS * 2));
    const jobs = await client.downloads().catch(() => null);
    if (!jobs) continue;
    const job = jobs.find((item) => item.id === jobId);
    if (job?.status === "running") continue;
    void refreshSavedSongs();
    if (job?.status !== "done") return;
    if (title !== undefined) {
      if (job.failed === 0) tell(translate("ui.export.one_done"), "success", title);
      else tell(translate("ui.export.one_failed"), "error", because(job.reason, title));
      return;
    }
    if (job.failed === 0) tell(translate("ui.export.all_done", { done: job.done }), "success");
    else tell(translate("ui.export.all_partly", { done: job.done, failed: job.failed }), job.done === 0 ? "error" : "info", because(job.reason, onWeb ? undefined : translate("ui.export.all_again")));
    return;
  }
}

const starting = new Set<string>();

/** A whole list of songs at once. Pressed again, it takes only the songs that are not in the folder yet. */
export async function saveAll({ tracks, ...request }: { label: string; tracks?: Track[]; playlistId?: string; liked?: boolean }): Promise<void> {
  // a second press before the counter shows is the same wish
  if (starting.has(request.label)) return;
  starting.add(request.label);
  try {
    await startAll(request, tracks);
  } finally {
    starting.delete(request.label);
  }
}

async function startAll(request: { label: string; playlistId?: string; liked?: boolean }, tracks?: Track[]): Promise<void> {
  const known = tracks ? { trackIds: tracks.map((track) => track.id), tracks: tracks.map(toSnapshot) } : {};
  const result = await window.nuvoShell?.saveAsFiles({ ...request, ...known, playlistFile: true, onlyNew: true, format: saveFormat() });
  if (!result) return;
  if ("error" in result) {
    if (result.error === ALL_SAVED) tell(translate("ui.export.all_there"), "success");
    else tell(translate("ui.export.all_failed"), "error", result.error);
    return;
  }
  kickDownloads();
  poke();
  await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  tell(translate("ui.export.all_started"), "info", translate(onWeb ? "ui.export.all_web" : phone ? "ui.export.all_phone" : "ui.export.all_desktop"));
  void follow(result.jobId);
}

/** The save of the list with this name, while it runs. */
export function useListSave(label: string): { done: number; total: number; cancel(): void } | null {
  const job = useDownloadProgress()?.jobs.find((item) => item.label === label);
  if (!job) return null;
  return { done: job.done + job.failed, total: job.total, cancel: () => void client.cancelDownload(job.id).then(poke) };
}

export async function exportDocument(request: SaveDocumentRequest): Promise<string | null> {
  const result = await window.nuvoShell?.saveDocument(request);
  return remember(result && "error" in result ? result.error : null);
}

export async function cancelSaves(): Promise<void> {
  const jobs = await client.downloads();
  await Promise.all(jobs.filter((job) => job.status === "running").map((job) => client.cancelDownload(job.id)));
  poke();
}

export interface DownloadState {
  done: number;
  total: number;
  jobs: DownloadView[];
  error: string | null;
}

export function useDownloadProgress(): DownloadState | null {
  const [progress, setProgress] = useState<{ done: number; total: number; jobs: DownloadView[] } | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const restart = () => setTick((n) => n + 1);
    started.add(restart);
    return () => void started.delete(restart);
  }, []);
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = () =>
      client.downloads().then(
        (jobs) => {
          if (!live) return;
          const next = downloadProgress(jobs);
          setProgress(next && { ...next, jobs: jobs.filter((job) => job.status === "running") });
          if (next) timer = setTimeout(read, POLL_MS);
        },
        () => undefined,
      );
    void read();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [tick]);
  const errorAt = lastError?.at ?? 0;
  const error = lastError && Date.now() - errorAt < ERROR_MS ? lastError.text : null;
  useEffect(() => {
    if (!errorAt) return;
    const timer = setTimeout(() => setTick((n) => n + 1), Math.max(0, errorAt + ERROR_MS - Date.now()));
    return () => clearTimeout(timer);
  }, [errorAt]);
  if (!progress && !error) return null;
  return { done: progress?.done ?? 0, total: progress?.total ?? 0, jobs: progress?.jobs ?? [], error };
}
