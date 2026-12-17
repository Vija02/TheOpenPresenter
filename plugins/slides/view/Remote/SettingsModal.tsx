import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
  Button,
  CheckboxControl,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Form,
  LoadingInline,
  LoginRequired,
  NumberInputControl,
  OptionControl,
  PopConfirm,
  useOverlayToggle,
} from "@repo/ui";
import { useCallback, useMemo } from "react";
import { useForm } from "react-hook-form";
import { FaFilePdf, FaImage } from "react-icons/fa";
import {
  FaArrowsRotate,
  FaCircleInfo,
  FaLink,
  FaPenToSquare,
  FaTrash,
} from "react-icons/fa6";
import { RiFilePpt2Fill, RiSlideshowLine } from "react-icons/ri";
import { SiGoogleslides } from "react-icons/si";

import { isCustomImport } from "../../src/customSlides";
import {
  activateSlide,
  valtioActivationTarget,
} from "../../src/slides/activation";
import {
  calculateAutoplayPosition,
  computeGlobalSlideClickCount,
} from "../../src/slides/autoplay";
import {
  DisplayMode,
  ImportType,
  getEffectiveDisplayMode,
  hasOfficeSlideshow,
} from "../../src/types";
import { CanvaIconLogo } from "../components/CanvaLogo";
import { usePluginAPI } from "../pluginApi";
import { trpc } from "../trpc";
import { displayTypeMapping } from "./displayTypeMapping";
import type { EditorTarget } from "./index";
import { useSlideMediaPicker } from "./integrations";

const IMPORT_TYPE_ICON: Record<ImportType, React.ReactNode> = {
  googleslides: <SiGoogleslides className="size-5 shrink-0 text-[#F4B400]" />,
  canva: <CanvaIconLogo className="size-5" />,
  pdf: <FaFilePdf className="size-5 shrink-0 text-[#F52102]" />,
  ppt: <RiFilePpt2Fill className="size-5 shrink-0 text-[#CC4A34]" />,
  image: <FaImage className="size-5 shrink-0 text-gray-700" />,
  custom: <RiSlideshowLine className="size-5 shrink-0" />,
};

type SettingsData = {
  displayModes: Record<string, DisplayMode>;
  autoplayEnabled: boolean;
  autoplayLoopDurationSeconds: number;
};

type SettingsModalProps = {
  onCustomSlideEdit: (target: EditorTarget) => void;
  onCollectFromOthers: () => void;
};

