# Plan de migration Sika Ads vers une place de marché UGC

## 1. Objectif et périmètre

Faire évoluer Sika Ads vers trois espaces accessibles depuis **un seul compte utilisateur**, avec un seul espace métier principal actif par compte :

- **Diffuseur** : partage les campagnes et continue d'être rémunéré selon les preuves et les vues validées.
- **Créateur** : reçoit des affectations, livre des contenus UGC et déclare leur publication.
- **Organisation** : prépare des briefs, commande des contenus et lance des campagnes.

Les profils **Créateur**, **Diffuseur** et **Organisation** sont exclusifs. L'utilisateur choisit son espace à l'inscription, puis utilise un formulaire de connexion commun ; il est redirigé vers le tableau de bord correspondant. Les rôles d'équipe `ADMIN` et `MODERATOR`, ainsi que les rôles `owner` / `manager` / `viewer` au sein d'une organisation, restent distincts du profil principal. Les comptes existants dont les données indiquent plusieurs espaces choisissent leur profil au prochain accès sans perdre leurs données. Un changement de profil est proposé depuis le compte et bloqué lorsqu'il laisserait des opérations ou une organisation sans responsable.

## 2. Décision métier confirmée : inscription Organisation

À l'inscription, le choix **Organisation** ouvre un formulaire qui recueille :

- nom de l'entreprise ;
- secteur d'activité ;
- ville ;
- téléphone ;
- e-mail professionnel.

Après authentification, la soumission appelle `create_organization`. L'organisation est créée avec le statut opérationnel **`active`** et un statut de revue **`pending`** ; l'utilisateur devient son `owner`, et l'organisation apparaît dans la file de validation du dashboard administrateur. Les comptes existants peuvent demander un changement d'espace depuis leur profil ; le changement est bloqué si la personne est encore propriétaire d'une organisation ou a des missions créateur en cours.

La connexion reste commune aux trois profils. Le compte garde un seul profil métier principal ; les anciennes données non sélectionnées sont conservées, mais leurs actions ne sont plus accessibles depuis l'espace actif. L'organisation peut préparer, soumettre et financer ses briefs pendant que la revue admin est en attente. L'approbation admin confirme la revue, mais n'est pas un préalable aux opérations. En cas de rejet après examen, l'organisation passe à `suspended` et ses nouveaux briefs et financements sont bloqués.

Les briefs peuvent être enregistrés en `draft` pendant leur préparation. Le passage à `pending_payment` les rend prêts pour le paiement. Le rejet ne doit pas annuler automatiquement les briefs ou campagnes déjà financés ; le traitement des opérations en cours et des fonds séquestrés reste manuel, sans remboursement automatique.

### Écart à résoudre entre le besoin et le SQL actuel

La migration `001_marketplace_migration.sql` crée actuellement :

- une organisation avec le statut opérationnel `pending` dans `create_organization` ;
- aucun champ distinct pour le résultat de la revue administrative ;
- les champs `name`, `phone` et `email`, mais pas `sector` ni `city` ;
- une fonction `create_organization(p_name, p_phone, p_email)` à trois paramètres.

Il faut donc faire évoluer le schéma et l'appel RPC avant de considérer ce parcours terminé :

1. Ajouter `sector` et `city` à `organizations`.
2. Ajouter un champ séparé tel que `verification_status` (`pending`, `approved`, `rejected`) pour ne pas confondre la revue administrative avec le statut opérationnel `active` / `suspended`.
3. Étendre `create_organization` pour recevoir et enregistrer les cinq champs, créer l'organisation `active` avec `verification_status = 'pending'`, puis son membre `owner`.
4. Protéger `verification_status` contre les modifications par le propriétaire ; seules les actions admin autorisées peuvent approuver ou rejeter.
5. Lors d'un rejet, changer de façon atomique `verification_status` à `rejected` et `status` à `suspended`. Renforcer les politiques RLS et fonctions métier pour bloquer la création de nouveaux briefs et le financement.
6. Adapter le formulaire, le service RPC, les types, les messages d'interface et le dashboard admin.
7. Exécuter `003_organization_review.sql` après `001` sur une copie de la base pour la revue des organisations.
8. Exécuter `004_creator_profile_review.sql` après `001` sur une copie de la base pour la revue des demandes créateur ; cette migration est indépendante de `003`.
9. Exécuter `005_brief_wizard_and_payments.sql` après `001` et `003`, puis vérifier devis, financement et ouverture du brief après confirmation Gombo.

