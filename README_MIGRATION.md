# Sika Ads – Migration vers une place de marché UGC

## 1. Objectif

Faire évoluer la plateforme d'un modèle à deux acteurs (annonceur ↔ ambassadeurs) vers une place de marché à trois :

| Acteur | Rôle | Rémunération |
|---|---|---|
| **Organisation** (entreprise) | Publie des briefs et des campagnes, finance | Paie |
| **Créateur** | Produit un contenu pour un brief et le publie sur ses propres réseaux | Forfait par brief (publication incluse) |
| **Diffuseur** (ancien ambassadeur) | Partage les contenus des campagnes | Aux vues (mécanisme existant) |

Une organisation peut lancer une campagne de **deux façons** : avec un contenu validé issu d'un brief, ou avec son propre visuel préconçu. Dans les deux cas, la campagne pointe vers un `creative_asset`, et le côté diffuseurs ne change pas.

## 2. Fichiers

| Fichier | Rôle |
|---|---|
| `001_marketplace_migration.sql` | Migration principale (additive, transactionnelle, à exécuter **une seule fois**) |
| `002_optional_hardening.sql` | Durcissement optionnel, **à appliquer après adaptation de l'application** |
| `rollback_001.sql` | Retour arrière (001 et 002) |
| `README_MIGRATION.md` | Ce document |

## 3. Avant d'exécuter

1. **Sauvegarde** de la base, ou mieux : exécution d'abord sur une branche / copie Supabase.
2. **Valeurs à confirmer** (table `platform_settings`, modifiables à tout moment) :
   - `platform_commission_pct` = **10** : valeur par défaut que j'ai choisie, **à valider**.
   - `creator_stage1_pct` = **70** : part versée au créateur à la validation du contenu (30 % après publication).
3. **Vérifier la RLS existante** de `users`, `proofs`, `campaigns`, `withdrawals` : la migration ne la modifie pas (voir section 10).
4. Exécuter `001`, puis les vérifications de la section 13.

## 4. Nouvelles tables

| Table | Contenu |
|---|---|
| `organizations`, `organization_members` | Entreprises et leurs membres (`owner` / `manager` / `viewer`) |
| `user_roles` | Rôles cumulables `creator` et `diffuser` (statut `pending` / `active` / `suspended`) |
| `briefs` | Brief : tarif par créateur, nombre de créateurs, consignes, durée minimale en ligne, révisions incluses, licence |
| `brief_assignments` | Affectation d'un créateur à un brief, avec le tarif figé et les deux versements |
| `ugc_submissions` | Livraisons du créateur, par version |
| `creator_publications` | Preuves de publication du créateur sur ses réseaux |
| `creative_assets` | **Source unique des contenus diffusables** (`source` = `brief` ou `upload`) |
| `ledger_entries` | Grand livre en **ajout seulement** |
| `platform_settings` | Paramètres (commission, répartition 70/30) |
| `blocked_domains` | Domaines interdits dans les liens de campagne |

La vue `v_ledger_user_balance_check` compare `users.balance` au grand livre.

## 5. Colonnes ajoutées aux tables existantes

Aucune colonne n'est supprimée ou modifiée.

**`campaigns`** : `organization_id`, `brief_id` (vide = visuel préconçu), `creative_asset_id`, `caption` (légende), `short_code` (lien court `/c/<code>`), `moderation_status`, `moderation_reason`, `locked_at`.

**`proofs`** : `earned_amount`, `earned_at`, `ledger_group_id` (gain de la preuve et lien avec le grand livre).

**Contraintes ajoutées sur l'existant** :
- `users.balance >= 0` et `campaigns."remainingBudget" >= 0` (en `NOT VALID` : contrôlent les nouvelles écritures sans bloquer les données actuelles).
- Index unique `proofs_one_active_per_campaign_key` : une preuve non rejetée par diffuseur et par campagne. Il n'est **pas créé** si des doublons existent déjà (un message `NOTICE` l'indique).

## 6. Parcours et fonctions

Les écritures sensibles passent par des fonctions SQL (`SECURITY DEFINER`) qui contrôlent le rôle de l'appelant.

| Étape | Fonction | Qui peut l'appeler |
|---|---|---|
| Créer une organisation (statut `pending`, l'équipe l'active) | `create_organization` | Tout utilisateur connecté |
| Financer un brief (séquestre + commission) | `fund_brief` | Serveur ou ADMIN |
| Affecter un créateur | `assign_creator` | Équipe, ou membre `owner`/`manager` de l'organisation |
| Accepter / refuser | `respond_to_assignment` | Le créateur concerné |
| Livrer un contenu | `submit_ugc` | Le créateur concerné |
| Valider / demander des modifications | `review_submission` | Équipe, ou `owner`/`manager` de l'organisation |
| Déclarer une publication | `submit_publication` | Le créateur concerné |
| Vérifier une publication | `review_publication` | Équipe (ADMIN / MODERATOR) |
| Verser le solde du créateur | `release_creator_final` | Serveur ou ADMIN |
| Financer une campagne | `fund_campaign` | Serveur ou ADMIN |
| Rémunérer un diffuseur pour une preuve validée | `credit_diffuser_for_proof` | Serveur ou ADMIN |

