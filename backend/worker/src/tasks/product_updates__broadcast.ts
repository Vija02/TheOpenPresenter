import { Task } from "graphile-worker";

import { CAMPAIGN_PATTERN } from "../productUpdates";

export interface ProductUpdatesBroadcastPayload {
  /** e.g. "app_launch". Each user gets a campaign at most once. Also the SES `campaign` tag. */
  campaign: string;
  subject: string;
  template: string;
  variables?: Record<string, any>;
  perSecond?: number;
}

/**
 * Queues one `product_updates__send` job for every user who can get product
 * update emails and hasn't had this campaign yet. Safe to run again.
 */
const task: Task = async (inPayload, { withPgClient, logger }) => {
  const {
    campaign,
    subject,
    template,
    variables = {},
    perSecond = 10,
  } = inPayload as ProductUpdatesBroadcastPayload;

  if (!CAMPAIGN_PATTERN.test(campaign)) {
    throw new Error(`Invalid campaign '${campaign}'`);
  }
  if (!subject || !template) {
    throw new Error("subject and template are required");
  }
  if (!(perSecond > 0)) {
    throw new Error("perSecond must be above 0");
  }

  const { rowCount } = await withPgClient((pgClient) =>
    pgClient.query(
      `
        select graphile_worker.add_job(
          'product_updates__send',
          json_build_object(
            'userId', users.id,
            'campaign', $1::text,
            'subject', $2::text,
            'template', $3::text,
            'variables', $4::json
          ),
          run_at := now() + ((row_number() over (order by users.created_at) - 1) / $5::float) * interval '1 second',
          job_key := 'product_updates__send:' || $1 || ':' || users.id
        )
        from app_public.users
        inner join app_public.user_emails
          on user_emails.user_id = users.id
          and user_emails.is_primary is true
          and user_emails.is_verified is true
        where app_private.user_wants_email(users.id, 'product_updates')
        and not exists (
          select 1 from app_private.user_lifecycle_emails
          where user_lifecycle_emails.user_id = users.id
          and user_lifecycle_emails.email_key = 'campaign:' || $1
        )
      `,
      [campaign, subject, template, JSON.stringify(variables), perSecond],
    ),
  );

  logger.info(`Queued '${campaign}' for ${rowCount} users`);
};

export default task;