La décision retenue est **activation opérationnelle immédiate avec revue admin a posteriori**. La revue en attente ne bloque pas le paiement ; un rejet suspend l'organisation et bloque les nouvelles opérations. Cette règle doit être garantie côté base, pas seulement par l'affichage de l'interface.

## 3. État de départ constaté dans le dépôt

Des premiers éléments du marché UGC sont déjà présents dans l'arborescence :

- `views/organization/OrganizationDashboard.tsx`, `OrganizationBriefs.tsx`, `OrganizationBriefDetail.tsx` et `OrganizationAssets.tsx` ;
- `services/marketplace/organizationService.ts` ;
- `hooks/useActiveOrganization.ts` ;
- les routes de l'espace Organisation dans `App.tsx` et les liens de navigation dans `components/Layout.tsx`.

Le dépôt contient désormais l'onboarding organisation et les écrans admin de listes/dossiers organisations et créateurs. `003_organization_review.sql` ajoute la revue des organisations ; `004_creator_profile_review.sql` ajoute le RPC et les métadonnées pour approuver ou refuser les demandes créateur. `007_creator_social_profiles.sql`, à appliquer après `006`, stocke le pays, les vues moyennes déclarées et un ou plusieurs profils sociaux, avec revue manuelle par l'administration. `008_creator_single_phone.sql` fait du numéro Mobile Money enregistré sur le compte l'unique numéro du créateur. `009_organization_members_and_invitations.sql` ajoute les invitations par e-mail, la gestion sécurisée des rôles organisation et le transfert de propriété à l'acceptation.

Le dépôt contient des changements locaux non finalisés. Toute mise en œuvre devra préserver ces modifications et travailler avec les fichiers actuels sans écraser de changements existants.

## 4. Parcours et vues à livrer

### 4.1 Espace Organisation

- **Inscription Organisation** : formulaire des cinq champs depuis la sélection de profil ; un formulaire de création reste disponible dans le dashboard si un compte est passé vers Organisation sans fournir ses coordonnées d'entreprise.
- **Tableau de bord Organisation** : sélection de l'organisation active, résumé des briefs, contenus, campagnes et dépenses.
- **Gestion des membres** : afficher les membres et leurs rôles `owner`, `manager`, `viewer`.
- **Mes briefs** : création, brouillon, édition autorisée, passage à `pending_payment`, suivi du paiement et des statuts.
- **Lancer un brief** : assistant mobile en six étapes (objectif, contenu et consignes, créateurs et tarif, délais, droits, récapitulatif/paiement). Le devis est retourné par `quote_brief_total`; l'interface l'affiche sans recalculer la commission. Les briefs incomplets peuvent rester en `draft`.
- **Paiement d'un brief** : Gombo Mobile Money (Yas/Moov). La fonction serveur fixe le montant depuis `briefs.total_due`, vérifie l'appartenance à l'organisation et associe les références de transaction. Le webhook ou la vérification serveur appelle `fund_brief`; aucune confirmation côté navigateur ne peut ouvrir un brief.
- **Détail d'un brief** : paramètres, créateurs affectés, livraisons, commentaires, actions d'approbation ou de demande de modifications.
- **Bibliothèque de contenus** : contenus UGC approuvés et visuels importés, état de modération, déclaration des droits et expiration de licence.
- **Campagnes de l'organisation** : choisir un contenu approuvé ou téléverser un visuel, financer puis consulter les performances.

L'interface ne doit pas laisser entendre que la revue admin est obligatoire avant activation ou paiement. Elle doit afficher distinctement le statut opérationnel de l'organisation et son statut de revue. Les états `draft` et `pending_payment` restent distincts : un brouillon n'est pas financé, un brief soumis au paiement peut suivre le processus normal de financement. Une organisation rejetée/suspendue ne peut pas créer de nouveaux briefs ni en financer.

