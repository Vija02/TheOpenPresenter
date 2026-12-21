import { LayoutRenderer } from "@repo/layout/react";
import {
  Button,
  LoadingInline,
  OverlayToggle,
  PluginScaffold,
  Skeleton,
  Slide,
  SlideGrid,
} from "@repo/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FaArrowLeft, FaArrowRight, FaPlus } from "react-icons/fa";
import { LuChevronLeft, LuChevronRight } from "react-icons/lu";
import { MdCoPresent } from "react-icons/md";
import { VscEdit, VscSettingsGear } from "react-icons/vsc";

import { isCustomImport, resolvedSlideDoc } from "../../src/customSlides";
import {
  activateSlide,
  valtioActivationTarget,
} from "../../src/slides/activation";
import { computeGlobalSlideClickCount } from "../../src/slides/autoplay";
import {
  getClickCountForSlide,
  parseSlideRef,
  resolveSlide,
} from "../../src/slides/order";
import { usePluginAPI } from "../pluginApi";
import { useAutoplay } from "../utils/useAutoplay";
import CustomSlideEditorModal from "./CustomSlides/CustomSlideEditorModal";
import { useCustomSlides } from "./CustomSlides/useCustomSlides";
import { DriveVideoAccess } from "./DriveVideoAccess";
import Landing from "./Landing";
import { useLinkedFileSync } from "./LinkedFiles/useLinkedFileSync";
import PresenterView from "./PresenterView";
import SettingsModal from "./SettingsModal";
import { SlideImageLoading } from "./SlideImageLoading";
import { StepBadge, StepControls } from "./SlideSteps";
import { UploadLinksDialog } from "./UploadLinks/UploadLinksDialog";
import "./index.css";
import { useSlideMediaPicker } from "./integrations";

export type EditorTarget = { importId: string; slideIndex: number };

const Remote = () => {
  const pluginApi = usePluginAPI();
  const inView = pluginApi.remote.usePluginInView();
  const [isUploading, setIsUploading] = useState(false);

  useLinkedFileSync();

  // Stays mounted (hidden) while uploading so switching scenes doesn't lose it
  return inView || isUploading ? (
    <SlidesRemote
      isUploading={isUploading}
      onUploadingChange={setIsUploading}
    />
  ) : null;
};

type SlidesRemoteProps = {
  isUploading: boolean;
  onUploadingChange: (isUploading: boolean) => void;
};

