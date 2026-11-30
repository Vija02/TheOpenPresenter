import { isScreenRenderer } from "@repo/base-plugin";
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
import { useSearch } from "wouter";

// Set by the phone app
type NativeApp = { platform?: string; connection?: "direct" | "cloud" };

const nativeApp = (): NativeApp | undefined =>
  (window as unknown as { __TOP_NATIVE_APP__?: NativeApp }).__TOP_NATIVE_APP__;

const useConnectionLabel = () => {
  const search = useSearch();
  const app = nativeApp();
  if (app?.connection === "direct") {
    return "Straight to the computer running it, not through the cloud.";
  }
  // Cloud proxying to a Studio
  if (new URLSearchParams(search).has("pEndpoint")) {
    return "Through the cloud, to the computer running it.";
  }
  if (app?.connection === "cloud") {
    return "Through the cloud.";
  }
  return `Through ${window.location.host}.`;
};

const ConnectionModal = () => {
  const { isOpen, onToggle } = useOverlayToggle();
  const { awarenessData } = useAwareness();
  const connection = useConnectionLabel();

  const remoteCount = awarenessData.filter(
    (x) => x.user?.type === "remote",
  ).length;
  const screenCount = awarenessData.filter((x) =>
    isScreenRenderer(x.user),
  ).length;

  return (
    <Dialog open={isOpen ?? false} onOpenChange={onToggle ?? (() => {})}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Connection</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <dl className="rt--connection-info">
            <dt>Connected</dt>
            <dd>{connection}</dd>
            <dt>Remotes open</dt>
            <dd>{remoteCount}</dd>
            <dt>Screens showing it</dt>
            <dd>{screenCount}</dd>
          </dl>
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

export default ConnectionModal;
