import { ScreenFragment } from "@repo/graphql";
import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Link,
  useOverlayToggle,
} from "@repo/ui";
import QRCodeLib from "qrcode";
import { ReactNode, useCallback, useMemo, useState } from "react";
import { IconType } from "react-icons";
import {
  PiArrowRight,
  PiCopy,
  PiDesktopTower,
  PiDownloadSimple,
  PiGlobe,
  PiLightning,
  PiPresentation,
  PiSlidersHorizontal,
  PiTelevision,
} from "react-icons/pi";
import QRCode from "react-qr-code";
import { toast } from "react-toastify";
import { Link as WouterLink } from "wouter";

const DOWNLOAD_URL = "https://theopenpresenter.com/download";
const FIRE_TV_URL = "https://www.amazon.com/dp/B0GZG5HFSY";
const ANDROID_TV_URL =
  "https://play.google.com/store/apps/details?id=com.theopenpresenter.tv";

const buildScreenRendererUrl = (orgSlug: string, screenSlug: string) =>
  `${window.location.origin}/render/s/${orgSlug}/${screenSlug}`;

const buildScreenControlUrl = (orgSlug: string, screenSlug: string) =>
  `${window.location.origin}/o/${orgSlug}/screens/${screenSlug}/control`;

type Props = {
  orgSlug: string;
  screen: ScreenFragment;
};

export const SetupModal = ({ orgSlug, screen }: Props) => {
  const { isOpen, onToggle } = useOverlayToggle();

  const setupUrl = `${window.location.host}/setup`;
  const rendererUrl = useMemo(
    () => buildScreenRendererUrl(orgSlug, screen.slug),
    [orgSlug, screen.slug],
  );
  const controlUrl = useMemo(
    () => buildScreenControlUrl(orgSlug, screen.slug),
    [orgSlug, screen.slug],
  );

  const onCopy = useCallback(async (url: string, label: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success(`${label} copied`);
    } catch {
      toast.error("Failed to copy");
    }
  }, []);

  return (
    <Dialog open={isOpen ?? false} onOpenChange={onToggle ?? (() => {})}>
      <DialogContent size="2xl">
        <DialogHeader>
          <DialogTitle>Set up {screen.name}</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <Section
            number={1}
            title="Connect a display"
            description="Pick how the TV, monitor or projector will show it."
          >
            <ConnectDisplay
              screenName={screen.name}
              setupUrl={setupUrl}
              rendererUrl={rendererUrl}
              onCopy={onCopy}
            />
          </Section>

          <Section
            number={2}
            title="Choose what it shows"
            description="Any of these work. The display switches on its own."
          >
            <div className="grid gap-2 sm:grid-cols-3">
              <OptionCard icon={PiSlidersHorizontal} title="From this page">
                Close this and pick a project under <b>Quick select</b>.
              </OptionCard>
              <OptionCard icon={PiPresentation} title="From a project">
                In a project, press <b>Present</b> and pick <b>{screen.name}</b>{" "}
                under <b>On a virtual screen</b>.
              </OptionCard>
              <OptionCard icon={PiLightning} title="Automatically">
                Edit a{" "}
                <Link asChild>
                  <WouterLink href={`/o/${orgSlug}/settings/categories`}>
                    category
                  </WouterLink>
                </Link>
                , open <b>Automation</b> and turn on{" "}
                <b>Show on virtual screens automatically</b>. Its projects
                appear here before they start.
              </OptionCard>
            </div>
          </Section>

          <PhoneControl
            controlUrl={controlUrl}
            screenSlug={screen.slug}
            onCopy={onCopy}
          />
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={onToggle}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

type Method = "browser" | "studio" | "tv";

const METHODS: {
  id: Method;
  label: string;
  icon: IconType;
  worksWith: string;
}[] = [
  {
    id: "studio",
    label: "Studio app",
    icon: PiDesktopTower,
    worksWith: "Mini PCs and laptops (Windows, Mac, Linux)",
  },
  {
    id: "tv",
    label: "TV app",
    icon: PiTelevision,
    worksWith: "Fire TV Stick, Android TV and Google TV",
  },
  {
    id: "browser",
    label: "Web browser",
    icon: PiGlobe,
    worksWith:
      "Smart TVs and projectors, Raspberry Pi, anything with a browser",
  },
];

type ConnectProps = {
  screenName: string;
  setupUrl: string;
  rendererUrl: string;
  onCopy: (url: string, label: string) => void;
};

const ConnectDisplay = (props: ConnectProps) => {
  const [method, setMethod] = useState<Method>("studio");

  return (
    <>
      <div
        role="radiogroup"
        aria-label="How to connect"
        className="grid sm:grid-cols-3 gap-2"
      >
        {METHODS.map(({ id, label, icon: Icon, worksWith }) => {
          const selected = method === id;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => setMethod(id)}
              className={`flex flex-col items-start gap-1 rounded-sm border p-3 text-left cursor-pointer transition-colors ${
                selected
                  ? "border-fill-default bg-surface-secondary"
                  : "border-stroke hover:bg-surface-primary-hover"
              }`}
            >
              <span className="flex items-center gap-2 text-sm font-medium">
                <Icon className="size-5 text-secondary" />
                {label}
              </span>
              <span className="text-xs text-tertiary">{worksWith}</span>
            </button>
          );
        })}
      </div>

      {/* All panels share one grid cell, so the modal keeps the tallest one's height */}
      <div className="mt-4 grid">
        {METHODS.map(({ id }) => (
          <div
            key={id}
            className={`col-start-1 row-start-1 ${
              id === method ? "" : "invisible"
            }`}
            aria-hidden={id !== method}
          >
            <MethodSteps method={id} {...props} />
          </div>
        ))}
      </div>
    </>
  );
};

