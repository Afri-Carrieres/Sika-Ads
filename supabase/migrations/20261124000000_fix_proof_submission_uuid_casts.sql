-- Migration: 20261124000000_fix_proof_submission_uuid_casts.sql
-- Description: Résout l'erreur PostgreSQL 42883 ("operator does not exist: uuid = text")
-- lors de la soumission de preuves. Les colonnes "userId" et "campaignId" de la table proofs
-- sont de type text, alors que auth.uid(), tokens et tables de référence utilisent uuid.

-- 1. Trigger de pré-vérification de la preuve (enforce_proof_submission_guard)
create or replace function public.enforce_proof_submission_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  check_result jsonb;
  token_user_id uuid;
  token_campaign_id uuid;
  token_image_hash text;
  token_file_size integer;
  token_content_type text;
  token_image_width integer;
  token_image_height integer;
  token_score numeric;
begin
  if public.is_staff() or auth.role() = 'service_role' then
    return new;
  end if;

  if new."userId"::text is distinct from auth.uid()::text
     or new.status is distinct from 'pending'
     or coalesce(new."aiValidation", false)
     or new."aiAnalysis" is not null then
    raise exception using errcode = '42501', message = 'Données de preuve non autorisées.';
  end if;

  if new.size is null or new.size < 51200 or new.size > 2097152
     or new.type is null or new.type not in ('image/jpeg', 'image/png') then
    raise exception using errcode = '23514', message = 'La preuve doit être une image JPG ou PNG de 50 Ko à 2 Mo.';
  end if;

  if new."imageHash" is null or new."imageHash" !~ '^[a-f0-9]{64}$' then
    raise exception using errcode = '23514', message = 'L’empreinte de la preuve est invalide.';
  end if;

  if new."validationToken" is null then
    raise exception using errcode = '42501', message = 'La vérification de la preuve est requise.';
  end if;

  check_result := public.check_proof_submission(new."imageHash");
  if not coalesce((check_result->>'allowed')::boolean, false) then
    raise exception using errcode = '42501', message = check_result->>'message';
  end if;

  if new."campaignId" is null or not exists (
    select 1
      from public.campaigns as campaign
     where campaign.id::text = new."campaignId"::text
       and campaign.status = 'active'
  ) then
    raise exception using errcode = '23514', message = 'La campagne sélectionnée n’est plus active.';
  end if;

  select token_row.user_id, token_row.campaign_id, token_row.content_hash,
         token_row.file_size, token_row.content_type, token_row.image_width,
         token_row.image_height, token_row.score
    into token_user_id, token_campaign_id, token_image_hash, token_file_size,
         token_content_type, token_image_width, token_image_height, token_score
    from public.proof_prevalidation_tokens as token_row
   where token_row.token = new."validationToken"::uuid
     and token_row.used_at is null
     and token_row.expires_at > now()
   for update;

  if not found
     or token_user_id::text is distinct from new."userId"::text
     or token_campaign_id::text is distinct from new."campaignId"::text
     or token_image_hash is distinct from new."imageHash"
     or token_file_size is distinct from new.size
     or token_content_type is distinct from new.type
     or token_image_width < 540
     or token_image_height < 720
     or token_score < 0.3 then
    raise exception using errcode = '42501', message = 'La vérification de cette preuve a expiré ou ne correspond plus à son fichier.';
  end if;

  update public.proof_prevalidation_tokens
     set used_at = now()
   where token = new."validationToken"::uuid;

  return new;
end;
$$;

-- 2. Fonction de vérification d'éligibilité (check_proof_submission)
create or replace function public.check_proof_submission(submitted_image_hash text)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  current_user_id uuid := auth.uid();
  profile_status text;
  is_suspended boolean;
  suspension_until timestamptz;
  daily_count integer;
  weekly_count integer;
