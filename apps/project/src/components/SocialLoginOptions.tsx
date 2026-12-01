import { appData } from "@repo/lib";
import { Button, OverlayToggle } from "@repo/ui";
import { useEffect, useRef } from "react";
import { BsApple, BsGithub, BsQrCodeScan } from "react-icons/bs";
import { FcGoogle } from "react-icons/fc";
import { IconType } from "react-icons/lib";

import QRLoginModal from "./QRLoginModal";

type SocialProvider = {
  service: string;
  label: string;
  icon: IconType;
  iconClassName?: string;
  enabled?: () => boolean;
};

export const socialProviders: SocialProvider[] = [
  {
    service: "google",
    label: "Google",
    icon: FcGoogle,
  },
  {
    service: "github",
    label: "GitHub",
    icon: BsGithub,
    iconClassName: "text-primary",
  },
  {
    service: "apple",
    label: "Apple",
    icon: BsApple,
    iconClassName: "text-primary",
    enabled: () => appData.getCustomEnv("APPLE_SIGN_IN_ENABLED") === "1",
  },
];

export interface SocialLoginOptionsProps {
  next: string;
  persistSession?: boolean;
  buttonTextFromService?: (service: string) => string;
  autoOpenQRLogin?: boolean;
  showQRLogin?: boolean;
  loginHint?: string;
  services?: string[];
}

function defaultButtonTextFromService(service: string) {
  return service;
}

export function SocialLoginOptions({
  next,
  persistSession,
  buttonTextFromService = defaultButtonTextFromService,
  autoOpenQRLogin = false,
  showQRLogin = true,
  loginHint,
  services,
}: SocialLoginOptionsProps) {
  const persistSessionParam = persistSession ? "&persist-session=1" : "";
  const loginHintParam = loginHint
    ? `&login_hint=${encodeURIComponent(loginHint)}`
    : "";
  const qrToggleRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (autoOpenQRLogin && qrToggleRef.current) {
      qrToggleRef.current();
    }
  }, [autoOpenQRLogin]);

  const hrefFor = (service: string) =>
    `/auth/${service}?next=${encodeURIComponent(next)}${persistSessionParam}${loginHintParam}`;

  return (
    <div className="stack-col gap-2 w-full">
      <div className="stack-row flex-wrap gap-2 w-full">
        {socialProviders
          .filter(
            (provider) =>
              (!services || services.includes(provider.service)) &&
              (provider.enabled?.() ?? true),
          )
          .map((provider) => (
            <Button
              key={provider.service}
              asChild
              variant="outline"
              size="lg"
              className="flex-1 hover:no-underline"
              data-testid={`loginpage-social-${provider.service}`}
            >
              <a href={hrefFor(provider.service)}>
                <provider.icon
                  className={`size-5 ${provider.iconClassName ?? ""}`}
                />
                {buttonTextFromService(provider.label)}
              </a>
            </Button>
          ))}
      </div>

      {showQRLogin && (
        <OverlayToggle
          toggler={({ onToggle }) => {
            qrToggleRef.current = onToggle;
            return (
              <Button
                variant="outline"
                size="lg"
                className="w-full"
                onClick={onToggle}
                data-testid="loginpage-qr-button"
              >
                <BsQrCodeScan className="size-5 text-primary" />
                Login with phone
              </Button>
            );
          }}
        >
          <QRLoginModal next={next} persistSession={persistSession} />
        </OverlayToggle>
      )}

      <p className="lineText w-full text-tertiary text-xs">OR</p>
    </div>
  );
}
