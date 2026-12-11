--! Previous: sha1:edfad4bd5852235fc89ce5ecf054f138260d46f2
--! Hash: sha1:5b96d68490f3c7ed7725f669f746d22f48f472ea

--! split: 100-current.sql
-- New optional email categories. Like onboarding, everyone is subscribed
-- unless they turn them off. Enum values can't be dropped, hence "if not exists".
alter type app_public.email_category add value if not exists 'product_updates';
alter type app_public.email_category add value if not exists 'tips';
alter type app_public.email_category add value if not exists 'summaries';
alter type app_public.email_category add value if not exists 'reminders';
alter type app_public.email_category add value if not exists 'feedback';
