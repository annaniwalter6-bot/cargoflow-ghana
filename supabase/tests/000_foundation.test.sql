-- Phase 0 smoke tests: verifies the foundation migration applied correctly.
begin;

create extension if not exists pgtap with schema extensions;

select plan(6);

select has_schema('app', 'private app schema exists');
select has_function('app', 'set_updated_at', 'updated_at trigger function exists');
select has_extension('citext', 'citext extension installed');

select ok(
  not has_schema_privilege('anon', 'app', 'USAGE'),
  'anon role has no access to the app schema'
);
select ok(
  has_schema_privilege('authenticated', 'app', 'USAGE'),
  'authenticated role can use the app schema (for RLS helpers)'
);

-- Behavioural check of the updated_at trigger on a temporary table.
create temporary table _t (id int primary key, updated_at timestamptz not null default 'epoch');
create trigger _t_updated before update on _t for each row execute function app.set_updated_at();
insert into _t (id) values (1);
update _t set id = 1 where id = 1;
select ok(
  (select updated_at > 'epoch'::timestamptz from _t where id = 1),
  'set_updated_at() stamps updated_at on update'
);

select * from finish();
rollback;
