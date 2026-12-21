import React, { useState, useEffect, useRef } from 'react';
import { supabase } from '../../supabase';
import { User as UserIcon, Camera, Phone, Mail, Save, Trash2, AlertTriangle, Loader2, X, CheckCircle2, Lock, ShieldCheck, AlertCircle, Bell, BellOff, ExternalLink, Clock } from 'lucide-react';
import { useUserData } from '@/hooks/useUserData';
import { useOneSignal } from '@/hooks/useOneSignal';
import { User, UserRole } from '../../types';
import { SIKA_WHATSAPP_CHANNEL_URL } from '../../constants';
import AccountTypeSettings from './AccountTypeSettings';

const TILE = 'bg-white rounded-3xl border border-gray-100 shadow-[0_1px_3px_rgba(15,23,42,0.06),0_8px_24px_rgba(15,23,42,0.04)]';
const TILE_HOVER = 'transition-all duration-150 hover:-translate-y-0.5 hover:shadow-[0_2px_6px_rgba(15,23,42,0.08),0_16px_40px_rgba(15,23,42,0.08)]';
const FIELD = 'w-full bg-gray-50 border border-gray-200 rounded-2xl p-4 pl-12 focus:ring-2 focus:ring-[#128686]/40 focus:bg-white outline-none font-semibold text-gray-900 transition-all';
const LABEL = 'text-[11px] font-semibold text-gray-500 ml-1 mb-2 block';
const SECTION_ICON = 'p-2.5 rounded-xl';
const PRIMARY_BTN = 'px-6 py-3.5 bg-[#128686] text-white rounded-xl font-bold shadow-lg shadow-[#128686]/20 hover:bg-[#0E6B6B] active:scale-95 transition-all flex items-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed';
const EMERALD_BTN = 'px-6 py-3.5 bg-emerald-600 text-white rounded-xl font-bold shadow-lg shadow-emerald-100 hover:bg-emerald-700 active:scale-95 transition-all flex items-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed';
const DISABLED_FIELD = 'w-full bg-gray-100 border border-gray-200 rounded-2xl p-4 pl-12 font-semibold text-gray-500 cursor-not-allowed';

const PushNotificationSettingsCard: React.FC<{ userId: string | null }> = ({ userId }) => {
  const { permission, isSubscribed, isLoading, requestPermission } = useOneSignal({ userId });

  return (
    <div className={`${TILE} p-6 space-y-4`}>
      <div className="flex items-center gap-3">
        <div className="bg-[#E7F4F4] p-2.5 rounded-xl text-[#128686]">
          <Bell size={20} />
        </div>
        <div>
          <h4 className="text-sm font-bold text-gray-900">Notifications du navigateur</h4>
          <p className="text-xs text-gray-500 font-medium">Recevez des alertes directes sur vos revenus et validations.</p>
        </div>
      </div>

      <div className="flex items-center justify-between pt-2">
        <div className="text-xs font-semibold">
          Statut : {permission && isSubscribed ? (
            <span className="text-emerald-600 font-bold">Actif (Abonné)</span>
          ) : (
            <span className="text-amber-500 font-bold">Inactif</span>
          )}
        </div>

        {permission && isSubscribed ? (
          <span className="text-xs text-emerald-700 font-semibold bg-emerald-50 px-3 py-1.5 rounded-xl border border-emerald-200">
            ✓ Activé
          </span>
        ) : (
          <button
            onClick={() => {
              localStorage.removeItem('sikaads_push_dismissed');
              requestPermission();
            }}
            disabled={isLoading}
            className="px-5 py-2.5 bg-[#128686] text-white hover:bg-[#0E6B6B] rounded-xl text-xs font-bold shadow-md shadow-[#128686]/20 transition-all disabled:opacity-50"
          >
            {isLoading ? 'Activation...' : 'Activer les notifications'}
          </button>
        )}
      </div>
    </div>
  );
};

