import AsyncStorage from "@react-native-async-storage/async-storage";
import { generateSlug } from "random-word-slugs";

import { gql } from "./api";
import { CategorySchedule } from "./categorySchedule";

export type Project = {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
  updatedAt: string;
  targetDate: string | null;
  targetTime: string | null;
  category: { id: string; name: string } | null;
};

export type Category = CategorySchedule & {
  id: string;
  name: string;
  isDefault: boolean;
  showInFilter: boolean;
  templateProjectId: string | null;
};

const PROJECTS_QUERY = /* GraphQL */ `
  query MobileProjects($slug: String!) {
    organizationBySlug(slug: $slug) {
      id
      name
      slug
      projects(
        condition: { isTemporary: false }
        orderBy: [TARGET_DATE_DESC, UPDATED_AT_DESC]
      ) {
        nodes {
          id
          name
          slug
          createdAt
          updatedAt
          targetDate
          targetTime
          category {
            id
            name
          }
        }
      }
      categories(orderBy: [SORT_ORDER_ASC, NAME_ASC]) {
        nodes {
          id
          name
          isDefault
          showInFilter
          recurrence
          recurrenceAnchor
          startTime
          durationMinutes
          templateProjectId
        }
      }
    }
  }
`;

export async function fetchProjects(orgSlug: string) {
  const data = await gql<{
    organizationBySlug: {
      id: string;
      name: string;
      slug: string;
      projects: { nodes: Project[] };
      categories: { nodes: Category[] };
    } | null;
  }>(PROJECTS_QUERY, { slug: orgSlug });
  return data.organizationBySlug;
}

const CREATE_PROJECT_MUTATION = /* GraphQL */ `
  mutation MobileCreateProject(
    $organizationId: UUID!
    $slug: String!
    $name: String!
    $categoryId: UUID
    $targetDate: Datetime
    $targetTime: Time
    $templateProjectId: UUID
  ) {
    createFullProject(
      input: {
        pOrganizationId: $organizationId
        name: $name
        slug: $slug
        categoryId: $categoryId
        tags: []
        targetDate: $targetDate
        targetTime: $targetTime
        templateProjectId: $templateProjectId
      }
    ) {
      project {
        slug
      }
    }
  }
`;

export async function createProject(input: {
  organizationId: string;
  name: string;
  categoryId: string | null;
  targetDate: Date | null;
  targetTime: string | null;
  templateProjectId: string | null;
}) {
  const { targetDate, ...rest } = input;
  const data = await gql<{
    createFullProject: { project: { slug: string } | null } | null;
  }>(CREATE_PROJECT_MUTATION, {
    ...rest,
    slug: generateSlug(),
    // Same storage as packages/lib/src/projectDate.ts: the day at UTC midnight
    targetDate: targetDate
      ? new Date(
          Date.UTC(
            targetDate.getFullYear(),
            targetDate.getMonth(),
            targetDate.getDate(),
          ),
        ).toISOString()
      : null,
    targetTime: targetDate ? input.targetTime : null,
  });
  const project = data.createFullProject?.project;
  if (!project) throw new Error("Couldn't create the project.");
  return project;
}

// Same rules as packages/lib/src/projectDate.ts
export function projectDate(value: string) {
  const stored = new Date(value);
  const isUtcMidnight =
    stored.getUTCHours() === 0 &&
    stored.getUTCMinutes() === 0 &&
    stored.getUTCSeconds() === 0 &&
    stored.getUTCMilliseconds() === 0;
  if (!isUtcMidnight) {
    return new Date(stored.getFullYear(), stored.getMonth(), stored.getDate());
  }
  return new Date(
    stored.getUTCFullYear(),
    stored.getUTCMonth(),
    stored.getUTCDate(),
  );
}

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const ordinal = (n: number) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};

