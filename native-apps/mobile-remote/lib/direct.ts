import * as Iroh from "../modules/top-iroh";
import { gql } from "./api";

export type DirectTarget = {
  origin: string;
  appPath: string;
  peer: string;
};

const CANDIDATES_QUERY = /* GraphQL */ `
  query MobileDirectCandidates($org: String!, $project: String!) {
    organizationBySlug(slug: $org) {
      projects(condition: { slug: $project }, first: 1) {
        nodes {
          id
        }
      }
      organizationActiveDevices(condition: { isActive: true }) {
        nodes {
          irohEndpointId
          activeProjectIds
        }
      }
    }
  }
`;

type Candidates = {
  organizationBySlug: {
    projects: { nodes: { id: string }[] };
    organizationActiveDevices: {
      nodes: { irohEndpointId: string; activeProjectIds: (string | null)[] }[];
    };
  } | null;
};

const STUDIO_PROJECTS_QUERY = /* GraphQL */ `
  query MobileStudioProjects($ids: [UUID!]!) {
    projects(filter: { id: { in: $ids } }) {
      nodes {
        slug
        cloudProjectId
        organization {
          slug
        }
      }
    }
  }
`;

type StudioProjects = {
  projects: {
    nodes: {
      slug: string;
      cloudProjectId: string | null;
      organization: { slug: string } | null;
    }[];
  } | null;
};

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

/** Studio auto-logs us in, so no session needed. */
async function studioGql<T>(
  origin: string,
  query: string,
  variables: object,
  timeoutMs = 4000,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${origin}/graphql`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-top-csrf-protection": "1",
      },
      body: JSON.stringify({ query, variables }),
      signal: controller.signal,
    });
    const json = await res.json();
    if (json.errors?.length) throw new Error(json.errors[0].message);
    return json.data as T;
  } finally {
    clearTimeout(timer);
  }
}

export async function findDirect(
  org: string,
  project: string,
): Promise<DirectTarget | null> {
  if (!Iroh.isIrohAvailable()) return null;
  try {
    const data = await gql<Candidates>(CANDIDATES_QUERY, { org, project });
    const cloudId = data.organizationBySlug?.projects.nodes[0]?.id;
    const devices = (
      data.organizationBySlug?.organizationActiveDevices.nodes ?? []
    ).filter((d) => d.activeProjectIds.length > 0);
    if (!cloudId || devices.length === 0) return null;

    for (const device of devices) {
      try {
        const client = await withTimeout(
          Iroh.connect(device.irohEndpointId),
          15_000,
        );
        const origin = client.localUrl.replace(/\/+$/, "");
        const ids = device.activeProjectIds.filter((id): id is string => !!id);
        const studio = await studioGql<StudioProjects>(
          origin,
          STUDIO_PROJECTS_QUERY,
          { ids },
        );
        const match = studio.projects?.nodes.find(
          (p) => p.cloudProjectId === cloudId && p.organization,
        );
        if (match) {
          return {
            origin,
            appPath: `/app/${encodeURIComponent(match.organization!.slug)}/${encodeURIComponent(match.slug)}`,
            peer: device.irohEndpointId,
          };
        }
      } catch {}
    }
  } catch {}
  return null;
}

export async function isDirectHealthy(origin: string) {
  try {
    await studioGql(origin, "{ __typename }", {}, 2500);
    return true;
  } catch {
    return false;
  }
}

let releaseTimer: ReturnType<typeof setTimeout> | null = null;

export function holdDirect() {
  if (releaseTimer) clearTimeout(releaseTimer);
  releaseTimer = null;
}

/** Delayed, so reopening the remote is quick. */
export function releaseDirect() {
  if (releaseTimer) clearTimeout(releaseTimer);
  releaseTimer = setTimeout(() => {
    releaseTimer = null;
    Iroh.disconnect().catch(() => {});
  }, 60_000);
}
