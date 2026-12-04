# RWash engineering rules

Security requirements for every change:

- Never put provider secrets in browser code or public settings. Secrets belong in `public.secure_settings` or Edge Function secrets.
- Public reads use `public.public_settings`; never expose `public.settings` to `anon`.
- All tables in exposed schemas keep RLS enabled. Admin policies require `profiles.role = 'Admin'`; customer policies require ownership via `auth.uid()`.
- Edge Functions validate JWTs unless they are public webhooks/captcha/OTP proxies. Webhooks verify HMAC signatures and reject replays.
- Use CORS allowlists, rate limits, input validation, and generic error responses.
- Uploads are limited by MIME type, magic bytes, and size. Deleting a banner/service also removes its storage object.
- Run `npm test`, `npm run build:admin`, `npm run build:client`, and Supabase Security Advisors before finishing security-related work.

See `supabase/migrations/20261129_security_hardening.sql` for the applied database hardening.
