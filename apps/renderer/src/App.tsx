import { desktop } from "@repo/desktop-bridge";
import { outputProgramId, shownOutputId } from "@repo/layout";
import { useReadOutputs } from "@repo/layout/react";
import { detectWebPSupport } from "@repo/lib";
import {
  AudioCheckProvider,
  AwarenessProvider,
  ErrorProvider,
  PluginDataProvider,
  PluginMetaDataProvider,
} from "@repo/shared";
import { useData, useHandleKeyPress, usePluginData } from "@repo/shared";
import { Suspense, lazy, useEffect, useMemo } from "react";
import { Route, Switch, useParams, useSearch } from "wouter";

import { Body } from "./Body";
import { DesktopHandler } from "./DesktopHandler";
import { FullscreenButton } from "./FullscreenButton";
import { OrganizationFonts } from "./OrganizationFonts";
import { OutputPresenceReporter } from "./OutputPresence";
import { Screen } from "./Screen";
import { isNdiPage, isTransparentPage } from "./pageOptions";
import { LookSample } from "./preview/LookSample";
import { ReplayProject } from "./replay/ReplayProject";

const ReplayRoot = lazy(() =>
  import("./replay/ReplayRoot").then((m) => ({ default: m.ReplayRoot })),
);

void detectWebPSupport();

function App() {
  return (
    <Switch>
      <Route path="/s/:orgSlug/:screenSlug" component={Screen} />
      <Route nest path="/:orgSlug/:projectSlug" component={Root} />
      <Route component={RedirectToOrg} />
    </Switch>
  );
}

export default App;

function Root() {
  const params = useParams();
  const search = useSearch();

  const { orgSlug, projectSlug } = params;

  const rendererId = useMemo(() => {
    const searchParams = new URLSearchParams(search);
    return searchParams.get("renderer") || "1";
  }, [search]);

  const isPreview = useMemo(() => {
    const searchParams = new URLSearchParams(search);
    return searchParams.get("preview") === "1";
  }, [search]);

  // When passed, we draw only that hostElement rather than the layout/confidence monitor
  const hostElementId = useMemo(() => {
    const searchParams = new URLSearchParams(search);
    return searchParams.get("hostElement");
  }, [search]);

  // Used for looks preview before it's finalized, so we pass the raw spec
  const hostSpec = useMemo(() => {
    const searchParams = new URLSearchParams(search);
    return searchParams.get("hostSpec");
  }, [search]);

  // A look with a plugin's made-up content, for the looks dialog
  const lookSample = useMemo(() => {
    const searchParams = new URLSearchParams(search);
    const lookKey = searchParams.get("lookSample");
    return lookKey
      ? {
          lookKey,
          pluginName: searchParams.get("samplePlugin"),
          style: searchParams.get("sampleStyle"),
        }
      : null;
  }, [search]);

  const isReplay = useMemo(
    () => new URLSearchParams(search).get("replay") === "1",
    [search],
  );

  useEffect(() => {
    if (!hostElementId && !hostSpec && !lookSample && !isTransparentPage) {
      return;
    }

    const { documentElement, body } = document;
    documentElement.style.backgroundColor = "transparent";
    body.style.backgroundColor = "transparent";

    return () => {
      documentElement.style.backgroundColor = "";
      body.style.backgroundColor = "";
    };
  }, [hostElementId, hostSpec, lookSample]);

  const reviewId = useMemo(
    () => new URLSearchParams(search).get("review"),
    [search],
  );

  if (isReplay) {
    return (
      <ReplayProject
        orgSlug={orgSlug!}
        projectSlug={projectSlug!}
        reviewId={reviewId}
      >
        {(projectOverride) => (
          <PluginMetaDataProvider
            orgSlug={orgSlug!}
            projectSlug={projectSlug!}
            type="renderer"
            projectOverride={projectOverride}
          >
            <OrganizationFonts />
            <ErrorProvider>
              <AudioCheckProvider>
                <Suspense fallback={null}>
                  <ReplayRoot rendererId={rendererId} reviewId={reviewId} />
                </Suspense>
              </AudioCheckProvider>
            </ErrorProvider>
          </PluginMetaDataProvider>
        )}
      </ReplayProject>
    );
  }

  if (lookSample) {
    return (
      <PluginMetaDataProvider
        orgSlug={orgSlug!}
        projectSlug={projectSlug!}
        type="renderer"
        projectOptional
      >
        <OrganizationFonts />
        <ErrorProvider>
          <AudioCheckProvider>
            <div className="full-viewport">
              <LookSample
                lookKey={lookSample.lookKey}
                initialPluginName={lookSample.pluginName}
                style={lookSample.style ?? null}
                hostSpec={hostSpec}
              />
            </div>
          </AudioCheckProvider>
        </ErrorProvider>
      </PluginMetaDataProvider>
    );
  }

  return (
    <PluginMetaDataProvider
      orgSlug={orgSlug!}
      projectSlug={projectSlug!}
      type="renderer"
    >
      <OrganizationFonts />
      <ErrorProvider>
        <AudioCheckProvider>
          <PluginDataProvider
            type="renderer"
            rendererId={rendererId}
            isPreview={isPreview}
          >
            <AwarenessProvider>
              <AppInner
                hideFullscreenButton={
                  isPreview || !!hostElementId || !!hostSpec
                }
                hostElementId={hostElementId}
                hostSpec={hostSpec}
              />
            </AwarenessProvider>
          </PluginDataProvider>
        </AudioCheckProvider>
      </ErrorProvider>
    </PluginMetaDataProvider>
  );
}

export const AppInner = ({
  hideFullscreenButton,
  hostElementId = null,
  hostSpec = null,
  virtualScreen = null,
}: {
  hideFullscreenButton?: boolean;
  hostElementId?: string | null;
  hostSpec?: string | null;
  virtualScreen?: { id: string; name: string } | null;
}) => {
  const data = useData();
  const outputId = usePluginData().rendererId;
  const outputs = useReadOutputs({
    renderer: data.renderer,
    outputs: data.outputs,
  });
  const handleKeyPress = useHandleKeyPress(
    outputProgramId(outputs, shownOutputId(outputs, outputId)),
  );

  return (
    <div className="full-viewport" tabIndex={0} onKeyDown={handleKeyPress}>
      {desktop.isDesktop ? (
        <DesktopHandler>
          <Body hostElementId={hostElementId} hostSpec={hostSpec} />
          {!hideFullscreenButton && (
            <OutputPresenceReporter
              outputId={shownOutputId(outputs, outputId)}
              virtualScreen={virtualScreen}
            />
          )}
        </DesktopHandler>
      ) : (
        <>
          <Body hostElementId={hostElementId} hostSpec={hostSpec} />
          {!hideFullscreenButton && !isNdiPage && (
            // Unattended: its audience shouldn't see the button
            <FullscreenButton revealOnOpen={!virtualScreen} />
          )}
          {!hideFullscreenButton && (
            <OutputPresenceReporter
              outputId={shownOutputId(outputs, outputId)}
              virtualScreen={virtualScreen}
            />
          )}
        </>
      )}
    </div>
  );
};

function RedirectToOrg() {
  useEffect(() => {
    window.location.href = "/o";
  }, []);

  return <p>Redirecting...</p>;
}
