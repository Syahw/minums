import type {
  Bottle,
  BottlePatch,
  BottleProfile,
  CharmDesign,
  CharmSet,
  DailySummary,
  DayReport,
  InsightOverview,
  InsightPeriod,
  IslandHit,
  IslandLayout,
  NewBottle,
  LoggedPayload,
  PeriodReport,
  ReminderPayload,
  Settings,
  Snapshot,
  UpdateEvent,
  UpdateInfo, RewardsBoard } from "./types";

export interface BackendEvents {
  snapshot: (s: Snapshot) => void;
  logged: (p: LoggedPayload) => void;
  reminder: (r: ReminderPayload) => void;
  summary: (s: DailySummary) => void;
  navigate: (view: string) => void;
  update: (e: UpdateEvent) => void;
  /** The Studio was asked to try on a charm: fetch it with `takeStudioRequest`. */
  studioRequest?: () => void;
}

/**
 * Everything the UI can ask of the desktop shell. Implemented by the Tauri
 * bridge in the app and by an in-browser mock for `npm run dev` previews.
 */
export interface Backend {
  readonly isNative: boolean;
  getSnapshot(): Promise<Snapshot>;
  /**
   * `fromBottle` (default true) takes the drink from the active bottle, if any;
   * it's then logged as what the bottle holds, whatever `drinkType` says.
   */
  logDrink(amountMl: number, drinkType?: string, fromBottle?: boolean): Promise<void>;
  undoLast(): Promise<boolean>;
  deleteDrink(id: number): Promise<boolean>;
  updateSettings(settings: Settings): Promise<Snapshot>;
  snooze(minutes?: number): Promise<void>;
  dismissReminder(): Promise<void>;
  pauseReminders(minutes: number | null): Promise<void>;
  resumeReminders(): Promise<void>;
  /**
   * Report where the island is drawn (the native window lets the mouse through
   * everywhere else) and whether it takes keyboard input. Resolves to the
   * layout to draw with, or null in the browser preview.
   */
  setIslandHit(hit: IslandHit, interactive: boolean): Promise<IslandLayout | null>;
  /** Layout changes (drags, display changes) and native hover over the island. */
  onIsland(h: { layout: (l: IslandLayout) => void; hover: (inside: boolean) => void }): Promise<() => void>;
  hideIsland(minutes: number | null): Promise<void>;
  resetIslandPosition(): Promise<void>;
  getSummary(day?: string): Promise<DailySummary>;
  quit(): Promise<void>;
  /** Resolves to the new version, or null when already up to date. */
  checkForUpdate(): Promise<UpdateInfo | null>;
  installUpdate(): Promise<void>;
  /** Open (or focus) the Bottle Studio window, optionally to try on an earned charm. */
  openStudio(charm?: string): Promise<void>;
  /** The charm the Studio was asked to try on, if any (each request is handed out once). */
  takeStudioRequest(): Promise<string | null>;

  // Bottles (contents are separate from intake; the snapshot carries the list).
  createBottle(bottle: NewBottle): Promise<Bottle>;
  /** Keep an imported .glb as a bottle. */
  importBottle(name: string, glb: ArrayBuffer): Promise<Bottle>;
  updateBottle(id: number, patch: BottlePatch): Promise<Bottle>;
  refillBottle(id: number): Promise<Bottle>;
  setActiveBottle(id: number | null): Promise<void>;
  /** Also deletes a scan's photos and model, or an imported model file. */
  deleteBottle(id: number): Promise<void>;
  /** The 3D model of a scanned or imported bottle. */
  bottleModel(id: number): Promise<ArrayBuffer>;
  /** Remember the shape measured from a bottle's model (for 2D drawings). */
  setBottleProfile(id: number, profile: BottleProfile): Promise<void>;
  /** "Not from my bottle": the drink still counts; its water goes back. */
  detachDrink(drinkId: number): Promise<boolean>;