const SlidesRemote = ({
  isUploading,
  onUploadingChange,
}: SlidesRemoteProps) => {
  const pluginApi = usePluginAPI();

  const sceneId = pluginApi.pluginContext.sceneId;
  const pluginData = pluginApi.scene.useData((x) => x.pluginData);

  const hasSlides = (pluginData.slideOrder?.length ?? 0) > 0;

  const isAnyImportFetching = useMemo(() => {
    return Object.values(pluginData.imports).some(
      (importData) => importData._isFetching,
    );
  }, [pluginData.imports]);

  const [editorTarget, setEditorTarget] = useState<EditorTarget | null>(null);
  const [isUploadLinksOpen, setIsUploadLinksOpen] = useState(false);
  const [isSpeakerViewOpen, setIsSpeakerViewOpen] = useState(false);

  const showLanding = isUploading || (!hasSlides && !isAnyImportFetching);
  const gridRef = useRef<HTMLDivElement>(null);

  const scrollUntilRef = useRef(0);
  const navigate = (keyType: "PREV" | "NEXT") => {
    scrollUntilRef.current = Date.now() + 2000;
    pluginApi.renderer.triggerKeyPress(keyType, sceneId);
  };

  return (
    <>
      {showLanding ? (
        <Landing
          onCustomSlideEdit={setEditorTarget}
          onUploadingChange={onUploadingChange}
        />
      ) : (
        <PluginScaffold
          title="Slides"
          pluginAPI={pluginApi}
          postToolbar={
            <>
              <OverlayToggle
                toggler={({ onToggle }) => (
                  <Button size="xs" variant="pill" onClick={onToggle}>
                    <VscSettingsGear />
                    Settings
                  </Button>
                )}
              >
                <SettingsModal
                  onCustomSlideEdit={setEditorTarget}
                  onCollectFromOthers={() => setIsUploadLinksOpen(true)}
                />
              </OverlayToggle>
            </>
          }
          toolbar={
            <div className="stack-row gap-x-4 gap-y-2 flex-wrap">
              <div className="stack-row">
                <Button
                  size="xs"
                  variant="pill"
                  onClick={() => setIsSpeakerViewOpen(true)}
                >
                  <MdCoPresent />
                  Speaker view
                </Button>
              </div>
              <div className="stack-row">
                <span className="hidden sm:inline font-bold text-white text-xs">
                  Navigate:
                </span>
                <Button
                  size="xs"
                  variant="pill"
                  onClick={() => navigate("PREV")}
                >
                  <FaArrowLeft />
                  Left
                </Button>
                <Button
                  size="xs"
                  variant="pill"
                  onClick={() => navigate("NEXT")}
                >
                  <FaArrowRight /> Right
                </Button>
              </div>
            </div>
          }
          body={
            <div className="p-3 flex-1 min-w-0 self-start min-h-full flex flex-col">
              <DriveVideoAccess />
              <div
                ref={gridRef}
                className="[&_[aria-current=true]]:scroll-my-3 pointer-coarse:[&_[aria-current=true]]:scroll-mb-24"
              >
                <SlideGrid pluginAPI={pluginApi}>
                  <RemoteHandler
                    gridRef={gridRef}
                    scrollUntilRef={scrollUntilRef}
                    onCustomSlideEdit={setEditorTarget}
                    onCollectFromOthers={() => setIsUploadLinksOpen(true)}
                  />
                </SlideGrid>
              </div>
              <TouchNav
                onPrev={() => navigate("PREV")}
                onNext={() => navigate("NEXT")}
              />
            </div>
          }
        />
      )}

      {editorTarget && (
        <CustomSlideEditorModal
          key={editorTarget.importId}
          importId={editorTarget.importId}
          initialSlideIndex={editorTarget.slideIndex}
          open
          onOpenChange={(open) => !open && setEditorTarget(null)}
        />
      )}

      <UploadLinksDialog
        isOpen={isUploadLinksOpen}
        onOpenChange={setIsUploadLinksOpen}
      />

      {isSpeakerViewOpen && (
        <PresenterView onClose={() => setIsSpeakerViewOpen(false)} />
      )}
    </>
  );
};

// Floating prev/next for touch devices
const TouchNav = ({
  onPrev,
  onNext,
}: {
  onPrev: () => void;
  onNext: () => void;
}) => (
  <div className="pointer-events-none sticky bottom-[max(1rem,env(safe-area-inset-bottom))] z-10 mt-auto hidden justify-end pt-4 pointer-coarse:flex">
    <div className="pointer-events-auto flex items-center gap-2 rounded-full bg-surface-primary/85 p-1 shadow-[0_8px_30px_rgb(0_0_0/0.18)] ring-1 ring-black/5 backdrop-blur-md select-none">
      <button
        type="button"
        aria-label="Previous slide"
        onClick={onPrev}
        className="flex size-14 items-center justify-center rounded-full text-secondary transition active:scale-90 active:bg-surface-tertiary"
      >
        <LuChevronLeft className="size-7" />
      </button>
      <button
        type="button"
        aria-label="Next slide"
        onClick={onNext}
        className="flex h-14 min-w-[110px] items-center justify-center gap-1 rounded-full bg-fill-default pl-6 pr-4 text-base font-semibold text-fill-default-fg shadow-sm transition active:scale-95 active:bg-fill-default-hover"
      >
        Next
        <LuChevronRight className="size-6" />
      </button>
    </div>
  </div>
);

type RemoteHandlerProps = {
  onCustomSlideEdit: (target: EditorTarget) => void;
  onCollectFromOthers: () => void;
  gridRef: React.RefObject<HTMLDivElement | null>;
  scrollUntilRef: React.RefObject<number>;
};

