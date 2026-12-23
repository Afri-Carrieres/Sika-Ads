import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  UserPlus,
  CheckCircle2,
  MessageSquareWarning,
  Loader2,
  AlertCircle,
  ExternalLink,
  Video,
  Image as ImageIcon,
  Clock,
} from 'lucide-react';
import { useActiveOrganization } from '../../hooks/useActiveOrganization';
import {
  assignCreatorToBrief,
  BriefAssignmentWithDetails,
  CreatorCandidate,
  getActiveCreatorCandidates,
  getBriefAssignmentsWithDetails,
  getBriefById,
  reviewUgcSubmission,
} from '../../services/marketplace/organizationService';
import {
  ASSIGNMENT_STATUS_BADGES,
  BRIEF_STATUS_BADGES,
  formatDateFr,
  formatFcfa,
  PLATFORM_LABELS,
  PUBLICATION_STATUS_BADGES,
  SUBMISSION_STATUS_BADGES,
} from '../../services/marketplace/statusLabels';
import { Brief, Notification, PublicationPlatform } from '../../types';
import BriefContentRequirements from '../../components/BriefContentRequirements';

interface OrganizationBriefDetailProps {
  briefId: string;
  onNavigate: (tab: string) => void;
  addNotification?: (notif: Omit<Notification, 'id' | 'createdAt' | 'read'>) => void;
}

