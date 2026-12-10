# Document upload email notifications

This Supabase Edge Function emails flyboykhan2201@gmail.com after an authenticated client uploads a document.

## Deploy

Create an Edge Function named `notify-document-upload` in the Supabase dashboard and paste the contents of `index.ts` from this folder. Keep JWT verification enabled.

Set these Edge Function secrets in Supabase:

- `RESEND_API_KEY`: API key from Resend (never put this in browser code or GitHub).
- `PORTAL_NOTIFY_EMAIL`: flyboykhan2201@gmail.com
- `PORTAL_FROM_EMAIL`: initially `Hasan Khan Accounting <onboarding@resend.dev>`; after verifying your own sending domain in Resend, replace with an address on that domain.

Supabase provides `SUPABASE_URL` and `SUPABASE_ANON_KEY` to Edge Functions. The function uses the caller's JWT and existing row-level security to confirm the document belongs to the signed-in user. It sends metadata only; documents are never attached to email.

The frontend invokes this function after the document row is successfully inserted. Email failure does not undo the successful upload.
