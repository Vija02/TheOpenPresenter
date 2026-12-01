--! Previous: sha1:8619cc5e5b7a96a3215c26f23d23e246409f5e3f
--! Hash: sha1:851d5431fbb25206d58cb75e5721fbe021da04d8

--! split: 500-slides-html-media-upgrade.sql
-- Google Slides imports: move the embed HTML out of project documents into
-- media. See backend/worker/src/tasks/upgrade__v1_3_slides_html_media.ts
select graphile_worker.add_job(
  'upgrade__v1_3_slides_html_media',
  job_key => 'upgrade__v1_3_slides_html_media'
);
