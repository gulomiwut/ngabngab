-- QWIKAR v2.0 — fresh installation or additive migration from v1.0.
-- Existing business accounts require activation in Authenticator.
begin;
create table if not exists public.qwikar_business (
 id bigint generated always as identity primary key,
 slug text unique not null check(slug ~ '^[a-z0-9][a-z0-9-]{2,39}$'),
 name text not null check(length(name) between 2 and 80),
 category text not null check(length(category) between 2 and 40),
 address text not null default '',
 timezone text not null default 'Asia/Jayapura' check(timezone in ('Asia/Jakarta','Asia/Makassar','Asia/Jayapura')),
 password_hash text not null,
 is_open boolean not null default true,
 capacity integer not null default 1 check(capacity between 1 and 10),
 next_number integer not null default 1,
 created bigint not null
);
create table if not exists public.qwikar_service (
 id bigint generated always as identity primary key,
 business_id bigint not null references public.qwikar_business(id),
 name text not null check(length(name) between 2 and 60),
 duration integer not null check(duration between 5 and 480),
 price bigint not null check(price between 0 and 100000000),
 enabled boolean not null default true
);
create table if not exists public.qwikar_ticket (
 id bigint generated always as identity primary key,
 business_id bigint not null references public.qwikar_business(id),
 number integer not null,
 token uuid not null unique,
 name text not null,
 reference text not null default '',
 service_id bigint not null references public.qwikar_service(id),
 service_name text not null,
 duration integer not null,
 price bigint not null,
 status text not null default 'waiting' check(status in ('waiting','called','serving','done','cancelled')),
 created bigint not null,
 called bigint,
 started bigint,
 finished bigint,
 rating integer check(rating between 1 and 5),
 unique(business_id,number)
);
create index if not exists qwikar_ticket_queue on public.qwikar_ticket(business_id,status,number);
create index if not exists qwikar_ticket_date on public.qwikar_ticket(business_id,created);
create index if not exists qwikar_service_business on public.qwikar_service(business_id);
create table if not exists public.qwikar_session (
 token_hash text primary key,
 business_id bigint not null references public.qwikar_business(id),
 expires bigint not null
);
create table if not exists public.qwikar_rate (
 key text not null,
 bucket bigint not null,
 count integer not null,
 primary key(key,bucket)
);
-- v2 fields (also apply to existing v1 business / ticket tables).
alter table public.qwikar_business add column if not exists license_status text not null default 'pending' check(license_status in ('pending','active','suspended'));
alter table public.qwikar_business add column if not exists license_until bigint;
alter table public.qwikar_business add column if not exists lead_minutes integer not null default 10 check(lead_minutes between 0 and 120);
alter table public.qwikar_ticket alter column number drop not null;
alter table public.qwikar_ticket drop constraint if exists qwikar_ticket_status_check;
alter table public.qwikar_ticket add constraint qwikar_ticket_status_check check(status in ('pending','waiting','called','serving','done','cancelled','rejected'));
alter table public.qwikar_ticket add column if not exists approved bigint;
alter table public.qwikar_ticket add column if not exists eta_at bigint;
alter table public.qwikar_ticket add column if not exists lead_minutes integer not null default 10;
alter table public.qwikar_ticket add column if not exists customer_note text not null default '';
create table if not exists public.qwikar_admin_session (
 token_hash text primary key, expires bigint not null
);
create table if not exists public.qwikar_license_code (
 code_hash text primary key,
 business_id bigint not null references public.qwikar_business(id),
 days integer not null check(days between 1 and 3650),
 expires bigint not null,
 used_at bigint
);
create table if not exists public.qwikar_license_log (
 id bigint generated always as identity primary key,
 business_id bigint not null references public.qwikar_business(id),
 action text not null, created bigint not null, license_until bigint
);
alter table public.qwikar_admin_session enable row level security;
alter table public.qwikar_license_code enable row level security;
alter table public.qwikar_license_log enable row level security;
revoke all on public.qwikar_admin_session,public.qwikar_license_code,public.qwikar_license_log from anon,authenticated;
grant select,insert,update,delete on public.qwikar_admin_session,public.qwikar_license_code,public.qwikar_license_log to service_role;
grant usage,select on sequence public.qwikar_license_log_id_seq to service_role;
alter table public.qwikar_business enable row level security;
alter table public.qwikar_service enable row level security;
alter table public.qwikar_ticket enable row level security;
alter table public.qwikar_session enable row level security;
alter table public.qwikar_rate enable row level security;
revoke all on public.qwikar_business,public.qwikar_service,public.qwikar_ticket,public.qwikar_session,public.qwikar_rate from anon,authenticated;
grant select,insert,update,delete on public.qwikar_business,public.qwikar_service,public.qwikar_ticket,public.qwikar_session,public.qwikar_rate to service_role;
grant usage,select on sequence public.qwikar_business_id_seq,public.qwikar_service_id_seq,public.qwikar_ticket_id_seq to service_role;

