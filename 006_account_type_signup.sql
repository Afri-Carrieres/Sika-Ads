-- SIKA ADS: one primary marketplace account type per user.
-- Apply after 001_marketplace_migration.sql, 003_organization_review.sql,
-- and 004_creator_profile_review.sql.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.users') IS NULL
     OR to_regclass('public.user_roles') IS NULL
     OR to_regclass('public.organization_members') IS NULL THEN
    RAISE EXCEPTION 'Apply marketplace migrations 001 and 003 before migration 006.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'user_roles'
      AND column_name = 'creator_reviewed_at'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'organizations'
      AND column_name = 'verification_status'
  ) THEN
    RAISE EXCEPTION 'Apply organization review 003 and creator review 004 before migration 006.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'users'
      AND column_name = 'account_type'
  ) THEN
    RAISE EXCEPTION 'Migration 006 appears to have already been applied.';
  END IF;
END $$;

ALTER TABLE public.users
  ADD COLUMN account_type text
    CHECK (account_type IN ('diffuser', 'creator', 'organization'));

-- Resolve existing accounts only where the current data unambiguously
-- identifies one profile. Ambiguous accounts choose at their next login.
UPDATE public.users u
SET account_type = 'organization'
WHERE EXISTS (
  SELECT 1 FROM public.organization_members m WHERE m.user_id = u.id
)
AND NOT EXISTS (
  SELECT 1 FROM public.user_roles r WHERE r.user_id = u.id
);

UPDATE public.users u
SET account_type = (
  SELECT min(r.role)
  FROM public.user_roles r
  WHERE r.user_id = u.id
)
WHERE account_type IS NULL
  AND (SELECT count(DISTINCT r.role) FROM public.user_roles r WHERE r.user_id = u.id) = 1
  AND NOT EXISTS (
    SELECT 1 FROM public.organization_members m WHERE m.user_id = u.id
  );

UPDATE public.users u
SET account_type = 'diffuser'
WHERE account_type IS NULL
  AND u.role = 'AMBASSADOR'
  AND NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM public.organization_members m WHERE m.user_id = u.id);

CREATE TABLE public.account_type_change_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id),
  previous_type text,
  new_type text NOT NULL CHECK (new_type IN ('diffuser', 'creator', 'organization')),
  changed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.account_type_change_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY account_type_change_log_staff_read
  ON public.account_type_change_log FOR SELECT TO authenticated
  USING (public.sika_is_staff());

CREATE OR REPLACE FUNCTION public.sika_account_type_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.account_type IS DISTINCT FROM OLD.account_type
     AND current_user NOT IN ('postgres', 'supabase_admin')
     AND NOT (public.sika_is_backend() OR public.sika_is_staff()) THEN
    RAISE EXCEPTION 'Le type de compte ne peut être modifié que par le flux sécurisé de changement'
      USING ERRCODE = '42501';
  END IF;
  IF NEW.account_type IS DISTINCT FROM OLD.account_type
     AND EXISTS (
       SELECT 1 FROM public.user_roles r
       WHERE r.user_id = NEW.id
         AND r.status = 'active'
         AND r.role <> NEW.account_type
     ) THEN
    RAISE EXCEPTION 'Désactivez les autres profils avant de changer le type de compte'
      USING ERRCODE = '23505';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER users_account_type_guard
  BEFORE UPDATE OF account_type ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.sika_account_type_guard();

CREATE OR REPLACE FUNCTION public.sika_user_role_type_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_account_type text;
BEGIN
  IF current_user NOT IN ('postgres', 'supabase_admin')
     AND NOT (public.sika_is_backend() OR public.sika_is_staff()) THEN
    IF NEW.user_id <> auth.uid() THEN
      RAISE EXCEPTION 'Un utilisateur ne peut modifier que son propre profil métier'
        USING ERRCODE = '42501';
    END IF;

    SELECT account_type INTO v_account_type
    FROM public.users WHERE id = NEW.user_id;
    IF v_account_type IS DISTINCT FROM NEW.role THEN
      RAISE EXCEPTION 'Ce rôle ne correspond pas au type de compte sélectionné'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.status = 'active' AND EXISTS (
      SELECT 1 FROM public.user_roles r
      WHERE r.user_id = NEW.user_id
        AND r.role <> NEW.role
        AND r.status = 'active'
    ) THEN
      RAISE EXCEPTION 'Les profils Diffuseur et Créateur ne peuvent pas être actifs simultanément'
        USING ERRCODE = '23505';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER user_roles_account_type_guard
  BEFORE INSERT OR UPDATE ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.sika_user_role_type_guard();

