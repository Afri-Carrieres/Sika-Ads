-- Organization member invitations and ownership transfer.
-- Apply after 006_account_type_signup.sql.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$
BEGIN
  IF to_regclass('public.organizations') IS NULL
     OR to_regclass('public.organization_members') IS NULL
     OR to_regclass('public.users') IS NULL
     OR to_regclass('public.account_type_change_log') IS NULL
     OR to_regclass('public.brief_assignments') IS NULL
     OR to_regprocedure('public.change_my_account_type(text)') IS NULL THEN
    RAISE EXCEPTION 'Apply migrations 001, 003, and 006 before migration 009.';
  END IF;
END $$;

CREATE TABLE public.organization_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  email text NOT NULL CHECK (email = lower(btrim(email))),
  member_role text NOT NULL CHECK (member_role IN ('owner', 'manager', 'viewer')),
  token_hash bytea NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked')),
  invited_by uuid NOT NULL REFERENCES public.users(id),
  accepted_by uuid REFERENCES public.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
  accepted_at timestamptz
);

CREATE INDEX organization_invitations_org_status_idx
  ON public.organization_invitations (organization_id, status, created_at DESC);
ALTER TABLE public.organization_invitations ENABLE ROW LEVEL SECURITY;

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

CREATE OR REPLACE FUNCTION public.create_organization_invitation(
  p_organization_id uuid,
  p_email text,
  p_member_role text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_token text;
  v_invitation_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentification requise' USING ERRCODE = '42501';
  END IF;
  IF p_member_role IS NULL OR p_member_role NOT IN ('owner', 'manager', 'viewer') THEN
    RAISE EXCEPTION 'Rôle de membre invalide';
  END IF;
  IF v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
    RAISE EXCEPTION 'Adresse e-mail invalide';
  END IF;

  PERFORM 1 FROM public.organizations
  WHERE id = p_organization_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Organisation introuvable'; END IF;

  IF NOT public.sika_is_org_member(p_organization_id, ARRAY['owner']) THEN
    RAISE EXCEPTION 'Seul le propriétaire peut inviter des membres'
      USING ERRCODE = '42501';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM auth.users au
    JOIN public.organization_members m ON m.user_id = au.id
    WHERE m.organization_id = p_organization_id
      AND lower(au.email) = v_email
  ) THEN
    RAISE EXCEPTION 'Cette adresse appartient déjà à un membre de l’organisation';
  END IF;

  UPDATE public.organization_invitations
  SET status = 'revoked'
  WHERE organization_id = p_organization_id
    AND status = 'pending'
    AND (email = v_email OR (p_member_role = 'owner' AND member_role = 'owner'));

  v_token := encode(gen_random_bytes(32), 'hex');
  INSERT INTO public.organization_invitations (
    organization_id, email, member_role, token_hash, invited_by
  ) VALUES (
    p_organization_id, v_email, p_member_role, digest(v_token, 'sha256'), v_user_id
  )
  RETURNING id INTO v_invitation_id;

  RETURN jsonb_build_object('id', v_invitation_id, 'token', v_token);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_organization_invitation_email(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_invitation record;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentification requise' USING ERRCODE = '42501';
  END IF;

  SELECT i.email, i.member_role, o.name AS organization_name
  INTO v_invitation
  FROM public.organization_invitations i
  JOIN public.organizations o ON o.id = i.organization_id
  WHERE i.token_hash = digest(coalesce(p_token, ''), 'sha256')
    AND i.status = 'pending'
    AND i.expires_at > now()
    AND i.invited_by = auth.uid()
    AND public.sika_is_org_member(i.organization_id, ARRAY['owner']);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invitation introuvable ou expirée';
  END IF;

  RETURN jsonb_build_object(
    'email', v_invitation.email,
    'member_role', v_invitation.member_role,
    'organization_name', v_invitation.organization_name
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_organization_invitation_details(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_user_email text;
  v_invitation record;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentification requise' USING ERRCODE = '42501';
  END IF;
  SELECT lower(email) INTO v_user_email FROM auth.users WHERE id = auth.uid();

  SELECT i.email, i.member_role, o.name AS organization_name, i.expires_at
  INTO v_invitation
  FROM public.organization_invitations i
  JOIN public.organizations o ON o.id = i.organization_id
  WHERE i.token_hash = digest(coalesce(p_token, ''), 'sha256')
    AND i.status = 'pending'
    AND i.expires_at > now();
  IF NOT FOUND THEN RAISE EXCEPTION 'Cette invitation est invalide ou expirée'; END IF;
  IF v_invitation.email <> v_user_email THEN
    RAISE EXCEPTION 'Connectez-vous avec l’adresse e-mail destinataire de l’invitation'
      USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object(
    'email', v_invitation.email,
    'member_role', v_invitation.member_role,
    'organization_name', v_invitation.organization_name,
    'expires_at', v_invitation.expires_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.accept_organization_invitation(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_user_email text;
  v_organization_id uuid;
  v_invitation public.organization_invitations%ROWTYPE;
  v_account_type text;
  v_organization_name text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentification requise' USING ERRCODE = '42501';
  END IF;
  SELECT lower(email) INTO v_user_email FROM auth.users WHERE id = v_user_id;

  SELECT organization_id INTO v_organization_id
  FROM public.organization_invitations
  WHERE token_hash = digest(coalesce(p_token, ''), 'sha256')
    AND status = 'pending'
    AND expires_at > now();
  IF NOT FOUND THEN RAISE EXCEPTION 'Cette invitation est invalide ou expirée'; END IF;

  PERFORM 1 FROM public.organizations WHERE id = v_organization_id FOR UPDATE;
  SELECT * INTO v_invitation
  FROM public.organization_invitations
  WHERE token_hash = digest(coalesce(p_token, ''), 'sha256')
    AND status = 'pending'
    AND expires_at > now()
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Cette invitation a déjà été utilisée ou révoquée'; END IF;
  IF v_invitation.email <> v_user_email THEN
    RAISE EXCEPTION 'Connectez-vous avec l’adresse e-mail destinataire de l’invitation'
      USING ERRCODE = '42501';
  END IF;

  SELECT account_type INTO v_account_type FROM public.users WHERE id = v_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Profil utilisateur introuvable'; END IF;
  IF v_account_type = 'creator' AND EXISTS (
    SELECT 1 FROM public.brief_assignments
    WHERE creator_id = v_user_id
      AND status NOT IN ('declined', 'completed', 'cancelled')
  ) THEN
    RAISE EXCEPTION 'Terminez ou annulez vos missions créateur avant d’accepter cette invitation';
  END IF;

  SELECT name INTO v_organization_name
  FROM public.organizations WHERE id = v_organization_id;

  IF v_invitation.member_role = 'owner' THEN
    UPDATE public.organization_members
    SET member_role = 'manager'
    WHERE organization_id = v_organization_id
      AND member_role = 'owner'
      AND user_id <> v_user_id;
  END IF;

  UPDATE public.user_roles
  SET status = 'suspended'
  WHERE user_id = v_user_id
    AND role IN ('creator', 'diffuser')
    AND role <> 'organization';
  UPDATE public.users SET account_type = 'organization' WHERE id = v_user_id;

  INSERT INTO public.organization_members (organization_id, user_id, member_role)
  VALUES (v_organization_id, v_user_id, v_invitation.member_role)
  ON CONFLICT (organization_id, user_id) DO UPDATE
    SET member_role = EXCLUDED.member_role;

  UPDATE public.organization_invitations
  SET status = 'accepted', accepted_by = v_user_id, accepted_at = now()
  WHERE id = v_invitation.id;

  IF v_account_type IS DISTINCT FROM 'organization' THEN
    INSERT INTO public.account_type_change_log (user_id, previous_type, new_type)
    VALUES (v_user_id, v_account_type, 'organization');
  END IF;

  RETURN jsonb_build_object(
    'organization_id', v_organization_id,
    'organization_name', v_organization_name,
    'member_role', v_invitation.member_role,
    'previous_account_type', v_account_type
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.update_organization_member_role(
  p_organization_id uuid,
  p_user_id uuid,
  p_member_role text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM 1 FROM public.organizations WHERE id = p_organization_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Organisation introuvable'; END IF;
  IF NOT public.sika_is_org_member(p_organization_id, ARRAY['owner']) THEN
    RAISE EXCEPTION 'Seul le propriétaire peut modifier les rôles'
      USING ERRCODE = '42501';
  END IF;
  IF p_member_role IS NULL OR p_member_role NOT IN ('manager', 'viewer') THEN
    RAISE EXCEPTION 'Le rôle Propriétaire ne peut être attribué que par invitation acceptée';
  END IF;
  UPDATE public.organization_members
  SET member_role = p_member_role
  WHERE organization_id = p_organization_id
    AND user_id = p_user_id
    AND member_role <> 'owner';
  IF NOT FOUND THEN RAISE EXCEPTION 'Membre introuvable ou propriétaire'; END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.remove_organization_member(
  p_organization_id uuid,
  p_user_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM 1 FROM public.organizations WHERE id = p_organization_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Organisation introuvable'; END IF;
  IF NOT public.sika_is_org_member(p_organization_id, ARRAY['owner']) THEN
    RAISE EXCEPTION 'Seul le propriétaire peut retirer des membres'
      USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.organization_members
  WHERE organization_id = p_organization_id
    AND user_id = p_user_id
    AND member_role <> 'owner';
  IF NOT FOUND THEN RAISE EXCEPTION 'Membre introuvable ou propriétaire'; END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_organization_invitation(p_invitation_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_organization_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentification requise' USING ERRCODE = '42501';
  END IF;
  SELECT organization_id INTO v_organization_id
  FROM public.organization_invitations
  WHERE id = p_invitation_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invitation introuvable'; END IF;
  PERFORM 1 FROM public.organizations WHERE id = v_organization_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Organisation introuvable'; END IF;
  UPDATE public.organization_invitations i
  SET status = 'revoked'
  WHERE i.id = p_invitation_id
    AND i.status = 'pending'
    AND public.sika_is_org_member(i.organization_id, ARRAY['owner']);
  IF NOT FOUND THEN RAISE EXCEPTION 'Invitation introuvable ou accès refusé'; END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_pending_organization_invitations(p_organization_id uuid)
RETURNS TABLE(id uuid, email text, member_role text, created_at timestamptz, expires_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.sika_is_org_member(p_organization_id, ARRAY['owner']) THEN
    RAISE EXCEPTION 'Seul le propriétaire peut consulter les invitations'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT i.id, i.email, i.member_role, i.created_at, i.expires_at
  FROM public.organization_invitations i
  WHERE i.organization_id = p_organization_id
    AND i.status = 'pending'
    AND i.expires_at > now()
  ORDER BY i.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.create_organization_invitation(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_organization_member_directory(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_organization_invitation_email(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_organization_invitation_details(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.accept_organization_invitation(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.update_organization_member_role(uuid, uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.remove_organization_member(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.revoke_organization_invitation(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_pending_organization_invitations(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_organization_invitation(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_organization_member_directory(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_organization_invitation_email(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_organization_invitation_details(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.accept_organization_invitation(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_organization_member_role(uuid, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.remove_organization_member(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_organization_invitation(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_pending_organization_invitations(uuid) TO authenticated;

COMMIT;
