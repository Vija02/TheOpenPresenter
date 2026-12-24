import recordButton from "@/assets/record-button.webp";
import recordDialog from "@/assets/record-dialog.webp";
import { Link as UILink, cn } from "@repo/ui";
import { Link } from "wouter";

export const ManualRecordingSteps = ({
  orgSlug,
  className,
}: {
  orgSlug?: string;
  className?: string;
}) => (
  <ol className={cn("list-decimal space-y-2 pl-5", className)}>
    <li className="sm:col-span-full">
      Open a project from{" "}
      {orgSlug ? (
        <UILink asChild>
          <Link href={`/o/${orgSlug}`}>Projects</Link>
        </UILink>
      ) : (
        <b>Projects</b>
      )}
      .
    </li>
    <li>
      Press the ● at the bottom.
      <Screenshot
        src={recordButton}
        alt="The ● button at the bottom of a project"
        width={960}
        height={360}
      />
    </li>
    <li>
      Press <b>Record</b>. Press <b>Stop</b> when you&apos;re done.
      <Screenshot
        src={recordDialog}
        alt="The Record button in the Recording window"
        width={992}
        height={320}
      />
    </li>
  </ol>
);

const Screenshot = (props: {
  src: string;
  alt: string;
  width: number;
  height: number;
}) => (
  <img
    {...props}
    className="mt-2 h-auto w-full rounded-sm border border-stroke"
  />
);