const RemoteHandler = ({
  onCustomSlideEdit,
  onCollectFromOthers,
  gridRef,
  scrollUntilRef,
}: RemoteHandlerProps) => {
  const pluginApi = usePluginAPI();

  const pluginData = pluginApi.scene.useData((x) => x.pluginData);
  const rendererData = pluginApi.renderer.useData((x) => x);

  const mutableRendererData = pluginApi.renderer.useValtioData();

  const { integrationHosts, pickMedia } = useSlideMediaPicker();
  const { createDeck, addSlide } = useCustomSlides();

  const resolvedSlides = pluginData.slideOrder
    .map((_, i) => resolveSlide(pluginData, i))
    .filter((x) => !!x);

  const fetchingImports = useMemo(
    () =>
      Object.values(pluginData.imports).filter(
        (importData) => importData._isFetching,
      ),
    [pluginData.imports],
  );

  const replacingImportIds = useMemo(() => {
    const set = new Set<string>();
    for (const imp of fetchingImports) {
      if (imp.replaceImportId) set.add(imp.replaceImportId);
    }
    return set;
  }, [fetchingImports]);

  const appendingFetchingImports = useMemo(
    () => fetchingImports.filter((imp) => !imp.replaceImportId),
    [fetchingImports],
  );

  const baseIndex = rendererData.currentSlideIndex ?? 0;
  const baseClickCount = rendererData.currentClickCount ?? 0;

  const globalSlideClickCount = useMemo(
    () => computeGlobalSlideClickCount(pluginData, rendererData.displayModes),
    [pluginData, rendererData.displayModes],
  );

  const {
    shouldAutoPlay,
    calculatedAutoplaySlideIndex,
    calculatedAutoplayClickCount,
  } = useAutoplay({
    baseIndex,
    baseClickCount,
    globalSlideClickCount,
  });

  const activeIndex = useMemo(() => {
    if (shouldAutoPlay && calculatedAutoplaySlideIndex !== null) {
      return calculatedAutoplaySlideIndex;
    }

    return baseIndex;
  }, [shouldAutoPlay, calculatedAutoplaySlideIndex, baseIndex]);

  // On open, centre the active slide.
  // The grid resizes after measuring, so follow it briefly
  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const scroll = () =>
      grid
        .querySelector('[aria-current="true"]')
        ?.scrollIntoView({ block: "center", behavior: "instant" });
    const observer = new ResizeObserver(scroll);
    observer.observe(grid);
    const timeout = setTimeout(() => observer.disconnect(), 500);
    return () => {
      clearTimeout(timeout);
      observer.disconnect();
    };
  }, [gridRef]);

  // After a nav button press, bring the new slide into view if needed
  useEffect(() => {
    if (Date.now() > scrollUntilRef.current) return;
    gridRef.current
      ?.querySelector('[aria-current="true"]')
      ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [activeIndex, gridRef, scrollUntilRef]);

  const activeClickCount =
    shouldAutoPlay && calculatedAutoplayClickCount !== null
      ? calculatedAutoplayClickCount
      : baseClickCount;

  const totalSlides = pluginData.slideOrder?.length ?? 0;

  const lastCustomDeckId = useMemo(() => {
    const order = pluginData.slideOrder ?? [];
    for (let i = order.length - 1; i >= 0; i--) {
      const ref = order[i];
      if (!ref) continue;
      const importData = pluginData.imports[parseSlideRef(ref).importId];
      if (isCustomImport(importData)) return importData.importId;
    }
    return null;
  }, [pluginData]);

  const handleCreateFromScratch = useCallback(() => {
    // Extend the deck
    if (lastCustomDeckId) {
      const newIndex = addSlide(lastCustomDeckId);
      if (newIndex !== null) {
        onCustomSlideEdit({ importId: lastCustomDeckId, slideIndex: newIndex });
      }
      return;
    }

    onCustomSlideEdit({ importId: createDeck(), slideIndex: 0 });
  }, [lastCustomDeckId, addSlide, createDeck, onCustomSlideEdit]);

  return (
    <>
      {integrationHosts}

      {resolvedSlides.map((slide) => {
        const isReplacing = replacingImportIds.has(slide.ref.importId);
        const index = slide.globalSlideIndex;
        const customImport = isCustomImport(slide.importData)
          ? slide.importData
          : null;
        const isCustom = customImport !== null;
        const isActive = index === activeIndex;
        // Only slides played natively (Google Slides / PowerPoint) have steps
        const totalSteps = getClickCountForSlide(
          pluginData,
          index,
          rendererData.displayModes,
        );

        return (
          <Slide
            key={slide.rawRef}
            pluginAPI={pluginApi}
            heading={`Slide ${index + 1}`}
            isActive={isActive}
            headingRight={
              isCustom ? (
                <div
                  className="flex items-center"
                  onClick={(e) => e.stopPropagation()}
                >
                  <Button
                    size="xs"
                    variant="ghost"
                    title="Edit slide"
                    onClick={() =>
                      onCustomSlideEdit({
                        importId: slide.ref.importId,
                        slideIndex: slide.localSlideIndex,
                      })
                    }
                  >
                    <VscEdit />
                  </Button>
                </div>
              ) : undefined
            }
            onClick={() => {
              activateSlide(
                valtioActivationTarget(mutableRendererData),
                pluginData,
                index,
                { clickCount: null },
              );
              pluginApi.renderer.setRenderCurrentScene();
            }}
          >
            {() => (
              <div className="group/slide center relative h-full w-full">
                <div
                  className="h-full w-full bg-black"
                  onDoubleClick={
                    isCustom
                      ? () =>
                          onCustomSlideEdit({
                            importId: slide.ref.importId,
                            slideIndex: slide.localSlideIndex,
                          })
                      : undefined
                  }
                >
                  <SlideImageLoading>
                    <LayoutRenderer
                      doc={resolvedSlideDoc(slide)}
                      data={{}}
                      frame={{ index: index + 1, total: totalSlides }}
                    />
                  </SlideImageLoading>
                </div>
                {totalSteps > 0 &&
                  (isActive ? (
                    <StepControls
                      slideIndex={index}
                      clickCount={activeClickCount}
                      totalSteps={totalSteps}
                      className="absolute inset-x-0 bottom-0 h-7"
                    />
                  ) : (
                    <StepBadge totalSteps={totalSteps} />
                  ))}
                {isReplacing && (
                  <div className="absolute bottom-1 right-1 flex items-center justify-center rounded-full bg-black/60 p-1 text-white">
                    <LoadingInline className="size-3" />
                  </div>
                )}
              </div>
            )}
          </Slide>
        );
      })}

      {/* Render skeletons when importing */}
      {appendingFetchingImports.flatMap((importData, importIdx) => {
        const knownCount = importData.thumbnailLinks?.length ?? 0;
        const isUnknownCount = knownCount === 0;
        const count = isUnknownCount ? 1 : knownCount;
        const prevCount = appendingFetchingImports
          .slice(0, importIdx)
          .reduce(
            (acc, imp) => acc + Math.max(imp.thumbnailLinks?.length ?? 0, 1),
            0,
          );
        return Array.from({ length: count }, (_, i) => (
          <Slide
            key={`fetching-${importData.importId}-${i}`}
            pluginAPI={pluginApi}
            heading={
              isUnknownCount
                ? ""
                : `Slide ${resolvedSlides.length + prevCount + i + 1}`
            }
          >
            {() => (
              <div className="relative h-full w-full">
                <Skeleton className="h-full w-full" />
                <div
                  className={`absolute inset-0 flex flex-col items-center justify-center gap-2 ${isUnknownCount ? "text-secondary" : "text-tertiary"}`}
                >
                  {isUnknownCount && <LoadingInline className="size-6" />}
                  <span className="text-sm font-medium">
                    {isUnknownCount ? "Importing..." : "Processing..."}
                  </span>
                </div>
              </div>
            )}
          </Slide>
        ));
      })}

      <Slide
        pluginAPI={pluginApi}
        heading=""
        onClick={() =>
          pickMedia({
            multiple: true,
            onCreateFromScratch: handleCreateFromScratch,
            onCollectFromOthers,
          })
        }
      >
        <div className="group h-full w-full flex flex-col items-center justify-center gap-2 border-2 border-dashed border-tertiary text-tertiary hover:border-secondary hover:text-secondary hover:bg-black/5 transition-colors cursor-pointer">
          <FaPlus className="size-6" />
          <span className="text-sm font-medium">Add slide</span>
        </div>
      </Slide>
    </>
  );
};

export default Remote;
