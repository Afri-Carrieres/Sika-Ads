import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Upload,
  CheckCircle2,
  ExternalLink,
  Loader2,
  AlertCircle,
  Share2,
  Video,
  Image as ImageIcon,
} from 'lucide-react';
import { useUserData } from '../../hooks/useUserData';
import {
  computeFileSha256,
  CreatorAssignmentDetail as DetailType,
  getAssignmentDetail,
  respondToAssignment,
  submitCreatorPublication,
  submitUgcDelivery,
} from '../../services/marketplace/creatorService';
import {
  ASSIGNMENT_STATUS_BADGES,
  AVAILABLE_PLATFORMS,
  formatDateFr,
  formatFcfa,
  PLATFORM_LABELS,
  PUBLICATION_STATUS_BADGES,
  SUBMISSION_STATUS_BADGES,
} from '../../services/marketplace/statusLabels';
import { supabase } from '../../supabase';
import { AssetType, Notification, PublicationPlatform } from '../../types';
import BriefContentRequirements from '../../components/BriefContentRequirements';

interface CreatorAssignmentDetailProps {
  assignmentId: string;
  onNavigate: (tab: string) => void;
  addNotification?: (notif: Omit<Notification, 'id' | 'createdAt' | 'read'>) => void;
}

const CreatorAssignmentDetail: React.FC<CreatorAssignmentDetailProps> = ({
  assignmentId,
  onNavigate,
  addNotification,
}) => {
  const { user } = useUserData();
  const [detail, setDetail] = useState<DetailType | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // UGC Submission form
  const [assetType, setAssetType] = useState<AssetType>('video');
  const [assetFile, setAssetFile] = useState<File | null>(null);
  const [assetUrl, setAssetUrl] = useState('');
  const [caption, setCaption] = useState('');
  const [submittingUgc, setSubmittingUgc] = useState(false);

  // Publication form
  const [platform, setPlatform] = useState<PublicationPlatform>('whatsapp');
  const [pubUrl, setPubUrl] = useState('');
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPathInput, setProofPathInput] = useState('');
  const [submittingPub, setSubmittingPub] = useState(false);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getAssignmentDetail(assignmentId);
      setDetail(data);
    } catch (err: any) {
      setError(err?.message || 'Impossible de charger cette mission.');
    } finally {
      setLoading(false);
    }
  }, [assignmentId]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const handleRespond = async (accept: boolean) => {
    try {
      await respondToAssignment(assignmentId, accept);
      addNotification?.({
        title: accept ? '✅ Mission acceptée' : 'Mission refusée',
        message: accept ? 'Vous pouvez maintenant livrer votre contenu.' : 'Invitation déclinée.',
        type: 'status',
      });
      await loadDetail();
    } catch (err: any) {
      alert(err?.message || 'Erreur lors de la réponse.');
    }
  };

  const handleSubmitUgc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.id) return;
    if (!assetFile && !assetUrl.trim()) {
      alert('Veuillez uploader un fichier ou renseigner l’URL du livrable.');
      return;
    }

    setSubmittingUgc(true);
    try {
      let finalRef = assetUrl.trim();
      if (assetFile) {
        const ext = assetFile.name.split('.').pop() || 'mp4';
        const path = `ugc/${user.id}/${assignmentId}_${Date.now()}.${ext}`;
        const { error: uploadErr } = await supabase.storage
          .from('campaign-visuals')
          .upload(path, assetFile, { upsert: false });
        if (uploadErr) throw uploadErr;
        const { data: pubData } = supabase.storage.from('campaign-visuals').getPublicUrl(path);
        finalRef = pubData.publicUrl;
      }

      await submitUgcDelivery({
        assignmentId,
        assetRef: finalRef,
        assetType,
        caption,
      });

      setAssetFile(null);
      setAssetUrl('');
      setCaption('');
      addNotification?.({
        title: '✅ Contenu livré',
        message: 'Votre livrable a été transmis à l’organisation pour validation.',
        type: 'status',
      });
      await loadDetail();
    } catch (err: any) {
      alert(err?.message || 'Erreur lors de la livraison.');
    } finally {
      setSubmittingUgc(false);
    }
  };

  const handleSubmitPublication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.id) return;
    if (!pubUrl.trim() || (!proofFile && !proofPathInput.trim())) {
      alert('Veuillez renseigner le lien de publication et fournir une capture de preuve.');
      return;
    }

    setSubmittingPub(true);
    try {
      let finalProofPath = proofPathInput.trim();
      let imageHash: string | null = null;

      if (proofFile) {
        imageHash = await computeFileSha256(proofFile);
        const ext = proofFile.name.split('.').pop() || 'jpg';
        const path = `creator_pub/${user.id}/${assignmentId}_${Date.now()}.${ext}`;
        const { error: uploadErr } = await supabase.storage
          .from('proofs')
          .upload(path, proofFile, { upsert: false });
        if (uploadErr) throw uploadErr;
        finalProofPath = path;
      }

      await submitCreatorPublication({
        assignmentId,
        platform,
        url: pubUrl,
        proofPath: finalProofPath,
        imageHash,
      });

      setPubUrl('');
      setProofFile(null);
      setProofPathInput('');
      addNotification?.({
        title: '✅ Publication déclarée',
        message: 'Votre preuve de publication est en cours de vérification par l’équipe.',
        type: 'status',
      });
      await loadDetail();
    } catch (err: any) {
      alert(err?.message || 'Erreur lors de la déclaration de publication.');
    } finally {
      setSubmittingPub(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[300px]">
        <Loader2 className="animate-spin text-[#128686]" size={32} />
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="space-y-4">
        <button
          onClick={() => onNavigate('creator/assignments')}
          className="inline-flex items-center gap-2 text-sm font-bold text-[#128686]"
        >
          <ArrowLeft size={16} /> Retour aux missions
        </button>
        <div className="bg-red-50 border border-red-200 rounded-2xl p-6 text-red-700 flex items-center gap-3">
          <AlertCircle size={20} />
          <span>{error || 'Mission introuvable.'}</span>
        </div>
      </div>
    );
  }

  const { assignment, brief, submissions, publications } = detail;
  const assignBadge = ASSIGNMENT_STATUS_BADGES[assignment.status];
  const canDeliver = ['accepted', 'changes_requested'].includes(assignment.status);
  const canPublish = assignment.status === 'approved';
  const remainingRevisions = Math.max(0, brief.included_revisions + 1 - submissions.length);

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <button
        onClick={() => onNavigate('creator/assignments')}
        className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gray-500 hover:text-[#128686]"
      >
        <ArrowLeft size={15} /> Retour aux missions
      </button>

      {/* Résumé mission */}
      <div className="bg-white rounded-[2rem] border border-gray-100 p-6 md:p-8 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-2xl font-bold text-gray-900">{brief.title}</h2>
              <span
                className={`px-3 py-1 rounded-full text-[11px] font-bold border ${assignBadge.className}`}
              >
                {assignBadge.label}
              </span>
            </div>
            <p className="text-sm text-gray-600 mt-2 whitespace-pre-line">{brief.description}</p>
            <BriefContentRequirements brief={brief} />
            {brief.guidelines && (
              <div className="mt-3 p-4 rounded-2xl bg-gray-50 border border-gray-100 text-xs text-gray-700">
                <span className="font-bold uppercase tracking-wider text-gray-400 block mb-1">
                  Consignes
                </span>
                {brief.guidelines}
              </div>
            )}
          </div>

          <div className="bg-[#E7F4F4] rounded-2xl p-4 min-w-[220px] space-y-1.5">
            <p className="text-[10px] font-bold uppercase tracking-widest text-[#128686]">
              Rémunération mission
            </p>
            <p className="text-xl font-bold text-[#062127]">{formatFcfa(assignment.fee)}</p>
            <div className="text-xs space-y-0.5 text-[#0E6B6B]">
              <p>
                Étape 1 (70 %) :{' '}
                {assignment.stage1_released_at
                  ? `Versé (${formatFcfa(assignment.stage1_amount)})`
                  : 'À la validation du contenu'}
              </p>
              <p>
                Étape 2 (30 %) :{' '}
                {assignment.stage2_released_at
                  ? `Versé (${formatFcfa(assignment.stage2_amount)})`
                  : `Après ${brief.min_posts} pub. (${brief.min_days_online}j)`}
              </p>
              <p>
                Licence : {brief.license_duration_days
                  ? `${brief.license_duration_days} jour(s)`
                  : 'illimitée'}
              </p>
            </div>
          </div>
        </div>

        {assignment.status === 'invited' && (
          <div className="flex gap-3 pt-2">
            <button
              onClick={() => handleRespond(true)}
              className="px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold uppercase tracking-widest"
            >
              Accepter la mission
            </button>
            <button
              onClick={() => handleRespond(false)}
              className="px-6 py-3 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold uppercase tracking-widest"
            >
              Refuser
            </button>
          </div>
        )}
      </div>

      {/* Formulaire livraison UGC */}
      {canDeliver && (
        <div className="bg-white rounded-[2rem] border border-gray-100 p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-gray-900 flex items-center gap-2">
              <Upload size={18} className="text-[#128686]" /> Livrer un contenu UGC
            </h3>
            <span className="text-xs font-semibold text-gray-500">
              Tentative(s) restante(s) : {remainingRevisions}
            </span>
          </div>

          <form onSubmit={handleSubmitUgc} className="space-y-4">
            <div className="grid grid-cols-2 gap-2 max-w-xs">
              {(['video', 'image'] as AssetType[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setAssetType(t)}
                  className={`py-2 rounded-xl text-xs font-bold border ${
                    assetType === t
                      ? 'bg-[#128686] text-white border-[#128686]'
                      : 'bg-gray-50 text-gray-600 border-gray-200'
                  }`}
                >
                  {t === 'video' ? 'Vidéo' : 'Image'}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-gray-600 mb-1">
                  Uploader un fichier
                </label>
                <input
                  type="file"
                  accept={assetType === 'video' ? 'video/*' : 'image/*'}
                  onChange={(e) => setAssetFile(e.target.files?.[0] || null)}
                  className="w-full text-xs text-gray-600 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:bg-[#E7F4F4] file:text-[#128686] file:font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-600 mb-1">
                  Ou URL du livrable
                </label>
                <input
                  type="url"
                  value={assetUrl}
                  onChange={(e) => setAssetUrl(e.target.value)}
                  disabled={Boolean(assetFile)}
                  placeholder="https://..."
                  className="w-full px-4 py-2.5 rounded-xl bg-gray-50 border border-gray-200 text-sm outline-none focus:border-[#128686] disabled:opacity-50"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-600 mb-1">
                Légende / note (optionnel)
              </label>
              <textarea
                rows={2}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Légende proposée ou précision sur la livraison..."
                className="w-full px-4 py-2.5 rounded-xl bg-gray-50 border border-gray-200 text-sm outline-none focus:border-[#128686]"
              />
            </div>

            <button
              type="submit"
              disabled={submittingUgc || remainingRevisions === 0}
              className="px-6 py-3 rounded-xl bg-[#128686] hover:bg-[#0E6B6B] text-white text-xs font-bold uppercase tracking-widest flex items-center gap-2 disabled:opacity-60"
            >
              {submittingUgc && <Loader2 className="animate-spin" size={15} />}
              Soumettre la version {submissions.length + 1}
            </button>
          </form>
        </div>
      )}

      {/* Historique des livraisons */}
      <div className="bg-white rounded-[2rem] border border-gray-100 p-6 shadow-sm space-y-3">
        <h3 className="font-bold text-gray-900">Historique des livraisons ({submissions.length})</h3>
        {submissions.length === 0 ? (
          <p className="text-xs text-gray-400">Aucune livraison soumise pour l’instant.</p>
        ) : (
          <div className="space-y-2.5">
            {submissions.map((sub) => {
              const subBadge = SUBMISSION_STATUS_BADGES[sub.status];
              return (
                <div
                  key={sub.id}
                  className="p-4 rounded-2xl bg-gray-50 border border-gray-100 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {sub.asset_type === 'video' ? (
                        <Video size={15} className="text-purple-600" />
                      ) : (
                        <ImageIcon size={15} className="text-[#128686]" />
                      )}
                      <span className="font-bold text-sm text-gray-900">Version {sub.version}</span>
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
                      Voir le média <ExternalLink size={12} />
                    </a>
                  </div>
                  {sub.review_comment && (
                    <p className="text-xs text-orange-700 bg-orange-50 px-3 py-2 rounded-xl">
                      Retour organisation : {sub.review_comment}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Déclaration de publication (après validation du contenu) */}
      {(canPublish || publications.length > 0) && (
        <div className="bg-white rounded-[2rem] border border-gray-100 p-6 shadow-sm space-y-4">
          <h3 className="font-bold text-gray-900 flex items-center gap-2">
            <Share2 size={18} className="text-[#128686]" /> Preuves de publication ({publications.length} / {brief.min_posts} min.)
          </h3>

          {canPublish && (
            <form onSubmit={handleSubmitPublication} className="space-y-4 pb-4 border-b border-gray-100">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-gray-600 mb-1">Plateforme</label>
                  <select
                    value={platform}
                    onChange={(e) => setPlatform(e.target.value as PublicationPlatform)}
                    className="w-full px-4 py-2.5 rounded-xl bg-gray-50 border border-gray-200 text-sm font-semibold outline-none focus:border-[#128686]"
                  >
                    {AVAILABLE_PLATFORMS.map((p) => (
                      <option key={p} value={p}>
                        {PLATFORM_LABELS[p]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-600 mb-1">
                    Lien public de la publication *
                  </label>
                  <input
                    type="url"
                    required
                    value={pubUrl}
                    onChange={(e) => setPubUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-4 py-2.5 rounded-xl bg-gray-50 border border-gray-200 text-sm outline-none focus:border-[#128686]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-gray-600 mb-1">
                    Capture d’écran de preuve *
                  </label>
                  <input
                    type="file"
                    accept="image/jpeg,image/png"
                    onChange={(e) => setProofFile(e.target.files?.[0] || null)}
                    className="w-full text-xs text-gray-600 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:bg-[#E7F4F4] file:text-[#128686] file:font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-600 mb-1">
                    Ou chemin Storage existant
                  </label>
                  <input
                    type="text"
                    value={proofPathInput}
                    onChange={(e) => setProofPathInput(e.target.value)}
                    disabled={Boolean(proofFile)}
                    placeholder="creator_pub/..."
                    className="w-full px-4 py-2.5 rounded-xl bg-gray-50 border border-gray-200 text-sm outline-none focus:border-[#128686] disabled:opacity-50"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submittingPub}
                className="px-6 py-3 rounded-xl bg-[#128686] hover:bg-[#0E6B6B] text-white text-xs font-bold uppercase tracking-widest flex items-center gap-2 disabled:opacity-60"
              >
                {submittingPub ? <Loader2 className="animate-spin" size={15} /> : <CheckCircle2 size={15} />}
                Déclarer la publication
              </button>
            </form>
          )}

          {publications.length > 0 && (
            <div className="space-y-2">
              {publications.map((pub) => {
                const pubBadge = PUBLICATION_STATUS_BADGES[pub.status];
                return (
                  <div
                    key={pub.id}
                    className="p-4 rounded-2xl bg-gray-50 border border-gray-100 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <span className="font-bold text-gray-900">
                        {PLATFORM_LABELS[pub.platform]}
                      </span>
                      <p className="text-gray-500 mt-0.5">
                        Publié le {formatDateFr(pub.published_at)} • Fin de maintien :{' '}
                        {formatDateFr(pub.verified_until)}
                      </p>
                      {pub.rejection_reason && (
                        <p className="text-red-600 mt-1">Motif : {pub.rejection_reason}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${pubBadge.className}`}
                      >
                        {pubBadge.label}
                      </span>
                      <a
                        href={pub.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#128686] font-bold hover:underline flex items-center gap-1"
                      >
                        Lien <ExternalLink size={12} />
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default CreatorAssignmentDetail;
