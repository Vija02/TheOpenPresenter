import { Button, OverlayToggle } from "@repo/ui";
import { BsMusicNoteBeamed } from "react-icons/bs";

import ChurchSuiteConnectModal from "../../ChurchSuiteConnectModal";
import { useSetlistSources } from "../../useSetlistSources";
import { setlistSourceLabel } from "./setlistTypes";
import { ChurchSuiteIcon, PlanningCenterIcon } from "./sourceIcons";

export const SetlistSourcesEmptyState = ({
  isPublicAccess,
}: {
  isPublicAccess: boolean;
}) => {
  const { setMyWorshipListEnabled, isSaving, planningCenter } =
    useSetlistSources();

  if (isPublicAccess) {
    return (
      <div className="stack-col items-center gap-1 rounded-sm border border-dashed border-stroke py-8 px-4 text-center">
        <p className="font-bold">No setlist sources yet</p>
        <p className="text-sm text-secondary">
          Ask an organization member to set one up.
        </p>
      </div>
    );
  }

  return (
    <div
      className="stack-col items-stretch gap-3 rounded-sm border border-stroke bg-surface-primary p-3 @xl:flex-row @xl:items-center"
      data-testid="ly-setlist-sources-promo"
    >
      <div className="flex-1 min-w-0">
        <p className="font-bold text-sm">Plan your services somewhere else?</p>
        <p className="text-xs text-secondary">
          Import a whole setlist at once instead of adding songs one by one.
        </p>
        {planningCenter.connectError && (
          <p className="text-xs text-red-600 mt-1">
            {planningCenter.connectError}
          </p>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {planningCenter.isConfigured && (
          <Button
            size="sm"
            variant="outline"
            disabled={planningCenter.isConnecting}
            onClick={planningCenter.startConnect}
            data-testid="ly-connect-pco"
          >
            <PlanningCenterIcon className="size-4" />
            {planningCenter.isConnecting
              ? "Connecting..."
              : setlistSourceLabel.planningCenter}
          </Button>
        )}

        <OverlayToggle
          toggler={({ onToggle }) => (
            <Button
              size="sm"
              variant="outline"
              onClick={onToggle}
              data-testid="ly-connect-cs"
            >
              <ChurchSuiteIcon className="size-4" />
              {setlistSourceLabel.churchSuite}
            </Button>
          )}
        >
          <ChurchSuiteConnectModal />
        </OverlayToggle>

        <Button
          size="sm"
          variant="outline"
          disabled={isSaving}
          onClick={() => setMyWorshipListEnabled(true)}
          data-testid="ly-enable-mwl"
        >
          <BsMusicNoteBeamed className="size-4" />
          {isSaving ? "Enabling..." : setlistSourceLabel.myworshiplist}
        </Button>
      </div>
    </div>
  );
};
