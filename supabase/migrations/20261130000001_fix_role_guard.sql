-- Ensure guard_profile_role_change allows both legacy service_role JWT claims
-- and modern Supabase service_role / postgres execution contexts.
create or replace function public.guard_profile_role_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim_role text;
begin
  if new.role is distinct from old.role then
    v_claim_role := coalesce(
      nullif(current_setting('request.jwt.claim.role', true), ''),
      nullif((current_setting('request.jwt.claims', true)::jsonb ->> 'role'), ''),
      ''
    );
    if v_claim_role <> 'service_role'
       and current_user not in ('service_role', 'postgres', 'supabase_admin') then
      raise exception 'Perubahan peran akun hanya diizinkan melalui server resmi.';
    end if;
  end if;
  return new;
end;
$$;
