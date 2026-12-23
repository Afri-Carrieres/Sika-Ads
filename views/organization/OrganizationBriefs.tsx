import React, { useCallback, useEffect, useState } from 'react';
import {
  FileText,
  Plus,
  Loader2,
  AlertCircle,
  ArrowRight,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Image,
  Users,
  Video,
  X,
  Send,
} from 'lucide-react';
import { useUserData } from '../../hooks/useUserData';
import { useActiveOrganization } from '../../hooks/useActiveOrganization';
import {
  createBrief,
  getOrganizationBriefs,
  getPlatformSettings,
  quoteBriefTotal,
  updateBriefStatus,
} from '../../services/marketplace/organizationService';
import {
  AVAILABLE_PLATFORMS,
  BRIEF_STATUS_BADGES,
  formatDateFr,
  formatFcfa,
  PLATFORM_LABELS,
} from '../../services/marketplace/statusLabels';
import { Brief, BriefStatus, Notification, PublicationPlatform } from '../../types';
import OrganizationBriefPaymentModal from './OrganizationBriefPaymentModal';

interface OrganizationBriefsProps {
  onNavigate: (tab: string) => void;
  addNotification?: (notif: Omit<Notification, 'id' | 'createdAt' | 'read'>) => void;
}

const OrganizationBriefs: React.FC<OrganizationBriefsProps> = ({
  onNavigate,
  addNotification,
}) => {
  const { user } = useUserData();
  const { activeOrg, canManage, loading: orgLoading } = useActiveOrganization();

  const [briefs, setBriefs] = useState<Brief[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | BriefStatus>('all');
  const [commissionPct, setCommissionPct] = useState<number>(10);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [paymentBrief, setPaymentBrief] = useState<Brief | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [step, setStep] = useState(1);
  const [quotedTotal, setQuotedTotal] = useState<number | null>(null);
  const [quoteError, setQuoteError] = useState('');

  // Form state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [guidelines, setGuidelines] = useState('');
  const [contentFormat, setContentFormat] = useState<'image' | 'video' | 'either'>('video');
  const [contentDuration, setContentDuration] = useState('');
  const [contentTone, setContentTone] = useState('');
  const [mustShow, setMustShow] = useState('');
  const [prohibited, setProhibited] = useState('');
  const [creatorFee, setCreatorFee] = useState<number>(15000);
  const [maxCreators, setMaxCreators] = useState<number>(1);
  const [deadline, setDeadline] = useState('');
  const [requiredPlatforms, setRequiredPlatforms] = useState<PublicationPlatform[]>(['whatsapp']);
  const [minPosts, setMinPosts] = useState<number>(1);
  const [minDaysOnline, setMinDaysOnline] = useState<number>(7);
  const [includedRevisions, setIncludedRevisions] = useState<number>(2);
  const [allowsPaidDiffusion, setAllowsPaidDiffusion] = useState<boolean>(true);
  const [licenseDays, setLicenseDays] = useState<string>('90');

  const loadBriefs = useCallback(async () => {
    if (!activeOrg?.id) {
      setBriefs([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [list, settings] = await Promise.all([
        getOrganizationBriefs(activeOrg.id),
        getPlatformSettings().catch(() => ({ platform_commission_pct: 10 })),
      ]);
      setBriefs(list);
      setCommissionPct(settings.platform_commission_pct ?? 10);
    } catch (err) {
      console.error('Error loading briefs:', err);
    } finally {
      setLoading(false);
    }
  }, [activeOrg?.id]);

  useEffect(() => {
    loadBriefs();
  }, [loadBriefs]);

  useEffect(() => {
    if (!showCreateModal || ![3, 6].includes(step)) return;
    let active = true;
    setQuotedTotal(null);
    setQuoteError('');
    if (creatorFee <= 0 || maxCreators <= 0) {
      setQuoteError('Le tarif et le nombre de créateurs doivent être positifs.');
      return () => {
        active = false;
      };
    }
    quoteBriefTotal(creatorFee, maxCreators)
      .then((amount) => {
        if (active) setQuotedTotal(amount);
      })
      .catch((error: unknown) => {
        if (!active) return;
        console.error('Erreur de calcul du devis du brief:', error);
        setQuoteError(error instanceof Error ? error.message : 'Le devis ne peut pas être calculé.');
      });
    return () => {
      active = false;
    };
  }, [creatorFee, maxCreators, showCreateModal, step]);

  const togglePlatform = (platform: PublicationPlatform) => {
    setRequiredPlatforms((prev) =>
      prev.includes(platform) ? prev.filter((p) => p !== platform) : [...prev, platform]
    );
  };

  const resetWizard = () => {
    setStep(1);
    setTitle('');
    setDescription('');
    setGuidelines('');
    setContentFormat('video');
    setContentDuration('');
    setContentTone('');
    setMustShow('');
    setProhibited('');
    setCreatorFee(15000);
    setMaxCreators(1);
    setDeadline('');
    setRequiredPlatforms(['whatsapp']);
    setMinPosts(1);
    setMinDaysOnline(7);
    setIncludedRevisions(2);
    setAllowsPaidDiffusion(true);
    setLicenseDays('90');
    setFormError('');
  };

  const openWizard = () => {
    resetWizard();
    setShowCreateModal(true);
  };

  const closeWizard = () => {
    setShowCreateModal(false);
    resetWizard();
  };

  const validateStep = (currentStep: number) => {
    setFormError('');
    if (currentStep === 1 && (!title.trim() || !description.trim())) {
      setFormError('Le titre et la description sont obligatoires.');
      return false;
    }
    if (currentStep === 2 && requiredPlatforms.length === 0) {
      setFormError('Choisissez au moins une plateforme de publication.');
      return false;
    }
    if (currentStep === 2 && contentFormat !== 'image' && !contentDuration.trim()) {
      setFormError('Indiquez la durée souhaitée pour le contenu vidéo.');
      return false;
    }
    if (currentStep === 3 && (creatorFee <= 0 || maxCreators <= 0)) {
      setFormError('Le tarif et le nombre de créateurs doivent être positifs.');
      return false;
    }
    return true;
  };

  const briefPayload = (status: 'draft' | 'pending_payment') => ({
    organization_id: activeOrg!.id,
    created_by: user!.id,
    title: title.trim(),
    description: description.trim(),
    guidelines: guidelines.trim() || null,
    content_requirements: {
      format: contentFormat,
      duration: contentFormat === 'image' ? null : contentDuration.trim() || null,
      tone: contentTone.trim() || null,
      must_show: mustShow.trim() || null,
      prohibited: prohibited.trim() || null,
    },
    creator_fee: creatorFee,
    max_creators: maxCreators,
    deadline: deadline ? new Date(deadline).toISOString() : null,
    required_platforms: requiredPlatforms,
    min_posts: minPosts,
    min_days_online: minDaysOnline,
    included_revisions: includedRevisions,
    allows_paid_diffusion: allowsPaidDiffusion,
    license_duration_days: licenseDays.trim() ? Number(licenseDays) : null,
    status,
  });

  const handleNextStep = () => {
    if (!validateStep(step)) return;
    setStep((current) => Math.min(current + 1, 6));
  };

  const handleSaveDraft = async () => {
    if (!activeOrg || !user) return;
    if (!title.trim() || !description.trim()) {
      setFormError('Pour enregistrer un brouillon, indiquez au minimum un titre et un objectif.');
      setStep(1);
      return;
    }
    if (creatorFee <= 0 || maxCreators <= 0) {
      setFormError('Le tarif et le nombre de créateurs doivent être positifs.');
      setStep(3);
      return;
    }
    setSubmitting(true);
    try {
      const created = await createBrief(briefPayload('draft'));
      addNotification?.({
        title: 'Brief enregistré',
        message: 'Votre brief a été enregistré en brouillon. Vous pourrez le compléter ou le soumettre plus tard.',
        type: 'status',
      });
      closeWizard();
      await loadBriefs();
      onNavigate(`organization/briefs/${created.id}`);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Erreur lors de l’enregistrement du brouillon.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateAndPay = async () => {
    if (!activeOrg || !user) return;
    for (let currentStep = 1; currentStep <= 3; currentStep += 1) {
      if (!validateStep(currentStep)) {
        setStep(currentStep);
        return;
      }
    }
    if (quotedTotal === null) {
      setFormError(quoteError || 'Attendez le calcul du montant par la base de données.');
      return;
    }

    setSubmitting(true);
    setFormError('');
    try {
      const payable = await createBrief(briefPayload('pending_payment'));
      setShowCreateModal(false);
      setPaymentBrief(payable);
      await loadBriefs();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Impossible de préparer le paiement du brief.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitForPayment = async (briefId: string) => {
    try {
      await updateBriefStatus(briefId, 'pending_payment');
      addNotification?.({
        title: '✅ Brief soumis pour paiement',
        message: 'Le brief est maintenant en attente de financement.',
        type: 'status',
      });
      await loadBriefs();
    } catch (err: any) {
      alert(err?.message || 'Impossible de mettre à jour le brief.');
    }
  };

  const handlePaymentFunded = useCallback(async () => {
    await loadBriefs();
    setPaymentBrief(null);
    addNotification?.({
      title: 'Paiement confirmé',
      message: 'Le brief est maintenant ouvert aux créateurs.',
      type: 'status',
    });
  }, [addNotification, loadBriefs]);

  if (orgLoading || loading) {
    return (
      <div className="flex items-center justify-center min-h-[300px]">
        <Loader2 className="animate-spin text-[#128686]" size={32} />
      </div>
    );
  }

  if (!activeOrg) {
    return (
      <div className="bg-white rounded-[2rem] border border-gray-100 p-8 text-center space-y-4">
        <p className="text-gray-600 font-medium">
          Vous devez d’abord créer ou rejoindre une organisation pour publier des briefs.
        </p>
        <button
          onClick={() => onNavigate('organization')}
          className="px-6 py-3 bg-[#128686] text-white rounded-2xl text-xs font-bold uppercase tracking-widest"
        >
          Aller à Mon Organisation
        </button>
      </div>
    );
  }

  const filteredBriefs =
    statusFilter === 'all' ? briefs : briefs.filter((b) => b.status === statusFilter);

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Briefs UGC — {activeOrg.name}</h2>
          <p className="text-sm text-gray-500">
            Commandez des contenus créateurs et suivez les livraisons jusqu’à la publication.
          </p>
        </div>
        {canManage && (
          <button
            onClick={openWizard}
            className="bg-[#128686] hover:bg-[#0E6B6B] text-white px-6 py-3 rounded-2xl font-bold text-xs uppercase tracking-widest shadow-lg shadow-[#128686]/20 flex items-center gap-2 justify-center"
          >
            <Plus size={16} /> Nouveau brief
          </button>
        )}
      </div>

      {/* Filtres */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['all', 'Tous'],
            ['draft', 'Brouillons'],
            ['pending_payment', 'En attente paiement'],
            ['open', 'Ouverts'],
            ['in_progress', 'En cours'],
            ['completed', 'Terminés'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setStatusFilter(key)}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors border ${
              statusFilter === key
                ? 'bg-[#128686] text-white border-[#128686]'
                : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Liste */}
      {filteredBriefs.length === 0 ? (
        <div className="bg-white rounded-[2rem] border border-gray-100 p-10 text-center space-y-3">
          <FileText size={32} className="mx-auto text-gray-300" />
          <p className="text-gray-500 font-medium text-sm">
            Aucun brief trouvé pour ce filtre.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredBriefs.map((brief) => {
            const badge = BRIEF_STATUS_BADGES[brief.status];
            return (
              <div
                key={brief.id}
                className="bg-white rounded-[2rem] border border-gray-100 p-6 shadow-sm flex flex-col justify-between gap-4 hover:border-[#128686]/30 transition-all"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-bold text-gray-900 text-lg leading-snug">{brief.title}</h3>
                    <span
                      className={`shrink-0 px-3 py-1 rounded-full text-[11px] font-bold border ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                  </div>
                  <p className="text-sm text-gray-600 line-clamp-2">{brief.description}</p>
                  <div className="flex flex-wrap gap-3 text-xs text-gray-500 pt-1">
                    <span className="flex items-center gap-1 font-semibold text-gray-800">
                      {formatFcfa(brief.creator_fee)} / créateur
                    </span>
                    <span className="flex items-center gap-1">
                      <Users size={13} /> {brief.max_creators} créateur(s)
                    </span>
                    <span className="flex items-center gap-1">
                      <Calendar size={13} /> {brief.deadline ? formatDateFr(brief.deadline) : 'Sans limite'}
                    </span>
                  </div>
                </div>

                <div className="pt-4 border-t border-gray-100 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[10px] uppercase tracking-wider font-bold text-gray-400">
                      Total TTC ({brief.commission_pct}% comm.)
                    </p>
                    <p className="font-bold text-[#128686]">{formatFcfa(brief.total_due)}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {brief.status === 'draft' && canManage && (
                      <button
                        onClick={() => handleSubmitForPayment(brief.id)}
                        className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-700 text-xs font-bold flex items-center gap-1"
                      >
                        <Send size={13} /> Soumettre
                      </button>
                    )}
                    {brief.status === 'pending_payment' && canManage && (
                      <button
                        onClick={() => setPaymentBrief(brief)}
                        className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold"
                      >
                        {brief.payment_reference || brief.internal_payment_reference ? 'Vérifier paiement' : 'Payer'}
                      </button>
                    )}
                    <button
                      onClick={() => onNavigate(`organization/briefs/${brief.id}`)}
                      className="px-4 py-2 rounded-xl bg-[#E7F4F4] hover:bg-[#D9ECEC] text-[#128686] text-xs font-bold flex items-center gap-1"
                    >
                      Gérer <ArrowRight size={14} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Assistant de création en étapes */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-[150] flex items-end justify-center bg-black/60 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={closeWizard}
        >
          <div
            className="max-h-[94vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-widest text-[#128686]">Brief UGC · étape {step}/6</p>
                <h3 className="mt-1 text-xl font-bold text-gray-900">
                  {['', 'L’objectif', 'Le contenu', 'Les créateurs', 'Les délais', 'Les droits', 'Récapitulatif'][step]}
                </h3>
              </div>
              <button
                type="button"
                onClick={closeWizard}
                className="rounded-full p-2 text-gray-400 hover:bg-gray-100"
                aria-label="Fermer l’assistant"
              >
                <X size={20} />
              </button>
            </header>

            <div className="mt-5 grid grid-cols-6 gap-1.5" aria-label="Progression du brief">
              {Array.from({ length: 6 }, (_, index) => (
                <div key={index} className={`h-1.5 rounded-full ${index < step ? 'bg-[#128686]' : 'bg-gray-100'}`} />
              ))}
            </div>

            <div className="mt-5 min-h-[300px] space-y-4">
              {step === 1 && (
                <>
                  <p className="text-sm text-gray-500">Que souhaitez-vous promouvoir : un produit, une offre ou une ouverture ?</p>
                  <Field label="Titre du brief *">
                    <input
                      value={title}
                      onChange={(event) => setTitle(event.target.value)}
                      placeholder="Ex. Découverte de notre nouvelle gamme"
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Objectif et présentation *">
                    <textarea
                      rows={5}
                      value={description}
                      onChange={(event) => setDescription(event.target.value)}
                      placeholder="Décrivez le produit, l’offre ou l’événement et ce que la campagne doit accomplir."
                      className={inputClass}
                    />
                  </Field>
                </>
              )}

              {step === 2 && (
                <>
                  <p className="text-sm text-gray-500">Précisez le format, le ton et les consignes que les créateurs devront suivre.</p>
                  <div>
                    <p className="mb-2 text-xs font-bold text-gray-700">Format attendu</p>
                    <div className="grid grid-cols-3 gap-2">
                      {([
                        ['image', 'Image', Image],
                        ['video', 'Vidéo', Video],
                        ['either', 'Les deux', Check],
                      ] as const).map(([format, label, Icon]) => (
                        <button
                          key={format}
                          type="button"
                          onClick={() => setContentFormat(format)}
                          className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-3 text-xs font-bold ${contentFormat === format ? 'border-[#128686] bg-[#E7F4F4] text-[#0E6B6B]' : 'border-gray-200 text-gray-600'}`}
                        >
                          <Icon size={16} /> {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  {contentFormat !== 'image' && (
                    <Field label="Durée souhaitée de la vidéo *">
                      <input
                        value={contentDuration}
                        onChange={(event) => setContentDuration(event.target.value)}
                        placeholder="Ex. 30 à 60 secondes"
                        className={inputClass}
                      />
                    </Field>
                  )}
                  <Field label="Plateformes de publication *">
                    <div className="flex flex-wrap gap-2">
                      {AVAILABLE_PLATFORMS.map((platform) => {
                        const selected = requiredPlatforms.includes(platform);
                        return (
                          <button
                            key={platform}
                            type="button"
                            onClick={() => togglePlatform(platform)}
                            className={`rounded-xl border px-3 py-2 text-xs font-bold ${selected ? 'border-[#128686] bg-[#128686] text-white' : 'border-gray-200 bg-gray-50 text-gray-600'}`}
                          >
                            {PLATFORM_LABELS[platform]}
                          </button>
                        );
                      })}
                    </div>
                  </Field>
                  <Field label="Ton souhaité">
                    <input value={contentTone} onChange={(event) => setContentTone(event.target.value)} placeholder="Ex. naturel, humoristique, professionnel" className={inputClass} />
                  </Field>
                  <Field label="Ce qu’il faut montrer ou mentionner">
                    <textarea rows={2} value={mustShow} onChange={(event) => setMustShow(event.target.value)} className={inputClass} placeholder="Ex. montrer le produit en situation et citer l’offre." />
                  </Field>
                  <Field label="Ce qui est interdit">
                    <textarea rows={2} value={prohibited} onChange={(event) => setProhibited(event.target.value)} className={inputClass} placeholder="Ex. ne pas comparer à une marque concurrente." />
                  </Field>
                  <Field label="Consignes complémentaires">
                    <textarea rows={2} value={guidelines} onChange={(event) => setGuidelines(event.target.value)} className={inputClass} placeholder="Précisions créatives ou techniques supplémentaires." />
                  </Field>
                </>
              )}

              {step === 3 && (
                <>
                  <p className="text-sm text-gray-500">Choisissez le nombre de créateurs et leur rémunération individuelle.</p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Nombre de créateurs *">
                      <input type="number" min={1} max={50} value={maxCreators} onChange={(event) => setMaxCreators(Number(event.target.value))} className={inputClass} />
                    </Field>
                    <Field label="Tarif par créateur (FCFA) *">
                      <input type="number" min={1000} step={500} value={creatorFee} onChange={(event) => setCreatorFee(Number(event.target.value))} className={inputClass} />
                    </Field>
                  </div>
                  <QuoteCard amount={quotedTotal} commissionPct={commissionPct} loading={!quotedTotal && !quoteError} error={quoteError} />
                </>
              )}

              {step === 4 && (
                <>
                  <p className="text-sm text-gray-500">Définissez la date de livraison et les conditions de publication.</p>
                  <Field label="Date limite de livraison">
                    <input type="date" min={new Date().toISOString().slice(0, 10)} value={deadline} onChange={(event) => setDeadline(event.target.value)} className={inputClass} />
                  </Field>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Durée minimale en ligne (jours)">
                      <input type="number" min={0} value={minDaysOnline} onChange={(event) => setMinDaysOnline(Number(event.target.value))} className={inputClass} />
                    </Field>
                    <Field label="Nombre de révisions incluses">
                      <input type="number" min={0} value={includedRevisions} onChange={(event) => setIncludedRevisions(Number(event.target.value))} className={inputClass} />
                    </Field>
                  </div>
                  <Field label="Publications minimum par créateur">
                    <input type="number" min={0} value={minPosts} onChange={(event) => setMinPosts(Number(event.target.value))} className={inputClass} />
                  </Field>
                </>
              )}

              {step === 5 && (
                <>
                  <p className="text-sm text-gray-500">Choisissez les droits d’utilisation du contenu après sa livraison.</p>
                  <Field label="Durée de la licence">
                    <select value={licenseDays} onChange={(event) => setLicenseDays(event.target.value)} className={inputClass}>
                      <option value="30">30 jours</option>
                      <option value="90">90 jours</option>
                      <option value="180">180 jours</option>
                      <option value="365">1 an</option>
                      <option value="">Illimitée</option>
                    </select>
                  </Field>
                  <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-gray-200 p-4">
                    <input
                      type="checkbox"
                      checked={allowsPaidDiffusion}
                      onChange={(event) => setAllowsPaidDiffusion(event.target.checked)}
                      className="mt-0.5 rounded text-[#128686]"
                    />
                    <span>
                      <span className="block text-sm font-bold text-gray-800">Autoriser la diffusion payante</span>
                      <span className="mt-1 block text-xs text-gray-500">Les contenus pourront être utilisés dans les campagnes des diffuseurs Sika Ads.</span>
                    </span>
                  </label>
                  <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
                    Cette autorisation conditionne l’utilisation du contenu dans une campagne de diffusion payante.
                  </p>
                </>
              )}

              {step === 6 && (
                <div className="space-y-4">
                  <p className="text-sm text-gray-500">Vérifiez les informations avant de procéder au paiement.</p>
                  <div className="grid gap-3 rounded-2xl border border-gray-100 bg-gray-50 p-4 sm:grid-cols-2">
                    <SummaryItem label="Brief" value={title || '—'} />
                    <SummaryItem label="Objectif" value={description || '—'} />
                    <SummaryItem label="Créateurs" value={`${maxCreators} × ${formatFcfa(creatorFee)}`} />
                    <SummaryItem label="Contenu" value={`${contentFormat === 'either' ? 'Image ou vidéo' : contentFormat === 'image' ? 'Image' : 'Vidéo'}${contentDuration ? ` · ${contentDuration}` : ''}`} />
                    <SummaryItem label="Plateformes" value={requiredPlatforms.map((platform) => PLATFORM_LABELS[platform]).join(', ') || '—'} />
                    <SummaryItem label="Ton" value={contentTone || 'Non précisé'} />
                    <SummaryItem label="Éléments à montrer" value={mustShow || 'Non précisé'} />
                    <SummaryItem label="À éviter" value={prohibited || 'Non précisé'} />
                    <SummaryItem label="Consignes complémentaires" value={guidelines || 'Aucune'} />
                    <SummaryItem label="Délai de livraison" value={deadline ? formatDateFr(deadline) : 'Sans date limite'} />
                    <SummaryItem label="Publication minimale" value={`${minDaysOnline} jour(s) · ${minPosts} publication(s)`} />
                    <SummaryItem label="Licence" value={licenseDays ? `${licenseDays} jours` : 'Illimitée'} />
                    <SummaryItem label="Diffusion payante" value={allowsPaidDiffusion ? 'Autorisée' : 'Non autorisée'} />
                  </div>
                  <QuoteCard amount={quotedTotal} commissionPct={commissionPct} loading={!quotedTotal && !quoteError} error={quoteError} />
                </div>
              )}

            </div>

            {formError && (
              <div className="mt-4 flex items-start gap-2 rounded-xl bg-red-50 p-3 text-xs font-bold text-red-700">
                <AlertCircle size={15} className="mt-0.5 shrink-0" /> {formError}
              </div>
            )}

            <footer className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-4">
              <button
                type="button"
                onClick={() => void handleSaveDraft()}
                disabled={submitting}
                className="rounded-xl px-3 py-2.5 text-xs font-bold text-gray-600 hover:bg-gray-100 disabled:opacity-50"
              >
                Enregistrer en brouillon
              </button>
              <div className="flex gap-2">
                {step > 1 && (
                  <button type="button" onClick={() => { setFormError(''); setStep((current) => current - 1); }} className="flex items-center gap-1 rounded-xl border border-gray-200 px-4 py-2.5 text-xs font-bold text-gray-700">
                    <ChevronLeft size={15} /> Retour
                  </button>
                )}
                {step < 6 ? (
                  <button type="button" onClick={handleNextStep} className="flex items-center gap-1 rounded-xl bg-[#128686] px-4 py-2.5 text-xs font-bold text-white">
                    Continuer <ChevronRight size={15} />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleCreateAndPay()}
                    disabled={submitting || quotedTotal === null}
                    className="flex items-center gap-2 rounded-xl bg-[#128686] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50"
                  >
                    {submitting && <Loader2 className="animate-spin" size={15} />}
                    Créer et passer au paiement
                  </button>
                )}
              </div>
            </footer>
          </div>
        </div>
      )}

      {paymentBrief && (
        <OrganizationBriefPaymentModal
          brief={paymentBrief}
          onClose={() => setPaymentBrief(null)}
          onFunded={handlePaymentFunded}
        />
      )}
    </div>
  );
};

const inputClass = 'w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm outline-none focus:border-[#128686]';

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <label className="block space-y-1.5 text-xs font-bold text-gray-700">
    {label}
    {children}
  </label>
);

const QuoteCard: React.FC<{ amount: number | null; commissionPct: number; loading: boolean; error: string }> = ({
  amount,
  commissionPct,
  loading,
  error,
}) => (
  <div className="flex items-center justify-between gap-4 rounded-2xl border border-[#128686]/20 bg-[#E7F4F4] p-4">
    <div>
      <p className="text-xs font-bold text-[#0E6B6B]">Total à payer</p>
      <p className="mt-1 text-[11px] text-[#128686]">
        Calcul du montant par la base de données · commission {commissionPct}%
      </p>
      {error && <p className="mt-1 text-[11px] font-semibold text-red-700">{error}</p>}
      {loading && <p className="mt-1 text-[11px] text-gray-500">Calcul du devis…</p>}
    </div>
    <span className="shrink-0 text-lg font-bold text-[#062127]">
      {amount === null ? '—' : formatFcfa(amount)}
    </span>
  </div>
);

const SummaryItem: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="min-w-0">
    <p className="text-[10px] font-bold uppercase tracking-wide text-gray-400">{label}</p>
    <p className="mt-0.5 break-words text-xs font-semibold text-gray-800">{value}</p>
  </div>
);

export default OrganizationBriefs;
