-- Creator onboarding details and manual social-profile review.
-- Apply after 006_account_type_signup.sql.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.users') IS NULL
     OR to_regclass('public.user_roles') IS NULL
     OR to_regprocedure('public.complete_account_registration()') IS NULL
     OR to_regprocedure('public.review_creator_profile(uuid,text,text)') IS NULL THEN
    RAISE EXCEPTION 'Apply migrations 001, 004, and 006 before migration 007.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name IN ('creator_profiles', 'creator_social_profiles')
  ) THEN
    RAISE EXCEPTION 'Migration 007 appears to have already been applied.';
  END IF;
END $$;

CREATE TABLE public.creator_profiles (
  user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  country text NOT NULL CHECK (length(btrim(country)) > 0),
  phone text NOT NULL CHECK (length(btrim(phone)) > 0),
  average_views_per_post_30d integer NOT NULL CHECK (average_views_per_post_30d >= 0),
  adult_confirmed_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.creator_social_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.creator_profiles(user_id) ON DELETE CASCADE,
  platform text NOT NULL CHECK (platform IN ('instagram', 'tiktok', 'youtube', 'facebook', 'x', 'other')),
  identifier text NOT NULL CHECK (length(btrim(identifier)) BETWEEN 2 AND 2048),
  verification_status text NOT NULL DEFAULT 'pending'
    CHECK (verification_status IN ('pending', 'verified', 'rejected')),
  verification_reason text,
  verified_by uuid REFERENCES public.users(id),
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, platform),
  CHECK (
    (verification_status = 'verified' AND verified_by IS NOT NULL AND verified_at IS NOT NULL)
    OR verification_status <> 'verified'
  )
);

ALTER TABLE public.creator_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_social_profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY creator_profiles_read
  ON public.creator_profiles FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.sika_is_staff());
CREATE POLICY creator_social_profiles_read
  ON public.creator_social_profiles FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.sika_is_staff());

GRANT SELECT ON public.creator_profiles, public.creator_social_profiles TO authenticated;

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
  v_social_profiles jsonb;
  v_social_profile jsonb;
  v_views numeric;
  v_country text;
  v_phone text;
  v_identifier text;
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

    IF v_account_type = 'creator' AND NOT EXISTS (
      SELECT 1 FROM public.creator_profiles WHERE user_id = v_user_id
    ) THEN
      v_country := btrim(coalesce(v_metadata->>'creator_country', ''));
      v_phone := btrim(coalesce(v_metadata->>'creator_phone', ''));
      v_social_profiles := v_metadata->'creator_social_profiles';

      IF v_country = '' OR v_phone = '' THEN
        RAISE EXCEPTION 'Le pays et le téléphone du créateur sont obligatoires';
      END IF;
      IF coalesce(v_metadata->>'creator_adult_confirmed', 'false') <> 'true' THEN
        RAISE EXCEPTION 'La confirmation de majorité est obligatoire';
      END IF;
      IF coalesce(v_metadata->>'creator_average_views_per_post_30d', '') !~ '^[0-9]{1,10}$' THEN
        RAISE EXCEPTION 'Le nombre moyen de vues doit être un entier positif';
      END IF;
      v_views := (v_metadata->>'creator_average_views_per_post_30d')::numeric;
      IF v_views > 2147483647 THEN
        RAISE EXCEPTION 'Le nombre moyen de vues est trop élevé';
      END IF;
      IF jsonb_typeof(v_social_profiles) IS DISTINCT FROM 'array' THEN
        RAISE EXCEPTION 'Ajoutez au moins un profil de réseau social';
      END IF;
      IF jsonb_array_length(v_social_profiles) < 1
         OR jsonb_array_length(v_social_profiles) > 6 THEN
        RAISE EXCEPTION 'Ajoutez entre un et six profils de réseaux sociaux';
      END IF;

      FOR v_social_profile IN SELECT value FROM jsonb_array_elements(v_social_profiles)
      LOOP
        v_identifier := btrim(coalesce(v_social_profile->>'identifier', ''));
        IF coalesce(v_social_profile->>'platform', '') NOT IN
             ('instagram', 'tiktok', 'youtube', 'facebook', 'x', 'other') THEN
          RAISE EXCEPTION 'Une plateforme de publication est invalide';
        END IF;
        IF length(v_identifier) < 2 OR length(v_identifier) > 2048 THEN
          RAISE EXCEPTION 'Le @ ou le lien du profil social est obligatoire';
        END IF;
        IF left(v_identifier, 1) <> '@' AND v_identifier !~* '^https://' THEN
          RAISE EXCEPTION 'Saisissez un @ ou un lien de profil HTTPS';
        END IF;
      END LOOP;

      IF (
        SELECT count(DISTINCT profile->>'platform')
        FROM jsonb_array_elements(v_social_profiles) AS profiles(profile)
      ) <> jsonb_array_length(v_social_profiles) THEN
        RAISE EXCEPTION 'Une seule adresse de profil peut être ajoutée par plateforme';
      END IF;

      INSERT INTO public.creator_profiles (
        user_id, country, phone, average_views_per_post_30d, adult_confirmed_at
      ) VALUES (
        v_user_id,
        v_country,
        v_phone,
        v_views::integer,
        now()
      );

      INSERT INTO public.creator_social_profiles (user_id, platform, identifier)
      SELECT
        v_user_id,
        profile->>'platform',
        btrim(profile->>'identifier')
      FROM jsonb_array_elements(v_social_profiles) AS profiles(profile);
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

