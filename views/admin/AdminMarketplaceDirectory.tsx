import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Check,
  Clock3,
  Loader2,
  Mail,
  RefreshCw,
  Search,
  UserRound,
  UsersRound,
  X,
} from 'lucide-react';
import { supabase } from '../../supabase';
import { MarketplaceRoleStatus, Organization, OrganizationMember } from '../../types';

type DirectoryMode = 'organizations' | 'creators';
type OrganizationRow = Organization & {
  sector?: string | null;
  city?: string | null;
  verification_status?: 'pending' | 'approved' | 'rejected';
  review_reason?: string | null;
  reviewed_at?: string | null;
  owner_name?: string;
};
type CreatorRow = {
  user_id: string;
  status: MarketplaceRoleStatus;
  created_at: string;
  review_reason?: string | null;
  reviewed_at?: string | null;
  name: string;
  email?: string;
  account_status?: string;
  country?: string;
  phone?: string;
  average_views_per_post_30d?: number;
  social_profiles: CreatorSocialProfileRow[];
};
type CreatorSocialProfileRow = {
  id: string;
  platform: string;
  identifier: string;
  verification_status: 'pending' | 'verified' | 'rejected';
};
type UserDirectoryProfile = {
  id: string;
  name?: string | null;
  email?: string | null;
  status?: string | null;
  momoNumber?: string | null;
};
type OrganizationMemberRow = OrganizationMember & {
  name?: string;
  email?: string;
};
type BriefSummary = { id: string; title: string; status: string; total_due: number };
type CampaignSummary = {
  id: string;
  title: string;
  status: string;
  remainingBudget?: number | null;
  totalBudget?: number | null;
};

interface AdminMarketplaceDirectoryProps {
  mode: DirectoryMode;
}

const dateLabel = (value?: string | null) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
};

const organizationReviewLabel = (status?: OrganizationRow['verification_status']) => {
  if (status === 'approved') return 'Validée';
  if (status === 'rejected') return 'Rejetée';
  if (status === 'pending') return 'À examiner';
  return 'Schéma à mettre à jour';
};

const organizationStatusLabel: Record<Organization['status'], string> = {
  pending: 'En attente',
  active: 'Active',
  suspended: 'Suspendue',
};

const roleStatusLabel: Record<MarketplaceRoleStatus, string> = {
  pending: 'En attente',
  active: 'Actif',
  suspended: 'Suspendu',
};

const creatorStatusLabel = (creator: Pick<CreatorRow, 'status' | 'review_reason'>) => (
  creator.status === 'suspended' && creator.review_reason
    ? 'Refusé'
    : roleStatusLabel[creator.status]
);

const StatusBadge: React.FC<{ children: React.ReactNode; tone?: 'green' | 'amber' | 'red' | 'gray' }> = ({
  children,
  tone = 'gray',
}) => {
  const colors = {
    green: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    amber: 'bg-amber-50 text-amber-700 border-amber-200',
    red: 'bg-red-50 text-red-700 border-red-200',
    gray: 'bg-gray-100 text-gray-600 border-gray-200',
  };
  return (
    <span className={`inline-flex rounded-full border px-2.5 py-1 text-[11px] font-bold ${colors[tone]}`}>
      {children}
    </span>
  );
};

