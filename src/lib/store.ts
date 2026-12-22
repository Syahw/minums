// Tiny global store (no dependency): the snapshot from the shell plus the
// island's presentation state. Components read with `useStore(selector)`.

import { useSyncExternalStore } from "react";
import { charmById, isMystery } from "../charms/catalog";
import type { Backend } from "./backend";
import type { DailySummary, LoggedPayload, ReminderPayload, Snapshot, UpdateEvent, UpdateInfo } from "./types";

export type Mode = "compact" | "quick" | "reminder" | "logged" | "summary" | "dashboard";
export type Tab = "today" | "insights" | "awards" | "settings";

export interface Toast {
  id: number;
  text: string;
  achievement?: string;
}

export type UpdateUI =
  | { state: "idle" }
  | { state: "checking" }
  | { state: "upToDate" }
  | { state: "available"; info: UpdateInfo }
  | { state: "downloading"; pct: number | null }
  | { state: "installing" }
  | { state: "failed"; message: string };

export interface UIState {
  backend: Backend | null;
  snapshot: Snapshot | null;
  mode: Mode;
  tab: Tab;
  reminder: ReminderPayload | null;
  logged: LoggedPayload | null;
  /** Bumped on every log so views can replay their animation. */
  loggedKey: number;
  /** Bumped when the goal is reached with the dashboard open: confetti. */
  partyKey: number;
  /** Bumped when the island shows that the goal was reached: rings spread from it. */
  rippleKey: number;
  summary: DailySummary | null;
  toast: Toast | null;
  update: UpdateUI;
}

let state: UIState = {
  backend: null,
  snapshot: null,
  mode: "compact",
  tab: "today",
  reminder: null,
  logged: null,
  loggedKey: 0,
  partyKey: 0,
  rippleKey: 0,
  summary: null,
  toast: null,
  update: { state: "idle" },
};

const listeners = new Set<() => void>();

export function getState() {
  return state;
}

export function setState(patch: Partial<UIState> | ((s: UIState) => Partial<UIState>)) {
  const next = typeof patch === "function" ? patch(state) : patch;
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useStore<T>(selector: (s: UIState) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state));
}

/** Call the backend, swallowing (and logging) failures so the UI never wedges. */
export async function call<T>(fn: (b: Backend) => Promise<T>): Promise<T | undefined> {
  const b = state.backend;
  if (!b) return undefined;
  try {
    return await fn(b);
  } catch (e) {
    console.error("[minums]", e);
    showToast(typeof e === "string" ? e : "Something went wrong");
    return undefined;
  }
}

let toastId = 0;
export function showToast(text: string, achievement?: string) {
  const id = ++toastId;
  setState({ toast: { id, text, achievement } });
  window.setTimeout(() => {
    if (state.toast?.id === id) setState({ toast: null });
  }, achievement ? 3200 : 2200);
}

// ── island flow ─────────────────────────────────────────────────────────

export function setMode(mode: Mode) {
  if (state.mode !== mode) setState({ mode });
}

export function collapse() {
  setMode("compact");
}

export function openDashboard(tab: Tab = "today") {
  setState({ mode: "dashboard", tab });
}

/** Clicking the compact island: answer a pending reminder or open quick log. */
export function expandFromCompact() {
  const snap = state.snapshot;
  if (snap?.reminder.pending) {
    setState({
      mode: "reminder",
      reminder: state.reminder ?? {
        title: "Time for a little hydration!",
        body: "",
        suggestedMl: snap.suggestedMl,
        kind: "regular",
      },
    });
  } else {
    setMode("quick");
  }
}

export function onReminder(r: ReminderPayload) {
  if (state.mode === "dashboard") {
    setState({ reminder: r });
    showToast(r.title);
  } else {
    setState({ mode: "reminder", reminder: r });
  }
}

export function onLogged(p: LoggedPayload) {
  setState((s) => ({ logged: p, loggedKey: s.loggedKey + 1, reminder: null }));
  if (state.mode === "dashboard") {
    if (p.goalReached) setState((s) => ({ partyKey: s.partyKey + 1 }));
    const charm = (p.charms ?? []).map(charmById).find((c) => c);
    const news: [string, string?][] = [];
    if (p.goalReached) news.push(["Goal reached — beautifully done 🎉"]);
    else if (p.unlocked.length) news.push(["Achievement unlocked", p.unlocked[0]]);
    if (charm) news.push([`${isMystery(charm) ? "Mystery charm revealed" : "New charm"}: ${charm.name}`]);
    news.forEach((n, i) => (i ? window.setTimeout(() => showToast(...n), 2400) : showToast(...n)));
  } else {
    setMode("logged");
  }
}

export function onSummary(s: DailySummary) {
  if (state.mode === "compact") setState({ mode: "summary", summary: s });
}

export function onNavigate(view: string) {
  if (view === "settings") openDashboard("settings");
  else if (view === "dashboard") openDashboard("today");
  else if (view === "compact") collapse();
}

// ── updates ─────────────────────────────────────────────────────────────

export function onUpdate(e: UpdateEvent) {
  switch (e.state) {
    case "available":
      setState({ update: { state: "available", info: e.info } });
      break;
    case "downloading":
      setState({ update: { state: "downloading", pct: e.total ? Math.min(100, Math.round((e.downloaded / e.total) * 100)) : null } });
      break;
    case "installing":
      setState({ update: { state: "installing" } });
      break;
    case "upToDate":
      setState({ update: { state: "upToDate" } });
      break;
    case "failed":
      setState({ update: { state: "failed", message: e.message } });
      break;
  }
}

/** Manual "Check for updates". Failures (offline, no release yet) are shown inline. */
export async function checkForUpdate() {
  const b = state.backend;
  if (!b || state.update.state === "checking" || state.update.state === "downloading") return;
  setState({ update: { state: "checking" } });
  try {
    const info = await b.checkForUpdate();
    setState({ update: info ? { state: "available", info } : { state: "upToDate" } });
  } catch (e) {
    setState({ update: { state: "failed", message: friendlyUpdateError(e) } });
  }
}

export async function installUpdate() {
  const b = state.backend;
  if (!b || state.update.state !== "available") return;
  setState({ update: { state: "downloading", pct: 0 } });
  try {
    await b.installUpdate(); // the app relaunches on success
  } catch (e) {
    setState({ update: { state: "failed", message: friendlyUpdateError(e) } });
  }
}

function friendlyUpdateError(e: unknown) {
  const msg = String(e);
  if (/network|dns|connect|resolve|timed out|offline|request/i.test(msg)) return "Couldn't reach the update server.";
  return msg.length > 90 ? "Couldn't check for updates." : msg;
}
