import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertIcon, CameraIcon, ImagesIcon, XIcon } from "../../components/ui/Icons";
import { BlankFeedWatch } from "../../scanner/feed";
import { CameraError, listCameras, openCamera, stopStream, type CameraFailure, type CameraInfo } from "../../scanner/camera";
import { guide, shouldAutoCapture, type Guidance } from "../../scanner/guidance";
import { analyse, grabFrame, ImageError } from "../../scanner/image";
import type { PhotoMetrics } from "../../scanner/quality";
import { LOW_RES_EDGE } from "../../scanner/plan";
import { addPhoto, getScan, startCapture } from "../../scanner/session";
import { openCameraSettings } from "../../scanner/storage";
import { notify } from "../state";

const SAMPLE_MS = 200;
/** Minimum gap between automatic photos. */
const AUTO_GAP_MS = 900;

/** Cameras whose low-resolution tip was dismissed (for this Studio session). */
const tipDismissed = new Set<string>();

/** A phone used as a webcam (Continuity Camera on macOS). */
const isPhone = (d: CameraInfo) => /iphone|ipad|continuity/i.test(d.label);

type Status = { state: "starting" } | { state: "live" } | { state: "error"; reason: CameraFailure; message: string };

export function CameraCapture() {
  const video = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<Status>({ state: "starting" });
  const [devices, setDevices] = useState<CameraInfo[]>([]);
  const [deviceId, setDeviceId] = useState<string | undefined>(undefined);
  const [res, setRes] = useState<{ w: number; h: number } | null>(null);
  const [auto, setAuto] = useState(true);
  const [g, setG] = useState<Guidance | null>(null);
  const [flash, setFlash] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [, setTipTick] = useState(0);
  /** The camera runs but sends only black frames (an iPhone that isn't ready, a closed shutter). */
  const [blank, setBlank] = useState(false);
  /** The camera actually streaming (the default one is often an iPhone on macOS). */
  const [active, setActive] = useState<{ id?: string; label: string } | null>(null);
  const busy = useRef(false);
  const lastShotAt = useRef(0);

  // Open the camera; release it when leaving the step or switching devices.
  useEffect(() => {
    let stream: MediaStream | null = null;
    let cancelled = false;
    setStatus({ state: "starting" });
    setBlank(false);
    openCamera(deviceId)
      .then(async (s) => {
        if (cancelled) return stopStream(s);
        stream = s;
        const track = s.getVideoTracks()[0];
        setActive(track ? { id: track.getSettings().deviceId, label: track.label } : null);
        const v = video.current;
        if (!v) return;
        v.srcObject = s;
        void v.play().catch(() => {});
        // Some drivers open but never deliver a frame; don't spin forever.
        await new Promise<void>((resolve, reject) => {
          if (v.readyState >= 1) return resolve();
          const t = window.setTimeout(() => reject(new CameraError("failed", "The camera didn't send a picture.")), 8000);
          v.onloadedmetadata = () => {
            window.clearTimeout(t);
            resolve();
          };
        });
        if (cancelled) return;
        setRes({ w: v.videoWidth, h: v.videoHeight });
        setStatus({ state: "live" });
        // Labels are only available once permission was granted.
        setDevices(await listCameras());
      })
      .catch((e) => {
        if (cancelled) return;
        const err = e instanceof CameraError ? e : new CameraError("failed", "The camera couldn't be started.");
        setStatus({ state: "error", reason: err.reason, message: err.message });
      });
    return () => {
      cancelled = true;
      stopStream(stream);
      if (video.current) video.current.srcObject = null;
    };
  }, [deviceId, attempt]);

  // A phone can show up after the camera opened (Continuity Camera connects on demand).
  useEffect(() => {
    const md = navigator.mediaDevices;
    if (!md?.addEventListener) return;
    const refresh = () => void listCameras().then(setDevices);
    md.addEventListener("devicechange", refresh);
    return () => md.removeEventListener("devicechange", refresh);
  }, []);

  const capture = useCallback(async () => {
    const v = video.current;
    if (!v || busy.current || status.state !== "live") return;
    busy.current = true;
    lastShotAt.current = performance.now();
    setFlash((n) => n + 1);
    try {
      await addPhoto(await grabFrame(v), "camera");
    } catch (e) {
      notify(e instanceof ImageError ? e.message : "The photo couldn't be taken.", "error");
    } finally {
      busy.current = false;
    }
  }, [status.state]);

  // Live guidance: measure a small copy of the preview a few times a second.
  useEffect(() => {
    if (status.state !== "live") return;
    let prevFrame: PhotoMetrics | null = null;
    let prev: Guidance | null = null;
    const watch = new BlankFeedWatch();
    const id = window.setInterval(() => {
      const v = video.current;
      if (!v || document.hidden || v.readyState < 2 || !v.videoWidth) return;
      const m = analyse(v, v.videoWidth, v.videoHeight);
      if (watch.update(m, performance.now())) setBlank(watch.blank);
      if (watch.blank) {
        // No guidance or auto-capture while there's nothing to see.
        prevFrame = prev = null;
        setG(null);
        return;
      }
      const s = getScan();
      const lastInRing = [...s.photos].reverse().find((p) => p.ring === s.ring);
      prev = guide(m, prevFrame, lastInRing?.metrics ?? null, prev);
      prevFrame = m;
      setG(prev);
      if (auto && shouldAutoCapture(prev) && performance.now() - lastShotAt.current > AUTO_GAP_MS) void capture();
    }, SAMPLE_MS);
    return () => window.clearInterval(id);
  }, [status.state, auto, capture]);

  // Space bar takes a photo.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat || (e.target as HTMLElement)?.closest("input, select, textarea, button")) return;
      e.preventDefault();
      void capture();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [capture]);

  if (status.state === "error") return <CameraProblem status={status} onRetry={() => setAttempt((n) => n + 1)} />;

  const good = g?.cue === "ready";
  const tipKey = deviceId ?? "default";
  const lowRes = !blank && status.state === "live" && !!res && Math.max(res.w, res.h) < LOW_RES_EDGE && !tipDismissed.has(tipKey);
  const current =
    devices.find((d) => d.id === (deviceId ?? active?.id)) ?? (active?.label ? devices.find((d) => d.label === active.label) : undefined);
  const phone = current && isPhone(current) ? undefined : devices.find(isPhone);
  const builtIn = devices.find((d) => !isPhone(d));
  return (
    <div className="absolute inset-0 overflow-hidden bg-black">
      <video ref={video} className="absolute inset-0 h-full w-full object-contain" muted playsInline aria-label="Camera preview" />

      {/* framing guide */}
      <div className="pointer-events-none absolute inset-0 grid place-items-center">
        <div
          className="h-[78%] w-[42%] rounded-[28px] transition-colors duration-300"
          style={{ border: `1.5px dashed ${good ? "color-mix(in srgb, var(--mint) 70%, transparent)" : "rgba(255,255,255,0.28)"}` }}
        />
      </div>

      <AnimatePresence>
        {g && status.state === "live" && (
          <motion.div
            key={g.cue}
            className="absolute top-4 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold"
            style={{ background: "rgba(0,0,0,0.62)", color: good ? "var(--mint)" : g.cue === "same" ? "#fff" : "var(--warm)", backdropFilter: "blur(10px)" }}
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.1 } }}
            role="status"
          >
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: "currentColor" }} />
            {g.message}
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {flash > 0 && (
          <motion.div
            key={flash}
            className="pointer-events-none absolute inset-0 bg-white"
            initial={{ opacity: 0.55 }}
            animate={{ opacity: 0 }}
            transition={{ duration: 0.35 }}
          />
        )}
      </AnimatePresence>

      {status.state === "starting" && (
        <div className="absolute inset-0 grid place-items-center text-[12.5px] text-white/70">
          <div className="flex flex-col items-center gap-3">
            <div className="spinner" aria-hidden />
            Starting the camera…
          </div>
        </div>
      )}

      {blank && status.state === "live" && (
        <BlankFeedHelp
          camera={current}
          other={current && isPhone(current) && builtIn ? () => setDeviceId(builtIn.id) : undefined}
          onRetry={() => setAttempt((n) => n + 1)}
        />
      )}

      {lowRes && res && (
        <LowResTip
          res={res}
          phone={phone}
          onPhone={phone ? () => setDeviceId(phone.id) : undefined}
          onDismiss={() => {
            tipDismissed.add(tipKey);
            setTipTick((n) => n + 1);
          }}
        />
      )}

      <div className="absolute inset-x-0 bottom-0 flex items-center gap-3 px-4 pt-10 pb-4" style={{ background: "linear-gradient(transparent, rgba(0,0,0,0.55))" }}>
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {devices.length > 1 && (
            <select
              className="field max-w-[180px] truncate text-[12px] text-white"
              style={{ background: "rgba(255,255,255,0.12)" }}
              value={deviceId ?? ""}
              onChange={(e) => setDeviceId(e.target.value || undefined)}
              aria-label="Camera"
            >
              <option value="">Default camera</option>
              {devices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
          )}
          {res && <span className="num text-[11px] text-white/60">{res.w}×{res.h}</span>}
        </div>
        <button
          className="grid h-[58px] w-[58px] place-items-center rounded-full transition-transform active:scale-95"
          style={{ background: "rgba(255,255,255,0.16)", boxShadow: "inset 0 0 0 3px rgba(255,255,255,0.85)" }}
          onClick={() => void capture()}
          disabled={status.state !== "live"}
          aria-label="Take photo (Space)"
          title="Take photo (Space)"
        >
          <span className="h-[44px] w-[44px] rounded-full bg-white" />
        </button>
        <div className="flex flex-1 justify-end">
          <label className="flex cursor-pointer items-center gap-2 text-[12px] font-medium text-white/85" title="Take a photo automatically when the view is steady, sharp and turned enough">
            <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} className="accent-[var(--aqua)]" />
            Auto-capture
          </label>
        </div>
      </div>
    </div>
  );
}

