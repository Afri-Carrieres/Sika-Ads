import React from 'react';
import { ArrowRight, Building2, Megaphone, Sparkles } from 'lucide-react';
import { AccountType } from '../../types';

interface AccountTypeSelectionProps {
  onSelect: (accountType: AccountType) => void;
  onLogin: () => void;
  onBack: () => void;
}

const choices: Array<{
  type: AccountType;
  title: string;
  description: string;
  action: string;
  icon: typeof Sparkles;
  accent: string;
}> = [
  {
    type: 'creator',
    title: 'Je suis créateur',
    description: 'Je crée des vidéos et des visuels pour les marques.',
    action: 'Devenir créateur',
    icon: Sparkles,
    accent: 'bg-orange-50 text-orange-600',
  },
  {
    type: 'organization',
    title: 'Je représente une organisation',
    description: 'Je cherche des créateurs pour faire connaître mon entreprise.',
    action: 'Créer mon espace entreprise',
    icon: Building2,
    accent: 'bg-teal-50 text-teal-700',
  },
  {
    type: 'diffuser',
    title: 'Je suis diffuseur',
    description: 'Je partage des campagnes et gagne selon les résultats validés.',
    action: 'Devenir diffuseur',
    icon: Megaphone,
    accent: 'bg-blue-50 text-blue-700',
  },
];

const AccountTypeSelection: React.FC<AccountTypeSelectionProps> = ({ onSelect, onLogin, onBack }) => (
  <main className="min-h-screen bg-[#f4f1ed] px-4 py-10 sm:px-6">
    <div className="mx-auto max-w-5xl">
      <button onClick={onBack} className="mb-8 text-sm font-semibold text-slate-500 hover:text-slate-900">
        ← Retour
      </button>
      <header className="mb-8 text-center">
        <p className="text-sm font-bold uppercase tracking-[0.18em] text-[#128686]">Sika Ads</p>
        <h1 className="mt-2 text-3xl font-bold text-slate-900 sm:text-4xl">Créer un compte</h1>
        <p className="mt-2 text-slate-600">Comment allez-vous utiliser Sika Ads ?</p>
      </header>

      <div className="grid gap-5 md:grid-cols-3">
        {choices.map(({ type, title, description, action, icon: Icon, accent }) => (
          <button
            key={type}
            type="button"
            onClick={() => onSelect(type)}
            className="group flex min-h-64 flex-col items-start rounded-3xl border border-white bg-white p-6 text-left shadow-sm transition hover:-translate-y-1 hover:shadow-lg focus:outline-none focus:ring-4 focus:ring-teal-200"
          >
            <span className={`mb-7 flex h-14 w-14 items-center justify-center rounded-2xl ${accent}`}>
              <Icon size={28} />
            </span>
            <span className="text-xl font-bold text-slate-900">{title}</span>
            <span className="mt-2 flex-1 text-sm leading-6 text-slate-600">{description}</span>
            <span className="mt-5 inline-flex items-center gap-2 font-semibold text-slate-900">
              {action}
              <ArrowRight size={17} className="transition-transform group-hover:translate-x-1" />
            </span>
          </button>
        ))}
      </div>

      <p className="mt-8 text-center text-sm text-slate-600">
        Déjà inscrit ?{' '}
        <button onClick={onLogin} className="font-semibold text-slate-900 underline underline-offset-2">
          Se connecter
        </button>
      </p>
    </div>
  </main>
);

export default AccountTypeSelection;
