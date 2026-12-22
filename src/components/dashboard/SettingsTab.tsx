import { useState } from "react";
import { call, checkForUpdate, installUpdate, useStore } from "../../lib/store";
import { petGrowth } from "../../lib/pet";
import type { Settings } from "../../lib/types";
import { PetChoice } from "../drink/PetChoice";
import { NumberField, Segmented, TimeField, Toggle } from "../ui/Controls";

const INTERVALS = [15, 30, 45, 60, 90];
const DAYS = ["M", "T", "W", "T", "F", "S", "S"];
const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function SettingsTab() {
  const snap = useStore((s) => s.snapshot);
  if (!snap) return null;
  const s = snap.settings;
  const caps = snap.capabilities;
  const update = (patch: Partial<Settings>) => void call((b) => b.updateSettings({ ...s, ...patch }));
  const isMac = snap.platform === "macos";

  return (
    <div className="flex flex-col gap-4 pb-2">
      <Group title="Hydration">
        <Row label="Daily goal" hint="Choose what fits you — needs vary by body, climate and activity.">
          <NumberField label="Daily goal" value={s.dailyGoalMl} min={250} max={10000} step={50} suffix="ml" onCommit={(v) => update({ dailyGoalMl: v })} />
        </Row>
        <Row
          label="One-click amount"
          hint={caps.island ? "Logged by the + on the island and the tray menu." : "Logged by the quick + button."}
        >
          <NumberField label="One-click amount" value={s.quickAmountMl} min={25} max={2000} step={25} suffix="ml" onCommit={(v) => update({ quickAmountMl: v })} />
        </Row>
        <Row label="Day starts at" hint="Night owl? Late sips count for today.">
          <Segmented
            size="sm"
            label="Day start"
            value={s.dayStartHour}
            options={[0, 3, 4, 5].map((h) => ({ value: h, label: `${h}:00` }))}
            onChange={(v) => update({ dayStartHour: v })}
          />
        </Row>
      </Group>

      <Group title="Reminders">
        <Row label="Remind me to drink">
          <Toggle label="Reminders" checked={s.remindersEnabled} onChange={(v) => update({ remindersEnabled: v })} />
        </Row>
        <div className={`divide-y divide-[var(--line)] ${s.remindersEnabled ? "" : "pointer-events-none opacity-45"}`}>
          <IntervalRow value={s.intervalMin} onChange={(v) => update({ intervalMin: v })} />
          <Row label="Active hours">
            <div className="flex items-center gap-1.5">
              <TimeField label="Start time" value={s.activeStartMin} onCommit={(v) => update({ activeStartMin: v })} />
              <span className="text-fg-3">–</span>
              <TimeField label="End time" value={s.activeEndMin} onCommit={(v) => update({ activeEndMin: v })} />
            </div>
          </Row>
          <Row label="Active days">
            <div className="flex gap-1" role="group" aria-label="Active days">
              {DAYS.map((d, i) => {
                const on = s.activeDays.includes(i);
                return (
                  <button
                    key={i}
                    aria-pressed={on}
                    aria-label={DAY_NAMES[i]}
                    onClick={() =>
                      update({ activeDays: on ? s.activeDays.filter((x) => x !== i) : [...s.activeDays, i].sort() })
                    }
                    className="grid h-6 w-6 place-items-center rounded-full text-[11px] font-semibold transition-colors"
                    style={
                      on
                        ? { background: "var(--aqua)", color: "var(--on-accent)" }
                        : { background: "var(--surface-3)", color: "var(--text-3)" }
                    }
                  >
                    {d}
                  </button>
                );
              })}
            </div>
          </Row>
          <Row label="Quiet hours" hint="A break inside your active hours, e.g. lunch or meetings.">
            <Toggle label="Quiet hours" checked={s.quietEnabled} onChange={(v) => update({ quietEnabled: v })} />
          </Row>
          {s.quietEnabled && (
            <Row label="" indent>
              <div className="flex items-center gap-1.5">
                <TimeField label="Quiet start" value={s.quietStartMin} onCommit={(v) => update({ quietStartMin: v })} />
                <span className="text-fg-3">–</span>
                <TimeField label="Quiet end" value={s.quietEndMin} onCommit={(v) => update({ quietEndMin: v })} />
              </div>
            </Row>
          )}
          <Row label="Snooze for">
            <Segmented
              size="sm"
              label="Snooze length"
              value={s.snoozeMin}
              options={[5, 10, 15, 30].map((m) => ({ value: m, label: `${m}m` }))}
              onChange={(v) => update({ snoozeMin: v })}
            />
          </Row>
          {caps.idleDetection && (
            <>
              <Row label="Hold while I'm away" hint="Waits until you're back at the keyboard instead of reminding an empty room.">
                <Toggle label="Pause when away" checked={s.pauseWhenIdle} onChange={(v) => update({ pauseWhenIdle: v })} />
              </Row>
              {s.pauseWhenIdle && (
                <Row label="Away after" indent>
                  <Segmented
                    size="sm"
                    label="Away threshold"
                    value={s.idleThresholdMin}
                    options={[3, 5, 10, 15].map((m) => ({ value: m, label: `${m}m` }))}
                    onChange={(v) => update({ idleThresholdMin: v })}
                  />
                </Row>
              )}
            </>
          )}
          {caps.chime && (
            <Row label="Reminder sound" hint="A soft chime with each reminder.">
              <Toggle label="Reminder sound" checked={s.reminderSound} onChange={(v) => update({ reminderSound: v })} />
            </Row>
          )}
          {caps.island && (
            <Row label="System notifications" hint="Also post a native notification. Always used while the island is hidden.">
              <Toggle label="System notifications" checked={s.systemNotifications} onChange={(v) => update({ systemNotifications: v })} />
            </Row>
          )}
        </div>
      </Group>

      <Group title={caps.island ? "Island" : "Appearance"}>
        {caps.island && (
          <Row label="Show countdown">
            <Toggle label="Show countdown" checked={s.showCountdown} onChange={(v) => update({ showCountdown: v })} />
          </Row>
        )}
        <Row label="Daily summary" hint="A short wrap-up when your active hours end.">
          <Toggle label="Daily summary" checked={s.dailySummary} onChange={(v) => update({ dailySummary: v })} />
        </Row>
        <Row label="3D bottle" hint="Show the bottle in use in 3D on the dashboard. Off draws it flat and uses less power.">
          <Toggle label="3D bottle" checked={s.bottle3d} onChange={(v) => update({ bottle3d: v })} />
        </Row>
        <Row label="Bottle pet" hint={s.pet === "none" ? "Someone to live in your 3D bottle. It perks up when you keep pace." : petGrowth(snap.streak.longest)}>
          <PetChoice pet={s.pet} onChange={(pet) => update({ pet })} />
        </Row>
        <Row label="Bottle moods" hint="The water glows at dusk and on a long streak, and it snows in December.">
          <Toggle label="Bottle moods" checked={s.moods} onChange={(v) => update({ moods: v })} />
        </Row>
        <Row label="Water sounds" hint="Soft sloshing, pouring and bubbles from the 3D bottle.">
          <Toggle label="Water sounds" checked={s.waterSounds} onChange={(v) => update({ waterSounds: v })} />
        </Row>
        <Row label="Appearance">
          <Segmented
            size="sm"
            label="Theme"
            value={s.theme}
            options={[
              { value: "dark", label: "Dark" },
              { value: "light", label: "Light" },
              { value: "system", label: "Auto" },
            ]}
            onChange={(v) => update({ theme: v })}
          />
        </Row>
        {caps.island && (
          <Row label="Position">
            <button className="ghost -mr-2" onClick={() => void call((b) => b.resetIslandPosition())}>
              Move to top center
            </button>
          </Row>
        )}
      </Group>

      <Group title="General">
        {caps.autostart && (
          <Row label={isMac ? "Open at login" : "Start with Windows"}>
            <Toggle label="Launch at login" checked={s.launchAtLogin} onChange={(v) => update({ launchAtLogin: v })} />
          </Row>
        )}
        {caps.island && (
          <Row label="Hide island">
            <div className="flex gap-0.5">
              <button className="ghost" onClick={() => void call((b) => b.hideIsland(60))}>
                1 hour
              </button>
              <button className="ghost -mr-2" onClick={() => void call((b) => b.hideIsland(null))}>
                Until shown
              </button>
            </div>
          </Row>
        )}
        {caps.updater && (
          <>
            <UpdateRow version={snap.version} />
            <Row label="Check automatically" hint="The only thing Minums ever sends over the network: asking GitHub if a newer version exists.">
              <Toggle label="Check for updates automatically" checked={s.autoCheckUpdates} onChange={(v) => update({ autoCheckUpdates: v })} />
            </Row>
          </>
        )}
        <Row label={`Minums ${snap.version}`} hint="A little reminder to stay hydrated. Your data never leaves this device.">
          {caps.tray && (
            <button className="ghost text-danger! -mr-2" onClick={() => void call((b) => b.quit())}>
              Quit
            </button>
          )}
        </Row>
      </Group>
    </div>
  );
}

