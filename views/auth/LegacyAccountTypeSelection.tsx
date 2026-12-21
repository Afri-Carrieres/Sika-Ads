import React, { useEffect, useState } from 'react';
import { AlertCircle, Building2, Loader2, Megaphone, Sparkles } from 'lucide-react';
import { supabase } from '../../supabase';
import { AccountType } from '../../types';

interface LegacyAccountTypeSelectionProps {
  onSelected: () => void;
}

const profileOptions: Array<{ type: AccountType; title: string; icon: typeof Sparkles }> = [
  { type: 'diffuser', title: 'Diffuseur', icon: Megaphone },
  { type: 'creator', title: 'Créateur', icon: Sparkles },
  { type: 'organization', title: 'Organisation', icon: Building2 },
];

const LegacyAccountTypeSelection: React.FC<LegacyAccountTypeSelectionProps> = ({ onSelected }) => {
  const [availableTypes, setAvailableTypes] = useState<AccountType[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<AccountType | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const loadProfiles = async () => {
      try {
        const [{ data: roles, error: rolesError }, { data: memberships, error: membershipsError }] =
          await Promise.all([
            supabase.from('user_roles').select('role'),
            supabase.from('organization_members').select('organization_id'),
          ]);
        if (rolesError) throw rolesError;
        if (membershipsError) throw membershipsError;

        const types = new Set<AccountType>(
          (roles || []).map((row: { role: string }) => row.role as AccountType),
        );
        if (memberships?.length) types.add('organization');
        if (types.size === 0) profileOptions.forEach(({ type }) => types.add(type));
        if (active) setAvailableTypes(profileOptions.map(({ type }) => type).filter((type) => types.has(type)));
      } catch (loadError: any) {
        if (active) setError(loadError?.message || 'Impossible de charger les profils existants.');
      } finally {
        if (active) setLoading(false);
      }
    };

    loadProfiles();
    return () => { active = false; };
  }, []);

  const chooseType = async (type: AccountType) => {
    setSaving(type);
    setError('');
    try {
      const { error: rpcError } = await supabase.rpc('choose_legacy_account_type', {
        p_account_type: type,
      });
      if (rpcError) throw rpcError;
      localStorage.removeItem('sikaads_pending_signup_type');
      onSelected();
    } catch (choiceError: any) {
      setError(choiceError?.message || 'Impossible de sélectionner cet espace.');
    } finally {
      setSaving(null);
    }
  };

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-12">
      <section className="mx-auto max-w-3xl rounded-3xl bg-white p-6 shadow-sm sm:p-10">
        <p className="text-sm font-bold uppercase tracking-widest text-teal-700">Mise à jour de votre compte</p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">Choisissez votre espace principal</h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">
          Vos données sont conservées. Les actions de vos autres espaces seront désactivées pour ce compte.
        </p>

        {loading ? (
          <div className="mt-8 flex justify-center"><Loader2 className="animate-spin text-teal-700" /></div>
        ) : (
          <div className="mt-8 grid gap-3 sm:grid-cols-3">
            {availableTypes.map((type) => {
              const option = profileOptions.find(({ type: optionType }) => optionType === type)!;
              const Icon = option.icon;
              return (
                <button
                  key={type}
                  type="button"
                  disabled={saving !== null}
                  onClick={() => chooseType(type)}
                  className="flex min-h-32 flex-col items-start justify-between rounded-2xl border border-slate-200 p-5 text-left font-semibold text-slate-900 hover:border-teal-500 hover:bg-teal-50 disabled:opacity-60"
                >
                  <Icon size={24} className="text-teal-700" />
                  <span>{saving === type ? 'Enregistrement...' : option.title}</span>
                </button>
              );
            })}
          </div>
        )}

        {error && (
          <p role="alert" className="mt-6 flex items-start gap-2 rounded-xl bg-red-50 p-4 text-sm text-red-700">
            <AlertCircle size={18} className="mt-0.5 shrink-0" />
            {error}
          </p>
        )}
      </section>
    </main>
  );
};

export default LegacyAccountTypeSelection;
