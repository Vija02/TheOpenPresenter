import { OrganizationType } from "@repo/graphql";

export const organizationKinds = [
  "church",
  "ministry",
  "venue",
  "other",
] as const;
export type OrganizationKind = (typeof organizationKinds)[number];

/** Persisted to `users.onboarding_data` */
export type OnboardingData = {
  organizationType?: OrganizationType;
  organizationKind?: OrganizationKind;
  /** What they typed for "Something else" */
  organizationKindOther?: string;
  completedAt?: string;
  skippedOrganization?: boolean;
  welcomeSeenAt?: string;

  /** From the browser; for sending emails at the right local time and language */
  timeZone?: string;
  locale?: string;
  /** Best guess (ISO 3166 alpha-2) from the browser's language, e.g. "GB" */
  country?: string;
};

const oneOf = <T extends string>(list: readonly T[], value: unknown) =>
  list.includes(value as T) ? (value as T) : undefined;

const str = (value: unknown, max = 200) =>
  typeof value === "string" && value.trim() !== ""
    ? value.slice(0, max)
    : undefined;

export const parseOnboardingData = (value: unknown): OnboardingData => {
  if (!value || typeof value !== "object") return {};
  const data = value as Record<string, unknown>;

  const parsed: OnboardingData = {
    organizationType: oneOf(
      Object.values(OrganizationType),
      data.organizationType,
    ),
    organizationKind: oneOf(organizationKinds, data.organizationKind),
    organizationKindOther: str(data.organizationKindOther),
    completedAt: str(data.completedAt),
    skippedOrganization: data.skippedOrganization === true,
    welcomeSeenAt: str(data.welcomeSeenAt),

    timeZone: str(data.timeZone, 64),
    locale: str(data.locale, 35),
    country:
      typeof data.country === "string" && /^[A-Z]{2}$/.test(data.country)
        ? data.country
        : undefined,
  };
  // Leave out what isn't saved, so spreading this doesn't wipe other values
  return Object.fromEntries(
    Object.entries(parsed).filter(([, v]) => v !== undefined),
  ) as OnboardingData;
};

/** Time zone, language and a guessed country from the browser */
export const detectLocaleInfo = (): Pick<
  OnboardingData,
  "timeZone" | "locale" | "country"
> => {
  if (typeof navigator === "undefined") return {};
  let timeZone: string | undefined;
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {}
  const languages = navigator.languages?.length
    ? navigator.languages
    : [navigator.language];
  // A written region ("en-GB") beats a guessed one ("en" -> US)
  const regionOf = (tag: string, guess: boolean) => {
    try {
      const locale = new Intl.Locale(tag);
      const region = (guess ? locale.maximize() : locale).region;
      // Skip UN M.49 areas like "419" (Latin America)
      return region && /^[A-Z]{2}$/.test(region) ? region : undefined;
    } catch {
      return undefined;
    }
  };
  const country =
    languages.map((t) => regionOf(t, false)).find(Boolean) ??
    regionOf(languages[0] ?? "", true);
  return { timeZone, locale: languages[0], country };
};
