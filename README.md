# citywide-it-solutions

## Gallery setup

The gallery uses Supabase so visitor uploads are shared across devices. To enable uploads and admin controls:

1. Create a Supabase project and run `supabase-gallery.sql` in its SQL Editor.
2. Put the project's URL and public anon key in `gallery-config.js`. Never use the service-role key in this public site.
3. Disable public sign-ups and create the admin's email/password account in Supabase Authentication, then add that user's ID to `public.gallery_admins` from the SQL Editor:

   ```sql
   insert into public.gallery_admins (user_id)
   select id from auth.users where email = 'admin@example.com'
   on conflict (user_id) do nothing;
   ```

Only users listed in `gallery_admins` can edit or remove uploaded photos. Public uploads accept JPEG, PNG, WebP, and GIF files up to 5 MB. Since uploads are immediate and anonymous, add CAPTCHA or rate limiting through a server-side function if abuse becomes a concern.
