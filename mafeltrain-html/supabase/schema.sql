-- MAFELTRAIN - Veritabanı kurulumu
-- Supabase > SQL Editor > New query içine bu dosyanın TAMAMINI yapıştırıp Run deyin.
-- Birden fazla kez çalıştırmak güvenlidir.

create extension if not exists pgcrypto;

-- =====================================================
-- ADMIN LİSTESİ
-- Admin olacak kişi önce Supabase Authentication > Users bölümünden eklenir.
-- Bu tablo, o kullanıcıların admin olduğunu belirtir.
-- =====================================================
create table if not exists public.admin_users (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text not null,
  created_at  timestamptz not null default now()
);

-- Giriş yapmış kullanıcı admin mi? (Güvenlik kuralları bunu kullanır.)
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admin_users where id = auth.uid());
$$;

-- =====================================================
-- KOMİTELER
-- =====================================================
create table if not exists public.committees (
  id                uuid primary key default gen_random_uuid(),
  name              text not null check (char_length(name) between 3 and 120),
  abbreviation      text not null check (char_length(abbreviation) between 2 and 12),
  description       text not null default '' check (char_length(description) <= 1200),
  image_url         text,
  applications_open boolean not null default true,
  position          int not null default 0,
  created_at        timestamptz not null default now()
);

-- =====================================================
-- BAŞVURULAR
-- =====================================================
create table if not exists public.applications (
  id                      uuid primary key default gen_random_uuid(),
  committee_id            uuid not null references public.committees(id) on delete restrict,
  full_name               text not null check (char_length(full_name) between 2 and 120),
  email                   text not null check (char_length(email) between 5 and 254 and email like '%@%'),
  phone                   text not null check (phone ~ '^\+?[0-9 ()\-]{7,30}$'),
  school                  text not null check (char_length(school) between 2 and 160),
  grade                   text not null check (char_length(grade) between 1 and 40),
  previous_mun_experience text not null default '' check (char_length(previous_mun_experience) <= 1000),
  motivation              text not null check (char_length(motivation) between 50 and 2000),
  english_level           text not null check (english_level in ('Basic','Intermediate','Advanced','Fluent','Native')),
  status                  text not null default 'pending' check (status in ('pending','accepted','rejected')),
  admin_notes             text not null default '' check (char_length(admin_notes) <= 4000),
  conference_key          text not null default 'default',
  created_at              timestamptz not null default now(),
  -- Aynı konferansa aynı e-posta ile iki kez başvurulamaz.
  constraint applications_one_per_email unique (conference_key, email)
);

create index if not exists applications_committee_idx on public.applications(committee_id);
create index if not exists applications_status_idx on public.applications(status);

-- =====================================================
-- SİTE AYARLARI (tek satır)
-- =====================================================
create table if not exists public.conference_settings (
  id                         int primary key default 1 check (id = 1),
  conference_name            text not null default 'MAFELTRAIN',
  conference_date            timestamptz not null default (now() + interval '90 days'),
  countdown_enabled          boolean not null default true,
  countdown_finished_message text not null default 'The family is assembled. Welcome to MAFELTRAIN.',
  hero_title                 text not null default 'EVERY EMPIRE HAS A BEGINNING.',
  hero_subtitle              text not null default 'The stage is set. The decisions are yours.',
  about_vision               text not null default '',
  about_mission              text not null default '',
  about_special              text not null default '',
  about_quote                text not null default '',
  about_quote_author         text not null default '',
  location                   text not null default '',
  contact_email              text not null default '',
  contact_phone              text not null default '',
  social_instagram           text not null default '',
  social_x                   text not null default '',
  social_linkedin            text not null default '',
  social_youtube             text not null default ''
);

insert into public.conference_settings (id) values (1) on conflict (id) do nothing;

