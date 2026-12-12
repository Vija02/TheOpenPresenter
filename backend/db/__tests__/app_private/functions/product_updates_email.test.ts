import { PoolClient } from "pg";
import { describe, expect, it } from "vitest";

import {
  becomeRoot,
  becomeUser,
  clearEmails,
  clearJobs,
  createUsers,
  getEmails,
  runJobs,
  withRootDb,
} from "../../helpers";

const BROADCAST = "product_updates__broadcast";
const SEND = "product_updates__send";

const broadcast = async (client: PoolClient) => {
  await becomeRoot(client);
  await client.query("select graphile_worker.add_job($1, $2::json)", [
    BROADCAST,
    JSON.stringify({
      campaign: "app_launch",
      subject: "Our app is here",
      // A committed template, so the test doesn't depend on unreleased campaign content
      template: "welcome.mjml",
      variables: { lowPressureText: "", openLink: "https://example.com" },
      perSecond: 1,
    }),
  ]);
  // Broadcast queues the sends; pull the staggered ones forward
  await runJobs(client);
  await client.query(
    `update graphile_worker._private_jobs set run_at = now()
     where task_id = (select id from graphile_worker._private_tasks where identifier = $1)`,
    [SEND],
  );
  // Sends queue send_email, which then runs
  await runJobs(client);
  await runJobs(client);
};

describe("product update emails", () => {
  it("staggers sends to stay under the sending rate", () =>
    withRootDb(async (client) => {
      await clearJobs(client);
      await createUsers(client, 3, true);
      await becomeRoot(client);
      await client.query("select graphile_worker.add_job($1, $2::json)", [
        BROADCAST,
        JSON.stringify({
          campaign: "app_launch",
          subject: "Our app is here",
          template: "welcome.mjml",
          variables: { lowPressureText: "", openLink: "https://example.com" },
          perSecond: 1,
        }),
      ]);
      await runJobs(client);

      // The first send was due right away and has already run. The rest wait
      // 1s apart (now() is fixed for the whole test transaction).
      const { rows } = await client.query(
        `select extract(epoch from j.run_at - now())::int as offset
         from graphile_worker._private_jobs j
         join graphile_worker._private_tasks t on j.task_id = t.id
         where t.identifier = $1 order by j.run_at`,
        [SEND],
      );
      expect(rows.map((r) => r.offset)).toEqual([1, 2]);
    }));

  it("sends from the updates address with tracking headers, only once", () =>
    withRootDb(async (client) => {
      await clearJobs(client);
      const [user] = await createUsers(client, 1, true);

      await broadcast(client);

      const emails = getEmails();
      expect(emails).toHaveLength(1);
      const [email] = emails;
      expect(email.envelope.to).toEqual([user._email]);
      const message = JSON.parse(email.message);
      expect(message.subject).toEqual("Our app is here");
      expect(message.from.address).toEqual(
        "hello@updates.theopenpresenter.com",
      );
      expect(message.headers["X-SES-CONFIGURATION-SET"]).toEqual("marketing");
      expect(message.headers["X-SES-MESSAGE-TAGS"]).toEqual(
        "campaign=app_launch",
      );
      expect(message.headers["List-Unsubscribe"]).toContain(
        "category=product_updates",
      );
      expect(message.html).toContain("https://example.com");

      // Running the same campaign again sends nothing new
      clearEmails();
      await broadcast(client);
      expect(getEmails()).toHaveLength(0);
    }));

  it("isn't sent to people who unsubscribed from product updates", () =>
    withRootDb(async (client) => {
      await clearJobs(client);
      const [user] = await createUsers(client, 1, true);
      await becomeUser(client, user.id);
      await client.query(
        "select app_public.set_my_email_subscription('product_updates', false)",
      );

      await broadcast(client);

      expect(getEmails()).toHaveLength(0);
    }));
});
