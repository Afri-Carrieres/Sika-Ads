import { supabase } from '../../supabase';
import {
  Brief,
  BriefAssignment,
  CreativeAsset,
  CreatorPublication,
  LedgerEntry,
  Organization,
  OrganizationMember,
  OrganizationMemberRole,
  PlatformSetting,
  UgcSubmission,
} from '../../types';

export interface OrganizationMembership {
  organization: Organization;
  member_role: OrganizationMemberRole;
  joined_at: string;
}

export interface CreateOrganizationPayload {
  name: string;
  sector: string;
  city: string;
  phone: string;
  email: string;
}

export interface CreateBriefPayload {
  organization_id: string;
  created_by: string;
  title: string;
  description: string;
  guidelines?: string | null;
  content_requirements?: Brief['content_requirements'];
  creator_fee: number;
  max_creators: number;
  deadline?: string | null;
  required_platforms: string[];
  min_posts: number;
  min_days_online: number;
  included_revisions: number;
  allows_paid_diffusion: boolean;
  license_duration_days?: number | null;
  status?: 'draft' | 'pending_payment';
}

export interface BriefAssignmentWithDetails extends BriefAssignment {
  submissions: UgcSubmission[];
  publications: CreatorPublication[];
  creator_name?: string;
}

export interface CreatorCandidate {
  user_id: string;
  name?: string;
  email?: string;
  status: string;
}

export interface OrganizationMemberDirectoryEntry {
  user_id: string;
  email: string;
  name: string;
  member_role: OrganizationMemberRole;
  created_at: string;
}

export interface OrganizationInvitationDetails {
  email: string;
  member_role: OrganizationMemberRole;
  organization_name: string;
  expires_at: string;
}

export interface PendingOrganizationInvitation {
  id: string;
  email: string;
  member_role: OrganizationMemberRole;
  created_at: string;
  expires_at: string;
}

export const getPlatformSettings = async (): Promise<Record<string, number>> => {
  const { data, error } = await supabase.from('platform_settings').select('key, value');
  if (error) throw error;
  const map: Record<string, number> = {
    creator_stage1_pct: 70,
    platform_commission_pct: 10,
  };
  (data as PlatformSetting[] | null)?.forEach((row) => {
    map[row.key] = Number(row.value);
  });
  return map;
};

export const getMyOrganizations = async (userId: string): Promise<OrganizationMembership[]> => {
  const { data, error } = await supabase
    .from('organization_members')
    .select('member_role, created_at, organizations(*)')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) throw error;

  return (data || [])
    .filter((row: any) => row.organizations)
    .map((row: any) => ({
      organization: row.organizations as Organization,
      member_role: row.member_role as OrganizationMemberRole,
      joined_at: row.created_at,
    }));
};

export const createOrganization = async (organization: CreateOrganizationPayload): Promise<string> => {
  const { data, error } = await supabase.rpc('create_organization', {
    p_name: organization.name.trim(),
    p_sector: organization.sector.trim(),
    p_city: organization.city.trim(),
    p_phone: organization.phone.trim() || null,
    p_email: organization.email.trim() || null,
  });
  if (error) throw error;
  return data as string;
};

export const updateOrganizationProfile = async (
  organizationId: string,
  updates: { name: string; phone?: string | null; email?: string | null }
): Promise<Organization> => {
  const { data, error } = await supabase
    .from('organizations')
    .update({
      name: updates.name.trim(),
      phone: updates.phone?.trim() || null,
      email: updates.email?.trim() || null,
    })
    .eq('id', organizationId)
    .select('*')
    .single();
  if (error) throw error;
  return data as Organization;
};

export const getOrganizationMembers = async (organizationId: string): Promise<OrganizationMember[]> => {
  const { data, error } = await supabase
    .from('organization_members')
    .select('*')
    .eq('organization_id', organizationId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data || []) as OrganizationMember[];
};

export const getOrganizationMemberDirectory = async (
  organizationId: string
): Promise<OrganizationMemberDirectoryEntry[]> => {
  const { data, error } = await supabase.rpc('get_organization_member_directory', {
    p_organization_id: organizationId,
  });
  if (error) throw error;
  return (data || []) as OrganizationMemberDirectoryEntry[];
};

export const inviteOrganizationMember = async (
  organizationId: string,
  email: string,
  memberRole: OrganizationMemberRole
): Promise<void> => {
  const { error } = await supabase.functions.invoke('organization-invitations', {
    body: {
      organizationId,
      email: email.trim().toLowerCase(),
      memberRole,
    },
  });
  if (error) throw new Error(error.message || 'Impossible d’envoyer l’invitation par e-mail.');
};

export const updateOrganizationMemberRole = async (
  organizationId: string,
  userId: string,
  memberRole: Exclude<OrganizationMemberRole, 'owner'>
): Promise<void> => {
  const { error } = await supabase.rpc('update_organization_member_role', {
    p_organization_id: organizationId,
    p_user_id: userId,
    p_member_role: memberRole,
  });
  if (error) throw error;
};

