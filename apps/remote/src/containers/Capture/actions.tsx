import { extractError } from "@repo/lib";
import { useState } from "react";
import { toast } from "react-toastify";

import { useCapture } from "../../contexts/capture";

export const errorMessage = (err: unknown) =>
  extractError(err as Error)?.message ?? "Something went wrong";

export const useAction = () => {
  const refetch = useCapture((s) => s.refetch);
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (kind: string, fn: () => Promise<unknown>) => {
    setBusy(kind);
    try {
      await fn();
      refetch();
    } catch (err) {
      // Show why, in place of the client's general "unable to complete"
      toast.dismiss("graphQLError");
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };
  const link = (label: string, onClick: () => void) => (
    <button
      type="button"
      className="rt--capture-link"
      disabled={!!busy}
      onClick={onClick}
    >
      {label}
    </button>
  );
  return { busy, run, link };
};
