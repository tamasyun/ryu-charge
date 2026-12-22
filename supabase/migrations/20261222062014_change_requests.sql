begin;

create table public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table public.change_requests (
  id uuid primary key default gen_random_uuid(),
  applicant uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('building','room','outlet','other')),
  target_id text,
  target_label text not null,
  action text not null,
  previous text,
  proposed text not null check (length(proposed) <= 300),
  reason text not null check (length(reason) between 1 and 1500),
  has_photo boolean not null,
  status text not null default 'pending' check (status in ('pending','working','done','rejected','cancelled')),
  reply text not null default '' check (length(reply) <= 1500),
  handled_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index requests_by_applicant on public.change_requests(applicant, created_at desc);
create index requests_by_status on public.change_requests(status, updated_at desc);

-- 添付を一覧から分離し、申請と一緒に保存・削除する。
create table public.request_photos (
  request_id uuid primary key references public.change_requests on delete cascade,
  image text not null check (length(image) <= 1400000 and
    image ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$')
);
alter table public.admins enable row level security;
alter table public.change_requests enable row level security;
alter table public.request_photos enable row level security;
revoke all on public.admins, public.change_requests, public.request_photos from public, anon, authenticated;
grant select on public.admins, public.change_requests, public.request_photos to authenticated;

create function public.request_account_ready() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_active_account()
    and lower(coalesce(auth.jwt()->>'email','')) ~ '^[^@[:space:]]+@([a-z0-9-]+[.])*u-ryukyu[.]ac[.]jp$'
    and exists (select from public.profiles where id = auth.uid() and faculty_id is not null);
$$;
create policy own_admin_role on public.admins for select to authenticated
  using (user_id = (select auth.uid()) and (select public.request_account_ready()));
create policy request_participants on public.change_requests for select to authenticated
  using ((select public.request_account_ready()) and
    (applicant = (select auth.uid()) or exists (select from public.admins where user_id = (select auth.uid()))));
create policy photo_participants on public.request_photos for select to authenticated
  using (exists (select from public.change_requests where id = request_id));

create function public.room_has_dependencies(p_room text) returns boolean
language sql stable security invoker set search_path = '' as $$
  select exists (select from public.outlets where room_id = p_room)
      or exists (select from public.room_access_posts where room_id = p_room)
      or exists (select from public.room_reviews where room_id = p_room)
      or exists (select from public.room_photos where room_id = p_room);
$$;

create table account_private.request_mail (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.change_requests on delete cascade,
  recipient uuid not null references auth.users on delete cascade,
  event text not null check (event in ('new','done','rejected')),
  attempts integer not null default 0,
  available_at timestamptz not null default now(),
  unique(request_id, recipient, event)
);
alter table account_private.request_mail enable row level security;
revoke all on account_private.request_mail from public, anon, authenticated;
create index request_mail_due on account_private.request_mail(available_at);

create function public.submit_change_request(p_kind text, p_target text, p_action text,
  p_proposed text, p_reason text, p_photo text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  label text;
  old_value text;
  direct boolean;
  request_id uuid;
  proposed_value text := btrim(coalesce(p_proposed,''));
begin
  perform pg_advisory_xact_lock(hashtextextended(actor::text, 0));
  if not public.request_account_ready() then raise exception 'account_unavailable' using errcode='42501'; end if;
  if (select count(*) from public.change_requests where applicant=actor and created_at > now()-interval '1 hour') >= 10
    then raise exception 'request_limit'; end if;
  if p_kind='other' and p_action='other' and p_target is null then
    label := 'その他';
  elsif p_kind='building' and p_action='add' and p_target is null then
    label := '建物の新規追加';
  elsif p_kind='building' and p_action in ('name','position','delete','other') then
    select name, name into label, old_value from public.buildings where id=p_target;
  elsif p_kind='room' and p_action in ('name','building','floor','position','delete','other') then
    select b.name || ' / ' || r.name, r.name, r.user_id=actor and r.created_at+interval '168 hours'>statement_timestamp()
      into label, old_value, direct from public.rooms r join public.buildings b on b.id=r.building_id where r.id=p_target;
    if direct and p_action not in ('building','other') and not (p_action='delete' and public.room_has_dependencies(p_target))
      then raise exception 'direct_operation'; end if;
  elsif p_kind='outlet' and p_action in ('ports','position','type','delete','other') then
    select b.name || ' / ' || r.name || ' / ' || o.location_detail,
      case when p_action='ports' then o.ac_ports::text else o.location_detail end, o.user_id=actor
      into label, old_value, direct from public.outlets o join public.rooms r on r.id=o.room_id
      join public.buildings b on b.id=r.building_id where o.id=p_target;
    if direct and p_action not in ('type','other') then raise exception 'direct_operation'; end if;
  end if;
  if label is null or p_reason is null or p_reason !~ '[^[:space:]]' then raise exception 'invalid_request'; end if;
  if p_action='ports' and proposed_value !~ '^([0-9]|[1-4][0-9]|50)$' then raise exception 'invalid_ports'; end if;
  if p_action in ('name','add') and length(proposed_value)>80 then raise exception 'invalid_name'; end if;
  if p_action not in ('delete','other') and proposed_value !~ '[^[:space:]]' then raise exception 'missing_value'; end if;
  if p_action not in ('name','ports') and not (p_kind='outlet' and p_action='position') then old_value := null;
  elsif old_value=proposed_value then raise exception 'unchanged'; end if;

  insert into public.change_requests(applicant,kind,target_id,target_label,action,previous,proposed,reason,has_photo)
    values(actor,p_kind,p_target,label,p_action,old_value,proposed_value,btrim(p_reason),p_photo is not null)
    returning id into request_id;
  if p_photo is not null then insert into public.request_photos values(request_id,p_photo); end if;
  insert into account_private.request_mail(request_id,recipient,event)
    select request_id,user_id,'new' from public.admins;
  return request_id;
end $$;

create function public.resolve_change_request(p_id uuid, p_action text, p_reply text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  item public.change_requests;
  next_status text;
  automatic boolean;
begin
  perform pg_advisory_xact_lock(hashtextextended(actor::text, 0));
  if not public.request_account_ready() then raise exception 'account_unavailable' using errcode='42501'; end if;
  select * into item from public.change_requests where id=p_id and
    (case when p_action='cancel' then applicant=actor else exists(select from public.admins where user_id=actor) end)
    for update;
  if not found then raise exception 'request_unavailable' using errcode='42501'; end if;
  if item.status not in ('pending','working') or (item.status='working' and p_action in ('cancel','start'))
    then raise exception 'already_handled'; end if;
  automatic := item.action in ('name','ports') or (item.kind='outlet' and item.action='position');
  if p_action='cancel' then
    next_status := 'cancelled';
    p_reply := '';
    delete from account_private.request_mail where request_id=p_id;
  elsif p_action='start' then next_status := 'working';
  elsif p_action='reject' and p_reply ~ '[^[:space:]]' then next_status := 'rejected';
  elsif p_action='complete' and not automatic then next_status := 'done';
  elsif p_action='approve' and automatic then
    -- 申請時から値が変わっていれば更新しない。対象列は固定する。
    if item.kind='building' then
      update public.buildings set name=item.proposed where id=item.target_id and name=item.previous;
    elsif item.kind='room' then
      update public.rooms set name=item.proposed where id=item.target_id and name=item.previous;
    elsif item.action='ports' then
      update public.outlets set ac_ports=item.proposed::integer where id=item.target_id and ac_ports::text is not distinct from item.previous;
    else
      update public.outlets set location_detail=item.proposed where id=item.target_id and location_detail=item.previous;
    end if;
    if not found then raise exception 'target_changed'; end if;
    next_status := 'done';
  else raise exception 'invalid_action';
  end if;

  update public.change_requests set status=next_status, reply=btrim(p_reply),
    handled_by=case when p_action<>'cancel' then actor end, updated_at=clock_timestamp() where id=p_id;
  if next_status in ('done','rejected') then
    delete from account_private.request_mail where request_id=p_id and event='new';
    insert into account_private.request_mail(request_id,recipient,event) values(p_id,item.applicant,next_status);
  end if;
end $$;

-- 宛先は送信直前に再確認する。送信処理が中断した場合も再取得できる。
create function public.claim_request_mail()
returns table(mail_id uuid, request_id uuid, event text, email text)
language sql security definer set search_path = '' as $$
  with batch as (
    select m.id, u.email from account_private.request_mail m
    join auth.users u on m.recipient=u.id
    join public.change_requests r on r.id=m.request_id
    where m.available_at <= now() and m.attempts < 12
      and u.email_confirmed_at is not null and lower(u.email) ~ '^[^@[:space:]]+@([a-z0-9-]+[.])*u-ryukyu[.]ac[.]jp$'
      and (m.event <> 'new' or (r.status in ('pending','working') and exists(select from public.admins a where a.user_id=u.id)))
    order by m.available_at limit 5 for update of m skip locked
  )
  update account_private.request_mail m set attempts=m.attempts+1,
    available_at=now()+make_interval(mins=>least(60,2<<m.attempts))
    from batch where m.id=batch.id returning m.id,m.request_id,m.event,batch.email::text;
$$;
create function public.ack_request_mail(p_id uuid) returns void
language sql security definer set search_path = '' as $$
  delete from account_private.request_mail where id=p_id;
$$;

revoke all on function public.claim_request_mail(), public.ack_request_mail(uuid) from public, anon, authenticated;
grant execute on function public.claim_request_mail(), public.ack_request_mail(uuid) to service_role;
revoke all on function public.request_account_ready(), public.room_has_dependencies(text),
  public.submit_change_request(text,text,text,text,text,text), public.resolve_change_request(uuid,text,text)
  from public, anon;
grant execute on function public.request_account_ready(), public.room_has_dependencies(text),
  public.submit_change_request(text,text,text,text,text,text), public.resolve_change_request(uuid,text,text) to authenticated;
commit;