function IntervalRow({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const preset = INTERVALS.includes(value);
  const [custom, setCustom] = useState(!preset);
  return (
    <>
      <Row label="Every">
        <Segmented
          size="sm"
          label="Interval"
          value={custom ? -1 : value}
          options={[...INTERVALS.map((m) => ({ value: m, label: m < 60 ? `${m}m` : `${m / 60}h`.replace("1.5h", "1½h") })), { value: -1, label: "…" }]}
          onChange={(v) => {
            if (v === -1) setCustom(true);
            else {
              setCustom(false);
              onChange(v);
            }
          }}
        />
      </Row>
      {custom && (
        <Row label="Custom interval" indent>
          <NumberField label="Custom interval" value={value} min={5} max={480} step={5} suffix="min" onCommit={onChange} />
        </Row>
      )}
    </>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="text-fg-3 mb-1.5 px-1 text-[11px] font-semibold tracking-[0.06em] uppercase">{title}</h3>
      <div className="panel divide-y divide-[var(--line)] px-3.5">{children}</div>
    </section>
  );
}

function Row({ label, hint, children, indent }: { label: string; hint?: string; children: React.ReactNode; indent?: boolean }) {
  return (
    <div className={`flex min-h-[44px] items-center gap-3 py-2 ${indent ? "pl-3" : ""}`}>
      <div className="min-w-0 flex-1">
        <div className="text-[12.5px] font-medium">{label}</div>
        {hint && <div className="text-fg-3 mt-0.5 text-[11px] leading-[14px]">{hint}</div>}
      </div>
      {children}
    </div>
  );
}

function UpdateRow({ version }: { version: string }) {
  const u = useStore((s) => s.update);
  const busy = u.state === "checking" || u.state === "downloading" || u.state === "installing";
  let hint = `You're on ${version}.`;
  if (u.state === "checking") hint = "Checking…";
  else if (u.state === "upToDate") hint = `You're on the latest version (${version}).`;
  else if (u.state === "available") hint = `Version ${u.info.version} is ready.`;
  else if (u.state === "downloading") hint = u.pct == null ? "Downloading…" : `Downloading… ${u.pct}%`;
  else if (u.state === "installing") hint = "Installing — Minums will restart.";
  else if (u.state === "failed") hint = u.message;
  return (
    <Row label="Updates" hint={hint}>
      {u.state === "available" ? (
        <button className="ghost -mr-2" onClick={() => void installUpdate()}>
          Install & restart
        </button>
      ) : (
        <button className="ghost -mr-2" disabled={busy} onClick={() => void checkForUpdate()}>
          Check now
        </button>
      )}
    </Row>
  );
}
