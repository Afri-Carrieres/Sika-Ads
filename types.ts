
export enum UserRole {
  AMBASSADOR = 'AMBASSADOR',
  MODERATOR = 'MODERATOR',
  ADMIN = 'ADMIN'
}

export type AccountType = 'diffuser' | 'creator' | 'organization';

export interface Referral {
  id: string;
  name: string;
  phone: string;
  status: 'active' | 'inactive';
  earningsGenerated: number;
  createdAt: string;
}

export interface DailyStats {
  lastSharedDate: string;
  sharedCount: number;
}

export interface User {
  id: string;
  name: string;
  email?: string;
  account_type?: AccountType | null;
  createdAt?: string;
  role: UserRole;
  status: 'pending_verification' | 'active' | 'blocked' | 'rejected';
  balance: number;
  totalEarned: number;
  clicks: number;
  momoNumber: string;
  referralCode: string;
  referralCount: number;
  referralEarnings: number;
  verification_document_path?: string | null;
  verification_submitted_at?: string | null;
  verification_reviewed_at?: string | null;
  verification_reviewed_by?: string | null;
  verification_rejection_reason?: string | null;
  dailyStats?: DailyStats;
}

export interface Campaign {
  id: string;
  title: string;
  description: string;
  imageUrl: string;
  targetUrl?: string | null;
  totalBudget: number;
  remainingBudget: number;
  cpc: number;
  cpv: number;
  category: string;
  status: 'pending' | 'active' | 'completed' | 'paused' | 'rejected' | 'failed';
  advertiserName?: string;
  advertiserPhone?: string;
  advertiserEmail?: string; // ✅ Email pour contact
  paymentStatus?: 'pending' | 'pending_payment' | 'paid' | 'failed';
  paymentReference?: string;
  paymentOperator?: string;
  adminStatus?: 'pending_review' | 'approved' | 'rejected';
  budgetPack?: string;
  priority?: boolean;
  createdBy?: 'user' | 'admin';
  advertiserId?: string;
  createdAt?: any;
  updatedAt?: any;
  // Nouveaux statuts pour validation paiement campagne
  paymentConfirmed?: boolean;
  paymentConfirmedAt?: any;
  paymentConfirmedBy?: string;
  // Statut de paiement pour les campagnes créées par les utilisateurs
  campaignPaymentStatus?: 'pending_payment' | 'payment_received' | 'payment_verified' | 'payment_rejected' | 'payment_failed';
  paymentAmount?: number;
  paymentDate?: string;
  paymentMethod?: string;
  moderationToken?: string;
  // ✅ Champs manquants ajoutés
  platform?: string; // WhatsApp | Facebook | Instagram
  maxAmbassadors?: number; // Nombre d'ambassadeurs estimés
  targetViews?: number; // Vues cibles calculées
  viewsCurrent?: number; // Vues actuelles
  // ✅ Champs de paiement avancés
  internalTransactionRef?: string; // Référence générée en interne (CMP-xxx)
  paymentError?: string; // Message d'erreur en cas d'échec de paiement
  // ✅ Champs Marketplace v2 (001_marketplace_migration.sql)
  organization_id?: string | null;
  brief_id?: string | null;
  creative_asset_id?: string | null;
  caption?: string | null;
  short_code?: string;
  moderation_status?: ModerationStatus;
  moderation_reason?: string | null;
  locked_at?: string | null;
}

export interface AIAnalysis {
  // Champs existants
  fraudAlert: boolean; // Indique si une fraude potentielle a été détectée
  isValid: boolean; // Indique si la preuve semble valide (complémentaire à fraudAlert)
  confidence: number; // Confiance globale de l'IA dans son évaluation (0-100)
  viewsCount: number; // Nombre de vues détectées par l'IA
  reason: string; // Motif détaillé de l'évaluation (pourquoi valide/invalide/fraude)

