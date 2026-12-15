import { useState } from "react";
import { AlertIcon, CameraIcon, CheckIcon, TrashIcon } from "../../components/ui/Icons";
import { ringById, RINGS, type Check } from "../../scanner/plan";
import { isUsable, THRESHOLDS } from "../../scanner/quality";
import { finishSession, issuesOf, removePhoto, reportOf, retake, startCapture, useScan, type ScanPhoto } from "../../scanner/session";
import { notify } from "../state";
import { issueTone } from "./PhotoStrip";

type Filter = "all" | "attention" | "unusable";

export function ReviewStep() {
  const photos = useScan((s) => s.photos);
  const pending = useScan((s) => s.pending);
  const persistent = useScan((s) => s.persistent);
  const issues = issuesOf(photos);
  const report = reportOf(photos, issues);
  const [filter, setFilter] = useState<Filter>("all");
  const [openKey, setOpenKey] = useState<number | null>(null);
  const [name, setName] = useState("My bottle");
  const [saving, setSaving] = useState(false);

  const shown = photos.filter((p) => {
    const list = issues.get(p.key) ?? [];
    return filter === "all" || (filter === "attention" ? list.length > 0 : !isUsable(list));
  });
  const attention = photos.filter((p) => (issues.get(p.key) ?? []).length > 0).length;
  const unusable = photos.length - report.usable;
  const open = photos.find((p) => p.key === openKey) ?? null;

  const save = async () => {
    setSaving(true);
    try {
      await finishSession(name);
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e), "error");
      setSaving(false);
    }
  };

  return (
    <div className="flex min-w-0 flex-1">
      <div className="scroll min-w-0 flex-1 p-4">
        <div className="mb-3 flex items-center gap-1.5">
          {(
            [
              ["all", `All ${photos.length}`],
              ["attention", `With hints ${attention}`],
              ["unusable", `Unusable ${unusable}`],
            ] as const
          ).map(([id, label]) => (
            <button key={id} className="ghost" style={filter === id ? { background: "var(--surface-3)", color: "var(--text)" } : undefined} onClick={() => setFilter(id)}>
              {label}
            </button>
          ))}
          <button className="ghost ml-auto" onClick={() => startCapture(photos.some((p) => p.source === "camera") || photos.length === 0 ? "camera" : "import")}>
            <CameraIcon size={13} /> Add more photos
          </button>
        </div>

        {RINGS.map((r) => {
          const inRing = shown.filter((p) => p.ring === r.id);
          if (inRing.length === 0) return null;
          return (
            <section key={r.id} className="mb-4" aria-label={r.label}>
              <h3 className="text-fg-3 mb-2 text-[10.5px] font-semibold tracking-[0.06em] uppercase">
                {r.label} · {inRing.length}
              </h3>
              <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(112px, 1fr))" }}>
                {inRing.map((p) => (
                  <Thumb key={p.key} p={p} index={photos.indexOf(p)} active={p.key === openKey} onOpen={() => setOpenKey(p.key === openKey ? null : p.key)} />
                ))}
              </div>
            </section>
          );
        })}
        {shown.length === 0 && <p className="text-fg-3 p-6 text-center text-[12.5px]">No photos here.</p>}
      </div>

      <aside className="scroll flex w-[300px] shrink-0 flex-col gap-3 border-l border-[var(--line)] p-3">
        {open ? (
          <Detail p={open} index={photos.indexOf(open)} onClose={() => setOpenKey(null)} />
        ) : (
          <section className="panel flex flex-col gap-2.5 p-3.5" aria-label="Photo set check">
            <h2 className="text-[13px] font-semibold">Photo set check</h2>
            <ul className="flex flex-col gap-2">
              {report.checks.map((c) => (
                <CheckRow key={c.id} c={c} />
              ))}
            </ul>
            <p className="text-fg-3 text-[11.5px] leading-[16px]">Select a photo to see its details, retake or delete it.</p>
          </section>
        )}

        <section className="panel mt-auto flex flex-col gap-2.5 p-3.5" aria-label="Save">
          <label className="text-fg-2 text-[12px] font-semibold" htmlFor="scan-name">
            Bottle name
          </label>
          <input id="scan-name" className="field text-[13px]" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
          <button className="chip" data-accent="true" disabled={!report.ready || saving || pending > 0} onClick={() => void save()}>
            {saving ? "Saving…" : pending > 0 ? "Saving photos…" : `Save ${report.usable} photos`}
          </button>
          <p className="text-fg-3 text-[11.5px] leading-[16px]">
            {report.ready
              ? persistent
                ? "The set is saved on this computer for 3D reconstruction. Unusable photos are left out."
                : "Browser preview: the set is kept in this tab only."
              : "Add more usable photos to continue."}
          </p>
        </section>
      </aside>
    </div>
  );
}