export const removeOrganizationMember = async (
  organizationId: string,
  userId: string
): Promise<void> => {
  const { error } = await supabase.rpc('remove_organization_member', {
    p_organization_id: organizationId,
    p_user_id: userId,
  });
  if (error) throw error;
};

export const getPendingOrganizationInvitations = async (
  organizationId: string
): Promise<PendingOrganizationInvitation[]> => {
  const { data, error } = await supabase.rpc('get_pending_organization_invitations', {
    p_organization_id: organizationId,
  });
  if (error) throw error;
  return (data || []) as PendingOrganizationInvitation[];
};

export const revokeOrganizationInvitation = async (invitationId: string): Promise<void> => {
  const { error } = await supabase.rpc('revoke_organization_invitation', {
    p_invitation_id: invitationId,
  });
  if (error) throw error;
};

export const getOrganizationInvitationDetails = async (
  token: string
): Promise<OrganizationInvitationDetails> => {
  const { data, error } = await supabase.rpc('get_organization_invitation_details', {
    p_token: token,
  });
  if (error) throw error;
  return data as OrganizationInvitationDetails;
};

export const acceptOrganizationInvitation = async (token: string): Promise<{
  organization_id: string;
  organization_name: string;
  member_role: OrganizationMemberRole;
  previous_account_type: string | null;
}> => {
  const { data, error } = await supabase.rpc('accept_organization_invitation', {
    p_token: token,
  });
  if (error) throw error;
  if (!data?.organization_id) throw new Error('Réponse d’acceptation invalide.');
  return data as {
    organization_id: string;
    organization_name: string;
    member_role: OrganizationMemberRole;
    previous_account_type: string | null;
  };
};

export const getOrganizationBriefs = async (organizationId: string): Promise<Brief[]> => {
  const { data, error } = await supabase
    .from('briefs')
    .select('*')
    .eq('organization_id', organizationId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []) as Brief[];
};

export const createBrief = async (payload: CreateBriefPayload): Promise<Brief> => {
  const { data, error } = await supabase
    .from('briefs')
    .insert({
      ...payload,
      status: payload.status || 'pending_payment',
    })
    .select('*')
    .single();
  if (error) throw error;
  return data as Brief;
};

export const quoteBriefTotal = async (creatorFee: number, maxCreators: number): Promise<number> => {
  const { data, error } = await supabase.rpc('quote_brief_total', {
    p_creator_fee: creatorFee,
    p_max_creators: maxCreators,
  });
  if (error) throw error;
  return Number(data);
};

export const createBriefPayment = async (input: {
  briefId: string;
  recipientNumber: string;
  operator: 'yas' | 'moov';
}): Promise<{ reference: string; existing?: boolean; funded?: boolean }> => {
  const { data, error } = await supabase.functions.invoke('gombo-create-brief-deposit', {
    body: {
      briefId: input.briefId,
      recipient_number: input.recipientNumber.trim(),
      operator: input.operator,
      country: 'TG',
    },
  });
  if (error) throw new Error(error.message || 'Impossible de démarrer le paiement.');
  if (!data?.reference) throw new Error('Référence de paiement manquante.');
  return data as { reference: string; existing?: boolean; funded?: boolean };
};

export type BriefPaymentValidation =
  | { status: 'pending'; message?: string }
  | { status: 'failed'; message?: string }
  | { status: 'funded'; message?: string };

export const validateBriefPayment = async (
  briefId: string,
  transactionReference: string,
): Promise<BriefPaymentValidation> => {
  const { data, error } = await supabase.functions.invoke('validate-brief-payment', {
    body: { briefId, transactionReference },
  });
  if (error) throw new Error(error.message || 'Impossible de vérifier le paiement.');
  if (!data || !['pending', 'failed', 'funded'].includes(data.status)) {
    throw new Error('Réponse de vérification du paiement invalide.');
  }
  return data as BriefPaymentValidation;
};

export const updateBriefStatus = async (
  briefId: string,
  status: 'draft' | 'pending_payment'
): Promise<Brief> => {
  const { data, error } = await supabase
    .from('briefs')
    .update({ status })
    .eq('id', briefId)
    .select('*')
    .single();
  if (error) throw error;
  return data as Brief;
};

export const getBriefById = async (briefId: string): Promise<Brief> => {
  const { data, error } = await supabase
    .from('briefs')
    .select('*')
    .eq('id', briefId)
    .single();
  if (error) throw error;
  return data as Brief;
};

