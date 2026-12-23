-- =====================================================================
-- SIKA ADS : Migration 004 - Validation administrative des profils créateur
-- À exécuter après 001_marketplace_migration.sql.
-- =====================================================================

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.user_roles') IS NULL
     OR to_regclass('public.users') IS NULL THEN
    RAISE EXCEPTION 'Exécuter 001_marketplace_migration.sql avant cette migration.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'user_roles'
      AND column_name = 'creator_reviewed_at'
  ) THEN
    RAISE EXCEPTION 'La migration 004 semble déjà appliquée.';
  END IF;
END $$;

ALTER TABLE public.user_roles
  ADD COLUMN creator_review_reason text,
  ADD COLUMN creator_reviewed_by uuid REFERENCES public.users(id),
  ADD COLUMN creator_reviewed_at timestamptz;

CREATE OR REPLACE FUNCTION public.sika_creator_role_review_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT (public.sika_is_backend() OR public.sika_is_admin())
       AND (NEW.creator_review_reason IS NOT NULL
            OR NEW.creator_reviewed_by IS NOT NULL
            OR NEW.creator_reviewed_at IS NOT NULL) THEN
      RAISE EXCEPTION 'Les informations de revue ne peuvent pas être définies à la création'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.role = 'creator'
       AND NOT (public.sika_is_backend() OR public.sika_is_admin())
       AND NEW.status IS DISTINCT FROM 'pending' THEN
      RAISE EXCEPTION 'Un profil créateur doit être soumis en attente de validation'
        USING ERRCODE = '42501';
    END IF;
  ELSIF NEW.role = 'creator'
        AND (NEW.status IS DISTINCT FROM OLD.status
             OR (NEW.creator_review_reason, NEW.creator_reviewed_by, NEW.creator_reviewed_at)
                IS DISTINCT FROM
                (OLD.creator_review_reason, OLD.creator_reviewed_by, OLD.creator_reviewed_at))
        AND NOT (public.sika_is_backend() OR public.sika_is_admin()) THEN
    RAISE EXCEPTION 'La validation d''un profil créateur est réservée à un administrateur'
      USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'UPDATE'
     AND (NEW.creator_review_reason, NEW.creator_reviewed_by, NEW.creator_reviewed_at)
         IS DISTINCT FROM
         (OLD.creator_review_reason, OLD.creator_reviewed_by, OLD.creator_reviewed_at)
     AND NOT (public.sika_is_backend() OR public.sika_is_admin()) THEN
    RAISE EXCEPTION 'La revue d''un profil créateur est réservée à un administrateur'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS user_roles_creator_review_guard ON public.user_roles;
CREATE TRIGGER user_roles_creator_review_guard
  BEFORE INSERT OR UPDATE ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.sika_creator_role_review_guard();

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

  UPDATE public.user_roles
  SET status = CASE WHEN p_decision = 'approved' THEN 'active' ELSE 'suspended' END,
      creator_review_reason = CASE WHEN p_decision = 'rejected' THEN btrim(p_reason) ELSE NULL END,
      creator_reviewed_by = auth.uid(),
      creator_reviewed_at = now()
  WHERE user_id = p_creator_id AND role = 'creator';
END;
$$;

REVOKE ALL ON FUNCTION public.review_creator_profile(uuid, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_creator_profile(uuid, text, text)
  TO authenticated;

COMMIT;
