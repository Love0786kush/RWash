// Phone -> auth user lookup shared by the phone-OTP functions.
// A washer/customer who signed up over OTP has a synthetic email on one of
// two domains (@phone.rwash.internal or @phone.rwash.in depending on when
// they signed up) and usually no phone on the auth row, so lookup must try
// every synthetic variant or it creates a duplicate auth user for the same
// person (which broke admin approve/save for self-signup washers).

export type UserLookup =
  | { status: 'found'; id: string }
  | { status: 'missing' }
  | { status: 'error' };

const syntheticVariants = (email: string): string[] => [
  ...new Set([
    email,
    email.replace('@phone.rwash.internal', '@phone.rwash.in'),
    email.replace('@phone.rwash.in', '@phone.rwash.internal'),
  ]),
];

export async function resolveAuthUserForPhone(
  admin: { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data?: unknown; error?: unknown }> },
  e164: string,
  syntheticEmail: string,
): Promise<UserLookup> {
  for (const email of syntheticVariants(syntheticEmail)) {
    try {
      const res = await admin.rpc('auth_user_id_for_phone', {
        p_phone: e164,
        p_email: email,
      });
      if (res.error) return { status: 'error' };
      const id = typeof res.data === 'string' && res.data.length > 0 ? res.data : null;
      if (id) return { status: 'found', id };
    } catch {
      return { status: 'error' };
    }
  }
  return { status: 'missing' };
}

// deno-lint-ignore no-explicit-any
export async function ensureAuthUserForPhone(admin: any, e164: string, syntheticEmail: string): Promise<UserLookup> {
  const lookup = await resolveAuthUserForPhone(admin, e164, syntheticEmail);
  if (lookup.status !== 'missing') return lookup;
  try {
    const created = await admin.auth.admin.createUser({
      email: syntheticEmail,
      phone: e164,
      email_confirm: true,
      phone_confirm: true,
      app_metadata: { phone_otp: true },
    });
    const id = created?.data?.user?.id;
    return id ? { status: 'found', id: String(id) } : { status: 'error' };
  } catch {
    const retry = await resolveAuthUserForPhone(admin, e164, syntheticEmail);
    return retry.status === 'missing' ? { status: 'error' } : retry;
  }
}