begin
  if current_user_id is null then
    return jsonb_build_object('allowed', false, 'message', 'Connectez-vous pour soumettre une preuve.');
  end if;

  if public.is_staff() then
    return jsonb_build_object('allowed', true);
  end if;

  select status into profile_status from public.users where id = current_user_id;
  if profile_status is distinct from 'active' then
    return jsonb_build_object('allowed', false, 'message', 'Votre compte doit être vérifié et actif pour soumettre une preuve.');
  end if;

  select coalesce(ua.is_suspended, false), ua.suspension_until
    into is_suspended, suspension_until
    from public.user_abuse_tracking ua where ua.user_id = current_user_id;

  if coalesce(is_suspended, false)
     and (suspension_until is null or suspension_until > now()) then
    return jsonb_build_object('allowed', false, 'message', 'Votre compte est suspendu. Vous ne pouvez pas soumettre de preuve pour le moment.');
  end if;

  perform pg_advisory_xact_lock(hashtext(current_user_id::text));

  select greatest(
    (select count(*)::integer from public.abuse_activity_log
      where user_id = current_user_id and action_type = 'proof' and created_at >= date_trunc('day', now())),
    (select count(*)::integer from public.proofs
      where "userId"::text = current_user_id::text and "submittedAt" >= date_trunc('day', now()))
  ) into daily_count;

  select greatest(
    (select count(*)::integer from public.abuse_activity_log
      where user_id = current_user_id and action_type = 'proof' and created_at >= now() - interval '7 days'),
    (select count(*)::integer from public.proofs
      where "userId"::text = current_user_id::text and "submittedAt" >= now() - interval '7 days')
  ) into weekly_count;

  if daily_count >= 5 then
    return jsonb_build_object('allowed', false, 'message', 'La limite quotidienne de 5 preuves est atteinte.');
  end if;

  if weekly_count >= 50 then
    return jsonb_build_object('allowed', false, 'message', 'La limite hebdomadaire de 50 preuves est atteinte.');
  end if;

  if submitted_image_hash is not null and exists (
    select 1 from public.abuse_activity_log
      where user_id = current_user_id and action_type = 'proof'
        and content_hash = submitted_image_hash and created_at >= now() - interval '24 hours'
  ) then
    return jsonb_build_object('allowed', false, 'message', 'Cette image a déjà été soumise au cours des dernières 24 heures.');
  end if;

  return jsonb_build_object('allowed', true);
end;
$$;

-- 3. Trigger d'enregistrement de l'activité (log_proof_activity)
create or replace function public.log_proof_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.is_staff() or auth.role() = 'service_role' then
    return new;
  end if;

  insert into public.abuse_activity_log (user_id, action_type, content_hash, reference_id)
  values (new."userId"::uuid, 'proof', new."imageHash", new.id::text);

  return new;
end;
$$;

-- 4. Trigger d'enregistrement des rejets (record_proof_rejection)
create or replace function public.record_proof_rejection()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  ai_score numeric;
begin
  if old.status is distinct from 'rejected' and new.status = 'rejected' then
    ai_score := nullif(new."aiAnalysis"->>'confidence', '')::numeric / 100;
    perform public.record_user_violation(
      new."userId"::uuid,
      'rejected_submission',
      ai_score,
      coalesce(new."rejectionReason", new."aiAnalysis"->>'reason', 'Preuve rejetée'),
      new.id::text
    );
  end if;

  return new;
end;
$$;

-- 5. Sécurisation des politiques RLS de public.proofs
drop policy if exists "proofs_select_self_or_staff" on public.proofs;
create policy "proofs_select_self_or_staff"
on public.proofs for select
to authenticated
using ("userId"::text = auth.uid()::text or public.is_staff());

drop policy if exists "proofs_insert_self_or_staff" on public.proofs;
create policy "proofs_insert_self_or_staff"
on public.proofs for insert
to authenticated
with check ("userId"::text = auth.uid()::text or public.is_staff());

drop policy if exists "proofs_update_self_or_staff" on public.proofs;
create policy "proofs_update_self_or_staff"
on public.proofs for update
to authenticated
using ("userId"::text = auth.uid()::text or public.is_staff())
with check ("userId"::text = auth.uid()::text or public.is_staff());

drop policy if exists "proofs_delete_self_or_staff" on public.proofs;
create policy "proofs_delete_self_or_staff"
on public.proofs for delete
to authenticated
using ("userId"::text = auth.uid()::text or public.is_staff());
