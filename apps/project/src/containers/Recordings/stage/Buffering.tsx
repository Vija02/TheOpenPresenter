import { DeferredLoad, LoadingInline } from "@repo/ui";

const SHOW_AFTER_MS = 400;
const LABEL_AFTER_MS = 3_000;

export const Buffering = ({ label }: { label?: string }) => (
  <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-white">
    <DeferredLoad durationMs={SHOW_AFTER_MS}>
      <div
        role="status"
        aria-label={label ?? "Loading"}
        className="relative flex flex-col items-center"
      >
        <div className="rounded-full bg-black/40 p-2">
          <LoadingInline className="size-8" />
        </div>
        {label && (
          <div className="absolute top-full mt-2">
            <DeferredLoad durationMs={LABEL_AFTER_MS}>
              <span className="whitespace-nowrap rounded-full bg-black/50 px-2 py-0.5 text-xs">
                {label}
              </span>
            </DeferredLoad>
          </div>
        )}
      </div>
    </DeferredLoad>
  </div>
);