**Vie d'un brief** : `draft` → `pending_payment` → `open` (après `fund_brief`) → `in_progress` (premier créateur accepté) → `completed`.

**Paiement du créateur en deux temps**
1. À la validation du contenu par l'organisation : 70 % du tarif, versé automatiquement par `review_submission`.
2. Après publication : le solde est versé quand `release_creator_final` constate au moins `min_posts` publications validées par l'équipe **et** restées en ligne `min_days_online` jours.

## 7. Règles garanties par la base

- Un créateur ne peut pas être rémunéré comme diffuseur sur son propre contenu ; un membre d'une organisation ne peut pas diffuser sa propre campagne.
- Un contenu de campagne doit appartenir à l'organisation de la campagne ; s'il provient d'un brief, ce doit être le brief indiqué.
- Un contenu uploadé exige une déclaration de droits horodatée (`rights_declared*`).
- Un brief n'accepte jamais plus de `max_creators` affectations actives.
- Le nombre de révisions est plafonné (`included_revisions`, 2 par défaut).
- La commission est **imposée** par la plateforme ; l'organisation ne peut pas la modifier, ni les champs de paiement du brief.
- Une organisation ne peut pas changer elle-même son statut.
- Les URL de légende et de publication doivent être en `http(s)` et hors liste `blocked_domains` (sous-domaines compris).
- Une image de preuve créateur déjà utilisée ne peut pas être resoumise (hachage unique).
- Le grand livre refuse tout `UPDATE` / `DELETE`.
- Idempotence : un même événement monétaire (même référence) ne peut être inscrit qu'une fois.

## 8. Reprise des données existantes

- **Diffuseurs** : chaque utilisateur `AMBASSADOR` reçoit le rôle `diffuser` actif. `users.role` n'est pas modifié (le renommage peut se faire dans l'interface).
- **Organisations** : créées à partir de `advertiserId` > e-mail > téléphone > nom (insensible à la casse), donc « Boutique A » avec `A@x.com` et `a@x.com` donne une seule organisation. Les campagnes sans annonceur vont dans « Sika Ads (campagnes internes) ». Un annonceur qui a un compte en devient `owner`.
- **Contenus** : chaque ancienne campagne reçoit un `creative_asset` de source `upload` (visuel = `imageUrl`). La modération est `approved` si la campagne est active, en pause ou terminée, sinon `pending`. La déclaration de droits est **présumée** pour l'historique.
- **Liens courts** : un `short_code` est généré pour chaque campagne.
- **Soldes d'ouverture** : les soldes `users.balance` et les `remainingBudget` des campagnes actives ou en pause et déjà payées sont inscrits dans le grand livre, avec une contrepartie `external`.

## 9. Grand livre

Chaque opération est un **groupe d'écritures dont la somme vaut 0**. Compartiments : `external` (argent hors plateforme), `brief_escrow`, `campaign_escrow`, `user_balance`, `platform_revenue`.

Exemple, un brief de 2 créateurs à 20 000 FCFA, commission 10 % :

```
fund_brief       external -44 000 | brief_escrow +40 000 | platform_revenue +4 000
étape 1 (70 %)   brief_escrow -14 000 | user_balance(créateur) +14 000
étape 2 (30 %)   brief_escrow  -6 000 | user_balance(créateur)  +6 000
```

Pour rester compatible, les fonctions mettent aussi à jour `users.balance` et `totalEarned`. **Tant que l'ancien code modifie ces colonnes sans passer par les fonctions, `v_ledger_user_balance_check` affichera des écarts** : c'est voulu, c'est le détecteur.

Pas de remboursement automatique : un brief annulé ou partiellement utilisé laisse son séquestre en place ; il se corrige par une écriture inverse faite par un admin.

## 10. Sécurité (RLS)

Toutes les nouvelles tables ont la RLS activée.

