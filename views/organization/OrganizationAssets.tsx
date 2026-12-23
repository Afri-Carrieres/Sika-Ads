import React, { useCallback, useEffect, useState } from 'react';
import {
  FolderOpen,
  Plus,
  Image as ImageIcon,
  Video,
  ShieldCheck,
  Loader2,
  ExternalLink,
  X,
  AlertCircle,
} from 'lucide-react';
import { useUserData } from '../../hooks/useUserData';
import { useActiveOrganization } from '../../hooks/useActiveOrganization';
import {
  getOrganizationAssets,
  uploadOrganizationAsset,
} from '../../services/marketplace/organizationService';
import {
  formatDateFr,
  MODERATION_STATUS_BADGES,
} from '../../services/marketplace/statusLabels';
import { supabase } from '../../supabase';
import { AssetType, CreativeAsset, Notification } from '../../types';

interface OrganizationAssetsProps {
  onNavigate: (tab: string) => void;
  addNotification?: (notif: Omit<Notification, 'id' | 'createdAt' | 'read'>) => void;
}

const OrganizationAssets: React.FC<OrganizationAssetsProps> = ({
  onNavigate,
  addNotification,
}) => {
  const { user } = useUserData();
  const { activeOrg, canManage, loading: orgLoading } = useActiveOrganization();

  const [assets, setAssets] = useState<CreativeAsset[]>([]);
  const [loading, setLoading] = useState(true);
  const [showUploadModal, setShowUploadModal] = useState(false);

  // Upload form
  const [assetType, setAssetType] = useState<AssetType>('image');
  const [assetUrl, setAssetUrl] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [rightsDeclared, setRightsDeclared] = useState(false);
  const [licenseExpiresAt, setLicenseExpiresAt] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const loadAssets = useCallback(async () => {
    if (!activeOrg?.id) {
      setAssets([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const list = await getOrganizationAssets(activeOrg.id);
      setAssets(list);
    } catch (err) {
      console.error('Error loading creative assets:', err);
    } finally {
      setLoading(false);
    }
  }, [activeOrg?.id]);

  useEffect(() => {
    loadAssets();
  }, [loadAssets]);

  const handleUploadAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg || !user) return;
    setFormError('');

    if (!rightsDeclared) {
      setFormError('Vous devez déclarer détenir les droits de diffusion pour ce contenu.');
      return;
    }
    if (!selectedFile && !assetUrl.trim()) {
      setFormError('Sélectionnez un fichier ou indiquez une URL de média.');
      return;
    }

    setSubmitting(true);
    try {
      let finalRef = assetUrl.trim();
      if (selectedFile) {
        const ext = selectedFile.name.split('.').pop() || 'bin';
        const path = `${activeOrg.id}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const { error: uploadErr } = await supabase.storage
          .from('campaign-visuals')
          .upload(path, selectedFile, { upsert: false });
        if (uploadErr) throw uploadErr;
        const { data: pubData } = supabase.storage.from('campaign-visuals').getPublicUrl(path);
        finalRef = pubData.publicUrl;
      }

      await uploadOrganizationAsset({
        organizationId: activeOrg.id,
        userId: user.id,
        assetRef: finalRef,
        assetType,
        rightsDeclared,
        licenseExpiresAt: licenseExpiresAt ? new Date(licenseExpiresAt).toISOString() : null,
      });

      setShowUploadModal(false);
      setAssetUrl('');
      setSelectedFile(null);
      setRightsDeclared(false);
      setLicenseExpiresAt('');
      addNotification?.({
        title: '✅ Contenu enregistré',
        message: 'Le contenu est en attente de modération avant utilisation en campagne.',
        type: 'status',
      });
      await loadAssets();
    } catch (err: any) {
      setFormError(err?.message || 'Erreur lors de l’ajout du contenu.');
    } finally {
      setSubmitting(false);
    }
  };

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
          Créez ou sélectionnez une organisation pour gérer vos contenus diffusables.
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

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Bibliothèque de Contenus</h2>
          <p className="text-sm text-gray-500">
            Contenus UGC issus de vos briefs et visuels importés pour vos campagnes.
          </p>
        </div>
        {canManage && (
          <button
            onClick={() => setShowUploadModal(true)}
            className="bg-[#128686] hover:bg-[#0E6B6B] text-white px-6 py-3 rounded-2xl font-bold text-xs uppercase tracking-widest shadow-lg shadow-[#128686]/20 flex items-center gap-2 justify-center"
          >
            <Plus size={16} /> Importer un contenu
          </button>
        )}
      </div>

      {assets.length === 0 ? (
        <div className="bg-white rounded-[2rem] border border-gray-100 p-10 text-center space-y-3">
          <FolderOpen size={32} className="mx-auto text-gray-300" />
          <p className="text-sm text-gray-500 font-medium">
            Aucun contenu dans la bibliothèque pour le moment.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {assets.map((asset) => {
            const modBadge = MODERATION_STATUS_BADGES[asset.moderation_status];
            return (
              <div
                key={asset.id}
                className="bg-white rounded-[2rem] border border-gray-100 overflow-hidden shadow-sm flex flex-col"
              >
                <div className="h-44 bg-gray-100 relative flex items-center justify-center overflow-hidden">
                  {asset.asset_type === 'image' ? (
                    <img
                      src={asset.asset_ref}
                      alt="Contenu créatif"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-2 text-purple-600">
                      <Video size={36} />
                      <span className="text-xs font-bold uppercase">Vidéo</span>
                    </div>
                  )}
                  <span
                    className={`absolute top-3 right-3 px-2.5 py-1 rounded-full text-[10px] font-bold border ${modBadge.className}`}
                  >
                    {modBadge.label}
                  </span>
                  <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full text-[10px] font-bold bg-black/60 text-white uppercase">
                    {asset.source === 'brief' ? 'Brief UGC' : 'Import'}
                  </span>
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5 text-xs text-gray-600">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-gray-900 flex items-center gap-1.5">
                        {asset.asset_type === 'video' ? <Video size={14} /> : <ImageIcon size={14} />}
                        {asset.asset_type === 'video' ? 'Vidéo' : 'Image'}
                      </span>
                      <span className="text-gray-400">{formatDateFr(asset.created_at)}</span>
                    </div>
                    {asset.rights_declared && (
                      <p className="text-emerald-700 font-semibold flex items-center gap-1">
                        <ShieldCheck size={13} /> Droits déclarés
                      </p>
                    )}
                    {asset.moderation_reason && (
                      <p className="text-red-600 text-[11px]">{asset.moderation_reason}</p>
                    )}
                    {asset.license_expires_at && (
                      <p className="text-gray-500 text-[11px]">
                        Licence jusqu’au {formatDateFr(asset.license_expires_at)}
                      </p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-gray-100 flex items-center justify-between">
                    <a
                      href={asset.asset_ref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-bold text-[#128686] hover:underline flex items-center gap-1"
                    >
                      Voir le média <ExternalLink size={12} />
                    </a>
                    {asset.moderation_status === 'approved' && asset.diffusion_allowed && (
                      <button
                        onClick={() => onNavigate('create-campaign')}
                        className="px-3 py-1.5 rounded-xl bg-[#E7F4F4] text-[#128686] text-[11px] font-bold"
                      >
                        Diffuser
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Upload */}
      {showUploadModal && (
        <div
          className="fixed inset-0 z-[150] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowUploadModal(false)}
        >
          <div
            className="bg-white rounded-[2rem] w-full max-w-md p-6 md:p-8 shadow-2xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-gray-900">Importer un contenu</h3>
              <button
                onClick={() => setShowUploadModal(false)}
                className="p-2 rounded-full text-gray-400 hover:bg-gray-100"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleUploadAsset} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-600 mb-1">Type de média</label>
                <div className="grid grid-cols-2 gap-2">
                  {(['image', 'video'] as AssetType[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setAssetType(t)}
                      className={`py-2.5 rounded-xl text-xs font-bold border ${
                        assetType === t
                          ? 'bg-[#128686] text-white border-[#128686]'
                          : 'bg-gray-50 text-gray-600 border-gray-200'
                      }`}
                    >
                      {t === 'image' ? 'Image' : 'Vidéo'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-600 mb-1">
                  Fichier (upload Storage)
                </label>
                <input
                  type="file"
                  accept={assetType === 'image' ? 'image/*' : 'video/*'}
                  onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                  className="w-full text-xs text-gray-600 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:bg-[#E7F4F4] file:text-[#128686] file:font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-600 mb-1">
                  Ou URL directe du média
                </label>
                <input
                  type="url"
                  value={assetUrl}
                  onChange={(e) => setAssetUrl(e.target.value)}
                  placeholder="https://..."
                  disabled={Boolean(selectedFile)}
                  className="w-full px-4 py-2.5 rounded-xl bg-gray-50 border border-gray-200 text-sm outline-none focus:border-[#128686] disabled:opacity-50"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-600 mb-1">
                  Expiration de licence (optionnel)
                </label>
                <input
                  type="date"
                  value={licenseExpiresAt}
                  onChange={(e) => setLicenseExpiresAt(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl bg-gray-50 border border-gray-200 text-sm outline-none focus:border-[#128686]"
                />
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rightsDeclared}
                  onChange={(e) => setRightsDeclared(e.target.checked)}
                  className="mt-0.5 rounded text-[#128686]"
                />
                <span>
                  Je déclare détenir l’ensemble des droits d’exploitation et de diffusion commerciale pour ce contenu.
                </span>
              </label>

              {formError && (
                <div className="p-3 rounded-xl bg-red-50 text-red-600 text-xs font-bold flex items-center gap-2">
                  <AlertCircle size={15} /> {formError}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full bg-[#128686] hover:bg-[#0E6B6B] text-white py-3.5 rounded-2xl font-bold text-xs uppercase tracking-widest flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {submitting && <Loader2 className="animate-spin" size={15} />}
                Enregistrer le contenu
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default OrganizationAssets;
