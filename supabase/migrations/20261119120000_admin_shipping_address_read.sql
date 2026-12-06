DROP POLICY IF EXISTS shipping_addresses_staff_read
  ON public.shipping_addresses;

CREATE POLICY shipping_addresses_staff_read
  ON public.shipping_addresses
  FOR SELECT
  TO authenticated
  USING (public.is_staff());
