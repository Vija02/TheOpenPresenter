--! Previous: sha1:72939fa34b15abf35fa1e82f4707acab3faa0e0e
--! Hash: sha1:6e7b9211257cfb072f349cdd072deb8eae8b72ee

--! split: 100-recording-author-kind.sql
-- A person or a screen made it. Kept when they're deleted (their id is
-- cleared), so it shows as theirs rather than automatic
alter table app_private.project_document_updates
  add column if not exists author_kind text
    check (author_kind in ('user', 'screen'));

-- Changes recorded before this
update app_private.project_document_updates
   set author_kind = case
     when author_user_id is not null then 'user'
     when author_screen_id is not null then 'screen'
   end
 where author_kind is null
   and (author_user_id is not null or author_screen_id is not null);