CREATE OR REPLACE FUNCTION public.sika_creator_role_review_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_trusted boolean := current_user IN ('postgres', 'supabase_admin');
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT (v_trusted OR public.sika_is_backend() OR public.sika_is_admin())
       AND (NEW.creator_review_reason IS NOT NULL
            OR NEW.creator_reviewed_by IS NOT NULL
            OR NEW.creator_reviewed_at IS NOT NULL) THEN
      RAISE EXCEPTION 'Les informations de revue ne peuvent pas être définies à la création'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.role = 'creator'
       AND NOT (v_trusted OR public.sika_is_backend() OR public.sika_is_admin())
       AND NEW.status IS DISTINCT FROM 'pending' THEN
      RAISE EXCEPTION 'Un profil créateur doit être soumis en attente de validation'
        USING ERRCODE = '42501';
    END IF;
  ELSIF NEW.role = 'creator'
        AND (NEW.status IS DISTINCT FROM OLD.status
             OR (NEW.creator_review_reason, NEW.creator_reviewed_by, NEW.creator_reviewed_at)
                IS DISTINCT FROM
                (OLD.creator_review_reason, OLD.creator_reviewed_by, OLD.creator_reviewed_at))
        AND NOT (v_trusted OR public.sika_is_backend() OR public.sika_is_admin()) THEN
    RAISE EXCEPTION 'La validation d''un profil créateur est réservée à un administrateur'
      USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'UPDATE'
     AND (NEW.creator_review_reason, NEW.creator_reviewed_by, NEW.creator_reviewed_at)
         IS DISTINCT FROM
         (OLD.creator_review_reason, OLD.creator_reviewed_by, OLD.creator_reviewed_at)
     AND NOT (v_trusted OR public.sika_is_backend() OR public.sika_is_admin()) THEN
    RAISE EXCEPTION 'La revue d''un profil créateur est réservée à un administrateur'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP POLICY IF EXISTS roles_self_insert ON public.user_roles;
CREATE POLICY roles_self_insert ON public.user_roles FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = auth.uid() AND u.account_type = role
    )
    AND ((role = 'diffuser' AND status = 'active')
      OR (role = 'creator' AND status = 'pending'))
  );

CREATE OR REPLACE FUNCTION public.sika_is_org_member(
  p_org uuid,
  p_roles text[] DEFAULT NULL
)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_members m
    JOIN public.users u ON u.id = m.user_id
    WHERE m.organization_id = p_org
      AND m.user_id = auth.uid()
      AND u.account_type = 'organization'
      AND (p_roles IS NULL OR m.member_role = ANY (p_roles))
  );
$$;

CREATE OR REPLACE FUNCTION public.sika_has_active_role(p_role text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles r
    JOIN public.users u ON u.id = r.user_id
    WHERE r.user_id = auth.uid()
      AND r.role = p_role
      AND r.status = 'active'
      AND u.account_type = p_role
  );
$$;

