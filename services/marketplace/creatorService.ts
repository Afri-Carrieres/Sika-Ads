import { supabase } from '../../supabase';
import {
  AssetType,
  Brief,
  BriefAssignment,
  CreatorPublication,
  LedgerEntry,
  PublicationPlatform,
  UgcSubmission,
  UserMarketplaceRole,
} from '../../types';

export interface CreatorAssignmentWithBrief extends BriefAssignment {
  brief?: Brief;
}

export interface CreatorAssignmentDetail {
  assignment: BriefAssignment;
  brief: Brief;
  submissions: UgcSubmission[];
  publications: CreatorPublication[];
}

export const getMyCreatorRole = async (userId: string): Promise<UserMarketplaceRole | null> => {
  const { data, error } = await supabase
    .from('user_roles')
    .select('*')
    .eq('user_id', userId)
    .eq('role', 'creator')
    .maybeSingle();

  if (error) throw error;
  return (data as UserMarketplaceRole | null) || null;
};

export const requestCreatorRole = async (userId: string): Promise<UserMarketplaceRole> => {
  const { data, error } = await supabase
    .from('user_roles')
    .insert({
      user_id: userId,
      role: 'creator',
      status: 'pending',
    })
    .select('*')
    .single();

  if (error) throw error;
  return data as UserMarketplaceRole;
};

export const getOpenBriefs = async (): Promise<Brief[]> => {
  const { data, error } = await supabase
    .from('briefs')
    .select('*')
    .eq('status', 'open')
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data || []) as Brief[];
};

export const getMyAssignments = async (creatorId: string): Promise<CreatorAssignmentWithBrief[]> => {
  const { data, error } = await supabase
    .from('brief_assignments')
    .select('*, briefs(*)')
    .eq('creator_id', creatorId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data || []).map((row: any) => ({
    ...(row as BriefAssignment),
    brief: row.briefs as Brief | undefined,
  }));
};

export const getAssignmentDetail = async (assignmentId: string): Promise<CreatorAssignmentDetail> => {
  const { data: assignmentRow, error: assignErr } = await supabase
    .from('brief_assignments')
    .select('*, briefs(*)')
    .eq('id', assignmentId)
    .single();

  if (assignErr) throw assignErr;

  const [subsRes, pubsRes] = await Promise.all([
    supabase
      .from('ugc_submissions')
      .select('*')
      .eq('assignment_id', assignmentId)
      .order('version', { ascending: false }),
    supabase
      .from('creator_publications')
      .select('*')
      .eq('assignment_id', assignmentId)
      .order('created_at', { ascending: false }),
  ]);

  if (subsRes.error) throw subsRes.error;
  if (pubsRes.error) throw pubsRes.error;

  const { briefs: brief, ...assignment } = assignmentRow as any;

  return {
    assignment: assignment as BriefAssignment,
    brief: brief as Brief,
    submissions: (subsRes.data || []) as UgcSubmission[],
    publications: (pubsRes.data || []) as CreatorPublication[],
  };
};

export const respondToAssignment = async (assignmentId: string, accept: boolean): Promise<void> => {
  const { error } = await supabase.rpc('respond_to_assignment', {
    p_assignment_id: assignmentId,
    p_accept: accept,
  });
  if (error) throw error;
};

export const submitUgcDelivery = async (params: {
  assignmentId: string;
  assetRef: string;
  assetType: AssetType;
  caption?: string;
}): Promise<string> => {
  const { data, error } = await supabase.rpc('submit_ugc', {
    p_assignment_id: params.assignmentId,
    p_asset_ref: params.assetRef.trim(),
    p_asset_type: params.assetType,
    p_caption: params.caption?.trim() || null,
  });
  if (error) throw error;
  return data as string;
};

export const submitCreatorPublication = async (params: {
  assignmentId: string;
  platform: PublicationPlatform;
  url: string;
  proofPath: string;
  imageHash?: string | null;
  publishedAt?: string;
}): Promise<string> => {
  const { data, error } = await supabase.rpc('submit_publication', {
    p_assignment_id: params.assignmentId,
    p_platform: params.platform,
    p_url: params.url.trim(),
    p_proof_path: params.proofPath.trim(),
    p_image_hash: params.imageHash || null,
    p_published_at: params.publishedAt || new Date().toISOString(),
  });
  if (error) throw error;
  return data as string;
};

export const getMyCreatorLedger = async (userId: string): Promise<LedgerEntry[]> => {
  const { data, error } = await supabase
    .from('ledger_entries')
    .select('*')
    .eq('user_id', userId)
    .eq('bucket', 'user_balance')
    .in('entry_type', ['creator_stage1', 'creator_stage2'])
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) throw error;
  return (data || []) as LedgerEntry[];
};

export const computeFileSha256 = async (file: File): Promise<string> => {
  const buffer = await file.arrayBuffer();
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
};
