// Recording the share card as a short video.

/** One turn of the bottle. */
export const CLIP_SECONDS = 6;

const TYPES = [
  { mime: "video/mp4;codecs=avc1.640028", ext: "mp4" },
  { mime: "video/mp4", ext: "mp4" },
  { mime: "video/webm;codecs=vp9", ext: "webm" },
  { mime: "video/webm", ext: "webm" },
] as const;

/** The kind of video this device can record, or null. */
export function clipType(): (typeof TYPES)[number] | null {
  if (typeof MediaRecorder === "undefined" || !("captureStream" in HTMLCanvasElement.prototype)) return null;
  return TYPES.find((t) => MediaRecorder.isTypeSupported(t.mime)) ?? null;
}

/** Record what's drawn on `canvas` for `CLIP_SECONDS`. Rejects with an AbortError when aborted. */
export function recordClip(canvas: HTMLCanvasElement, mime: string, signal: AbortSignal): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const stream = canvas.captureStream(30);
    const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 9_000_000 });
    const parts: Blob[] = [];
    let timer = 0;
    const end = () => {
      window.clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      stream.getTracks().forEach((t) => t.stop());
    };
    const abort = () => {
      end();
      if (recorder.state !== "inactive") recorder.stop();
      reject(new DOMException("Recording cancelled", "AbortError"));
    };
    recorder.ondataavailable = (e) => e.data.size && parts.push(e.data);
    recorder.onerror = () => {
      end();
      reject(new Error("The clip couldn't be recorded."));
    };
    recorder.onstop = () => {
      if (signal.aborted) return;
      end();
      const blob = new Blob(parts, { type: mime });
      if (blob.size) resolve(blob);
      else reject(new Error("The clip came out empty."));
    };
    signal.addEventListener("abort", abort);
    recorder.start();
    timer = window.setTimeout(() => recorder.stop(), CLIP_SECONDS * 1000);
  });
}
