-- Atomically publish an eligible person's chosen clip to both surfaces.
-- The existing publish function intentionally remains signed-in-only.
create function public.builder_feed_publish_public(
  p_id uuid, p_title text, p_caption text, p_notice text
) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  if p_notice is distinct from 'welcome-public-v1'
    or not builder_feed_private.welcome_eligible(auth.uid()) then return false; end if;
  if not public.builder_feed_publish(p_id,p_title,p_caption) then return false; end if;
  insert into builder_feed_private.welcome_clips(post) values (p_id);
  return true;
end $$;
revoke all on function public.builder_feed_publish_public(uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.builder_feed_publish_public(uuid,text,text,text) to authenticated;
