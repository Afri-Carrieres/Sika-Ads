import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Phone, RefreshCw, X } from 'lucide-react';
import { Brief } from '../../types';
import {
  createBriefPayment,
  validateBriefPayment,
} from '../../services/marketplace/organizationService';
import { formatFcfa } from '../../services/marketplace/statusLabels';

type PaymentState = 'ready' | 'creating' | 'pending' | 'checking' | 'funded' | 'failed';

interface OrganizationBriefPaymentModalProps {
  brief: Brief;
  onClose: () => void;
  onFunded: () => Promise<void>;
}

const OrganizationBriefPaymentModal: React.FC<OrganizationBriefPaymentModalProps> = ({
  brief,
  onClose,
  onFunded,
}) => {
  const [phone, setPhone] = useState('');
  const [operator, setOperator] = useState<'yas' | 'moov'>('yas');
  const [reference, setReference] = useState(
    brief.payment_reference || brief.internal_payment_reference || '',
  );
  const [state, setState] = useState<PaymentState>(reference ? 'pending' : 'ready');
  const [message, setMessage] = useState('');
  const checking = useRef(false);
  const startedAt = useRef(Date.now());

  const checkPayment = useCallback(async (automatic: boolean) => {
    if (!reference || checking.current) return;
    checking.current = true;
    if (!automatic) setState('checking');
    try {
      const result = await validateBriefPayment(brief.id, reference);
      setMessage(result.message || '');
      if (result.status === 'funded') {
        setState('funded');
        await onFunded();
      } else if (result.status === 'failed') {
        setReference('');
        setState('failed');
      } else {
        setState('pending');
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'La vérification du paiement a échoué.');
      setState('pending');
    } finally {
      checking.current = false;
    }
  }, [brief.id, onFunded, reference]);

  useEffect(() => {
    if (state !== 'pending' || !reference) return;

    startedAt.current = Date.now();
    const timer = window.setInterval(() => {
      if (Date.now() - startedAt.current >= 2 * 60 * 1000) {
        window.clearInterval(timer);
        setMessage('La confirmation prend plus de temps que prévu. Vous pouvez vérifier à nouveau.');
        return;
      }
      void checkPayment(true);
    }, 5000);
    void checkPayment(true);
    return () => window.clearInterval(timer);
  }, [checkPayment, reference, state]);

  const startPayment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!phone.trim()) {
      setMessage('Saisissez le numéro Mobile Money à débiter.');
      return;
    }
    setState('creating');
    setMessage('Création de la demande de paiement…');
    try {
      const result = await createBriefPayment({
        briefId: brief.id,
        recipientNumber: phone,
        operator,
      });
      setReference(result.reference);
      if (result.funded) {
        setState('funded');
        setMessage('Le brief a déjà été financé.');
        await onFunded();
        return;
      }
      setState('pending');
      setMessage(result.existing
        ? 'Une demande précédente est en cours. La confirmation sera vérifiée ici.'
        : 'Confirmez l’opération sur votre téléphone.');
    } catch (error) {
      setState('failed');
      setMessage(error instanceof Error ? error.message : 'Impossible de démarrer le paiement.');
    }
  };

  const isPending = state === 'pending' || state === 'checking';

  return (
    <div className="fixed inset-0 z-[220] flex items-end justify-center bg-black/60 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <section className="w-full max-w-lg rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-7">
        <header className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-xl font-bold text-gray-900">Paiement du brief</h3>
            <p className="mt-1 text-sm text-gray-500">{brief.title}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={state === 'creating'}
            className="rounded-xl p-2 text-gray-500 hover:bg-gray-100 disabled:opacity-50"
            aria-label="Fermer"
          >
            <X size={18} />
          </button>
        </header>

        <div className="mt-5 rounded-2xl bg-[#E7F4F4] p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-[#0E6B6B]">Total calculé par la plateforme</p>
          <p className="mt-1 text-2xl font-bold text-gray-900">{formatFcfa(brief.total_due)}</p>
          <p className="mt-1 text-xs text-gray-600">
            Le séquestre et la commission sont calculés par la base de données.
          </p>
        </div>

        {state === 'funded' ? (
          <div className="mt-5 flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
            <CheckCircle2 className="shrink-0" size={20} />
            <span>Paiement confirmé. Le brief est maintenant ouvert aux créateurs.</span>
          </div>
        ) : isPending ? (
          <div className="mt-5 space-y-4">
            <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              <Loader2 className="mt-0.5 shrink-0 animate-spin" size={18} />
              <div>
                <p className="font-bold">Confirmation du paiement en cours</p>
                <p className="mt-1">{message || 'Confirmez l’opération sur votre téléphone.'}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void checkPayment(false)}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-gray-200 px-4 py-3 text-sm font-bold text-gray-700 hover:bg-gray-50"
            >
              <RefreshCw size={16} /> Vérifier le paiement
            </button>
          </div>
        ) : (
          <form onSubmit={startPayment} className="mt-5 space-y-4">
            <label className="block text-xs font-bold text-gray-700">
              Numéro Mobile Money
              <span className="relative mt-1.5 block">
                <Phone size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  placeholder="Ex. 90 00 00 00"
                  className="w-full rounded-xl border border-gray-200 bg-gray-50 py-3 pl-10 pr-3 text-sm outline-none focus:border-[#128686]"
                />
              </span>
            </label>
            <label className="block text-xs font-bold text-gray-700">
              Opérateur
              <select
                value={operator}
                onChange={(event) => setOperator(event.target.value as 'yas' | 'moov')}
                className="mt-1.5 w-full rounded-xl border border-gray-200 bg-white px-3 py-3 text-sm outline-none focus:border-[#128686]"
              >
                <option value="yas">Yas</option>
                <option value="moov">Moov</option>
              </select>
            </label>
            {message && (
              <p className={`flex items-start gap-2 rounded-xl p-3 text-sm ${state === 'failed' ? 'bg-red-50 text-red-700' : 'bg-gray-50 text-gray-600'}`}>
                <AlertCircle size={16} className="mt-0.5 shrink-0" /> {message}
              </p>
            )}
            <button
              type="submit"
              disabled={state === 'creating'}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#128686] px-4 py-3 text-sm font-bold text-white hover:bg-[#0E6B6B] disabled:opacity-60"
            >
              {state === 'creating' ? <Loader2 size={17} className="animate-spin" /> : null}
              Payer {formatFcfa(brief.total_due)}
            </button>
          </form>
        )}

        {reference && (
          <p className="mt-4 break-all text-center text-[11px] text-gray-400">
            Référence de paiement : {reference}
          </p>
        )}
      </section>
    </div>
  );
};

export default OrganizationBriefPaymentModal;
