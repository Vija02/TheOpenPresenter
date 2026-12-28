import { FourOhFour, Skeleton, lazyWithRetry } from "@repo/ui";
import NProgress from "nprogress";
import { useEffect } from "react";
import { Redirect, Route, Switch, useLocation, useSearchParams } from "wouter";

import {
  ListLoading,
  RecordingLoading,
} from "./containers/Recordings/PageShell";
import ConnectPage from "./pages/connect";
import ForgotPage from "./pages/forgot";
import InvitationsAcceptPage from "./pages/invitations/accept";
import LoginPage from "./pages/login";
import OrganizationPage from "./pages/o";
import OrganizationSlugPage from "./pages/o/[slug]";
import OrganizationSlugBillingPage from "./pages/o/[slug]/billing";
import OrganizationSlugCloudPage from "./pages/o/[slug]/cloud";
import OrganizationSlugLatestPage from "./pages/o/[slug]/latest/[type]";
import OrganizationSlugMediaPage from "./pages/o/[slug]/media";
import OrganizationSlugScreensPage from "./pages/o/[slug]/screens";
import OrganizationSlugScreenAdminPage from "./pages/o/[slug]/screens/[screenSlug]/admin";
import OrganizationSlugScreenControlPage from "./pages/o/[slug]/screens/[screenSlug]/control";
import OrganizationSlugScreenEndedPage from "./pages/o/[slug]/screens/[screenSlug]/ended";
import OrganizationSlugScreenLoginPage from "./pages/o/[slug]/screens/[screenSlug]/login";
import OrganizationSlugScreenRequestPage from "./pages/o/[slug]/screens/[screenSlug]/request";
import OrganizationSlugGuestsPage from "./pages/o/[slug]/screens/guests";
import OrganizationSlugSettingsCategoriesPage from "./pages/o/[slug]/settings/categories";
import OrganizationSlugSettingsDeletePage from "./pages/o/[slug]/settings/delete";
import OrganizationSlugSettingsFontsPage from "./pages/o/[slug]/settings/fonts";
import OrganizationSlugSettingsGeneralPage from "./pages/o/[slug]/settings/general";
import OrganizationSlugSettingsLeavePage from "./pages/o/[slug]/settings/leave";
import OrganizationSlugSettingsLooksPage from "./pages/o/[slug]/settings/looks";
import OrganizationSlugSettingsMembersPage from "./pages/o/[slug]/settings/members";
import OrganizationSlugSettingsTagsPage from "./pages/o/[slug]/settings/tags";
import OrgCreateOrganizationPage from "./pages/org/create-organization";
import OrgJoinOrganizationPage from "./pages/org/join-organization";
import OrgJoinOrganizationAcceptPage from "./pages/org/join-organization/accept";
import OrgOverviewPage from "./pages/org/overview";
import QrScreenSelectPage from "./pages/qr/screen-select";
import RegisterPage from "./pages/register";
import ResetPage from "./pages/reset";
import SettingsDeletePage from "./pages/settings/delete";
import SettingsEmailsPage from "./pages/settings/emails";
import SettingsProfilePage from "./pages/settings/profile";
import SettingsSecurityPage from "./pages/settings/security";
import SetupScreenPage from "./pages/setup";
import UnsubscribePage from "./pages/unsubscribe";
import VerifyPage from "./pages/verify";

const OnboardingPage = lazyWithRetry(() => import("./pages/onboarding"), {
  fallback: <Skeleton className="h-40" />,
  catchCrashes: false,
});
const OrganizationSlugPluginsPage = lazyWithRetry(
  () => import("./pages/o/[slug]/plugins"),
  { fallback: <Skeleton className="h-40" />, catchCrashes: false },
);
// Only camera devices open it, and it brings the recorder
const CameraPage = lazyWithRetry(() => import("./pages/camera"), {
  fallback: <Skeleton className="h-40" />,
  catchCrashes: false,
});
const OrganizationSlugRecordingsPage = lazyWithRetry(
  () => import("./pages/o/[slug]/recordings"),
  { fallback: <ListLoading />, catchCrashes: false },
);

