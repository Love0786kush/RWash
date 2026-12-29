/**
 * Admin content mutations (ads): { action: 'create' | 'update' | 'delete', id?, ad? }.
 * Ads ki direct REST writes kuch browser ad-blockers se block ho jati hain
 * (URL me /ads path match hota hai), isliye mutations yahan service-role se
 * hote hain. Reads direct PostgREST se hi rehte hain. Deploy WITH JWT.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const ORIGINS = [
  'http://localhost:5173', 'http://localhost:5174', 'http://localhost:5175',
  'http://127.0.0.1:5173', 'http://127.0.0.1:5174', 'http://127.0.0.1:5175',
  'https://rwash.pages.dev', 'https://rwash-admin.pages.dev', 'https://www.rwash.pages.dev', 'https://rwash.com', 'https://www.rwash.com', 'https://rwash.in', 'https://www.rwash.in',
  ...(Deno.env.get('ALLOWED_ORIGINS') ?? '').split(',').map((s) => s.trim()).filter(Boolean),
];

const PLACEMENTS = ['popup', 'home', 'services', 'banner'];

// deno-lint-ignore no-explicit-any
function cleanPatch(a: any): Record<string, unknown> {
  const out: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if ('title' in a) out.title = String(a.title ?? '').trim().slice(0, 200);
  if ('type' in a) out.type = a.type === 'video' ? 'video' : 'image';
  if ('image_url' in a) out.image_url = a.image_url ? String(a.image_url) : null;
  if ('video_url' in a) out.video_url = a.video_url ? String(a.video_url) : null;
  if ('provider' in a) out.provider = a.provider === 'cloudflare' ? 'cloudflare' : 'supabase';
  if ('link_url' in a) out.link_url = a.link_url ? String(a.link_url) : null;
  if ('placement' in a) out.placement = PLACEMENTS.includes(a.placement) ? a.placement : 'popup';
  if ('is_active' in a) out.is_active = a.is_active !== false;
  if ('sort_order' in a) {
    const n = Number(a.sort_order);
    out.sort_order = Number.isFinite(n) ? Math.trunc(n) : 0;
  }
  return out;
}

// deno-lint-ignore no-explicit-any
function cleanBannerPatch(a: any): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if ('title' in a) out.title = String(a.title ?? '').trim().slice(0, 200) || null;
  if ('image_url' in a) out.image_url = String(a.image_url ?? '');
  if ('is_visible' in a) out.is_visible = a.is_visible !== false;
  if ('coupon_code' in a) out.coupon_code = a.coupon_code ? String(a.coupon_code).trim().toUpperCase().slice(0, 20) : null;
  if ('redirect_url' in a) out.redirect_url = a.redirect_url ? String(a.redirect_url) : null;
  return out;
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
  const action = body?.action;
  const id = String(body?.id ?? '');
  const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  if (action === 'create') {
    const patch = cleanPatch(body?.ad ?? {});
    if (!patch.title) return reply(400, { error: 'BAD_AD' });
    const { data, error } = await db.from('ads').insert([patch]).select('*').single();
    if (error) { console.error('admin-content create failed', error.code); return reply(500, { error: 'SAVE_FAILED' }); }
    return reply(200, { ad: data });
  }
  if (action === 'update') {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return reply(400, { error: 'BAD_AD' });
    const { data, error } = await db.from('ads').update(cleanPatch(body?.ad ?? {})).eq('id', id).select('*').single();
    if (error) { console.error('admin-content update failed', error.code); return reply(500, { error: 'SAVE_FAILED' }); }
    return reply(200, { ad: data });
  }
  if (action === 'delete') {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return reply(400, { error: 'BAD_AD' });
    const { error } = await db.from('ads').delete().eq('id', id);
    if (error) { console.error('admin-content delete failed', error.code); return reply(500, { error: 'DELETE_FAILED' }); }
    return reply(200, { ok: true });
  }
  if (action === 'banner-create' || action === 'banner-update' || action === 'banner-delete') {
    if (action === 'banner-delete') {
      if (!/^[0-9a-f-]{36}$/i.test(id)) return reply(400, { error: 'BAD_AD' });
      const { error } = await db.from('banners').delete().eq('id', id);
      if (error) { console.error('admin-content banner delete failed', error.code); return reply(500, { error: 'DELETE_FAILED' }); }
      return reply(200, { ok: true });
    }
    const patch = cleanBannerPatch(body?.banner ?? {});
    if (action === 'banner-create') {
      if (!patch.image_url) return reply(400, { error: 'BAD_AD' });
      const { data, error } = await db.from('banners').insert([patch]).select('*').single();
      if (error) { console.error('admin-content banner create failed', error.code); return reply(500, { error: 'SAVE_FAILED' }); }
      return reply(200, { banner: data });
    }
    if (!/^[0-9a-f-]{36}$/i.test(id)) return reply(400, { error: 'BAD_AD' });
    const { data, error } = await db.from('banners').update(patch).eq('id', id).select('*').single();
    if (error) { console.error('admin-content banner update failed', error.code); return reply(500, { error: 'SAVE_FAILED' }); }
    return reply(200, { banner: data });
  }
  return reply(400, { error: 'BAD_AD' });
});