const AdminMarketplaceDirectory: React.FC<AdminMarketplaceDirectoryProps> = ({ mode }) => {
  const [organizations, setOrganizations] = useState<OrganizationRow[]>([]);
  const [creators, setCreators] = useState<CreatorRow[]>([]);
  const [creatorReviewSchemaAvailable, setCreatorReviewSchemaAvailable] = useState(true);
  const [members, setMembers] = useState<OrganizationMemberRow[]>([]);
  const [briefs, setBriefs] = useState<BriefSummary[]>([]);
  const [campaigns, setCampaigns] = useState<CampaignSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [reviewing, setReviewing] = useState(false);

  const loadDirectory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (mode === 'organizations') {
        const { data, error: organizationsError } = await supabase
          .from('organizations')
          .select('*')
          .order('created_at', { ascending: false });
        if (organizationsError) throw organizationsError;

        const rows = (data || []) as OrganizationRow[];
        const organizationIds = rows.map((row) => row.id);
        const { data: memberRows, error: membersError } = organizationIds.length
          ? await supabase
              .from('organization_members')
              .select('organization_id,user_id,member_role,created_at')
              .in('organization_id', organizationIds)
              .eq('member_role', 'owner')
          : { data: [], error: null };
        if (membersError) throw membersError;

        const ownerRows = (memberRows || []) as Pick<OrganizationMember, 'organization_id' | 'user_id'>[];
        const ownerIds = [...new Set(ownerRows.map((row) => row.user_id))];
        const { data: ownerUsers, error: ownerUsersError } = ownerIds.length
          ? await supabase.from('users').select('id,name').in('id', ownerIds)
          : { data: [], error: null };
        if (ownerUsersError) throw ownerUsersError;

        const ownerProfiles = (ownerUsers || []) as UserDirectoryProfile[];
        const names = new Map<string, string>(
          ownerProfiles.map((user) => [user.id, user.name || '']),
        );
        const ownerByOrganization = new Map(ownerRows.map((row) => [row.organization_id, names.get(row.user_id) || 'Propriétaire']));
        setOrganizations(rows.map((row) => ({ ...row, owner_name: ownerByOrganization.get(row.id) })));
        setCreators([]);
      } else {
        let { data: roleRows, error: rolesError } = await supabase
          .from('user_roles')
          .select('user_id,status,created_at,creator_review_reason,creator_reviewed_at')
          .eq('role', 'creator')
          .order('created_at', { ascending: false });
        let hasReviewSchema = true;
        if (rolesError) {
          const reviewColumnsMissing = rolesError.code === '42703'
            || rolesError.code === 'PGRST204'
            || rolesError.message.includes('review_reason')
            || rolesError.message.includes('reviewed_at');
          if (!reviewColumnsMissing) throw rolesError;

          hasReviewSchema = false;
          const fallback = await supabase
            .from('user_roles')
            .select('user_id,status,created_at')
            .eq('role', 'creator')
            .order('created_at', { ascending: false });
          if (fallback.error) throw fallback.error;
          roleRows = fallback.data;
          rolesError = null;
        }
        setCreatorReviewSchemaAvailable(hasReviewSchema);

        const roles = (roleRows || []) as {
          user_id: string;
          status: MarketplaceRoleStatus;
          created_at: string;
          creator_review_reason?: string | null;
          creator_reviewed_at?: string | null;
        }[];
        const creatorIds = roles.map((row) => row.user_id);
        const { data: userRows, error: usersError } = creatorIds.length
          ? await supabase.from('users').select('id,name,email,status,momoNumber').in('id', creatorIds)
          : { data: [], error: null };
        if (usersError) throw usersError;
        const { data: profileRows, error: profilesError } = creatorIds.length
          ? await supabase
              .from('creator_profiles')
              .select('user_id,country,average_views_per_post_30d')
              .in('user_id', creatorIds)
          : { data: [], error: null };
        if (profilesError) throw profilesError;
        const { data: socialRows, error: socialProfilesError } = creatorIds.length
          ? await supabase
              .from('creator_social_profiles')
              .select('id,user_id,platform,identifier,verification_status')
              .in('user_id', creatorIds)
              .order('created_at', { ascending: true })
          : { data: [], error: null };
        if (socialProfilesError) throw socialProfilesError;

        const users = new Map<string, UserDirectoryProfile>(
          ((userRows || []) as UserDirectoryProfile[]).map((user) => [user.id, user]),
        );
        const creatorProfiles = new Map<string, {
          country: string;
          average_views_per_post_30d: number;
        }>(
          ((profileRows || []) as {
            user_id: string;
            country: string;
            average_views_per_post_30d: number;
          }[]).map((profile) => [profile.user_id, profile]),
        );
        const socialProfilesByCreator = new Map<string, CreatorSocialProfileRow[]>();
        ((socialRows || []) as (CreatorSocialProfileRow & { user_id: string })[]).forEach((profile) => {
          const current = socialProfilesByCreator.get(profile.user_id) || [];
          current.push(profile);
          socialProfilesByCreator.set(profile.user_id, current);
        });
        setCreators(roles.map((role) => {
          const user = users.get(role.user_id);
          const profile = creatorProfiles.get(role.user_id);
          return {
            ...role,
            review_reason: role.creator_review_reason,
            reviewed_at: role.creator_reviewed_at,
            name: user?.name || 'Nom non renseigné',
            email: user?.email,
            account_status: user?.status,
            country: profile?.country,
            phone: user?.momoNumber,
            average_views_per_post_30d: profile?.average_views_per_post_30d,
            social_profiles: socialProfilesByCreator.get(role.user_id) || [],
          };
        }));
        setOrganizations([]);
      }
    } catch (loadError) {
      console.error(`Erreur de chargement ${mode}:`, loadError);
      setError(loadError instanceof Error ? loadError.message : 'Impossible de charger les données.');
    } finally {
      setLoading(false);
    }
  }, [mode]);

  useEffect(() => {
    setSelectedId(null);
    setSearch('');
    setStatusFilter('all');
    void loadDirectory();
  }, [loadDirectory]);

  const selectedOrganization = organizations.find((row) => row.id === selectedId) || null;
  const selectedCreator = creators.find((row) => row.user_id === selectedId) || null;

  useEffect(() => {
    if (mode !== 'organizations' || !selectedOrganization) {
      setMembers([]);
      setBriefs([]);
      setCampaigns([]);
      setDetailError(null);
      return;
    }

    let active = true;
    setDetailLoading(true);
    setDetailError(null);
    Promise.all([
      supabase
        .from('organization_members')
        .select('organization_id,user_id,member_role,created_at')
        .eq('organization_id', selectedOrganization.id)
        .order('created_at', { ascending: true }),
      supabase
        .from('briefs')
        .select('id,title,status,total_due')
        .eq('organization_id', selectedOrganization.id)
        .order('created_at', { ascending: false })
        .limit(10),
      supabase
        .from('campaigns')
        .select('id,title,status,remainingBudget,totalBudget')
        .eq('organization_id', selectedOrganization.id)
        .order('createdAt', { ascending: false })
        .limit(10),
    ])
      .then(async ([membersResult, briefsResult, campaignsResult]) => {
        const resultError = membersResult.error || briefsResult.error || campaignsResult.error;
        if (resultError) throw resultError;

        const memberList = (membersResult.data || []) as OrganizationMember[];
        const memberIds = [...new Set(memberList.map((member) => member.user_id))];
        const { data: memberUsers, error: memberUsersError } = memberIds.length
          ? await supabase.from('users').select('id,name,email').in('id', memberIds)
          : { data: [], error: null };
        if (memberUsersError) throw memberUsersError;
        const memberProfiles = new Map<string, UserDirectoryProfile>(
          ((memberUsers || []) as UserDirectoryProfile[]).map((user) => [user.id, user]),
        );

        if (!active) return;
        setMembers(memberList.map((member) => ({
          ...member,
          name: memberProfiles.get(member.user_id)?.name || 'Utilisateur',
          email: memberProfiles.get(member.user_id)?.email || '',
        })));
        setBriefs((briefsResult.data || []) as BriefSummary[]);
        setCampaigns((campaignsResult.data || []) as CampaignSummary[]);
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        console.error('Erreur de chargement du dossier organisation:', loadError);
        setDetailError(loadError instanceof Error ? loadError.message : 'Impossible de charger le dossier.');
      })
      .finally(() => {
        if (active) setDetailLoading(false);
      });

    return () => {
      active = false;
    };
  }, [mode, selectedOrganization]);

  const filteredOrganizations = useMemo(() => organizations.filter((organization) => {
    const text = `${organization.name} ${organization.sector || ''} ${organization.city || ''} ${organization.email || ''} ${organization.owner_name || ''}`.toLowerCase();
    const matchesStatus = statusFilter === 'all'
      || (statusFilter === 'operational_active' && organization.status === 'active')
      || (statusFilter === 'operational_suspended' && organization.status === 'suspended')
      || organization.verification_status === statusFilter;
    return (!search || text.includes(search.toLowerCase()))
      && matchesStatus;
  }), [organizations, search, statusFilter]);

  const filteredCreators = useMemo(() => creators.filter((creator) => {
    const text = `${creator.name} ${creator.email || ''}`.toLowerCase();
    return (!search || text.includes(search.toLowerCase()))
      && (statusFilter === 'all' || creator.status === statusFilter);
  }), [creators, search, statusFilter]);

  const submitReview = async (decision: 'approved' | 'rejected') => {
    if (!selectedOrganization || !selectedOrganization.verification_status) return;
    if (decision === 'rejected' && !rejectReason.trim()) {
      setReviewError('Un motif est obligatoire pour rejeter une organisation.');
      return;
    }
    if (decision === 'approved' && !window.confirm(`Approuver la revue de « ${selectedOrganization.name} » ?`)) {
      return;
    }
    setReviewing(true);
    setReviewError(null);
    try {
      const { error: rpcError } = await supabase.rpc('review_organization', {
        p_organization_id: selectedOrganization.id,
        p_decision: decision,
        p_reason: decision === 'rejected' ? rejectReason.trim() : null,
      });
      if (rpcError) throw rpcError;
      setRejecting(false);
      setRejectReason('');
      await loadDirectory();
    } catch (reviewFailure) {
      console.error('Erreur lors de la validation de l’organisation:', reviewFailure);
      setReviewError(reviewFailure instanceof Error ? reviewFailure.message : 'La décision n’a pas pu être enregistrée.');
    } finally {
      setReviewing(false);
    }
  };

  const submitCreatorReview = async (decision: 'approved' | 'rejected') => {
    if (!selectedCreator || selectedCreator.status !== 'pending') return;
    if (decision === 'rejected' && !rejectReason.trim()) {
      setReviewError('Un motif est obligatoire pour refuser une demande créateur.');
      return;
    }
    if (decision === 'approved' && !window.confirm(`Approuver le profil créateur de « ${selectedCreator.name} » ?`)) {
      return;
    }
    setReviewing(true);
    setReviewError(null);
    try {
      const { error: rpcError } = await supabase.rpc('review_creator_profile', {
        p_creator_id: selectedCreator.user_id,
        p_decision: decision,
        p_reason: decision === 'rejected' ? rejectReason.trim() : null,
      });
      if (rpcError) throw rpcError;
      setRejecting(false);
      setRejectReason('');
      await loadDirectory();
    } catch (reviewFailure) {
      console.error('Erreur lors de la validation du profil créateur:', reviewFailure);
      setReviewError(reviewFailure instanceof Error ? reviewFailure.message : 'La décision n’a pas pu être enregistrée.');
    } finally {
      setReviewing(false);
    }
  };

  const selectedRows = mode === 'organizations' ? filteredOrganizations : filteredCreators;
  const pendingCount = mode === 'organizations'
    ? organizations.filter((row) => row.verification_status === 'pending').length
    : creators.filter((row) => row.status === 'pending').length;

  return (
    <div className="space-y-5">
      <section className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wider text-gray-500">
            {mode === 'organizations' ? 'Organisations' : 'Créateurs inscrits'}
          </p>
          <p className="mt-2 text-3xl font-bold text-gray-900">
            {mode === 'organizations' ? organizations.length : creators.length}
          </p>
        </div>
        <div className="rounded-2xl border border-amber-100 bg-amber-50 p-5">
          <p className="text-xs font-bold uppercase tracking-wider text-amber-700">
            {mode === 'organizations' ? 'À examiner' : 'En attente d’activation'}
          </p>
          <p className="mt-2 text-3xl font-bold text-amber-900">{pendingCount}</p>
        </div>
        <div className="flex items-center justify-between rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-gray-500">Données à jour</p>
            <p className="mt-2 text-sm font-medium text-gray-700">Actualiser la liste</p>
          </div>
          <button
            type="button"
            onClick={() => void loadDirectory()}
            disabled={loading}
            className="rounded-xl border border-gray-200 p-3 text-gray-600 transition hover:bg-gray-50 disabled:opacity-50"
            aria-label="Actualiser"
          >
            <RefreshCw size={17} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-gray-100 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div>
            <h3 className="font-bold text-gray-900">
              {mode === 'organizations' ? 'Organisations' : 'Créateurs'}
            </h3>
            <p className="mt-1 text-xs text-gray-500">
              {mode === 'organizations'
                ? 'Consulter les entreprises et traiter leur revue administrative.'
                : 'Comptes disposant du rôle Créateur et état de leur activation.'}
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <label className="relative">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={mode === 'organizations' ? 'Rechercher une organisation…' : 'Rechercher un créateur…'}
                className="w-full rounded-xl border border-gray-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-[#128686] sm:w-64"
              />
            </label>
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              className="rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-[#128686]"
              aria-label="Filtrer par statut"
            >
              <option value="all">Tous les statuts</option>
              {mode === 'organizations' ? (
                <>
                  <option value="pending">À examiner</option>
                  <option value="approved">Validées</option>
                  <option value="rejected">Rejetées</option>
                  <option value="operational_active">Actives</option>
                  <option value="operational_suspended">Suspendues</option>
                </>
              ) : (
                <>
                  <option value="pending">En attente</option>
                  <option value="active">Actifs</option>
                  <option value="suspended">Suspendus</option>
                </>
              )}
            </select>
          </div>
        </div>

        {error && (
          <div className="m-4 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            <X size={18} className="mt-0.5 shrink-0" />
            <div className="flex-1">{error}</div>
            <button type="button" onClick={() => void loadDirectory()} className="font-bold underline">Réessayer</button>
          </div>
        )}

        {mode === 'organizations' && organizations.length > 0 && !('verification_status' in organizations[0]) && (
          <div className="mx-4 mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            La liste est consultable, mais la validation nécessite d’appliquer la migration SQL de revue des organisations.
          </div>
        )}
        {mode === 'creators' && !creatorReviewSchemaAvailable && (
          <div className="mx-4 mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            La liste est consultable, mais les décisions nécessitent d’appliquer `004_creator_profile_review.sql`.
          </div>
        )}

        {loading ? (
          <div className="flex min-h-56 items-center justify-center">
            <Loader2 className="animate-spin text-[#128686]" size={30} />
          </div>
        ) : selectedRows.length === 0 ? (
          <div className="p-12 text-center text-sm text-gray-500">
            Aucun résultat ne correspond à ces critères.
          </div>
        ) : mode === 'organizations' ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left">
              <thead className="bg-gray-50 text-[10px] uppercase tracking-wider text-gray-500">
                <tr>
                  <th className="px-5 py-3">Organisation</th>
                  <th className="px-5 py-3">Responsable</th>
                  <th className="px-5 py-3">Revue</th>
                  <th className="px-5 py-3">État opérationnel</th>
                  <th className="px-5 py-3">Créée le</th>
                  <th className="px-5 py-3 text-right">Dossier</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredOrganizations.map((organization) => (
                  <tr key={organization.id} className="hover:bg-gray-50/70">
                    <td className="px-5 py-4">
                      <p className="font-bold text-gray-900">{organization.name}</p>
                      <p className="mt-1 text-xs text-gray-500">{organization.sector || 'Secteur non renseigné'} · {organization.city || 'Ville non renseignée'}</p>
                    </td>
                    <td className="px-5 py-4">
                      <p className="text-sm font-medium text-gray-800">{organization.owner_name || '—'}</p>
                      <p className="mt-1 text-xs text-gray-500">{organization.email || 'E-mail non renseigné'}</p>
                    </td>
                    <td className="px-5 py-4">
                      <StatusBadge tone={organization.verification_status === 'approved' ? 'green' : organization.verification_status === 'rejected' ? 'red' : organization.verification_status === 'pending' ? 'amber' : 'gray'}>
                        {organizationReviewLabel(organization.verification_status)}
                      </StatusBadge>
                    </td>
                    <td className="px-5 py-4">
                      <StatusBadge tone={organization.status === 'active' ? 'green' : organization.status === 'suspended' ? 'red' : 'amber'}>
                        {organizationStatusLabel[organization.status]}
                      </StatusBadge>
                    </td>
                    <td className="px-5 py-4 text-sm text-gray-600">{dateLabel(organization.created_at)}</td>
                    <td className="px-5 py-4 text-right">
                      <button
                        type="button"
                        onClick={() => { setSelectedId(organization.id); setReviewError(null); }}
                        className="rounded-lg border border-[#128686]/20 px-3 py-2 text-xs font-bold text-[#0E6B6B] hover:bg-[#E7F4F4]"
                      >
                        Voir le dossier
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left">
              <thead className="bg-gray-50 text-[10px] uppercase tracking-wider text-gray-500">
                <tr>
                  <th className="px-5 py-3">Créateur</th>
                  <th className="px-5 py-3">E-mail</th>
                  <th className="px-5 py-3">Rôle Créateur</th>
                  <th className="px-5 py-3">Compte</th>
                  <th className="px-5 py-3">Inscrit le</th>
                  <th className="px-5 py-3 text-right">Détails</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredCreators.map((creator) => (
                  <tr key={creator.user_id} className="hover:bg-gray-50/70">
                    <td className="px-5 py-4 font-bold text-gray-900">{creator.name}</td>
                    <td className="px-5 py-4 text-sm text-gray-600">{creator.email || '—'}</td>
                    <td className="px-5 py-4">
                      <StatusBadge tone={creator.status === 'active' ? 'green' : creator.status === 'suspended' ? 'red' : 'amber'}>
                        {creatorStatusLabel(creator)}
                      </StatusBadge>
                    </td>
                    <td className="px-5 py-4 text-sm text-gray-600">{creator.account_status || '—'}</td>
                    <td className="px-5 py-4 text-sm text-gray-600">{dateLabel(creator.created_at)}</td>
                    <td className="px-5 py-4 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedId(creator.user_id);
                          setRejecting(false);
                          setRejectReason('');
                          setReviewError(null);
                        }}
                        className="rounded-lg border border-[#128686]/20 px-3 py-2 text-xs font-bold text-[#0E6B6B] hover:bg-[#E7F4F4]"
                      >
                        Voir
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {mode === 'organizations' && selectedOrganization && (
        <div className="fixed inset-0 z-[180] flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4" onClick={() => setSelectedId(null)}>
          <section className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-7" onClick={(event) => event.stopPropagation()}>
            <header className="flex items-start justify-between gap-4 border-b border-gray-100 pb-4">
              <div className="flex items-start gap-3">
                <div className="rounded-2xl bg-[#E7F4F4] p-3 text-[#128686]"><Building2 size={22} /></div>
                <div>
                  <h3 className="text-xl font-bold text-gray-900">{selectedOrganization.name}</h3>
                  <p className="mt-1 text-sm text-gray-500">Dossier de vérification de l’organisation</p>
                </div>
              </div>
              <button type="button" onClick={() => setSelectedId(null)} className="rounded-xl p-2 text-gray-500 hover:bg-gray-100" aria-label="Fermer le dossier"><X size={18} /></button>
            </header>

            <div className="grid gap-3 py-5 sm:grid-cols-2">
              <Info label="Secteur" value={selectedOrganization.sector} />
              <Info label="Ville" value={selectedOrganization.city} />
              <Info label="E-mail professionnel" value={selectedOrganization.email} />
              <Info label="Téléphone" value={selectedOrganization.phone} />
              <Info label="Propriétaire" value={selectedOrganization.owner_name} />
              <Info label="Créée le" value={dateLabel(selectedOrganization.created_at)} />
            </div>

            <div className="flex flex-wrap gap-2 border-y border-gray-100 py-4">
              <StatusBadge tone={selectedOrganization.verification_status === 'approved' ? 'green' : selectedOrganization.verification_status === 'rejected' ? 'red' : selectedOrganization.verification_status === 'pending' ? 'amber' : 'gray'}>
                Revue : {organizationReviewLabel(selectedOrganization.verification_status)}
              </StatusBadge>
              <StatusBadge tone={selectedOrganization.status === 'active' ? 'green' : selectedOrganization.status === 'suspended' ? 'red' : 'amber'}>
                Compte : {organizationStatusLabel[selectedOrganization.status]}
              </StatusBadge>
            </div>

            {detailLoading ? (
              <div className="flex min-h-28 items-center justify-center"><Loader2 className="animate-spin text-[#128686]" /></div>
            ) : detailError ? (
              <p className="my-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{detailError}</p>
            ) : (
              <div className="grid gap-5 py-5 md:grid-cols-3">
                <div>
                  <h4 className="mb-2 flex items-center gap-2 text-sm font-bold text-gray-900"><UsersRound size={16} /> Membres ({members.length})</h4>
                  <ul className="space-y-2 text-xs text-gray-600">
                    {members.map((member) => (
                      <li key={member.user_id} className="rounded-lg bg-gray-50 p-2">
                        <span className="font-semibold">{member.name || member.user_id}</span>
                        <span className="ml-1 text-gray-400">· {member.member_role}</span>
                      </li>
                    ))}
                    {members.length === 0 && <li>Aucun membre trouvé.</li>}
                  </ul>
                </div>
                <div>
                  <h4 className="mb-2 text-sm font-bold text-gray-900">Briefs ({briefs.length})</h4>
                  <ul className="space-y-2 text-xs text-gray-600">
                    {briefs.map((brief) => <li key={brief.id} className="rounded-lg bg-gray-50 p-2"><span className="font-semibold">{brief.title}</span><span className="block mt-1">{brief.status} · {Number(brief.total_due || 0).toLocaleString('fr-FR')} FCFA</span></li>)}
                    {briefs.length === 0 && <li>Aucun brief trouvé.</li>}
                  </ul>
                </div>
                <div>
                  <h4 className="mb-2 text-sm font-bold text-gray-900">Campagnes ({campaigns.length})</h4>
                  <ul className="space-y-2 text-xs text-gray-600">
                    {campaigns.map((campaign) => <li key={campaign.id} className="rounded-lg bg-gray-50 p-2"><span className="font-semibold">{campaign.title}</span><span className="block mt-1">{campaign.status} · Budget restant {Number(campaign.remainingBudget || 0).toLocaleString('fr-FR')} FCFA</span></li>)}
                    {campaigns.length === 0 && <li>Aucune campagne trouvée.</li>}
                  </ul>
                </div>
              </div>
            )}

            {selectedOrganization.review_reason && (
              <p className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">
                Motif précédent : {selectedOrganization.review_reason}
              </p>
            )}
            {reviewError && <p className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{reviewError}</p>}

            {selectedOrganization.verification_status === 'pending' ? (
              rejecting ? (
                <div className="space-y-3 rounded-2xl border border-red-100 bg-red-50/60 p-4">
                  <label className="block text-sm font-bold text-gray-800" htmlFor="organization-rejection-reason">Motif du rejet</label>
                  <textarea
                    id="organization-rejection-reason"
                    rows={3}
                    value={rejectReason}
                    onChange={(event) => setRejectReason(event.target.value)}
                    className="w-full rounded-xl border border-red-200 bg-white p-3 text-sm outline-none focus:border-red-400"
                    placeholder="Expliquez pourquoi l’organisation ne peut pas être validée."
                  />
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => { setRejecting(false); setRejectReason(''); setReviewError(null); }} className="rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-bold text-gray-600">Annuler</button>
                    <button type="button" disabled={reviewing} onClick={() => void submitReview('rejected')} className="rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{reviewing ? 'Enregistrement…' : 'Confirmer le rejet'}</button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-2 border-t border-gray-100 pt-4 sm:flex-row sm:justify-end">
                  <button type="button" disabled={reviewing} onClick={() => setRejecting(true)} className="inline-flex items-center justify-center gap-2 rounded-xl border border-red-200 px-4 py-2.5 text-sm font-bold text-red-700 hover:bg-red-50 disabled:opacity-50">
                    <X size={16} /> Rejeter et suspendre
                  </button>
                  <button type="button" disabled={reviewing} onClick={() => void submitReview('approved')} className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50">
                    {reviewing ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
                    Approuver l’organisation
                  </button>
                </div>
              )
            ) : selectedOrganization.verification_status ? (
              <p className="border-t border-gray-100 pt-4 text-sm text-gray-500">
                Cette organisation a déjà été examinée le {dateLabel(selectedOrganization.reviewed_at)}.
              </p>
            ) : (
              <p className="border-t border-amber-100 bg-amber-50 p-3 text-sm text-amber-800">
                Appliquez la migration de revue des organisations avant d’enregistrer une décision.
              </p>
            )}
          </section>
        </div>
      )}

      {mode === 'creators' && selectedCreator && (
        <div className="fixed inset-0 z-[180] flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4" onClick={() => setSelectedId(null)}>
          <section className="w-full max-w-lg rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl" onClick={(event) => event.stopPropagation()}>
            <header className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="rounded-2xl bg-[#E7F4F4] p-3 text-[#128686]"><UserRound size={22} /></div>
                <div>
                  <h3 className="text-xl font-bold text-gray-900">{selectedCreator.name}</h3>
                  <p className="mt-1 flex items-center gap-1 text-sm text-gray-500"><Mail size={14} /> {selectedCreator.email || 'E-mail non renseigné'}</p>
                </div>
              </div>
              <button type="button" onClick={() => setSelectedId(null)} className="rounded-xl p-2 text-gray-500 hover:bg-gray-100" aria-label="Fermer le détail"><X size={18} /></button>
            </header>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <Info label="Statut du rôle" value={creatorStatusLabel(selectedCreator)} />
              <Info label="Statut du compte" value={selectedCreator.account_status} />
              <Info label="Demande de rôle le" value={dateLabel(selectedCreator.created_at)} />
              <Info label="Pays" value={selectedCreator.country} />
              <Info label="Téléphone" value={selectedCreator.phone} />
              <Info
                label="Vues moyennes / publication (30 j)"
                value={selectedCreator.average_views_per_post_30d?.toLocaleString('fr-FR')}
              />
            </div>
            <div className="mt-4 rounded-xl border border-gray-100 p-4">
              <h4 className="mb-3 text-sm font-bold text-gray-900">Profils sociaux à vérifier</h4>
              {selectedCreator.social_profiles.length ? (
                <ul className="space-y-2">
                  {selectedCreator.social_profiles.map((profile) => (
                    <li key={profile.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-gray-50 p-3 text-sm">
                      <div>
                        <span className="font-bold capitalize text-gray-800">{profile.platform}</span>
                        <span className="ml-2 text-gray-600">
                          {profile.identifier.startsWith('https://') ? (
                            <a href={profile.identifier} target="_blank" rel="noreferrer" className="text-[#128686] underline">
                              Ouvrir le profil
                            </a>
                          ) : profile.identifier}
                        </span>
                      </div>
                      <StatusBadge
                        tone={profile.verification_status === 'verified' ? 'green' : profile.verification_status === 'rejected' ? 'red' : 'amber'}
                      >
                        {profile.verification_status === 'verified'
                          ? 'Vérifié'
                          : profile.verification_status === 'rejected'
                            ? 'Refusé'
                            : 'À vérifier'}
                      </StatusBadge>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-gray-500">Aucun détail de profil disponible. Vérifiez que la migration 007 est appliquée.</p>
              )}
              <p className="mt-3 text-xs text-gray-500">
                L’approbation confirme une vérification manuelle du profil public; le lien seul ne prouve pas automatiquement sa propriété.
              </p>
            </div>
            {selectedCreator.review_reason && (
              <p className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">
                Motif du refus : {selectedCreator.review_reason}
              </p>
            )}
            {selectedCreator.reviewed_at && (
              <p className="mt-3 text-xs text-gray-500">Décision enregistrée le {dateLabel(selectedCreator.reviewed_at)}.</p>
            )}
            {reviewError && <p className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{reviewError}</p>}
            {selectedCreator.status === 'pending' && !creatorReviewSchemaAvailable ? (
              <p className="mt-5 border-t border-amber-100 bg-amber-50 p-3 text-sm text-amber-800">
                Appliquez les migrations `004_creator_profile_review.sql` et `007_creator_social_profiles.sql` pour examiner ce profil.
              </p>
            ) : selectedCreator.status === 'pending' ? (
              rejecting ? (
                <div className="mt-5 space-y-3 rounded-2xl border border-red-100 bg-red-50/60 p-4">
                  <label className="block text-sm font-bold text-gray-800" htmlFor="creator-rejection-reason">Motif du refus</label>
                  <textarea
                    id="creator-rejection-reason"
                    rows={3}
                    value={rejectReason}
                    onChange={(event) => setRejectReason(event.target.value)}
                    className="w-full rounded-xl border border-red-200 bg-white p-3 text-sm outline-none focus:border-red-400"
                    placeholder="Expliquez pourquoi la demande créateur ne peut pas être acceptée."
                  />
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => { setRejecting(false); setRejectReason(''); setReviewError(null); }} className="rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-bold text-gray-600">Annuler</button>
                    <button type="button" disabled={reviewing} onClick={() => void submitCreatorReview('rejected')} className="rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{reviewing ? 'Enregistrement…' : 'Confirmer le refus'}</button>
                  </div>
                </div>
              ) : (
                <div className="mt-5 flex flex-col gap-2 border-t border-gray-100 pt-4 sm:flex-row sm:justify-end">
                  <button type="button" disabled={reviewing} onClick={() => setRejecting(true)} className="inline-flex items-center justify-center gap-2 rounded-xl border border-red-200 px-4 py-2.5 text-sm font-bold text-red-700 hover:bg-red-50 disabled:opacity-50">
                    <X size={16} /> Refuser la demande
                  </button>
                  <button type="button" disabled={reviewing} onClick={() => void submitCreatorReview('approved')} className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50">
                    {reviewing ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
                    Approuver le profil
                  </button>
                </div>
              )
            ) : (
              <p className="mt-5 border-t border-gray-100 pt-4 text-sm text-gray-500">
                Cette demande a déjà été examinée.
              </p>
            )}
          </section>
        </div>
      )}

      {mode === 'creators' && pendingCount > 0 && (
        <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          <Clock3 size={15} className="mt-0.5 shrink-0" />
          Les demandes en attente peuvent être approuvées ou refusées depuis la fiche du créateur.
        </p>
      )}
    </div>
  );
};

const Info: React.FC<{ label: string; value?: string | number | null }> = ({ label, value }) => (
  <div className="rounded-xl border border-gray-100 bg-gray-50 p-3">
    <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500">{label}</p>
    <p className="mt-1 break-words text-sm font-semibold text-gray-900">{value || '—'}</p>
  </div>
);

export default AdminMarketplaceDirectory;
