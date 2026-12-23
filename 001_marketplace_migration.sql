-- =====================================================================
-- SIKA ADS : Migration 001 - Place de marché UGC
-- Organisations, briefs, créateurs, contenus validés, grand livre
--
-- * Migration ADDITIVE : aucune table/colonne existante n'est supprimée.
-- * À exécuter UNE SEULE FOIS (le script refuse de se relancer).
-- * Tout est dans une transaction : si une erreur survient, rien n'est appliqué.
-- * Lire le README_MIGRATION.md avant d'exécuter.
-- =====================================================================

BEGIN;

-- ---------------------------------------------------------------------
-- 0. PRÉ-VÉRIFICATIONS
-- ---------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.users') IS NULL
     OR to_regclass('public.campaigns') IS NULL
     OR to_regclass('public.proofs') IS NULL THEN
    RAISE EXCEPTION 'Tables users / campaigns / proofs introuvables : mauvais schéma ?';
  END IF;
  IF to_regclass('public.organizations') IS NOT NULL THEN
    RAISE EXCEPTION 'Migration 001 déjà appliquée (public.organizations existe).';
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- 1. TABLES DE CONFIGURATION
-- ---------------------------------------------------------------------
CREATE TABLE public.platform_settings (
  key         text PRIMARY KEY,
  value       numeric NOT NULL,
  description text
);

INSERT INTO public.platform_settings (key, value, description) VALUES
  ('creator_stage1_pct',      70, 'Part (%) du tarif créateur versée à la validation du contenu. Le reste est versé après publication + durée minimale en ligne.'),
  ('platform_commission_pct', 10, 'Commission (%) de la plateforme, ajoutée au tarif créateur facturé à l''organisation. VALEUR PAR DÉFAUT A CONFIRMER.');

CREATE TABLE public.blocked_domains (
  domain     text PRIMARY KEY,
  reason     text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT blocked_domains_lower CHECK (domain = lower(domain))
);

-- ---------------------------------------------------------------------
-- 2. ORGANISATIONS, MEMBRES, RÔLES
-- ---------------------------------------------------------------------
CREATE TABLE public.organizations (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL,
  phone      text,
  email      text,
  status     text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','suspended')),
  legacy_key text UNIQUE,          -- clé de dédoublonnage de la reprise des anciens annonceurs
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.organization_members (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id         uuid NOT NULL REFERENCES public.users(id),
  member_role     text NOT NULL DEFAULT 'manager' CHECK (member_role IN ('owner','manager','viewer')),
  created_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, user_id)
);
CREATE INDEX organization_members_user_idx ON public.organization_members (user_id);

-- Rôles cumulables. L'appartenance à une organisation passe par organization_members.
CREATE TABLE public.user_roles (
  user_id    uuid NOT NULL REFERENCES public.users(id),
  role       text NOT NULL CHECK (role IN ('creator','diffuser')),
  status     text NOT NULL DEFAULT 'active' CHECK (status IN ('pending','active','suspended')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, role)
);

-- ---------------------------------------------------------------------
-- 3. BRIEFS, AFFECTATIONS, LIVRAISONS, PUBLICATIONS CRÉATEUR
-- ---------------------------------------------------------------------
CREATE TABLE public.briefs (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id       uuid NOT NULL REFERENCES public.organizations(id),
  created_by            uuid NOT NULL REFERENCES public.users(id),
  title                 text NOT NULL,
  description           text NOT NULL,
  guidelines            text,
  creator_fee           numeric NOT NULL CHECK (creator_fee > 0),           -- FCFA par créateur
  max_creators          integer NOT NULL DEFAULT 1 CHECK (max_creators > 0),
  commission_pct        numeric NOT NULL DEFAULT 0 CHECK (commission_pct >= 0 AND commission_pct < 100),
  total_due             numeric GENERATED ALWAYS AS
                          (round(creator_fee * max_creators * (1 + commission_pct / 100), 0)) STORED,
  deadline              timestamptz,
  required_platforms    text[] NOT NULL DEFAULT '{}',
  min_posts             integer NOT NULL DEFAULT 1 CHECK (min_posts >= 0),
  min_days_online       integer NOT NULL DEFAULT 7 CHECK (min_days_online >= 0),
  included_revisions    integer NOT NULL DEFAULT 2 CHECK (included_revisions >= 0),
  allows_paid_diffusion boolean NOT NULL DEFAULT true,   -- diffusion payante par des tiers via Sika Ads
  license_duration_days integer CHECK (license_duration_days IS NULL OR license_duration_days > 0), -- NULL = illimitée
  license_terms         jsonb NOT NULL DEFAULT '{}'::jsonb,
  status                text NOT NULL DEFAULT 'draft'
                          CHECK (status IN ('draft','pending_payment','open','in_progress','completed','cancelled')),
  payment_reference     text,
  funded_at             timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX briefs_org_status_idx ON public.briefs (organization_id, status);

CREATE TABLE public.brief_assignments (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  brief_id           uuid NOT NULL REFERENCES public.briefs(id),
  creator_id         uuid NOT NULL REFERENCES public.users(id),
  status             text NOT NULL DEFAULT 'invited'
                       CHECK (status IN ('invited','accepted','declined','delivered','changes_requested',
                                         'approved','completed','cancelled','disputed')),
  fee                numeric NOT NULL CHECK (fee > 0),            -- copie du tarif au moment de l'affectation
  stage1_amount      numeric NOT NULL DEFAULT 0,
  stage1_released_at timestamptz,
  stage2_amount      numeric NOT NULL DEFAULT 0,
  stage2_released_at timestamptz,
  accepted_at        timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (brief_id, creator_id)
);
CREATE INDEX brief_assignments_creator_idx ON public.brief_assignments (creator_id);

CREATE TABLE public.ugc_submissions (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id  uuid NOT NULL REFERENCES public.brief_assignments(id),
  version        integer NOT NULL CHECK (version > 0),
  asset_ref      text NOT NULL,                                   -- chemin Storage
  asset_type     text NOT NULL CHECK (asset_type IN ('image','video')),
  caption        text,
  status         text NOT NULL DEFAULT 'submitted'
                   CHECK (status IN ('submitted','changes_requested','approved','rejected')),
  review_comment text,
  reviewed_by    uuid REFERENCES public.users(id),
  reviewed_at    timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (assignment_id, version)
);

CREATE TABLE public.creator_publications (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id    uuid NOT NULL REFERENCES public.brief_assignments(id),
  platform         text NOT NULL CHECK (platform IN ('whatsapp','instagram','facebook','tiktok','youtube','x','other')),
  url              text NOT NULL,
  proof_path       text NOT NULL,
  image_hash       text,
  published_at     timestamptz NOT NULL DEFAULT now(),
  verified_until   timestamptz NOT NULL,                          -- published_at + min_days_online
  status           text NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('pending','validated','rejected','removed_early')),
  rejection_reason text,
  reviewed_by      uuid REFERENCES public.users(id),
  reviewed_at      timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX creator_publications_assignment_idx ON public.creator_publications (assignment_id);
CREATE UNIQUE INDEX creator_publications_hash_key
  ON public.creator_publications (image_hash)
  WHERE image_hash IS NOT NULL AND status <> 'rejected';

-- ---------------------------------------------------------------------
-- 4. CONTENUS DIFFUSABLES (source unique pour les campagnes)
-- ---------------------------------------------------------------------
CREATE TABLE public.creative_assets (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id    uuid NOT NULL REFERENCES public.organizations(id),
  source             text NOT NULL CHECK (source IN ('brief','upload')),
  submission_id      uuid UNIQUE REFERENCES public.ugc_submissions(id),
  asset_ref          text NOT NULL,                               -- chemin Storage ou URL (reprise)
  asset_type         text NOT NULL CHECK (asset_type IN ('image','video')),
  rights_declared    boolean NOT NULL DEFAULT false,
  rights_declared_at timestamptz,
  rights_declared_by uuid REFERENCES public.users(id),
  diffusion_allowed  boolean NOT NULL DEFAULT true,
  license_expires_at timestamptz,
  moderation_status  text NOT NULL DEFAULT 'pending' CHECK (moderation_status IN ('pending','approved','rejected')),
  moderation_score   numeric CHECK (moderation_score IS NULL OR (moderation_score >= 0 AND moderation_score <= 1)),
  moderation_reason  text,
  legacy_campaign_id text UNIQUE,                                 -- origine : ancienne campagne
  created_by         uuid REFERENCES public.users(id),
  created_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT creative_assets_source_chk CHECK ((source = 'brief') = (submission_id IS NOT NULL)),
  CONSTRAINT creative_assets_rights_chk CHECK (source = 'brief' OR rights_declared)
);
CREATE INDEX creative_assets_org_idx ON public.creative_assets (organization_id);

-- ---------------------------------------------------------------------
-- 5. MODIFICATIONS DES TABLES EXISTANTES (ajouts uniquement)
-- ---------------------------------------------------------------------
ALTER TABLE public.campaigns
  ADD COLUMN organization_id   uuid REFERENCES public.organizations(id),
  ADD COLUMN brief_id          uuid REFERENCES public.briefs(id),
  ADD COLUMN creative_asset_id uuid REFERENCES public.creative_assets(id),
  ADD COLUMN caption           text,
  ADD COLUMN short_code        text,
  ADD COLUMN moderation_status text NOT NULL DEFAULT 'pending'
                               CHECK (moderation_status IN ('pending','approved','rejected')),
  ADD COLUMN moderation_reason text,
  ADD COLUMN locked_at         timestamptz;

CREATE INDEX campaigns_org_idx   ON public.campaigns (organization_id);
CREATE INDEX campaigns_brief_idx ON public.campaigns (brief_id);
CREATE INDEX campaigns_asset_idx ON public.campaigns (creative_asset_id);

ALTER TABLE public.proofs
  ADD COLUMN earned_amount   numeric NOT NULL DEFAULT 0 CHECK (earned_amount >= 0),
  ADD COLUMN earned_at       timestamptz,
  ADD COLUMN ledger_group_id uuid;

CREATE INDEX IF NOT EXISTS proofs_user_status_idx ON public.proofs ("userId", status);
CREATE INDEX IF NOT EXISTS proofs_campaign_idx    ON public.proofs ("campaignId");
CREATE INDEX IF NOT EXISTS proofs_image_hash_idx  ON public.proofs ("imageHash") WHERE "imageHash" IS NOT NULL;

-- Une preuve active par diffuseur et par campagne (une preuve rejetée peut être soumise à nouveau).
-- Créé seulement si les données existantes le permettent.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.proofs
    WHERE "campaignId" IS NOT NULL AND status <> 'rejected'
    GROUP BY "userId", "campaignId" HAVING count(*) > 1
  ) THEN
    RAISE NOTICE 'ATTENTION : doublons (userId, campaignId) dans proofs, index unique NON créé. Nettoyer puis créer proofs_one_active_per_campaign_key.';
  ELSE
    CREATE UNIQUE INDEX proofs_one_active_per_campaign_key
      ON public.proofs ("userId", "campaignId")
      WHERE "campaignId" IS NOT NULL AND status <> 'rejected';
  END IF;
