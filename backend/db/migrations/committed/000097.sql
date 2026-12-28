--! Previous: sha1:ea072feee04c822ec86dff0ca7d03a7dd3501c73
--! Hash: sha1:bd098183aea5d091c254e369e44bda27fdb43f03

--! split: 1-current.sql
-- Enter migration here

--! split: 100-slide-infos.sql
drop table if exists app_private.slide_infos;

create table app_private.slide_infos (
  media_id uuid not null references app_public.medias(id) on delete cascade,
  page integer not null,
  text text not null,
  description text not null,
  is_private boolean not null,
  created_at timestamptz not null default now(),
  primary key (media_id, page)
);

alter table app_private.slide_infos enable row level security;

comment on table app_private.slide_infos is
  E'What AI read on each page of a PDF, seen by itself.';
comment on column app_private.slide_infos.media_id is
  E'The PDF.';
comment on column app_private.slide_infos.page is
  E'From 1.';
comment on column app_private.slide_infos.text is
  E'Word for word.';
comment on column app_private.slide_infos.description is
  E'What the pictures show.';
comment on column app_private.slide_infos.is_private is
  E'It shows bank details or a list of names, so the text and description were not kept.';
