import React, { useEffect, useState } from 'react';
import {
  Building2,
  Plus,
  FileText,
  FolderOpen,
  Megaphone,
  Users,
  Wallet,
  CheckCircle2,
  Clock,
  AlertCircle,
  Loader2,
  ArrowRight,
  Edit3,
  Save,
  X,
} from 'lucide-react';
import { useActiveOrganization } from '../../hooks/useActiveOrganization';
import {
  createOrganization,
  getOrganizationAssets,
  getOrganizationBriefs,
  getOrganizationLedger,
  getOrganizationMembers,
  updateOrganizationProfile,
} from '../../services/marketplace/organizationService';
import {
  formatDateFr,
  formatFcfa,
  ORG_MEMBER_ROLE_LABELS,
  ORG_STATUS_BADGES,
} from '../../services/marketplace/statusLabels';
import { Brief, CreativeAsset, LedgerEntry, Notification, OrganizationMember } from '../../types';
import OrganizationMembers from './OrganizationMembers';

interface OrganizationDashboardProps {
  onNavigate: (tab: string) => void;
  addNotification?: (notif: Omit<Notification, 'id' | 'createdAt' | 'read'>) => void;
}

const OrganizationDashboard: React.FC<OrganizationDashboardProps> = ({
  onNavigate,
  addNotification,
}) => {
  const {
    memberships,
    activeOrg,
    memberRole,
    isOwner,
    loading,
    error,
    setActiveOrgId,
    refresh,
  } = useActiveOrganization();

  const [briefs, setBriefs] = useState<Brief[]>([]);
  const [assets, setAssets] = useState<CreativeAsset[]>([]);
  const [members, setMembers] = useState<OrganizationMember[]>([]);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [statsLoading, setStatsLoading] = useState(false);

  // Create org modal / form
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [orgName, setOrgName] = useState('');
  const [orgSector, setOrgSector] = useState('');
  const [orgCity, setOrgCity] = useState('');
  const [orgPhone, setOrgPhone] = useState('');
  const [orgEmail, setOrgEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  // Edit org profile
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editEmail, setEditEmail] = useState('');

  useEffect(() => {
    if (!activeOrg?.id) {
      setBriefs([]);
      setAssets([]);
      setMembers([]);
      setLedger([]);
      return;
    }

    let cancelled = false;
    setStatsLoading(true);
    Promise.all([
      getOrganizationBriefs(activeOrg.id).catch(() => []),
      getOrganizationAssets(activeOrg.id).catch(() => []),
      getOrganizationMembers(activeOrg.id).catch(() => []),
      getOrganizationLedger(activeOrg.id).catch(() => []),
    ])
      .then(([b, a, m, l]) => {
        if (cancelled) return;
        setBriefs(b);
        setAssets(a);
        setMembers(m);
        setLedger(l);
      })
      .finally(() => {
        if (!cancelled) setStatsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeOrg?.id]);

  const handleCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!orgName.trim() || !orgSector.trim() || !orgCity.trim() || !orgPhone.trim() || !orgEmail.trim()) {
      setFormError('Le nom, le secteur, la ville, le téléphone et l’e-mail professionnel sont obligatoires.');
      return;
    }
    setSubmitting(true);
    try {
      const newId = await createOrganization({
        name: orgName,
        sector: orgSector,
        city: orgCity,
        phone: orgPhone,
        email: orgEmail,
      });
      setActiveOrgId(newId);
      setShowCreateModal(false);
      setOrgName('');
      setOrgSector('');
      setOrgCity('');
      setOrgPhone('');
      setOrgEmail('');
      addNotification?.({
        title: '✅ Organisation créée',
        message: 'Votre espace entreprise est actif immédiatement. La revue administrative sera effectuée après sa création.',
        type: 'status',
      });
      await refresh();
    } catch (err: any) {
      setFormError(err?.message || 'Erreur lors de la création.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartEdit = () => {
    if (!activeOrg) return;
    setEditName(activeOrg.name);
    setEditPhone(activeOrg.phone || '');
    setEditEmail(activeOrg.email || '');
    setIsEditing(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg || !editName.trim()) return;
    setSubmitting(true);
    try {
      await updateOrganizationProfile(activeOrg.id, {
        name: editName,
        phone: editPhone,
        email: editEmail,
      });
      setIsEditing(false);
      addNotification?.({
        title: '✅ Organisation mise à jour',
        message: 'Les informations de votre organisation ont été enregistrées.',
        type: 'status',
      });
      await refresh();
    } catch (err: any) {
      alert(err?.message || 'Impossible de mettre à jour l’organisation.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[320px]">
        <Loader2 className="animate-spin text-[#128686]" size={32} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-[2rem] p-8 text-red-700 flex items-start gap-3">
        <AlertCircle className="shrink-0 mt-0.5" size={20} />
        <div>
          <h3 className="font-bold text-base">Erreur de chargement</h3>
          <p className="text-sm mt-1">{error}</p>
        </div>
      </div>
    );
  }

  // Onboarding si aucune organisation
  if (memberships.length === 0) {
    return (
      <div className="max-w-2xl mx-auto space-y-6 animate-in fade-in duration-500">
        <div className="bg-white rounded-[2rem] border border-gray-100 shadow-sm p-8 md:p-10 space-y-6">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-[#E7F4F4] text-[#128686] flex items-center justify-center">
              <Building2 size={28} />
            </div>
            <div>
              <h2 className="text-2xl font-bold text-gray-900">Espace Organisation</h2>
              <p className="text-sm text-gray-500">
                Publiez des briefs créateurs UGC, validez vos contenus et lancez vos campagnes de diffusion.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
            <div className="p-4 rounded-2xl bg-gray-50 border border-gray-100">
              <p className="font-bold text-gray-900 mb-1">1. Briefs UGC</p>
              <p className="text-xs text-gray-500">Commandez des vidéos ou visuels sur mesure à des créateurs vérifiés.</p>
            </div>
            <div className="p-4 rounded-2xl bg-gray-50 border border-gray-100">
              <p className="font-bold text-gray-900 mb-1">2. Validation sécurisée</p>
              <p className="text-xs text-gray-500">Validez les livrables avant de libérer la rémunération du créateur.</p>
            </div>
            <div className="p-4 rounded-2xl bg-gray-50 border border-gray-100">
              <p className="font-bold text-gray-900 mb-1">3. Diffusion massive</p>
              <p className="text-xs text-gray-500">Transformez vos contenus approuvés en campagnes pour les diffuseurs.</p>
            </div>
          </div>

          <form onSubmit={handleCreateOrg} className="space-y-4 pt-2 border-t border-gray-100">
            <h3 className="text-sm font-bold uppercase tracking-widest text-gray-500">
              Créer mon organisation
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-bold text-gray-600 mb-1.5">
                  Nom de l’entreprise / marque *
                </label>
                <input
                  type="text"
                  required
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  placeholder="Ex: Boutique Togo Express"
                  className="w-full px-4 py-3 rounded-xl bg-gray-50 border border-gray-200 focus:bg-white focus:border-[#128686] outline-none text-sm font-medium"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-600 mb-1.5">Secteur d’activité *</label>
                <input
                  type="text"
                  required
                  value={orgSector}
                  onChange={(e) => setOrgSector(e.target.value)}
                  placeholder="Ex: Commerce, restauration"
                  className="w-full px-4 py-3 rounded-xl bg-gray-50 border border-gray-200 focus:bg-white focus:border-[#128686] outline-none text-sm font-medium"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-600 mb-1.5">Ville *</label>
                <input
                  type="text"
                  required
                  value={orgCity}
                  onChange={(e) => setOrgCity(e.target.value)}
                  placeholder="Ex: Lomé"
                  className="w-full px-4 py-3 rounded-xl bg-gray-50 border border-gray-200 focus:bg-white focus:border-[#128686] outline-none text-sm font-medium"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-600 mb-1.5">Téléphone</label>
                <input
                  type="tel"
                  required
                  value={orgPhone}
                  onChange={(e) => setOrgPhone(e.target.value)}
                  placeholder="+228 90 00 00 00"
                  className="w-full px-4 py-3 rounded-xl bg-gray-50 border border-gray-200 focus:bg-white focus:border-[#128686] outline-none text-sm font-medium"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-600 mb-1.5">E-mail pro</label>
                <input
                  type="email"
                  required
                  value={orgEmail}
                  onChange={(e) => setOrgEmail(e.target.value)}
                  placeholder="contact@entreprise.tg"
                  className="w-full px-4 py-3 rounded-xl bg-gray-50 border border-gray-200 focus:bg-white focus:border-[#128686] outline-none text-sm font-medium"
                />
              </div>
            </div>

            {formError && (
              <div className="p-3 rounded-xl bg-red-50 text-red-600 text-xs font-bold flex items-center gap-2">
                <AlertCircle size={15} /> {formError}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full bg-[#128686] hover:bg-[#0E6B6B] text-white py-3.5 rounded-2xl font-bold text-xs uppercase tracking-widest shadow-lg shadow-[#128686]/20 transition-all flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {submitting ? <Loader2 className="animate-spin" size={16} /> : <Plus size={16} />}
              Créer mon organisation
            </button>
          </form>
        </div>
      </div>
    );
  }

  const statusBadge = activeOrg ? ORG_STATUS_BADGES[activeOrg.status] : ORG_STATUS_BADGES.pending;
  const openBriefsCount = briefs.filter((b) => ['open', 'in_progress'].includes(b.status)).length;
  const approvedAssetsCount = assets.filter((a) => a.moderation_status === 'approved').length;
  const escrowTotal = ledger
    .filter((l) => l.bucket === 'brief_escrow' || l.bucket === 'campaign_escrow')
    .reduce((acc, l) => acc + Number(l.amount || 0), 0);

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      {/* Header + Org Selector */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-[#128686] text-white flex items-center justify-center shrink-0 shadow-lg shadow-[#128686]/20">
            <Building2 size={24} />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-2xl font-bold text-gray-900">{activeOrg?.name}</h2>
              <span
                className={`px-3 py-1 rounded-full text-[11px] font-bold border ${statusBadge.className}`}
              >
                {statusBadge.label}
              </span>
              {activeOrg?.verification_status === 'pending' && (
                <span className="px-3 py-1 rounded-full text-[11px] font-bold border border-amber-200 bg-amber-50 text-amber-700">
                  Revue admin en attente
                </span>
              )}
              {activeOrg?.verification_status === 'approved' && (
                <span className="px-3 py-1 rounded-full text-[11px] font-bold border border-emerald-200 bg-emerald-50 text-emerald-700">
                  Organisation vérifiée
                </span>
              )}
              {memberRole && (
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-gray-100 text-gray-600">
                  {ORG_MEMBER_ROLE_LABELS[memberRole]}
                </span>
              )}
            </div>
            <p className="text-sm text-gray-500 mt-1">
              {activeOrg?.email || 'Aucun e-mail renseigné'} • {activeOrg?.phone || 'Aucun téléphone'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {memberships.length > 1 && (
            <select
              value={activeOrg?.id || ''}
              onChange={(e) => setActiveOrgId(e.target.value)}
              className="px-3.5 py-2.5 rounded-xl bg-white border border-gray-200 text-sm font-bold text-gray-700 outline-none focus:border-[#128686]"
            >
              {memberships.map((m) => (
                <option key={m.organization.id} value={m.organization.id}>
                  {m.organization.name}
                </option>
              ))}
            </select>
          )}
          {isOwner && !isEditing && (
            <button
              onClick={handleStartEdit}
              className="px-4 py-2.5 rounded-xl bg-white border border-gray-200 hover:bg-gray-50 text-gray-700 text-xs font-bold flex items-center gap-1.5"
            >
              <Edit3 size={14} /> Modifier
            </button>
          )}
          <button
            onClick={() => setShowCreateModal(true)}
            className="px-4 py-2.5 rounded-xl bg-[#128686] hover:bg-[#0E6B6B] text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
          >
            <Plus size={15} /> Nouvelle organisation
          </button>
        </div>
      </div>

      {activeOrg?.verification_status === 'pending' && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start gap-3 text-amber-800 text-sm">
          <Clock className="shrink-0 mt-0.5" size={18} />
          <div>
            <p className="font-bold">Vérification administrative en cours</p>
            <p className="text-xs mt-0.5">
              Votre espace reste actif pendant la revue. Vous pouvez préparer et financer vos briefs.
            </p>
          </div>
        </div>
      )}
      {activeOrg?.status === 'suspended' && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-4 flex items-start gap-3 text-red-800 text-sm">
          <AlertCircle className="shrink-0 mt-0.5" size={18} />
          <div>
            <p className="font-bold">Organisation suspendue</p>
            <p className="text-xs mt-0.5">
              La création de nouveaux briefs et leur financement sont désactivés. Contactez l’équipe Sika Ads pour plus d’informations.
            </p>
          </div>
        </div>
      )}

      {isEditing && (
        <form
          onSubmit={handleSaveEdit}
          className="bg-white rounded-[2rem] border border-gray-100 p-6 shadow-sm space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-gray-900">Modifier les informations</h3>
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              className="p-1.5 text-gray-400 hover:text-gray-600"
            >
              <X size={18} />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <input
              type="text"
              required
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              placeholder="Nom"
              className="px-4 py-2.5 rounded-xl bg-gray-50 border border-gray-200 text-sm font-medium outline-none focus:border-[#128686]"
            />
            <input
              type="tel"
              value={editPhone}
              onChange={(e) => setEditPhone(e.target.value)}
              placeholder="Téléphone"
              className="px-4 py-2.5 rounded-xl bg-gray-50 border border-gray-200 text-sm font-medium outline-none focus:border-[#128686]"
            />
            <input
              type="email"
              value={editEmail}
              onChange={(e) => setEditEmail(e.target.value)}
              placeholder="Email"
              className="px-4 py-2.5 rounded-xl bg-gray-50 border border-gray-200 text-sm font-medium outline-none focus:border-[#128686]"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              className="px-4 py-2 rounded-xl text-xs font-bold text-gray-500 hover:bg-gray-100"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-xl bg-[#128686] text-white text-xs font-bold flex items-center gap-1.5"
            >
              <Save size={14} /> Enregistrer
            </button>
          </div>
        </form>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm">
          <div className="flex items-center justify-between text-gray-400 text-xs font-bold uppercase tracking-wider">
            <span>Briefs totaux</span>
            <FileText size={16} className="text-[#128686]" />
          </div>
          <p className="text-2xl font-bold text-gray-900 mt-2">
            {statsLoading ? '…' : briefs.length}
          </p>
          <p className="text-xs text-gray-500 mt-1">{openBriefsCount} actif(s)</p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm">
          <div className="flex items-center justify-between text-gray-400 text-xs font-bold uppercase tracking-wider">
            <span>Contenus</span>
            <FolderOpen size={16} className="text-[#128686]" />
          </div>
          <p className="text-2xl font-bold text-gray-900 mt-2">
            {statsLoading ? '…' : assets.length}
          </p>
          <p className="text-xs text-emerald-600 font-semibold mt-1">
            {approvedAssetsCount} approuvé(s)
          </p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm">
          <div className="flex items-center justify-between text-gray-400 text-xs font-bold uppercase tracking-wider">
            <span>Séquestre actif</span>
            <Wallet size={16} className="text-[#128686]" />
          </div>
          <p className="text-2xl font-bold text-gray-900 mt-2">
            {statsLoading ? '…' : formatFcfa(escrowTotal)}
          </p>
          <p className="text-xs text-gray-500 mt-1">Briefs & campagnes</p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm">
          <div className="flex items-center justify-between text-gray-400 text-xs font-bold uppercase tracking-wider">
            <span>Membres</span>
            <Users size={16} className="text-[#128686]" />
          </div>
          <p className="text-2xl font-bold text-gray-900 mt-2">
            {statsLoading ? '…' : members.length}
          </p>
          <p className="text-xs text-gray-500 mt-1">Équipe organisation</p>
        </div>
      </div>

      {activeOrg && (
        <OrganizationMembers
          organizationId={activeOrg.id}
          organizationName={activeOrg.name}
          isOwner={isOwner}
        />
      )}

      {/* Actions rapides */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <button
          onClick={() => onNavigate('organization/briefs')}
          className="text-left bg-white hover:border-[#128686]/40 transition-all rounded-2xl p-6 border border-gray-100 shadow-sm group"
        >
          <div className="flex items-center justify-between mb-3">
            <div className="w-10 h-10 rounded-xl bg-[#E7F4F4] text-[#128686] flex items-center justify-center">
              <FileText size={20} />
            </div>
            <ArrowRight size={18} className="text-gray-300 group-hover:text-[#128686] transition-colors" />
          </div>
          <h3 className="font-bold text-gray-900">Gérer les Briefs UGC</h3>
          <p className="text-xs text-gray-500 mt-1">
            Créer des briefs, affecter des créateurs et valider leurs livrables.
          </p>
        </button>

        <button
          onClick={() => onNavigate('organization/assets')}
          className="text-left bg-white hover:border-[#128686]/40 transition-all rounded-2xl p-6 border border-gray-100 shadow-sm group"
        >
          <div className="flex items-center justify-between mb-3">
            <div className="w-10 h-10 rounded-xl bg-[#E7F4F4] text-[#128686] flex items-center justify-center">
              <FolderOpen size={20} />
            </div>
            <ArrowRight size={18} className="text-gray-300 group-hover:text-[#128686] transition-colors" />
          </div>
          <h3 className="font-bold text-gray-900">Bibliothèque de Contenus</h3>
          <p className="text-xs text-gray-500 mt-1">
            Uploader vos visuels (avec déclaration de droits) et consulter les contenus UGC validés.
          </p>
        </button>

        <button
          onClick={() => onNavigate('create-campaign')}
          className="text-left bg-white hover:border-[#128686]/40 transition-all rounded-2xl p-6 border border-gray-100 shadow-sm group"
        >
          <div className="flex items-center justify-between mb-3">
            <div className="w-10 h-10 rounded-xl bg-[#E7F4F4] text-[#128686] flex items-center justify-center">
              <Megaphone size={20} />
            </div>
            <ArrowRight size={18} className="text-gray-300 group-hover:text-[#128686] transition-colors" />
          </div>
          <h3 className="font-bold text-gray-900">Lancer une Campagne</h3>
          <p className="text-xs text-gray-500 mt-1">
            Diffuser un contenu auprès des diffuseurs Sika Ads et suivre vos budgets.
          </p>
        </button>
      </div>

      {/* Dernières écritures du grand livre */}
      <div className="bg-white rounded-[2rem] border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-6 py-5 border-b border-gray-100 flex items-center justify-between">
          <div>
            <h3 className="font-bold text-gray-900">Journal financier (Grand Livre)</h3>
            <p className="text-xs text-gray-500">Mouvements récents de séquestre et de financement</p>
          </div>
          <CheckCircle2 size={18} className="text-[#128686]" />
        </div>
        {ledger.length === 0 ? (
          <div className="p-8 text-center text-sm text-gray-400">
            Aucun mouvement financier enregistré pour cette organisation.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50/70 text-[10px] uppercase tracking-widest text-gray-400 font-bold">
                <tr>
                  <th className="px-6 py-3.5">Date</th>
                  <th className="px-6 py-3.5">Opération</th>
                  <th className="px-6 py-3.5">Compartiment</th>
                  <th className="px-6 py-3.5 text-right">Montant</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {ledger.slice(0, 10).map((entry) => (
                  <tr key={entry.id} className="hover:bg-gray-50/40">
                    <td className="px-6 py-3.5 text-xs text-gray-500">
                      {formatDateFr(entry.created_at)}
                    </td>
                    <td className="px-6 py-3.5 font-semibold text-gray-800">{entry.entry_type}</td>
                    <td className="px-6 py-3.5 text-xs text-gray-500">{entry.bucket}</td>
                    <td
                      className={`px-6 py-3.5 text-right font-bold ${
                        entry.amount >= 0 ? 'text-emerald-600' : 'text-gray-700'
                      }`}
                    >
                      {entry.amount > 0 ? `+${formatFcfa(entry.amount)}` : formatFcfa(entry.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Nouvelle Organisation */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-[150] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowCreateModal(false)}
        >
          <div
            className="bg-white rounded-[2rem] w-full max-w-md p-6 md:p-8 shadow-2xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-gray-900">Nouvelle organisation</h3>
              <button
                onClick={() => setShowCreateModal(false)}
                className="p-2 rounded-full text-gray-400 hover:bg-gray-100"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCreateOrg} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-600 mb-1">Nom *</label>
                <input
                  type="text"
                  required
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl bg-gray-50 border border-gray-200 text-sm outline-none focus:border-[#128686]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-600 mb-1">Secteur *</label>
                <input
                  type="text"
                  required
                  value={orgSector}
                  onChange={(e) => setOrgSector(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl bg-gray-50 border border-gray-200 text-sm outline-none focus:border-[#128686]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-600 mb-1">Ville *</label>
                <input
                  type="text"
                  required
                  value={orgCity}
                  onChange={(e) => setOrgCity(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl bg-gray-50 border border-gray-200 text-sm outline-none focus:border-[#128686]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-600 mb-1">Téléphone</label>
                <input
                  type="tel"
                  value={orgPhone}
                  onChange={(e) => setOrgPhone(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl bg-gray-50 border border-gray-200 text-sm outline-none focus:border-[#128686]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-600 mb-1">E-mail</label>
                <input
                  type="email"
                  value={orgEmail}
                  onChange={(e) => setOrgEmail(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl bg-gray-50 border border-gray-200 text-sm outline-none focus:border-[#128686]"
                />
              </div>
              {formError && (
                <p className="text-xs font-bold text-red-600">{formError}</p>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="w-full bg-[#128686] hover:bg-[#0E6B6B] text-white py-3.5 rounded-2xl font-bold text-xs uppercase tracking-widest flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {submitting && <Loader2 className="animate-spin" size={16} />}
                Créer
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default OrganizationDashboard;
