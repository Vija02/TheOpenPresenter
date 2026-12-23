import { SharedOrgLayout } from "@/components/SharedOrgLayout";
import { BillingLink } from "@/containers/Billing/BillingLink";
import CreateScreenModal from "@/containers/Screen/CreateScreenModal";
import { PendingRequestsPanel } from "@/containers/Screen/PendingRequestsPanel";
import { useOrganizationSlug } from "@/lib/permissionHooks/organization";
import {
  ScreenFragment,
  useOrganizationScreensIndexPageQuery,
} from "@repo/graphql";
import {
  Alert,
  Button,
  HelpSheet,
  HelpTopic,
  Link,
  OverlayToggle,
} from "@repo/ui";
import type { ReactNode } from "react";
import { IconType } from "react-icons";
import {
  PiArrowRight,
  PiBaby,
  PiDesktopTower,
  PiDoorOpen,
  PiGlobe,
  PiMicrophoneStage,
  PiPlus,
  PiTelevision,
  PiTelevisionSimple,
  PiUsers,
  PiUsersThree,
} from "react-icons/pi";
import { Link as WouterLink, useLocation } from "wouter";

type ScreenItem = ScreenFragment & { overCloudLimit?: boolean | null };

const OrganizationScreensPage = () => {
  const orgSlug = useOrganizationSlug();
  const query = useOrganizationScreensIndexPageQuery({
    variables: { slug: orgSlug },
  });
  const { data, fetching } = query[0];

  const organizationId = data?.organizationBySlug?.id;
  const screens = data?.organizationBySlug?.screens.nodes ?? [];
  const screenLimit = data?.organizationBySlug?.screenLimit ?? null;
  const billingHref =
    data?.organizationBySlug?.billingUrl ?? `/o/${orgSlug}/billing`;
  const isEmpty = !fetching && !!data && screens.length === 0;

  return (
    <SharedOrgLayout title="Virtual Screens" sharedOrgQuery={query}>
      {organizationId && (
        <div className="mb-6 empty:hidden">
          <PendingRequestsPanel organizationId={organizationId} />
        </div>
      )}

      {isEmpty ? (
        <EmptyState organizationId={organizationId} billingHref={billingHref} />
      ) : (
        <ScreensOverview
          organizationId={organizationId}
          orgSlug={orgSlug}
          screens={screens}
          screenLimit={screenLimit}
          billingHref={billingHref}
        />
      )}
    </SharedOrgLayout>
  );
};

export default OrganizationScreensPage;

const NewScreenButton = ({
  organizationId,
  billingHref,
  label,
  size,
}: {
  organizationId: string | undefined;
  billingHref: string;
  label: string;
  size?: "sm" | "default";
}) => {
  const orgSlug = useOrganizationSlug();
  const [, setLocation] = useLocation();
  if (!organizationId) return null;
  return (
    <OverlayToggle
      toggler={({ onToggle }) => (
        <Button variant="success" size={size} onClick={onToggle}>
          <PiPlus />
          {label}
        </Button>
      )}
    >
      <CreateScreenModal
        organizationId={organizationId}
        billingHref={billingHref}
        onCreated={(screen) =>
          setLocation(`/o/${orgSlug}/screens/${screen.slug}/admin?setup=1`)
        }
      />
    </OverlayToggle>
  );
};

const GuestsLink = ({ orgSlug }: { orgSlug: string }) => (
  <Link asChild>
    <WouterLink
      href={`/o/${orgSlug}/screens/guests`}
      className="text-xs text-tertiary! inline-flex items-center gap-1"
    >
      <PiUsers />
      Manage registered guests
    </WouterLink>
  </Link>
);

// ---------------------------------------------------------------------------
// Empty state: explain what a virtual screen is before asking for anything
// ---------------------------------------------------------------------------