create or replace function public.qwikar_rpc(p_action text,p jsonb default '{}'::jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 b public.qwikar_business%rowtype;
 svc public.qwikar_service%rowtype;
 t public.qwikar_ticket%rowtype;
 ts bigint := (extract(epoch from clock_timestamp())*1000)::bigint;
 daystart bigint;
 n integer;
 count_active integer;
 result jsonb;
 admin boolean := false;
 valid_license boolean := false;
 lic public.qwikar_license_code%rowtype;
 new_until bigint;
 slugname text := p->>'slug';
 sessionhash text := p->>'session_hash';
 tk uuid := nullif(p->>'token','')::uuid;
begin
 if p_action='rate' then
  delete from public.qwikar_rate where bucket < (ts/60000)-120;
  insert into public.qwikar_rate(key,bucket,count) values(p->>'key',ts/60000,1)
    on conflict(key,bucket) do update set count=public.qwikar_rate.count+1 returning count into n;
  return jsonb_build_object('ok',n<=(p->>'limit')::integer);
 end if;
 if p_action='admin_login_session' then
  delete from public.qwikar_admin_session where expires<ts;
  insert into public.qwikar_admin_session(token_hash,expires) values(sessionhash,ts+43200000);
  return jsonb_build_object('ok',true);
 end if;
 if p_action in ('admin_list','admin_activate','admin_suspend','admin_code','admin_logout') then
  if not exists(select 1 from public.qwikar_admin_session where token_hash=sessionhash and expires>ts) then
   return jsonb_build_object('error','Sesi Authenticator berakhir.','code',401);
  end if;
  if p_action='admin_logout' then delete from public.qwikar_admin_session where token_hash=sessionhash;return jsonb_build_object('ok',true); end if;
  if p_action<>'admin_list' then
   select * into b from public.qwikar_business where id=(p->>'business_id')::bigint for update;
   if not found then return jsonb_build_object('error','Usaha tidak ditemukan.','code',404); end if;
   if p_action='admin_activate' then
    new_until:=(case when b.license_status='active' then greatest(ts,coalesce(b.license_until,ts)) else ts end)+(p->>'days')::bigint*86400000;
    update public.qwikar_business set license_status='active',license_until=new_until where id=b.id;
    insert into public.qwikar_license_log(business_id,action,created,license_until) values(b.id,'activate',ts,new_until);
   elsif p_action='admin_suspend' then
    update public.qwikar_business set license_status='suspended' where id=b.id;
    update public.qwikar_license_code set used_at=ts where business_id=b.id and used_at is null;
    insert into public.qwikar_license_log(business_id,action,created,license_until) values(b.id,'suspend',ts,b.license_until);
   else
    insert into public.qwikar_license_code(code_hash,business_id,days,expires) values(p->>'code_hash',b.id,(p->>'days')::integer,ts+604800000);
    insert into public.qwikar_license_log(business_id,action,created,license_until) values(b.id,'code_issued',ts,b.license_until);
   end if;
  end if;
  return jsonb_build_object('businesses',coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'slug',q.slug,'name',q.name,'category',q.category,'address',q.address,'created',q.created,'license_status',case when q.license_status='active' and coalesce(q.license_until,0)<=ts then 'expired' else q.license_status end,'license_until',q.license_until) order by q.created desc) from public.qwikar_business q),'[]'::jsonb),
  'logs',coalesce((select jsonb_agg(to_jsonb(l) order by l.created desc) from (select ll.*,qb.name from public.qwikar_license_log ll join public.qwikar_business qb on qb.id=ll.business_id order by ll.id desc limit 50) l),'[]'::jsonb));
 end if;
 if p_action='directory' then
  return jsonb_build_object('businesses','[]'::jsonb);
 end if;
 if p_action='auth_lookup' then
  select * into b from public.qwikar_business where slug=slugname;
  if not found then return jsonb_build_object('error','Nama usaha atau kata sandi salah.','code',401); end if;
  return jsonb_build_object('id',b.id,'password_hash',b.password_hash);
 end if;
 if p_action='register' then
  insert into public.qwikar_business(slug,name,category,address,timezone,password_hash,capacity,created)
   values(slugname,p->>'name',p->>'category',coalesce(p->>'address',''),p->>'timezone',p->>'password_hash',coalesce((p->>'capacity')::integer,1),ts)
   on conflict(slug) do nothing returning * into b;
  if not found then return jsonb_build_object('error','ID usaha sudah digunakan. Coba ID lain.','code',409); end if;
  insert into public.qwikar_service(business_id,name,duration,price) values(b.id,p->>'service_name',30,0);
  insert into public.qwikar_session(token_hash,business_id,expires) values(sessionhash,b.id,ts+86400000);
  return jsonb_build_object('ok',true,'slug',b.slug);
 end if;
 if p_action='login_session' then
  select * into b from public.qwikar_business where id=(p->>'business_id')::bigint;
  if not found then return jsonb_build_object('error','Usaha tidak ditemukan.','code',404); end if;
  delete from public.qwikar_session where expires<ts;
  insert into public.qwikar_session(token_hash,business_id,expires) values(sessionhash,b.id,ts+86400000);
  return jsonb_build_object('ok',true,'slug',b.slug);
 end if;
 if p_action in ('owner','call','start','finish','skip','service_save','service_toggle','settings','logout','approve','reject','update_eta','redeem') then
  select qb.* into b from public.qwikar_session qs join public.qwikar_business qb on qs.business_id=qb.id where qs.token_hash=sessionhash and qs.expires>ts;
  if not found then return jsonb_build_object('error','Sesi berakhir. Silakan masuk kembali.','code',401); end if;
  admin:=true;
  if p_action='logout' then delete from public.qwikar_session where token_hash=sessionhash; return jsonb_build_object('ok',true); end if;
 else
  select * into b from public.qwikar_business where slug=slugname;
  if not found then return jsonb_build_object('error','Usaha tidak ditemukan.','code',404); end if;
 end if;
 -- Serialize operations within a single business; independent businesses remain isolated.
 if p_action not in ('status','owner') then
  select * into b from public.qwikar_business where id=b.id for update;
 end if;
 valid_license:=b.license_status='active' and coalesce(b.license_until,0)>ts;
 if p_action='redeem' then
  select * into lic from public.qwikar_license_code where code_hash=p->>'code_hash' and business_id=b.id and used_at is null and expires>ts for update;
  if not found then return jsonb_build_object('error','Kode lisensi tidak valid, sudah digunakan, atau kedaluwarsa.','code',409);end if;
  new_until:=(case when b.license_status='active' then greatest(ts,coalesce(b.license_until,ts)) else ts end)+lic.days::bigint*86400000;
  update public.qwikar_business set license_status='active',license_until=new_until where id=b.id returning * into b;
  update public.qwikar_license_code set used_at=ts where code_hash=lic.code_hash;
  insert into public.qwikar_license_log(business_id,action,created,license_until) values(b.id,'redeem',ts,new_until);
  valid_license:=true;
 end if;
 if p_action in ('book','approve','service_save','service_toggle','settings','update_eta') and not valid_license then
  return jsonb_build_object('error','Lisensi usaha belum aktif atau sudah berakhir.','code',403);
 end if;
 if p_action='book' then
  if not b.is_open then return jsonb_build_object('error','Usaha sedang tidak menerima antrean.','code',409); end if;
  select * into svc from public.qwikar_service where business_id=b.id and id=(p->>'service_id')::bigint and enabled;
  if not found then return jsonb_build_object('error','Layanan tidak tersedia.','code',409); end if;
  if exists(select 1 from public.qwikar_ticket where business_id=b.id and token=nullif(p->>'previous_token','')::uuid and status in ('pending','waiting','called','serving')) then
   return jsonb_build_object('error','Anda sudah memiliki antrean aktif.','code',409);
  end if;
  if coalesce(p->>'reference','')<>'' and exists(select 1 from public.qwikar_ticket where business_id=b.id and lower(reference)=lower(p->>'reference') and status in ('pending','waiting','called','serving')) then
   return jsonb_build_object('error','Referensi ini sudah memiliki antrean aktif.','code',409);
  end if;
  insert into public.qwikar_ticket(business_id,number,token,name,reference,service_id,service_name,duration,price,created,status,lead_minutes)
    values(b.id,null,tk,p->>'name',coalesce(p->>'reference',''),svc.id,svc.name,svc.duration,svc.price,ts,'pending',b.lead_minutes);
 elsif p_action='approve' then
  update public.qwikar_ticket set number=b.next_number,status='waiting',approved=ts,eta_at=ts+(p->>'wait_minutes')::bigint*60000,
    lead_minutes=(p->>'lead_minutes')::integer,duration=(p->>'duration')::integer,customer_note=coalesce(p->>'customer_note','')
    where business_id=b.id and id=(p->>'id')::bigint and status='pending';
  if not found then return jsonb_build_object('error','Permintaan sudah diproses.','code',409);end if;
  update public.qwikar_business set next_number=next_number+1 where id=b.id;
 elsif p_action='reject' then
  update public.qwikar_ticket set status='rejected',finished=ts,customer_note=coalesce(p->>'customer_note','') where business_id=b.id and id=(p->>'id')::bigint and status='pending';
  if not found then return jsonb_build_object('error','Permintaan sudah diproses.','code',409);end if;
 elsif p_action='update_eta' then
  update public.qwikar_ticket set eta_at=ts+(p->>'wait_minutes')::bigint*60000,lead_minutes=(p->>'lead_minutes')::integer,duration=(p->>'duration')::integer,customer_note=coalesce(p->>'customer_note','') where business_id=b.id and id=(p->>'id')::bigint and status='waiting';
  if not found then return jsonb_build_object('error','Antrean tidak sedang menunggu.','code',409);end if;
 elsif p_action='cancel' then
  update public.qwikar_ticket set status='cancelled',finished=ts where business_id=b.id and token=tk and status in ('pending','waiting','called');
  if not found then return jsonb_build_object('error','Antrean tidak dapat dibatalkan.','code',409); end if;
 elsif p_action='rating' then
  update public.qwikar_ticket set rating=(p->>'rating')::integer where business_id=b.id and token=tk and status='done' and rating is null;
  if not found then return jsonb_build_object('error','Penilaian tidak dapat disimpan.','code',409); end if;
 elsif p_action='call' then
  select count(*) into count_active from public.qwikar_ticket where business_id=b.id and status in ('called','serving');
  if count_active>=b.capacity then return jsonb_build_object('error','Semua loket sedang terisi.','code',409); end if;
  update public.qwikar_ticket set status='called',called=ts where id=(select id from public.qwikar_ticket where business_id=b.id and status='waiting' order by number limit 1);
  if not found then return jsonb_build_object('error','Tidak ada antrean menunggu.','code',409); end if;
 elsif p_action='start' then
  update public.qwikar_ticket set status='serving',started=ts where business_id=b.id and id=(p->>'id')::bigint and status='called';
  if not found then return jsonb_build_object('error','Antrean tidak berada dalam status dipanggil.','code',409); end if;
 elsif p_action='finish' then
  update public.qwikar_ticket set status='done',finished=ts where business_id=b.id and id=(p->>'id')::bigint and status='serving';
  if not found then return jsonb_build_object('error','Antrean tidak sedang dilayani.','code',409); end if;
 elsif p_action='skip' then
  update public.qwikar_ticket set status='cancelled',finished=ts where business_id=b.id and id=(p->>'id')::bigint and status='called';
  if not found then return jsonb_build_object('error','Antrean tidak berada dalam status dipanggil.','code',409); end if;
 elsif p_action='service_save' then
  if p->>'id' is null then
   insert into public.qwikar_service(business_id,name,duration,price) values(b.id,p->>'name',(p->>'duration')::integer,(p->>'price')::bigint);
  else
   update public.qwikar_service set name=p->>'name',duration=(p->>'duration')::integer,price=(p->>'price')::bigint where business_id=b.id and id=(p->>'id')::bigint;
   if not found then return jsonb_build_object('error','Layanan tidak ditemukan.','code',404); end if;
  end if;
 elsif p_action='service_toggle' then
  update public.qwikar_service set enabled=not enabled where business_id=b.id and id=(p->>'id')::bigint;
  if not found then return jsonb_build_object('error','Layanan tidak ditemukan.','code',404); end if;
 elsif p_action='settings' then
  select count(*) into count_active from public.qwikar_ticket where business_id=b.id and status in ('called','serving');
  if (p->>'capacity')::integer<count_active then return jsonb_build_object('error','Kapasitas tidak boleh kurang dari jumlah pelanggan aktif.','code',409); end if;
  update public.qwikar_business set name=p->>'name',category=p->>'category',address=p->>'address',timezone=p->>'timezone',capacity=(p->>'capacity')::integer,is_open=(p->>'is_open')::boolean,lead_minutes=coalesce((p->>'lead_minutes')::integer,10) where id=b.id returning * into b;
 elsif p_action not in ('status','owner','redeem') then
  return jsonb_build_object('error','Tindakan tidak dikenal.','code',400);
 end if;
 daystart:=(extract(epoch from (date_trunc('day',now() at time zone b.timezone) at time zone b.timezone))*1000)::bigint;
 select jsonb_build_object(
  'business',(to_jsonb(b)-'password_hash'-'next_number'-'created'-'license_status'-'license_until') || jsonb_build_object('is_open',b.is_open and valid_license,'operational_open',b.is_open) || case when admin then jsonb_build_object('license_status',case when b.license_status='active' and not valid_license then 'expired' else b.license_status end,'license_until',b.license_until,'license_valid',valid_license) else '{}'::jsonb end,
  'services',coalesce((select jsonb_agg(to_jsonb(s) order by id) from public.qwikar_service s where business_id=b.id and (admin or enabled)),'[]'::jsonb),
  'pending_count',(select count(*) from public.qwikar_ticket where business_id=b.id and status='pending'),
  'active',coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'number',q.number,'service_name',q.service_name,'duration',q.duration,'status',q.status,'created',q.created,'started',q.started,'eta_at',q.eta_at) order by q.number) from public.qwikar_ticket q where q.business_id=b.id and status in ('waiting','called','serving')),'[]'::jsonb),
  'own',(select to_jsonb(q)-'token' from public.qwikar_ticket q where business_id=b.id and token=tk),
  'stats',(select jsonb_build_object('completed',count(*) filter(where status='done' and finished>=daystart),'cancelled',count(*) filter(where status='cancelled' and finished>=daystart),'rating',avg(rating) filter(where status='done' and finished>=daystart),'reviews',count(rating) filter(where status='done' and finished>=daystart),'avg_wait',avg((started-created)/60000.0) filter(where started>=daystart),'avg_service',avg((finished-started)/60000.0) filter(where status='done' and finished>=daystart)) from public.qwikar_ticket where business_id=b.id),
  'rows',case when admin then coalesce((select jsonb_agg(to_jsonb(q)-'token' order by q.number) from public.qwikar_ticket q where business_id=b.id and (created>=daystart or finished>=daystart or status in ('pending','waiting','called','serving'))),'[]'::jsonb) else '[]'::jsonb end
 ) into result;
 return result;
end;
$$;
revoke all on function public.qwikar_rpc(text,jsonb) from public,anon,authenticated;
grant execute on function public.qwikar_rpc(text,jsonb) to service_role;
commit;
notify pgrst,'reload schema';
