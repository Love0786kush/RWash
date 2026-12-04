# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary users are RWash business owners/managers and operations staff. They work in the admin panel to manage daily bookings, customers, services and categories, banners and offers, subscriptions, reports, push notifications, and site/app settings.

## Product Purpose

The admin panel is the control center for the RWash doorstep car-wash business. Success means staff can move a booking from request to completion, keep the catalogue and customer records accurate, understand business performance, and change branding without editing code.

## Positioning

A single operational workspace where booking workflows, catalogue, customers, reports, and live branding controls share one Supabase-backed source of truth.

## Operating Context

Admin work happens in a browser at desk and phone widths. Bookings arrive from website and Android app into the same database. Brand colors and typography are configured in Settings and applied to both website and app; the admin panel must reflect those saved values.

## Capabilities and Constraints

- React 19, TypeScript, Vite, Tailwind CSS v4, Supabase, React Router.
- Preserve every existing route, workflow, auth/RLS rule, database field, and integration.
- Keep the DB-driven theme/colour system; do not hardcode brand colors.
- Admin UI is light-only; dark mode was intentionally removed.
- Responsive from 320px to 1920px with no horizontal overflow.
- UI redesign target is the admin app only; client website is out of scope.

## Brand Commitments

RWash. Brand palette, typography, logo and favicon come from the admin Settings database row. Existing data and flows are binding; the redesign changes presentation, not product truth.

## Evidence on Hand

Existing React admin app at `apps/admin`, routes and data functions in `apps/admin/src/App.tsx` and `apps/admin/src/pages`, theme engine in `apps/admin/src/utils/themeHelper.ts`, live database schema in `supabase/migrations`.

## Product Principles

- Operations first: the next action on a booking or record is always obvious.
- One source of truth: database values drive data and appearance.
- Consistent at every width: the same task works on phone and desktop.
- Preserve trust: no destructive changes to data, auth, or integrations during visual work.

## Accessibility & Inclusion

No product-specific accessibility requirement was supplied; preserve native keyboard, focus, and semantic behavior of all controls.