CREATE OR REPLACE FUNCTION public.create_organization(
  p_name text,
  p_sector text,
  p_city text,
  p_phone text,
  p_email text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentification requise' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.users
    WHERE id = auth.uid() AND account_type = 'organization'
  ) THEN
    RAISE EXCEPTION 'Seul un compte Organisation peut créer un espace entreprise'
      USING ERRCODE = '42501';
  END IF;
  IF coalesce(btrim(p_name), '') = '' THEN RAISE EXCEPTION 'Nom obligatoire'; END IF;
  IF coalesce(btrim(p_sector), '') = '' THEN RAISE EXCEPTION 'Secteur obligatoire'; END IF;
  IF coalesce(btrim(p_city), '') = '' THEN RAISE EXCEPTION 'Ville obligatoire'; END IF;
  IF coalesce(btrim(p_phone), '') = '' THEN RAISE EXCEPTION 'Téléphone professionnel obligatoire'; END IF;
  IF coalesce(btrim(p_email), '') = '' THEN RAISE EXCEPTION 'E-mail professionnel obligatoire'; END IF;

  INSERT INTO public.organizations
    (name, sector, city, phone, email, status, verification_status)
  VALUES
    (btrim(p_name), btrim(p_sector), btrim(p_city), nullif(btrim(p_phone), ''),
     nullif(lower(btrim(p_email)), ''), 'active', 'pending')
  RETURNING id INTO v_id;

  INSERT INTO public.organization_members (organization_id, user_id, member_role)
  VALUES (v_id, auth.uid(), 'owner');
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.assign_creator(p_brief_id uuid, p_creator_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  b public.briefs%ROWTYPE;
  v_id uuid;
BEGIN
  SELECT * INTO b FROM public.briefs WHERE id = p_brief_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Brief introuvable'; END IF;
  IF NOT (public.sika_is_backend() OR public.sika_is_staff()
          OR public.sika_is_org_member(b.organization_id, ARRAY['owner','manager'])) THEN
    RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501';
  END IF;
  IF b.status NOT IN ('open','in_progress') THEN
    RAISE EXCEPTION 'Brief non ouvert (statut : %)', b.status;
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.user_roles r
    JOIN public.users u ON u.id = r.user_id
    WHERE r.user_id = p_creator_id
      AND r.role = 'creator'
      AND r.status = 'active'
      AND u.account_type = 'creator'
  ) THEN
    RAISE EXCEPTION 'Ce compte n''est pas un créateur actif';
  END IF;

  INSERT INTO public.brief_assignments (brief_id, creator_id, fee)
  VALUES (b.id, p_creator_id, b.creator_fee)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