const EmptyState = ({
  organizationId,
  billingHref,
}: {
  organizationId: string | undefined;
  billingHref: string;
}) => (
  <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] items-center lg:min-h-[calc(100dvh-10rem)]">
    <div className="max-w-xl">
      <div className="size-14 rounded-sm bg-surface-secondary text-primary flex items-center justify-center mb-5">
        <PiTelevisionSimple className="size-8" />
      </div>
      <h1 className="text-3xl font-bold mb-2">Virtual Screens</h1>
      <p className="text-xl font-semibold text-primary mb-2">
        Set up each display once. Then send it anything.
      </p>
      <p className="text-secondary mb-6">
        A virtual screen is a display that always shows TheOpenPresenter. Set it
        up once and leave it running. From then on, you choose what it shows
        from here, without walking over to it.
      </p>

      <UseCases />

      <Requirements />

      <div className="mt-8">
        <NewScreenButton
          organizationId={organizationId}
          billingHref={billingHref}
          label="New virtual screen"
        />
      </div>
    </div>

    <ExamplePreview />
  </div>
);

const USE_CASES: { icon: IconType; label: string }[] = [
  { icon: PiBaby, label: "Kids rooms" },
  { icon: PiDoorOpen, label: "Lobby and foyer screens" },
  { icon: PiMicrophoneStage, label: "Confidence monitors" },
  { icon: PiUsersThree, label: "Meeting rooms" },
];

const UseCases = () => (
  <div className="mb-6">
    <p className="text-sm font-medium text-tertiary mb-2">Perfect for</p>
    <div className="flex flex-wrap gap-2">
      {USE_CASES.map(({ icon: Icon, label }) => (
        <span
          key={label}
          className="inline-flex items-center gap-1.5 rounded-sm border border-stroke bg-surface-primary px-3 py-1 text-sm"
        >
          <Icon className="size-4 text-secondary" />
          {label}
        </span>
      ))}
    </div>
  </div>
);

const DEVICE_OPTIONS: { icon: IconType; title: string; body: string }[] = [
  {
    icon: PiGlobe,
    title: "Web browser",
    body: "On any computer or smart TV.",
  },
  {
    icon: PiDesktopTower,
    title: "Studio app",
    body: "On a PC connected to the display.",
  },
  {
    icon: PiTelevision,
    title: "TV stick",
    body: "Plugged into the TV, running our TV app.",
  },
];

const Requirements = () => (
  <div className="mt-6 rounded-sm border border-stroke bg-surface-secondary/60 p-3 text-sm">
    <p className="font-medium">What you need</p>
    <p className="text-secondary mb-3">
      A TV, monitor or projector, plus one of these to show the screen:
    </p>
    <div className="grid gap-2 sm:grid-cols-3">
      {DEVICE_OPTIONS.map(({ icon: Icon, title, body }) => (
        <div
          key={title}
          className="rounded-sm border border-stroke bg-surface-primary p-2.5"
        >
          <Icon className="size-5 text-secondary mb-1" />
          <p className="font-medium">{title}</p>
          <p className="text-xs text-tertiary">{body}</p>
        </div>
      ))}
    </div>
  </div>
);