function CheckRow({ c }: { c: Check }) {
  const color = c.level === "ok" ? "var(--mint)" : c.level === "warn" ? "var(--warm)" : "var(--danger)";
  return (
    <li className="flex gap-2 text-[12px] leading-[17px]">
      <span className="mt-[1px] shrink-0" style={{ color }}>
        {c.level === "ok" ? <CheckIcon size={14} /> : <AlertIcon size={14} />}
      </span>
      <span className="text-fg-2">{c.message}</span>
    </li>
  );
}

function Thumb({ p, index, active, onOpen }: { p: ScanPhoto; index: number; active: boolean; onOpen: () => void }) {
  const list = issuesOf(useScan((s) => s.photos)).get(p.key) ?? [];
  const usable = isUsable(list);
  return (
    <button
      className="relative aspect-square overflow-hidden rounded-[12px] transition-transform active:scale-[0.98]"
      style={{ boxShadow: active ? "0 0 0 2px var(--aqua)" : "inset 0 0 0 1px var(--line)" }}
      onClick={onOpen}
      aria-label={`Photo ${index + 1}${list.length ? `: ${list.map((i) => i.message).join(" ")}` : ""}`}
      aria-pressed={active}
    >
      <img src={p.thumbUrl} alt="" className="h-full w-full object-cover" style={{ opacity: usable ? 1 : 0.45 }} />
      <span className="absolute top-1.5 left-1.5 h-2.5 w-2.5 rounded-full" style={{ background: issueTone(list, p), boxShadow: "0 0 0 1.5px rgba(0,0,0,0.5)" }} />
      <span className="num absolute right-1.5 bottom-1 text-[11px] font-semibold text-white" style={{ textShadow: "0 1px 2px #000" }}>
        {index + 1}
      </span>
      {!usable && (
        <span className="absolute inset-x-0 bottom-0 bg-black/60 py-0.5 text-[10.5px] font-semibold text-white">Unusable</span>
      )}
    </button>
  );
}

function Detail({ p, index, onClose }: { p: ScanPhoto; index: number; onClose: () => void }) {
  const list = issuesOf(useScan((s) => s.photos)).get(p.key) ?? [];
  const m = p.metrics;
  const rows: [string, string][] = [
    ["Angle", ringById(p.ring).label],
    ["Source", p.source === "camera" ? "Camera" : "Imported"],
    ["Size", `${p.width}×${p.height}`],
    ["Sharpness", `${m.sharpness.toFixed(1)}${m.sharpness < THRESHOLDS.blurry ? " (blurry)" : m.sharpness < THRESHOLDS.soft ? " (soft)" : ""}`],
    ["Brightness", `${Math.round(m.brightness * 100)}%`],
    ["Blown out", `${(m.clipped * 100).toFixed(1)}%`],
  ];
  return (
    <section className="panel flex flex-col gap-3 p-3" aria-label={`Photo ${index + 1}`}>
      <div className="flex items-center justify-between">
        <h2 className="text-[13px] font-semibold">Photo {index + 1}</h2>
        <button className="ghost" onClick={onClose}>
          Done
        </button>
      </div>
      <img src={p.thumbUrl} alt={`Photo ${index + 1}`} className="w-full rounded-[10px]" />
      {list.length > 0 ? (
        <ul className="flex flex-col gap-1.5">
          {list.map((i) => (
            <li key={i.code} className="flex gap-2 text-[12px] leading-[17px]">
              <span className="mt-[1px] shrink-0" style={{ color: i.level === "error" ? "var(--danger)" : "var(--warm)" }}>
                <AlertIcon size={14} />
              </span>
              <span className="text-fg-2">{i.message}</span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex items-center gap-2 text-[12px]" style={{ color: "var(--mint)" }}>
          <CheckIcon size={14} /> No problems found
        </div>
      )}
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[12px]">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-fg-3">{k}</dt>
            <dd className="num text-right">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="flex gap-2">
        {p.source === "camera" && (
          <button className="chip flex-1" onClick={() => void retake(p.key)}>
            <CameraIcon size={14} /> Retake
          </button>
        )}
        <button
          className="chip flex-1"
          onClick={() => {
            onClose();
            void removePhoto(p.key);
          }}
        >
          <TrashIcon size={14} /> Delete
        </button>
      </div>
    </section>
  );
}