const OrganizationSlugRecordingPage = lazyWithRetry(
  () => import("./pages/o/[slug]/recordings/[recordingId]"),
  { fallback: <RecordingLoading />, catchCrashes: false },
);

const AdminSessionsPage = lazyWithRetry(
  () => import("./pages/admin/sessions"),
  {
    fallback: <Skeleton className="h-40" />,
    catchCrashes: false,
  },
);

const AdminSessionPage = lazyWithRetry(
  () => import("./pages/admin/sessions/[sessionId]"),
  { fallback: <Skeleton className="h-40" />, catchCrashes: false },
);

// ========================================================================== //
// ===============================! IMPORTANT !============================== //
// ========================================================================== //
/**
 * If adding a base route to this, we'll also need to add it to the `installProjectManagement.ts` file
 */
function App() {
  return (
    <>
      <LocationHandler />
      <Switch>
        <Route path="/invitations/*?">
          <Switch>
            <Route path="/invitations/accept">
              <InvitationsAcceptPage />
            </Route>
            <Route path="/invitations/*?">
              <FourOhFour />
            </Route>
          </Switch>
        </Route>
        <Route path="/o/*?">
          <Switch>
            <Route path="/o/:slug/latest/:type">
              <OrganizationSlugLatestPage />
            </Route>
            <Route path="/o/:slug/settings/*?">
              {({ slug }) => (
                <Switch>
                  <Route path="/o/:slug/settings/categories">
                    <OrganizationSlugSettingsCategoriesPage />
                  </Route>
                  <Route path="/o/:slug/settings/delete">
                    <OrganizationSlugSettingsDeletePage />
                  </Route>
                  <Route path="/o/:slug/settings/fonts">
                    <OrganizationSlugSettingsFontsPage />
                  </Route>
                  <Route path="/o/:slug/settings/general">
                    <OrganizationSlugSettingsGeneralPage />
                  </Route>
                  <Route path="/o/:slug/settings/leave">
                    <OrganizationSlugSettingsLeavePage />
                  </Route>
                  <Route path="/o/:slug/settings/looks">
                    <OrganizationSlugSettingsLooksPage />
                  </Route>
                  <Route path="/o/:slug/settings/members">
                    <OrganizationSlugSettingsMembersPage />
                  </Route>
                  <Route path="/o/:slug/settings/tags">
                    <OrganizationSlugSettingsTagsPage />
                  </Route>
                  <Route path="/o/:slug/settings/*?">
                    <Redirect href={`/o/${slug}/settings/general`} />
                  </Route>
                </Switch>
              )}
            </Route>
            <Route path="/o/:slug/billing">
              <OrganizationSlugBillingPage />
            </Route>
            <Route path="/o/:slug/media">
              <OrganizationSlugMediaPage />
            </Route>
            <Route path="/o/:slug/plugins">
              <OrganizationSlugPluginsPage />
            </Route>
            <Route path="/o/:slug/recordings/:recordingId">
              <OrganizationSlugRecordingPage />
            </Route>
            <Route path="/o/:slug/recordings">
              <OrganizationSlugRecordingsPage />
            </Route>
            <Route path="/o/:slug/cloud">
              <OrganizationSlugCloudPage />
            </Route>
            <Route path="/o/:slug/screens/*?">
              {({ slug }) => (
                <Switch>
                  <Route path="/o/:slug/screens/guests">
                    <OrganizationSlugGuestsPage />
                  </Route>
                  <Route path="/o/:slug/screens/:screenSlug/control">
                    <OrganizationSlugScreenControlPage />
                  </Route>
                  <Route path="/o/:slug/screens/:screenSlug/request">
                    <OrganizationSlugScreenRequestPage />
                  </Route>
                  <Route path="/o/:slug/screens/:screenSlug/admin">
                    <OrganizationSlugScreenAdminPage />
                  </Route>
                  <Route path="/o/:slug/screens/:screenSlug/login">
                    <OrganizationSlugScreenLoginPage />
                  </Route>
                  <Route path="/o/:slug/screens/:screenSlug/ended">
                    <OrganizationSlugScreenEndedPage />
                  </Route>
                  <Route path="/o/:slug/screens">
                    <OrganizationSlugScreensPage />
                  </Route>
                  <Route path="/o/:slug/screens/*?">
                    <Redirect href={`/o/${slug}/screens`} />
                  </Route>
                </Switch>
              )}
            </Route>
            <Route path="/o/:slug">
              <OrganizationSlugPage />
            </Route>
            <Route path="/o/*?">
              <OrganizationPage />
            </Route>
          </Switch>
        </Route>
        <Route path="/org/*?">
          <Switch>
            <Route path="/org/create-organization">
              <OrgCreateOrganizationPage />
            </Route>
            <Route path="/org/join-organization/*?">
              <Switch>
                <Route path="/org/join-organization/accept">
                  <OrgJoinOrganizationAcceptPage />
                </Route>
                <Route path="/org/join-organization">
                  <OrgJoinOrganizationPage />
                </Route>
                <Route path="/org/join-organization/*?">
                  <Redirect href="/org/join-organization" />
                </Route>
              </Switch>
            </Route>
            <Route path="/org/overview">
              <OrgOverviewPage />
            </Route>
            <Route path="/org/*?">
              <Redirect href="/org/overview" />
            </Route>
          </Switch>
        </Route>
        <Route path="/settings/*?">
          <Switch>
            <Route path="/settings/delete">
              <SettingsDeletePage />
            </Route>
            <Route path="/settings/emails">
              <SettingsEmailsPage />
            </Route>
            <Route path="/settings/profile">
              <SettingsProfilePage />
            </Route>
            <Route path="/settings/security">
              <SettingsSecurityPage />
            </Route>
            <Route path="/settings/*?">
              <Redirect href="/settings/profile" />
            </Route>
          </Switch>
        </Route>
        <Route path="/connect">
          <ConnectPage />
        </Route>
        <Route path="/forgot">
          <ForgotPage />
        </Route>
        <Route path="/login">
          <LoginPage />
        </Route>
        <Route path="/setup">
          <SetupScreenPage />
        </Route>
        <Route path="/onboarding">
          <OnboardingPage />
        </Route>
        <Route path="/qr/screen-select">
          <QrScreenSelectPage />
        </Route>
        <Route path="/register">
          <RegisterPage />
        </Route>
        <Route path="/reset">
          <ResetPage />
        </Route>
        <Route path="/unsubscribe">
          <UnsubscribePage />
        </Route>
        <Route path="/verify">
          <VerifyPage />
        </Route>
        <Route path="/camera">
          <CameraPage />
        </Route>
        <Route path="/admin/sessions/:sessionId">
          <AdminSessionPage />
        </Route>
        <Route path="/admin/sessions">
          <AdminSessionsPage />
        </Route>
        {/* !! IMPORTANT !! */}
        {/* Read the notice on the top of this file */}
        <Route>
          {/* Reload so that we hit express */}
          <Reload />
        </Route>
      </Switch>
    </>
  );
}

const Reload = () => {
  const [searchParams] = useSearchParams();
  if (searchParams.get("ref") === "p") {
    return <FourOhFour />;
  }

  useEffect(() => {
    const currentUrl = new window.URL(window.location.href);
    // Set this param so that we don't go into infinite loop
    currentUrl.searchParams.set("ref", "p");
    window.location.href = currentUrl.toString();
  });
  return null;
};

function LocationHandler() {
  const [location] = useLocation();

  useEffect(() => {
    NProgress.start();
    NProgress.done();
    window.scrollTo(0, 0);
  }, [location]);

  return null;
}

export default App;
