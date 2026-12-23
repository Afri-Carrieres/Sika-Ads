import React, { useCallback, useEffect, useState } from 'react';
import {
  Briefcase,
  Check,
  X,
  ArrowRight,
  Loader2,
  Calendar,
} from 'lucide-react';
import { useUserData } from '../../hooks/useUserData';
import {
  CreatorAssignmentWithBrief,
  getMyAssignments,
  respondToAssignment,
} from '../../services/marketplace/creatorService';
import {
  ASSIGNMENT_STATUS_BADGES,
  formatDateFr,
  formatFcfa,
} from '../../services/marketplace/statusLabels';
import { BriefAssignmentStatus, Notification } from '../../types';

interface CreatorAssignmentsProps {
  onNavigate: (tab: string) => void;
  addNotification?: (notif: Omit<Notification, 'id' | 'createdAt' | 'read'>) => void;
}

const CreatorAssignments: React.FC<CreatorAssignmentsProps> = ({
  onNavigate,
  addNotification,
}) => {
  const { user } = useUserData();
  const [assignments, setAssignments] = useState<CreatorAssignmentWithBrief[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | BriefAssignmentStatus>('all');
  const [actingId, setActingId] = useState<string | null>(null);

  const loadAssignments = useCallback(async () => {
    if (!user?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const list = await getMyAssignments(user.id);
      setAssignments(list);
    } catch (err) {
      console.error('Error loading assignments:', err);
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    loadAssignments();
  }, [loadAssignments]);

  const handleRespond = async (assignmentId: string, accept: boolean) => {
    setActingId(assignmentId);
    try {
      await respondToAssignment(assignmentId, accept);
      addNotification?.({
        title: accept ? '✅ Mission acceptée' : 'Mission déclinée',
        message: accept
          ? 'Vous pouvez maintenant produire et livrer le contenu demandé.'
          : 'L’invitation a été refusée.',
        type: 'status',
      });
      await loadAssignments();
      if (accept) {
        onNavigate(`creator/assignments/${assignmentId}`);
      }
    } catch (err: any) {
      alert(err?.message || 'Erreur lors de la réponse.');
    } finally {
      setActingId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[300px]">
        <Loader2 className="animate-spin text-[#128686]" size={32} />
      </div>
    );
  }

  const filtered =
    statusFilter === 'all'
      ? assignments
      : assignments.filter((a) => a.status === statusFilter);

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div>
        <h2 className="text-2xl font-bold text-gray-900">Mes Missions Créateur</h2>
        <p className="text-sm text-gray-500">
          Acceptez vos invitations, livrez vos contenus UGC et suivez vos publications.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            ['all', 'Toutes'],
            ['invited', 'Invitations'],
            ['accepted', 'Acceptées'],
            ['delivered', 'Livrées'],
            ['changes_requested', 'Révisions'],
            ['approved', 'Validées'],
            ['completed', 'Terminées'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setStatusFilter(key)}
            className={`px-4 py-2 rounded-xl text-xs font-bold border transition-colors ${
              statusFilter === key
                ? 'bg-[#128686] text-white border-[#128686]'
                : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white rounded-[2rem] border border-gray-100 p-10 text-center space-y-3">
          <Briefcase size={32} className="mx-auto text-gray-300" />
          <p className="text-sm text-gray-500 font-medium">Aucune mission pour ce filtre.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((a) => {
            const badge = ASSIGNMENT_STATUS_BADGES[a.status];
            const isActing = actingId === a.id;
            return (
              <div
                key={a.id}
                className="bg-white rounded-[2rem] border border-gray-100 p-6 shadow-sm flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-bold text-gray-900 text-lg leading-snug">
                      {a.brief?.title || `Brief #${a.brief_id.slice(0, 8)}`}
                    </h3>
                    <span
                      className={`shrink-0 px-3 py-1 rounded-full text-[11px] font-bold border ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                  </div>
                  {a.brief?.description && (
                    <p className="text-sm text-gray-600 line-clamp-2">{a.brief.description}</p>
                  )}
                  <div className="flex flex-wrap gap-3 text-xs text-gray-500 pt-1">
                    <span className="font-bold text-[#128686]">{formatFcfa(a.fee)}</span>
                    <span className="flex items-center gap-1">
                      <Calendar size={13} />{' '}
                      {a.brief?.deadline ? formatDateFr(a.brief.deadline) : 'Sans date limite'}
                    </span>
                  </div>
                </div>

                <div className="pt-4 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2">
                  {a.status === 'invited' ? (
                    <div className="flex items-center gap-2 w-full">
                      <button
                        disabled={isActing}
                        onClick={() => handleRespond(a.id, true)}
                        className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                      >
                        <Check size={14} /> Accepter
                      </button>
                      <button
                        disabled={isActing}
                        onClick={() => handleRespond(a.id, false)}
                        className="flex-1 py-2.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold flex items-center justify-center gap-1.5"
                      >
                        <X size={14} /> Refuser
                      </button>
                    </div>
                  ) : (
                    <>
                      <span className="text-[11px] text-gray-400">
                        Créée le {formatDateFr(a.created_at)}
                      </span>
                      <button
                        onClick={() => onNavigate(`creator/assignments/${a.id}`)}
                        className="px-4 py-2 rounded-xl bg-[#E7F4F4] hover:bg-[#D9ECEC] text-[#128686] text-xs font-bold flex items-center gap-1"
                      >
                        Gérer la mission <ArrowRight size={14} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default CreatorAssignments;