END $$;

-- Garde-fous monétaires (NOT VALID : contrôlent les nouvelles écritures sans bloquer l'existant)
ALTER TABLE public.users     ADD CONSTRAINT users_balance_nonneg     CHECK (balance >= 0)            NOT VALID;
ALTER TABLE public.campaigns ADD CONSTRAINT campaigns_remaining_nonneg CHECK ("remainingBudget" >= 0) NOT VALID;

-- Liens courts : /c/<short_code>
UPDATE public.campaigns SET short_code = substr(md5(gen_random_uuid()::text), 1, 8) WHERE short_code IS NULL;
ALTER TABLE public.campaigns ALTER COLUMN short_code SET DEFAULT substr(md5(gen_random_uuid()::text), 1, 8);
ALTER TABLE public.campaigns ALTER COLUMN short_code SET NOT NULL;
CREATE UNIQUE INDEX campaigns_short_code_key ON public.campaigns (short_code);

-- ---------------------------------------------------------------------
-- 6. GRAND LIVRE (ajout seulement)
-- ---------------------------------------------------------------------
-- Compartiments : external (argent hors plateforme), brief_escrow, campaign_escrow,
-- user_balance, platform_revenue. Chaque opération est un groupe d'écritures dont la somme est 0.
CREATE TABLE public.ledger_entries (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  group_id     uuid NOT NULL,
  bucket       text NOT NULL CHECK (bucket IN ('external','brief_escrow','campaign_escrow','user_balance','platform_revenue')),
  amount       numeric NOT NULL CHECK (amount <> 0),
  entry_type   text NOT NULL,
  user_id      uuid REFERENCES public.users(id),
  brief_id     uuid REFERENCES public.briefs(id),
  campaign_id  text REFERENCES public.campaigns(id),
  reference_id text,
  note         text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ledger_owner_chk CHECK (
       (bucket = 'user_balance'    AND user_id IS NOT NULL)
    OR (bucket = 'brief_escrow'    AND brief_id IS NOT NULL)
    OR (bucket = 'campaign_escrow' AND campaign_id IS NOT NULL)
    OR  bucket IN ('external','platform_revenue')
  )
);
CREATE UNIQUE INDEX ledger_ref_bucket_key ON public.ledger_entries (reference_id, bucket) WHERE reference_id IS NOT NULL;
CREATE INDEX ledger_group_idx    ON public.ledger_entries (group_id);
CREATE INDEX ledger_user_idx     ON public.ledger_entries (user_id)     WHERE bucket = 'user_balance';
CREATE INDEX ledger_brief_idx    ON public.ledger_entries (brief_id)    WHERE brief_id IS NOT NULL;
CREATE INDEX ledger_campaign_idx ON public.ledger_entries (campaign_id) WHERE campaign_id IS NOT NULL;

CREATE FUNCTION public.sika_ledger_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'ledger_entries est en ajout seulement (corriger par une écriture inverse)';
END $$;
CREATE TRIGGER ledger_no_update BEFORE UPDATE OR DELETE ON public.ledger_entries
  FOR EACH ROW EXECUTE FUNCTION public.sika_ledger_immutable();

-- ---------------------------------------------------------------------
-- 7. FONCTIONS UTILITAIRES (accès / règles)
-- ---------------------------------------------------------------------
CREATE FUNCTION public.sika_set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END $$;

CREATE FUNCTION public.sika_is_staff() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.users u
                 WHERE u.id = auth.uid() AND u.status = 'active' AND u.role IN ('ADMIN','MODERATOR'));