-- =====================================================
-- DUYURULAR, SSS, PROGRAM, SEKRETERYA
-- =====================================================
create table if not exists public.announcements (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (char_length(title) between 2 and 160),
  body       text not null default '' check (char_length(body) <= 2000),
  published  boolean not null default true,
  position   int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.faq_entries (
  id         uuid primary key default gen_random_uuid(),
  question   text not null check (char_length(question) between 3 and 300),
  answer     text not null check (char_length(answer) between 1 and 2000),
  position   int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.schedule_items (
  id         uuid primary key default gen_random_uuid(),
  day_label  text not null,
  time_label text not null,
  title      text not null,
  position   int not null default 0
);

create table if not exists public.secretariat_members (
  id        uuid primary key default gen_random_uuid(),
  full_name text not null,
  role      text not null,
  position  int not null default 0
);

-- =====================================================
-- GÜVENLİK KURALLARI (Row Level Security)
-- Ziyaretçi (anon) sadece halka açık içeriği okuyabilir.
-- Başvuru gönderebilir ama okuyamaz.
-- Sadece admin (is_admin) her şeyi yönetebilir.
-- =====================================================
alter table public.admin_users          enable row level security;
alter table public.committees           enable row level security;
alter table public.applications         enable row level security;
alter table public.conference_settings  enable row level security;
alter table public.announcements        enable row level security;
alter table public.faq_entries          enable row level security;
alter table public.schedule_items       enable row level security;
alter table public.secretariat_members  enable row level security;

-- Admin listesi: sadece kendi satırını görebilir (giriş kontrolü için)
drop policy if exists "admin reads own row" on public.admin_users;
create policy "admin reads own row" on public.admin_users
  for select to authenticated using (id = auth.uid());

-- Komiteler
drop policy if exists "public reads committees" on public.committees;
create policy "public reads committees" on public.committees
  for select to anon, authenticated using (true);
drop policy if exists "admin manages committees" on public.committees;
create policy "admin manages committees" on public.committees
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Başvurular: herkes, ama sadece AÇIK komiteye ve "pending" olarak gönderebilir
drop policy if exists "anyone applies to open committee" on public.applications;
create policy "anyone applies to open committee" on public.applications
  for insert to anon, authenticated
  with check (
    status = 'pending'
    and conference_key = 'default'
    and exists (select 1 from public.committees c where c.id = committee_id and c.applications_open)
  );
drop policy if exists "admin manages applications" on public.applications;
create policy "admin manages applications" on public.applications
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Site ayarları
drop policy if exists "public reads settings" on public.conference_settings;
create policy "public reads settings" on public.conference_settings
  for select to anon, authenticated using (true);
drop policy if exists "admin manages settings" on public.conference_settings;
create policy "admin manages settings" on public.conference_settings
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Duyurular (sadece yayında olanlar herkese görünür)
drop policy if exists "public reads published announcements" on public.announcements;
create policy "public reads published announcements" on public.announcements
  for select to anon, authenticated using (published = true);
drop policy if exists "admin manages announcements" on public.announcements;
create policy "admin manages announcements" on public.announcements
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- SSS, program, sekreterya
drop policy if exists "public reads faq" on public.faq_entries;
create policy "public reads faq" on public.faq_entries for select to anon, authenticated using (true);
drop policy if exists "admin manages faq" on public.faq_entries;
create policy "admin manages faq" on public.faq_entries
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "public reads schedule" on public.schedule_items;
create policy "public reads schedule" on public.schedule_items for select to anon, authenticated using (true);
drop policy if exists "admin manages schedule" on public.schedule_items;
create policy "admin manages schedule" on public.schedule_items
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "public reads secretariat" on public.secretariat_members;
create policy "public reads secretariat" on public.secretariat_members for select to anon, authenticated using (true);
drop policy if exists "admin manages secretariat" on public.secretariat_members;
create policy "admin manages secretariat" on public.secretariat_members
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- =====================================================
-- KOMİTE GÖRSELLERİ (Storage)
-- =====================================================
insert into storage.buckets (id, name, public)
values ('committee-images', 'committee-images', true)
on conflict (id) do nothing;

drop policy if exists "public reads committee images" on storage.objects;
create policy "public reads committee images" on storage.objects
  for select to anon, authenticated using (bucket_id = 'committee-images');
drop policy if exists "admin uploads committee images" on storage.objects;
create policy "admin uploads committee images" on storage.objects
  for insert to authenticated with check (bucket_id = 'committee-images' and public.is_admin());
drop policy if exists "admin updates committee images" on storage.objects;
create policy "admin updates committee images" on storage.objects
  for update to authenticated using (bucket_id = 'committee-images' and public.is_admin());
drop policy if exists "admin deletes committee images" on storage.objects;
create policy "admin deletes committee images" on storage.objects
  for delete to authenticated using (bucket_id = 'committee-images' and public.is_admin());

-- =====================================================
-- BAŞLANGIÇ VERİSİ: 3 komite (admin panelinden değiştirilebilir)
-- =====================================================
insert into public.committees (name, abbreviation, description, position, applications_open)
select * from (values
  ('United Nations Security Council', 'UNSC', 'Fifteen members, five with a veto. The most dangerous room in the building. Decisions here are binding, and every word is a move.', 0, true),
  ('Economic and Social Council', 'ECOSOC', 'Markets, debt, trade and the quiet machinery that keeps nations solvent. Less dramatic, more ruthless.', 1, true),
  ('Human Rights Council', 'UNHRC', 'Where principle is tested against power. Expect hard questions about who is protected, and at what cost.', 2, true)
) as v(name, abbreviation, description, position, applications_open)
where not exists (select 1 from public.committees);
