-- =====================================================================
-- SIKA ADS : Migration 005 - Assistant brief et paiement Gombo
-- À exécuter après 001_marketplace_migration.sql.
-- =====================================================================

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.briefs') IS NULL
     OR to_regclass('public.platform_settings') IS NULL THEN
    RAISE EXCEPTION 'Exécuter 001_marketplace_migration.sql avant cette migration.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'briefs'
      AND column_name = 'content_requirements'
  ) THEN
    RAISE EXCEPTION 'La migration 005 semble déjà appliquée.';
  END IF;
END $$;

ALTER TABLE public.briefs
  ADD COLUMN content_requirements jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(content_requirements) = 'object'),
  ADD COLUMN internal_payment_reference text;

CREATE UNIQUE INDEX briefs_payment_reference_uidx
  ON public.briefs (payment_reference)
  WHERE payment_reference IS NOT NULL AND internal_payment_reference IS NOT NULL;
CREATE UNIQUE INDEX briefs_internal_payment_reference_uidx
  ON public.briefs (internal_payment_reference)
  WHERE internal_payment_reference IS NOT NULL;

CREATE OR REPLACE FUNCTION public.quote_brief_total(
  p_creator_fee numeric,
  p_max_creators integer
)
RETURNS numeric
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_commission_pct numeric;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentification requise' USING ERRCODE = '42501';
  END IF;
  IF p_creator_fee IS NULL OR p_creator_fee <= 0
     OR p_max_creators IS NULL OR p_max_creators <= 0 THEN
    RAISE EXCEPTION 'Tarif et nombre de créateurs doivent être positifs';
  END IF;

  v_commission_pct := coalesce(public.sika_setting('platform_commission_pct'), 10);
  RETURN round(p_creator_fee * p_max_creators * (1 + v_commission_pct / 100), 0);
END;
$$;

REVOKE ALL ON FUNCTION public.quote_brief_total(numeric, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.quote_brief_total(numeric, integer)
  TO authenticated;

COMMIT;