### 4.2 Espace Créateur

- Demande et statut d'activation du rôle Créateur.
- Briefs ouverts et détails des exigences, tarifs, échéances et licences.
- Affectations reçues : accepter ou refuser.
- Livraison de contenus et gestion des versions/révisions.
- Déclaration des publications et consultation de leur vérification.
- Suivi des deux étapes de rémunération, sans afficher la part finale comme disponible avant satisfaction des conditions.

Fonctions SQL principales : `respond_to_assignment`, `submit_ugc`, `review_submission`, `submit_publication`, `review_publication`, `release_creator_final`.

### 4.3 Espace Diffuseur

- Préserver le marché de campagnes, les preuves, l'historique et le portefeuille existants.
- Remplacer progressivement « ambassadeur » par « diffuseur » dans les libellés concernés.
- Faire partager `/c/<short_code>`, rediriger vers la destination et enregistrer le clic.
- Remplacer les crédits de soldes et débits de budgets directs par `credit_diffuser_for_proof`.
- Garder la formule métier actuelle de conversion des vues en FCFA, en transmettant le montant calculé à la fonction SQL.

### 4.4 Administration

La section de revue des organisations et le répertoire des créateurs sont présents dans le dashboard administrateur :

- **File / liste des organisations** : afficher en priorité les revues `pending`, avec recherche et filtres par statut de revue, statut opérationnel, date et ville ; afficher nom, secteur, propriétaire, date de création et statuts ; ouvrir le dossier.
- **Détail de revue** : identité complète (nom, secteur, ville, téléphone et e-mail professionnel), propriétaire et membres, briefs et paiements, campagnes et contenus liés, éléments de vérification et historique d'audit.
- **Décision admin** : actions explicites **Approuver** ou **Rejeter**, avec confirmation et motif obligatoire pour un rejet. L'approbation marque la revue `approved` sans autre changement opérationnel. Le rejet marque la revue `rejected`, suspend l'organisation et bloque côté base les nouveaux briefs et financements.
- **Navigation et accès** : les entrées sont réservées aux administrateurs et les décisions sont protégées côté base.

La création est immédiatement opérationnelle (`status = active`) même si la revue est `pending`. La décision admin porte sur la revue et, en cas de rejet, déclenche la suspension. Un rejet ne supprime pas l'organisation et ne déclenche pas de remboursement automatique des montants déjà financés.

Étendre aussi l'administration pour les rôles Créateur, la modération des contenus, la vérification des publications, les domaines interdits, les paramètres de plateforme et le rapprochement du grand livre.

## 5. Règles techniques et financières

1. Les opérations sensibles passent par les fonctions SQL prévues ; le client ne modifie pas directement soldes, gains ou budgets.
2. Appels importants : `create_organization`, `fund_brief`, `assign_creator`, `review_submission`, `fund_campaign`, `credit_diffuser_for_proof`.
3. Les écritures du grand livre sont équilibrées, idempotentes et immuables. Toute correction se fait par écriture inverse.
4. `fund_brief` vérifie le statut opérationnel de l'organisation : la revue `pending` ne bloque pas le financement, mais une organisation rejetée (`suspended`) ne peut plus financer. La règle doit aussi empêcher la création de nouveaux briefs après suspension.
5. Les politiques RLS des anciennes tables (`users`, `proofs`, `campaigns`, `withdrawals`) restent à vérifier séparément ; 001 ne les remplace pas.
6. Les livraisons et preuves des créateurs doivent utiliser un stockage privé et des URLs signées.
7. Modération de contenu, légende et URL doit être raccordée aux garde-fous d'activation définis dans `002_optional_hardening.sql`.

## 6. Phasage d'exécution

### Phase 0 — Confirmer le schéma et préparer la base