const SettingsModal = ({
  onCustomSlideEdit,
  onCollectFromOthers,
}: SettingsModalProps) => {
  const { isOpen, onToggle, resetData } = useOverlayToggle();

  const pluginApi = usePluginAPI();
  const mutableRendererData = pluginApi.renderer.useValtioData();

  const { mutate: removeImport } = trpc.slides.removeImport.useMutation();
  const { integrationHosts, pickMedia } = useSlideMediaPicker();

  const pluginData = pluginApi.scene.useData((x) => x.pluginData);
  const autoplay = pluginApi.renderer.useData((x) => x.autoplay);
  const rendererDisplayModes = pluginApi.renderer.useData(
    (x) => x.displayModes,
  );

  const importsList = useMemo(
    () => Object.values(pluginData.imports ?? {}),
    [pluginData.imports],
  );

  const replacingImportIds = useMemo(() => {
    const set = new Set<string>();
    for (const imp of importsList) {
      if (imp._isFetching && imp.replaceImportId) set.add(imp.replaceImportId);
    }
    return set;
  }, [importsList]);

  const visibleImports = useMemo(
    () =>
      importsList.filter((imp) => !(imp._isFetching && imp.replaceImportId)),
    [importsList],
  );

  const currentDisplayModes = useMemo(
    () =>
      Object.fromEntries(
        importsList.map((imp) => [
          imp.importId,
          getEffectiveDisplayMode(imp, rendererDisplayModes),
        ]),
      ) as Record<string, DisplayMode>,
    [importsList, rendererDisplayModes],
  );

  const handleSubmit = useCallback(
    (rawData: SettingsData) => {
      // Apply per-import display mode changes
      let anyDisplayModeChanged = false;
      for (const imp of importsList) {
        const newMode = rawData.displayModes?.[imp.importId];
        const oldMode = currentDisplayModes[imp.importId];
        if (newMode && newMode !== oldMode) {
          if (!mutableRendererData.displayModes) {
            mutableRendererData.displayModes = {};
          }
          mutableRendererData.displayModes[imp.importId] = newMode;
          anyDisplayModeChanged = true;
        }
      }

      // When switching display modes, reset click count
      if (anyDisplayModeChanged) {
        mutableRendererData.currentClickCount = 0;
      }

      // If autoplay just turned on, let's update the time
      if (!mutableRendererData.autoplay?.enabled && rawData.autoplayEnabled) {
        mutableRendererData.lastClickTimestamp = Date.now();
      }
      // If autoplay just turned off, freeze at the current autoplay position
      if (mutableRendererData.autoplay?.enabled && !rawData.autoplayEnabled) {
        const newPos = calculateAutoplayPosition({
          lastClickTimestamp: mutableRendererData.lastClickTimestamp,
          loopDurationMs: mutableRendererData.autoplay.loopDurationMs,
          baseIndex: mutableRendererData.currentSlideIndex ?? 0,
          baseClickCount: mutableRendererData.currentClickCount ?? 0,
          globalSlideClickCount: computeGlobalSlideClickCount(
            pluginData,
            mutableRendererData.displayModes,
          ),
        });
        activateSlide(
          valtioActivationTarget(mutableRendererData),
          pluginData,
          newPos.slideIndex,
          { clickCount: newPos.clickCount },
        );
      }
      if (!mutableRendererData.autoplay) {
        mutableRendererData.autoplay = {
          enabled: rawData.autoplayEnabled,
          loopDurationMs: rawData.autoplayLoopDurationSeconds * 1000,
        };
      } else {
        mutableRendererData.autoplay.enabled = rawData.autoplayEnabled;
        mutableRendererData.autoplay.loopDurationMs =
          rawData.autoplayLoopDurationSeconds * 1000;
      }

      resetData?.();
      onToggle?.();
      return Promise.resolve();
    },
    [
      currentDisplayModes,
      importsList,
      mutableRendererData,
      onToggle,
      pluginData,
      resetData,
    ],
  );

  const form = useForm<SettingsData>({
    values: {
      displayModes: currentDisplayModes,
      autoplayEnabled: autoplay?.enabled ?? false,
      autoplayLoopDurationSeconds: Math.max(
        1,
        Math.round((autoplay?.loopDurationMs ?? 10000) / 1000),
      ),
    },
  });

  const autoplayEnabled = form.watch("autoplayEnabled");

  const handleDeleteImport = useCallback(
    (importId: string) => {
      removeImport({
        pluginId: pluginApi.pluginContext.pluginId,
        importId,
      });
    },
    [removeImport, pluginApi.pluginContext.pluginId],
  );

  return (
    <Dialog open={isOpen ?? false} onOpenChange={onToggle ?? (() => {})}>
      {integrationHosts}

      <Form {...form}>
        <DialogContent
          size="3xl"
          render={<form onSubmit={form.handleSubmit(handleSubmit)} />}
        >
          <DialogHeader>
            <DialogTitle>Slides Settings</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <div className="flex flex-col gap-4">
              <div>
                <h3 className="font-bold text-lg mb-2">Autoplay</h3>
                <div className="w-full flex flex-col gap-3">
                  <CheckboxControl
                    control={form.control}
                    name="autoplayEnabled"
                    label="Enable autoplay"
                    description="Advance slides automatically after the configured interval."
                  />
                  {autoplayEnabled && (
                    <NumberInputControl
                      control={form.control}
                      name="autoplayLoopDurationSeconds"
                      label="Autoplay interval"
                      unit="s"
                      min={0.1}
                      max={600}
                      step={1}
                      className="max-w-40"
                    />
                  )}
                </div>
              </div>

              {!pluginApi.isPublicAccess && (
                <div>
                  <h3 className="font-bold text-lg mb-2">Collecting slides</h3>
                  <div className="flex items-center justify-between gap-3 border border-gray-200 rounded p-3">
                    <p className="text-sm text-secondary">
                      Share a link for people to send you slides.
                    </p>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      className="shrink-0"
                      onClick={() => {
                        onToggle?.();
                        onCollectFromOthers();
                      }}
                    >
                      <FaLink />
                      Manage links
                    </Button>
                  </div>
                </div>
              )}

              {visibleImports.length > 0 && (
                <div>
                  <h3 className="font-bold text-lg mb-2">Imports</h3>
                  <div className="flex flex-col gap-3">
                    {visibleImports.map((imp, idx) => {
                      const displayTitle = imp.name ?? `Import ${idx + 1}`;
                      const isBeingReplaced = replacingImportIds.has(
                        imp.importId,
                      );
                      const filteredOptions = [
                        {
                          title: "Google Slides",
                          description: (
                            <>
                              Uses the Google Slides embed renderer <br />
                              <div className="mt-2 flex gap-1 italic">
                                <FaCircleInfo className="m-1 shrink-0" />
                                Preserves the most functionality but takes the
                                longest to load
                              </div>
                            </>
                          ),
                          value: "googleslides" satisfies DisplayMode,
                        },
                        {
                          title: "PowerPoint",
                          description: (
                            <>
                              Plays the slides with their animations and
                              transitions <br />
                              <div className="mt-2 flex gap-1 italic">
                                <FaCircleInfo className="m-1 shrink-0" />
                                Rendered by PowerPoint for the web when the file
                                was imported
                              </div>
                            </>
                          ),
                          value: "powerpoint" satisfies DisplayMode,
                        },
                        {
                          title: "Image",
                          description: (
                            <>
                              Renders the presentation as images <br />
                              <div className="mt-2 flex gap-1 italic">
                                <FaCircleInfo className="m-1 shrink-0" />
                                Doesn't allow animations but is faster to load
                              </div>
                            </>
                          ),
                          value: "image" satisfies DisplayMode,
                        },
                      ].filter(
                        (x) =>
                          displayTypeMapping[x.value as DisplayMode].includes(
                            imp.type,
                          ) &&
                          (x.value !== "powerpoint" || hasOfficeSlideshow(imp)),
                      );
                      return (
                        <div
                          key={imp.importId}
                          className="flex flex-col gap-2 border border-gray-200 rounded p-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              {IMPORT_TYPE_ICON[imp.type]}
                              <h4
                                className="font-bold truncate"
                                title={displayTitle}
                              >
                                {displayTitle}
                              </h4>
                              {isBeingReplaced && (
                                <span className="text-xs italic text-secondary shrink-0">
                                  Replacing...
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {isCustomImport(imp) ? (
                                <Button
                                  type="button"
                                  size="xs"
                                  variant="outline"
                                  onClick={() => {
                                    onToggle?.();
                                    onCustomSlideEdit({
                                      importId: imp.importId,
                                      slideIndex: 0,
                                    });
                                  }}
                                >
                                  <FaPenToSquare />
                                  Edit
                                </Button>
                              ) : (
                                <Button
                                  type="button"
                                  size="xs"
                                  variant="outline"
                                  disabled={isBeingReplaced}
                                  onClick={() =>
                                    pickMedia({
                                      multiple: false,
                                      replaceImportId: imp.importId,
                                    })
                                  }
                                >
                                  {isBeingReplaced ? (
                                    <LoadingInline className="size-3" />
                                  ) : (
                                    <FaArrowsRotate />
                                  )}
                                  Replace
                                </Button>
                              )}
                              <LoginRequired message="Log in to delete slides">
                                <PopConfirm
                                  title="Delete this import?"
                                  description={`"${displayTitle}" and all of its slides will be removed.`}
                                  okText="Delete"
                                  onConfirm={() =>
                                    handleDeleteImport(imp.importId)
                                  }
                                >
                                  <Button
                                    type="button"
                                    size="xs"
                                    variant="outline"
                                    disabled={isBeingReplaced}
                                  >
                                    <FaTrash />
                                    Delete
                                  </Button>
                                </PopConfirm>
                              </LoginRequired>
                            </div>
                          </div>
                          {imp.type === "ppt" && imp.linkedFile && (
                            <div className="text-xs text-secondary">
                              <p
                                className="flex items-center gap-1 truncate"
                                title={imp.linkedFile.path}
                              >
                                <FaLink className="shrink-0" />
                                Linked to {imp.linkedFile.path}
                              </p>
                              {imp.linkedFile.error && (
                                <p className="text-red-600" role="alert">
                                  Couldn't update from the file:{" "}
                                  {imp.linkedFile.error}
                                </p>
                              )}
                            </div>
                          )}
                          {filteredOptions.length > 1 && (
                            <Accordion type="single" collapsible>
                              <AccordionItem
                                value="advanced"
                                className="border-0"
                              >
                                <AccordionTrigger className="py-1 text-sm">
                                  Advanced
                                </AccordionTrigger>
                                <AccordionContent className="pt-2">
                                  <OptionControl
                                    control={form.control}
                                    label="Display Mode"
                                    name={
                                      `displayModes.${imp.importId}` as `displayModes.${string}`
                                    }
                                    options={filteredOptions}
                                  />
                                </AccordionContent>
                              </AccordionItem>
                            </Accordion>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </DialogBody>
          <DialogFooter>
            <Button type="submit" variant="success">
              Save
            </Button>
            <Button variant="outline" onClick={onToggle}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Form>
    </Dialog>
  );
};

export default SettingsModal;
