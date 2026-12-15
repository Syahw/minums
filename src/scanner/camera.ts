// Webcam access: open the best available resolution, list cameras and map
// failures to states the UI can explain.

export type CameraFailure = "denied" | "none" | "busy" | "unsupported" | "failed";

export class CameraError extends Error {
  constructor(public reason: CameraFailure, message: string) {
    super(message);
  }
}

export interface CameraInfo {
  id: string;
  label: string;
}

export const cameraSupported = () => typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;

export async function listCameras(): Promise<CameraInfo[]> {
  if (!cameraSupported()) return [];
  const all = await navigator.mediaDevices.enumerateDevices();
  return all
    .filter((d) => d.kind === "videoinput")
    .map((d, i) => ({ id: d.deviceId, label: d.label || `Camera ${i + 1}` }));
}

function explain(e: unknown): CameraError {
  const name = e instanceof DOMException || e instanceof Error ? e.name : "";
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
      return new CameraError("denied", "Minums isn't allowed to use the camera.");
    case "NotFoundError":
    case "DevicesNotFoundError":
      return new CameraError("none", "No camera was found.");
    case "NotReadableError":
    case "TrackStartError":
    case "AbortError":
      return new CameraError("busy", "The camera is in use by another app, or couldn't start.");
    default:
      return new CameraError("failed", "The camera couldn't be started.");
  }
}

/**
 * Open a camera at the highest resolution it offers (up to 4K). Some drivers
 * reject large "ideal" sizes, so we step down before giving up.
 */
export async function openCamera(deviceId?: string): Promise<MediaStream> {
  if (!cameraSupported()) throw new CameraError("unsupported", "This system doesn't offer camera access to apps.");
  const sizes: [number, number][] = [
    [3840, 2160],
    [1920, 1080],
    [1280, 720],
  ];
  let last: unknown;
  for (const [width, height] of sizes) {
    try {
      return await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          deviceId: deviceId ? { exact: deviceId } : undefined,
          width: { ideal: width },
          height: { ideal: height },
          frameRate: { ideal: 30 },
        },
      });
    } catch (e) {
      last = e;
      const name = e instanceof Error ? e.name : "";
      if (name !== "OverconstrainedError" && name !== "ConstraintNotSatisfiedError") break;
    }
  }
  throw explain(last);
}

export function stopStream(s: MediaStream | null) {
  s?.getTracks().forEach((t) => t.stop());
}