- Déterminer si la migration 001 a déjà été appliquée sur chaque environnement et exécuter 003 après 001.
- Sauvegarder la base et tester sur une copie Supabase.
- Confirmer les valeurs de commission et de paiement 70/30.
- Exécuter et valider `003_organization_review.sql`, qui ajoute `sector`, `city`, la revue administrative, le RPC de décision et les garde-fous opérationnels.
- Exécuter et valider `004_creator_profile_review.sql`, qui ajoute l'approbation/refus admin des demandes créateur et protège les changements de statut.
- Vérifier RLS, doublons de preuves, données migrées, Storage et fonctions de paiement.

**Sortie attendue :** schéma compatible avec les cinq champs, statut opérationnel et statut de revue séparés, décision admin sécurisée, testé sur une copie.

### Phase 1 — Finaliser les profils, l'inscription et la validation admin

- Ajouter la page de sélection Diffuseur / Créateur / Organisation et les formulaires adaptés, tout en gardant une connexion commune.
- Enregistrer un profil principal exclusif et créer le rôle marketplace ou l'organisation après authentification/confirmation de l'e-mail.
- Ajouter le parcours de sélection du profil au premier accès pour les anciens comptes ambigus ; conserver leurs données sans cumuler leurs espaces actifs.
- Ajouter un changement de profil depuis le compte, avec blocage des changements qui laisseraient une mission créateur ou la propriété d'une organisation sans responsable.
- Créer l'organisation avec `status = active`, `verification_status = pending` et son membre `owner` dans la même opération RPC.
- Actualiser la sélection d'organisation et le dashboard immédiatement après création.
- Remplacer le message d'attente de validation bloquante par une confirmation d'activation, en indiquant que la revue admin peut se faire après création.
- Créer la file admin des organisations à examiner et les vues liste et détail.
- Ajouter les décisions Approuver/Rejeter, avec confirmation, motif de rejet et journalisation.
- Garantir qu'un rejet suspend l'organisation et bloque ses nouveaux briefs/financements sans annuler automatiquement les opérations déjà financées.
- Ajouter les routes et l'entrée dédiée « Validation des organisations » dans la navigation admin ; protéger l'accès et les décisions.

**Sortie attendue :** un utilisateur connecté crée et utilise immédiatement son espace entreprise ; un admin peut ensuite examiner, approuver ou rejeter chaque organisation depuis le dashboard.

### Phase 2 — Sécuriser et finaliser les briefs

- Adapter l'assistant existant en six étapes et enregistrer les détails créatifs dans `content_requirements`.
- Utiliser `quote_brief_total` pour afficher le total calculé côté base ; confirmer que le montant demandé à Gombo provient de `briefs.total_due`.
- Conserver la sauvegarde en `draft` et créer les briefs à financer en `pending_payment`.
- Déployer les Edge Functions de paiement du brief et raccorder le webhook Gombo à `fund_brief`.
- Confirmer qu'un brief ne passe à `open` qu'après confirmation serveur et qu'il est visible aux créateurs actifs.

**Sortie attendue :** brouillon éditable, financement protégé côté base et ouverture après paiement vérifié.

### Phase 3 — Livrer le parcours Créateur

- Finaliser les briefs ouverts, les affectations, les livraisons et les révisions.
- Ajouter la déclaration de publication et la vérification par l'équipe.
- Afficher le versement de l'étape 1 après validation et l'étape 2 après vérification des publications et de leur durée.

**Sortie attendue :** parcours complet avec transitions de statut et paiements conformes.

### Phase 4 — Finaliser les campagnes Organisation et la diffusion

- Permettre la création de campagne depuis un asset UGC approuvé ou un upload avec droits déclarés.
- Raccorder financement, modération et activation de campagne.
- Implémenter `/c/<short_code>` et le suivi de clic.
- Migrer la rémunération des preuves vers `credit_diffuser_for_proof`.

**Sortie attendue :** campagne conforme aux droits/licences, partageable et financièrement rapprochée.

### Phase 5 — Modération et outils d'administration

- Ajouter les outils de suivi des organisations, créateurs, briefs, actifs créatifs et publications.
- Permettre à un ADMIN d'approuver ou de refuser avec motif les demandes de rôle créateur depuis leur fiche ; le refus suspend le rôle.
- Rendre visibles les motifs de refus, statuts et historique d'actions.
- Ajouter les vues de grand livre et `v_ledger_user_balance_check`.

