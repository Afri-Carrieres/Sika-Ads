-- =====================================================================
-- SIKA ADS : Retour arrière des migrations 001 (et 002)
-- ATTENTION : supprime les organisations, briefs, livraisons, contenus et le GRAND LIVRE.
-- À n'utiliser que si ces tables ne contiennent encore aucune donnée réelle à conserver.
-- Ne restaure pas ce que 002-D a supprimé (users."dailyCount") ni le type de
-- proof_prevalidation_tokens.campaign_id : restaurer la sauvegarde si besoin.
-- users.balance / totalEarned et les colonnes d'origine ne sont jamais modifiés par ce script.
-- =====================================================================
BEGIN;

-- Fonctions (CASCADE retire aussi les triggers qui en dépendent, y compris ceux de 002)
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND (p.proname LIKE 'sika\_%' OR p.proname LIKE '\_sika\_%'
           OR p.proname IN ('create_organization','fund_brief','assign_creator','respond_to_assignment',
                            'submit_ugc','review_submission','submit_publication','review_publication',
                            'release_creator_final','fund_campaign','credit_diffuser_for_proof'))
  LOOP
    EXECUTE 'DROP FUNCTION ' || r.sig || ' CASCADE';
  END LOOP;
END $$;

DROP VIEW IF EXISTS public.v_ledger_user_balance_check;

-- Colonnes et contraintes ajoutées aux tables existantes
ALTER TABLE public.users     DROP CONSTRAINT IF EXISTS users_balance_nonneg;
ALTER TABLE public.campaigns DROP CONSTRAINT IF EXISTS campaigns_remaining_nonneg;
DROP INDEX IF EXISTS public.proofs_one_active_per_campaign_key;
DROP INDEX IF EXISTS public.proofs_user_status_idx;
DROP INDEX IF EXISTS public.proofs_campaign_idx;
DROP INDEX IF EXISTS public.proofs_image_hash_idx;
ALTER TABLE public.proofs
  DROP COLUMN IF EXISTS earned_amount, DROP COLUMN IF EXISTS earned_at, DROP COLUMN IF EXISTS ledger_group_id;
ALTER TABLE public.campaigns
  DROP COLUMN IF EXISTS organization_id,   DROP COLUMN IF EXISTS brief_id,
  DROP COLUMN IF EXISTS creative_asset_id, DROP COLUMN IF EXISTS caption,
  DROP COLUMN IF EXISTS short_code,        DROP COLUMN IF EXISTS moderation_status,
  DROP COLUMN IF EXISTS moderation_reason, DROP COLUMN IF EXISTS locked_at;

-- Nouvelles tables
DROP TABLE IF EXISTS public.ledger_entries        CASCADE;
DROP TABLE IF EXISTS public.creator_publications  CASCADE;
DROP TABLE IF EXISTS public.creative_assets       CASCADE;
DROP TABLE IF EXISTS public.ugc_submissions       CASCADE;
DROP TABLE IF EXISTS public.brief_assignments     CASCADE;
DROP TABLE IF EXISTS public.briefs                CASCADE;
DROP TABLE IF EXISTS public.user_roles            CASCADE;
DROP TABLE IF EXISTS public.organization_members  CASCADE;
DROP TABLE IF EXISTS public.organizations         CASCADE;
DROP TABLE IF EXISTS public.blocked_domains       CASCADE;
DROP TABLE IF EXISTS public.platform_settings     CASCADE;

COMMIT;
