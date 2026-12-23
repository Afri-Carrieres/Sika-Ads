-- =====================================================================
-- SIKA ADS : Migration 003 - Revue administrative des organisations
-- À exécuter après 001_marketplace_migration.sql.
-- Les organisations sont opérationnelles à la création ; la revue admin
-- est distincte et n'empêche pas les paiements tant qu'elle est en attente.
-- =====================================================================

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.organizations') IS NULL
     OR to_regclass('public.organization_members') IS NULL
     OR to_regclass('public.briefs') IS NULL THEN
    RAISE EXCEPTION 'Exécuter 001_marketplace_migration.sql avant cette migration.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'organizations'
      AND column_name = 'verification_status'
  ) THEN
    RAISE EXCEPTION 'La migration 003 semble déjà appliquée.';
  END IF;
END $$;

ALTER TABLE public.organizations
  ADD COLUMN sector text,
  ADD COLUMN city text,
  ADD COLUMN verification_status text NOT NULL DEFAULT 'pending'
    CHECK (verification_status IN ('pending', 'approved', 'rejected')),
  ADD COLUMN review_reason text,
  ADD COLUMN reviewed_by uuid REFERENCES public.users(id),
  ADD COLUMN reviewed_at timestamptz;

-- Avec le parcours retenu, les organisations précédemment en attente
-- deviennent opérationnelles ; leur revue administrative reste à faire.
UPDATE public.organizations
SET status = 'active'
WHERE status = 'pending';

CREATE OR REPLACE FUNCTION public.sika_org_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF (NEW.status IS DISTINCT FROM OLD.status
      OR NEW.legacy_key IS DISTINCT FROM OLD.legacy_key)
     AND NOT (public.sika_is_backend() OR public.sika_is_staff()) THEN
    RAISE EXCEPTION 'Modification du statut réservée à l''équipe Sika Ads'
      USING ERRCODE = '42501';
  END IF;

  IF (NEW.verification_status, NEW.review_reason, NEW.reviewed_by, NEW.reviewed_at)
       IS DISTINCT FROM
     (OLD.verification_status, OLD.review_reason, OLD.reviewed_by, OLD.reviewed_at)
     AND NOT (public.sika_is_backend() OR public.sika_is_admin()) THEN
    RAISE EXCEPTION 'La revue d''une organisation est réservée à un administrateur'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP FUNCTION public.create_organization(text, text, text);

CREATE FUNCTION public.create_organization(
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
  IF coalesce(btrim(p_name), '') = '' THEN RAISE EXCEPTION 'Nom obligatoire'; END IF;
  IF coalesce(btrim(p_sector), '') = '' THEN RAISE EXCEPTION 'Secteur obligatoire'; END IF;
  IF coalesce(btrim(p_city), '') = '' THEN RAISE EXCEPTION 'Ville obligatoire'; END IF;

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

CREATE OR REPLACE FUNCTION public.review_organization(
  p_organization_id uuid,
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
  IF p_decision NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Décision invalide';
  END IF;
  IF p_decision = 'rejected' AND coalesce(btrim(p_reason), '') = '' THEN
    RAISE EXCEPTION 'Un motif est obligatoire pour rejeter une organisation';
  END IF;

  SELECT verification_status INTO v_status
  FROM public.organizations
  WHERE id = p_organization_id
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Organisation introuvable'; END IF;
  IF v_status <> 'pending' THEN
    RAISE EXCEPTION 'Organisation déjà examinée (statut : %)', v_status;
  END IF;

  UPDATE public.organizations
  SET verification_status = p_decision,
      review_reason = CASE WHEN p_decision = 'rejected' THEN btrim(p_reason) ELSE NULL END,
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      status = CASE WHEN p_decision = 'rejected' THEN 'suspended' ELSE status END
  WHERE id = p_organization_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.sika_organization_is_active(p_organization_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.organizations
    WHERE id = p_organization_id AND status = 'active'
  );
$$;

DROP POLICY IF EXISTS briefs_insert ON public.briefs;
CREATE POLICY briefs_insert ON public.briefs FOR INSERT TO authenticated
  WITH CHECK (
    public.sika_is_org_member(organization_id, ARRAY['owner','manager'])
    AND public.sika_organization_is_active(organization_id)
    AND created_by = auth.uid()
    AND status IN ('draft','pending_payment')
  );

CREATE OR REPLACE FUNCTION public.sika_campaign_org_active_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org_status text;
  v_payment_activated boolean;
BEGIN
  v_payment_activated :=
    NEW."paymentConfirmed" IS TRUE
    AND (TG_OP = 'INSERT' OR OLD."paymentConfirmed" IS DISTINCT FROM TRUE);

  IF NEW.organization_id IS NOT NULL
     AND (TG_OP = 'INSERT'
          OR OLD.organization_id IS DISTINCT FROM NEW.organization_id
          OR v_payment_activated) THEN
    SELECT status INTO v_org_status
    FROM public.organizations
    WHERE id = NEW.organization_id;

    IF v_org_status IS DISTINCT FROM 'active' THEN
      RAISE EXCEPTION 'Organisation inactive ou suspendue : création/financement de campagne refusé';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS campaigns_org_active_guard ON public.campaigns;
CREATE TRIGGER campaigns_org_active_guard
  BEFORE INSERT OR UPDATE OF organization_id, "paymentConfirmed"
  ON public.campaigns
  FOR EACH ROW EXECUTE FUNCTION public.sika_campaign_org_active_guard();

REVOKE ALL ON FUNCTION public.create_organization(text, text, text, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_organization(text, text, text, text, text)
  TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.review_organization(uuid, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_organization(uuid, text, text)
  TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.sika_organization_is_active(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sika_organization_is_active(uuid)
  TO authenticated;

COMMIT;
