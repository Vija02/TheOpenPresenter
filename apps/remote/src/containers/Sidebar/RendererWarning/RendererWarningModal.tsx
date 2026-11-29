import { AwarenessUserData } from "@repo/base-plugin";
import { useAwareness } from "@repo/shared";
import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  useOverlayToggle,
} from "@repo/ui";
import { FaTriangleExclamation } from "react-icons/fa6";

import "./RendererWarningModal.css";

const getStringFromUA = (ua: AwarenessUserData["userAgentInfo"]) => {
  return `${ua.browser.name} / ${ua.os.name}`;
};

// TODO: Move this to server and allow plugins to register
const errorSettings: Record<
  string,
  { title: string; description: string; action?: string }
> = {
  ERR_AUDIO_AUTOPLAY: {
    title: "Audio not enabled on one or more screens",
    description:
      "Due to browser limitation, you need to interact with your screen to enable audio.",
    action: "Click anywhere on your affected screen.",
  },
  ERR_GSLIDE_FALLBACK: {
    title: "Google Slides showing as pictures",
    description:
      "Google Slides didn't load on these screens, so each slide is shown as a picture. Animations and videos won't play.",
    action: "Reload the affected screen to try again.",
  },
};

// Codes may end in `:detail`, eg which deck failed
export const baseErrorCode = (code: string) => code.split(":")[0]!;

export const uniqueErrorCodes = (errors: string[]) => [
  ...new Set(errors.map(baseErrorCode)),
];

export const RendererWarningModal = () => {
  const { isOpen, onToggle } = useOverlayToggle();

  const awarenessData = useAwareness().awarenessData.filter(
    (x) => !x.user?.isPreview,
  );

  const allErrors = uniqueErrorCodes(
    awarenessData.map((x) => x.user?.errors ?? []).flat(),
  );

  return (
    <Dialog open={isOpen ?? false} onOpenChange={onToggle ?? (() => {})}>
      <DialogContent size="xl">
        <DialogHeader>
          <DialogTitle>Warnings</DialogTitle>
        </DialogHeader>
        <DialogBody>
          {allErrors.map((errorCode) => {
            if (!(errorCode in errorSettings)) {
              console.error("Unhandled Error Code: ", errorCode);
              return null;
            }

            const errorData = errorSettings[errorCode]!;

            return (
              <div
                key={errorCode}
                className="rt--renderer-warning-modal--container"
              >
                <div className="rt--renderer-warning-modal--title">
                  <div>
                    <FaTriangleExclamation />
                    <p>{errorData.title}</p>
                  </div>
                  <p>{errorData.description}</p>
                </div>
                <div className="rt--renderer-warning-modal--screen-affected">
                  <p>Screens affected:</p>
                  <ul>
                    {awarenessData
                      .filter((x) =>
                        x.user?.errors.some(
                          (code) => baseErrorCode(code) === errorCode,
                        ),
                      )
                      .map((x) => (
                        <li key={x.user!.id}>
                          {getStringFromUA(x.user!.userAgentInfo)}
                        </li>
                      ))}
                  </ul>
                </div>
                {!!errorData.action && (
                  <div className="rt--renderer-warning-modal--resolve">
                    <p>Steps to resolve:</p>
                    <p>{errorData.action}</p>
                  </div>
                )}
              </div>
            );
          })}
        </DialogBody>

        <DialogFooter>
          <Button variant="outline" onClick={onToggle}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
