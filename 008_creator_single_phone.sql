 -- Use the account's existing Mobile Money number as the creator's only phone.
 -- Apply after 007_creator_social_profiles.sql.
 
 BEGIN;
 
 DO $$
 BEGIN
   IF to_regclass('public.users') IS NULL
      OR to_regclass('public.creator_profiles') IS NULL
      OR to_regclass('public.creator_social_profiles') IS NULL
      OR to_regprocedure('public.complete_account_registration()') IS NULL THEN
     RAISE EXCEPTION 'Apply migrations 001, 004, 006, and 007 before migration 008.';
   END IF;
 END $$;
 
 ALTER TABLE public.creator_profiles
   DROP COLUMN IF EXISTS phone;
 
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
   SELECT account_type, "momoNumber"
   INTO v_account_type, v_phone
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
       v_phone := btrim(coalesce(v_phone, ''));
       v_social_profiles := v_metadata->'creator_social_profiles';
 
       IF v_country = '' OR v_phone = '' THEN
         RAISE EXCEPTION 'Le pays et le numéro Mobile Money du créateur sont obligatoires';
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
         user_id, country, average_views_per_post_30d, adult_confirmed_at
       ) VALUES (
         v_user_id,
         v_country,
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
 
 REVOKE ALL ON FUNCTION public.complete_account_registration() FROM PUBLIC, anon;
 GRANT EXECUTE ON FUNCTION public.complete_account_registration() TO authenticated;
 
 COMMIT;
 