-- OTP signups created synthetic emails on @phone.rwash.in while newer code
-- looked up @phone.rwash.internal, so the same person got a duplicate auth
-- user and admin approve/save created a second staff row instead of updating
-- the pending one. Match both synthetic domains.
CREATE OR REPLACE FUNCTION public.auth_user_id_for_phone(p_phone text, p_email text)
RETURNS uuid
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
  select u.id
    from auth.users u
   where u.phone = p_phone
      or lower(u.email) in (
        lower(p_email),
        lower(replace(p_email, '@phone.rwash.internal', '@phone.rwash.in')),
        lower(replace(p_email, '@phone.rwash.in', '@phone.rwash.internal'))
      )
   order by u.created_at asc nulls last
   limit 1;
$function$;