// Illustrative only: shows what the page looks like once screens exist.
const ExamplePreview = () => (
  <div
    aria-hidden
    className="rounded-sm border border-stroke bg-gradient-to-br from-surface-secondary to-surface-primary p-5 lg:p-6 select-none"
  >
    <div className="flex items-center gap-2 text-xs font-medium text-secondary mb-3">
      <span className="size-2 rounded-sm bg-fill-success" />
      Your screens, once set up
      <span className="ml-auto rounded-sm border border-stroke bg-surface-primary px-1.5 py-0.5 text-[10px] text-tertiary">
        example
      </span>
    </div>

    <div className="relative">
      <TvMock>
        <div className="flex flex-col items-center justify-center h-full text-center px-6">
          <p className="text-white/60 text-[10px] uppercase tracking-widest mb-1">
            Welcome
          </p>
          <p className="text-white text-lg font-semibold leading-tight">
            Sunday Service
          </p>
          <div className="mt-3 h-1 w-16 rounded-sm bg-white/30" />
        </div>
      </TvMock>

      <div className="absolute -bottom-3 -left-2 flex items-center gap-1.5 rounded-sm border border-stroke bg-surface-primary shadow-md px-2 py-1.5 text-[10px] text-secondary">
        <PiDesktopTower className="size-4" />
        Mini PC
        <span className="size-1.5 rounded-sm bg-fill-success" />
      </div>
    </div>

    <div className="mt-8 rounded-sm border border-stroke bg-surface-primary divide-y divide-stroke text-sm">
      {[
        { name: "Lobby", status: "Announcements", live: true },
        { name: "Kids Room", status: "Sunday Service", live: true },
        { name: "Confidence Monitor", status: "Sunday Service", live: true },
        { name: "Meeting Room", status: "Idle", live: false },
      ].map((row) => (
        <div key={row.name} className="flex items-center gap-3 px-3 py-2">
          <StatusDot live={row.live} />
          <span className="font-medium">{row.name}</span>
          <span className="ml-auto text-tertiary truncate">{row.status}</span>
        </div>
      ))}
    </div>
  </div>
);

const TvMock = ({ children }: { children: ReactNode }) => (
  <div>
    <div className="rounded-sm bg-gray-900 p-1.5 shadow-md">
      <div className="aspect-video rounded-sm bg-gradient-to-br from-gray-700 to-gray-900 overflow-hidden">
        {children}
      </div>
    </div>
    <div className="mx-auto h-2 w-16 bg-gray-800 rounded-sm" />
  </div>
);

const StatusDot = ({ live }: { live: boolean }) => (
  <span
    className={`inline-block size-2 shrink-0 rounded-sm ${
      live ? "bg-fill-success" : "bg-stroke-emphasis"
    }`}
  />
);

// ---------------------------------------------------------------------------
// Overview: the organization already has screens
// ---------------------------------------------------------------------------

const ScreensOverview = ({
  organizationId,
  orgSlug,
  screens,
  screenLimit,
  billingHref,
}: {
  organizationId: string | undefined;
  orgSlug: string;
  screens: readonly ScreenItem[];
  screenLimit: number | null;
  billingHref: string;
}) => {
  const atLimit = screenLimit !== null && screens.length >= screenLimit;
  const notOnCloud = screens.filter((s) => s.overCloudLimit).length;
  return (
    <>
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-6">
        <div className="min-w-0">
          <div className="flex items-center gap-1 mb-1">
            <h1 className="text-2xl font-bold mb-0">Virtual Screens</h1>
            <ScreensHelp orgSlug={orgSlug} />
          </div>
          <p className="text-secondary max-w-2xl">
            Your organization's displays. Choose what each one shows and it
            updates on its own.
          </p>
        </div>
        <div className="shrink-0">
          {atLimit ? (
            <Button variant="outline" size="sm" asChild>
              <BillingLink href={billingHref}>
                Upgrade for more screens
              </BillingLink>
            </Button>
          ) : (
            <NewScreenButton
              organizationId={organizationId}
              billingHref={billingHref}
              label="New"
              size="sm"
            />
          )}
        </div>
      </div>

      {notOnCloud > 0 && (
        <Alert
          variant="warning"
          className="mb-6"
          title={
            notOnCloud === 1
              ? "1 screen isn't on the cloud"
              : `${notOnCloud} screens aren't on the cloud`
          }
          subtitle="Your cloud plan has no room for more screens, so these only work on this computer. Upgrade, or delete screens you don't need."
          action={
            <BillingLink
              href={billingHref}
              className="text-sm font-medium text-inherit! underline underline-offset-2"
            >
              See plans
            </BillingLink>
          }
        />
      )}

      {atLimit && notOnCloud === 0 && (
        <Alert
          className="mb-6"
          title={`The Free plan includes up to ${screenLimit} virtual screens`}
          subtitle="Upgrade to add more."
          action={
            <BillingLink
              href={billingHref}
              className="text-sm font-medium text-inherit! underline underline-offset-2"
            >
              See plans
            </BillingLink>
          }
        />
      )}

      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 mb-10">
        {screens.map((screen) => (
          <ScreenCard key={screen.id} screen={screen} orgSlug={orgSlug} />
        ))}
      </div>

      <GuestsLink orgSlug={orgSlug} />
    </>
  );
};

