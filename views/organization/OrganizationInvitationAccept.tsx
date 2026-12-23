import React, { useEffect, useState } from 'react';
import { AlertCircle, Building2, CheckCircle2, Loader2, Mail } from 'lucide-react';
import { AccountType, OrganizationMemberRole } from '../../types';
import {
  acceptOrganizationInvitation,
  getOrganizationInvitationDetails,
  OrganizationInvitationDetails,
} from '../../services/marketplace/organizationService';
import { ORG_MEMBER_ROLE_LABELS } from '../../services/marketplace/statusLabels';

interface OrganizationInvitationAcceptProps {
  token: string;
  userEmail?: string | null;
  accountType?: AccountType | null;
  onLogin: () => void;
  onRegister: () => void;
  onDismiss: () => void;
  onAccepted: (organizationId: string) => void;
}

const OrganizationInvitationAccept: React.FC<OrganizationInvitationAcceptProps> = ({
  token,
  userEmail,
  accountType,
  onLogin,
  onRegister,
  onDismiss,
  onAccepted,
}) => {
  const [invitation, setInvitation] = useState<OrganizationInvitationDetails | null>(null);
  const [loading, setLoading] = useState(Boolean(userEmail));
  const [accepting, setAccepting] = useState(false);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!userEmail || !token) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    getOrganizationInvitationDetails(token)
      .then((details) => {
        if (active) {
          setInvitation(details);
          setError('');
        }
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Invitation invalide ou expirée.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [token, userEmail]);

  const handleAccept = async () => {
    if (!consent) {
      setError('Confirmez votre accord avant d’accepter l’invitation.');
      return;
    }
    setAccepting(true);
    setError('');
    try {
      const result = await acceptOrganizationInvitation(token);
      onAccepted(result.organization_id);
    } catch (acceptError) {
      console.error('Erreur lors de l’acceptation d’une invitation organisation:', acceptError);
      setError(acceptError instanceof Error ? acceptError.message : 'Impossible d’accepter cette invitation.');
    } finally {
      setAccepting(false);
    }
  };

  const roleLabel = (role: OrganizationMemberRole) => ORG_MEMBER_ROLE_LABELS[role];
  const changesAccount = accountType !== 'organization';

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <section className="w-full max-w-xl rounded-3xl border border-gray-100 bg-white p-6 shadow-xl sm:p-9">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E7F4F4] text-[#128686]">
          <Building2 size={24} />
        </div>
        <h1 className="mt-5 text-2xl font-bold text-gray-900">Invitation à rejoindre une organisation</h1>

        {!userEmail ? (
          <>
            <p className="mt-3 text-sm leading-6 text-gray-600">
              Connectez-vous avec l’adresse e-mail qui a reçu l’invitation. Si vous n’avez pas encore de compte, créez-en un avec cette même adresse.
            </p>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              <button type="button" onClick={onLogin} className="rounded-xl bg-[#128686] px-4 py-3 text-sm font-bold text-white">
                Se connecter
              </button>
              <button type="button" onClick={onRegister} className="rounded-xl border border-gray-200 px-4 py-3 text-sm font-bold text-gray-700">
                Créer un compte
              </button>
            </div>
          </>
        ) : loading ? (
          <div className="flex justify-center py-10"><Loader2 className="animate-spin text-[#128686]" /></div>
        ) : invitation ? (
          <>
            <div className="mt-4 rounded-2xl bg-gray-50 p-4">
              <p className="font-bold text-gray-900">{invitation.organization_name}</p>
              <p className="mt-1 text-sm text-gray-600">Rôle proposé : <strong>{roleLabel(invitation.member_role)}</strong></p>
              <p className="mt-1 text-xs text-gray-500">Invitation envoyée à {invitation.email}</p>
            </div>

            {invitation.member_role === 'owner' && (
              <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900">
                En acceptant, vous deviendrez propriétaire. Le propriétaire actuel sera rétrogradé au rôle Gestionnaire.
              </p>
            )}
            {changesAccount && (
              <p className="mt-4 rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm leading-6 text-blue-900">
                Accepter changera votre espace principal pour <strong>Organisation</strong>. Votre rôle Diffuseur ou Créateur sera suspendu. Les missions Créateur en cours doivent être terminées avant l’acceptation.
              </p>
            )}

            <label className="mt-5 flex items-start gap-3 rounded-xl border border-gray-200 p-4 text-sm text-gray-700">
              <input
                type="checkbox"
                checked={consent}
                onChange={(event) => setConsent(event.target.checked)}
                className="mt-0.5 accent-[#128686]"
              />
              <span>
                Je confirme accepter le rôle proposé
                {changesAccount ? ' et le changement vers mon espace Organisation' : ''}
                {invitation.member_role === 'owner' ? ', avec le transfert de propriété indiqué' : ''}.
              </span>
            </label>

            <button
              type="button"
              onClick={() => void handleAccept()}
              disabled={!consent || accepting}
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#128686] px-4 py-3.5 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              {accepting ? <Loader2 size={17} className="animate-spin" /> : <CheckCircle2 size={17} />}
              Accepter l’invitation
            </button>
            <button type="button" onClick={onDismiss} className="mt-3 w-full rounded-xl px-4 py-2.5 text-sm font-bold text-gray-500 hover:bg-gray-50">
              Décider plus tard
            </button>
          </>
        ) : null}

        {error && (
          <p role="alert" className="mt-5 flex items-start gap-2 rounded-xl bg-red-50 p-4 text-sm text-red-700">
            <AlertCircle size={17} className="mt-0.5 shrink-0" />{error}
          </p>
        )}
        {!userEmail && <p className="mt-5 flex items-center gap-2 text-xs text-gray-500"><Mail size={14} />L’accès est réservé à l’adresse destinataire de l’invitation.</p>}
      </section>
    </main>
  );
};

export default OrganizationInvitationAccept;
