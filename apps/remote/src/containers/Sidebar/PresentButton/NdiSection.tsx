import {
  type NdiOptions,
  configureNdi,
  getNdiOptions,
  startNdi,
  stopNdi,
} from "@repo/desktop-bridge";
import { captureEvent } from "@repo/observability/initAnalytics";
import { usePluginMetaData } from "@repo/shared";
import {
  Link,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Switch,
} from "@repo/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { cx } from "class-variance-authority";
import { useState } from "react";
import {
  MdCheckCircle,
  MdOutlineCancelPresentation,
  MdSensors,
  MdSettings,
} from "react-icons/md";
import { toast } from "react-toastify";
import { useSearch } from "wouter";

import { buildRenderPath } from "./renderUrl";
import { useNdiOutputs } from "./useNdi";
import { useOutputName } from "./useOutputName";

const iconButtonClass =
  "flex w-9 shrink-0 cursor-pointer items-center justify-center rounded text-tertiary transition-colors hover:text-secondary focus:outline-none focus-visible:ring-2 focus-visible:ring-accent";

const withoutSearch = (url: string) => url.split("?")[0];

export const NdiSection = ({ outputId }: { outputId: string }) => {
  const { orgSlug, projectSlug } = usePluginMetaData();
  const search = useSearch();
  const outputName = useOutputName()(outputId);
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const url =
    window.location.origin +
    buildRenderPath(orgSlug, projectSlug, search, outputId);
  const sending = useNdiOutputs().find((o) => o.rendererId === outputId);
  // Output ids are the same in every project
  const isOtherProject =
    !!sending?.url && withoutSearch(sending.url) !== withoutSearch(url);

  const optionsKey = ["ndiOptions", outputId];
  const { data: options } = useQuery({
    queryKey: optionsKey,
    queryFn: () => getNdiOptions(outputId),
  });

  const change = async (patch: Partial<NdiOptions>) => {
    if (!options) return;
    const next = { ...options, ...patch };
    queryClient.setQueryData(optionsKey, next);
    try {
      await configureNdi(outputId, {
        transparent: next.transparent,
        fps: next.fps,
      });
    } catch {
      toast.error("Couldn't change the NDI settings");
      void queryClient.invalidateQueries({ queryKey: optionsKey });
    }
  };

  const start = async () => {
    setBusy(true);
    try {
      await startNdi(url, outputId, outputName);
      captureEvent("presented", { present_type: "ndi" });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Couldn't send it over NDI",
      );
    } finally {
      setBusy(false);
    }
  };

  const isShowingThis = !!sending && !isOtherProject;

  return (
    <div
      className={cx([
        "flex items-stretch rounded transition-colors hover:bg-surface-primary-hover",
        sending && "bg-surface-primary-hover",
      ])}
    >
      <button
        type="button"
        disabled={busy || isShowingThis}
        onClick={() => void start()}
        className="flex min-w-0 flex-1 cursor-pointer items-start gap-3 px-3 py-2 text-left text-sm focus:outline-none disabled:cursor-default"
        data-testid="ndi-start"
      >
        <span
          className={cx([
            "mt-0.5 shrink-0",
            isShowingThis ? "text-fill-success" : "text-secondary",
          ])}
        >
          {isShowingThis ? <MdCheckCircle /> : <MdSensors />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium">
            {sending ? sending.name : `Send ${outputName}`}
          </span>
          <span
            className="block text-xs text-tertiary"
            data-testid="ndi-status"
          >
            {!sending
              ? "To OBS, vMix or a video mixer on your network"
              : isOtherProject
                ? "Showing another project. Click to show this one"
                : sending.receivers > 0
                  ? `Sending to ${sending.receivers} ${sending.receivers === 1 ? "receiver" : "receivers"}`
                  : "Ready. Pick it as a source in OBS, vMix or your mixer"}
          </span>
        </span>
      </button>

      {options && (
        <Popover>
          <PopoverTrigger
            className={iconButtonClass}
            title="NDI settings"
            aria-label="NDI settings"
          >
            <MdSettings />
          </PopoverTrigger>
          <PopoverContent
            align="end"
            hideCloseButton
            className="flex flex-col gap-4"
          >
            <label className="flex cursor-pointer items-center justify-between gap-3 text-sm font-medium">
              Transparent background
              <Switch
                checked={options.transparent}
                onCheckedChange={(transparent) => void change({ transparent })}
              />
            </label>
            <label className="flex items-center justify-between gap-3 text-sm font-medium">
              Frame rate
              <select
                className="h-9 rounded-sm border border-stroke bg-surface-primary px-2 text-sm font-normal text-primary"
                value={options.fps}
                onChange={(e) => void change({ fps: Number(e.target.value) })}
              >
                {options.frameRates.map((fps) => (
                  <option key={fps} value={fps}>
                    {fps} fps
                  </option>
                ))}
              </select>
            </label>
            <p className="border-t border-stroke pt-3 text-xs text-tertiary">
              NDI® is a registered trademark of Vizrt NDI AB.{" "}
              <Link href="https://ndi.video" isExternal>
                ndi.video
              </Link>
            </p>
          </PopoverContent>
        </Popover>
      )}

      {sending && (
        <button
          type="button"
          onClick={() => void stopNdi(outputId)}
          className={iconButtonClass}
          title="Stop sending over NDI"
          aria-label="Stop sending over NDI"
        >
          <MdOutlineCancelPresentation />
        </button>
      )}
    </div>
  );
};
