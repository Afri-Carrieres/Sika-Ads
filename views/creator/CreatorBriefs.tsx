import React, { useEffect, useMemo, useState } from 'react';
import {
  FileSearch,
  Search,
  Calendar,
  Users,
  Loader2,
  X,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { useUserData } from '../../hooks/useUserData';
import {
  getMyCreatorRole,
  getOpenBriefs,
} from '../../services/marketplace/creatorService';
import {
  formatDateFr,
  formatFcfa,
  PLATFORM_LABELS,
} from '../../services/marketplace/statusLabels';
import { Brief, PublicationPlatform, UserMarketplaceRole } from '../../types';
import BriefContentRequirements from '../../components/BriefContentRequirements';

interface CreatorBriefsProps {
  onNavigate: (tab: string) => void;
}

const CreatorBriefs: React.FC<CreatorBriefsProps> = ({ onNavigate }) => {
  const { user } = useUserData();
  const [role, setRole] = useState<UserMarketplaceRole | null>(null);
  const [briefs, setBriefs] = useState<Brief[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [platformFilter, setPlatformFilter] = useState<string>('all');
  const [selectedBrief, setSelectedBrief] = useState<Brief | null>(null);

  useEffect(() => {
    if (!user?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    Promise.all([
      getMyCreatorRole(user.id).catch(() => null),
      getOpenBriefs().catch(() => []),
    ])
      .then(([r, b]) => {
        setRole(r);
        setBriefs(b);
      })
      .finally(() => setLoading(false));
  }, [user?.id]);

  const filteredBriefs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return briefs.filter((b) => {
      const matchQuery =
        !q ||
        b.title.toLowerCase().includes(q) ||
        b.description.toLowerCase().includes(q);
      const matchPlatform =
        platformFilter === 'all' || (b.required_platforms || []).includes(platformFilter);
      return matchQuery && matchPlatform;
    });
  }, [briefs, query, platformFilter]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[300px]">
        <Loader2 className="animate-spin text-[#128686]" size={32} />
      </div>
    );
  }

  if (role?.status !== 'active') {
    return (
      <div className="bg-white rounded-[2rem] border border-gray-100 p-8 text-center space-y-4">
        <AlertCircle size={32} className="mx-auto text-amber-500" />
        <p className="text-gray-700 font-semibold">
          Votre profil créateur doit être actif pour consulter les briefs ouverts.
        </p>
        <button
          onClick={() => onNavigate('creator')}
          className="px-6 py-3 bg-[#128686] text-white rounded-2xl text-xs font-bold uppercase tracking-widest"
        >
          Aller à l’Espace Créateur
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div>
        <h2 className="text-2xl font-bold text-gray-900">Briefs Ouverts</h2>
        <p className="text-sm text-gray-500">
          Les organisations sélectionnent et affectent les créateurs directement sur ces briefs financés.
        </p>
      </div>

      {/* Recherche + filtre */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search
            size={18}
            className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher un brief..."
            className="w-full pl-11 pr-4 py-3 rounded-2xl bg-white border border-gray-200 text-sm outline-none focus:border-[#128686]"
          />
        </div>
        <select
          value={platformFilter}
          onChange={(e) => setPlatformFilter(e.target.value)}
          className="px-4 py-3 rounded-2xl bg-white border border-gray-200 text-sm font-semibold text-gray-700 outline-none focus:border-[#128686]"
        >
          <option value="all">Toutes plateformes</option>
          {Object.entries(PLATFORM_LABELS).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
      </div>

      {filteredBriefs.length === 0 ? (
        <div className="bg-white rounded-[2rem] border border-gray-100 p-10 text-center space-y-3">
          <FileSearch size={32} className="mx-auto text-gray-300" />
          <p className="text-sm text-gray-500 font-medium">Aucun brief ouvert disponible actuellement.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredBriefs.map((brief) => (
            <div
              key={brief.id}
              className="bg-white rounded-[2rem] border border-gray-100 p-6 shadow-sm flex flex-col justify-between gap-4 hover:border-[#128686]/30 transition-all"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-bold text-gray-900 text-lg leading-snug">{brief.title}</h3>
                  <span className="shrink-0 px-3 py-1 rounded-full text-xs font-bold bg-[#E7F4F4] text-[#128686]">
                    {formatFcfa(brief.creator_fee)}
                  </span>
                </div>
                <p className="text-sm text-gray-600 line-clamp-3">{brief.description}</p>
                <div className="flex flex-wrap gap-1.5">
                  {(brief.required_platforms || []).map((p) => (
                    <span
                      key={p}
                      className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-gray-100 text-gray-700"
                    >
                      {PLATFORM_LABELS[p as PublicationPlatform] || p}
                    </span>
                  ))}
                </div>
              </div>

              <div className="pt-4 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
                <div className="flex items-center gap-3">
                  <span className="flex items-center gap-1">
                    <Users size={13} /> {brief.max_creators} place(s)
                  </span>
                  <span className="flex items-center gap-1">
                    <Calendar size={13} /> {brief.deadline ? formatDateFr(brief.deadline) : 'Libre'}
                  </span>
                </div>
                <button
                  onClick={() => setSelectedBrief(brief)}
                  className="px-4 py-2 rounded-xl bg-[#E7F4F4] hover:bg-[#D9ECEC] text-[#128686] font-bold"
                >
                  Détails
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal détail brief */}
      {selectedBrief && (
        <div
          className="fixed inset-0 z-[150] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setSelectedBrief(null)}
        >
          <div
            className="bg-white rounded-[2rem] w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 md:p-8 shadow-2xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-xl font-bold text-gray-900">{selectedBrief.title}</h3>
                <p className="text-sm font-bold text-[#128686] mt-1">
                  Forfait créateur : {formatFcfa(selectedBrief.creator_fee)}
                </p>
              </div>
              <button
                onClick={() => setSelectedBrief(null)}
                className="p-2 rounded-full text-gray-400 hover:bg-gray-100"
              >
                <X size={18} />
              </button>
            </div>

            <p className="text-sm text-gray-600 whitespace-pre-line">{selectedBrief.description}</p>
            <BriefContentRequirements brief={selectedBrief} />

            {selectedBrief.guidelines && (
              <div className="p-4 rounded-2xl bg-gray-50 border border-gray-100 text-xs text-gray-700">
                <span className="font-bold uppercase tracking-wider text-gray-400 block mb-1">
                  Consignes
                </span>
                {selectedBrief.guidelines}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 text-xs bg-[#E7F4F4]/60 rounded-2xl p-4">
              <div>
                <span className="text-gray-500 block">Publications requises</span>
                <span className="font-bold text-gray-900">{selectedBrief.min_posts} post(s)</span>
              </div>
              <div>
                <span className="text-gray-500 block">Maintien en ligne</span>
                <span className="font-bold text-gray-900">{selectedBrief.min_days_online} jour(s)</span>
              </div>
              <div>
                <span className="text-gray-500 block">Révisions incluses</span>
                <span className="font-bold text-gray-900">{selectedBrief.included_revisions}</span>
              </div>
              <div>
                <span className="text-gray-500 block">Diffusion payante</span>
                <span className="font-bold text-gray-900">
                  {selectedBrief.allows_paid_diffusion ? 'Oui' : 'Non'}
                </span>
              </div>
              <div>
                <span className="text-gray-500 block">Durée de licence</span>
                <span className="font-bold text-gray-900">
                  {selectedBrief.license_duration_days
                    ? `${selectedBrief.license_duration_days} jour(s)`
                    : 'Illimitée'}
                </span>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-blue-50 text-blue-800 text-xs flex items-start gap-2">
              <CheckCircle2 size={16} className="shrink-0 mt-0.5" />
              <span>
                L’affectation sur les briefs est gérée par l’organisation ou l’équipe Sika Ads. Si vous êtes sélectionné, l’invitation apparaîtra dans <strong>Mes Missions</strong>.
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CreatorBriefs;
