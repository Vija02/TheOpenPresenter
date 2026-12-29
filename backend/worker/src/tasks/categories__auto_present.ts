import { Task } from "graphile-worker";

// Once per project, so a later change by hand stays
const task: Task = async (_, { withPgClient, logger }) => {
  const {
    rows: [counts],
  } = await withPgClient((client) =>
    client.query<{ categories: number; screens: number }>(
      `with due as (
        select distinct on (c.id)
          c.id, c.organization_id, c.auto_present_screen_ids,
          p.id as project_id, lower(w) as starts
        from app_public.categories c
        join app_public.projects p
          on p.category_id = c.id and p.organization_id = c.organization_id
          and p.deleted_at is null
        cross join lateral app_hidden.project_window(p) w
        where c.auto_present
          and cardinality(c.auto_present_screen_ids) > 0
          -- Cheap bound before working out each window
          and p.target_date between $1::timestamptz - interval '2 days' and $1::timestamptz + interval '2 days'
          and $1::timestamptz >= lower(w) - make_interval(mins => c.auto_present_lead_minutes)
          and $1::timestamptz < upper(w)
          and (c.auto_presented_through is null or lower(w) > c.auto_presented_through)
          -- A mirror gets it from the cloud, so the two don't fight
          and not exists (
            select 1 from app_public.cloud_connections cc
            where cc.organization_id = c.organization_id
          )
        order by c.id, lower(w), p.created_at
      ),
      marked as (
        update app_public.categories c set auto_presented_through = due.starts
          from due where c.id = due.id
          returning c.id
      ),
      switched as (
        update app_public.screens s set current_project_id = due.project_id
          from due
          where s.id = any(due.auto_present_screen_ids)
            and s.organization_id = due.organization_id
            and s.current_project_id is distinct from due.project_id
          returning s.id
      )
      select (select count(*) from marked)::int as categories,
        (select count(*) from switched)::int as screens`,
      [new Date()],
    ),
  );

  if (counts && counts.screens > 0) {
    logger.info(
      `Showed ${counts.categories} category project(s) on ${counts.screens} screen(s)`,
    );
  }
};

export default task;
