import {
  fromDateValue,
  nextOccurrence,
  parseCadence,
  toDateValue,
} from "@repo/lib";
import { Task } from "graphile-worker";

type AutoCategory = {
  id: string;
  organization_id: string;
  recurrence: string;
  recurrence_anchor: string | null;
  start_time: string | null;
  template_project_id: string | null;
};

/**
 * The next project in each category set to make them, the day after the last
 * one. A whole day after means it doesn't matter which time zone they're in.
 */
const task: Task = async (_, { withPgClient, logger }) => {
  const now = new Date();
  // Today in UTC, as a local date the schedule code understands
  const today = new Date(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );

  const categories = await withPgClient(async (client) => {
    const { rows } = await client.query<AutoCategory>(
      `select id, organization_id, recurrence, recurrence_anchor::text,
          start_time::text, template_project_id
        from app_public.categories c
        where auto_create_projects and recurrence is not null
          -- A mirror gets them from the cloud, so they aren't made twice
          and not exists (
            select 1 from app_public.cloud_connections cc
            where cc.organization_id = c.organization_id
          )`,
    );
    return rows;
  });

  let made = 0;
  for (const category of categories) {
    const cadence = parseCadence(category.recurrence);
    if (!cadence) continue;
    // Includes today, so the day's own service is still the current one
    const next = nextOccurrence(cadence, {
      from: today,
      anchor: category.recurrence_anchor
        ? fromDateValue(category.recurrence_anchor)
        : undefined,
    });
    if (!next) continue;
    const date = toDateValue(next);

    try {
      const created = await withPgClient(async (client) => {
        await client.query("begin");
        try {
          // Claims the date, so a deleted one isn't made again
          const { rowCount } = await client.query(
            `update app_public.categories set auto_created_through = $2
              where id = $1
                and (auto_created_through is null or auto_created_through < $2)`,
            [category.id, date],
          );
          const {
            rows: [existing],
          } = rowCount
            ? await client.query(
                `select 1 from app_public.projects
                  where category_id = $1
                    and (target_date at time zone 'UTC')::date = $2::date`,
                [category.id, date],
              )
            : { rows: [true] };
          if (existing) {
            await client.query("commit");
            return false;
          }

          const {
            rows: [project],
          } = await client.query<{ id: string }>(
            `insert into app_public.projects
                (organization_id, creator_user_id, name, slug, category_id,
                 target_date, target_time)
              select $1,
                (select user_id from app_public.organization_memberships
                  where organization_id = $1 and is_owner
                  order by created_at limit 1),
                '',
                'service-' || $3 || '-' || substr(md5(random()::text), 1, 6),
                $2, ($3::date)::timestamp at time zone 'UTC', $4::time
              returning id`,
            [category.organization_id, category.id, date, category.start_time],
          );
          // As copy_project_content does, which needs a signed-in member
          if (category.template_project_id) {
            await client.query(
              `update app_public.projects p set document = t.document
                from app_public.projects t
                where p.id = $2 and t.id = $1
                  and t.organization_id = p.organization_id`,
              [category.template_project_id, project!.id],
            );
            await client.query(
              `insert into app_public.project_medias (project_id, media_id, plugin_id)
                select $2, media_id, plugin_id from app_public.project_medias
                where project_id = $1
                on conflict do nothing`,
              [category.template_project_id, project!.id],
            );
          }
          await client.query("commit");
          return true;
        } catch (e) {
          await client.query("rollback");
          throw e;
        }
      });
      if (created) made++;
    } catch (e) {
      logger.error(
        `Couldn't make the next project for category ${category.id}: ${e}`,
      );
    }
  }

  if (made > 0) logger.info(`Made ${made} project(s) from category schedules`);
};

export default task;
