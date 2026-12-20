-- Where a sign-in from the mobile app's browser goes back to
alter table pco_oauth_state add column if not exists return_to text;