$$;

CREATE FUNCTION public.sika_is_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.users u
                 WHERE u.id = auth.uid() AND u.status = 'active' AND u.role = 'ADMIN');
$$;

-- Appel venu du serveur (clé service_role) ou de l'éditeur SQL
CREATE FUNCTION public.sika_is_backend() RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT coalesce(auth.role(), '') = 'service_role' OR session_user IN ('postgres','supabase_admin');
$$;

CREATE FUNCTION public.sika_setting(p_key text) RETURNS numeric
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT value FROM public.platform_settings WHERE key = p_key;
$$;

CREATE FUNCTION public.sika_is_org_member(p_org uuid, p_roles text[] DEFAULT NULL) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.organization_members m
                 WHERE m.organization_id = p_org AND m.user_id = auth.uid()
                   AND (p_roles IS NULL OR m.member_role = ANY (p_roles)));
$$;

CREATE FUNCTION public.sika_has_active_role(p_role text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles r
                 WHERE r.user_id = auth.uid() AND r.role = p_role AND r.status = 'active');
$$;

-- Helpers anti-récursion RLS (lisent sans passer par la RLS)
CREATE FUNCTION public.sika_brief_org(p_brief uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT organization_id FROM public.briefs WHERE id = p_brief;
$$;

CREATE FUNCTION public.sika_campaign_org(p_campaign text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT organization_id FROM public.campaigns WHERE id = p_campaign;
$$;

CREATE FUNCTION public.sika_assignment_creator(p_assignment uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT creator_id FROM public.brief_assignments WHERE id = p_assignment;
$$;

CREATE FUNCTION public.sika_assignment_org(p_assignment uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT b.organization_id FROM public.brief_assignments a
  JOIN public.briefs b ON b.id = a.brief_id WHERE a.id = p_assignment;
$$;

CREATE FUNCTION public.sika_is_creator_on_brief(p_brief uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.brief_assignments a
                 WHERE a.brief_id = p_brief AND a.creator_id = auth.uid());
$$;

CREATE FUNCTION public.sika_asset_in_active_campaign(p_asset uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.campaigns c
                 WHERE c.creative_asset_id = p_asset AND c.status = 'active');
$$;

-- Validation d'URL : http(s) uniquement + liste de domaines bloqués (domaine et sous-domaines)
CREATE FUNCTION public.sika_is_url_allowed(p_url text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_url ~* '^https?://[^/[:space:]]+'
     AND NOT EXISTS (
       SELECT 1
       FROM public.blocked_domains b,
            LATERAL (SELECT lower(substring(p_url from '^https?://(?:[^@/]*@)?([^/:?#]+)')) AS host) h
       WHERE h.host = b.domain OR h.host LIKE '%.' || b.domain
     );
$$;

-- ---------------------------------------------------------------------
-- 8. TRIGGERS DE RÈGLES MÉTIER
-- ---------------------------------------------------------------------
CREATE TRIGGER organizations_updated BEFORE UPDATE ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION public.sika_set_updated_at();
CREATE TRIGGER briefs_updated BEFORE UPDATE ON public.briefs
  FOR EACH ROW EXECUTE FUNCTION public.sika_set_updated_at();
CREATE TRIGGER brief_assignments_updated BEFORE UPDATE ON public.brief_assignments
  FOR EACH ROW EXECUTE FUNCTION public.sika_set_updated_at();

-- Une organisation ne peut pas changer elle-même son statut
CREATE FUNCTION public.sika_org_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.status IS DISTINCT FROM OLD.status OR NEW.legacy_key IS DISTINCT FROM OLD.legacy_key)
     AND NOT (public.sika_is_backend() OR public.sika_is_staff()) THEN
    RAISE EXCEPTION 'Modification du statut réservée à l''équipe Sika Ads' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER organizations_guard BEFORE UPDATE ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION public.sika_org_guard();

-- Brief : commission imposée par la plateforme, champs de paiement non modifiables par l'organisation
CREATE FUNCTION public.sika_brief_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT (public.sika_is_backend() OR public.sika_is_staff()) THEN
    NEW.commission_pct := coalesce(public.sika_setting('platform_commission_pct'), 10);
    IF TG_OP = 'INSERT' THEN
      NEW.payment_reference := NULL;
      NEW.funded_at := NULL;
    ELSE
      NEW.payment_reference := OLD.payment_reference;
      NEW.funded_at := OLD.funded_at;
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER briefs_guard BEFORE INSERT OR UPDATE ON public.briefs
  FOR EACH ROW EXECUTE FUNCTION public.sika_brief_guard();

-- Capacité d'un brief : jamais plus de max_creators affectations actives
CREATE FUNCTION public.sika_assignment_capacity() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_max integer; v_used integer;
BEGIN
  SELECT max_creators INTO v_max FROM public.briefs WHERE id = NEW.brief_id FOR UPDATE;
  SELECT count(*) INTO v_used FROM public.brief_assignments
   WHERE brief_id = NEW.brief_id AND status NOT IN ('declined','cancelled');
  IF v_used >= v_max THEN
    RAISE EXCEPTION 'Brief complet : % créateur(s) maximum', v_max;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER brief_assignments_capacity BEFORE INSERT ON public.brief_assignments
  FOR EACH ROW EXECUTE FUNCTION public.sika_assignment_capacity();

-- Cohérence campagne <-> organisation <-> brief <-> contenu
CREATE FUNCTION public.sika_campaign_consistency() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_asset_org uuid; v_asset_brief uuid; v_brief_org uuid;
BEGIN
  IF NEW.organization_id IS NULL THEN RETURN NEW; END IF;
  IF NEW.brief_id IS NOT NULL THEN
    SELECT organization_id INTO v_brief_org FROM public.briefs WHERE id = NEW.brief_id;
    IF v_brief_org IS DISTINCT FROM NEW.organization_id THEN
      RAISE EXCEPTION 'Le brief n''appartient pas à l''organisation de la campagne';
    END IF;
  END IF;
  IF NEW.creative_asset_id IS NOT NULL THEN
    SELECT ca.organization_id, ba.brief_id INTO v_asset_org, v_asset_brief
    FROM public.creative_assets ca
    LEFT JOIN public.ugc_submissions s ON s.id = ca.submission_id
    LEFT JOIN public.brief_assignments ba ON ba.id = s.assignment_id
    WHERE ca.id = NEW.creative_asset_id;
    IF v_asset_org IS DISTINCT FROM NEW.organization_id THEN
      RAISE EXCEPTION 'Le contenu n''appartient pas à l''organisation de la campagne';
    END IF;
    IF NEW.brief_id IS NOT NULL AND v_asset_brief IS DISTINCT FROM NEW.brief_id THEN
      RAISE EXCEPTION 'Le contenu ne provient pas du brief indiqué';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER campaigns_consistency BEFORE INSERT OR UPDATE OF organization_id, brief_id, creative_asset_id
  ON public.campaigns FOR EACH ROW EXECUTE FUNCTION public.sika_campaign_consistency();

-- Un créateur (ou un membre de l'organisation) ne peut pas être rémunéré comme diffuseur sur sa propre campagne
CREATE FUNCTION public.sika_proof_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW."campaignId" IS NULL THEN RETURN NEW; END IF;
  IF EXISTS (
    SELECT 1 FROM public.campaigns c
    JOIN public.creative_assets ca ON ca.id = c.creative_asset_id
    JOIN public.ugc_submissions s  ON s.id = ca.submission_id
    JOIN public.brief_assignments ba ON ba.id = s.assignment_id
    WHERE c.id = NEW."campaignId" AND ba.creator_id = NEW."userId"
  ) THEN
    RAISE EXCEPTION 'Un créateur ne peut pas être rémunéré comme diffuseur sur son propre contenu';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.campaigns c
    JOIN public.organization_members m ON m.organization_id = c.organization_id
    WHERE c.id = NEW."campaignId" AND m.user_id = NEW."userId"
  ) THEN
    RAISE EXCEPTION 'Un membre de l''organisation ne peut pas diffuser sa propre campagne';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER proofs_self_diffusion_guard BEFORE INSERT ON public.proofs
  FOR EACH ROW EXECUTE FUNCTION public.sika_proof_guard();

-- ---------------------------------------------------------------------
-- 9. REPRISE DES DONNÉES EXISTANTES
-- ---------------------------------------------------------------------
-- 9.1 Rôle diffuseur pour tous les anciens ambassadeurs
INSERT INTO public.user_roles (user_id, role, status)
SELECT id, 'diffuser', 'active' FROM public.users WHERE role = 'AMBASSADOR'
ON CONFLICT DO NOTHING;

-- 9.2 Organisations créées à partir des champs advertiser* des campagnes
CREATE FUNCTION public.sika_legacy_org_key(p_adv uuid, p_email text, p_phone text, p_name text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(p_adv::text,
                  nullif(lower(btrim(p_email)), ''),
                  nullif(btrim(p_phone), ''),
                  nullif(lower(btrim(p_name)), ''),
                  'sika-internal');
$$;

INSERT INTO public.organizations (name, phone, email, status, legacy_key)
SELECT DISTINCT ON (c.k)
       CASE WHEN c.k = 'sika-internal' THEN 'Sika Ads (campagnes internes)'
            ELSE coalesce(nullif(btrim(c."advertiserName"), ''),
                          (SELECT u.name FROM public.users u WHERE u.id::text = c.k),
                          'Annonceur ' || left(c.k, 8)) END,
       nullif(btrim(c."advertiserPhone"), ''),
       nullif(btrim(c."advertiserEmail"), ''),
       'active',
       c.k
FROM (SELECT public.sika_legacy_org_key("advertiserId", "advertiserEmail", "advertiserPhone", "advertiserName") AS k,
             "advertiserName", "advertiserPhone", "advertiserEmail", "createdAt"
      FROM public.campaigns WHERE organization_id IS NULL) c
ORDER BY c.k, c."createdAt" DESC
ON CONFLICT (legacy_key) DO NOTHING;

UPDATE public.campaigns c
SET organization_id = o.id
FROM public.organizations o
WHERE c.organization_id IS NULL
  AND o.legacy_key = public.sika_legacy_org_key(c."advertiserId", c."advertiserEmail", c."advertiserPhone", c."advertiserName");

-- Les annonceurs qui avaient un compte deviennent propriétaires de leur organisation
INSERT INTO public.organization_members (organization_id, user_id, member_role)
SELECT o.id, u.id, 'owner'
FROM public.organizations o
JOIN public.users u ON u.id::text = o.legacy_key
ON CONFLICT DO NOTHING;

-- 9.3 Un contenu "upload" par ancienne campagne (visuel = imageUrl)
--     Déjà diffusée (active/terminée/en pause) => modération considérée approuvée.
INSERT INTO public.creative_assets
  (organization_id, source, asset_ref, asset_type, rights_declared, rights_declared_at,
   moderation_status, legacy_campaign_id, created_at)
SELECT c.organization_id, 'upload', c."imageUrl", 'image', true, c."createdAt",
       CASE WHEN c.status IN ('active','completed','paused') THEN 'approved' ELSE 'pending' END,
       c.id, c."createdAt"
FROM public.campaigns c
WHERE c.creative_asset_id IS NULL AND c.organization_id IS NOT NULL;

UPDATE public.campaigns c
SET creative_asset_id = a.id
FROM public.creative_assets a
WHERE a.legacy_campaign_id = c.id AND c.creative_asset_id IS NULL;

UPDATE public.campaigns
SET moderation_status = 'approved'
WHERE status IN ('active','completed','paused');

DROP FUNCTION public.sika_legacy_org_key(uuid, text, text, text);

-- ---------------------------------------------------------------------
-- 10. FONCTIONS MÉTIER (écritures sensibles)
-- ---------------------------------------------------------------------
-- 10.1 Écriture équilibrée dans le grand livre
CREATE FUNCTION public._sika_ledger_post(p_rows jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_group uuid := gen_random_uuid(); v_sum numeric;
BEGIN
  SELECT sum((r->>'amount')::numeric) INTO v_sum FROM jsonb_array_elements(p_rows) r;
  IF v_sum IS DISTINCT FROM 0 THEN
    RAISE EXCEPTION 'Écritures déséquilibrées (somme = %)', v_sum;
  END IF;
  INSERT INTO public.ledger_entries
    (group_id, bucket, amount, entry_type, user_id, brief_id, campaign_id, reference_id, note)
  SELECT v_group, r->>'bucket', (r->>'amount')::numeric, r->>'entry_type',
         nullif(r->>'user_id', '')::uuid, nullif(r->>'brief_id', '')::uuid,
         nullif(r->>'campaign_id', ''), nullif(r->>'reference_id', ''), r->>'note'
  FROM jsonb_array_elements(p_rows) r;
  RETURN v_group;
END $$;

-- 10.2 Crédit du solde utilisateur (compat. avec users.balance / totalEarned)
CREATE FUNCTION public._sika_credit_user(p_user_id uuid, p_amount numeric) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM set_config('sika.bypass_guard', '1', true);   -- utilisé par 002 (garde colonnes sensibles)
  UPDATE public.users
     SET balance = balance + p_amount, "totalEarned" = "totalEarned" + p_amount
   WHERE id = p_user_id;
  PERFORM set_config('sika.bypass_guard', '0', true);
END $$;

-- 10.3 Libération de la 1re part du créateur (à la validation du contenu)
CREATE FUNCTION public._sika_release_stage1(p_assignment_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a public.brief_assignments%ROWTYPE; v_amount numeric;
BEGIN
  SELECT * INTO a FROM public.brief_assignments WHERE id = p_assignment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Affectation introuvable'; END IF;
  IF a.stage1_released_at IS NOT NULL THEN RETURN; END IF;
  v_amount := round(a.fee * coalesce(public.sika_setting('creator_stage1_pct'), 70) / 100, 0);
  IF v_amount > 0 THEN
    PERFORM public._sika_ledger_post(jsonb_build_array(
      jsonb_build_object('bucket','brief_escrow','amount',-v_amount,'entry_type','creator_stage1',
                         'brief_id',a.brief_id,'reference_id','assignment:'||a.id::text||':stage1'),
      jsonb_build_object('bucket','user_balance','amount',v_amount,'entry_type','creator_stage1',
                         'user_id',a.creator_id,'brief_id',a.brief_id,'reference_id','assignment:'||a.id::text||':stage1')
    ));
    PERFORM public._sika_credit_user(a.creator_id, v_amount);
  END IF;
  UPDATE public.brief_assignments
     SET stage1_amount = v_amount, stage1_released_at = now()
   WHERE id = a.id;
END $$;

-- 10.4 Organisation
CREATE FUNCTION public.create_organization(p_name text, p_phone text DEFAULT NULL, p_email text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentification requise' USING ERRCODE = '42501'; END IF;
  IF coalesce(btrim(p_name), '') = '' THEN RAISE EXCEPTION 'Nom obligatoire'; END IF;
  INSERT INTO public.organizations (name, phone, email, status)
  VALUES (btrim(p_name), nullif(btrim(p_phone), ''), nullif(btrim(p_email), ''), 'pending')
  RETURNING id INTO v_id;
  INSERT INTO public.organization_members (organization_id, user_id, member_role)
  VALUES (v_id, auth.uid(), 'owner');
  RETURN v_id;
END $$;

-- 10.5 Financement d'un brief (après confirmation du paiement par le serveur / un admin)
CREATE FUNCTION public.fund_brief(p_brief_id uuid, p_payment_reference text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b public.briefs%ROWTYPE; v_fees numeric; v_commission numeric; v_org_status text; v_rows jsonb;
BEGIN
  IF NOT (public.sika_is_backend() OR public.sika_is_admin()) THEN
    RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501';
  END IF;
  IF coalesce(btrim(p_payment_reference), '') = '' THEN RAISE EXCEPTION 'Référence de paiement obligatoire'; END IF;
  SELECT * INTO b FROM public.briefs WHERE id = p_brief_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Brief introuvable'; END IF;
  IF b.status <> 'pending_payment' THEN RAISE EXCEPTION 'Brief non finançable (statut : %)', b.status; END IF;
  SELECT status INTO v_org_status FROM public.organizations WHERE id = b.organization_id;
  IF v_org_status IS DISTINCT FROM 'active' THEN RAISE EXCEPTION 'Organisation non active'; END IF;

  v_fees := b.creator_fee * b.max_creators;
  v_commission := b.total_due - v_fees;
  v_rows := jsonb_build_array(
    jsonb_build_object('bucket','external','amount',-b.total_due,'entry_type','brief_funding',
                       'brief_id',b.id,'reference_id','brief:'||b.id::text||':funding','note',p_payment_reference),
    jsonb_build_object('bucket','brief_escrow','amount',v_fees,'entry_type','brief_funding',
                       'brief_id',b.id,'reference_id','brief:'||b.id::text||':funding')
  );
  IF v_commission > 0 THEN
    v_rows := v_rows || jsonb_build_array(
      jsonb_build_object('bucket','platform_revenue','amount',v_commission,'entry_type','brief_commission',
                         'brief_id',b.id,'reference_id','brief:'||b.id::text||':funding'));
  END IF;
  PERFORM public._sika_ledger_post(v_rows);

  UPDATE public.briefs
     SET status = 'open', payment_reference = p_payment_reference, funded_at = now()
   WHERE id = b.id;
END $$;

-- 10.6 Affectation d'un créateur (équipe Sika Ads ou organisation)
CREATE FUNCTION public.assign_creator(p_brief_id uuid, p_creator_id uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b public.briefs%ROWTYPE; v_id uuid;
BEGIN
  SELECT * INTO b FROM public.briefs WHERE id = p_brief_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Brief introuvable'; END IF;
  IF NOT (public.sika_is_backend() OR public.sika_is_staff()
          OR public.sika_is_org_member(b.organization_id, ARRAY['owner','manager'])) THEN
    RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501';
  END IF;
  IF b.status NOT IN ('open','in_progress') THEN RAISE EXCEPTION 'Brief non ouvert (statut : %)', b.status; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.user_roles r
                 WHERE r.user_id = p_creator_id AND r.role = 'creator' AND r.status = 'active') THEN
    RAISE EXCEPTION 'Ce compte n''est pas un créateur actif';
  END IF;
  INSERT INTO public.brief_assignments (brief_id, creator_id, fee)
  VALUES (b.id, p_creator_id, b.creator_fee) RETURNING id INTO v_id;
  RETURN v_id;
END $$;

-- 10.7 Le créateur accepte ou refuse
CREATE FUNCTION public.respond_to_assignment(p_assignment_id uuid, p_accept boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a public.brief_assignments%ROWTYPE;
BEGIN
  SELECT * INTO a FROM public.brief_assignments WHERE id = p_assignment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Affectation introuvable'; END IF;
  IF a.creator_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  IF a.status <> 'invited' THEN RAISE EXCEPTION 'Affectation déjà traitée (statut : %)', a.status; END IF;
  IF p_accept THEN
    IF NOT public.sika_has_active_role('creator') THEN RAISE EXCEPTION 'Profil créateur non actif'; END IF;
    UPDATE public.brief_assignments SET status = 'accepted', accepted_at = now() WHERE id = a.id;
    UPDATE public.briefs SET status = 'in_progress' WHERE id = a.brief_id AND status = 'open';
  ELSE
    UPDATE public.brief_assignments SET status = 'declined' WHERE id = a.id;
  END IF;
END $$;

-- 10.8 Livraison d'un contenu par le créateur
CREATE FUNCTION public.submit_ugc(p_assignment_id uuid, p_asset_ref text, p_asset_type text, p_caption text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a public.brief_assignments%ROWTYPE; b public.briefs%ROWTYPE; v_version integer; v_id uuid;
BEGIN
  SELECT * INTO a FROM public.brief_assignments WHERE id = p_assignment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Affectation introuvable'; END IF;
  IF a.creator_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  IF a.status NOT IN ('accepted','changes_requested') THEN
    RAISE EXCEPTION 'Livraison impossible (statut : %)', a.status;
  END IF;
  SELECT * INTO b FROM public.briefs WHERE id = a.brief_id;
  IF b.deadline IS NOT NULL AND now() > b.deadline THEN RAISE EXCEPTION 'Date limite dépassée'; END IF;
  SELECT coalesce(max(version), 0) + 1 INTO v_version FROM public.ugc_submissions WHERE assignment_id = a.id;
  IF v_version > b.included_revisions + 1 THEN
    RAISE EXCEPTION 'Nombre de révisions incluses dépassé (%)', b.included_revisions;
  END IF;
  INSERT INTO public.ugc_submissions (assignment_id, version, asset_ref, asset_type, caption)
  VALUES (a.id, v_version, p_asset_ref, p_asset_type, p_caption) RETURNING id INTO v_id;
  UPDATE public.brief_assignments SET status = 'delivered' WHERE id = a.id;
  RETURN v_id;
END $$;

-- 10.9 L'organisation valide ou demande des modifications
CREATE FUNCTION public.review_submission(p_submission_id uuid, p_approve boolean, p_comment text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s public.ugc_submissions%ROWTYPE; a public.brief_assignments%ROWTYPE; b public.briefs%ROWTYPE;
BEGIN
  SELECT * INTO s FROM public.ugc_submissions WHERE id = p_submission_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Livraison introuvable'; END IF;
  SELECT * INTO a FROM public.brief_assignments WHERE id = s.assignment_id FOR UPDATE;
  SELECT * INTO b FROM public.briefs WHERE id = a.brief_id;
  IF NOT (public.sika_is_backend() OR public.sika_is_staff()
          OR public.sika_is_org_member(b.organization_id, ARRAY['owner','manager'])) THEN
    RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501';
  END IF;
  IF s.status <> 'submitted' THEN RAISE EXCEPTION 'Livraison déjà traitée (statut : %)', s.status; END IF;

  IF p_approve THEN
    UPDATE public.ugc_submissions
       SET status = 'approved', review_comment = p_comment, reviewed_by = auth.uid(), reviewed_at = now()
     WHERE id = s.id;
    UPDATE public.brief_assignments SET status = 'approved' WHERE id = a.id;
    INSERT INTO public.creative_assets
      (organization_id, source, submission_id, asset_ref, asset_type, diffusion_allowed,
       license_expires_at, created_by)
    VALUES (b.organization_id, 'brief', s.id, s.asset_ref, s.asset_type, b.allows_paid_diffusion,
            CASE WHEN b.license_duration_days IS NULL THEN NULL
                 ELSE now() + make_interval(days => b.license_duration_days) END,
            auth.uid());
    PERFORM public._sika_release_stage1(a.id);
  ELSE
    IF coalesce(btrim(p_comment), '') = '' THEN RAISE EXCEPTION 'Un commentaire est requis pour demander des modifications'; END IF;
    UPDATE public.ugc_submissions
       SET status = 'changes_requested', review_comment = p_comment, reviewed_by = auth.uid(), reviewed_at = now()
     WHERE id = s.id;
    UPDATE public.brief_assignments SET status = 'changes_requested' WHERE id = a.id;
  END IF;
END $$;

-- 10.10 Preuve de publication du créateur
CREATE FUNCTION public.submit_publication(
  p_assignment_id uuid, p_platform text, p_url text, p_proof_path text,
  p_image_hash text DEFAULT NULL, p_published_at timestamptz DEFAULT now())
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a public.brief_assignments%ROWTYPE; b public.briefs%ROWTYPE; v_id uuid;
BEGIN
  SELECT * INTO a FROM public.brief_assignments WHERE id = p_assignment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Affectation introuvable'; END IF;
  IF a.creator_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  IF a.status <> 'approved' THEN
    RAISE EXCEPTION 'Le contenu doit être approuvé avant la publication (statut : %)', a.status;
  END IF;
  IF NOT public.sika_is_url_allowed(p_url) THEN RAISE EXCEPTION 'URL invalide ou bloquée'; END IF;
  IF p_published_at > now() + interval '5 minutes' THEN RAISE EXCEPTION 'Date de publication dans le futur'; END IF;
  SELECT * INTO b FROM public.briefs WHERE id = a.brief_id;
  INSERT INTO public.creator_publications
    (assignment_id, platform, url, proof_path, image_hash, published_at, verified_until)
  VALUES (a.id, p_platform, p_url, p_proof_path, p_image_hash, p_published_at,
          p_published_at + make_interval(days => b.min_days_online))
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;

-- 10.11 Vérification d'une publication créateur (équipe Sika Ads)
CREATE FUNCTION public.review_publication(p_publication_id uuid, p_validate boolean, p_reason text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p public.creator_publications%ROWTYPE;
BEGIN
  IF NOT (public.sika_is_backend() OR public.sika_is_staff()) THEN
    RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO p FROM public.creator_publications WHERE id = p_publication_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Publication introuvable'; END IF;
  IF p.status <> 'pending' THEN RAISE EXCEPTION 'Publication déjà traitée (statut : %)', p.status; END IF;
  IF NOT p_validate AND coalesce(btrim(p_reason), '') = '' THEN
    RAISE EXCEPTION 'Un motif est requis pour rejeter';
  END IF;
  UPDATE public.creator_publications
     SET status = CASE WHEN p_validate THEN 'validated' ELSE 'rejected' END,
         rejection_reason = CASE WHEN p_validate THEN NULL ELSE p_reason END,
         reviewed_by = auth.uid(), reviewed_at = now()
   WHERE id = p.id;
END $$;

-- 10.12 Libération de la 2e part du créateur (publications validées + durée minimale écoulée)
CREATE FUNCTION public.release_creator_final(p_assignment_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a public.brief_assignments%ROWTYPE; b public.briefs%ROWTYPE; v_ok integer; v_amount numeric;
BEGIN
  IF NOT (public.sika_is_backend() OR public.sika_is_admin()) THEN
    RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO a FROM public.brief_assignments WHERE id = p_assignment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Affectation introuvable'; END IF;
  IF a.status <> 'approved' OR a.stage1_released_at IS NULL OR a.stage2_released_at IS NOT NULL THEN
    RAISE EXCEPTION 'Affectation non éligible au solde (statut : %)', a.status;
  END IF;
  SELECT * INTO b FROM public.briefs WHERE id = a.brief_id;
  SELECT count(*) INTO v_ok FROM public.creator_publications p
   WHERE p.assignment_id = a.id AND p.status = 'validated' AND p.verified_until <= now();
  IF v_ok < b.min_posts THEN
    RAISE EXCEPTION 'Conditions de publication non remplies (% / % publication(s) validée(s) et en ligne assez longtemps)', v_ok, b.min_posts;
  END IF;

  v_amount := a.fee - a.stage1_amount;
  IF v_amount > 0 THEN
    PERFORM public._sika_ledger_post(jsonb_build_array(
      jsonb_build_object('bucket','brief_escrow','amount',-v_amount,'entry_type','creator_stage2',
                         'brief_id',a.brief_id,'reference_id','assignment:'||a.id::text||':stage2'),
      jsonb_build_object('bucket','user_balance','amount',v_amount,'entry_type','creator_stage2',
                         'user_id',a.creator_id,'brief_id',a.brief_id,'reference_id','assignment:'||a.id::text||':stage2')
    ));
    PERFORM public._sika_credit_user(a.creator_id, v_amount);
  END IF;
  UPDATE public.brief_assignments
     SET status = 'completed', stage2_amount = v_amount, stage2_released_at = now()
   WHERE id = a.id;
END $$;

-- 10.13 Financement d'une campagne (montant = campaigns."totalBudget" déclaré à la création)
CREATE FUNCTION public.fund_campaign(p_campaign_id text, p_payment_reference text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c public.campaigns%ROWTYPE;
BEGIN
  IF NOT (public.sika_is_backend() OR public.sika_is_admin()) THEN
    RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501';
  END IF;
  IF coalesce(btrim(p_payment_reference), '') = '' THEN RAISE EXCEPTION 'Référence de paiement obligatoire'; END IF;
  SELECT * INTO c FROM public.campaigns WHERE id = p_campaign_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Campagne introuvable'; END IF;
  IF c."totalBudget" <= 0 THEN RAISE EXCEPTION 'Budget de campagne nul'; END IF;
  IF EXISTS (SELECT 1 FROM public.ledger_entries
              WHERE reference_id = 'campaign:' || c.id || ':funding' AND bucket = 'campaign_escrow') THEN
    RAISE EXCEPTION 'Campagne déjà financée';
  END IF;
  PERFORM public._sika_ledger_post(jsonb_build_array(
    jsonb_build_object('bucket','external','amount',-c."totalBudget",'entry_type','campaign_funding',
                       'campaign_id',c.id,'reference_id','campaign:'||c.id||':funding','note',p_payment_reference),
    jsonb_build_object('bucket','campaign_escrow','amount',c."totalBudget",'entry_type','campaign_funding',
                       'campaign_id',c.id,'reference_id','campaign:'||c.id||':funding')
  ));
  UPDATE public.campaigns
     SET "paymentConfirmed" = true, "paymentConfirmedAt" = now(), "paymentConfirmedBy" = auth.uid(),
         "paymentStatus" = 'paid', "campaignPaymentStatus" = 'payment_verified',
         "paymentReference" = coalesce("paymentReference", p_payment_reference),
         "remainingBudget" = CASE WHEN "remainingBudget" = 0 THEN "totalBudget" ELSE "remainingBudget" END
   WHERE id = c.id;
END $$;

-- 10.14 Rémunération d'un diffuseur pour une preuve validée (montant calculé par la règle métier existante)
CREATE FUNCTION public.credit_diffuser_for_proof(p_proof_id text, p_amount numeric) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p public.proofs%ROWTYPE; c public.campaigns%ROWTYPE; v_group uuid;
BEGIN
  IF NOT (public.sika_is_backend() OR public.sika_is_admin()) THEN
    RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN RAISE EXCEPTION 'Montant invalide'; END IF;
  SELECT * INTO p FROM public.proofs WHERE id = p_proof_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Preuve introuvable'; END IF;
  IF p.status <> 'validated' THEN RAISE EXCEPTION 'Preuve non validée (statut : %)', p.status; END IF;
  IF p.earned_at IS NOT NULL THEN RAISE EXCEPTION 'Preuve déjà rémunérée'; END IF;
  IF p."campaignId" IS NULL THEN RAISE EXCEPTION 'Preuve sans campagne'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = p."userId" AND status = 'active') THEN
    RAISE EXCEPTION 'Compte diffuseur non actif';
  END IF;
  IF EXISTS (SELECT 1 FROM public.user_abuse_tracking t
              WHERE t.user_id = p."userId" AND t.is_suspended
                AND (t.suspension_until IS NULL OR t.suspension_until > now())) THEN
    RAISE EXCEPTION 'Compte diffuseur suspendu';
  END IF;
  SELECT * INTO c FROM public.campaigns WHERE id = p."campaignId" FOR UPDATE;
  IF c."remainingBudget" < p_amount THEN
    RAISE EXCEPTION 'Budget de campagne insuffisant (% restant)', c."remainingBudget";
  END IF;

  v_group := public._sika_ledger_post(jsonb_build_array(
    jsonb_build_object('bucket','campaign_escrow','amount',-p_amount,'entry_type','diffuser_earning',
                       'campaign_id',c.id,'reference_id','proof:'||p.id),
    jsonb_build_object('bucket','user_balance','amount',p_amount,'entry_type','diffuser_earning',
                       'user_id',p."userId",'campaign_id',c.id,'reference_id','proof:'||p.id)
  ));
  UPDATE public.campaigns SET "remainingBudget" = "remainingBudget" - p_amount WHERE id = c.id;
  PERFORM public._sika_credit_user(p."userId", p_amount);
  UPDATE public.proofs SET earned_amount = p_amount, earned_at = now(), ledger_group_id = v_group WHERE id = p.id;
END $$;

-- ---------------------------------------------------------------------
-- 11. REPRISE DES SOLDES DANS LE GRAND LIVRE (soldes d'ouverture)
-- ---------------------------------------------------------------------
WITH src AS (
  SELECT u.id AS user_id, u.balance AS amount, gen_random_uuid() AS g
  FROM public.users u WHERE u.balance > 0
), a AS (
  INSERT INTO public.ledger_entries (group_id, bucket, amount, entry_type, user_id, reference_id, note)
  SELECT g, 'user_balance', amount, 'opening_balance', user_id, 'opening:user:' || user_id::text, 'Solde d''ouverture (reprise)'
  FROM src
)
INSERT INTO public.ledger_entries (group_id, bucket, amount, entry_type, reference_id, note)
SELECT g, 'external', -amount, 'opening_balance', 'opening:user:' || user_id::text, 'Solde d''ouverture (reprise)'
FROM src;

WITH src AS (
  SELECT c.id AS campaign_id, c."remainingBudget" AS amount, gen_random_uuid() AS g
  FROM public.campaigns c
  WHERE c."remainingBudget" > 0 AND c.status IN ('active','paused')
    AND (coalesce(c."paymentConfirmed", false) OR c."paymentStatus" = 'paid')
), a AS (
  INSERT INTO public.ledger_entries (group_id, bucket, amount, entry_type, campaign_id, reference_id, note)
  SELECT g, 'campaign_escrow', amount, 'opening_balance', campaign_id, 'opening:campaign:' || campaign_id, 'Budget restant (reprise)'
  FROM src
)
INSERT INTO public.ledger_entries (group_id, bucket, amount, entry_type, reference_id, note)
SELECT g, 'external', -amount, 'opening_balance', 'opening:campaign:' || campaign_id, 'Budget restant (reprise)'
FROM src;

-- Contrôle de rapprochement : users.balance (ancien compteur) vs grand livre.
-- Des écarts apparaîtront tant que l'ancien code modifie users.balance sans passer par les fonctions ci-dessus.
CREATE VIEW public.v_ledger_user_balance_check WITH (security_invoker = true) AS
SELECT u.id AS user_id, u.balance AS users_balance,
       coalesce(l.s, 0) AS ledger_balance, u.balance - coalesce(l.s, 0) AS diff
FROM public.users u
LEFT JOIN (SELECT user_id, sum(amount) AS s FROM public.ledger_entries
           WHERE bucket = 'user_balance' GROUP BY user_id) l ON l.user_id = u.id
WHERE u.balance <> coalesce(l.s, 0);

-- ---------------------------------------------------------------------
-- 12. SÉCURITÉ : RLS DES NOUVELLES TABLES
-- ---------------------------------------------------------------------
-- Principe : lecture limitée à ses propres données ; écritures sensibles via les fonctions ci-dessus.
ALTER TABLE public.platform_settings     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blocked_domains       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_members  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.briefs                ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brief_assignments     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ugc_submissions       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_publications  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creative_assets       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ledger_entries        ENABLE ROW LEVEL SECURITY;

-- platform_settings / blocked_domains
CREATE POLICY settings_read  ON public.platform_settings FOR SELECT TO authenticated USING (true);
CREATE POLICY settings_staff ON public.platform_settings FOR ALL TO authenticated
  USING (public.sika_is_admin()) WITH CHECK (public.sika_is_admin());
CREATE POLICY blocked_domains_staff ON public.blocked_domains FOR ALL TO authenticated
  USING (public.sika_is_staff()) WITH CHECK (public.sika_is_staff());

-- organizations
CREATE POLICY org_select ON public.organizations FOR SELECT TO authenticated
  USING (public.sika_is_staff() OR public.sika_is_org_member(id));
CREATE POLICY org_update_owner ON public.organizations FOR UPDATE TO authenticated
  USING (public.sika_is_org_member(id, ARRAY['owner'])) WITH CHECK (public.sika_is_org_member(id, ARRAY['owner']));
CREATE POLICY org_staff ON public.organizations FOR ALL TO authenticated
  USING (public.sika_is_staff()) WITH CHECK (public.sika_is_staff());

-- organization_members
CREATE POLICY orgm_select ON public.organization_members FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.sika_is_org_member(organization_id) OR public.sika_is_staff());
CREATE POLICY orgm_owner ON public.organization_members FOR ALL TO authenticated
  USING (public.sika_is_org_member(organization_id, ARRAY['owner']))
  WITH CHECK (public.sika_is_org_member(organization_id, ARRAY['owner']));
CREATE POLICY orgm_staff ON public.organization_members FOR ALL TO authenticated
  USING (public.sika_is_staff()) WITH CHECK (public.sika_is_staff());

-- user_roles : on peut demander le rôle diffuseur (actif) ou créateur (en attente de validation)
CREATE POLICY roles_select ON public.user_roles FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.sika_is_staff());
CREATE POLICY roles_self_insert ON public.user_roles FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid()
              AND ((role = 'diffuser' AND status = 'active') OR (role = 'creator' AND status = 'pending')));
CREATE POLICY roles_staff ON public.user_roles FOR ALL TO authenticated
  USING (public.sika_is_staff()) WITH CHECK (public.sika_is_staff());

-- briefs
CREATE POLICY briefs_select ON public.briefs FOR SELECT TO authenticated
  USING (public.sika_is_staff()
         OR public.sika_is_org_member(organization_id)
         OR public.sika_is_creator_on_brief(id)
         OR (status = 'open' AND public.sika_has_active_role('creator')));
CREATE POLICY briefs_insert ON public.briefs FOR INSERT TO authenticated
  WITH CHECK (public.sika_is_org_member(organization_id, ARRAY['owner','manager'])
              AND created_by = auth.uid() AND status IN ('draft','pending_payment'));
CREATE POLICY briefs_update ON public.briefs FOR UPDATE TO authenticated
  USING (public.sika_is_org_member(organization_id, ARRAY['owner','manager']) AND status IN ('draft','pending_payment'))
  WITH CHECK (public.sika_is_org_member(organization_id, ARRAY['owner','manager']) AND status IN ('draft','pending_payment'));
CREATE POLICY briefs_staff ON public.briefs FOR ALL TO authenticated
  USING (public.sika_is_staff()) WITH CHECK (public.sika_is_staff());

-- brief_assignments / ugc_submissions / creator_publications : lecture seule + écritures par fonctions
CREATE POLICY assignments_select ON public.brief_assignments FOR SELECT TO authenticated
  USING (creator_id = auth.uid() OR public.sika_is_org_member(public.sika_brief_org(brief_id)) OR public.sika_is_staff());
CREATE POLICY assignments_staff ON public.brief_assignments FOR ALL TO authenticated
  USING (public.sika_is_staff()) WITH CHECK (public.sika_is_staff());

CREATE POLICY submissions_select ON public.ugc_submissions FOR SELECT TO authenticated
  USING (public.sika_assignment_creator(assignment_id) = auth.uid()
         OR public.sika_is_org_member(public.sika_assignment_org(assignment_id)) OR public.sika_is_staff());
CREATE POLICY submissions_staff ON public.ugc_submissions FOR ALL TO authenticated
  USING (public.sika_is_staff()) WITH CHECK (public.sika_is_staff());

CREATE POLICY publications_select ON public.creator_publications FOR SELECT TO authenticated
  USING (public.sika_assignment_creator(assignment_id) = auth.uid()
         OR public.sika_is_org_member(public.sika_assignment_org(assignment_id)) OR public.sika_is_staff());
CREATE POLICY publications_staff ON public.creator_publications FOR ALL TO authenticated
  USING (public.sika_is_staff()) WITH CHECK (public.sika_is_staff());

-- creative_assets : l'organisation dépose ses propres visuels (déclaration de droits obligatoire)
CREATE POLICY assets_select ON public.creative_assets FOR SELECT TO authenticated
  USING (public.sika_is_staff() OR public.sika_is_org_member(organization_id)
         OR public.sika_asset_in_active_campaign(id));
CREATE POLICY assets_insert_upload ON public.creative_assets FOR INSERT TO authenticated
  WITH CHECK (public.sika_is_org_member(organization_id, ARRAY['owner','manager'])
              AND source = 'upload' AND submission_id IS NULL
              AND rights_declared AND rights_declared_by = auth.uid()
              AND moderation_status = 'pending' AND moderation_score IS NULL
              AND diffusion_allowed AND created_by = auth.uid());
CREATE POLICY assets_staff ON public.creative_assets FOR ALL TO authenticated
  USING (public.sika_is_staff()) WITH CHECK (public.sika_is_staff());

-- ledger : lecture seule
CREATE POLICY ledger_select ON public.ledger_entries FOR SELECT TO authenticated
  USING (user_id = auth.uid()
         OR public.sika_is_staff()
         OR (bucket <> 'user_balance' AND brief_id IS NOT NULL
             AND public.sika_is_org_member(public.sika_brief_org(brief_id)))
         OR (bucket <> 'user_balance' AND campaign_id IS NOT NULL
             AND public.sika_is_org_member(public.sika_campaign_org(campaign_id))));
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.ledger_entries FROM anon, authenticated;
REVOKE ALL ON public.v_ledger_user_balance_check FROM anon, authenticated;

-- ---------------------------------------------------------------------
-- 13. DROITS D'EXÉCUTION DES FONCTIONS
-- ---------------------------------------------------------------------
-- Fonctions internes : aucune exécution directe
REVOKE ALL ON FUNCTION public._sika_ledger_post(jsonb)             FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._sika_credit_user(uuid, numeric)     FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._sika_release_stage1(uuid)           FROM PUBLIC, anon, authenticated;

-- Fonctions métier : authentification requise (les contrôles de rôle sont dans les fonctions)
REVOKE ALL ON FUNCTION public.create_organization(text, text, text)                    FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fund_brief(uuid, text)                                   FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.assign_creator(uuid, uuid)                               FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.respond_to_assignment(uuid, boolean)                     FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.submit_ugc(uuid, text, text, text)                       FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.review_submission(uuid, boolean, text)                   FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.submit_publication(uuid, text, text, text, text, timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.review_publication(uuid, boolean, text)                  FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.release_creator_final(uuid)                              FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fund_campaign(text, text)                                FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.credit_diffuser_for_proof(text, numeric)                 FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_organization(text, text, text)                    TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fund_brief(uuid, text)                                   TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.assign_creator(uuid, uuid)                               TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.respond_to_assignment(uuid, boolean)                     TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.submit_ugc(uuid, text, text, text)                       TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.review_submission(uuid, boolean, text)                   TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.submit_publication(uuid, text, text, text, text, timestamptz) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.review_publication(uuid, boolean, text)                  TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.release_creator_final(uuid)                              TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fund_campaign(text, text)                                TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.credit_diffuser_for_proof(text, numeric)                 TO authenticated, service_role;

COMMIT;