const WhatsAppChannelCard: React.FC = () => {
  return (
    <div className={`${TILE} ${TILE_HOVER} p-6 space-y-4 border border-emerald-100 bg-gradient-to-br from-white via-white to-emerald-50/40 relative overflow-hidden`}>
      <div className="absolute -top-12 -right-12 w-32 h-32 rounded-full bg-[#25D366]/10 blur-2xl pointer-events-none" />
      <div className="flex items-start gap-3.5 relative">
        <div className="bg-[#25D366]/10 p-2.5 rounded-2xl text-[#25D366] border border-[#25D366]/20 shrink-0">
          <img src="/icons-whatsapp.png" alt="WhatsApp" className="w-6 h-6 object-contain" />
        </div>
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h4 className="text-sm font-bold text-gray-900">Chaîne WhatsApp</h4>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
              Officielle
            </span>
          </div>
          <p className="text-xs text-gray-500 font-medium leading-relaxed">
            Rejoignez la chaîne officielle Sika Ads pour ne rater aucune nouvelle campagne, actualité et astuce.
          </p>
        </div>
      </div>

      <div className="pt-1">
        <a
          href={SIKA_WHATSAPP_CHANNEL_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="w-full py-3.5 px-4 bg-[#25D366] hover:bg-[#20ba59] active:scale-95 text-white rounded-xl font-bold text-xs shadow-md shadow-emerald-600/20 hover:shadow-emerald-600/30 transition-all flex items-center justify-center gap-2 group"
        >
          <img src="/icons-whatsapp.png" alt="WhatsApp" className="w-4 h-4 object-contain brightness-0 invert" />
          <span>Rejoindre la chaîne WhatsApp</span>
          <ExternalLink size={14} className="group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
        </a>
      </div>
    </div>
  );
};

const ProfilePage: React.FC = () => {
  const {userData, loading: loadingUser} = useUserData();
  const [user, setUser] = useState<any>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);


  // Form States
  const [displayName, setDisplayName] = useState('');
  const [momoNumber, setMomoNumber] = useState('');
  const [photoURL, setPhotoURL] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // UI States
  const [loading, setLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [passwordError, setPasswordError] = useState('');

  // Danger Zone States
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);

  //  if (loadingUser) {
  //     return (
  //       <div className="flex items-center justify-center h-96">
  //         <Clock className="animate-spin text-[#128686]" size={40} />
  //       </div>
  //     );
  //   }

  useEffect(() => {
    const fetchUserData = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user) return;
      const currentUser = session.user;
      setUser(currentUser);
      setDisplayName(currentUser.user_metadata?.name || currentUser.user_metadata?.displayName || '');
      setPhotoURL(currentUser.user_metadata?.photoURL || currentUser.user_metadata?.avatar_url || '');

      try {
        const { data: userDoc } = await supabase
          .from('users')
          .select('momoNumber, name')
          .eq('id', currentUser.id)
          .single();

        if (userDoc) {
          setMomoNumber(userDoc.momoNumber || '');
          if (userDoc.name) setDisplayName(userDoc.name);
        }
      } catch (error) {
        console.error("Error fetching user data:", error);
      } finally {
        setLoading(false);
      }
    };
    fetchUserData();
  }, []);

  if (loadingUser) {
    return (
      <div className="flex items-center justify-center h-96">
        <Clock className="animate-spin text-[#128686]" size={40} />
      </div>
    );
  }


  // --- AVATAR MANAGEMENT ---

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;

    setIsUploading(true);
    try {
      // 1. Upload to Storage
      const filePath = `${user.id}`;
      const { error: uploadErr } = await supabase.storage
        .from('profile-pictures')
        .upload(filePath, file, { upsert: true });

      if (uploadErr) throw uploadErr;

      const { data: urlData } = supabase.storage
        .from('profile-pictures')
        .getPublicUrl(filePath);

      const downloadURL = urlData.publicUrl;

      // 2. Update Auth
      await supabase.auth.updateUser({
        data: { photoURL: downloadURL }
      });

      setPhotoURL(downloadURL);
      showSuccess("Photo de profil mise à jour !");
    } catch (error) {
      console.error("Error uploading avatar:", error);
      showError("Erreur lors du téléchargement de l'image.");
    } finally {
      setIsUploading(false);
    }
  };

  const handleDeleteAvatar = async () => {
    if (!user || !photoURL) return;
    if (!confirm("Voulez-vous vraiment supprimer votre photo de profil ?")) return;

    setIsUploading(true);
    try {
      // 1. Try deleting from storage
      await supabase.storage
        .from('profile-pictures')
        .remove([user.id])
        .catch(err => console.warn("Image not found in storage", err));

      // 2. Update Auth
      await supabase.auth.updateUser({
        data: { photoURL: null }
      });

      setPhotoURL('');
      showSuccess("Photo de profil supprimée.");
    } catch (error) {
      console.error("Error deleting avatar:", error);
    } finally {
      setIsUploading(false);
    }
  };

  // --- INFO MANAGEMENT ---

  const handleSaveInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    setIsSaving(true);
    try {
      // 1. Update Auth Profile
      const { error: authErr } = await supabase.auth.updateUser({
        data: { name: displayName }
      });
      if (authErr) throw authErr;

      // 2. Update users Table
      const { error: dbErr } = await supabase
        .from('users')
        .upsert({
          id: user.id,
          name: displayName,
          momoNumber: momoNumber,
          email: user.email
        });

      if (dbErr) throw dbErr;

      showSuccess("Informations enregistrées avec succès !");
    } catch (error) {
      console.error("Error saving info:", error);
      showError("Une erreur est survenue lors de la sauvegarde.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.email) return;

    setPasswordError('');

    if (!currentPassword) {
      setPasswordError('Veuillez saisir votre mot de passe actuel.');
      return;
    }

    if (newPassword.length < 6) {
      setPasswordError('Le nouveau mot de passe doit contenir au moins 6 caracteres.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError('Les nouveaux mots de passe ne correspondent pas.');
      return;
    }

    if (currentPassword === newPassword) {
      setPasswordError("Le nouveau mot de passe doit etre different de l'ancien.");
      return;
    }

    setIsChangingPassword(true);
    try {
      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: user.email,
        password: currentPassword
      });
      if (signInErr) {
        setPasswordError('Mot de passe actuel incorrect.');
        return;
      }

      const { error: updateErr } = await supabase.auth.updateUser({
        password: newPassword
      });
      if (updateErr) throw updateErr;

      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showSuccess('Mot de passe modifie avec succes !');
    } catch (error: any) {
      console.error('Change password error:', error);
      setPasswordError(error.message || 'Une erreur est survenue lors de la modification.');
    } finally {
      setIsChangingPassword(false);
    }
  };

  const showSuccess = (msg: string) => {
    setSuccessMessage(msg);
    setTimeout(() => setSuccessMessage(''), 3000);
  };

  const showError = (msg: string) => {
    setErrorMessage(msg);
    setTimeout(() => setErrorMessage(''), 4000);
  };

  // --- ACCOUNT DELETION ---

  const handleDeleteAccount = async () => {
    if (deleteConfirmation !== 'SUPPRIMER' || !user) return;

    setIsDeleting(true);
    try {
      const uid = user.id;

      // 1. Delete user row from database
      const { error: dbErr } = await supabase.from('users').delete().eq('id', uid);
      if (dbErr) throw dbErr;

      // 2. Delete Profile Picture (if exists)
      await supabase.storage.from('profile-pictures').remove([uid]).catch(() => { });

      // 3. Sign Out
      await supabase.auth.signOut();
    } catch (error: any) {
      console.error("Delete account error:", error);
      alert("Une erreur critique est survenue. Contactez le support.");
      setIsDeleting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen py-12 px-4 sm:px-6 animate-pulse">
        <div className="max-w-6xl mx-auto space-y-8">
          <div className="h-9 w-56 bg-gray-200 rounded-xl" />
          <div className="h-44 bg-white rounded-3xl border border-gray-100" />
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="h-80 lg:col-span-2 bg-white rounded-3xl border border-gray-100" />
            <div className="space-y-6">
              <div className="h-72 bg-white rounded-3xl border border-gray-100" />
              <div className="h-36 bg-white rounded-3xl border border-gray-100" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen py-12 px-4 sm:px-6">
      <div className="max-w-6xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">

        {/* Header */}
        <div>
          <h1 className="text-2xl font-bold text-gray-900 tracking-tight">Mon Profil</h1>
          <p className="text-sm text-gray-500 font-medium">Gérez vos informations personnelles et votre compte.</p>
        </div>

        {/* Success Toast */}
        {successMessage && (
          <div className="fixed top-24 right-4 z-50 bg-emerald-600 text-white px-6 py-3 rounded-2xl shadow-xl flex items-center gap-3 animate-in slide-in-from-right duration-300">
            <CheckCircle2 size={20} />
            <span className="font-bold text-sm">{successMessage}</span>
          </div>
        )}
        {errorMessage && (
          <div className="fixed top-24 right-4 z-50 bg-red-600 text-white px-6 py-3 rounded-2xl shadow-xl flex items-center gap-3 animate-in slide-in-from-right duration-300">
            <AlertCircle size={20} />
            <span className="font-bold text-sm">{errorMessage}</span>
          </div>
        )}

        {/* Hero */}
        <div className={`${TILE} ${TILE_HOVER} p-8 relative overflow-hidden`}>
          <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-gradient-to-br from-[#D9ECEC]/70 to-[#BFE3E3]/40 blur-3xl pointer-events-none" aria-hidden />
          <div className="relative flex flex-col sm:flex-row sm:items-center gap-6">
            <div className="relative group shrink-0">
              <div className={`w-24 h-24 rounded-full p-[3px] bg-gradient-to-br from-[#128686] to-[#2BA8A8] ${isUploading ? 'opacity-70' : ''}`}>
                <div className="w-full h-full rounded-full overflow-hidden bg-white flex items-center justify-center">
                  {photoURL ? (
                    <img src={photoURL} alt="Avatar" className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-3xl font-bold text-blue-700 select-none">
                      {displayName ? displayName.charAt(0).toUpperCase() : <UserIcon size={40} />}
                    </span>
                  )}
                </div>
              </div>
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading}
                className="absolute bottom-0.5 right-0.5 p-3.5 bg-[#128686] text-white rounded-full shadow-lg hover:bg-[#0E6B6B] hover:scale-105 transition-all disabled:opacity-70"
                aria-label="Changer la photo de profil"
              >
                {isUploading ? <Loader2 size={16} className="animate-spin" /> : <Camera size={16} />}
              </button>
              <input type="file" ref={fileInputRef} className="hidden" accept="image/*" onChange={handleFileChange} />
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-bold text-gray-900 tracking-tight truncate">{displayName || 'Utilisateur'}</h2>
                <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${userData?.role === UserRole.ADMIN ? 'bg-orange-50 text-orange-700 border-orange-200' : userData?.role === UserRole.MODERATOR ? 'bg-teal-50 text-teal-700 border-teal-200' : 'bg-[#E7F4F4] text-[#0E6B6B] border-[#9ED0D0]'}`}>
                  {userData?.role === UserRole.ADMIN
                    ? 'Admin'
                    : userData?.role === UserRole.MODERATOR
                      ? 'Modérateur'
                      : userData?.account_type === 'creator'
                        ? 'Créateur'
                        : userData?.account_type === 'organization'
                          ? 'Organisation'
                          : 'Diffuseur'}
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  Compte actif
                </span>
              </div>
              <p className="text-sm text-gray-500 font-medium mt-1 truncate">{user?.email}</p>
              {photoURL && (
                <button
                  onClick={handleDeleteAvatar}
                  disabled={isUploading}
                  className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-red-500 hover:text-red-600 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-all disabled:opacity-50"
                >
                  <Trash2 size={13} />
                  Supprimer la photo
                </button>
              )}
            </div>
          </div>
        </div>

        <AccountTypeSettings accountType={userData?.account_type ?? null} />

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          <form onSubmit={handleSaveInfo} className={`${TILE} ${TILE_HOVER} lg:col-span-2 p-8 space-y-6`}>
            <div className="flex items-center gap-3 mb-2">
              <div className={`${SECTION_ICON} bg-[#E7F4F4] text-[#128686]`}>
                <UserIcon size={20} />
              </div>
              <h3 className="text-lg font-bold text-gray-900">Informations personnelles</h3>
            </div>

            <div className="space-y-4">
              <label className="block">
                <span className={LABEL}>Nom complet</span>
                <div className="relative">
                  <UserIcon className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className={FIELD}
                    placeholder="Votre nom"
                  />
                </div>
              </label>

              <label className="block">
                <span className={LABEL}>Adresse email (non modifiable)</span>
                <div className="relative opacity-60">
                  <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                  <input
                    type="email"
                    value={user?.email || ''}
                    disabled
                    className={DISABLED_FIELD}
                  />
                </div>
              </label>

              <label className="block">
                <span className={LABEL}>Numéro de téléphone (Mobile Money)</span>
                <div className="relative">
                  <Phone className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                  <input
                    type="text"
                    value={momoNumber}
                    onChange={(e) => setMomoNumber(e.target.value)}
                    className={FIELD}
                    placeholder="+228 90 00 00 00"
                  />
                </div>
              </label>
            </div>

            <div className="pt-2 flex justify-end">
              <button type="submit" disabled={isSaving} className={PRIMARY_BTN}>
                {isSaving ? <Loader2 className="animate-spin" size={20} /> : <Save size={20} />}
                Enregistrer
              </button>
            </div>
          </form>

          <div className="space-y-6">
            <form onSubmit={handleChangePassword} className={`${TILE} ${TILE_HOVER} p-8 space-y-4`}>
              <div className="flex items-center gap-3 mb-2">
                <div className={`${SECTION_ICON} bg-emerald-50 text-emerald-600`}>
                  <ShieldCheck size={20} />
                </div>
                <h3 className="text-lg font-bold text-gray-900">Sécurité du compte</h3>
              </div>

              {passwordError && (
                <div className="flex items-center gap-2 p-3.5 bg-red-50 text-red-700 rounded-2xl border border-red-100">
                  <AlertCircle size={18} className="shrink-0" />
                  <p className="text-xs font-bold">{passwordError}</p>
                </div>
              )}

              <div className="space-y-4">
                <label className="block">
                  <span className={LABEL}>Mot de passe actuel</span>
                  <div className="relative">
                    <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                    <input
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className={FIELD}
                      placeholder="Votre mot de passe actuel"
                      autoComplete="current-password"
                    />
                  </div>
                </label>

                <label className="block">
                  <span className={LABEL}>Nouveau mot de passe</span>
                  <div className="relative">
                    <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className={FIELD}
                      placeholder="Minimum 6 caractères"
                      autoComplete="new-password"
                    />
                  </div>
                </label>

                <label className="block">
                  <span className={LABEL}>Confirmer le nouveau mot de passe</span>
                  <div className="relative">
                    <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                    <input
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className={FIELD}
                      placeholder="Répétez le nouveau mot de passe"
                      autoComplete="new-password"
                    />
                  </div>
                </label>
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={isChangingPassword}
                  className={EMERALD_BTN}
                >
                  {isChangingPassword ? <Loader2 className="animate-spin" size={20} /> : <Lock size={20} />}
                  Modifier
                </button>
              </div>
            </form>

            <PushNotificationSettingsCard userId={user?.id ?? null} />
            <WhatsAppChannelCard />
          </div>
        </div>

        {/* Danger Zone */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-4 justify-between p-6 bg-white rounded-3xl border border-gray-200">
          <div className="flex items-start gap-3">
            <div className="bg-red-50 p-2.5 rounded-xl text-red-500 shrink-0">
              <AlertTriangle size={18} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-gray-900">Suppression du compte</h3>
              <p className="text-xs text-gray-500 font-medium mt-0.5 leading-relaxed">
                Cette action est irréversible : toutes vos données, y compris votre solde non retiré et vos historiques, seront définitivement effacées.
              </p>
            </div>
          </div>
          <button
            onClick={() => setShowDeleteModal(true)}
            className="shrink-0 px-4 py-2.5 rounded-xl text-xs font-bold text-red-600 border border-red-200 hover:bg-red-50 transition-all"
          >
            Supprimer mon compte
          </button>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {showDeleteModal && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/60 backdrop-blur-md animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl w-full max-w-md p-8 shadow-2xl animate-in zoom-in-95 duration-300">
            <div className="flex justify-between items-start mb-6">
              <div className="bg-red-100 w-12 h-12 rounded-2xl flex items-center justify-center text-red-600">
                <Trash2 size={24} />
              </div>
              <button onClick={() => setShowDeleteModal(false)} className="w-9 h-9 flex items-center justify-center rounded-full bg-gray-100 text-gray-400 hover:text-gray-600 hover:bg-gray-200 transition-all">
                <X size={18} />
              </button>
            </div>

            <h3 className="text-xl font-bold text-gray-900 mb-2">Suppression définitive ?</h3>
            <p className="text-gray-500 text-sm font-medium mb-6 leading-relaxed">
              Pour confirmer la suppression, veuillez tapez <span className="font-bold text-gray-900">SUPPRIMER</span> dans le champ ci-dessous.
            </p>

            <input
              type="text"
              value={deleteConfirmation}
              onChange={(e) => setDeleteConfirmation(e.target.value)}
              placeholder="SUPPRIMER"
              className="w-full bg-gray-50 border-2 border-gray-200 rounded-2xl p-4 mb-6 font-bold text-center focus:border-red-500 focus:ring-0 outline-none transition-colors"
            />

            <button
              onClick={handleDeleteAccount}
              disabled={deleteConfirmation !== 'SUPPRIMER' || isDeleting}
              className="w-full py-4 bg-red-600 text-white rounded-2xl font-bold text-sm shadow-xl shadow-red-100 hover:bg-red-700 transition-all disabled:bg-gray-100 disabled:text-gray-400 disabled:shadow-none flex items-center justify-center gap-2"
            >
              {isDeleting ? <Loader2 className="animate-spin" size={20} /> : "Confirmer la suppression"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProfilePage;
