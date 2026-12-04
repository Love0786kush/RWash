-- Admin RLS policies must not query profiles from within a policy on profiles:
-- that resolves profiles RLS recursively and raises "infinite recursion detected
-- in policy for relation profiles". Use the SECURITY DEFINER helper instead.

GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

DROP POLICY IF EXISTS "Admins can read audit log" ON public.admin_audit_log;
CREATE POLICY "Admins can read audit log" ON public.admin_audit_log FOR SELECT TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "admin all admins" ON public.admins;
CREATE POLICY "admin all admins" ON public.admins FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "app_events_admin_read" ON public.app_events;
CREATE POLICY "app_events_admin_read" ON public.app_events FOR SELECT TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "admin all banners" ON public.banners;
CREATE POLICY "admin all banners" ON public.banners FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "admin all blogs" ON public.blogs;
CREATE POLICY "admin all blogs" ON public.blogs FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "admin all bookings" ON public.bookings;
CREATE POLICY "admin all bookings" ON public.bookings FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "admin all customers" ON public.customers;
CREATE POLICY "admin all customers" ON public.customers FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "admin all gallery" ON public.gallery;
CREATE POLICY "admin all gallery" ON public.gallery FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins can manage campaigns" ON public.notification_campaigns;
CREATE POLICY "Admins can manage campaigns" ON public.notification_campaigns FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "admin all notifications" ON public.notifications;
CREATE POLICY "admin all notifications" ON public.notifications FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "admin all offers" ON public.offers;
CREATE POLICY "admin all offers" ON public.offers FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "admin all profiles" ON public.profiles;
CREATE POLICY "admin all profiles" ON public.profiles FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "admin all reviews" ON public.reviews;
CREATE POLICY "admin all reviews" ON public.reviews FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "admin all secure settings" ON public.secure_settings;
CREATE POLICY "admin all secure settings" ON public.secure_settings FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "admin all service_categories" ON public.service_categories;
CREATE POLICY "admin all service_categories" ON public.service_categories FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "admin all services" ON public.services;
CREATE POLICY "admin all services" ON public.services FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "admin all settings" ON public.settings;
CREATE POLICY "admin all settings" ON public.settings FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "admin all subscription_plans" ON public.subscription_plans;
CREATE POLICY "admin all subscription_plans" ON public.subscription_plans FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "admin all subscriptions" ON public.subscriptions;
CREATE POLICY "admin all subscriptions" ON public.subscriptions FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins can view all FCM tokens" ON public.user_fcm_tokens;
CREATE POLICY "Admins can view all FCM tokens" ON public.user_fcm_tokens FOR SELECT TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "admin all vehicles" ON public.vehicles;
CREATE POLICY "admin all vehicles" ON public.vehicles FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "admin storage all" ON storage.objects;
CREATE POLICY "admin storage all" ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'rwash-images' AND public.is_admin())
  WITH CHECK (bucket_id = 'rwash-images' AND public.is_admin());