/** Shown when the camera films below ~1080p (a MacBook's 720p FaceTime camera, say). */
function LowResTip({
  res,
  phone,
  onPhone,
  onDismiss,
}: {
  res: { w: number; h: number };
  phone: CameraInfo | undefined;
  onPhone: (() => void) | undefined;
  onDismiss: () => void;
}) {
  const pill = { background: "rgba(255,255,255,0.14)", color: "#fff" };
  return (
    <motion.div
      className="absolute inset-x-0 bottom-[92px] flex justify-center px-4"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      role="note"
      aria-label="Camera quality tip"
    >
      <div
        className="flex max-w-[460px] gap-3 rounded-[16px] py-3 pr-2.5 pl-3.5 text-white"
        style={{ background: "rgba(0,0,0,0.68)", backdropFilter: "blur(12px)" }}
      >
        <AlertIcon size={16} className="mt-0.5 shrink-0" style={{ color: "var(--warm)" }} />
        <div className="flex min-w-0 flex-col gap-2">
          <div className="text-[12.5px] leading-[17px]">
            <span className="font-semibold">
              This camera films at only {res.w}×{res.h}.
            </span>{" "}
            <span className="text-white/75">
              {phone
                ? "Your iPhone is available as a camera and will capture far more detail. Or take the photos with the iPhone's Camera app and import them."
                : "For a sharper model, take the photos with your phone and import them. On macOS 13+ an iPhone with iOS 16+ placed nearby also appears here as a camera (Continuity Camera)."}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {onPhone && phone && (
              <button className="chip h-7! text-[12px]! whitespace-nowrap" style={pill} onClick={onPhone} title={`Switch to ${phone.label}`}>
                <CameraIcon size={13} /> Use iPhone
              </button>
            )}
            <button className="chip h-7! text-[12px]! whitespace-nowrap" style={pill} onClick={() => startCapture("import")}>
              <ImagesIcon size={13} /> Import photos instead
            </button>
          </div>
        </div>
        <button className="icon-btn h-6! w-6! shrink-0 text-white/70" onClick={onDismiss} aria-label="Dismiss the camera tip" title="Keep using this camera">
          <XIcon size={12} />
        </button>
      </div>
    </motion.div>
  );
}

