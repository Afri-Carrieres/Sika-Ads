-- =====================================================================
-- SIKA ADS : Migration 002 - Durcissement OPTIONNEL
-- À appliquer APRÈS 001 et APRÈS avoir adapté l'application :
-- ces règles peuvent refuser des écritures faites par l'ancien code.
-- Chaque bloc est indépendant : exécute-les un par un.
-- =====================================================================

-- ---------------------------------------------------------------------
-- A. Colonnes sensibles de users protégées (role, status, solde, gains)
--    Un utilisateur ne peut plus modifier ces colonnes via l'API.
--    Les fonctions de 001 passent par le drapeau 'sika.bypass_guard'.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sika_users_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF coalesce(current_setting('sika.bypass_guard', true), '0') = '1' THEN RETURN NEW; END IF;
  IF public.sika_is_backend() OR public.sika_is_staff() THEN RETURN NEW; END IF;
  IF (NEW.role, NEW.status, NEW.balance, NEW."totalEarned", NEW."referralEarnings", NEW."referralCount")
     IS DISTINCT FROM
     (OLD.role, OLD.status, OLD.balance, OLD."totalEarned", OLD."referralEarnings", OLD."referralCount") THEN
    RAISE EXCEPTION 'Colonnes protégées : modification réservée au serveur' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS users_sensitive_guard ON public.users;
CREATE TRIGGER users_sensitive_guard BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.sika_users_guard();

-- ---------------------------------------------------------------------
-- B. Règles d'activation et de verrouillage des campagnes
--    - activation : contenu modéré + campagne modérée + URL autorisée + licence valide
--    - une fois active : légende, URL, contenu, titre, description figés (sauf équipe Sika Ads)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sika_campaign_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_asset public.creative_assets%ROWTYPE;
BEGIN
  IF NEW.status = 'active' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'active') THEN
    IF NEW.creative_asset_id IS NULL THEN RAISE EXCEPTION 'Contenu obligatoire pour activer la campagne'; END IF;
    SELECT * INTO v_asset FROM public.creative_assets WHERE id = NEW.creative_asset_id;
    IF v_asset.moderation_status <> 'approved' THEN RAISE EXCEPTION 'Contenu non approuvé par la modération'; END IF;
    IF NOT v_asset.diffusion_allowed THEN RAISE EXCEPTION 'Diffusion payante non autorisée pour ce contenu'; END IF;
    IF v_asset.license_expires_at IS NOT NULL AND v_asset.license_expires_at <= now() THEN
      RAISE EXCEPTION 'Licence du contenu expirée';
    END IF;
    IF NEW.moderation_status <> 'approved' THEN RAISE EXCEPTION 'Campagne (légende / lien) non approuvée'; END IF;
    IF NEW."targetUrl" IS NOT NULL AND NOT public.sika_is_url_allowed(NEW."targetUrl") THEN
      RAISE EXCEPTION 'URL cible invalide ou bloquée';
    END IF;
    NEW.locked_at := coalesce(NEW.locked_at, now());
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.locked_at IS NOT NULL
     AND NOT (public.sika_is_backend() OR public.sika_is_staff()) THEN
    IF (NEW.caption, NEW."targetUrl", NEW.creative_asset_id, NEW.title, NEW.description)
       IS DISTINCT FROM
       (OLD.caption, OLD."targetUrl", OLD.creative_asset_id, OLD.title, OLD.description) THEN
      RAISE EXCEPTION 'Campagne verrouillée : dupliquer la campagne pour modifier légende, lien ou contenu';
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS campaigns_activation_guard ON public.campaigns;
CREATE TRIGGER campaigns_activation_guard BEFORE INSERT OR UPDATE ON public.campaigns
  FOR EACH ROW EXECUTE FUNCTION public.sika_campaign_guard();

-- Contenu obligatoire sur toute campagne (vérifie d'abord qu'il n'y a plus de NULL)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.campaigns WHERE creative_asset_id IS NULL) THEN
    RAISE NOTICE 'Des campagnes sans creative_asset_id existent : NOT NULL non appliqué.';
  ELSE
    ALTER TABLE public.campaigns ALTER COLUMN creative_asset_id SET NOT NULL;
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- C. Valider les contraintes posées en NOT VALID dans 001
--    (échoue s'il existe déjà des soldes négatifs : à corriger avant)
-- ---------------------------------------------------------------------
-- ALTER TABLE public.users     VALIDATE CONSTRAINT users_balance_nonneg;
-- ALTER TABLE public.campaigns VALIDATE CONSTRAINT campaigns_remaining_nonneg;

-- ---------------------------------------------------------------------
-- D. Corrections de l'ancien schéma relevées à l'analyse
-- ---------------------------------------------------------------------
-- D.1 users."dailyCount" : uuid avec clé étrangère vers users (probable erreur).
--     Supprimé seulement si aucune ligne ne l'utilise.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'dailyCount') THEN
    IF EXISTS (SELECT 1 FROM public.users WHERE "dailyCount" IS NOT NULL) THEN
      RAISE NOTICE 'users.dailyCount contient des valeurs : colonne conservée (vérifier son usage).';
    ELSE
      ALTER TABLE public.users DROP CONSTRAINT IF EXISTS "users_dailyCount_fkey";
      ALTER TABLE public.users DROP COLUMN "dailyCount";
    END IF;
  END IF;
END $$;

-- D.2 proof_prevalidation_tokens.campaign_id : uuid alors que campaigns.id est text
DO $$
BEGIN
  IF (SELECT data_type FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'proof_prevalidation_tokens'
         AND column_name = 'campaign_id') = 'uuid' THEN
    ALTER TABLE public.proof_prevalidation_tokens ALTER COLUMN campaign_id TYPE text USING campaign_id::text;
    ALTER TABLE public.proof_prevalidation_tokens
      ADD CONSTRAINT proof_prevalidation_tokens_campaign_fkey
      FOREIGN KEY (campaign_id) REFERENCES public.campaigns(id) NOT VALID;
  END IF;
END $$;