const MethodSteps = ({
  method,
  screenName,
  setupUrl,
  rendererUrl,
  onCopy,
}: ConnectProps & { method: Method }) => {
  if (method === "tv") {
    return (
      <>
        <Steps>
          <li>
            Install <b>TheOpenPresenter TV</b> from the{" "}
            <Link isExternal href={FIRE_TV_URL}>
              Amazon Appstore
            </Link>{" "}
            (Fire TV) or{" "}
            <Link isExternal href={ANDROID_TV_URL}>
              Google Play
            </Link>{" "}
            (Android TV / Google TV).
          </li>
          <li>Open it. A QR code appears on the TV.</li>
          <li>
            Scan it with your phone, sign in and choose <b>{screenName}</b>.
          </li>
        </Steps>
        <Hint>The TV opens straight into this screen from then on.</Hint>
      </>
    );
  }

  if (method === "studio") {
    return (
      <>
        <Steps>
          <li>
            Install{" "}
            <Link isExternal href={`${DOWNLOAD_URL}#studio`}>
              TheOpenPresenter Studio
            </Link>{" "}
            on the computer connected to the display.
          </li>
          <li>
            In Studio, open <b>Virtual screens</b> and pick the monitor.
          </li>
          <li>
            Choose <b>{screenName}</b>. It opens full screen on that monitor.
          </li>
        </Steps>
        <Hint>Can't see it? Sign in under Settings → Account in Studio.</Hint>
      </>
    );
  }

  return (
    <>
      <Steps>
        <li>
          Open a web browser on the device and go to:
          <div className="mt-2 flex items-center gap-2 rounded-sm border border-stroke bg-surface-secondary px-3 py-2">
            <code className="flex-1 min-w-0 truncate text-base font-medium">
              {setupUrl}
            </code>
            <Button
              variant="ghost"
              size="xs"
              onClick={() => onCopy(setupUrl, "Link")}
            >
              <PiCopy />
              Copy
            </Button>
          </div>
        </li>
        <li>
          Scan the QR code it shows with your phone, sign in and choose{" "}
          <b>{screenName}</b>.
        </li>
        <li>Make it full screen (F11 on most computers).</li>
      </Steps>
      <Hint>
        No phone handy?{" "}
        <button
          type="button"
          className="underline underline-offset-2 cursor-pointer"
          onClick={() => onCopy(rendererUrl, "Screen link")}
        >
          Copy this screen's direct link
        </button>{" "}
        instead.
      </Hint>
    </>
  );
};

const Section = ({
  number,
  title,
  description,
  children,
}: {
  number: number;
  title: string;
  description: string;
  children: ReactNode;
}) => (
  <section className="mb-7">
    <div className="flex items-center gap-2 mb-0.5">
      <span className="size-5 rounded-sm bg-fill-default text-fill-default-fg text-xs font-semibold flex items-center justify-center">
        {number}
      </span>
      <h3 className="font-semibold mb-0">{title}</h3>
    </div>
    <p className="text-sm text-secondary mb-3 ml-7">{description}</p>
    <div className="ml-7">{children}</div>
  </section>
);

const Steps = ({ children }: { children: ReactNode }) => (
  <ol className="list-decimal pl-5 space-y-2 text-sm marker:text-tertiary">
    {children}
  </ol>
);

const Hint = ({ children }: { children: ReactNode }) => (
  <p className="text-xs text-tertiary mt-3">{children}</p>
);

const OptionCard = ({
  icon: Icon,
  title,
  children,
}: {
  icon: IconType;
  title: string;
  children: ReactNode;
}) => (
  <div className="rounded-sm border border-stroke p-3 text-sm">
    <Icon className="size-5 text-secondary mb-1.5" />
    <p className="font-medium mb-0.5">{title}</p>
    <p className="text-secondary text-xs">{children}</p>
  </div>
);

// Optional, so it stays folded away
const PhoneControl = ({
  controlUrl,
  screenSlug,
  onCopy,
}: {
  controlUrl: string;
  screenSlug: string;
  onCopy: (url: string, label: string) => void;
}) => {
  const onDownloadQR = useCallback(async () => {
    const canvas = document.createElement("canvas");
    try {
      await QRCodeLib.toCanvas(canvas, controlUrl, {
        width: 1024,
        margin: 2,
        color: { dark: "#000000", light: "#ffffff" },
      });
    } catch (e: any) {
      toast.error("Failed to generate QR: " + (e?.message ?? "unknown"));
      return;
    }

    canvas.toBlob((blob) => {
      if (!blob) {
        toast.error("Failed to encode PNG");
        return;
      }
      const pngUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = pngUrl;
      link.download = `${screenSlug}-control-qr.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(pngUrl);
    }, "image/png");
  }, [controlUrl, screenSlug]);

  return (
    <details className="group rounded-sm border border-stroke">
      <summary className="cursor-pointer list-none flex items-center gap-2 px-3 py-2 text-sm text-secondary">
        <PiArrowRight className="transition-transform group-open:rotate-90" />
        Optional: let people control it from their phone
      </summary>
      <div className="px-3 pb-3 pt-1 flex flex-col sm:flex-row gap-4">
        <div className="bg-white p-3 rounded-sm border border-stroke self-start">
          <QRCode value={controlUrl} size={128} />
        </div>
        <div className="text-sm">
          <p className="text-secondary mb-3">
            Put this QR code near the screen. People can scan it to present from
            their phone. Choose who's allowed under Guest permissions on this
            page.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={onDownloadQR}>
              <PiDownloadSimple />
              Download QR
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => onCopy(controlUrl, "Control link")}
            >
              <PiCopy />
              Copy link
            </Button>
          </div>
        </div>
      </div>
    </details>
  );
};
