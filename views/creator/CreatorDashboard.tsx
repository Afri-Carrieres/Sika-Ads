import React, { useCallback, useEffect, useState } from 'react';
import {
  Sparkles,
  Clock,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Briefcase,
  FileSearch,
  Wallet,
  ArrowRight,
  Ban,
} from 'lucide-react';
import { useUserData } from '../../hooks/useUserData';
import {
  getMyAssignments,
  getMyCreatorLedger,
  getMyCreatorRole,
  getOpenBriefs,
  requestCreatorRole,
  CreatorAssignmentWithBrief,
} from '../../services/marketplace/creatorService';
import {
  ASSIGNMENT_STATUS_BADGES,
  formatDateFr,
  formatFcfa,
} from '../../services/marketplace/statusLabels';
import { Brief, LedgerEntry, Notification, UserMarketplaceRole } from '../../types';

interface CreatorDashboardProps {
  onNavigate: (tab: string) => void;
  addNotification?: (notif: Omit<Notification, 'id' | 'createdAt' | 'read'>) => void;
}

const CreatorDashboard: React.FC<CreatorDashboardProps> = ({
  onNavigate,
  addNotification,
}) => {
  const { user } = useUserData();
  const [creatorRole, setCreatorRole] = useState<UserMarketplaceRole | null>(null);
  const [assignments, setAssignments] = useState<CreatorAssignmentWithBrief[]>([]);
  const [openBriefs, setOpenBriefs] = useState<Brief[]>([]);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [requesting, setRequesting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!user?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const role = await getMyCreatorRole(user.id);
      setCreatorRole(role);
      if (role?.status === 'active') {
        const [assigns, briefs, entries] = await Promise.all([
          getMyAssignments(user.id).catch(() => []),
          getOpenBriefs().catch(() => []),
          getMyCreatorLedger(user.id).catch(() => []),
        ]);
        setAssignments(assigns);
        setOpenBriefs(briefs);
        setLedger(entries);
      }
    } catch (err: any) {
      setError(err?.message || 'Impossible de charger votre espace créateur.');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRequestCreator = async () => {
    if (!user?.id) return;
    setRequesting(true);
    try {
      const created = await requestCreatorRole(user.id);
      setCreatorRole(created);
      addNotification?.({
        title: '✅ Demande envoyée',
        message: 'Votre demande de profil créateur est en attente de validation par l’équipe.',
        type: 'status',
      });
    } catch (err: any) {
      alert(err?.message || 'Erreur lors de la demande.');
    } finally {
      setRequesting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[300px]">
        <Loader2 className="animate-spin text-[#128686]" size={32} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-[2rem] p-6 text-red-700 flex items-center gap-3">
        <AlertCircle size={20} />
        <span className="text-sm font-medium">{error}</span>
      </div>
    );
  }

  // Pas encore créateur
  if (!creatorRole) {
    return (
      <div className="max-w-2xl mx-auto bg-white rounded-[2rem] border border-gray-100 p-8 md:p-10 shadow-sm space-y-6 animate-in fade-in duration-500">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-[#E7F4F4] text-[#128686] flex items-center justify-center">
            <Sparkles size={28} />
          </div>
          <div>
            <h2 className="text-2xl font-bold text-gray-900">Devenir Créateur UGC</h2>
            <p className="text-sm text-gray-500">
              Produisez des vidéos et visuels pour les marques et percevez un forfait garanti par brief.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="p-4 rounded-2xl bg-gray-50 border border-gray-100">
            <p className="font-bold text-gray-900">70 % à la validation du contenu</p>
            <p className="text-xs text-gray-500 mt-1">
              Dès que l’organisation valide votre livrable, 70 % du forfait est crédité sur votre solde.
            </p>
          </div>
          <div className="p-4 rounded-2xl bg-gray-50 border border-gray-100">
            <p className="font-bold text-gray-900">30 % après publication</p>
            <p className="text-xs text-gray-500 mt-1">
              Publiez sur vos réseaux, soumettez la preuve et recevez le solde après la durée minimale en ligne.
            </p>
          </div>
        </div>

        <button
          onClick={handleRequestCreator}
          disabled={requesting}
          className="w-full bg-[#128686] hover:bg-[#0E6B6B] text-white py-3.5 rounded-2xl font-bold text-xs uppercase tracking-widest shadow-lg shadow-[#128686]/20 flex items-center justify-center gap-2 disabled:opacity-60"
        >
          {requesting ? <Loader2 className="animate-spin" size={16} /> : <Sparkles size={16} />}
          Activer mon profil Créateur
        </button>
      </div>
    );
  }

  if (creatorRole.status === 'pending') {
    return (
      <div className="max-w-xl mx-auto bg-amber-50 border border-amber-200 rounded-[2rem] p-8 text-amber-900 space-y-3">
        <div className="flex items-center gap-3">
          <Clock size={24} className="text-amber-600" />
          <h2 className="text-xl font-bold">Profil Créateur en attente de validation</h2>
        </div>
        <p className="text-sm">
          Votre candidature a bien été enregistrée. L’équipe Sika Ads doit activer votre rôle créateur avant que vous puissiez consulter les briefs ouverts et recevoir des affectations.
        </p>
      </div>
    );
  }

  if (creatorRole.status === 'suspended') {
    return (
      <div className="max-w-xl mx-auto bg-red-50 border border-red-200 rounded-[2rem] p-8 text-red-900 space-y-3">
        <div className="flex items-center gap-3">
          <Ban size={24} className="text-red-600" />
          <h2 className="text-xl font-bold">Profil Créateur suspendu</h2>
        </div>
        <p className="text-sm">
          Votre profil créateur est actuellement suspendu. Contactez le support Sika Ads pour plus d’informations.
        </p>
      </div>
    );
  }

  const invitedCount = assignments.filter((a) => a.status === 'invited').length;
  const activeCount = assignments.filter((a) =>
    ['accepted', 'delivered', 'changes_requested', 'approved'].includes(a.status)
  ).length;
  const totalCreatorEarned = ledger.reduce((acc, l) => acc + Number(l.amount || 0), 0);

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-2xl font-bold text-gray-900">Espace Créateur UGC</h2>
            <span className="px-3 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
              Créateur actif
            </span>
          </div>
          <p className="text-sm text-gray-500 mt-1">
            Consultez les briefs ouverts, gérez vos affectations et suivez vos gains créateur.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => onNavigate('creator/briefs')}
            className="px-5 py-3 rounded-2xl bg-[#128686] hover:bg-[#0E6B6B] text-white text-xs font-bold uppercase tracking-widest shadow-sm"
          >
            Briefs ouverts ({openBriefs.length})
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm">
          <div className="flex items-center justify-between text-gray-400 text-xs font-bold uppercase tracking-wider">
            <span>Invitations en attente</span>
            <Briefcase size={16} className="text-amber-500" />
          </div>
          <p className="text-2xl font-bold text-gray-900 mt-2">{invitedCount}</p>
          <p className="text-xs text-gray-500 mt-1">À accepter ou refuser</p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm">
          <div className="flex items-center justify-between text-gray-400 text-xs font-bold uppercase tracking-wider">
            <span>Missions en cours</span>
            <CheckCircle2 size={16} className="text-[#128686]" />
          </div>
          <p className="text-2xl font-bold text-gray-900 mt-2">{activeCount}</p>
          <p className="text-xs text-gray-500 mt-1">Sur {assignments.length} au total</p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm">
          <div className="flex items-center justify-between text-gray-400 text-xs font-bold uppercase tracking-wider">
            <span>Gains Créateur</span>
            <Wallet size={16} className="text-emerald-600" />
          </div>
          <p className="text-2xl font-bold text-gray-900 mt-2">{formatFcfa(totalCreatorEarned)}</p>
          <p className="text-xs text-gray-500 mt-1">Versés via le grand livre</p>
        </div>
      </div>

      {/* Raccourcis */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <button
          onClick={() => onNavigate('creator/assignments')}
          className="text-left bg-white hover:border-[#128686]/40 transition-all rounded-2xl p-6 border border-gray-100 shadow-sm group"
        >
          <div className="flex items-center justify-between mb-3">
            <div className="w-10 h-10 rounded-xl bg-[#E7F4F4] text-[#128686] flex items-center justify-center">
              <Briefcase size={20} />
            </div>
            <ArrowRight size={18} className="text-gray-300 group-hover:text-[#128686]" />
          </div>
          <h3 className="font-bold text-gray-900">Mes Missions ({assignments.length})</h3>
          <p className="text-xs text-gray-500 mt-1">
            Répondre aux invitations, livrer vos contenus UGC et déclarer vos publications.
          </p>
        </button>

        <button
          onClick={() => onNavigate('creator/briefs')}
          className="text-left bg-white hover:border-[#128686]/40 transition-all rounded-2xl p-6 border border-gray-100 shadow-sm group"
        >
          <div className="flex items-center justify-between mb-3">
            <div className="w-10 h-10 rounded-xl bg-[#E7F4F4] text-[#128686] flex items-center justify-center">
              <FileSearch size={20} />
            </div>
            <ArrowRight size={18} className="text-gray-300 group-hover:text-[#128686]" />
          </div>
          <h3 className="font-bold text-gray-900">Catalogue des Briefs Ouverts ({openBriefs.length})</h3>
          <p className="text-xs text-gray-500 mt-1">
            Explorez les briefs disponibles publiés par les organisations.
          </p>
        </button>
      </div>

      {/* Affectations récentes */}
      <div className="bg-white rounded-[2rem] border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-6 py-5 border-b border-gray-100 flex items-center justify-between">
          <h3 className="font-bold text-gray-900">Missions récentes</h3>
          <button
            onClick={() => onNavigate('creator/assignments')}
            className="text-xs font-bold text-[#128686] hover:underline"
          >
            Tout voir
          </button>
        </div>
        {assignments.length === 0 ? (
          <div className="p-8 text-center text-sm text-gray-400">
            Vous n’avez pas encore d’affectation.
          </div>
        ) : (
          <div className="divide-y divide-gray-50">
            {assignments.slice(0, 5).map((a) => {
              const badge = ASSIGNMENT_STATUS_BADGES[a.status];
              return (
                <div
                  key={a.id}
                  className="px-6 py-4 flex flex-wrap items-center justify-between gap-3 hover:bg-gray-50/40"
                >
                  <div>
                    <p className="font-bold text-gray-900 text-sm">
                      {a.brief?.title || `Brief #${a.brief_id.slice(0, 8)}`}
                    </p>
                    <p className="text-xs text-gray-500">
                      Forfait : {formatFcfa(a.fee)} • {formatDateFr(a.created_at)}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span
                      className={`px-3 py-1 rounded-full text-[11px] font-bold border ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                    <button
                      onClick={() => onNavigate(`creator/assignments/${a.id}`)}
                      className="px-3.5 py-1.5 rounded-xl bg-[#E7F4F4] text-[#128686] text-xs font-bold"
                    >
                      Ouvrir
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default CreatorDashboard;
