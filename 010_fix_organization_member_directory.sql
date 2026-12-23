-- Fix varchar/text return type mismatch in the organization member directory.
-- Apply after 009_organization_members_and_invitations.sql.

BEGIN;

CREATE OR REPLACE FUNCTION public.get_organization_member_directory(p_organization_id uuid)
RETURNS TABLE(user_id uuid, email text, name text, member_role text, created_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  IF NOT public.sika_is_org_member(p_organization_id) THEN
    RAISE EXCEPTION 'Accès réservé aux membres de l’organisation'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT m.user_id, au.email::text, u.name::text, m.member_role::text, m.created_at
  FROM public.organization_members m
  JOIN auth.users au ON au.id = m.user_id
  LEFT JOIN public.users u ON u.id = m.user_id
  WHERE m.organization_id = p_organization_id
  ORDER BY (m.member_role = 'owner') DESC, m.created_at ASC;
END;
$$;

COMMIT;