export const getBriefAssignmentsWithDetails = async (
  briefId: string
): Promise<BriefAssignmentWithDetails[]> => {
  const { data: assignments, error: assignErr } = await supabase
    .from('brief_assignments')
    .select('*')
    .eq('brief_id', briefId)
    .order('created_at', { ascending: false });

  if (assignErr) throw assignErr;
  const rows = (assignments || []) as BriefAssignment[];
  if (rows.length === 0) return [];

  const assignmentIds = rows.map((a) => a.id);

  const [subsRes, pubsRes] = await Promise.all([
    supabase
      .from('ugc_submissions')
      .select('*')
      .in('assignment_id', assignmentIds)
      .order('version', { ascending: false }),
    supabase
      .from('creator_publications')
      .select('*')
      .in('assignment_id', assignmentIds)
      .order('created_at', { ascending: false }),
  ]);

  if (subsRes.error) throw subsRes.error;
  if (pubsRes.error) throw pubsRes.error;

  const subsByAssignment = new Map<string, UgcSubmission[]>();
  ((subsRes.data || []) as UgcSubmission[]).forEach((s) => {
    const list = subsByAssignment.get(s.assignment_id) || [];
    list.push(s);
    subsByAssignment.set(s.assignment_id, list);
  });

  const pubsByAssignment = new Map<string, CreatorPublication[]>();
  ((pubsRes.data || []) as CreatorPublication[]).forEach((p) => {
    const list = pubsByAssignment.get(p.assignment_id) || [];
    list.push(p);
    pubsByAssignment.set(p.assignment_id, list);
  });

  return rows.map((a) => ({
    ...a,
    submissions: subsByAssignment.get(a.id) || [],
    publications: pubsByAssignment.get(a.id) || [],
  }));
};

export const getActiveCreatorCandidates = async (): Promise<CreatorCandidate[]> => {
  const { data: roles, error } = await supabase
    .from('user_roles')
    .select('user_id, status')
    .eq('role', 'creator')
    .eq('status', 'active');

  if (error) return [];
  const rows = (roles || []) as { user_id: string; status: string }[];
  if (rows.length === 0) return [];

  // Enrichissement optionnel depuis users (selon RLS du projet)
  const { data: usersData } = await supabase
    .from('users')
    .select('id, name, email')
    .in('id', rows.map((r) => r.user_id));

  const userMap = new Map<string, { name?: string; email?: string }>();
  (usersData || []).forEach((u: any) => {
    userMap.set(u.id, { name: u.name, email: u.email });
  });

  return rows.map((r) => ({
    user_id: r.user_id,
    status: r.status,
    name: userMap.get(r.user_id)?.name,
    email: userMap.get(r.user_id)?.email,
  }));
};

export const assignCreatorToBrief = async (briefId: string, creatorId: string): Promise<string> => {
  const { data, error } = await supabase.rpc('assign_creator', {
    p_brief_id: briefId,
    p_creator_id: creatorId.trim(),
  });
  if (error) throw error;
  return data as string;
};

export const reviewUgcSubmission = async (
  submissionId: string,
  approve: boolean,
  comment?: string
): Promise<void> => {
  const { error } = await supabase.rpc('review_submission', {
    p_submission_id: submissionId,
    p_approve: approve,
    p_comment: comment?.trim() || null,
  });
  if (error) throw error;
};

export const getOrganizationAssets = async (organizationId: string): Promise<CreativeAsset[]> => {
  const { data, error } = await supabase
    .from('creative_assets')
    .select('*')
    .eq('organization_id', organizationId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []) as CreativeAsset[];
};

export const uploadOrganizationAsset = async (params: {
  organizationId: string;
  userId: string;
  assetRef: string;
  assetType: 'image' | 'video';
  rightsDeclared: boolean;
  licenseExpiresAt?: string | null;
}): Promise<CreativeAsset> => {
  if (!params.rightsDeclared) {
    throw new Error('La déclaration de droits est obligatoire pour déposer un contenu.');
  }
  const { data, error } = await supabase
    .from('creative_assets')
    .insert({
      organization_id: params.organizationId,
      source: 'upload',
      submission_id: null,
      asset_ref: params.assetRef.trim(),
      asset_type: params.assetType,
      rights_declared: true,
      rights_declared_at: new Date().toISOString(),
      rights_declared_by: params.userId,
      diffusion_allowed: true,
      license_expires_at: params.licenseExpiresAt || null,
      moderation_status: 'pending',
      moderation_score: null,
      created_by: params.userId,
    })
    .select('*')
    .single();
  if (error) throw error;
  return data as CreativeAsset;
};

export const getOrganizationLedger = async (organizationId: string): Promise<LedgerEntry[]> => {
  const [briefsRes, campaignsRes] = await Promise.all([
    supabase.from('briefs').select('id').eq('organization_id', organizationId),
    supabase.from('campaigns').select('id').eq('organization_id', organizationId),
  ]);

  const briefIds = (briefsRes.data || []).map((b: any) => b.id);
  const campaignIds = (campaignsRes.data || []).map((c: any) => c.id);

  if (briefIds.length === 0 && campaignIds.length === 0) return [];

  const filters: string[] = [];
  if (briefIds.length > 0) filters.push(`brief_id.in.(${briefIds.join(',')})`);
  if (campaignIds.length > 0) filters.push(`campaign_id.in.(${campaignIds.join(',')})`);

  const { data, error } = await supabase
    .from('ledger_entries')
    .select('*')
    .or(filters.join(','))
    .neq('bucket', 'user_balance')
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) throw error;
  return (data || []) as LedgerEntry[];
};
