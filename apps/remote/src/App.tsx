import { detectWebPSupport } from "@repo/lib";
import { MediaPickerProvider } from "@repo/media-picker/client";
import {
  AudioCheckProvider,
  AwarenessProvider,
  ErrorProvider,
  PluginDataProvider,
  PluginMetaDataProvider,
  useHandleKeyPress,
  usePluginMetaData,
} from "@repo/shared";
import { PublicAccessProvider } from "@repo/ui";
import { useEffect } from "react";
import { Route, Switch, useParams } from "wouter";

import "./App.css";
import { CaptureHost } from "./containers/Capture/CaptureHost";
import CentralContainer from "./containers/CentralContainer";
import { ProjectCueGuide } from "./containers/CueGuide/ProjectCueGuide";
import { OrganizationFonts } from "./containers/Fonts/OrganizationFonts";
import { GetAppSheet } from "./containers/GetAppSheet";
import { GuestControlGuard } from "./containers/GuestControlGuard";
import { PresentHereHost } from "./containers/Sidebar/PresentButton";
import { TopBar } from "./containers/TopBar";
import { useRendererSelection } from "./contexts/rendererSelection";
import { useNoOutputHint } from "./hooks/useNoOutputHint";

void detectWebPSupport();

function App() {
  return (
    <Switch>
      <Route nest path="/:orgSlug/:projectSlug" component={Root} />
      <Route component={RedirectToOrg} />
    </Switch>
  );
}

export default App;

function Root() {
  const params = useParams();
  const { selectedRendererId } = useRendererSelection();

  const { orgSlug, projectSlug } = params;

  return (
    <PluginMetaDataProvider
      orgSlug={orgSlug!}
      projectSlug={projectSlug!}
      type="remote"
    >
      <ErrorProvider>
        <GuestControlGuard>
          <AudioCheckProvider>
            <PluginDataProvider type="remote" rendererId={selectedRendererId}>
              <AwarenessProvider>
                <PublicAccessWrapper>
                  <MediaPickerProvider>
                    <Inner />
                  </MediaPickerProvider>
                </PublicAccessWrapper>
              </AwarenessProvider>
            </PluginDataProvider>
          </AudioCheckProvider>
        </GuestControlGuard>
      </ErrorProvider>
    </PluginMetaDataProvider>
  );
}

function PublicAccessWrapper({ children }: { children: React.ReactNode }) {
  const { isPublicAccess } = usePluginMetaData();
  return (
    <PublicAccessProvider isPublicAccess={isPublicAccess}>
      {children}
    </PublicAccessProvider>
  );
}

const Inner = () => {
  const handleKeyPress = useHandleKeyPress();

  useNoOutputHint();

  return (
    <div className="rt--app" tabIndex={0} onKeyDown={handleKeyPress}>
      <TopBar />
      <CentralContainer />
      <PresentHereHost />
      <CaptureHost />
      <OrganizationFonts />
      <ProjectCueGuide />
      <GetAppSheet />
    </div>
  );
};

function RedirectToOrg() {
  useEffect(() => {
    window.location.href = "/o";
  }, []);

  return <p>Redirecting...</p>;
}