  // Nouveaux champs pour analyse granulaire
  fraudType?: 'none' | 'photoshop_manipulation' | 'bot_views_pattern' | 'early_deletion_pattern' | 'metadata_mismatch' | 'ui_inconsistency' | 'other_fraud';
  
  // Scores de confiance pour des aspects spécifiques
  imageAuthenticityConfidence?: number; // Confiance que l'image n'a pas été altérée (0-100)
  viewCountDetectionConfidence?: number; // Confiance dans la précision du nombre de vues détecté (0-100)
  platformUICompliance?: number; // Score de conformité de l'interface utilisateur avec la plateforme (0-100)
  videoAuthenticityConfidence?: number; // Confiance dans l'authenticité de la vidéo (0-100)
  videoConsistencyScore?: number; // Score de cohérence entre la capture et la vidéo (0-100)
  
  // Détails des éléments de fraude détectés
  fraudEvidenceDetails?: string[]; // Ex: ["EXIF data missing", "Font mismatch in view count area", "Inconsistent timestamp"]
  
  // Action suggérée à l'administrateur
  suggestedAction?: 'approve' | 'reject' | 'manual_review';
  
  // Horodatage de l'analyse IA
  analysisTimestamp?: string;
}

export interface Proof {
  id: string;
  userId: string;
  userName?: string;
  campaignName: string;
  campaignId?: string;
  fileName: string;
  storagePath: string;
  downloadURL: string;
  size: number;
  type: string;
  // Champs vidéo optionnels
  videoUrl?: string;
  videoStoragePath?: string;
  videoFileName?: string;
  videoSize?: number;
  videoType?: string;
  status: 'pending' | 'validated' | 'rejected';
  aiValidation: boolean;
  submittedAt: string;
  rejectionReason?: string;
  viewsCount?: number;
  aiAnalysis?: AIAnalysis;
  // ✅ Champs Marketplace v2 (001_marketplace_migration.sql)
  earned_amount?: number;
  earned_at?: string | null;
  ledger_group_id?: string | null;
}

export interface Notification {
  id: string;
  title: string;
  message: string;
  type: 'campaign' | 'status' | 'payout' | 'announcement' | 'rejected';
  read: boolean;
  createdAt: string;
}

export interface Withdrawal {
  id: string;
  userId: string;
  userName?: string;
  amount: number;
  type?: string;
  status: string;
  provider?: string;
  phone?: string;
  createdAt: any;
  date?: string; // Kept for backwards compatibility if needed during migration
}

export interface Note {
  id: string;
  title: string;
  content: string;
  createdAt: string;
}

// =====================================================================
// Marketplace UGC v2 (001_marketplace_migration.sql)
// =====================================================================

export type ModerationStatus = 'pending' | 'approved' | 'rejected';
export type AssetType = 'image' | 'video';

export type OrganizationStatus = 'pending' | 'active' | 'suspended';
export type OrganizationVerificationStatus = 'pending' | 'approved' | 'rejected';
export type OrganizationMemberRole = 'owner' | 'manager' | 'viewer';