const ScreensHelp = ({ orgSlug }: { orgSlug: string }) => (
  <HelpSheet
    title="Virtual Screens"
    description="A virtual screen is a display that always shows TheOpenPresenter. Set it up once and leave it running. From then on, you choose what it shows from here, without walking over to it."
    iconOnly
    data-testid="screens-help"
  >
    <HelpTopic title="Where is it useful?">
      Anywhere a display should always be ready: kids rooms, lobby and foyer
      screens, confidence monitors and meeting rooms.
    </HelpTopic>
    <HelpTopic title="What do I need?">
      A TV, monitor or projector, plus one of these to show the screen: a web
      browser on any computer or smart TV, the Studio app on a PC, or our TV app
      on a TV stick.
    </HelpTopic>
    <HelpTopic title="How do I set one up?">
      Open the screen here and press Setup. Open its link in a browser on the
      display, or pick the screen in the Studio or TV app. Leave it running.
    </HelpTopic>
    <HelpTopic title="How do I change what it shows?">
      Open the screen here and pick a project, or use the project's Present
      menu. The display switches on its own.
    </HelpTopic>
    <HelpTopic title="Can other people use it?">
      Yes. People can scan the screen's QR code to present from their phone.
      Choose who's allowed on each screen, and manage{" "}
      <Link asChild>
        <WouterLink href={`/o/${orgSlug}/screens/guests`}>
          registered guests
        </WouterLink>
      </Link>
      .
    </HelpTopic>
  </HelpSheet>
);

const ScreenCard = ({
  screen,
  orgSlug,
}: {
  screen: ScreenItem;
  orgSlug: string;
}) => {
  const current = screen.currentProject;
  const isLive = !!screen.currentProjectId;
  const projectName = current
    ? current.name !== ""
      ? current.name
      : "Untitled project"
    : isLive
      ? "Assigned project"
      : null;

  return (
    <WouterLink
      href={`/o/${orgSlug}/screens/${screen.slug}/admin`}
      className="group block rounded-sm border border-stroke bg-surface-primary p-3 no-underline! text-primary hover:border-stroke-emphasis hover:shadow-sm transition-all"
    >
      <div
        className={`aspect-video rounded-sm overflow-hidden flex items-center justify-center text-center px-4 ${
          isLive
            ? "bg-gradient-to-br from-gray-700 to-gray-900 text-white"
            : "bg-surface-secondary border border-dashed border-stroke text-tertiary"
        }`}
      >
        {isLive ? (
          <span className="font-semibold leading-tight line-clamp-2">
            {projectName}
          </span>
        ) : (
          <span className="flex flex-col items-center gap-1 text-sm">
            <PiTelevisionSimple className="size-6" />
            Nothing showing
          </span>
        )}
      </div>

      <div className="flex items-center gap-2 mt-3 px-1">
        <StatusDot live={isLive} />
        <div className="min-w-0 flex-1">
          <h3 className="font-medium truncate">{screen.name}</h3>
          <p className="text-xs text-tertiary truncate">
            {isLive ? `Showing ${projectName}` : "Idle"}
          </p>
          {screen.overCloudLimit && (
            <p className="text-xs text-fill-warning truncate">
              Only on this computer
            </p>
          )}
        </div>
        <PiArrowRight className="shrink-0 text-tertiary transition-transform group-hover:translate-x-0.5" />
      </div>
    </WouterLink>
  );
};
