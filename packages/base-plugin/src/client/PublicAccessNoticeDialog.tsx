import { getLoginUrl } from "@repo/lib";
import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/ui";

type Props = {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  message?: string;
};

export const PublicAccessNoticeDialog = ({
  isOpen,
  onClose,
  title = "Log in to use this",
  message = "You opened this project from its public link. Log in as a member of its organization to use this.",
}: Props) => {
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <DialogBody>{message}</DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Not now
          </Button>
          <Button asChild>
            <a href={getLoginUrl()}>Log in</a>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
