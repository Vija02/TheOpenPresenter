import { cloud } from "@repo/backend-shared";
import { logger } from "@repo/observability";
import { Task } from "graphile-worker";

const task: Task = async (inPayload, helpers) => {
  const payload: cloud.CloudSyncPayload = inPayload as any;
  const {
    id: cloudConnectionId,
    force_resync,
    trigger,
    media = true,
  } = payload;
  const { addJob } = helpers;
  const withPgClient = cloud.withCloudSyncOrigin(
    helpers.withPgClient,
    cloudConnectionId,
  );

  let log = logger.child({
    task: "cloud_connection__sync",
    cloudConnectionId,
    forceResync: !!force_resync,
    trigger,
  });
  const startedAt = Date.now();
  log.info("Starting cloud connection sync");

  let syncRunId: string | undefined;
  try {
    const {
      rows: [cloudConnection],
    } = await withPgClient((pgClient) =>
      pgClient.query(
        `
          select *
          from app_public.cloud_connections
          where id = $1
        `,
        [cloudConnectionId],
      ),
    );
    if (!cloudConnection) {
      log.error("Cloud connection not found; aborting");
      return;
    }
    if (!cloudConnection.target_organization_slug) {
      log.error("Target organization slug not available; aborting");
      return;
    }

    log.info(
      {
        host: cloudConnection.host,
        targetOrganizationSlug: cloudConnection.target_organization_slug,
        organizationId: cloudConnection.organization_id,
      },
      "Cloud connection loaded",
    );

    // Keeps the name recordings credit the studio's changes to current.
    if (trigger && ["start", "schedule", "manual"].includes(trigger)) {
      try {
        await withPgClient((pgClient) =>
          cloud.refreshCloudAccount(pgClient, cloudConnection),
        );
      } catch (err) {
        log.warn({ err }, "Couldn't read the cloud account");
      }
    }

    // Start tracking
    syncRunId = await cloud.createSyncRun(withPgClient, {
      organizationId: cloudConnection.organization_id,
      cloudConnectionId: cloudConnection.id,
      forceResync: !!force_resync,
      trigger,
    });
    log = log.child({ syncRunId });
    log.info("Created sync run");
    try {
      const pruned = await cloud.pruneSyncRuns(withPgClient, cloudConnectionId);
      if (pruned > 0) log.info({ pruned }, "Pruned old sync runs");
    } catch (pruneErr) {
      log.warn({ err: pruneErr }, "Failed to prune old sync runs");
    }

    // ========================================================================== //
    // ======================== The organization's settings ===================== //
    // ========================================================================== //
    // Not worth failing the sync over
    try {
      const organization = await cloud.syncOrganization(
        withPgClient,
        cloudConnection,
      );
      log.info(organization, "Synced organization settings");
    } catch (organizationErr) {
      log.warn(
        { err: organizationErr },
        "Failed to sync organization settings",
      );
    }

    // Before tables, so screens made here are held to the cloud's plan
    try {
      const plan = await cloud.syncCloudPlan(withPgClient, cloudConnection);
      log.info(plan, "Synced plan");
    } catch (planErr) {
      log.warn({ err: planErr }, "Failed to sync plan");
    }

    // ========================================================================== //
    // ===================== @cloudSync tables (incl. plugins) ================== //
    // ========================================================================== //
    // Before projects, so the categories and tags they name exist on both
    // sides. Deletes wait until after: a renamed category is a delete and a
    // create, and the delete would clear it from projects not yet moved over.
    const syncTables = async (deletes: boolean) => {
      try {
        const tableCounts = await cloud.syncPluginTables(
          withPgClient,
          cloudConnection,
          { forceResync: !!force_resync, deletes },
        );
        log.info({ ...tableCounts, deletes }, "Synced @cloudSync tables");
      } catch (tablesErr) {
        log.warn({ err: tablesErr }, "Failed to sync @cloudSync tables");
      }
    };
    await syncTables(false);

    // ========================================================================== //
    // ======================= Projects and their documents ===================== //
    // ========================================================================== //
    const projectCounts = await cloud.syncProjects(
      withPgClient,
      cloudConnection,
      {
        forceResync: !!force_resync,
        onDocumentsPlanned: (plan) =>
          cloud.setSyncRunProjectTargets(withPgClient, syncRunId!, plan),
        onDocumentSynced: (ok) =>
          ok
            ? cloud.bumpSyncRunSyncedProjects(withPgClient, syncRunId!)
            : cloud.bumpSyncRunFailedProjects(withPgClient, syncRunId!),
      },
    );
    const { cloudProjectIds, ...counts } = projectCounts;
    await cloud.setSyncRunDeletions(
      withPgClient,
      syncRunId,
      counts.deletedLocally,
    );
    await cloud.setSyncRunProjectCounts(withPgClient, syncRunId, {
      added: counts.added,
      updated: counts.pulled - counts.added,
    });
    if (counts.recordings?.clockOffsetMs != null) {
      await cloud.setSyncRunClockOffset(
        withPgClient,
        syncRunId,
        counts.recordings.clockOffsetMs,
      );
    }
    log.info(counts, "Synced projects");
    if (counts.connected > 0 || counts.deletedLocally > 0) {
      await cloud.notifyBridges(withPgClient, cloudConnectionId);
    }

    await syncTables(true);

    try {
      const pushed = await cloud.pushRendererSessions(
        withPgClient,
        cloudConnection,
      );
      log.info({ pushed }, "Pushed renderer sessions");
    } catch (sessionsErr) {
      log.warn({ err: sessionsErr }, "Failed to push renderer sessions");
    }

    // Project phase (tables, projects, documents) is complete
    await cloud.completeSyncRunProjects(withPgClient, syncRunId);
    log.info("Project sync phase complete");

    // A project new here may bring media links with it, whatever asked.
    if (!media && counts.added === 0) {
      await cloud.setSyncRunMediaStatus(withPgClient, syncRunId, "synced");
      log.info(
        { durationMs: Date.now() - startedAt },
        "Project sync done; media not asked for",
      );
      return;
    }

    // Trigger media sync. One at a time per connection, apart from the
    // project sync so a long transfer does not hold up live changes.
    await addJob(
      "cloud_connection__sync_media",
      {
        cloudConnectionId: cloudConnectionId,
        externalProjectIds: cloudProjectIds,
        force_resync,
        syncRunId,
      },
      { queueName: `cloud_sync_media:${cloudConnectionId}` },
    );
    log.info(
      {
        externalProjectCount: cloudProjectIds.length,
        durationMs: Date.now() - startedAt,
      },
      "Enqueued media sync; project sync done",
    );
  } catch (e) {
    log.error(
      { err: e, durationMs: Date.now() - startedAt },
      "Cloud connection sync failed",
    );
    if (syncRunId) {
      try {
        await cloud.failSyncRun(withPgClient, syncRunId, e);
      } catch (updateErr) {
        log.error(
          { err: updateErr },
          "Failed to mark cloud sync run as failed",
        );
      }
    }
  }
};

module.exports = task;
