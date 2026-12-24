-- Phase 9 : abonnements Stripe.
-- À appliquer avant de déployer le code correspondant.

-- Date de lecture chez Stripe du dernier état enregistré.
alter table public.subscriptions add column synced_at timestamptz;

-- Vrai si le rôle `pro` vient d'un abonnement : lui seul peut être retiré par Stripe.
alter table public.user_roles add column from_subscription boolean not null default false;

-- Un rôle changé autrement que par apply_subscription() n'appartient plus à l'abonnement.
create or replace function public.detach_role_from_subscription()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.role is distinct from old.role and new.from_subscription = old.from_subscription then
    new.from_subscription := false;
  end if;

  return new;
end;
$$;

revoke all on function public.detach_role_from_subscription() from public, anon, authenticated;

create trigger user_roles_detach_from_subscription
before update on public.user_roles
for each row execute function public.detach_role_from_subscription();

-- Enregistre l'abonnement et le rôle dans la même transaction. Retourne `false`
-- si un état lu plus récemment chez Stripe est déjà enregistré.
create or replace function public.apply_subscription(
  p_user_id uuid,
  p_plan text,
  p_status public.subscription_status,
  p_read_at timestamptz,
  p_subscription_id text default null,
  p_price_id text default null,
  p_period_start timestamptz default null,
  p_period_end timestamptz default null,
  p_cancel_at_period_end boolean default false
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  role_changed boolean;
begin
  if p_plan is null or p_plan not in ('free', 'pro') then
    raise exception 'unknown_plan';
  end if;

  update public.subscriptions
  set plan = p_plan,
      status = p_status,
      stripe_subscription_id = p_subscription_id,
      stripe_price_id = p_price_id,
      current_period_start = p_period_start,
      current_period_end = p_period_end,
      cancel_at_period_end = p_cancel_at_period_end,
      synced_at = p_read_at
  where user_id = p_user_id
    and (synced_at is null or synced_at <= p_read_at);

  if not found then
    return false;
  end if;

  if p_plan = 'pro' then
    update public.user_roles
    set role = 'pro', from_subscription = true, granted_by = null
    where user_id = p_user_id and role = 'free';
  else
    update public.user_roles
    set role = 'free', from_subscription = false, granted_by = null
    where user_id = p_user_id and role = 'pro' and from_subscription;
  end if;

  role_changed := found;

  if role_changed then
    insert into public.admin_logs (action, entity_type, entity_id, metadata)
    values (
      'user.role', 'user', p_user_id::text,
      jsonb_build_object('to', p_plan, 'source', 'stripe')
    );
  end if;

  return true;
end;
$$;

revoke all on function public.apply_subscription(
  uuid, text, public.subscription_status, timestamptz, text, text, timestamptz, timestamptz, boolean
) from public, anon, authenticated;
grant execute on function public.apply_subscription(
  uuid, text, public.subscription_status, timestamptz, text, text, timestamptz, timestamptz, boolean
) to service_role;
