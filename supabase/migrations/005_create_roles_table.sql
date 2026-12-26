-- The roles a person of allowed_users may have. Until here the column took any text: a role written
-- wrong signed its person in with a role nobody knows, and nothing said so.
--
-- It changes nothing for whoever is on the list: the hooks, the token and the policies stay as they
-- are. A new role is a migration with one INSERT here. What a role may read is not in this table:
-- it is the policy of each table (004 for contact_messages, which is the owner's alone).
CREATE TABLE public.roles (
  name TEXT PRIMARY KEY,
  CONSTRAINT roles_name_is_one_word CHECK (name ~ '^[a-z]+$')
);

COMMENT ON TABLE public.roles IS 'Roles a person of allowed_users may have';
COMMENT ON COLUMN public.roles.name IS 'The role as the access token carries it in user_role: one word in lowercase';

-- RLS on, no policy, and nothing for the public roles: nobody reads it through the API with their
-- token. The hooks do not need it: the key below is checked as the owner of the tables. As with
-- allowed_users, what service_role holds comes from the project's default privileges.
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.roles FROM anon, authenticated, PUBLIC;

INSERT INTO public.roles (name) VALUES ('owner');

-- A role that is not in the table is refused, and one that somebody has cannot be removed. If a row
-- had another role, this would fail and the whole migration with it: supabase db push runs the file
-- in one transaction.
ALTER TABLE public.allowed_users
  ADD CONSTRAINT allowed_users_role_fkey FOREIGN KEY (role) REFERENCES public.roles (name);
