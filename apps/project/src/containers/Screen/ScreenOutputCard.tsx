import {
  useOrganizationOutputsQuery,
  useUpdateScreenMutation,
} from "@repo/graphql";
import { MAIN_OUTPUT_ID, sortedOutputIds } from "@repo/layout";
import { globalState } from "@repo/lib";
import { Select } from "@repo/ui";
import { useMemo } from "react";
import { toast } from "react-toastify";

/** Which of the organization's outputs a screen shows, in any project */
export const ScreenOutputCard = ({
  screen,
}: {
  screen: { id: string; organizationId: string; currentRendererId: string };
}) => {
  const [{ data, fetching }] = useOrganizationOutputsQuery({
    variables: { organizationId: screen.organizationId },
  });
  const [{ fetching: saving }, updateScreen] = useUpdateScreenMutation();
  const { publish } = globalState.modelDataAccess.usePublishAPIChanges({
    token: "page",
  });

  const options = useMemo(() => {
    const outputs: Record<string, { name?: string; createdAt?: number }> = {
      [MAIN_OUTPUT_ID]: { name: "Main" },
    };
    for (const row of data?.organizationOutputs?.nodes ?? []) {
      if (!row.deletedAt) outputs[row.key] = row.output;
    }
    return sortedOutputIds(outputs as any).map((id) => ({
      value: id,
      label: outputs[id]?.name || "Untitled output",
    }));
  }, [data]);

  // The renderer shows Main for an output that's gone
  const current = !data
    ? null
    : options.some((o) => o.value === screen.currentRendererId)
      ? screen.currentRendererId
      : MAIN_OUTPUT_ID;

  return (
    <div className="border border-stroke rounded p-4">
      <h2 className="text-lg font-semibold mb-1">Output</h2>
      <p className="text-sm text-secondary mb-4">
        The default output type that this screen will show.
      </p>
      <label className="text-sm block max-w-xs">
        <span className="block text-secondary mb-1">Default output</span>
        <Select
          aria-label="Default output"
          value={options.find((o) => o.value === current) ?? null}
          options={options}
          isLoading={fetching || saving}
          isSearchable={false}
          isClearable={false}
          onChange={async (option) => {
            if (!option || option.value === screen.currentRendererId) return;
            try {
              await updateScreen({
                id: screen.id,
                currentRendererId: option.value,
              });
              publish();
            } catch (e: any) {
              toast.error("Failed to change the output: " + e.message);
            }
          }}
        />
      </label>
    </div>
  );
};
