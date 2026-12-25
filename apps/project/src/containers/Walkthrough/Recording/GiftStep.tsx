import { ExampleScreenRecording } from "@/containers/Recordings/ExampleRecording";
import { Button, DialogDescription, DialogTitle } from "@repo/ui";
import {
  PiArrowsClockwise,
  PiChatCircleText,
  PiGift,
  PiGraduationCap,
} from "react-icons/pi";

import { GiftScene } from "./GiftScene";
import { GIFT_TERMS } from "./giftOffer";

export const GiftStep = ({
  noun,
  onClose,
  onNext,
}: {
  noun: string;
  onClose: () => void;
  onNext: () => void;
}) => (
  <>
    <div className="grid h-full content-start overflow-y-auto sm:grid-cols-2 sm:content-stretch md:rounded-lg">
      <div className="relative h-88 sm:order-last sm:h-auto">
        <GiftScene state="opened" className="absolute inset-0 h-full" />
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="gift-recording z-10 w-62 rounded-md shadow-2xl">
            <ExampleScreenRecording />
          </div>
        </div>
      </div>
      <div className="flex flex-col justify-center gap-5 p-6 pb-0 sm:pb-6">
        <span className="flex items-center gap-1.5 self-start rounded-full bg-red-50 px-3 py-1 text-xs font-semibold text-red-700">
          <PiGift className="size-4" />
          {GIFT_TERMS}
        </span>
        <div className="stack-col items-stretch gap-2">
          <DialogTitle className="text-2xl font-bold leading-tight">
            Your {noun}s now have a replay button!
          </DialogTitle>
          <DialogDescription>
            Record what's on your screens, then press play to see the whole{" "}
            {noun} again.
          </DialogDescription>
        </div>
        <ul className="stack-col items-stretch gap-4 text-sm">
          {[
            {
              Icon: PiChatCircleText,
              title: "See how it went",
              text: "Wrong slide? Late lyrics? Go back and look.",
            },
            {
              Icon: PiGraduationCap,
              title: "Train new people",
              text: `Show them a real ${noun} from start to finish.`,
            },
            {
              Icon: PiArrowsClockwise,
              title: "Nothing to remember",
              text: `We can record every ${noun} for you.`,
            },
          ].map(({ Icon, title, text }) => (
            <li key={title} className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-sm bg-red-50 text-red-700">
                <Icon className="size-5" />
              </span>
              <div>
                <h3 className="font-bold">{title}</h3>
                <p className="text-secondary">{text}</p>
              </div>
            </li>
          ))}
        </ul>
        <div className="sticky bottom-0 flex items-center gap-2 bg-surface-primary max-sm:py-4">
          <Button variant="success" onClick={onNext}>
            Show me how
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Maybe later
          </Button>
        </div>
      </div>
    </div>
    <div className="gift-opening absolute inset-0 overflow-hidden md:rounded-lg">
      <GiftScene state="opening" className="h-full" />
    </div>
  </>
);
