// Only rendered in the browser preview (`npm run dev` without Tauri):
// shortcuts to reach every island state without waiting for timers.
import { getState, setState } from "../lib/store";

type Helpers = { update: () => void; remind: () => void; summary: () => void; seedWeek: () => void; seedHistory: (days?: number) => void; reset: () => void };
const helpers = () => (window as unknown as { minums: Helpers }).minums;

export function DevBar() {
  const btn = "rounded-full bg-white/10 px-3 py-1 text-[11.5px] text-white/80 hover:bg-white/20";
  return (
    <div className="fixed inset-x-0 bottom-4 flex flex-wrap justify-center gap-2 px-4" data-devbar>
      <span className="self-center text-[11px] text-white/40">Browser preview ·</span>
      <button className={btn} onClick={() => helpers().remind()}>Reminder</button>
      <button className={btn} onClick={() => helpers().summary()}>Summary</button>
      <button className={btn} onClick={() => setState({ mode: "dashboard", tab: "today" })}>Dashboard</button>
      <button className={btn} onClick={() => setState({ mode: "compact" })}>Collapse</button>
      <button className={btn} onClick={() => helpers().update()}>Update</button>
      <button className={btn} onClick={() => helpers().seedWeek()}>Seed week</button>
      <button className={btn} onClick={() => helpers().seedHistory(90)}>Seed 90 days</button>
      <button
        className={btn}
        onClick={() => {
          const s = getState().snapshot!.settings;
          void getState().backend?.updateSettings({ ...s, theme: s.theme === "light" ? "dark" : "light" });
        }}
      >
        Theme
      </button>
      <button className={btn} onClick={() => void getState().backend?.openStudio()}>Studio</button>
      <button className={btn} onClick={() => helpers().reset()}>Reset</button>
    </div>
  );
}
