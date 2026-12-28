/**
 * Office adds, edits or switches off a washer: { name, phone, is_active, password?, approve? }.
 * The auth user is found or created with the same lookup as otp-auth-v2. Deploy WITH JWT verification.
 * When `approve` is true (admin approves a self-signup request) and no password is
 * supplied, a fresh password is generated, set on the auth user and returned once
 * as `generated_password` so the admin can hand it to the washer. It is never stored.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { ensureAuthUserForPhone } from '../_shared/otpCore.ts';

const ORIGINS = [
  'http://localhost:5173', 'http://localhost:5174', 'http://127.0.0.1:5173', 'http://127.0.0.1:5174',
  'https://rwash.pages.dev', 'https://rwash-admin.pages.dev', 'https://www.rwash.pages.dev', 'https://rwash.com', 'https://www.rwash.com', 'https://rwash.in', 'https://www.rwash.in',
  ...(Deno.env.get('ALLOWED_ORIGINS') ?? '').split(',').map((s) => s.trim()).filter(Boolean),
];

// One char from every class (upper, lower, digit, symbol) plus random fill,
// shuffled: satisfies strict project password policies that letters+digits fail.
const PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%^&*';
function pickChar(alphabet: string): string {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return alphabet[buf[0] % alphabet.length];
}
function generatePassword(length = 14): string {
  const chars = [
    pickChar('ABCDEFGHJKLMNPQRSTUVWXYZ'),
    pickChar('abcdefghijkmnpqrstuvwxyz'),
    pickChar('23456789'),
    pickChar('!@#$%^&*'),
  ];
  while (chars.length < length) chars.push(pickChar(PASSWORD_ALPHABET));
  for (let i = chars.length - 1; i > 0; i--) {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    const j = buf[0] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin');
  const headers: Record<string, string> = { 'Content-Type': 'application/json', Vary: 'Origin' };
  if (origin && ORIGINS.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Headers'] = 'authorization, x-client-info, apikey, content-type';
    headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
  }
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });

  if (req.method === 'OPTIONS') return new Response(null, { headers });
  if (origin && !ORIGINS.includes(origin)) return reply(403, { error: 'NOT_ALLOWED' });
  if (req.method !== 'POST') return reply(405, { error: 'METHOD_NOT_ALLOWED' });

  const url = Deno.env.get('SUPABASE_URL')!;
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data: office, error: officeError } = await caller.rpc('is_office');
  if (officeError || office !== true) return reply(403, { error: 'NOT_ALLOWED' });

  const body = await req.json().catch(() => null);
  const name = String(body?.name ?? '').trim();
  const digits = String(body?.phone ?? '').replace(/\D/g, '').replace(/^(?:91|0)(?=\d{10}$)/, '');
  if (name.length < 2 || name.length > 80) return reply(400, { error: 'NAME_NEEDED' });
  if (!/^[6-9]\d{9}$/.test(digits)) return reply(400, { error: 'BAD_PHONE' });
  const password = typeof body?.password === 'string' ? body.password : '';
  if (password && (password.length < 8 || password.length > 72)) return reply(400, { error: 'WEAK_PASSWORD' });
  const approve = body?.approve === true && body?.is_active !== false;
  const e164 = `+91${digits}`;

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const user = await ensureAuthUserForPhone(admin, e164, `91${digits}@phone.rwash.internal`);
  if (user.status !== 'found') return reply(502, { error: 'USER_LOOKUP_FAILED' });

  const { data: profile, error: profileError } = await admin.from('profiles').select('role').eq('id', user.id).maybeSingle();
  if (profileError) return reply(502, { error: 'USER_LOOKUP_FAILED' });
  if (profile?.role === 'Admin') return reply(409, { error: 'NOT_A_WASHER' });

  const { data: staffId, error } = await admin.rpc('save_washer', {
    p_user: user.id, p_name: name, p_phone: e164, p_active: body?.is_active !== false,
  });
  if (error) {
    const known = ['HAS_ACTIVE_JOB', 'NOT_A_WASHER', 'NAME_NEEDED'].find((c) => error.message?.includes(c));
    if (!known) console.error('save_washer failed', error.code);
    return reply(known ? 409 : 500, { error: known ?? 'SAVE_FAILED' });
  }
  let generatedPassword = '';
  if (password) {
    const { error: passwordError } = await admin.auth.admin.updateUserById(user.id, { password });
    if (passwordError) {
      console.error('set password failed', passwordError.code, passwordError.message);
      return reply(400, { error: 'PASSWORD_NOT_SAVED' });
    }
  } else if (approve) {
    generatedPassword = generatePassword();
    const { error: passwordError } = await admin.auth.admin.updateUserById(user.id, { password: generatedPassword });
    if (passwordError) {
      console.error('set generated password failed', passwordError.code, passwordError.message);
      return reply(400, { error: 'PASSWORD_NOT_SAVED' });
    }
  }
  return reply(200, { staff_id: staffId, ...(generatedPassword ? { generated_password: generatedPassword } : {}) });
});
