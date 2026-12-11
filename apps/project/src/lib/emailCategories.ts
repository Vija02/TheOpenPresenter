import { EmailCategory } from "@repo/graphql";

/** How each kind of optional email is described to users, in the order shown on the settings page. */
export const emailCategoryInfo: Record<
  EmailCategory,
  { label: string; description: string }
> = {
  [EmailCategory.Summaries]: {
    label: "Summaries",
    description:
      "After a service or event: where to find your recording and how it went.",
  },
  [EmailCategory.Reminders]: {
    label: "Reminders",
    description: "A heads-up before an upcoming service or event.",
  },
  [EmailCategory.Onboarding]: {
    label: "Getting started tips",
    description: "A few emails in your first weeks to help you get set up.",
  },
  [EmailCategory.Tips]: {
    label: "Tips and ideas",
    description:
      "Ideas and how-tos to get more out of your services and events.",
  },
  [EmailCategory.ProductUpdates]: {
    label: "Product updates",
    description: "News about new features and apps.",
  },
  [EmailCategory.Feedback]: {
    label: "Feedback requests",
    description: "Request for odd short surveys or a chance to try new things early.",
  },
};

export const emailCategories = Object.keys(
  emailCategoryInfo,
) as EmailCategory[];

/** Turns the `category` from an email link (e.g. "onboarding") into an EmailCategory */
export const parseEmailCategory = (
  value: string | null,
): EmailCategory | null => {
  const upper = value?.toUpperCase();
  return (Object.values(EmailCategory) as string[]).includes(upper ?? "")
    ? (upper as EmailCategory)
    : null;
};
