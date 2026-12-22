begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

insert into auth.users(id,email,email_confirmed_at)
select ('11000000-0000-4000-8000-00000000000'||n)::uuid, 'request'||n||'@u-ryukyu.ac.jp', now()
from generate_series(1,3) n;
insert into auth.sessions(id,user_id) select id,id from auth.users where id::text like '11000000-%';
insert into profiles(id,nickname,faculty_id) select id,'申請テスト','engineering' from auth.users where id::text like '11000000-%';
insert into admins(user_id) values ('11000000-0000-4000-8000-000000000003');
insert into buildings values ('req-b','建物',26,127);
insert into rooms(id,building_id,name,user_id) values ('req-r','req-b','教室','11000000-0000-4000-8000-000000000001');
insert into outlets(id,room_id,location_detail) values ('req-o','req-r','入口');
set local role anon;
select throws_ok($$select * from change_requests$$,'42501',null,'anon denied');
set local role authenticated;
set local request.jwt.claims='{"sub":"11000000-0000-4000-8000-000000000001","session_id":"11000000-0000-4000-8000-000000000001","email":"request1@u-ryukyu.ac.jp"}';
select throws_ok($$insert into admins(user_id) values(auth.uid())$$,'42501',null,'no self promotion');
select throws_ok($$select * from claim_request_mail()$$,'42501',null,'no mail access');
select throws_ok($$select submit_change_request('room','req-r','name','変更','理由')$$,'P0001','direct_operation','own room must be edited directly');
select throws_ok($$select submit_change_request('room','invalid','delete','','理由')$$,'P0001','invalid_request','unknown target');
select throws_ok($$select submit_change_request('outlet','req-o','ports','51','理由')$$,'P0001','invalid_ports','invalid port count');
select submit_change_request('room','req-r','delete','','関連あり') as deletion \gset
select submit_change_request('building','req-b','name','新名称','理由','data:image/png;base64,YQ==') as rename \gset
select submit_change_request('building','req-b','name','別名','競合') as stale \gset
select submit_change_request('outlet','req-o','ports','5','口数') as ports \gset
select submit_change_request('other',null,'other','','取消') as cancelled \gset
select submit_change_request('other',null,'other','','却下') as rejected \gset
select is((select count(*) from change_requests),6::bigint,'owner sees requests');
select is((select count(*) from request_photos),1::bigint,'owner sees photo');
select throws_ok($$update change_requests set status='done'$$,'42501',null,'no direct writes');
select throws_ok(format('select resolve_change_request(%L,''approve'')', :'rename'),'42501',null,'no self approval');
select resolve_change_request(:'cancelled','cancel');
set local request.jwt.claims='{"sub":"11000000-0000-4000-8000-000000000002","session_id":"11000000-0000-4000-8000-000000000002","email":"request2@u-ryukyu.ac.jp"}';
select is((select count(*) from change_requests),0::bigint,'unrelated account denied');
select is((select count(*) from request_photos),0::bigint,'private attachment');
select throws_ok(format('select resolve_change_request(%L,''cancel'')', :'rename'),'42501',null,'cannot cancel another request');
reset role;
set local role service_role;
select is((select count(*) from claim_request_mail()),5::bigint,'admin notices except cancellation');
select is((select count(*) from claim_request_mail()),0::bigint,'leased jobs excluded');
set local role authenticated;
set local request.jwt.claims='{"sub":"11000000-0000-4000-8000-000000000003","session_id":"11000000-0000-4000-8000-000000000003","email":"request3@u-ryukyu.ac.jp"}';
select is((select count(*) from request_photos),1::bigint,'admin sees photo');
select resolve_change_request(:'rename','approve','反映済み');
select is((select name from buildings where id='req-b'),'新名称','approval updates building');
select throws_ok(format('select resolve_change_request(%L,''approve'')', :'stale'),'P0001','target_changed','no stale writes');
select throws_ok(format('select resolve_change_request(%L,''approve'')', :'rename'),'P0001','already_handled','no second decision');
select resolve_change_request(:'ports','approve');
select is((select ac_ports from outlets where id='req-o'),5,'approval updates ports from null');
select throws_ok(format('select resolve_change_request(%L,''reject'')', :'rejected'),'P0001','invalid_action','reject requires reason');
select resolve_change_request(:'rejected','reject','理由あり');
select throws_ok(format('select resolve_change_request(%L,''approve'')', :'deletion'),'P0001','invalid_action','manual deletion only');
select resolve_change_request(:'deletion','start');
set local request.jwt.claims='{"sub":"11000000-0000-4000-8000-000000000001","session_id":"11000000-0000-4000-8000-000000000001","email":"request1@u-ryukyu.ac.jp"}';
select throws_ok(format('select resolve_change_request(%L,''cancel'')', :'deletion'),'P0001','already_handled','no cancel after start');
select is((select reply from change_requests where id=:'rejected'),'理由あり','applicant sees reason');
reset role;
select is((select count(*) from claim_request_mail() where event in ('done','rejected') and email='request1@u-ryukyu.ac.jp'),3::bigint,'applicant receives decisions');
set local request.jwt.claims='{"sub":"11000000-0000-4000-8000-000000000003","session_id":"11000000-0000-4000-8000-000000000003","email":"request3@u-ryukyu.ac.jp"}';
set local role authenticated;
select resolve_change_request(:'deletion','complete','手動確認');
select is((select status from change_requests where id=:'deletion'),'done','manual completion');
select is((select count(*) from rooms where id='req-r'),1::bigint,'manual completion never deletes data');
reset role;
delete from admins;
set local role authenticated;
select is((select count(*) from change_requests),0::bigint,'role removal is immediate');
select throws_ok(format('select resolve_change_request(%L,''start'')', :'stale'),'42501',null,'former admin cannot act');
reset role;
update rooms set created_at=now()-interval '168 hours' where id='req-r';
set local role authenticated;
set local request.jwt.claims='{"sub":"11000000-0000-4000-8000-000000000001","session_id":"11000000-0000-4000-8000-000000000001","email":"request1@u-ryukyu.ac.jp"}';
select lives_ok($$select submit_change_request('room','req-r','name','期限経過','理由')$$,'owner can request after expiry');
reset role;
select * from finish();
rollback;