**Sortie attendue :** l'équipe peut superviser les opérations sans écriture directe non traçable.

### Phase 6 — Durcissement et mise en production

- Tester les parcours et les règles RLS sur une préproduction.
- Confirmer qu'aucun ancien chemin applicatif ne met directement à jour soldes ou budgets.
- Appliquer les blocs adaptés de `002_optional_hardening.sql` après vérification des impacts.
- Examiner les campagnes sans `creative_asset_id`, soldes négatifs, `users.dailyCount` et le type de `proof_prevalidation_tokens.campaign_id`.
- Déployer progressivement et surveiller erreurs, notifications, paiements et écarts ledger.

**Sortie attendue :** garde-fous de 002 actifs et parcours de production opérationnels.

## 7. Tests d'acceptation

- Une nouvelle inscription Organisation crée un espace entreprise sans imposer une deuxième connexion.
- Un utilisateur existant peut demander le passage à Organisation depuis son compte, sans créer un deuxième compte.
- Un utilisateur ne peut pas conserver simultanément les espaces Diffuseur et Créateur actifs.
- Un ancien compte ambigu choisit son espace au premier accès, sans suppression de données.
- Le formulaire enregistre les cinq champs et crée l'utilisateur comme `owner`.
- L'organisation est opérationnelle immédiatement (`active`) et apparaît dans la file admin avec la revue `pending`.
- Une organisation en revue `pending` peut créer et financer des briefs.
- L'approbation admin marque la revue `approved` sans interrompre l'organisation.
- Le rejet admin marque la revue `rejected`, suspend l'organisation et bloque la création de nouveaux briefs et leur financement.
- Un rejet ne supprime ni n'annule automatiquement les briefs/campagnes déjà financés ; aucun remboursement automatique n'est exécuté.
- La liste admin permet de retrouver une organisation et d'ouvrir son détail ; les utilisateurs non autorisés ne peuvent accéder ni aux vues ni aux données administratives.
- Le propriétaire peut créer un brief en `draft`, le modifier et le soumettre au paiement.
- Un paiement non confirmé ne finance pas le brief ; une confirmation vérifiée appelle `fund_brief` une seule fois.
- Un brief financé passe à `open`; un brief non financé ne devient pas visible comme brief ouvert.
- Les membres `viewer` ne peuvent pas effectuer les opérations de gestion réservées à `owner`/`manager`.
- Les contenus refusés, les licences expirées et les URLs bloquées ne peuvent pas être activés en campagne.
- Une preuve diffuseur ou un versement créateur ne peut être payé deux fois.
- Aucun groupe ledger n'est déséquilibré et les soldes rapprochent les écritures prévues.

## 8. Hors périmètre initial

- Candidatures ouvertes des créateurs et affectation automatique.
- Litiges, remboursements automatiques et expiration automatique des licences.
- Facturation avancée.
- Vérification préalable obligatoire d'une organisation avant son activation.
- Analyse complète des obligations de paiement, fiscalité et données personnelles au Togo.

## 9. Références dans le dépôt

- `README_MIGRATION.md`
- `001_marketplace_migration.sql`
- `002_optional_hardening.sql`
- `003_organization_review.sql`
- `004_creator_profile_review.sql`
- `005_brief_wizard_and_payments.sql`
- `App.tsx`
- `types.ts`
- `components/Layout.tsx`
- `views/organization/OrganizationDashboard.tsx`
- `views/organization/OrganizationBriefs.tsx`
- `views/organization/OrganizationBriefDetail.tsx`
- `views/organization/OrganizationAssets.tsx`
- `services/marketplace/organizationService.ts`
- `views/organization/OrganizationBriefPaymentModal.tsx`
- `supabase/functions/gombo-create-brief-deposit/index.ts`
- `supabase/functions/validate-brief-payment/index.ts`
- `supabase/functions/_shared/briefPayments.ts`
- `hooks/useActiveOrganization.ts`
- `views/admin/AdminPanel.tsx`
