-- The owner reads the contact messages: an authenticated user whose token carries
-- user_role = owner (put there by the custom_access_token hook). Nothing else opens: no insert,
-- update or delete, and nothing for anon. The API routes keep writing with service_role.
GRANT SELECT ON public.contact_messages TO authenticated;

DROP POLICY IF EXISTS contact_messages_owner_select ON public.contact_messages;
CREATE POLICY contact_messages_owner_select ON public.contact_messages
  FOR SELECT TO authenticated
  USING ((SELECT auth.jwt() ->> 'user_role') = 'owner');
