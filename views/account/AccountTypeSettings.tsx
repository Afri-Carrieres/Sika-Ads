import React, { useState } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { supabase } from '../../supabase';
import { AccountType } from '../../types';

const labels: Record<AccountType, string> = {
  diffuser: 'Diffuseur',
  creator: 'Créateur',
  organization: 'Organisation',
};

interface AccountTypeSettingsProps {
  accountType: AccountType | null;
}

const AccountTypeSettings: React.FC<AccountTypeSettingsProps> = ({ accountType }) => {
  const [nextType, setNextType] = useState<AccountType | ''>('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const changeType = async () => {
    if (!accountType || !nextType || nextType === accountType) return;
    const confirmed = window.confirm(
      `Passer de l’espace ${labels[accountType]} à l’espace ${labels[nextType]} ? Les données sont conservées, mais les actions de l’ancien espace seront désactivées.`
    );
    if (!confirmed) return;

    setLoading(true);
    setMessage('');
    setError('');
    try {
      const { error: rpcError } = await supabase.rpc('change_my_account_type', {
        p_new_type: nextType,
      });
      if (rpcError) throw rpcError;
      setMessage(`Votre espace principal est maintenant « ${labels[nextType]} ».`);
      setNextType('');
      window.location.assign('/app/dashboard');
    } catch (changeError: any) {
      setError(changeError?.message || 'Le changement de profil a échoué.');
    } finally {
      setLoading(false);
    }
  };

  if (!accountType) return null;

  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
      <h2 className="text-lg font-bold text-slate-900">Mon espace principal</h2>
      <p className="mt-1 text-sm text-slate-600">
        Profil actuel : <strong>{labels[accountType]}</strong>. Un seul espace métier est actif à la fois.
      </p>
      <div className="mt-4 flex flex-col gap-3 sm:flex-row">
        <select
          value={nextType}
          onChange={(event) => setNextType(event.target.value as AccountType | '')}
          className="min-h-12 flex-1 rounded-xl border border-slate-300 px-4 text-sm font-medium text-slate-800"
          aria-label="Choisir un nouvel espace principal"
        >
          <option value="">Choisir un autre espace...</option>
          {(Object.keys(labels) as AccountType[])
            .filter((type) => type !== accountType)
            .map((type) => <option key={type} value={type}>{labels[type]}</option>)}
        </select>
        <button
          type="button"
          onClick={changeType}
          disabled={!nextType || loading}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#128686] px-5 font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          <RefreshCw size={17} className={loading ? 'animate-spin' : ''} />
          {loading ? 'Changement...' : 'Changer d’espace'}
        </button>
      </div>
      <p className="mt-3 text-xs leading-5 text-slate-500">
        Les missions créateur en cours et la propriété d’une organisation doivent être réglées avant certains changements.
      </p>
      {message && <p role="status" className="mt-3 text-sm font-semibold text-emerald-700">{message}</p>}
      {error && (
        <p role="alert" className="mt-3 flex items-start gap-2 text-sm text-red-700">
          <AlertCircle size={17} className="mt-0.5 shrink-0" />
          {error}
        </p>
      )}
    </section>
  );
};

export default AccountTypeSettings;
