import { OrganizationType } from "@repo/graphql";
import type { OrganizationKind } from "@repo/lib";
import type { OptionItem } from "@repo/ui";

export const organizationTypeOptions: OptionItem<OrganizationType>[] = [
  {
    value: OrganizationType.Church,
    title: "Faith community or ministry",
    description:
      "A church, campus or youth ministry, Christian school, mission or camp.",
  },
  {
    value: OrganizationType.Venue,
    title: "Non-religious organization",
    description: "A business, venue, school or event.",
  },
];

type OrganizationKindInfo = {
  title: string;
  /** Only where it helps people recognise themselves */
  description?: string;
  organizationType: OrganizationType;
  /** Usually meets on Sundays */
  sundays?: boolean;
};

export const organizationKindInfo: Record<
  OrganizationKind,
  OrganizationKindInfo
> = {
  church: {
    title: "Church",
    description: "Local church, house church or fellowship",
    organizationType: OrganizationType.Church,
    sundays: true,
  },
  ministry: {
    title: "Ministry or mission",
    description: "Christian charity, campus group, mission or camp",
    organizationType: OrganizationType.Church,
  },
  venue: {
    title: "Non-religious organization",
    description: "Business, venue, school or event",
    organizationType: OrganizationType.Venue,
  },
  other: {
    title: "Something else",
    description: "Tell us in a few words",
    organizationType: OrganizationType.Church,
  },
};

type FindStepCopy = {
  heading: string;
  subheading: string;
  label: string;
  placeholder: string;
  /** Shown before "Change" */
  changePrompt: string;
  joinHeading: string;
};

const churchFind: FindStepCopy = {
  heading: "Which church are you with?",
  subheading:
    "If someone from your church already uses TheOpenPresenter, we'll find them so you can join their team.",
  label: "Church name",
  placeholder: "e.g. Grace Community Church",
  changePrompt: "Not a church?",
  joinHeading: "Join an existing church",
};

const ministryFind: FindStepCopy = {
  heading: "Which ministry or mission are you with?",
  subheading:
    "If your ministry already has an account, we'll find it so you can join the team.",
  label: "Ministry name",
  placeholder: "e.g. University Christian Union",
  changePrompt: "Not a ministry or mission?",
  joinHeading: "Join an existing ministry",
};

const venueFind: FindStepCopy = {
  heading: "Which organization are you with?",
  subheading:
    "If your organization already has an account, we'll find it so you can join the team.",
  label: "Organization name",
  placeholder: "e.g. Riverside Conference Centre",
  changePrompt: "Actually a faith group?",
  joinHeading: "Join an existing organization",
};

const findCopy: Record<OrganizationKind, FindStepCopy> = {
  church: churchFind,
  ministry: ministryFind,
  venue: venueFind,
  other: { ...venueFind, changePrompt: "Picked the wrong one?" },
};

export const getFindStepCopy = (kind?: OrganizationKind | null) =>
  kind ? findCopy[kind] : churchFind;

type OrgTypeLabel = {
  projectDate: string;
};

const churchLabels: OrgTypeLabel = {
  projectDate: "Service Date",
};

const venueLabels: OrgTypeLabel = {
  projectDate: "Event Date",
};

export const getOrgTypeLabels = (
  organizationType?: OrganizationType | null,
): OrgTypeLabel => {
  if (organizationType === OrganizationType.Church) return churchLabels;
  if (organizationType === OrganizationType.Venue) return venueLabels;
  return venueLabels;
};
