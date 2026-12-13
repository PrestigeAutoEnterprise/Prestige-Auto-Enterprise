begin;
create table public.prestige_site_content (
  id boolean primary key default true check (id),
  content jsonb not null check (jsonb_typeof(content) = 'object' and octet_length(content::text) <= 5000000)
);
alter table public.prestige_site_content enable row level security;
revoke all on public.prestige_site_content from public, anon, authenticated;
grant select on public.prestige_site_content to anon, authenticated;
grant insert, update on public.prestige_site_content to authenticated;
create policy "Public site content" on public.prestige_site_content for select to anon, authenticated using (true);
create policy "Owners manage site content" on public.prestige_site_content for all to authenticated
  using ((select private.prestige_has_role(array['owner'])))
  with check ((select private.prestige_has_role(array['owner'])));
commit;
