import type {
  DailySummary,
  LoggedPayload,
  ReminderPayload,
  Settings,
  Snapshot,
  UpdateEvent,
  UpdateInfo,
} from "./types";

export interface BackendEvents {
  snapshot: (s: Snapshot) => void;
  logged: (p: LoggedPayload) => void;
  reminder: (r: ReminderPayload) => void;
  summary: (s: DailySummary) => void;
  navigate: (view: string) => void;
  update: (e: UpdateEvent) => void;
}

/**
 * Everything the UI can ask of the desktop shell. Implemented by the Tauri
 * bridge in the app and by an in-browser mock for `npm run dev` previews.
 */
export interface Backend {
  readonly isNative: boolean;
  getSnapshot(): Promise<Snapshot>;
  logDrink(amountMl: number, drinkType?: string): Promise<void>;
  undoLast(): Promise<boolean>;
  deleteDrink(id: number): Promise<boolean>;
  updateSettings(settings: Settings): Promise<Snapshot>;
  snooze(minutes?: number): Promise<void>;
  dismissReminder(): Promise<void>;
  pauseReminders(minutes: number | null): Promise<void>;
  resumeReminders(): Promise<void>;
  /** Resolves to true when the island sits low on screen and grows upward. */
  setIslandFrame(width: number, height: number, interactive: boolean): Promise<boolean>;
  hideIsland(minutes: number | null): Promise<void>;
  resetIslandPosition(): Promise<void>;
  getSummary(day?: string): Promise<DailySummary>;
  quit(): Promise<void>;
  /** Resolves to the new version, or null when already up to date. */
  checkForUpdate(): Promise<UpdateInfo | null>;
  installUpdate(): Promise<void>;
  startDragging(): Promise<void>;
  subscribe(handlers: BackendEvents): Promise<() => void>;
}

export const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

async function createTauriBackend(): Promise<Backend> {
  const { invoke } = await import("@tauri-apps/api/core");
  const { listen } = await import("@tauri-apps/api/event");
  const { getCurrentWindow } = await import("@tauri-apps/api/window");

  return {
    isNative: true,
    getSnapshot: () => invoke("get_snapshot"),
    logDrink: async (amountMl, drinkType) => {
      await invoke("log_drink", { amountMl, drinkType });
    },
    undoLast: () => invoke("undo_last"),
    deleteDrink: (id) => invoke("delete_drink", { id }),
    updateSettings: (settings) => invoke("update_settings", { settings }),
    snooze: (minutes) => invoke("snooze", { minutes }),
    dismissReminder: () => invoke("dismiss_reminder"),
    pauseReminders: (minutes) => invoke("pause_reminders", { minutes }),
    resumeReminders: () => invoke("resume_reminders"),
    setIslandFrame: (width, height, interactive) =>
      invoke("set_island_frame", { width, height, interactive }),
    hideIsland: (minutes) => invoke("hide_island", { minutes }),
    resetIslandPosition: () => invoke("reset_island_position"),
    getSummary: (day) => invoke("get_summary", { day }),
    quit: () => invoke("quit_app"),
    checkForUpdate: () => invoke("check_for_update"),
    installUpdate: () => invoke("install_update"),
    startDragging: () => getCurrentWindow().startDragging(),
    async subscribe(h) {
      const offs = await Promise.all([
        listen<Snapshot>("minums://snapshot", (e) => h.snapshot(e.payload)),
        listen<LoggedPayload>("minums://logged", (e) => h.logged(e.payload)),
        listen<ReminderPayload>("minums://reminder", (e) => h.reminder(e.payload)),
        listen<DailySummary>("minums://summary", (e) => h.summary(e.payload)),
        listen<string>("minums://navigate", (e) => h.navigate(e.payload)),
        listen<UpdateEvent>("minums://update", (e) => h.update(e.payload)),
      ]);
      return () => offs.forEach((off) => off());
    },
  };
}

let instance: Promise<Backend> | null = null;

export function getBackend(): Promise<Backend> {
  instance ??= isTauri
    ? createTauriBackend()
    : import("./mockBackend").then((m) => m.createMockBackend());
  return instance;
}
