import { Pool } from "pg";
import * as Y from "yjs";

import { forgetOrganizationLooks, loadOrganizationLooks } from "./looks";
import { forgetOrganizationOutputs, loadOrganizationOutputs } from "./outputs";

export const loadOrganizationSync = async (
  rootPool: Pool,
  documentName: string,
  document: Y.Doc,
  organizationId: string,
  projectName: string,
) => {
  await loadOrganizationLooks(
    rootPool,
    documentName,
    document,
    organizationId,
    projectName,
  );
  await loadOrganizationOutputs(
    rootPool,
    documentName,
    document,
    organizationId,
    projectName,
  );
};

export const forgetOrganizationSync = async (
  documentName: string,
  document: Y.Doc | null = null,
) => {
  forgetOrganizationLooks(documentName, document);
  forgetOrganizationOutputs(documentName, document);
};
