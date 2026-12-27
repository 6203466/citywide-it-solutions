create table if not exists public.gallery_images (
    id uuid primary key default gen_random_uuid(),
    object_path text not null unique check (object_path ~ '^[A-Za-z0-9._-]+$'),
    caption text not null default '' check (char_length(caption) <= 160),
    created_at timestamptz not null default now()
);

create table if not exists public.gallery_admins (
    user_id uuid primary key references auth.users(id) on delete cascade
);

alter table public.gallery_images enable row level security;
alter table public.gallery_admins enable row level security;

grant select, insert on public.gallery_images to anon, authenticated;
grant update, delete on public.gallery_images to authenticated;
grant select on public.gallery_admins to authenticated;

drop policy if exists "Gallery admins can view their own role" on public.gallery_admins;
create policy "Gallery admins can view their own role"
    on public.gallery_admins for select
    to authenticated
    using (user_id = auth.uid());

create or replace function public.is_gallery_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (
        select 1
        from public.gallery_admins
        where user_id = auth.uid()
    );
$$;

revoke all on function public.is_gallery_admin() from public;
grant execute on function public.is_gallery_admin() to authenticated;

drop policy if exists "Anyone can view gallery metadata" on public.gallery_images;
create policy "Anyone can view gallery metadata"
    on public.gallery_images for select
    to anon, authenticated
    using (true);

drop policy if exists "Anyone can add gallery metadata" on public.gallery_images;
create policy "Anyone can add gallery metadata"
    on public.gallery_images for insert
    to anon, authenticated
    with check (true);

drop policy if exists "Gallery admins can update metadata" on public.gallery_images;
create policy "Gallery admins can update metadata"
    on public.gallery_images for update
    to authenticated
    using (public.is_gallery_admin())
    with check (public.is_gallery_admin());

drop policy if exists "Gallery admins can delete metadata" on public.gallery_images;
create policy "Gallery admins can delete metadata"
    on public.gallery_images for delete
    to authenticated
    using (public.is_gallery_admin());

drop policy if exists "Anyone can view gallery files" on storage.objects;
create policy "Anyone can view gallery files"
    on storage.objects for select
    to anon, authenticated
    using (bucket_id = 'gallery');

drop policy if exists "Anyone can upload gallery files" on storage.objects;
create policy "Anyone can upload gallery files"
    on storage.objects for insert
    to anon, authenticated
    with check (bucket_id = 'gallery');

drop policy if exists "Gallery admins can update gallery files" on storage.objects;
create policy "Gallery admins can update gallery files"
    on storage.objects for update
    to authenticated
    using (bucket_id = 'gallery' and public.is_gallery_admin())
    with check (bucket_id = 'gallery' and public.is_gallery_admin());

drop policy if exists "Gallery admins can delete gallery files" on storage.objects;
create policy "Gallery admins can delete gallery files"
    on storage.objects for delete
    to authenticated
    using (bucket_id = 'gallery' and public.is_gallery_admin());

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
    'gallery',
    'gallery',
    true,
    5242880,
    array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;