const OrganizationBriefDetail: React.FC<OrganizationBriefDetailProps> = ({
  briefId,
  onNavigate,
  addNotification,
}) => {
  const { canManage } = useActiveOrganization();

  const [brief, setBrief] = useState<Brief | null>(null);
  const [assignments, setAssignments] = useState<BriefAssignmentWithDetails[]>([]);
  const [candidates, setCandidates] = useState<CreatorCandidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Assign creator form
  const [creatorIdInput, setCreatorIdInput] = useState('');
  const [assigning, setAssigning] = useState(false);

  // Review modal/state
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [b, a, c] = await Promise.all([
        getBriefById(briefId),
        getBriefAssignmentsWithDetails(briefId),
        getActiveCreatorCandidates(),
      ]);
      setBrief(b);
      setAssignments(a);
      setCandidates(c);
    } catch (err: any) {
      setError(err?.message || 'Impossible de charger le détail du brief.');
    } finally {
      setLoading(false);
    }
  }, [briefId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAssignCreator = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!creatorIdInput.trim()) return;
    setAssigning(true);
    try {
      await assignCreatorToBrief(briefId, creatorIdInput);
      setCreatorIdInput('');
      addNotification?.({
        title: '✅ Créateur affecté',
        message: 'Une invitation a été envoyée au créateur.',
        type: 'status',
      });
      await loadData();
    } catch (err: any) {
      alert(err?.message || 'Impossible d’affecter ce créateur.');
    } finally {
      setAssigning(false);
    }
  };

  const handleReviewSubmission = async (submissionId: string, approve: boolean) => {
    if (!approve && !reviewComment.trim()) {
      alert('Un commentaire est requis pour demander des modifications.');
      return;
    }
    setSubmittingReview(true);
    try {
      await reviewUgcSubmission(submissionId, approve, reviewComment);
      setReviewingId(null);
      setReviewComment('');
      addNotification?.({
        title: approve ? '✅ Contenu validé' : '✏️ Modifications demandées',
        message: approve
          ? 'Le contenu a été ajouté à votre bibliothèque et le créateur a reçu sa 1re part (70%).'
          : 'Votre demande de révision a été transmise au créateur.',
        type: 'status',
      });
      await loadData();
    } catch (err: any) {
      alert(err?.message || 'Erreur lors de la validation.');
    } finally {
      setSubmittingReview(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[300px]">
        <Loader2 className="animate-spin text-[#128686]" size={32} />
      </div>
    );
  }

  if (error || !brief) {
    return (
      <div className="space-y-4">
        <button
          onClick={() => onNavigate('organization/briefs')}
          className="inline-flex items-center gap-2 text-sm font-bold text-[#128686]"
        >
          <ArrowLeft size={16} /> Retour aux briefs
        </button>
        <div className="bg-red-50 border border-red-200 rounded-2xl p-6 text-red-700 flex items-center gap-3">
          <AlertCircle size={20} />
          <span>{error || 'Brief introuvable.'}</span>
        </div>
      </div>
    );
  }

  const briefBadge = BRIEF_STATUS_BADGES[brief.status];
  const canAssign = canManage && ['open', 'in_progress'].includes(brief.status);

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <button
        onClick={() => onNavigate('organization/briefs')}
        className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gray-500 hover:text-[#128686]"
      >
        <ArrowLeft size={15} /> Retour aux briefs
      </button>

      {/* En-tête brief */}
      <div className="bg-white rounded-[2rem] border border-gray-100 p-6 md:p-8 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-2xl font-bold text-gray-900">{brief.title}</h2>
              <span
                className={`px-3 py-1 rounded-full text-[11px] font-bold border ${briefBadge.className}`}
              >
                {briefBadge.label}
              </span>
            </div>
            <p className="text-sm text-gray-600 mt-2 whitespace-pre-line">{brief.description}</p>
            <BriefContentRequirements brief={brief} />
            {brief.guidelines && (
              <div className="mt-3 p-4 rounded-2xl bg-gray-50 border border-gray-100 text-xs text-gray-700">
                <span className="font-bold uppercase tracking-wider text-gray-400 block mb-1">
                  Consignes créatives
                </span>
                {brief.guidelines}
              </div>
            )}
          </div>

          <div className="bg-[#E7F4F4] rounded-2xl p-4 min-w-[220px] space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-widest text-[#128686]">
              Budget total (comm. {brief.commission_pct}%)
            </p>
            <p className="text-xl font-bold text-[#062127]">{formatFcfa(brief.total_due)}</p>
            <p className="text-xs text-[#0E6B6B]">
              {formatFcfa(brief.creator_fee)} × {brief.max_creators} créateur(s)
            </p>
            {brief.funded_at ? (
              <p className="text-[11px] font-bold text-emerald-700 pt-1">
                Financé le {formatDateFr(brief.funded_at)}
              </p>
            ) : (
              <p className="text-[11px] font-bold text-amber-700 pt-1">
                En attente de financement admin/serveur
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-gray-100 text-xs">
          <div>
            <span className="text-gray-400 block">Publications min.</span>
            <span className="font-bold text-gray-800">{brief.min_posts} post(s)</span>
          </div>
          <div>
            <span className="text-gray-400 block">Durée en ligne</span>
            <span className="font-bold text-gray-800">{brief.min_days_online} jour(s)</span>
          </div>
          <div>
            <span className="text-gray-400 block">Révisions incluses</span>
            <span className="font-bold text-gray-800">{brief.included_revisions}</span>
          </div>
          <div>
            <span className="text-gray-400 block">Diffusion payante</span>
            <span className="font-bold text-gray-800">
              {brief.allows_paid_diffusion ? 'Autorisée' : 'Non autorisée'}
            </span>
          </div>
          <div>
            <span className="text-gray-400 block">Durée de licence</span>
            <span className="font-bold text-gray-800">
              {brief.license_duration_days ? `${brief.license_duration_days} jour(s)` : 'Illimitée'}
            </span>
          </div>
        </div>
      </div>

      {/* Affecter un créateur */}
      {canAssign && (
        <div className="bg-white rounded-[2rem] border border-gray-100 p-6 shadow-sm space-y-3">
          <h3 className="font-bold text-gray-900 flex items-center gap-2">
            <UserPlus size={18} className="text-[#128686]" /> Affecter un créateur
          </h3>
          <form onSubmit={handleAssignCreator} className="flex flex-col sm:flex-row gap-3">
            {candidates.length > 0 ? (
              <select
                value={creatorIdInput}
                onChange={(e) => setCreatorIdInput(e.target.value)}
                className="flex-1 px-4 py-3 rounded-xl bg-gray-50 border border-gray-200 text-sm font-medium outline-none focus:border-[#128686]"
              >
                <option value="">Sélectionner un créateur actif...</option>
                {candidates.map((c) => (
                  <option key={c.user_id} value={c.user_id}>
                    {c.name ? `${c.name} (${c.email || c.user_id.slice(0, 8)})` : c.user_id}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={creatorIdInput}
                onChange={(e) => setCreatorIdInput(e.target.value)}
                placeholder="UUID du créateur actif"
                className="flex-1 px-4 py-3 rounded-xl bg-gray-50 border border-gray-200 text-sm outline-none focus:border-[#128686]"
              />
            )}
            <button
              type="submit"
              disabled={assigning || !creatorIdInput.trim()}
              className="px-6 py-3 rounded-xl bg-[#128686] hover:bg-[#0E6B6B] text-white text-xs font-bold uppercase tracking-widest flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {assigning ? <Loader2 className="animate-spin" size={15} /> : <UserPlus size={15} />}
              Affecter
            </button>
          </form>
        </div>
      )}

      {/* Liste des affectations & livraisons */}
      <div className="space-y-4">
        <h3 className="font-bold text-gray-900 text-lg">
          Créateurs affectés & livrables ({assignments.length} / {brief.max_creators})
        </h3>

        {assignments.length === 0 ? (
          <div className="bg-white rounded-[2rem] border border-gray-100 p-8 text-center text-sm text-gray-400">
            Aucun créateur affecté pour l’instant.
          </div>
        ) : (
          assignments.map((assignment) => {
            const assignBadge = ASSIGNMENT_STATUS_BADGES[assignment.status];
            return (
              <div
                key={assignment.id}
                className="bg-white rounded-[2rem] border border-gray-100 p-6 shadow-sm space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-gray-400">
                      Créateur #{assignment.creator_id.slice(0, 8)}
                    </p>
                    <p className="font-bold text-gray-900 mt-0.5">
                      Forfait : {formatFcfa(assignment.fee)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-3 py-1 rounded-full text-[11px] font-bold border ${assignBadge.className}`}
                    >
                      {assignBadge.label}
                    </span>
                    {assignment.stage1_released_at && (
                      <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700">
                        70% versé ({formatFcfa(assignment.stage1_amount)})
                      </span>
                    )}
                    {assignment.stage2_released_at && (
                      <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700">
                        30% versé ({formatFcfa(assignment.stage2_amount)})
                      </span>
                    )}
                  </div>
                </div>

                {/* Livraisons UGC */}
                <div className="space-y-2.5 pt-2 border-t border-gray-100">
                  <p className="text-xs font-bold uppercase tracking-wider text-gray-500">
                    Livraisons ({assignment.submissions.length})
                  </p>
                  {assignment.submissions.length === 0 ? (
                    <p className="text-xs text-gray-400 flex items-center gap-1.5">
                      <Clock size={13} /> En attente de livraison par le créateur.
                    </p>
                  ) : (
                    assignment.submissions.map((sub) => {
                      const subBadge = SUBMISSION_STATUS_BADGES[sub.status];
                      const isReviewing = reviewingId === sub.id;
                      return (
                        <div
                          key={sub.id}
                          className="p-4 rounded-2xl bg-gray-50 border border-gray-100 space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              {sub.asset_type === 'video' ? (
                                <Video size={16} className="text-purple-600" />
                              ) : (
                                <ImageIcon size={16} className="text-[#128686]" />
                              )}
                              <span className="font-bold text-sm text-gray-900">
                                Version {sub.version}
                              </span>
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${subBadge.className}`}
                              >
                                {subBadge.label}
                              </span>
                            </div>
                            <a
                              href={sub.asset_ref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs font-bold text-[#128686] hover:underline flex items-center gap-1"
                            >
                              Ouvrir le média <ExternalLink size={12} />
                            </a>
                          </div>

                          {sub.caption && (
                            <p className="text-xs text-gray-600 italic">« {sub.caption} »</p>
                          )}
                          {sub.review_comment && (
                            <p className="text-xs text-orange-700 bg-orange-50 px-3 py-2 rounded-xl">
                              Commentaire : {sub.review_comment}
                            </p>
                          )}

                          {sub.status === 'submitted' && canManage && (
                            <div className="space-y-2 pt-1">
                              {isReviewing ? (
                                <div className="space-y-2">
                                  <textarea
                                    rows={2}
                                    value={reviewComment}
                                    onChange={(e) => setReviewComment(e.target.value)}
                                    placeholder="Commentaire (obligatoire si demande de modifications)..."
                                    className="w-full px-3 py-2 rounded-xl bg-white border border-gray-200 text-xs outline-none focus:border-[#128686]"
                                  />
                                  <div className="flex flex-wrap gap-2">
                                    <button
                                      disabled={submittingReview}
                                      onClick={() => handleReviewSubmission(sub.id, true)}
                                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5"
                                    >
                                      <CheckCircle2 size={14} /> Confirmer validation
                                    </button>
                                    <button
                                      disabled={submittingReview}
                                      onClick={() => handleReviewSubmission(sub.id, false)}
                                      className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold flex items-center gap-1.5"
                                    >
                                      <MessageSquareWarning size={14} /> Envoyer révision
                                    </button>
                                    <button
                                      onClick={() => {
                                        setReviewingId(null);
                                        setReviewComment('');
                                      }}
                                      className="px-3 py-2 rounded-xl text-xs font-bold text-gray-500 hover:bg-gray-200"
                                    >
                                      Annuler
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <div className="flex flex-wrap gap-2">
                                  <button
                                    disabled={submittingReview}
                                    onClick={() => handleReviewSubmission(sub.id, true)}
                                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5"
                                  >
                                    <CheckCircle2 size={14} /> Valider (verse 70%)
                                  </button>
                                  <button
                                    onClick={() => setReviewingId(sub.id)}
                                    className="px-4 py-2 rounded-xl bg-orange-50 hover:bg-orange-100 text-orange-700 text-xs font-bold flex items-center gap-1.5"
                                  >
                                    <MessageSquareWarning size={14} /> Demander des modifications
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Publications du créateur */}
                {assignment.publications.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-gray-100">
                    <p className="text-xs font-bold uppercase tracking-wider text-gray-500">
                      Publications déclarées ({assignment.publications.length})
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {assignment.publications.map((pub) => {
                        const pubBadge = PUBLICATION_STATUS_BADGES[pub.status];
                        return (
                          <div
                            key={pub.id}
                            className="p-3 rounded-xl bg-gray-50 border border-gray-100 flex items-center justify-between gap-2 text-xs"
                          >
                            <div>
                              <span className="font-bold text-gray-800">
                                {PLATFORM_LABELS[pub.platform as PublicationPlatform] || pub.platform}
                              </span>
                              <p className="text-[11px] text-gray-500">
                                Vérifié jusqu’au {formatDateFr(pub.verified_until)}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${pubBadge.className}`}
                              >
                                {pubBadge.label}
                              </span>
                              <a
                                href={pub.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[#128686] hover:underline"
                              >
                                <ExternalLink size={13} />
                              </a>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export default OrganizationBriefDetail;
