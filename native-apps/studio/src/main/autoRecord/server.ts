import { net } from "electron";

import { projectTitle } from "../../../../../packages/lib/src/projectTitle";
import { cloudSessionCookie } from "../cloud/auth";
import { trimHost } from "../screens/config";
import { hostLabel, listSources, sourceBase } from "../screens/sources";
import { type OrgPlace, samePlace } from "./rules";

/** What auto recording asks of a server, as the signed-in user */

export type RunningTake = {
  id: string;
  startedAt: string;
  stopsAt: string | null;
  project: {
    id: string;
    name: string;
    categoryId: string | null;
    organization: { slug: string; name: string };
  };
};

async function gql<T>(
  base: string,
  query: string,
  variables: Record<string, unknown> = {},
): Promise<T> {
  const session = await cloudSessionCookie(base);
  if (!session) throw new Error(`Sign in to ${hostLabel(base)} first.`);
  const response = await net.fetch(`${base}/graphql`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-top-csrf-protection": "1",
      Cookie: session.cookie,
    },
    body: JSON.stringify({ query, variables }),
  });
  let parsed: { data?: T; errors?: { message: string }[] };
  try {
    parsed = (await response.json()) as typeof parsed;
  } catch {
    throw new Error(`${hostLabel(base)} returned ${response.status}`);
  }
  if (parsed.errors?.length) throw new Error(parsed.errors[0]!.message);
  if (!parsed.data) throw new Error(`${hostLabel(base)} returned nothing`);
  return parsed.data;
}

export async function runningTakes(base: string): Promise<RunningTake[]> {
  const data = await gql<{
    currentCaptureTakes: {
      nodes: (Omit<RunningTake, "project"> & {
        project:
          | (RunningTake["project"] & {
              createdAt: string;
              targetDate: string | null;
            })
          | null;
      })[];
    };
  }>(
    base,
    `query { currentCaptureTakes { nodes {
      id startedAt stopsAt
      project { id name createdAt targetDate categoryId organization { slug name } }
    } } }`,
  );
  return data.currentCaptureTakes.nodes.flatMap(({ project, ...take }) =>
    project?.organization
      ? [
          {
            ...take,
            project: {
              id: project.id,
              name: projectTitle(project),
              categoryId: project.categoryId,
              organization: project.organization,
            },
          },
        ]
      : [],
  );
}

/** Returns `<source id>:<secret>` */
export async function registerSource(
  base: string,
  projectId: string,
  deviceKey: string,
  label: string,
): Promise<string> {
  const data = await gql<{ registerCaptureSource: { string: string | null } }>(
    base,
    `mutation ($input: RegisterCaptureSourceInput!) {
      registerCaptureSource(input: $input) { string }
    }`,
    { input: { projectId, deviceKey, label, kind: "audio" } },
  );
  const credential = data.registerCaptureSource.string;
  if (!credential) throw new Error("The server didn't add this device.");
  return credential;
}

export type ScopeOrganization = {
  name: string;
  /** Here and on the servers it syncs with */
  places: OrgPlace[];
  where: string[];
  categories: { id: string; name: string }[];
};

export type ScopeList = {
  organizations: ScopeOrganization[];
  problems: string[];
};

type FoundOrganization = {
  slug: string;
  name: string;
  categories: { nodes: { id: string; name: string }[] };
  cloudConnections: {
    nodes: { host: string; targetOrganizationSlug: string | null }[];
  };
};

const strip = (host: string) =>
  host
    .trim()
    .replace(/\/+$/, "")
    .replace(/^https?:\/\//i, "")
    .toLowerCase();

/** A local copy and the cloud organization it syncs with are one choice */
export async function listScopes(): Promise<ScopeList> {
  const sources = await listSources();
  const groups = new Map<string, ScopeOrganization>();
  const problems: string[] = [];
  const add = (key: string, org: ScopeOrganization) => {
    const group = groups.get(key);
    if (!group) {
      groups.set(key, org);
      return;
    }
    for (const place of org.places) {
      if (!group.places.some((p) => samePlace(p, place))) {
        group.places.push(place);
      }
    }
    group.where.push(...org.where.filter((w) => !group.where.includes(w)));
    for (const category of org.categories) {
      if (!group.categories.some((c) => c.id === category.id)) {
        group.categories.push(category);
      }
    }
  };

  await Promise.all(
    sources.map(async ({ source, label }) => {
      try {
        const base = sourceBase(source);
        if (!base) throw new Error("The local server is not running.");
        const data = await gql<{
          currentUser: {
            organizationMemberships: {
              nodes: { organization: FoundOrganization | null }[];
            };
          } | null;
        }>(
          base,
          `query { currentUser { organizationMemberships(first: 50) { nodes {
            organization {
              slug name
              categories { nodes { id name } }
              cloudConnections(first: 1) { nodes { host targetOrganizationSlug } }
            }
          } } } }`,
        );
        for (const { organization: org } of data.currentUser
          ?.organizationMemberships.nodes ?? []) {
          if (!org) continue;
          const places: OrgPlace[] = [{ source, slug: org.slug }];
          let key =
            source.kind === "local"
              ? `local/${org.slug}`
              : `${strip(source.host)}/${org.slug}`;
          const cloud = org.cloudConnections.nodes[0];
          if (cloud?.targetOrganizationSlug) {
            key = `${strip(cloud.host)}/${cloud.targetOrganizationSlug}`;
            places.push({
              source: { kind: "remote", host: trimHost(cloud.host) },
              slug: cloud.targetOrganizationSlug,
            });
          }
          add(key, {
            name: org.name,
            places,
            where: [label],
            categories: [...org.categories.nodes],
          });
        }
      } catch (err) {
        problems.push(
          `${label}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }),
  );
  const organizations = [...groups.values()].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  for (const org of organizations) {
    org.categories.sort((a, b) => a.name.localeCompare(b.name));
  }
  return { organizations, problems };
}