export interface Organization {
  id: string;
  name: string;
  sector?: string | null;
  city?: string | null;
  phone?: string | null;
  email?: string | null;
  status: OrganizationStatus;
  verification_status?: OrganizationVerificationStatus;
  review_reason?: string | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  legacy_key?: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrganizationMember {
  organization_id: string;
  user_id: string;
  member_role: OrganizationMemberRole;
  created_at: string;
}

export type MarketplaceRole = 'creator' | 'diffuser';
export type MarketplaceRoleStatus = 'pending' | 'active' | 'suspended';

export interface UserMarketplaceRole {
  user_id: string;
  role: MarketplaceRole;
  status: MarketplaceRoleStatus;
  created_at: string;
}

export type BriefStatus =
  | 'draft'
  | 'pending_payment'
  | 'open'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

export interface Brief {
  id: string;
  organization_id: string;
  created_by: string;
  title: string;
  description: string;
  guidelines?: string | null;
  content_requirements?: {
    format?: 'image' | 'video' | 'either';
    duration?: string | null;
    tone?: string | null;
    must_show?: string | null;
    prohibited?: string | null;
  };
  creator_fee: number;
  max_creators: number;
  commission_pct: number;
  total_due: number;
  deadline?: string | null;
  required_platforms: string[];
  min_posts: number;
  min_days_online: number;
  included_revisions: number;
  allows_paid_diffusion: boolean;
  license_duration_days?: number | null;
  license_terms: Record<string, unknown>;
  status: BriefStatus;
  payment_reference?: string | null;
  internal_payment_reference?: string | null;
  funded_at?: string | null;
  created_at: string;
  updated_at: string;
}

export type BriefAssignmentStatus =
  | 'invited'
  | 'accepted'
  | 'declined'
  | 'delivered'
  | 'changes_requested'
  | 'approved'
  | 'completed'
  | 'cancelled'
  | 'disputed';

export interface BriefAssignment {
  id: string;
  brief_id: string;
  creator_id: string;
  status: BriefAssignmentStatus;
  fee: number;
  stage1_amount: number;
  stage1_released_at?: string | null;
  stage2_amount: number;
  stage2_released_at?: string | null;
  accepted_at?: string | null;
  created_at: string;
  updated_at: string;
}

export type UgcSubmissionStatus = 'submitted' | 'changes_requested' | 'approved' | 'rejected';

export interface UgcSubmission {
  id: string;
  assignment_id: string;
  version: number;
  asset_ref: string;
  asset_type: AssetType;
  caption?: string | null;
  status: UgcSubmissionStatus;
  review_comment?: string | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  created_at: string;
}

export type PublicationPlatform =
  | 'whatsapp'
  | 'instagram'
  | 'facebook'
  | 'tiktok'
  | 'youtube'
  | 'x'
  | 'other';

export type CreatorPublicationStatus = 'pending' | 'validated' | 'rejected' | 'removed_early';

export interface CreatorPublication {
  id: string;
  assignment_id: string;
  platform: PublicationPlatform;
  url: string;
  proof_path: string;
  image_hash?: string | null;
  published_at: string;
  verified_until: string;
  status: CreatorPublicationStatus;
  rejection_reason?: string | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  created_at: string;
}

export type CreativeAssetSource = 'brief' | 'upload';

export interface CreativeAsset {
  id: string;
  organization_id: string;
  source: CreativeAssetSource;
  submission_id?: string | null;
  asset_ref: string;
  asset_type: AssetType;
  rights_declared: boolean;
  rights_declared_at?: string | null;
  rights_declared_by?: string | null;
  diffusion_allowed: boolean;
  license_expires_at?: string | null;
  moderation_status: ModerationStatus;
  moderation_score?: number | null;
  moderation_reason?: string | null;
  legacy_campaign_id?: string | null;
  created_by?: string | null;
  created_at: string;
}

export type LedgerBucket =
  | 'external'
  | 'brief_escrow'
  | 'campaign_escrow'
  | 'user_balance'
  | 'platform_revenue';

export type LedgerEntryType =
  | 'opening_balance'
  | 'brief_funding'
  | 'brief_commission'
  | 'creator_stage1'
  | 'creator_stage2'
  | 'campaign_funding'
  | 'diffuser_earning'
  | (string & {});

export interface LedgerEntry {
  id: number;
  group_id: string;
  bucket: LedgerBucket;
  amount: number;
  entry_type: LedgerEntryType;
  user_id?: string | null;
  brief_id?: string | null;
  campaign_id?: string | null;
  reference_id?: string | null;
  note?: string | null;
  created_at: string;
}

export interface PlatformSetting {
  key: 'creator_stage1_pct' | 'platform_commission_pct' | (string & {});
  value: number;
  description?: string | null;
}

export interface BlockedDomain {
  domain: string;
  reason?: string | null;
  created_at: string;
}
