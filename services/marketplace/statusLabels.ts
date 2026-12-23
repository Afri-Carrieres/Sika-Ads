import {
  BriefAssignmentStatus,
  BriefStatus,
  CreatorPublicationStatus,
  ModerationStatus,
  OrganizationMemberRole,
  OrganizationStatus,
  PublicationPlatform,
  UgcSubmissionStatus,
} from '../../types';

export interface BadgeStyle {
  label: string;
  className: string;
}

export const ORG_STATUS_BADGES: Record<OrganizationStatus, BadgeStyle> = {
  pending: { label: 'En attente de validation', className: 'bg-amber-50 text-amber-700 border-amber-200' },
  active: { label: 'Active', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  suspended: { label: 'Suspendue', className: 'bg-red-50 text-red-700 border-red-200' },
};

export const ORG_MEMBER_ROLE_LABELS: Record<OrganizationMemberRole, string> = {
  owner: 'Propriétaire',
  manager: 'Gestionnaire',
  viewer: 'Lecteur',
};

export const BRIEF_STATUS_BADGES: Record<BriefStatus, BadgeStyle> = {
  draft: { label: 'Brouillon', className: 'bg-gray-100 text-gray-600 border-gray-200' },
  pending_payment: { label: 'En attente de paiement', className: 'bg-amber-50 text-amber-700 border-amber-200' },
  open: { label: 'Ouvert', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  in_progress: { label: 'En cours', className: 'bg-[#E7F4F4] text-[#128686] border-[#128686]/20' },
  completed: { label: 'Terminé', className: 'bg-blue-50 text-blue-700 border-blue-200' },
  cancelled: { label: 'Annulé', className: 'bg-red-50 text-red-600 border-red-200' },
};

export const ASSIGNMENT_STATUS_BADGES: Record<BriefAssignmentStatus, BadgeStyle> = {
  invited: { label: 'Invitation reçue', className: 'bg-amber-50 text-amber-700 border-amber-200' },
  accepted: { label: 'Acceptée', className: 'bg-[#E7F4F4] text-[#128686] border-[#128686]/20' },
  declined: { label: 'Refusée', className: 'bg-gray-100 text-gray-500 border-gray-200' },
  delivered: { label: 'Contenu livré', className: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  changes_requested: { label: 'Modifications demandées', className: 'bg-orange-50 text-orange-700 border-orange-200' },
  approved: { label: 'Contenu validé (70% versé)', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  completed: { label: 'Terminée (100% versé)', className: 'bg-blue-50 text-blue-700 border-blue-200' },
  cancelled: { label: 'Annulée', className: 'bg-red-50 text-red-600 border-red-200' },
  disputed: { label: 'Litige', className: 'bg-red-50 text-red-700 border-red-200' },
};

export const SUBMISSION_STATUS_BADGES: Record<UgcSubmissionStatus, BadgeStyle> = {
  submitted: { label: 'À valider', className: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  changes_requested: { label: 'Modifications demandées', className: 'bg-orange-50 text-orange-700 border-orange-200' },
  approved: { label: 'Validée', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  rejected: { label: 'Rejetée', className: 'bg-red-50 text-red-600 border-red-200' },
};

export const PUBLICATION_STATUS_BADGES: Record<CreatorPublicationStatus, BadgeStyle> = {
  pending: { label: 'En vérification', className: 'bg-amber-50 text-amber-700 border-amber-200' },
  validated: { label: 'Validée', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  rejected: { label: 'Rejetée', className: 'bg-red-50 text-red-600 border-red-200' },
  removed_early: { label: 'Supprimée trop tôt', className: 'bg-red-50 text-red-700 border-red-200' },
};

export const MODERATION_STATUS_BADGES: Record<ModerationStatus, BadgeStyle> = {
  pending: { label: 'En modération', className: 'bg-amber-50 text-amber-700 border-amber-200' },
  approved: { label: 'Approuvé', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  rejected: { label: 'Rejeté', className: 'bg-red-50 text-red-600 border-red-200' },
};

export const PLATFORM_LABELS: Record<PublicationPlatform, string> = {
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  youtube: 'YouTube',
  x: 'X (Twitter)',
  other: 'Autre',
};

export const AVAILABLE_PLATFORMS: PublicationPlatform[] = [
  'whatsapp',
  'instagram',
  'facebook',
  'tiktok',
  'youtube',
  'x',
  'other',
];

export const formatFcfa = (amount: number | null | undefined): string => {
  const num = Number(amount || 0);
  return `${Math.round(num).toLocaleString('fr-FR')} FCFA`;
};

export const formatDateFr = (iso?: string | null): string => {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
};