- Chaque acteur ne lit que ses propres données (organisation : ses briefs, livraisons, campagnes ; créateur : ses affectations ; diffuseur : ses écritures).
- Les créateurs actifs voient les briefs `open` (visibilité seulement : l'affectation reste manuelle).
- `ledger_entries` : lecture seule, droits d'écriture retirés aux clients. L'organisation voit les écritures de ses briefs et campagnes, sauf les gains individuels.
- Les fonctions internes ne sont pas appelables depuis l'API ; les fonctions métier le sont, avec contrôle de rôle à l'intérieur.

**À vérifier dans ton projet** : la RLS de `users`. Sur mon banc d'essai (sans RLS sur les anciennes tables), un utilisateur pouvait s'attribuer un solde de 1 000 000 FCFA. Le bloc A de `002` ferme cette faille côté base ; vérifie aussi tes politiques existantes.

## 11. Migration 002 (optionnelle)

À appliquer **après** avoir adapté l'application, car elle peut refuser des écritures de l'ancien code. Chaque bloc est indépendant et la migration peut être relancée.

- **A.** Protège `role`, `status`, `balance`, `totalEarned`, `referralEarnings`, `referralCount` : seuls le serveur, l'équipe et les fonctions de 001 peuvent les modifier.
- **B.** Activation d'une campagne : contenu modéré, diffusion autorisée, licence non expirée, campagne modérée, URL autorisée. Une fois active, légende, URL, contenu, titre et description sont **verrouillés** (sauf équipe Sika Ads). Rend aussi `creative_asset_id` obligatoire : **l'ancien code qui crée une campagne sans contenu échouera.**
- **C.** (commenté) Validation des contraintes `NOT VALID` de 001, après correction d'éventuels soldes négatifs.
- **D.** Corrections de l'ancien schéma : suppression de `users."dailyCount"` si elle est inutilisée, et `proof_prevalidation_tokens.campaign_id` converti en `text` avec clé étrangère.

## 12. Tests réalisés

J'ai exécuté les scripts sur un **PostgreSQL 16 local**, avec ton schéma de départ, quelques données d'ancien format et une simulation des rôles Supabase (`authenticator` → `authenticated`, `service_role`). Vérifié :

- reprise des données (organisations, contenus, soldes d'ouverture) et refus d'une seconde exécution ;
- parcours complet organisation → brief → financement → créateur → validation → publication → solde, puis campagne → preuve → rémunération du diffuseur ;
- tentatives de fraude : auto-activation, commission trichée, financement par un client, rôle créateur actif d'office, contenu d'une autre organisation, auto-diffusion, doublon de preuve, double paiement, dépassement de budget, URL bloquée, écriture directe dans le grand livre ;
- somme du grand livre = 0, aucun séquestre négatif, aucun groupe déséquilibré ;
- script 002 (et sa relance) et retour arrière suivi d'une réapplication.

**Non testé** : ton projet Supabase réel (politiques RLS existantes, Storage, Gombo), ni la charge. Fais d'abord un essai sur une branche.

## 13. Vérifications après migration

```sql
-- Toutes les campagnes ont une organisation et un contenu (attendu : 0)
SELECT count(*) FROM campaigns WHERE organization_id IS NULL OR creative_asset_id IS NULL;
-- Le grand livre est équilibré (attendu : 0)
SELECT coalesce(sum(amount), 0) FROM ledger_entries;
-- Écarts entre l'ancien compteur et le grand livre
SELECT * FROM v_ledger_user_balance_check;
-- Doublons de preuves ayant empêché l'index unique (attendu : 0 ligne)
SELECT "userId", "campaignId", count(*) FROM proofs
WHERE "campaignId" IS NOT NULL AND status <> 'rejected' GROUP BY 1, 2 HAVING count(*) > 1;
```

## 14. Ce qui n'est pas inclus (travail côté application)

- **Redirection** `/c/<short_code>` vers `targetUrl`, avec écriture dans `campaign_clicks` ; les diffuseurs doivent partager ce lien et non l'URL brute.
- **Remplacer** les chemins de code qui créditent un solde, financent une campagne ou décrémentent `remainingBudget` par `credit_diffuser_for_proof` et `fund_campaign`. Ne pas appeler les deux : le budget serait décompté deux fois.
- **Montant du diffuseur** : `credit_diffuser_for_proof` reçoit le montant en paramètre ; la formule vues → FCFA reste dans ton code existant.
- **Buckets Storage** pour les livraisons et preuves créateur (accès privé, URLs signées).
- **Modération** des contenus uploadés et des légendes (réutiliser ton scoring IA) : la base ne fait que l'imposer à l'activation (002).
- **Notifications** (nouveau brief, contenu à valider, paiement) via la table `notifications` existante.
- **Candidatures** des créateurs, validation automatique si l'organisation ne répond pas, litiges, remboursement de séquestre, expiration automatique des licences, factures : prévus pour plus tard.
- **Libellés** « ambassadeur » → « diffuseur » dans l'interface.
- **Conformité** : paiements, fiscalité et données personnelles (pièces d'identité, adresses IP des clics) à vérifier pour le Togo.

## 15. Retour arrière

`rollback_001.sql` supprime les nouvelles tables, fonctions, colonnes et triggers (y compris ceux de 002), sans toucher aux données d'origine. À n'utiliser que si les nouvelles tables ne contiennent encore rien à conserver. Il ne restaure pas `users."dailyCount"` ni le type de `proof_prevalidation_tokens.campaign_id` (bloc D de 002) : restaurer la sauvegarde si besoin.
