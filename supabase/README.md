# Hasan Accounting Portal — backend setup

This folder contains the first database foundation for the portal.

## Apply the schema

1. Open your Supabase project.
2. Select **SQL Editor** → **New query**.
3. Open `schema.sql` from this folder, copy its complete contents into the editor, and click **Run**.
4. Confirm the query completes successfully.

This creates client profiles, document metadata, tax-return status, client messages, tax organizers, row-level security policies, and a private `client-documents` storage bucket. The bucket is limited to 25 MB per file and selected document formats.

## Create your administrator login

1. In Supabase **Authentication → Users**, create or invite your own account using the email address you control.
2. Confirm that the user exists and that the matching row appears in `public.profiles`.
3. In SQL Editor, run the following only after replacing the placeholder with your own account email:

```sql
update public.profiles
set role = 'admin'
where id = (
  select id from auth.users
  where lower(email) = lower('YOUR_ADMIN_EMAIL')
);
```

Do not make the admin role selectable in the public signup form. New signups receive the `client` role automatically.

## Important before real client data

This is a development foundation, not a completed or audited tax-document portal. Do not upload real client tax records until the application, storage policies, authentication, email delivery, audit logging, backup/retention process, and applicable tax-preparer security obligations have been reviewed and tested. Keep all service-role keys and email-provider secrets in server-side secret storage only; never put them in website JavaScript or GitHub.