-- Provision the selected profile after email confirmation or OAuth. The
-- function is idempotent and only trusts a type from the allowed public set.
CREATE OR REPLACE FUNCTION public.complete_account_registration()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_account_type text;
  v_metadata jsonb;
  v_role_count integer;
  v_has_org boolean;
  v_organization_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentification requise' USING ERRCODE = '42501';
  END IF;

  SELECT raw_user_meta_data INTO v_metadata FROM auth.users WHERE id = v_user_id;
  SELECT account_type INTO v_account_type
  FROM public.users WHERE id = v_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Profil utilisateur introuvable'; END IF;

  SELECT count(DISTINCT role) INTO v_role_count
  FROM public.user_roles WHERE user_id = v_user_id;
  SELECT EXISTS (
    SELECT 1 FROM public.organization_members WHERE user_id = v_user_id
  ) INTO v_has_org;

  IF v_account_type IS NULL THEN
    v_account_type := v_metadata->>'account_type';
    IF v_account_type IS NULL OR v_account_type NOT IN ('diffuser', 'creator', 'organization') THEN
      RAISE EXCEPTION 'Choisissez un type de compte pour continuer';
    END IF;
    IF v_role_count > 0 OR v_has_org THEN
      RAISE EXCEPTION 'Ce compte existant doit d’abord choisir son espace';
    END IF;
    UPDATE public.users SET account_type = v_account_type WHERE id = v_user_id;
  END IF;

  IF v_account_type IN ('diffuser', 'creator') THEN
    IF EXISTS (
      SELECT 1 FROM public.user_roles
      WHERE user_id = v_user_id
        AND role <> v_account_type
        AND status <> 'suspended'
    ) THEN
      RAISE EXCEPTION 'Les données existantes nécessitent un choix de profil';
    END IF;

    INSERT INTO public.user_roles (user_id, role, status)
    VALUES (v_user_id, v_account_type,
      CASE WHEN v_account_type = 'creator' THEN 'pending' ELSE 'active' END)
    ON CONFLICT (user_id, role) DO NOTHING;
  ELSE
    IF EXISTS (
      SELECT 1 FROM public.user_roles
      WHERE user_id = v_user_id AND status <> 'suspended'
    ) THEN
      RAISE EXCEPTION 'Les données existantes nécessitent un choix de profil';
    END IF;

    IF NOT v_has_org
       AND coalesce(btrim(v_metadata->>'company_name'), '') <> ''
       AND coalesce(btrim(v_metadata->>'company_sector'), '') <> ''
       AND coalesce(btrim(v_metadata->>'company_city'), '') <> ''
       AND coalesce(btrim(v_metadata->>'company_phone'), '') <> ''
       AND coalesce(btrim(v_metadata->>'company_email'), '') <> '' THEN
      v_organization_id := public.create_organization(
        v_metadata->>'company_name',
        v_metadata->>'company_sector',
        v_metadata->>'company_city',
        v_metadata->>'company_phone',
        v_metadata->>'company_email'
      );
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'account_type', v_account_type,
    'organization_id', v_organization_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.choose_legacy_account_type(p_account_type text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_current_type text;
  v_role_count integer;
  v_has_org boolean;
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'Authentification requise' USING ERRCODE = '42501'; END IF;
  IF p_account_type IS NULL OR p_account_type NOT IN ('diffuser', 'creator', 'organization') THEN
    RAISE EXCEPTION 'Type de compte invalide';
  END IF;

  SELECT account_type INTO v_current_type
  FROM public.users WHERE id = v_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Profil utilisateur introuvable'; END IF;
  IF v_current_type IS NOT NULL THEN
    RAISE EXCEPTION 'Le type de compte est déjà défini';
  END IF;

  SELECT count(DISTINCT role) INTO v_role_count
  FROM public.user_roles WHERE user_id = v_user_id;
  SELECT EXISTS (
    SELECT 1 FROM public.organization_members WHERE user_id = v_user_id
  ) INTO v_has_org;

  IF v_role_count > 0 OR v_has_org THEN
    IF p_account_type = 'organization' AND NOT v_has_org THEN
      RAISE EXCEPTION 'Aucun espace organisation n’est associé à ce compte';
    ELSIF p_account_type IN ('creator', 'diffuser')
      AND NOT EXISTS (
        SELECT 1 FROM public.user_roles
        WHERE user_id = v_user_id AND role = p_account_type
      ) THEN
      RAISE EXCEPTION 'Ce profil n’est pas associé à ce compte';
    END IF;
  END IF;

  IF p_account_type <> 'organization'
     AND EXISTS (
       SELECT 1 FROM public.organization_members
       WHERE user_id = v_user_id AND member_role = 'owner'
     ) THEN
    RAISE EXCEPTION 'Transférez la propriété de votre organisation avant de choisir un profil personnel';
  END IF;

  UPDATE public.user_roles
  SET status = CASE WHEN role = p_account_type THEN status ELSE 'suspended' END
  WHERE user_id = v_user_id;
  UPDATE public.users SET account_type = p_account_type WHERE id = v_user_id;

  IF NOT v_has_org AND v_role_count = 0 AND p_account_type IN ('creator', 'diffuser') THEN
    INSERT INTO public.user_roles (user_id, role, status)
    VALUES (v_user_id, p_account_type,
      CASE WHEN p_account_type = 'creator' THEN 'pending' ELSE 'active' END);
  END IF;

  INSERT INTO public.account_type_change_log (user_id, previous_type, new_type)
  VALUES (v_user_id, NULL, p_account_type);
END;
$$;

CREATE OR REPLACE FUNCTION public.change_my_account_type(p_new_type text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_old_type text;
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'Authentification requise' USING ERRCODE = '42501'; END IF;
  IF p_new_type IS NULL OR p_new_type NOT IN ('diffuser', 'creator', 'organization') THEN
    RAISE EXCEPTION 'Type de compte invalide';
  END IF;

  SELECT account_type INTO v_old_type
  FROM public.users WHERE id = v_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Profil utilisateur introuvable'; END IF;
  IF v_old_type IS NULL THEN
    RAISE EXCEPTION 'Choisissez d’abord votre profil existant';
  END IF;
  IF v_old_type = p_new_type THEN RETURN; END IF;

  IF v_old_type = 'creator' AND EXISTS (
    SELECT 1 FROM public.brief_assignments
    WHERE creator_id = v_user_id
      AND status NOT IN ('declined', 'completed', 'cancelled')
  ) THEN
    RAISE EXCEPTION 'Terminez ou annulez vos missions créateur avant de changer de profil';
  END IF;

  IF v_old_type = 'organization' AND p_new_type <> 'organization'
     AND EXISTS (
       SELECT 1 FROM public.organization_members
       WHERE user_id = v_user_id AND member_role = 'owner'
     ) THEN
    RAISE EXCEPTION 'Transférez la propriété de votre organisation avant de changer de profil';
  END IF;

  UPDATE public.user_roles
  SET status = CASE
    WHEN role = p_new_type AND role = 'diffuser' THEN 'active'
    WHEN role = p_new_type AND role = 'creator' THEN 'pending'
    ELSE 'suspended'
  END
  WHERE user_id = v_user_id;
  UPDATE public.users SET account_type = p_new_type WHERE id = v_user_id;

  IF p_new_type IN ('creator', 'diffuser') THEN
    INSERT INTO public.user_roles (user_id, role, status)
    VALUES (v_user_id, p_new_type,
      CASE WHEN p_new_type = 'creator' THEN 'pending' ELSE 'active' END)
    ON CONFLICT (user_id, role) DO UPDATE
      SET status = CASE
        WHEN p_new_type = 'creator' AND public.user_roles.status = 'suspended' THEN 'pending'
        ELSE public.user_roles.status
      END;
  END IF;

  INSERT INTO public.account_type_change_log (user_id, previous_type, new_type)
  VALUES (v_user_id, v_old_type, p_new_type);
END;
$$;

-- Preserve the existing profile-creation behavior while persisting a
-- validated public account type selected during registration.
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  metadata jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  base_referral_code text := upper(regexp_replace(
    coalesce(metadata->>'referralCode', left(coalesce(metadata->>'full_name', 'AMB'), 3)),
    '[^A-Z0-9]', '', 'g'
  ));
  generated_referral_code text;
  selected_account_type text;
BEGIN
  IF length(base_referral_code) < 3 THEN base_referral_code := 'AMB'; END IF;
  generated_referral_code := left(base_referral_code, 3) || floor(random() * 9000 + 1000)::text;
  selected_account_type := CASE
    WHEN metadata->>'account_type' IN ('diffuser', 'creator', 'organization')
      THEN metadata->>'account_type'
    ELSE NULL
  END;

  BEGIN
    INSERT INTO public.users (
      id, name, email, "momoNumber", role, status, balance, "totalEarned",
      clicks, "referralCode", "referralCount", "referralEarnings", account_type
    ) VALUES (
      new.id,
      coalesce(metadata->>'full_name', split_part(new.email, '@', 1), 'Utilisateur'),
      new.email,
      coalesce(metadata->>'momoNumber', metadata->>'phone', ''),
      'AMBASSADOR', 'pending_verification', 0, 0, 0,
      generated_referral_code, 0, 0, selected_account_type
    )
    ON CONFLICT (id) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    INSERT INTO public.users (
      id, name, email, "momoNumber", role, status, balance, "totalEarned",
      clicks, "referralCode", "referralCount", "referralEarnings", account_type
    ) VALUES (
      new.id,
      coalesce(metadata->>'full_name', split_part(new.email, '@', 1), 'Utilisateur'),
      new.email,
      coalesce(metadata->>'momoNumber', metadata->>'phone', ''),
      'AMBASSADOR', 'active', 0, 0, 0,
      generated_referral_code, 0, 0, selected_account_type
    )
    ON CONFLICT (id) DO NOTHING;
  END;
  RETURN new;
END;
$$;

REVOKE ALL ON FUNCTION public.complete_account_registration() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.choose_legacy_account_type(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.change_my_account_type(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_account_registration() TO authenticated;
GRANT EXECUTE ON FUNCTION public.choose_legacy_account_type(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.change_my_account_type(text) TO authenticated;

COMMIT;
