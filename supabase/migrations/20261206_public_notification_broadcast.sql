-- Allow broadcast notifications.
--
-- The customer app reads its inbox with:
--   .or(`customer_id.eq.${customer.id},customer_id.is.null`)
-- and treats a null customer_id as a message addressed to everyone.
-- The previous SELECT policy (own notification select) required customer_id to
-- match the current customer, so broadcast rows were created by admins but were
-- invisible to every customer. This policy makes the existing client query work
-- as designed, without widening access to any customer-specific row.

DROP POLICY IF EXISTS "public broadcast notification select" ON public.notifications;

CREATE POLICY "public broadcast notification select"
  ON public.notifications
  FOR SELECT
  TO authenticated
  USING (customer_id IS NULL);
