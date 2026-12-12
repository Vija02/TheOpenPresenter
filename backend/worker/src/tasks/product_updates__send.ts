import {
  supportEmail,
  updatesFromEmail,
  updatesSesConfigurationSet,
} from "@repo/config";
import { Task } from "graphile-worker";

import { getOptionalEmailRecipient } from "../optionalEmail";
import { CAMPAIGN_PATTERN } from "../productUpdates";
import { SendEmailPayload } from "./send_email";

export interface ProductUpdatesSendPayload {
  userId: string;
  campaign: string;
  subject: string;
  template: string;
  variables: Record<string, any>;
}

const task: Task = async (inPayload, { withPgClient }) => {
  const { userId, campaign, subject, template, variables } =
    inPayload as ProductUpdatesSendPayload;

  if (!CAMPAIGN_PATTERN.test(campaign)) {
    throw new Error(`Invalid campaign '${campaign}'`);
  }

  const recipient = await getOptionalEmailRecipient(
    withPgClient,
    userId,
    "product_updates",
  );
  if (!recipient) {
    // Unsubscribed, deleted, or no verified email
    return;
  }

  const sendEmailPayload: SendEmailPayload = {
    options: {
      from: updatesFromEmail,
      to: recipient.email,
      replyTo: supportEmail,
      subject,
      headers: {
        ...recipient.headers,
        "X-SES-CONFIGURATION-SET": updatesSesConfigurationSet,
        "X-SES-MESSAGE-TAGS": `campaign=${campaign}`,
      },
    },
    template,
    variables: {
      ...variables,
      ...recipient.variables,
      name: recipient.name || recipient.username,
    },
  };

  // Mark as sent and queue the email in one statement, so a retry never sends twice
  await withPgClient((pgClient) =>
    pgClient.query(
      `with claimed as (
         insert into app_private.user_lifecycle_emails (user_id, email_key)
         values ($1, 'campaign:' || $2)
         on conflict do nothing
         returning 1
       )
       select graphile_worker.add_job('send_email', $3::json) from claimed`,
      [userId, campaign, JSON.stringify(sendEmailPayload)],
    ),
  );
};

export default task;
