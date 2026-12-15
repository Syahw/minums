import { useRef, useState } from "react";
import { ImagesIcon } from "../../components/ui/Icons";
import { importFiles, useScan } from "../../scanner/session";
import { notify } from "../state";

const ACCEPT = "image/jpeg,image/png,image/heic,image/heif,.jpg,.jpeg,.png,.heic,.heif";

export function ImportPanel() {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const pending = useScan((s) => s.pending);

  const take = async (files: File[]) => {
    if (files.length === 0) return;
    const r = await importFiles(files);
    if (r.failed.length === 1) notify(`${r.failed[0].name}: ${r.failed[0].message}`, "error");
    else if (r.failed.length > 1) notify(`${r.failed.length} files couldn't be added. ${r.failed[0].message}`, "error");
    else notify(`Added ${r.added} photo${r.added === 1 ? "" : "s"}.`);
  };

  return (
    <div
      className="absolute inset-0 grid place-items-center p-8"
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        void take([...e.dataTransfer.files]);
      }}
    >
      <button
        className="flex h-full max-h-[420px] w-full max-w-[560px] flex-col items-center justify-center gap-3 rounded-[24px] p-8 text-center transition-colors"
        style={{
          border: `1.5px dashed ${over ? "var(--aqua)" : "var(--text-3)"}`,
          background: over ? "color-mix(in srgb, var(--aqua) 8%, transparent)" : "transparent",
        }}
        onClick={() => input.current?.click()}
        disabled={pending > 0}
      >
        <span className="grid h-12 w-12 place-items-center rounded-full" style={{ background: "var(--surface-3)", color: "var(--aqua)" }}>
          {pending > 0 ? <span className="spinner" aria-hidden /> : <ImagesIcon size={22} />}
        </span>
        <span className="text-[15px] font-semibold">{pending > 0 ? `Checking ${pending} photo${pending === 1 ? "" : "s"}…` : "Drop photos here, or click to choose"}</span>
        <span className="text-fg-2 max-w-[380px] text-[12.5px] leading-[18px]">
          JPEG, PNG or HEIC from one phone or camera. Shoot in order around the bottle so neighbouring photos overlap. Photos are kept exactly as taken.
        </span>
      </button>
      <input
        ref={input}
        type="file"
        multiple
        accept={ACCEPT}
        className="hidden"
        onChange={(e) => {
          void take([...(e.target.files ?? [])]);
          e.target.value = "";
        }}
      />
    </div>
  );
}