/** Shown when the camera runs but every frame is black. */
function BlankFeedHelp({ camera, other, onRetry }: { camera: CameraInfo | undefined; other: (() => void) | undefined; onRetry: () => void }) {
  const phone = !!camera && isPhone(camera);
  const pill = { background: "rgba(255,255,255,0.14)", color: "#fff" };
  return (
    <motion.div
      className="absolute inset-0 grid place-items-center p-6"
      style={{ background: "rgba(0,0,0,0.55)" }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      role="alert"
    >
      <div className="flex max-w-[420px] flex-col gap-3 rounded-[18px] p-5 text-white" style={{ background: "rgba(20,24,30,0.92)", backdropFilter: "blur(12px)" }}>
        <div className="flex items-center gap-2.5">
          <AlertIcon size={17} className="shrink-0" style={{ color: "var(--warm)" }} />
          <div className="text-[14px] font-semibold">
            {phone ? "Your iPhone is sending a black picture" : "The camera is sending a black picture"}
          </div>
        </div>
        {phone ? (
          <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-[12.5px] leading-[18px] text-white/80">
            <li>
              <span className="font-semibold text-white">Lock the iPhone</span> (press the side button). It pauses while it's unlocked.
            </li>
            <li>Stand it upright and still, in a stand or against something. Not flat or face down.</li>
            <li>Keep the back cameras uncovered and facing the bottle.</li>
            <li>If it shows Pause on its screen, unlock it, tap Resume, then lock it again.</li>
          </ol>
        ) : (
          <p className="text-[12.5px] leading-[18px] text-white/80">
            Check that nothing covers the lens and that the camera's privacy shutter is open, or pick another camera.
          </p>
        )}
        <p className="text-[12px] leading-[17px] text-white/60">This goes away by itself as soon as a picture comes through.</p>
        <div className="flex flex-wrap gap-1.5">
          <button className="chip h-7! text-[12px]!" style={pill} onClick={onRetry}>
            Try again
          </button>
          {other && (
            <button className="chip h-7! text-[12px]!" style={pill} onClick={other}>
              <CameraIcon size={13} /> Use the Mac's camera
            </button>
          )}
          <button className="chip h-7! text-[12px]!" style={pill} onClick={() => startCapture("import")}>
            <ImagesIcon size={13} /> Import photos instead
          </button>
        </div>
      </div>
    </motion.div>
  );
}

function CameraProblem({ status, onRetry }: { status: Extract<Status, { state: "error" }>; onRetry: () => void }) {
  const denied = status.reason === "denied";
  return (
    <div className="absolute inset-0 grid place-items-center p-8">
      <div className="flex max-w-[380px] flex-col items-center gap-3 text-center">
        <span className="grid h-11 w-11 place-items-center rounded-full" style={{ background: "color-mix(in srgb, var(--warm) 16%, transparent)", color: "var(--warm)" }}>
          {denied ? <CameraIcon size={20} /> : <AlertIcon size={20} />}
        </span>
        <div className="text-[14px] font-semibold">{status.message}</div>
        <p className="text-fg-2 text-[12.5px] leading-[18px]">
          {denied
            ? "Allow Minums under Camera in your system's privacy settings, then try again. You can also import photos taken with a phone."
            : status.reason === "busy"
              ? "Close other apps that might be using the camera, then try again."
              : "You can still import photos taken with a phone or camera."}
        </p>
        <div className="flex gap-2">
          {denied && (
            <button
              className="chip"
              onClick={async () => {
                if (!(await openCameraSettings())) notify("Open your system settings and allow camera access for Minums.");
              }}
            >
              Open privacy settings
            </button>
          )}
          <button className="chip" onClick={onRetry}>
            Try again
          </button>
        </div>
      </div>
    </div>
  );
}