  // Charm designs (the snapshot's bottles carry the one each is wearing).
  charmDesigns(bottleId: number): Promise<CharmDesign[]>;
  /** Save into design `id`, or as a new design the bottle wears (`id` null). */
  saveCharmDesign(bottleId: number, id: number | null, design: CharmSet, name?: string): Promise<CharmDesign>;
  renameCharmDesign(id: number, name: string): Promise<CharmDesign>;
  /** A copy, not worn, named "… copy". */
  duplicateCharmDesign(id: number): Promise<CharmDesign>;
  /** If it was worn, the bottle wears its most recently changed other design. */
  deleteCharmDesign(id: number): Promise<void>;
  /** Wear a design, or none. */
  activateCharmDesign(bottleId: number, id: number | null): Promise<void>;
  /** Clear the "New" badge on newly earned charms. */
  markCharmsSeen(ids: string[]): Promise<void>;
  /** All-time numbers and "Your Hydration Patterns". */
  insightsOverview(): Promise<InsightOverview>;
  /** Challenges, seasons, collections and challenge history. */
  rewardsBoard(): Promise<RewardsBoard>;
  /** A week, month or longer stretch containing `anchor` (default today). */
  insightsPeriod(period: InsightPeriod, anchor?: string): Promise<PeriodReport>;
  /** One day in detail (default today). */
  insightsDay(day?: string): Promise<DayReport>;
  /** Save a share card (png, mp4 or webm) and show it in the file manager. Returns its file name. */
  saveShare(ext: string, data: ArrayBuffer): Promise<string>;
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
    logDrink: async (amountMl, drinkType, fromBottle) => {
      await invoke("log_drink", { amountMl, drinkType, fromBottle });
    },
    undoLast: () => invoke("undo_last"),
    deleteDrink: (id) => invoke("delete_drink", { id }),
    updateSettings: (settings) => invoke("update_settings", { settings }),
    snooze: (minutes) => invoke("snooze", { minutes }),
    dismissReminder: () => invoke("dismiss_reminder"),
    pauseReminders: (minutes) => invoke("pause_reminders", { minutes }),
    resumeReminders: () => invoke("resume_reminders"),
    setIslandHit: (hit, interactive) => invoke("set_island_hit", { hit, interactive }),
    async onIsland(h) {
      const offs = await Promise.all([
        listen<IslandLayout>("minums://island-layout", (e) => h.layout(e.payload)),
        listen<boolean>("minums://island-hover", (e) => h.hover(e.payload)),
      ]);
      return () => offs.forEach((off) => off());
    },
    hideIsland: (minutes) => invoke("hide_island", { minutes }),
    resetIslandPosition: () => invoke("reset_island_position"),
    getSummary: (day) => invoke("get_summary", { day }),
    quit: () => invoke("quit_app"),
    checkForUpdate: () => invoke("check_for_update"),
    installUpdate: () => invoke("install_update"),
    openStudio: (charm) => invoke("open_studio", { charm: charm ?? null }),
    takeStudioRequest: () => invoke("take_studio_request"),
    createBottle: (bottle) => invoke("bottle_create", { bottle }),
    importBottle: (name, glb) => invoke("bottle_import", glb, { headers: { "x-name": encodeURIComponent(name) } }),
    updateBottle: (id, patch) => invoke("bottle_update", { id, patch }),
    refillBottle: (id) => invoke("bottle_refill", { id }),
    setActiveBottle: (id) => invoke("bottle_set_active", { id }),
    deleteBottle: (id) => invoke("bottle_delete", { id }),
    bottleModel: (id) => invoke<ArrayBuffer>("bottle_model", { id }),
    setBottleProfile: async (id, profile) => {
      await invoke("bottle_set_profile", { id, profile });
    },
    detachDrink: (id) => invoke("drink_detach_bottle", { id }),
    charmDesigns: (bottleId) => invoke("charm_designs", { bottleId }),
    saveCharmDesign: (bottleId, id, design, name) => invoke("charm_design_save", { bottleId, id, name, design }),
    renameCharmDesign: (id, name) => invoke("charm_design_rename", { id, name }),
    duplicateCharmDesign: (id) => invoke("charm_design_duplicate", { id }),
    deleteCharmDesign: (id) => invoke("charm_design_delete", { id }),
    activateCharmDesign: (bottleId, id) => invoke("charm_design_activate", { bottleId, id }),
    markCharmsSeen: (ids) => invoke("charms_mark_seen", { ids }),
    insightsOverview: () => invoke("insights_overview"),
    rewardsBoard: () => invoke("rewards_board"),
    insightsPeriod: (period, anchor) => invoke("insights_period", { period, anchor: anchor ?? null }),
    insightsDay: (day) => invoke("insights_day", { day: day ?? null }),
    saveShare: (ext, data) => invoke("save_share", data, { headers: { "x-ext": ext } }),
    startDragging: () => getCurrentWindow().startDragging(),
    async subscribe(h) {
      const offs = await Promise.all([
        listen<Snapshot>("minums://snapshot", (e) => h.snapshot(e.payload)),
        listen<LoggedPayload>("minums://logged", (e) => h.logged(e.payload)),
        listen<ReminderPayload>("minums://reminder", (e) => h.reminder(e.payload)),
        listen<DailySummary>("minums://summary", (e) => h.summary(e.payload)),
        listen<string>("minums://navigate", (e) => h.navigate(e.payload)),
        listen<UpdateEvent>("minums://update", (e) => h.update(e.payload)),
        listen("minums://studio-request", () => h.studioRequest?.()),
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