export const formatLongDate = (d: Date) =>
  `${ordinal(d.getDate())} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;

// Same rules as packages/lib/src/projectTitle.ts
export function projectTitle(project: Project) {
  if (project.name !== "") return project.name;
  if (project.targetDate)
    return formatLongDate(projectDate(project.targetDate));
  return `Untitled (${formatLongDate(new Date(project.createdAt))})`;
}

const startOfDay = (d: Date) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate());

export function relativeDay(date: Date, now = new Date()) {
  const days = Math.round(
    (startOfDay(date).getTime() - startOfDay(now).getTime()) / 86400000,
  );
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days === -1) return "Yesterday";
  const sameYear = date.getFullYear() === now.getFullYear();
  return `${DAYS[date.getDay()]} ${date.getDate()} ${MONTHS[date.getMonth()]}${sameYear ? "" : ` ${date.getFullYear()}`}`;
}

export function formatTime(time: string) {
  const [h, m] = time.split(":").map(Number);
  const suffix = h >= 12 ? "pm" : "am";
  const hour = h % 12 === 0 ? 12 : h % 12;
  return m
    ? `${hour}:${String(m).padStart(2, "0")}${suffix}`
    : `${hour}${suffix}`;
}

export type ProjectSection = { title: string; data: Project[] };

export function groupProjects(
  projects: Project[],
  now = new Date(),
): ProjectSection[] {
  const today = startOfDay(now).getTime();
  const upcoming: Project[] = [];
  const rest: Project[] = [];
  for (const p of projects) {
    if (p.targetDate && projectDate(p.targetDate).getTime() >= today)
      upcoming.push(p);
    else rest.push(p);
  }
  upcoming.sort(
    (a, b) =>
      projectDate(a.targetDate!).getTime() -
      projectDate(b.targetDate!).getTime(),
  );
  const sections: ProjectSection[] = [];
  if (upcoming.length) sections.push({ title: "Coming up", data: upcoming });
  if (rest.length)
    sections.push({
      title: upcoming.length ? "Past & undated" : "Projects",
      data: rest,
    });
  return sections;
}

const LAST_ORG_KEY = "lastOrgSlug";
const LAST_PROJECT_KEY = "lastProject";

export const getLastOrgSlug = () =>
  AsyncStorage.getItem(LAST_ORG_KEY).catch(() => null);
export const setLastOrgSlug = (slug: string) =>
  AsyncStorage.setItem(LAST_ORG_KEY, slug).catch(() => {});

export async function findCurrentOrg<T extends { slug: string }>(orgs: T[]) {
  const last = await getLastOrgSlug();
  return orgs.find((o) => o.slug === last) ?? orgs[0] ?? null;
}

const RECORDINGS_ENABLED_QUERY = /* GraphQL */ `
  query MobileRecordingsEnabled($slug: String!) {
    organizationBySlug(slug: $slug) {
      id
      experimentalFeaturesEnabled
    }
  }
`;

export async function fetchRecordingsEnabled(orgSlug: string) {
  const data = await gql<{
    organizationBySlug: { experimentalFeaturesEnabled: boolean } | null;
  }>(RECORDINGS_ENABLED_QUERY, { slug: orgSlug });
  return !!data.organizationBySlug?.experimentalFeaturesEnabled;
}

export type LastProject = {
  orgSlug: string;
  projectSlug: string;
  title: string;
  openedAt: number;
};

export async function getLastProject(): Promise<LastProject | null> {
  const raw = await AsyncStorage.getItem(LAST_PROJECT_KEY).catch(() => null);
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
export const setLastProject = (p: LastProject) =>
  AsyncStorage.setItem(LAST_PROJECT_KEY, JSON.stringify(p)).catch(() => {});

export const ALL_CATEGORIES = "all";
export const UNCATEGORIZED = "none";
const CATEGORY_FILTER_PREFIX = "categoryFilter.";

export const getCategoryFilter = (orgSlug: string) =>
  AsyncStorage.getItem(CATEGORY_FILTER_PREFIX + orgSlug).catch(() => null);
export const setCategoryFilter = (orgSlug: string, filter: string) =>
  AsyncStorage.setItem(CATEGORY_FILTER_PREFIX + orgSlug, filter).catch(
    () => {},
  );

export async function clearRemembered() {
  const keys = await AsyncStorage.getAllKeys().catch(() => []);
  await AsyncStorage.multiRemove([
    LAST_ORG_KEY,
    LAST_PROJECT_KEY,
    ...keys.filter((k) => k.startsWith(CATEGORY_FILTER_PREFIX)),
  ]).catch(() => {});
}
