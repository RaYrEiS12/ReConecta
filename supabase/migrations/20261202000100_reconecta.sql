create type public.item_status as enum ('recebido','triagem','recuperado','doado','vendido','reciclagem');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  role text not null default 'colaborador' check (role in ('admin','colaborador'))
);
create table public.collection_points (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(trim(name)) between 1 and 100)
);
create table public.point_memberships (
  user_id uuid references public.profiles(id) on delete cascade,
  point_id uuid references public.collection_points(id) on delete cascade,
  primary key (user_id, point_id)
);
create table public.electronics (
  id bigint generated always as identity primary key,
  type text not null check (type in ('celular','computador','acessorio','outro')),
  description text not null check (char_length(trim(description)) between 1 and 500),
  received_on date not null default current_date,
  point_id uuid not null references public.collection_points(id),
  weight_kg numeric(9,3) check (weight_kg between 0 and 999999.999),
  status public.item_status not null default 'recebido',
  recovered_at timestamptz
);
create index electronics_point_idx on public.electronics(point_id);

create function public.create_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id,email) values(new.id,new.email);
  return new;
end;
$$;
create trigger create_reconecta_profile after insert on auth.users
for each row when (new.email is not null) execute function public.create_profile();

insert into public.profiles(id,email)
select id,email from auth.users where email is not null on conflict do nothing;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.profiles where id=auth.uid() and role='admin');
$$;

create function public.track_triage() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'recebido' then
      raise exception 'Novos itens começam como Recebido.';
    end if;
    new.recovered_at := null;
  else
    new.recovered_at := old.recovered_at;
    if new.status = old.status then return new; end if;
    if not (
      (old.status='recebido' and new.status='triagem') or
      (old.status='triagem' and new.status in ('recuperado','reciclagem')) or
      (old.status='recuperado' and new.status in ('doado','vendido','reciclagem'))
    ) then
      raise exception 'Transição de status inválida.';
    end if;
    if new.status='recuperado' then new.recovered_at := now(); end if;
  end if;
  return new;
end;
$$;
create trigger track_triage before insert or update on public.electronics
for each row execute function public.track_triage();

alter table public.profiles enable row level security;
alter table public.collection_points enable row level security;
alter table public.point_memberships enable row level security;
alter table public.electronics enable row level security;

revoke all on public.profiles, public.collection_points, public.point_memberships, public.electronics from public, anon, authenticated;
grant select on public.profiles to authenticated;
grant select, insert, update, delete on public.collection_points, public.point_memberships to authenticated;
grant select on public.electronics to authenticated;
grant insert(type, description, received_on, point_id, weight_kg) on public.electronics to authenticated;
grant update(type, description, received_on, weight_kg, status) on public.electronics to authenticated;
revoke all on function public.create_profile(), public.track_triage(), public.is_admin() from public, anon, authenticated;
grant execute on function public.is_admin() to authenticated;

create policy profile_read on public.profiles for select to authenticated
using (id=auth.uid() or public.is_admin());
create policy memberships_read on public.point_memberships for select to authenticated
using (user_id=auth.uid());
create policy memberships_admin on public.point_memberships for all to authenticated
using (public.is_admin()) with check (public.is_admin());
create policy points_read on public.collection_points for select to authenticated
using (id in (select point_id from public.point_memberships where user_id=auth.uid()));
create policy points_admin on public.collection_points for all to authenticated
using (public.is_admin()) with check (public.is_admin());

create function public.can_access_point(target uuid) returns boolean
language sql stable set search_path = '' as $$
  select public.is_admin() or exists(
    select 1 from public.point_memberships where user_id=auth.uid() and point_id=target
  );
$$;
revoke all on function public.can_access_point(uuid) from public, anon, authenticated;
grant execute on function public.can_access_point(uuid) to authenticated;
create policy item_read on public.electronics for select to authenticated using (public.can_access_point(point_id));
create policy item_insert on public.electronics for insert to authenticated with check (public.can_access_point(point_id));
create policy item_update on public.electronics for update to authenticated
using (public.can_access_point(point_id)) with check (public.can_access_point(point_id));

create function public.impact() returns table (received bigint, recovered bigint, donated bigint, recycled_kg numeric)
language sql stable security invoker set search_path = '' as $$
  select count(*), count(*) filter (where type='celular' and recovered_at is not null),
    count(*) filter (where type='celular' and status='doado'),
    coalesce(sum(weight_kg) filter (where status='reciclagem'),0)
  from public.electronics;
$$;
revoke all on function public.impact() from public, anon, authenticated;
grant execute on function public.impact() to authenticated;
