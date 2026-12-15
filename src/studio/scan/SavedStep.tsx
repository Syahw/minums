import { CheckIcon } from "../../components/ui/Icons";
import { fmtBytes } from "../../lib/format";
import { newSession, useScan } from "../../scanner/session";
import { PREVIEW_PROVIDER } from "../../scanner/storage";
import { availableProvider, startRecon, useRecon } from "../recon";
import { notify, setStudio } from "../state";

export function SavedStep() {
  const saved = useScan((s) => s.saved);
  const persistent = useScan((s) => s.persistent);
  const engine = useRecon(availableProvider);
  const providers = useRecon((s) => s.providers);
  const status = useRecon((s) => s.status);
  if (!saved) return null;
  const job = status?.scanId === saved.id && status.state === "running";
  return (
    <div className="grid flex-1 place-items-center p-8">
      <div className="flex max-w-[420px] flex-col items-center gap-3 text-center">
        <span className="grid h-12 w-12 place-items-center rounded-full" style={{ background: "color-mix(in srgb, var(--mint) 16%, transparent)", color: "var(--mint)" }}>
          <CheckIcon size={22} />
        </span>
        <h1 className="text-[18px] font-semibold tracking-[-0.01em]">“{saved.name}” is saved</h1>
        <p className="text-fg-2 text-[13px] leading-[19px]">
          {saved.usableCount} usable photo{saved.usableCount === 1 ? "" : "s"}, {fmtBytes(saved.bytes)}
          {persistent ? ", stored on this computer." : ", kept in this browser tab."}
        </p>
        <p className="text-fg-3 text-[12px] leading-[17px]">
          {job
            ? "The 3D model is being made. Follow its progress under Photo sets; you can keep using Minums meanwhile."
            : !engine
              ? `${providers?.[0]?.reason ?? "No 3D reconstruction engine is available on this computer."} The photo set is kept under Photo sets.`
              : engine.id === PREVIEW_PROVIDER
                ? "The browser preview only simulates reconstruction and shows a sample shape. Real models are made in the Minums app on a supported Mac."
                : `${engine.name} can turn it into a 3D model on this computer. It takes a few minutes; you can keep using Minums meanwhile.`}
        </p>
        <div className="mt-1 flex gap-2">
          <button className="chip" onClick={newSession}>
            Scan another bottle
          </button>
          <button
            className="chip"
            data-accent={engine ? undefined : "true"}
            onClick={() => {
              newSession();
              setStudio({ mode: "view" });
            }}
          >
            Back to bottles
          </button>
          {engine && !job && (
            <button
              className="chip"
              data-accent="true"
              onClick={() => {
                const id = saved.id;
                newSession();
                setStudio({ mode: "view" });
                void startRecon(id).catch((e) => notify(e instanceof Error ? e.message : String(e), "error"));
              }}
            >
              Make 3D model
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