CREATE OR REPLACE FUNCTION public.review_creator_profile(
  p_creator_id uuid,
  p_decision text,
  p_reason text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_status text;
BEGIN
  IF NOT public.sika_is_admin() THEN
    RAISE EXCEPTION 'Accès réservé à un administrateur' USING ERRCODE = '42501';
  END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Décision invalide';
  END IF;
  IF p_decision = 'rejected' AND coalesce(btrim(p_reason), '') = '' THEN
    RAISE EXCEPTION 'Un motif est obligatoire pour refuser une demande créateur';
  END IF;

  SELECT status INTO v_status
  FROM public.user_roles
  WHERE user_id = p_creator_id AND role = 'creator'
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Profil créateur introuvable'; END IF;
  IF v_status <> 'pending' THEN
    RAISE EXCEPTION 'Profil créateur déjà examiné (statut : %)', v_status;
  END IF;
  IF p_decision = 'approved' AND (
    NOT EXISTS (SELECT 1 FROM public.creator_profiles WHERE user_id = p_creator_id)
    OR NOT EXISTS (SELECT 1 FROM public.creator_social_profiles WHERE user_id = p_creator_id)
  ) THEN
    RAISE EXCEPTION 'Un profil créateur avec au moins un profil social doit être renseigné avant approbation';
  END IF;

  UPDATE public.user_roles
  SET status = CASE WHEN p_decision = 'approved' THEN 'active' ELSE 'suspended' END,
      creator_review_reason = CASE WHEN p_decision = 'rejected' THEN btrim(p_reason) ELSE NULL END,
      creator_reviewed_by = auth.uid(),
      creator_reviewed_at = now()
  WHERE user_id = p_creator_id AND role = 'creator';

  UPDATE public.creator_social_profiles
  SET verification_status = CASE WHEN p_decision = 'approved' THEN 'verified' ELSE 'rejected' END,
      verification_reason = CASE WHEN p_decision = 'rejected' THEN btrim(p_reason) ELSE NULL END,
      verified_by = CASE WHEN p_decision = 'approved' THEN auth.uid() ELSE NULL END,
      verified_at = CASE WHEN p_decision = 'approved' THEN now() ELSE NULL END
  WHERE user_id = p_creator_id;
END;
$$;

REVOKE ALL ON FUNCTION public.complete_account_registration() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_account_registration() TO authenticated;
REVOKE ALL ON FUNCTION public.review_creator_profile(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_creator_profile(uuid, text, text) TO authenticated;

COMMIT;
