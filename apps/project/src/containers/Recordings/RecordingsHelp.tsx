import { HelpSheet, HelpTopic, Link as UILink } from "@repo/ui";
import { Link } from "wouter";

import { ManualRecordingSteps } from "./ManualRecordingSteps";

export const RecordingsHelp = ({ orgSlug }: { orgSlug: string }) => (
  <HelpSheet
    title="Recordings"
    description="A recording saves what your project shows as it happens: each slide, song and screen. Play it back later to see what was on screen, and when."
    iconOnly
    data-testid="recordings-help"
  >
    <HelpTopic title="How do I record?">
      <ManualRecordingSteps orgSlug={orgSlug} />
      <p className="mt-3">The recording then shows up on this page.</p>
    </HelpTopic>
    <HelpTopic title="Can I watch it while it's still recording?">
      Yes. Open it from this page any time.
    </HelpTopic>
    <HelpTopic title="How do I record every service?">
      Press the cog at the top right of this page and pick which services to
      record. Each one then records on its own.
    </HelpTopic>
    <HelpTopic title="Why didn't my project record by itself?">
      Check that it has a date and time, and that it's in a category that
      records automatically. You can see which ones do in{" "}
      <UILink asChild>
        <Link href={`/o/${orgSlug}/settings/categories`}>Categories</Link>
      </UILink>
      .
    </HelpTopic>
  </HelpSheet>
);
