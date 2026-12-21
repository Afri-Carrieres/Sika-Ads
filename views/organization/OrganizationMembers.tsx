import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Loader2, Mail, Shield, Trash2, UserPlus, Users } from 'lucide-react';
import { OrganizationMemberRole } from '../../types';
import {
  getOrganizationMemberDirectory,
  getPendingOrganizationInvitations,
  inviteOrganizationMember,
  OrganizationMemberDirectoryEntry,
  PendingOrganizationInvitation,
  removeOrganizationMember,
  revokeOrganizationInvitation,
  updateOrganizationMemberRole,
} from '../../services/marketplace/organizationService';
import { ORG_MEMBER_ROLE_LABELS } from '../../services/marketplace/statusLabels';

interface OrganizationMembersProps {
  organizationId: string;
  organizationName: string;
  isOwner: boolean;
}

const OrganizationMembers: React.FC<OrganizationMembersProps> = ({
  organizationId,
  organizationName,
  isOwner,
}) => {
  const [members, setMembers] = useState<OrganizationMemberDirectoryEntry[]>([]);
  const [invitations, setInvitations] = useState<PendingOrganizationInvitation[]>([]);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<OrganizationMemberRole>('manager');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const loadMembers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [memberRows, invitationRows] = await Promise.all([
        getOrganizationMemberDirectory(organizationId),
        isOwner ? getPendingOrganizationInvitations(organizationId) : Promise.resolve([]),
      ]);
      setMembers(memberRows);
      setInvitations(invitationRows);
    } catch (loadError) {
      console.error('Erreur de chargement des membres de l’organisation:', loadError);
      setError(loadError instanceof Error ? loadError.message : 'Impossible de charger les membres.');
    } finally {
      setLoading(false);
    }
  }, [isOwner, organizationId]);

  useEffect(() => {
    void loadMembers();
  }, [loadMembers]);

  const handleInvite = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setMessage('');
    setSaving(true);
    try {
      await inviteOrganizationMember(organizationId, email, role);
      setEmail('');
      setMessage(`Invitation envoyée à ${email.trim()}.`);
      await loadMembers();
    } catch (inviteError) {
      console.error('Erreur lors de l’invitation d’un membre:', inviteError);
      setError(inviteError instanceof Error ? inviteError.message : 'Impossible d’envoyer l’invitation.');
    } finally {
      setSaving(false);
    }
  };

  const handleRoleChange = async (userId: string, nextRole: Exclude<OrganizationMemberRole, 'owner'>) => {
    setError('');
    try {
      await updateOrganizationMemberRole(organizationId, userId, nextRole);
      await loadMembers();
    } catch (updateError) {
      console.error('Erreur lors de la modification du rôle d’un membre:', updateError);
      setError(updateError instanceof Error ? updateError.message : 'Impossible de modifier ce rôle.');
    }
  };

  const handleRemove = async (member: OrganizationMemberDirectoryEntry) => {
    if (!window.confirm(`Retirer ${member.email} de « ${organizationName} » ?`)) return;
    setError('');
    try {
      await removeOrganizationMember(organizationId, member.user_id);
      await loadMembers();
    } catch (removeError) {
      console.error('Erreur lors du retrait d’un membre:', removeError);
      setError(removeError instanceof Error ? removeError.message : 'Impossible de retirer ce membre.');
    }
  };

  const handleRevoke = async (invitation: PendingOrganizationInvitation) => {
    if (!window.confirm(`Révoquer l’invitation envoyée à ${invitation.email} ?`)) return;
    setError('');
    try {
      await revokeOrganizationInvitation(invitation.id);
      await loadMembers();
    } catch (revokeError) {
      console.error('Erreur lors de la révocation d’une invitation:', revokeError);
      setError(revokeError instanceof Error ? revokeError.message : 'Impossible de révoquer cette invitation.');
    }
  };

  return (
    <section className="space-y-5 rounded-3xl border border-gray-100 bg-white p-5 shadow-sm md:p-7">
      <header className="flex items-start gap-3">
        <div className="rounded-xl bg-[#E7F4F4] p-2.5 text-[#128686]"><Users size={20} /></div>
        <div>
          <h3 className="font-bold text-gray-900">Membres de l’organisation</h3>
          <p className="mt-1 text-xs text-gray-500">Gérez les accès et les responsabilités de votre équipe.</p>
        </div>
      </header>

      {error && <p role="alert" className="flex items-start gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-700"><AlertCircle size={16} className="mt-0.5 shrink-0" />{error}</p>}
      {message && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700">{message}</p>}

      {isOwner && (
        <form onSubmit={handleInvite} className="grid gap-3 rounded-2xl bg-gray-50 p-4 md:grid-cols-[1fr_auto_auto]">
          <label className="block">
            <span className="mb-1.5 block text-xs font-bold text-gray-600">Adresse e-mail</span>
            <input
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="membre@exemple.com"
              className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-3 text-sm outline-none focus:border-[#128686]"
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-bold text-gray-600">Rôle à l’arrivée</span>
            <select
              value={role}
              onChange={(event) => setRole(event.target.value as OrganizationMemberRole)}
              className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-3 text-sm outline-none focus:border-[#128686]"
            >
              <option value="manager">Gestionnaire</option>
              <option value="viewer">Lecteur</option>
              <option value="owner">Propriétaire</option>
            </select>
          </label>
          <button
            type="submit"
            disabled={saving}
            className="mt-auto inline-flex items-center justify-center gap-2 rounded-xl bg-[#128686] px-4 py-3 text-sm font-bold text-white disabled:opacity-60"
          >
            {saving ? <Loader2 size={16} className="animate-spin" /> : <UserPlus size={16} />}
            Inviter
          </button>
          {role === 'owner' && (
            <p className="text-xs leading-5 text-amber-800 md:col-span-3">
              <Shield size={14} className="mr-1 inline" />
              Si l’invitation est acceptée, la propriété sera transférée et vous deviendrez Gestionnaire.
            </p>
          )}
        </form>
      )}

      {loading ? (
        <div className="flex justify-center py-6"><Loader2 className="animate-spin text-[#128686]" /></div>
      ) : (
        <div className="divide-y divide-gray-100">
          {members.map((member) => (
            <div key={member.user_id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-gray-900">{member.name || member.email}</p>
                <p className="flex items-center gap-1 truncate text-xs text-gray-500"><Mail size={12} />{member.email}</p>
              </div>
              <div className="flex items-center gap-2">
                {isOwner && member.member_role !== 'owner' ? (
                  <>
                    <select
                      value={member.member_role}
                      aria-label={`Rôle de ${member.email}`}
                      onChange={(event) => void handleRoleChange(member.user_id, event.target.value as 'manager' | 'viewer')}
                      className="rounded-lg border border-gray-200 bg-white px-2.5 py-2 text-xs font-semibold"
                    >
                      <option value="manager">Gestionnaire</option>
                      <option value="viewer">Lecteur</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => void handleRemove(member)}
                      aria-label={`Retirer ${member.email}`}
                      className="rounded-lg p-2 text-red-600 hover:bg-red-50"
                    >
                      <Trash2 size={16} />
                    </button>
                  </>
                ) : (
                  <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-bold text-gray-600">
                    {ORG_MEMBER_ROLE_LABELS[member.member_role]}
                  </span>
                )}
              </div>
            </div>
          ))}
          {!members.length && <p className="py-4 text-sm text-gray-500">Aucun membre trouvé.</p>}
        </div>
      )}

      {isOwner && invitations.length > 0 && (
        <div className="border-t border-gray-100 pt-4">
          <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-gray-500">Invitations en attente</h4>
          <ul className="space-y-2">
            {invitations.map((invitation) => (
              <li key={invitation.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50/70 px-3 py-2.5">
                <div>
                  <p className="text-sm font-semibold text-gray-800">{invitation.email}</p>
                  <p className="text-xs text-gray-500">{ORG_MEMBER_ROLE_LABELS[invitation.member_role]} · expire le {new Date(invitation.expires_at).toLocaleDateString('fr-FR')}</p>
                </div>
                <button type="button" onClick={() => void handleRevoke(invitation)} className="text-xs font-bold text-red-700 hover:underline">
                  Révoquer
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {!isOwner && <p className="text-xs text-gray-500">Seul le propriétaire peut envoyer des invitations et modifier les rôles.</p>}
    </section>
  );
};

export default OrganizationMembers;
