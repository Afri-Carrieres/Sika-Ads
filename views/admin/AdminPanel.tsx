import React, { useState, useEffect, useMemo } from "react";
import {
  Proof,
  Notification,
  Campaign,
  User,
  UserRole,
  Withdrawal,
} from "../../types";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  BarChart,
  Bar,
} from "recharts";
import {
  Check,
  X,
  Eye,
  AlertTriangle,
  Users,
  Clock,
  Key,
  Ban,
  Activity,
  CheckCircle2,
  Banknote,
  Search,
  Loader2,
  ChevronLeft,
  ChevronRight,
  Wallet,
  Shield,
  Mail,
  ShieldCheck,
  UserPlus,
  Trash2,
  ArrowRight,
  Pencil,
  Pause,
  Play,
  BarChart2,
  ChevronDown,
  Megaphone,
  PauseCircle,
  Zap,
  CreditCard,
  DollarSign,
  RefreshCcw,
  TrendingUp,
  Target,
  ArrowUpRight,
  Sparkles,
  Bell,
  Send,
  Link2,
  UsersRound,
  LayoutTemplate,
  Radio,
  Film,
  CalendarDays,
  Tag,
  Coins,
} from "lucide-react";

import { supabase } from "../../supabase";
import { useUserData } from "../../hooks/useUserData";
import { validateProofWithAI } from "../../services/geminiService";
import { extractAndUploadFrames } from "../../services/extractVideoFrames";
import {
  gomboAdminApproveWithdrawal,
  gomboAdminRejectWithdrawal,
  gomboCheckTransactionStatus,
} from "../../services/gomboPlus";
import {
  sendPushNotification,
  sendCampaignActivatedPush,
} from "../../services/onesignalService";
import Pagination from "../../components/Pagination";
import AdminMarketplaceDirectory from "./AdminMarketplaceDirectory";

const ITEMS_PER_PAGE = 9;

const formatUserRegistrationDate = (value?: string) => {
  if (!value) return "Date indisponible";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date indisponible";

  return date.toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const StatCard: React.FC<{
  title: string;
  value: string;
  icon: any;
  color: string;
  subtitle?: string;
  trend?: { value: number; positive: boolean };
}> = ({ title, value, icon: Icon, color, subtitle, trend }) => {
  const colorMap: Record<string, string> = {
    indigo: "bg-[#E7F4F4] text-[#128686] border-[#128686]/20",
    green: "bg-emerald-50 text-emerald-600 border-emerald-100",
    orange: "bg-amber-50 text-amber-600 border-amber-100",
    blue: "bg-[#E7F4F4] text-[#128686] border-[#128686]/20",
    "emerald-700": "bg-emerald-50 text-emerald-700 border-emerald-100",
    "violet-700": "bg-[#E7F4F4] text-[#0E6B6B] border-[#128686]/20",
    "amber-700": "bg-amber-50 text-amber-700 border-amber-100",
  };
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-5 hover:shadow-md transition-all">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-gray-500">{title}</span>
        <div
          className={`${colorMap[color] || "bg-gray-50 text-gray-600 border-gray-100"} w-10 h-10 rounded-lg flex items-center justify-center border`}
        >
          <Icon size={20} />
        </div>
      </div>
      <div className="mt-3">
        <span className="text-2xl font-bold text-gray-900">{value}</span>
      </div>
      {(subtitle || trend) && (
        <div className="mt-2 flex items-center gap-1.5 text-sm">
          {trend && (
            <span
              className={`font-medium flex items-center gap-0.5 ${trend.positive ? "text-emerald-600" : "text-red-600"}`}
            >
              {trend.positive ? (
                <ArrowUpRight size={14} />
              ) : (
                <ArrowRight size={14} className="rotate-90" />
              )}
              {Math.abs(trend.value).toFixed(1)}%
            </span>
          )}
          {subtitle && <span className="text-gray-400">{subtitle}</span>}
        </div>
      )}
    </div>
  );
};

type ProofStatusFilter = "all" | "pending" | "validated" | "rejected";

const ProofReviewWorkspace: React.FC<{
  proofs: Proof[];
  selectedProof: Proof | null;
  statusFilter: ProofStatusFilter;
  onStatusFilterChange: (status: ProofStatusFilter) => void;
  onSelect: (proofId: string) => void;
  onPreview: (media: { url: string; type: "image" | "video" }) => void;
  onApprove: (proof: Proof) => void;
  onReject: (proof: Proof) => void;
  onReanalyze: (proof: Proof) => void;
  reanalyzingProofId: string | null;
}> = ({
  proofs,
  selectedProof,
  statusFilter,
  onStatusFilterChange,
  onSelect,
  onPreview,
  onApprove,
  onReject,
  onReanalyze,
  reanalyzingProofId,
}) => {
  const isReanalyzing = selectedProof?.id === reanalyzingProofId;
  const metrics = selectedProof
    ? [
        {
          label: "Vues détectées",
          value: (
            selectedProof.aiAnalysis?.viewsCount ??
            selectedProof.viewsCount ??
            0
          ).toLocaleString("fr-FR"),
          score: selectedProof.aiAnalysis?.viewCountDetectionConfidence,
          color: "#12999a",
          icon: Eye,
        },
        {
          label: "Authenticité image",
          value:
            selectedProof.aiAnalysis?.imageAuthenticityConfidence == null
              ? "—"
              : `${selectedProof.aiAnalysis.imageAuthenticityConfidence}%`,
          score: selectedProof.aiAnalysis?.imageAuthenticityConfidence,
          color: "#7650ce",
          icon: ShieldCheck,
        },
        {
          label: "Authenticité vidéo",
          value:
            selectedProof.aiAnalysis?.videoAuthenticityConfidence == null
              ? "—"
              : `${selectedProof.aiAnalysis.videoAuthenticityConfidence}%`,
          score: selectedProof.aiAnalysis?.videoAuthenticityConfidence,
          color: "#43218f",
          icon: Film,
        },
        {
          label: "Cohérence",
          value:
            selectedProof.aiAnalysis?.videoConsistencyScore == null
              ? "—"
              : `${selectedProof.aiAnalysis.videoConsistencyScore}%`,
          score: selectedProof.aiAnalysis?.videoConsistencyScore,
          color: "#1d725d",
          icon: Activity,
        },
      ]
    : [];

  return (
    <section className="grid min-w-0 grid-cols-1 gap-3 sm:gap-5 xl:grid-cols-[minmax(280px,0.78fr)_minmax(0,2fr)]">
      <aside className="flex h-[min(44vh,380px)] min-h-[260px] min-w-0 flex-col overflow-hidden rounded-xl border border-[#202633] bg-[#062127] text-white shadow-sm sm:h-[min(44vh,440px)] sm:min-h-[300px] xl:h-[min(760px,calc(100vh-220px))] xl:min-h-[360px]">
        <header className="flex shrink-0 items-center justify-between border-b border-white/10 px-4 py-4">
          <div>
            <h3 className="font-semibold">Preuves</h3>
            <p className="mt-1 text-xs text-gray-400">
              {proofs.length} résultat{proofs.length === 1 ? "" : "s"}
            </p>
          </div>
          {/* <Shield size={18} className="text-teal-300" /> */}
        </header>
        <div className="shrink-0 border-b border-white/10 px-4 py-3">
          <label
            htmlFor="proof-status-filter"
            className="mb-1.5 block text-xs font-medium text-gray-300"
          >
            Filtrer par statut
          </label>
          <select
            id="proof-status-filter"
            value={statusFilter}
            onChange={(event) =>
              onStatusFilterChange(event.target.value as ProofStatusFilter)
            }
            className="w-full rounded-md border border-white/15 bg-[#10141d] px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-teal-400"
          >
            <option value="pending">En attente</option>
            <option value="validated">Validées</option>
            <option value="rejected">Rejetées</option>
            <option value="all">Tous les statuts</option>
          </select>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {proofs.map((proof) => {
            const isSelected = proof.id === selectedProof?.id;
            const hasVideo = Boolean(
              proof.videoUrl || (proof as any).video_url,
            );
            return (
              <button
                key={proof.id}
                type="button"
                onClick={() => onSelect(proof.id)}
                aria-pressed={isSelected}
                className={`flex w-full items-center gap-3 border-b border-white/10 p-3 text-left transition-colors hover:bg-white/10 ${isSelected ? "bg-[#006868] ring-1 ring-inset ring-violet-400" : ""}`}
              >
                <img
                  src={proof.downloadURL}
                  alt=""
                  className="h-16 w-20 shrink-0 rounded-md bg-gray-800 object-cover"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-white">
                    {proof.userName || "Ambassadeur"}
                  </span>
                  <span className="mt-1 block truncate text-xs text-gray-400">
                    {proof.campaignName}
                  </span>
                  <span className="mt-2 flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-[5px] px-2 py-0.5 text-[10px] font-semibold ${proof.aiAnalysis?.fraudAlert ? "bg-red-500 text-red-200" : proof.aiAnalysis?.isValid ? "bg-emerald-500 text-emerald-900" : "bg-amber-500 text-amber-100"}`}
                    >
                      {proof.aiAnalysis?.fraudAlert
                        ? "Risque fraude"
                        : proof.aiAnalysis?.isValid
                          ? "IA favorable"
                          : "À examiner"}
                    </span>
                    {hasVideo && (
                      <Film
                        size={13}
                        className="text-gray-400"
                        aria-label="Vidéo jointe"
                      />
                    )}
                  </span>
                </span>
                <span className="shrink-0 text-[10px] text-gray-400">
                  {new Date(proof.submittedAt).toLocaleDateString("fr-FR", {
                    day: "2-digit",
                    month: "short",
                  })}
                </span>
              </button>
            );
          })}
          {proofs.length === 0 && (
            <p className="px-4 py-10 text-center text-sm text-gray-400">
              Aucune preuve ne correspond à ce filtre.
            </p>
          )}
        </div>
      </aside>

      {selectedProof ? (
        <article className="flex min-w-0 flex-col gap-3 rounded-xl border border-gray-200 bg-white p-3 shadow-sm sm:gap-4 sm:p-5">
          <header className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="truncate text-xl font-bold text-gray-950 sm:text-2xl">
                Révision manuelle
              </h2>
              <p className="mt-1 text-sm text-gray-500">
                {selectedProof.userName || "Ambassadeur"} ·{" "}
                {selectedProof.campaignName}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              <span
                className={`rounded-md px-2.5 py-1.5 font-semibold ${selectedProof.status === "pending" ? "bg-amber-50 text-amber-700" : selectedProof.status === "validated" ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}
              >
                {selectedProof.status === "pending"
                  ? "En attente"
                  : selectedProof.status === "validated"
                    ? "Validée"
                    : "Rejetée"}
              </span>
              <span className="rounded-md bg-gray-100 px-2.5 py-1.5 text-gray-600">
                {new Date(selectedProof.submittedAt).toLocaleDateString(
                  "fr-FR",
                  { day: "2-digit", month: "short", year: "numeric" },
                )}
              </span>
            </div>
          </header>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <button
              type="button"
              onClick={() =>
                onPreview({ url: selectedProof.downloadURL, type: "image" })
              }
              className="group relative aspect-video overflow-hidden rounded-lg border border-gray-200 bg-gray-100"
              aria-label="Agrandir la preuve image"
            >
              <img
                src={selectedProof.downloadURL}
                alt="Preuve soumise"
                className="h-full w-full object-contain transition-transform group-hover:scale-[1.02]"
              />
              <span className="absolute bottom-2 left-2 rounded bg-black/65 px-2 py-1 text-xs font-medium text-white">
                Capture de preuve
              </span>
              <span className="absolute right-2 top-2 rounded bg-white/90 p-2 text-gray-700">
                <Eye size={16} />
              </span>
            </button>
            {selectedProof.videoUrl || (selectedProof as any).video_url ? (
              <button
                type="button"
                onClick={() =>
                  onPreview({
                    url: (selectedProof.videoUrl ||
                      (selectedProof as any).video_url)!,
                    type: "video",
                  })
                }
                className="group relative flex aspect-video items-center justify-center overflow-hidden rounded-lg bg-gray-950 text-white"
                aria-label="Lire la vidéo soumise"
              >
                <Film
                  size={30}
                  className="absolute left-4 top-4 text-white/50"
                />
                <span className="flex h-16 w-16 items-center justify-center rounded-full bg-violet-600 shadow-lg transition-transform group-hover:scale-110">
                  <Play size={25} fill="currentColor" />
                </span>
                <span className="absolute bottom-3 left-4 text-xs font-semibold text-white/80">
                  Vidéo soumise · Lire
                </span>
              </button>
            ) : (
              <div className="flex aspect-video items-center justify-center rounded-lg border border-dashed border-gray-300 bg-gray-50 text-sm text-gray-400">
                Aucune vidéo jointe
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 2xl:grid-cols-4">
            {metrics.map(({ label, value, score, color, icon: Icon }) => {
              const progress = Math.min(100, Math.max(0, Number(score) || 0));
              return (
                <div
                  key={label}
                  className="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-gray-200 p-3 sm:p-4"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-gray-500">
                      {label}
                    </p>
                    <p className="mt-1 truncate text-lg font-bold tabular-nums text-gray-950 sm:text-xl">
                      {value}
                    </p>
                    <p className="text-xs text-gray-500">
                      {label === "Vues détectées"
                        ? "Vues"
                        : "Authenticité / score"}
                    </p>
                  </div>
                  <div
                    className="relative grid h-12 w-12 shrink-0 place-items-center rounded-full"
                    style={{
                      background: `conic-gradient(${color} ${progress}%, #e8e9ef ${progress}%)`,
                    }}
                  >
                    <span className="grid h-9 w-9 place-items-center rounded-full bg-white text-[11px] font-semibold tabular-nums text-gray-700">
                      {score == null ? (
                        <Icon size={16} style={{ color }} />
                      ) : (
                        `${progress}%`
                      )}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <section
            className={`min-h-24 rounded-lg border p-4 ${selectedProof.aiAnalysis?.fraudAlert ? "border-red-200 bg-red-50/60" : "border-gray-200 bg-white"}`}
          >
            <div className="mb-2 flex items-center gap-2">
              <Shield
                size={16}
                className={
                  selectedProof.aiAnalysis?.fraudAlert
                    ? "text-red-600"
                    : "text-[#128686]"
                }
              />
              <h3 className="text-sm font-bold text-gray-900">
                Analyse et justification IA
              </h3>
              {selectedProof.aiAnalysis?.fraudAlert && (
                <span className="rounded bg-red-100 px-2 py-0.5 text-[10px] font-bold uppercase text-red-700">
                  Risque de fraude
                </span>
              )}
            </div>
            <p className="text-sm leading-relaxed text-gray-700">
              {selectedProof.aiAnalysis?.reason ||
                "Aucune justification IA n’est disponible pour cette preuve. Vérifiez les médias et les informations avant de prendre une décision."}
            </p>
            {selectedProof.aiAnalysis?.fraudEvidenceDetails?.length ? (
              <ul className="mt-2 list-inside list-disc space-y-1 text-xs text-red-700">
                {selectedProof.aiAnalysis.fraudEvidenceDetails.map(
                  (detail, index) => (
                    <li key={`${detail}-${index}`}>{detail}</li>
                  ),
                )}
              </ul>
            ) : null}
          </section>

          <button
            type="button"
            onClick={() => onReanalyze(selectedProof)}
            disabled={Boolean(reanalyzingProofId)}
            className="flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[#128686] px-4 py-2.5 text-sm font-bold text-[#0e6b6b] transition-colors hover:bg-[#f0fafa] disabled:cursor-wait disabled:opacity-60"
          >
            {isReanalyzing ? (
              <Loader2 size={17} className="animate-spin" />
            ) : (
              <RefreshCcw size={16} />
            )}
            {isReanalyzing
              ? "Nouvelle analyse en cours…"
              : reanalyzingProofId
                ? "Une réanalyse est en cours…"
                : "Réanalyser avec l’IA"}
          </button>

          {selectedProof.status === "pending" ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => onApprove(selectedProof)}
                className="flex min-h-12 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-emerald-700"
              >
                <Check size={18} /> Approuver manuellement
              </button>
              <button
                type="button"
                onClick={() => onReject(selectedProof)}
                className="flex min-h-12 items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-red-700"
              >
                <X size={18} /> Rejeter la preuve
              </button>
            </div>
          ) : (
            <p className="rounded-lg bg-gray-50 px-4 py-3 text-center text-sm font-medium text-gray-500">
              Cette preuve a déjà été traitée.
              {selectedProof.status === "rejected" &&
              selectedProof.rejectionReason
                ? ` Motif : ${selectedProof.rejectionReason}`
                : ""}
            </p>
          )}
        </article>
      ) : (
        <div className="grid min-h-[520px] place-items-center rounded-xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500">
          Sélectionnez une preuve dans la liste pour examiner ses médias et son
          analyse.
        </div>
      )}
    </section>
  );
};

interface AdminPanelProps {
  proofs: (Proof & { campaignTitle: string; userName: string })[];
  setProofs: React.Dispatch<
    React.SetStateAction<
      (Proof & { campaignTitle: string; userName: string })[]
    >
  >;
  addNotification: (
    notif: Omit<Notification, "id" | "createdAt" | "read">,
  ) => void;
  activeTab?: string;
}

interface UserAbuseStatus {
  user_id: string;
  rejected_submissions: number;
  rejected_campaigns: number;
  is_suspended: boolean;
  suspension_reason: string | null;
  suspension_until: string | null;
  last_violation: string | null;
}

const AdminPanel: React.FC<AdminPanelProps> = ({
  proofs: propProofs,
  setProofs,
  addNotification,
  activeTab,
}) => {
  const [view, setView] = useState<
    | "overview"
    | "validation"
    | "users"
    | "organizations"
    | "creators"
    | "payouts"
    | "team"
    | "campaigns"
    | "withdrawals"
    | "campaignPayments"
    | "gomboChecker"
    | "pushBroadcast"
    | "promotions"
  >("overview");
  const [previewMedia, setPreviewMedia] = useState<{
    url: string;
    type: "image" | "video";
  } | null>(null);

  // State Envoi Push OneSignal
  const [pushTitle, setPushTitle] = useState("");
  const [pushMessage, setPushMessage] = useState("");
  const [pushUrl, setPushUrl] = useState("/app/marketplace");
  const [pushSegment, setPushSegment] = useState<
    "Total Subscriptions" | "Ambassadors"
  >("Total Subscriptions");
  const [isSendingPush, setIsSendingPush] = useState(false);

  const { loading: loadingUser } = useUserData();

  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [editingCampaign, setEditingCampaign] = useState<Campaign | null>(null);
  const [statsCampaign, setStatsCampaign] = useState<Campaign | null>(null);
  const [deletingCampaign, setDeletingCampaign] = useState<Campaign | null>(
    null,
  );
  const { userData: currentAdminData, isStaff } = useUserData();

  const isSuperAdmin = currentAdminData?.role === UserRole.ADMIN;

  const [allProofs, setAllProofs] = useState<Proof[]>([]);
  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [abuseStatusByUserId, setAbuseStatusByUserId] = useState<
    Map<string, UserAbuseStatus>
  >(() => new Map());
  const [reactivatingUserIds, setReactivatingUserIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [allPayouts, setAllPayouts] = useState<Withdrawal[]>([]);
  const [allCampaigns, setAllCampaigns] = useState<Campaign[]>([]);
  const [campaignShareEvents, setCampaignShareEvents] = useState<any[]>([]);
  const [campaignClickEvents, setCampaignClickEvents] = useState<any[]>([]);

  const userById = useMemo(
    () => new Map(allUsers.map((u) => [u.id, u])),
    [allUsers],
  );

  // States pour les codes promo
  const [promoAmbassadors, setPromoAmbassadors] = useState<any[]>([]);
  const [promoConversionRequests, setPromoConversionRequests] = useState<any[]>([]);
  const [selectedPromoUserId, setSelectedPromoUserId] = useState("");
  const [promoCodeInput, setPromoCodeInput] = useState("");
  const [isSavingPromoCode, setIsSavingPromoCode] = useState(false);
  const [promoSearchTerm, setPromoSearchTerm] = useState("");

  const [searchTerm, setSearchTerm] = useState("");
  const [userRegistrationStart, setUserRegistrationStart] = useState("");
  const [userRegistrationEnd, setUserRegistrationEnd] = useState("");
  const [userMinBalance, setUserMinBalance] = useState("");
  const [userMaxBalance, setUserMaxBalance] = useState("");
  const [adminFeedback, setAdminFeedback] = useState<{
    message: string;
    type: "success" | "error" | "info";
  } | null>(null);
  const [confirmModal, setConfirmModal] = useState<null | {
    title: string;
    message: string;
    variant?: "success" | "warning" | "danger" | "info";
    confirmLabel?: string;
    cancelLabel?: string;
  }>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const confirmActionRef = React.useRef<null | (() => Promise<void> | void)>(
    null,
  );

  const [showAddMemberModal, setShowAddMemberModal] = useState(false);
  const [newMemberEmail, setNewMemberEmail] = useState("");
  const [isAddingMember, setIsAddingMember] = useState(false);

  const [userPage, setUserPage] = useState(1);
  const [campaignPage, setCampaignPage] = useState(1);
  const [teamPage, setTeamPage] = useState(1);
  const [payoutPage, setPayoutPage] = useState(1);
  const [withdrawalPage, setWithdrawalPage] = useState(1);
  const [campaignPaymentPage, setCampaignPaymentPage] = useState(1);

  const [validatingProof, setValidatingProof] = useState<Proof | null>(null);
  const [selectedProofId, setSelectedProofId] = useState<string | null>(null);
  const [viewsInput, setViewsInput] = useState<string>("");
  const [isValidating, setIsValidating] = useState(false);
  const [reanalyzingProofId, setReanalyzingProofId] = useState<string | null>(
    null,
  );
  const [rejectingProof, setRejectingProof] = useState<Proof | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const [isRejecting, setIsRejecting] = useState(false);
  const [processingWithdrawals, setProcessingWithdrawals] = useState<
    Set<string>
  >(new Set());
  const [wasBudgetLimited, setWasBudgetLimited] = useState(false);
  const [syncingCampaigns, setSyncingCampaigns] = useState<Set<string>>(
    new Set(),
  );
  const [gomboRefInput, setGomboRefInput] = useState("");
  const [gomboCheckResult, setGomboCheckResult] = useState<any>(null);
  const [isCheckingGombo, setIsCheckingGombo] = useState(false);
  const [menuPosition, setMenuPosition] = useState<{
    top: number;
    right: number;
  } | null>(null);

  // --- Campaign Filters ---
  const [campaignSearch, setCampaignSearch] = useState("");
  const [campaignStatusFilter, setCampaignStatusFilter] = useState<
    "all" | "active" | "paused" | "pending" | "completed" | "rejected"
  >("all");
  const [campaignCategoryFilter, setCampaignCategoryFilter] = useState("all");
  const [campaignBudgetMin, setCampaignBudgetMin] = useState("");
  const [campaignBudgetMax, setCampaignBudgetMax] = useState("");

  // --- Financial & Operational Filters ---
  const [withdrawalSearch, setWithdrawalSearch] = useState("");
  const [withdrawalStatusFilter, setWithdrawalStatusFilter] = useState<
    "all" | "pending" | "completed" | "failed"
  >("pending");
  const [operatorFilter, setOperatorFilter] = useState<"all" | "yas" | "moov">(
    "all",
  );

  // --- Proof Validation Filters ---
  const [proofStatusFilter, setProofStatusFilter] =
    useState<ProofStatusFilter>("pending");
  const [suggestedActionFilter, setSuggestedActionFilter] = useState<
    "all" | "approve" | "reject" | "manual_review"
  >("all");

  // --- Real-time Listeners ---
  const fetchAllUsers = async () => {
    const { data, error } = await supabase
      .from("users")
      .select("*")
      .order("name", { ascending: true });
    if (error) {
      console.warn("Permission Users denied", error);
    } else if (data) {
      setAllUsers(data);
    }
  };

  const fetchAbuseStatuses = async () => {
    const { data, error } = await supabase
      .from("user_abuse_tracking")
      .select(
        "user_id, rejected_submissions, rejected_campaigns, is_suspended, suspension_reason, suspension_until, last_violation",
      );
    if (error) {
      console.warn("Permission abuse tracking denied", error);
      return;
    }
    setAbuseStatusByUserId(
      new Map((data || []).map((status) => [status.user_id, status])),
    );
  };

  const fetchAllProofs = async () => {
    const { data, error } = await supabase
      .from("proofs")
      .select("*")
      .order("submittedAt", { ascending: false });
    if (error) {
      console.warn("Permission Proofs denied", error);
    } else if (data) {
      const now = new Date();
      const cutoff = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

      // Separate valid and expired
      const valid = data.filter((p) => {
        const d = toJsDate(p.submittedAt);
        return d && d >= cutoff;
      });

      const expired = data.filter((p) => {
        const d = toJsDate(p.submittedAt);
        return d && d < cutoff;
      });

      // Auto cleanup expired
      expired.forEach(async (proof) => {
        try {
          if (proof.storagePath) {
            await supabase.storage
              .from("proofs")
              .remove([proof.storagePath])
              .catch(() => {});
          }
          await supabase.from("proofs").delete().eq("id", proof.id);
        } catch (err) {
          console.error("Cleanup error:", err);
        }
      });

      setAllProofs(valid);
    }
  };

  const fetchAllCampaigns = async () => {
    const { data, error } = await supabase
      .from("campaigns")
      .select("*")
      .order("createdAt", { ascending: false });
    if (error) {
      console.warn("Permission Campaigns denied", error);
    } else if (data) {
      // Détection des campagnes actives dont le budget est totalement épuisé
      const exhausted = data.filter(
        (c) => c.status === "active" && (c.remainingBudget ?? 0) <= 0,
      );

      if (exhausted.length > 0) {
        const exhaustedIds = exhausted.map((c) => c.id);
        void supabase
          .from("campaigns")
          .update({ status: "completed", updatedAt: new Date().toISOString() })
          .in("id", exhaustedIds)
          .then(({ error: updateErr }) => {
            if (updateErr) console.warn("Failed to auto-complete exhausted campaigns", updateErr);
          });

        const updatedData = data.map((c) =>
          exhaustedIds.includes(c.id) ? { ...c, status: "completed" as const } : c,
        );
        setAllCampaigns(updatedData);
      } else {
        setAllCampaigns(data);
      }
    }
  };

  const fetchAllPayouts = async () => {
    const { data, error } = await supabase
      .from("withdrawals")
      .select("*")
      .order("createdAt", { ascending: false });
    if (error) {
      console.warn("Permission Payouts denied", error);
    } else if (data) {
      setAllPayouts(data);
    }
  };

  const fetchCampaignShareEvents = async () => {
    const { data, error } = await supabase
      .from("campaign_share_events")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) {
      console.warn("Permission campaign_share_events denied", error);
      setCampaignShareEvents([]);
    } else if (data) {
      const normalized = (data || []).map((event: any) => ({
        ...event,
        campaignId:
          event.campaign_id ?? event.campaignId ?? event.campaign ?? null,
        createdAt:
          event.created_at ?? event.createdAt ?? event.timestamp ?? null,
        platform:
          event.platform ?? event.platforms ?? event.platformName ?? "unknown",
      }));
      setCampaignShareEvents(normalized);
    }
  };

  const fetchCampaignClickEvents = async () => {
    const { data, error } = await supabase
      .from("campaign_clicks")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) {
      console.warn("Permission campaign_clicks denied", error);
      setCampaignClickEvents([]);
    } else if (data) {
      const normalized = (data || []).map((event: any) => ({
        ...event,
        campaignId:
          event.campaign_id ?? event.campaignId ?? event.campaign ?? null,
        createdAt:
          event.created_at ?? event.createdAt ?? event.timestamp ?? null,
        platform: event.platform ?? event.platformName ?? "unknown",
      }));
      setCampaignClickEvents(normalized);
    }
  };

  useEffect(() => {
    if (!isStaff) return;

    fetchAllUsers();
    fetchAbuseStatuses();
    fetchAllProofs();
    fetchAllCampaigns();
    fetchAllPayouts();
    fetchCampaignShareEvents();
    fetchCampaignClickEvents();

    // Subscribe to realtime updates
    const channel = supabase
      .channel("public:admin")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "users" },
        () => {
          fetchAllUsers();
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "user_abuse_tracking" },
        () => {
          fetchAbuseStatuses();
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "proofs" },
        () => {
          fetchAllProofs();
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "campaigns" },
        () => {
          fetchAllCampaigns();
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "withdrawals" },
        () => {
          fetchAllPayouts();
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "campaign_share_events" },
        () => {
          fetchCampaignShareEvents();
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "campaign_clicks" },
        () => {
          fetchCampaignClickEvents();
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [isStaff]);

  const fetchPromotionalData = async () => {
    const [ambassadors, requests] = await Promise.all([
      supabase
        .from("promo_ambassadors")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase
        .from("promo_conversion_requests")
        .select("*")
        .order("created_at", { ascending: false }),
    ]);
    if (ambassadors.error)
      console.error("Chargement des codes promo impossible:", ambassadors.error);
    if (requests.error)
      console.error("Chargement des conversions impossible:", requests.error);
    setPromoAmbassadors(ambassadors.data || []);
    setPromoConversionRequests(requests.data || []);
  };

  useEffect(() => {
    if (view !== "promotions" || !isSuperAdmin) return;
    void fetchPromotionalData();
  }, [view, isSuperAdmin]);

  // Sync with Sidebar Tabs
  useEffect(() => {
    if (!activeTab) return;
    if (activeTab === "admin-dashboard") setView("overview");
    else if (activeTab === "admin-validation") setView("validation");
    else if (activeTab === "admin-campaigns") setView("campaigns");
    else if (activeTab === "admin-users" && isSuperAdmin) setView("users");
    else if (activeTab === "admin-organizations" && isSuperAdmin) setView("organizations");
    else if (activeTab === "admin-creators" && isSuperAdmin) setView("creators");
    else if (activeTab === "admin-promotions" && isSuperAdmin) setView("promotions");
    else if (activeTab === "admin-payouts" && isSuperAdmin) setView("payouts");
    else if (activeTab === "admin-team" && isSuperAdmin) setView("team");
    else if (activeTab === "admin-withdrawals") setView("withdrawals");
    else if (activeTab === "admin-campaign-payments" && isSuperAdmin)
      setView("campaignPayments");
    else if (activeTab === "admin-gombo-status" && isSuperAdmin)
      setView("gomboChecker");
    else if (activeTab === "admin-push-broadcast" && isSuperAdmin)
      setView("pushBroadcast");
    else if (activeTab.startsWith("admin-") && !isSuperAdmin)
      setView("overview");
  }, [activeTab, isSuperAdmin]);

  const showFeedback = (
    message: string,
    type: "success" | "error" | "info" = "success",
  ) => {
    setAdminFeedback({ message, type });
    setTimeout(() => setAdminFeedback(null), 3000);
  };

  const closeConfirmModal = (force = false) => {
    if (confirmBusy && !force) return;
    setConfirmModal(null);
    confirmActionRef.current = null;
    setConfirmBusy(false);
  };

  const openConfirmModal = (
    config: NonNullable<typeof confirmModal>,
    action: () => Promise<void> | void,
  ) => {
    confirmActionRef.current = action;
    setConfirmBusy(false);
    setConfirmModal(config);
  };

  const runConfirmAction = async () => {
    const action = confirmActionRef.current;
    if (!action) return;
    setConfirmBusy(true);
    try {
      await action();
      closeConfirmModal(true);
    } catch (e: any) {
      console.error(e);
      showFeedback(`Erreur: ${e?.message || "Inconnue"}`, "error");
      setConfirmBusy(false);
    }
  };

  useEffect(() => {
    if (!confirmModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeConfirmModal();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirmModal, confirmBusy]);

  const normalizePayoutStatus = (
    raw: any,
  ): "pending" | "completed" | "failed" => {
    const s = String(raw ?? "pending")
      .trim()
      .toLowerCase();
    if (
      [
        "completed",
        "complete",
        "success",
        "succeeded",
        "paid",
        "valide",
        "validé",
        "validee",
        "validee",
        "done",
      ].includes(s)
    )
      return "completed";
    if (
      [
        "failed",
        "fail",
        "error",
        "rejected",
        "refused",
        "annule",
        "annulé",
        "cancelled",
        "canceled",
        "ko",
      ].includes(s)
    )
      return "failed";
    return "pending";
  };

  const toJsDate = (value: any): Date | null => {
    if (!value) return null;
    try {
      if (typeof value?.toDate === "function") return value.toDate();
      const d = new Date(value);
      if (Number.isNaN(d.getTime())) return null;
      return d;
    } catch {
      return null;
    }
  };

  const formatDate = (value: any) => {
    if (!value) return "-";
    try {
      // Firestore Timestamp support (has toDate())
      if (typeof value?.toDate === "function")
        return value.toDate().toLocaleDateString();
      return new Date(value).toLocaleDateString();
    } catch {
      return "-";
    }
  };

  const handleAddStaffMember = async () => {
    if (!newMemberEmail.trim()) return;
    setIsAddingMember(true);
    try {
      const userToPromote = allUsers.find(
        (u) => u.email?.toLowerCase() === newMemberEmail.toLowerCase(),
      );
      if (!userToPromote) {
        showFeedback("Utilisateur non trouvé avec cet email.", "error");
        setIsAddingMember(false);
        return;
      }
      await supabase
        .from("users")
        .update({ role: UserRole.MODERATOR })
        .eq("id", userToPromote.id);
      showFeedback(`${userToPromote.name} a été promu Modérateur !`);
      setNewMemberEmail("");
      setShowAddMemberModal(false);
    } catch (e) {
      showFeedback("Erreur lors de l'ajout.", "error");
    } finally {
      setIsAddingMember(false);
    }
  };

  const handleAssignPromoCode = async () => {
    if (!isSuperAdmin || !selectedPromoUserId || !promoCodeInput.trim()) return;
    setIsSavingPromoCode(true);
    const { error } = await supabase.rpc("assign_promotional_code", {
      p_user_id: selectedPromoUserId,
      promo_code: promoCodeInput.trim().toUpperCase(),
    });
    setIsSavingPromoCode(false);
    if (error) {
      showFeedback(
        error.message.includes("duplicate key") || error.message.includes("unique")
          ? "Ce code est déjà utilisé par un autre ambassadeur."
          : `Impossible d’attribuer ce code promo : ${error.message}`,
        "error",
      );
      return;
    }
    showFeedback("Code promo attribué avec succès !");
    setPromoCodeInput("");
    setSelectedPromoUserId("");
    fetchAllUsers();
    void fetchPromotionalData();
  };

  const handleReviewPromoConversion = async (
    requestId: string,
    decision: "approved" | "rejected",
  ) => {
    if (!isSuperAdmin) return;
    const { error } = await supabase.rpc("review_promotional_conversion", {
      p_request_id: requestId,
      p_decision: decision,
    });
    if (error) {
      showFeedback(
        `Impossible de traiter cette demande : ${error.message}`,
        "error",
      );
      return;
    }
    showFeedback(
      decision === "approved"
        ? "Conversion validée et créditée avec succès."
        : "Conversion refusée; les points ont été restitués.",
    );
    void fetchPromotionalData();
    fetchAllUsers();
  };

  const handleDemoteMember = async (userId: string) => {
    const sessionRes = await supabase.auth.getSession();
    const currentUserId = sessionRes.data.session?.user.id;
    if (!isSuperAdmin || userId === currentUserId) return;

    const member = allUsers.find((u) => u.id === userId);
    openConfirmModal(
      {
        variant: "warning",
        title: "Retirer les droits d'administration ?",
        message: `Confirmez la rétrogradation${member?.name ? ` de ${member.name}` : ""} en Ambassadeur.`,
        confirmLabel: "Rétrograder",
        cancelLabel: "Annuler",
      },
      async () => {
        try {
          await supabase
            .from("users")
            .update({ role: UserRole.AMBASSADOR })
            .eq("id", userId);
          showFeedback("Membre rétrogradé en Ambassadeur.");
        } catch (e) {
          showFeedback("Erreur lors de la rétrogradation.", "error");
        }
      },
    );
  };

  const handleResetPassword = async (email: string) => {
    if (!email) return;
    try {
      await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/?mode=resetPassword`,
      });
      showFeedback(`Email de réinitialisation envoyé à ${email}`, "success");
    } catch (e) {
      showFeedback("Erreur lors de l'envoi de l'email.", "error");
    }
  };

  const handleRoleChange = async (userId: string, newRole: UserRole) => {
    if (!isSuperAdmin) return;
    try {
      await supabase.from("users").update({ role: newRole }).eq("id", userId);
      showFeedback(`Rôle de l'utilisateur mis à jour.`);
    } catch (e) {
      showFeedback("Erreur de mise à jour.", "error");
    }
  };

  const handleToggleUserBlock = async (
    userId: string,
    currentStatus: string,
  ) => {
    if (!isSuperAdmin || !["active", "blocked"].includes(currentStatus)) return;
    const newStatus = currentStatus === "active" ? "blocked" : "active";
    try {
      await supabase
        .from("users")
        .update({ status: newStatus })
        .eq("id", userId);
      showFeedback(
        newStatus === "active" ? "Utilisateur débloqué" : "Utilisateur bloqué",
        "info",
      );
    } catch (e) {
      showFeedback("Erreur", "error");
    }
  };

  const handleReactivateSuspendedUser = (user: User) => {
    if (!isSuperAdmin) return;
    const abuseStatus = abuseStatusByUserId.get(user.id);
    if (!abuseStatus?.is_suspended) return;

    openConfirmModal(
      {
        variant: "success",
        title: "Réactiver ce compte ?",
        message: `La suspension de ${user.name || user.email || "cet utilisateur"} sera levée. Les compteurs de violations seront conservés.`,
        confirmLabel: "Réactiver",
        cancelLabel: "Annuler",
      },
      async () => {
        setReactivatingUserIds((current) => new Set(current).add(user.id));
        try {
          const { error } = await supabase.rpc(
            "admin_reactivate_suspended_user",
            { target_user_id: user.id },
          );
          if (error) throw error;
          await Promise.all([fetchAllUsers(), fetchAbuseStatuses()]);
          showFeedback("Suspension levée et compte réactivé.", "success");
        } catch (error) {
          console.error(
            "Erreur lors de la réactivation du compte suspendu:",
            error,
          );
          showFeedback(
            error instanceof Error
              ? `Impossible de réactiver le compte : ${error.message}`
              : "Impossible de réactiver le compte.",
            "error",
          );
        } finally {
          setReactivatingUserIds((current) => {
            const next = new Set(current);
            next.delete(user.id);
            return next;
          });
        }
      },
    );
  };

  const openVerificationDocument = async (path: string) => {
    const { data, error } = await supabase.storage
      .from("identity-documents")
      .createSignedUrl(path, 300);
    if (error || !data?.signedUrl) {
      showFeedback("Impossible d’ouvrir le document.", "error");
      return;
    }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  };

  const handleVerificationDecision = async (
    user: User,
    decision: "active" | "rejected",
  ) => {
    if (!isSuperAdmin || !user.verification_document_path) return;
    const reason =
      decision === "rejected"
        ? window.prompt("Motif du refus (facultatif) :") || null
        : null;
    const { error } = await supabase
      .from("users")
      .update({
        status: decision,
        verification_reviewed_at: new Date().toISOString(),
        verification_reviewed_by: currentAdminData?.id,
        verification_rejection_reason: reason,
      })
      .eq("id", user.id)
      .eq("status", "pending_verification");
    if (error) {
      showFeedback("Erreur lors de la validation.", "error");
      return;
    }
    await supabase.storage
      .from("identity-documents")
      .remove([user.verification_document_path]);
    showFeedback(
      decision === "active"
        ? "Compte vérifié et activé."
        : "Vérification refusée.",
      "success",
    );
    fetchAllUsers();
  };

  const handleDeleteUser = (user: User) => {
    if (!isSuperAdmin) return;
    openConfirmModal(
      {
        variant: "danger",
        title: "Supprimer définitivement l'utilisateur ?",
        message: `Voulez-vous vraiment supprimer ${user.name || "cet utilisateur"} (${user.email || "Pas d'email"}) ? Toutes ses données (solde, preuves, historique) seront perdues. Cette action est irréversible.`,
        confirmLabel: "Supprimer",
        cancelLabel: "Annuler",
      },
      async () => {
        try {
          await supabase.from("users").delete().eq("id", user.id);
          showFeedback("Utilisateur supprimé avec succès.", "success");
        } catch (e: any) {
          console.error(e);
          showFeedback(
            `Erreur lors de la suppression : ${e?.message || "Inconnue"}`,
            "error",
          );
        }
      },
    );
  };

  const deleteProof = async (proof: Proof) => {
    try {
      const { error: storageError } = await supabase.storage
        .from("proofs")
        .remove([proof.storagePath]);

      if (storageError) {
        console.warn("Impossible de supprimer le fichier :", storageError);
      }

      const { error: dbError } = await supabase
        .from("proofs")
        .delete()
        .eq("id", proof.id);

      if (dbError) throw dbError;

      return true;
    } catch (error) {
      console.error(error);
      return false;
    }
  };

  const handleReanalyzeProof = async (proof: Proof) => {
    if (reanalyzingProofId) return;
    setReanalyzingProofId(proof.id);
    try {
      const videoUrl = proof.videoUrl || (proof as any).video_url;
      const videoSource = proof.videoStoragePath || videoUrl;
      const videoFrameUrls = videoSource
        ? await extractAndUploadFrames(
            supabase,
            videoSource,
            `${proof.userId}/${proof.id}`,
          )
        : [];

      await validateProofWithAI(
        proof.downloadURL,
        proof.id,
        videoUrl,
        videoFrameUrls,
        3,
        { reanalyze: true, throwOnError: true },
      );
      await fetchAllProofs();
      showFeedback("La preuve a été réanalysée avec succès.", "success");
    } catch (error) {
      console.error("Erreur lors de la réanalyse de la preuve :", error);
      showFeedback(
        error instanceof Error
          ? `Échec de la réanalyse : ${error.message}`
          : "Impossible de réanalyser cette preuve. Réessayez.",
        "error",
      );
    } finally {
      setReanalyzingProofId(null);
    }
  };

  const handleConfirmValidation = async () => {
    if (!validatingProof || !viewsInput) return;
    setIsValidating(true);
    try {
      const views = parseInt(viewsInput);
      const campaign = allCampaigns.find(
        (c) => c.id === validatingProof.campaignId,
      );

      if (!campaign) {
        showFeedback("Campagne introuvable", "error");
        return;
      }

      const cpv = campaign.cpv ?? 5;
      const earnings = views * cpv;
      const remainingBudget = campaign.remainingBudget ?? 0;
      const viewsCurrent = campaign.viewsCurrent ?? 0;

      // Vérification du budget restant
      if (earnings > remainingBudget) {
        const maxViews = Math.floor(remainingBudget / cpv);
        showFeedback(
          `Budget insuffisant. Il reste ${remainingBudget.toLocaleString()} FCFA, soit ${maxViews.toLocaleString()} vues maximum.`,
          "error",
        );
        setWasBudgetLimited(true);
        return;
      }

      // Update proof
      const { error: proofErr } = await supabase
        .from("proofs")
        .update({
          status: "validated",
          viewsCount: views,
        })
        .eq("id", validatingProof.id)
        .eq("userId", validatingProof.userId);

      if (proofErr)
        console.error("Erreur de mise à jour de la preuve:", proofErr);

      // Get user profile to calculate increments and retrieve email
      const { data: userProfile, error: fetchErr } = await supabase
        .from("users")
        .select("balance, totalEarned, email")
        .eq("id", validatingProof.userId)
        .single();

      if (fetchErr) throw fetchErr;

      const currentBalance = userProfile?.balance ?? 0;
      const currentTotalEarned = userProfile?.totalEarned ?? 0;

      // Update user balances
      await supabase
        .from("users")
        .update({
          balance: currentBalance + earnings,
          totalEarned: currentTotalEarned + earnings,
        })
        .eq("id", validatingProof.userId);

      const newRemainingBudget = remainingBudget - earnings;
      const isBudgetExhausted = newRemainingBudget <= 0;

      await supabase
        .from("campaigns")
        .update({
          remainingBudget: newRemainingBudget,
          viewsCurrent: viewsCurrent + views,
          ...(isBudgetExhausted ? { status: "completed", updatedAt: new Date().toISOString() } : {}),
        })
        .eq("id", campaign.id);

      setAllCampaigns((prev) =>
        prev.map((c) =>
          c.id === campaign.id
            ? {
                ...c,
                remainingBudget: newRemainingBudget,
                viewsCurrent: viewsCurrent + views,
                ...(isBudgetExhausted ? { status: "completed" as const } : {}),
              }
            : c,
        ),
      );

      // Notification personnalisée si le budget était limité
      const notificationMessage = wasBudgetLimited
        ? `Votre preuve a été validée, mais le budget restant de la campagne ne permettait pas de rémunérer la totalité de vos vues. +${earnings.toLocaleString()} FCFA ajoutés.`
        : `Votre preuve a été validée. +${earnings.toLocaleString()} FCFA ajoutés à votre solde.`;

      await supabase.from("notifications").insert({
        userId: validatingProof.userId,
        title: wasBudgetLimited ? "Rémunération plafonnée" : "Preuve validée !",
        message: notificationMessage,
        type: "payout",
        read: false,
        createdAt: new Date().toISOString(),
      });

      void sendPushNotification({
        title: wasBudgetLimited ? "Rémunération ajustée" : "Preuve validée",
        message: notificationMessage,
        url: "/app/wallet",
        targetUserIds: [validatingProof.userId],
      }).then(({ success, error }) => {
        if (!success) {
          console.error("Erreur d'envoi du push de validation:", error);
        }
      });

      showFeedback(
        `Preuve validée ! +${earnings.toLocaleString()} FCFA crédités.`,
      );
      setValidatingProof(null);
      // await deleteProof(validatingProof);
      setViewsInput("");
      setWasBudgetLimited(false);
    } catch (e) {
      showFeedback("Erreur lors de la validation", "error");
      console.error(e);
    } finally {
      setIsValidating(false);
    }
  };

  const handleRejectProof = async () => {
    if (!rejectingProof || !rejectionReason.trim()) return;
    setIsRejecting(true);
    try {
      const { error: proofErr } = await supabase
        .from("proofs")
        .update({
          status: "rejected",
          rejectionReason: rejectionReason.trim(),
        })
        .eq("id", rejectingProof.id)
        .eq("userId", rejectingProof.userId);

      if (proofErr)
        console.error("Erreur de mise à jour de la preuve:", proofErr);

      const rejectionNotificationMessage = `Votre preuve pour la campagne ${rejectingProof.campaignName} a été refusée. Motif : ${rejectionReason.trim()}`;

      await supabase.from("notifications").insert({
        userId: rejectingProof.userId,
        title: "Preuve refusée",
        message: rejectionNotificationMessage,
        type: "status",
        read: false,
        createdAt: new Date().toISOString(),
      });

      void sendPushNotification({
        title: "Preuve refusée",
        message: rejectionNotificationMessage,
        url: "/app/task-history",
        targetUserIds: [rejectingProof.userId],
      }).then(({ success, error }) => {
        if (!success) {
          console.error("Erreur d'envoi du push de refus:", error);
        }
      });

      // await deleteProof(rejectingProof);

      showFeedback("Preuve refusée avec succès", "info");
      setRejectingProof(null);
      setRejectionReason("");
    } catch (e) {
      showFeedback("Erreur lors du refus", "error");
      console.error(e);
    } finally {
      setIsRejecting(false);
    }
  };

  const stats = useMemo(
    () => ({
      totalInscrits: allUsers.length,
      pendingProofs: allProofs.filter((p) => p.status === "pending").length,
      totalDistribute: allPayouts.reduce(
        (acc, p) =>
          acc +
          (normalizePayoutStatus(p.status) === "completed" ? p.amount : 0),
        0,
      ),
      userDebt: allUsers.reduce((acc, u) => acc + (u.balance || 0), 0),
    }),
    [allUsers, allProofs, allPayouts],
  );

  const financialStats = useMemo(() => {
    const totalRevenue = allCampaigns.reduce(
      (acc, c) => acc + (c.totalBudget || 0),
      0,
    );
    const totalPayouts = stats.totalDistribute;
    const totalDebt = stats.userDebt;
    const netProfit = totalRevenue - totalPayouts - totalDebt;
    return { totalRevenue, totalPayouts, totalDebt, netProfit };
  }, [allCampaigns, stats]);

  const campaignAnalytics = useMemo(() => {
    const campaignStats = allCampaigns.map((campaign) => {
      const shares = campaignShareEvents.filter(
        (event) => (event.campaignId ?? event.campaign_id) === campaign.id,
      ).length;
      const clicks = campaignClickEvents.filter(
        (event) => (event.campaignId ?? event.campaign_id) === campaign.id,
      ).length;
      const conversionRate = shares > 0 ? (clicks / shares) * 100 : 0;
      const platforms: Record<string, number> = {};

      campaignShareEvents
        .filter(
          (event) => (event.campaignId ?? event.campaign_id) === campaign.id,
        )
        .forEach((event) => {
          const platform = String(event.platform || "unknown").toLowerCase();
          platforms[platform] = (platforms[platform] || 0) + 1;
        });

      return {
        id: campaign.id,
        title: campaign.title,
        status: campaign.status,
        budget: campaign.totalBudget || 0,
        shares,
        clicks,
        conversionRate,
        engagementScore: shares + clicks * 2,
        platformBreakdown: Object.entries(platforms).map(([name, value]) => ({
          name,
          value,
        })),
        lastActivity:
          [
            ...campaignShareEvents.filter(
              (event) =>
                (event.campaignId ?? event.campaign_id) === campaign.id,
            ),
            ...campaignClickEvents.filter(
              (event) =>
                (event.campaignId ?? event.campaign_id) === campaign.id,
            ),
          ]
            .map((event) => toJsDate(event.createdAt ?? event.created_at))
            .filter((value): value is Date => value !== null)
            .sort((a, b) => b.getTime() - a.getTime())[0] || null,
      };
    });

    const sorted = [...campaignStats].sort(
      (a, b) => b.engagementScore - a.engagementScore,
    );
    const totalShares = sorted.reduce((acc, item) => acc + item.shares, 0);
    const totalClicks = sorted.reduce((acc, item) => acc + item.clicks, 0);
    const conversionRate =
      totalShares > 0 ? (totalClicks / totalShares) * 100 : 0;

    const platformTotals: Record<string, number> = {};
    campaignShareEvents.forEach((event) => {
      const platform = String(event.platform || "unknown").toLowerCase();
      platformTotals[platform] = (platformTotals[platform] || 0) + 1;
    });

    const platformChart = Object.entries(platformTotals)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);

    return {
      campaigns: sorted,
      totalShares,
      totalClicks,
      conversionRate,
      activeCampaigns: allCampaigns.filter((c) => c.status === "active").length,
      bestCampaign: sorted[0] || null,
      platformChart,
    };
  }, [allCampaigns, campaignShareEvents, campaignClickEvents]);

  const topEarners = useMemo(() => {
    return [...allUsers]
      .filter((u) => (u.totalEarned || 0) > 0)
      .sort((a, b) => (b.totalEarned || 0) - (a.totalEarned || 0))
      .slice(0, 10);
  }, [allUsers]);

  const filteredWithdrawals = useMemo(() => {
    return allPayouts.filter((p) => {
      const matchesSearch =
        (p.userName || "")
          .toLowerCase()
          .includes(withdrawalSearch.toLowerCase()) ||
        (p.phone || "").includes(withdrawalSearch);
      const matchesStatus =
        withdrawalStatusFilter === "all" ||
        normalizePayoutStatus(p.status) === withdrawalStatusFilter;
      const matchesOperator =
        operatorFilter === "all" || p.provider === operatorFilter;
      return matchesSearch && matchesStatus && matchesOperator;
    });
  }, [allPayouts, withdrawalSearch, withdrawalStatusFilter, operatorFilter]);

  const handleManualGomboCheck = async () => {
    if (!gomboRefInput.trim()) {
      showFeedback("Veuillez entrer une référence de transaction.", "error");
      return;
    }
    setIsCheckingGombo(true);
    setGomboCheckResult(null);
    try {
      const result = await gomboCheckTransactionStatus({
        transaction_reference: gomboRefInput.trim(),
      });
      setGomboCheckResult(result);
      showFeedback("Vérification terminée.");
    } catch (err: any) {
      console.error("Gombo Check Error:", err);
      showFeedback(
        "Erreur lors de la vérification : " + (err.message || "Inconnue"),
        "error",
      );
    } finally {
      setIsCheckingGombo(false);
    }
  };

  const proofStatusChart = useMemo(() => {
    const pending = allProofs.filter((p) => p.status === "pending").length;
    const validated = allProofs.filter((p) => p.status === "validated").length;
    const rejected = allProofs.filter((p) => p.status === "rejected").length;
    return [
      { name: "En attente", value: pending, color: "#f59e0b" },
      { name: "Validées", value: validated, color: "#128686" },
      { name: "Rejetées", value: rejected, color: "#ef4444" },
    ];
  }, [allProofs]);

  const payoutStatusChart = useMemo(() => {
    const counts = { pending: 0, completed: 0, failed: 0 };
    for (const p of allPayouts) counts[normalizePayoutStatus(p.status)]++;
    return [
      { name: "En attente", value: counts.pending, color: "#f59e0b" },
      { name: "Validés", value: counts.completed, color: "#128686" },
      { name: "Rejetés", value: counts.failed, color: "#ef4444" },
    ];
  }, [allPayouts]);

  const campaignStatusChart = useMemo(() => {
    const buckets: Record<string, number> = {};
    for (const c of allCampaigns) {
      const k = String(c.status ?? "pending");
      buckets[k] = (buckets[k] ?? 0) + 1;
    }
    const order = ["pending", "active", "paused", "completed", "rejected"];
    const colors: Record<string, string> = {
      pending: "#f59e0b",
      active: "#128686",
      paused: "#F65E06",
      completed: "#9ca3af",
      rejected: "#ef4444",
    };
    return [...order, ...Object.keys(buckets)]
      .filter((v, i, a) => a.indexOf(v) === i && buckets[v] !== undefined)
      .map((k) => ({
        name: k,
        value: buckets[k] ?? 0,
        color: colors[k] ?? "#94a3b8",
      }));
  }, [allCampaigns]);

  const payoutTrend14d = useMemo(() => {
    // Aggregate last 14 days by local date string (dd/mm/yyyy depends on locale)
    const map = new Map<
      string,
      { date: Date; requested: number; paid: number }
    >();
    const now = new Date();
    const cutoff = new Date(now);
    cutoff.setDate(now.getDate() - 13);
    cutoff.setHours(0, 0, 0, 0);

    for (const p of allPayouts) {
      const d = toJsDate(p.date);
      if (!d) continue;
      if (d < cutoff) continue;
      const key = d.toDateString();
      const row = map.get(key) ?? {
        date: new Date(d.getFullYear(), d.getMonth(), d.getDate()),
        requested: 0,
        paid: 0,
      };
      const status = normalizePayoutStatus(p.status);
      if (status === "completed") row.paid += p.amount || 0;
      else row.requested += p.amount || 0;
      map.set(key, row);
    }

    const rows = Array.from(map.values()).sort(
      (a, b) => a.date.getTime() - b.date.getTime(),
    );
    // Fill missing days for nicer chart
    const filled: { day: string; requested: number; paid: number }[] = [];
    for (let i = 0; i < 14; i++) {
      const d = new Date(cutoff);
      d.setDate(cutoff.getDate() + i);
      const key = d.toDateString();
      const row = map.get(key);
      const label = `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
      filled.push({
        day: label,
        requested: row?.requested ?? 0,
        paid: row?.paid ?? 0,
      });
    }
    return filled;
  }, [allPayouts]);

  const filteredUsers = useMemo(() => {
    const minimumBalance =
      userMinBalance === "" ? null : Number(userMinBalance);
    const maximumBalance =
      userMaxBalance === "" ? null : Number(userMaxBalance);
    const startDate = userRegistrationStart
      ? new Date(`${userRegistrationStart}T00:00:00`)
      : null;
    const endDate = userRegistrationEnd
      ? new Date(`${userRegistrationEnd}T23:59:59.999`)
      : null;

    return allUsers.filter((user) => {
      const matchesSearch =
        (user.name || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
        (user.email &&
          user.email.toLowerCase().includes(searchTerm.toLowerCase()));
      const balance = Number(user.balance || 0);
      const registrationDate = user.createdAt ? new Date(user.createdAt) : null;
      const hasValidRegistrationDate =
        registrationDate && !Number.isNaN(registrationDate.getTime());

      return (
        matchesSearch &&
        (minimumBalance === null || balance >= minimumBalance) &&
        (maximumBalance === null || balance <= maximumBalance) &&
        (!startDate ||
          (hasValidRegistrationDate && registrationDate >= startDate)) &&
        (!endDate || (hasValidRegistrationDate && registrationDate <= endDate))
      );
    });
  }, [
    allUsers,
    searchTerm,
    userRegistrationStart,
    userRegistrationEnd,
    userMinBalance,
    userMaxBalance,
  ]);

  useEffect(() => {
    setUserPage(1);
  }, [
    searchTerm,
    userRegistrationStart,
    userRegistrationEnd,
    userMinBalance,
    userMaxBalance,
  ]);

  useEffect(() => {
    setCampaignPage(1);
  }, [
    campaignSearch,
    campaignStatusFilter,
    campaignCategoryFilter,
    campaignBudgetMin,
    campaignBudgetMax,
  ]);

  const filteredProofs = useMemo(
    () =>
      allProofs
        .filter(
          (proof) =>
            proofStatusFilter === "all" || proof.status === proofStatusFilter,
        )
        .filter(
          (proof) =>
            suggestedActionFilter === "all" ||
            proof.aiAnalysis?.suggestedAction === suggestedActionFilter,
        ),
    [allProofs, proofStatusFilter, suggestedActionFilter],
  );
  const selectedProof =
    filteredProofs.find((proof) => proof.id === selectedProofId) ??
    filteredProofs[0] ??
    null;

  const teamMembers = useMemo(() => {
    return allUsers.filter(
      (u) => u.role === UserRole.ADMIN || u.role === UserRole.MODERATOR,
    );
  }, [allUsers]);

  const totalUserPages = Math.ceil(filteredUsers.length / ITEMS_PER_PAGE);
  const paginatedUsers = useMemo(() => {
    const start = (userPage - 1) * ITEMS_PER_PAGE;
    return filteredUsers.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredUsers, userPage]);

  // Pagination for Campaigns
  const campaignCategories = useMemo(() => {
    const cats = Array.from(
      new Set(allCampaigns.map((c) => c.category).filter(Boolean)),
    );
    return cats.sort();
  }, [allCampaigns]);

  const filteredCampaigns = useMemo(() => {
    const minBudget =
      campaignBudgetMin === "" ? null : Number(campaignBudgetMin);
    const maxBudget =
      campaignBudgetMax === "" ? null : Number(campaignBudgetMax);
    return allCampaigns
      .map((c) => {
        const isExhausted = c.status === "active" && (c.remainingBudget ?? 0) <= 0;
        return isExhausted ? { ...c, status: "completed" as const } : c;
      })
      .filter((c) => {
        const matchesSearch =
          (c.title || "").toLowerCase().includes(campaignSearch.toLowerCase()) ||
          (c.category || "").toLowerCase().includes(campaignSearch.toLowerCase());
        const matchesStatus =
          campaignStatusFilter === "all" || c.status === campaignStatusFilter;
        const matchesCategory =
          campaignCategoryFilter === "all" ||
          c.category === campaignCategoryFilter;
        const budget = c.totalBudget || 0;
        const matchesBudget =
          (minBudget === null || budget >= minBudget) &&
          (maxBudget === null || budget <= maxBudget);
        return matchesSearch && matchesStatus && matchesCategory && matchesBudget;
      });
  }, [
    allCampaigns,
    campaignSearch,
    campaignStatusFilter,
    campaignCategoryFilter,
    campaignBudgetMin,
    campaignBudgetMax,
  ]);

  const totalCampaignPages = Math.ceil(
    filteredCampaigns.length / ITEMS_PER_PAGE,
  );
  const paginatedCampaigns = useMemo(() => {
    const start = (campaignPage - 1) * ITEMS_PER_PAGE;
    return filteredCampaigns.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredCampaigns, campaignPage]);

  // Pagination for Team
  const totalTeamPages = Math.ceil(teamMembers.length / ITEMS_PER_PAGE);
  const paginatedTeam = useMemo(() => {
    const start = (teamPage - 1) * ITEMS_PER_PAGE;
    return teamMembers.slice(start, start + ITEMS_PER_PAGE);
  }, [teamMembers, teamPage]);

  // Pagination for Payouts
  const totalPayoutPages = Math.ceil(allPayouts.length / ITEMS_PER_PAGE);
  const paginatedPayouts = useMemo(() => {
    const start = (payoutPage - 1) * ITEMS_PER_PAGE;
    return allPayouts.slice(start, start + ITEMS_PER_PAGE);
  }, [allPayouts, payoutPage]);

  // Pagination for Withdrawals
  const totalWithdrawalPages = Math.ceil(
    filteredWithdrawals.length / ITEMS_PER_PAGE,
  );
  const paginatedWithdrawals = useMemo(() => {
    const start = (withdrawalPage - 1) * ITEMS_PER_PAGE;
    return filteredWithdrawals.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredWithdrawals, withdrawalPage]);

  // Pagination for Campaign Payments
  const campaignPaymentsList = useMemo(
    () =>
      allCampaigns.filter(
        (c) => c.createdBy === "user" || c.createdBy === undefined,
      ),
    [allCampaigns],
  );
  const totalCampaignPaymentPages = Math.ceil(
    campaignPaymentsList.length / ITEMS_PER_PAGE,
  );
  const paginatedCampaignPayments = useMemo(() => {
    const start = (campaignPaymentPage - 1) * ITEMS_PER_PAGE;
    return campaignPaymentsList.slice(start, start + ITEMS_PER_PAGE);
  }, [campaignPaymentsList, campaignPaymentPage]);

  return (
    <div className="space-y-6 animate-in fade-in duration-500 relative">
      {/* ── Toast Notification ── */}
      {adminFeedback && (
        <div
          className={`fixed top-24 right-4 z-[200] px-6 py-4 rounded-2xl shadow-xl border flex items-center gap-3 animate-in slide-in-from-right duration-300 ${
            adminFeedback.type === "success"
              ? "bg-green-600 text-white border-green-500/20"
              : adminFeedback.type === "error"
                ? "bg-red-600 text-white border-red-500/20"
                : "bg-gray-900 text-white border-white/10"
          }`}
        >
          {adminFeedback.type === "success" ? (
            <CheckCircle2 size={24} />
          ) : adminFeedback.type === "error" ? (
            <AlertTriangle size={24} />
          ) : (
            <Clock size={24} />
          )}
          <p className="font-bold text-sm">{adminFeedback.message}</p>
          <button
            onClick={() => setAdminFeedback(null)}
            className="ml-2 p-1.5 rounded-xl bg-white/10 hover:bg-white/20 transition-colors"
            aria-label="Fermer"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* ── Confirmation Card ── */}
      {confirmModal && (
        <div className="fixed inset-0 z-[250] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
          <button
            type="button"
            className="absolute inset-0 cursor-default"
            onClick={() => closeConfirmModal()}
            aria-label="Fermer"
          />
          <div className="relative bg-white rounded-[2.5rem] shadow-2xl w-full max-w-lg p-8 md:p-10 space-y-7 animate-in zoom-in-95 duration-200 border border-gray-100">
            <div className="flex items-start gap-4">
              <div
                className={`w-14 h-14 rounded-2xl flex items-center justify-center shrink-0 ${
                  confirmModal.variant === "success"
                    ? "bg-green-100 text-green-700"
                    : confirmModal.variant === "danger"
                      ? "bg-red-100 text-red-700"
                      : confirmModal.variant === "info"
                        ? "bg-[#D9ECEC] text-[#0E6B6B]"
                        : "bg-amber-100 text-amber-700"
                }`}
              >
                {confirmModal.variant === "success" ? (
                  <CheckCircle2 size={26} />
                ) : confirmModal.variant === "danger" ? (
                  <X size={26} />
                ) : confirmModal.variant === "info" ? (
                  <Clock size={26} />
                ) : (
                  <AlertTriangle size={26} />
                )}
              </div>
              <div className="flex-1">
                <h3 className="text-xl font-bold text-gray-900 tracking-tight">
                  {confirmModal.title}
                </h3>
                <p className="text-sm text-gray-600 font-medium mt-2 leading-relaxed">
                  {confirmModal.message}
                </p>
              </div>
              <button
                type="button"
                onClick={() => closeConfirmModal()}
                className="p-2 rounded-2xl bg-gray-50 hover:bg-gray-100 text-gray-500 hover:text-gray-700 transition-colors"
                aria-label="Fermer"
                disabled={confirmBusy}
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex flex-col-reverse sm:flex-row gap-3 sm:justify-end">
              <button
                type="button"
                onClick={() => closeConfirmModal()}
                disabled={confirmBusy}
                className="px-6 py-3 rounded-2xl font-bold uppercase tracking-widest text-[11px] bg-gray-100 text-gray-700 hover:bg-gray-200 transition-all active:scale-95 disabled:opacity-60"
              >
                {confirmModal.cancelLabel || "Annuler"}
              </button>
              <button
                type="button"
                onClick={runConfirmAction}
                disabled={confirmBusy}
                className={`px-7 py-3 rounded-2xl font-bold uppercase tracking-widest text-[11px] text-white transition-all active:scale-95 disabled:opacity-60 flex items-center justify-center gap-2 ${
                  confirmModal.variant === "danger"
                    ? "bg-red-600 hover:bg-red-700"
                    : confirmModal.variant === "success"
                      ? "bg-green-600 hover:bg-green-700"
                      : "bg-[#128686] hover:bg-[#0E6B6B]"
                }`}
              >
                {confirmBusy ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : null}
                {confirmBusy
                  ? "Traitement…"
                  : confirmModal.confirmLabel || "Confirmer"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── HEADER ── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-2">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 tracking-tight">
            {view === "overview" &&
              `Espace ${isSuperAdmin ? "Administrateur" : "Modérateur"}`}
            {view === "users" && "Utilisateurs & Ambassadeurs"}
            {view === "organizations" && "Organisations"}
            {view === "creators" && "Créateurs UGC"}
            {view === "payouts" && "Gestion des Finances"}
            {view === "validation" && "Validation des Preuves"}
            {view === "team" && "Mon Équipe Staff"}
            {view === "campaigns" && "Gestion des Campagnes"}
            {view === "withdrawals" && "Demandes de Retraits"}
            {view === "campaignPayments" && "Paiements des Campagnes"}
            {view === "gomboChecker" && "Vérificateur GomboPlus"}
            {view === "pushBroadcast" &&
              "Envoi de Notifications Push (OneSignal)"}
            {view === "promotions" && "Codes Promotionnels & Parrainage"}
          </h2>
          <p className="text-gray-500 text-sm font-medium mt-1">
            Console de gestion SikaAds Togo
          </p>
        </div>

        <div className="flex items-center gap-3">
          {view === "team" && isSuperAdmin && (
            <button
              onClick={() => setShowAddMemberModal(true)}
              className="bg-[#128686] text-white px-6 py-3 rounded-2xl font-bold uppercase text-[10px] tracking-widest shadow-lg shadow-[#128686]/20 flex items-center gap-2 active:scale-95 transition-all"
            >
              <UserPlus size={16} /> Ajouter Membre
            </button>
          )}
          {view === "users" && (
            <div className="relative w-full md:w-72">
              <Search
                className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400"
                size={18}
              />
              <input
                type="text"
                placeholder="Rechercher un membre..."
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setUserPage(1);
                }}
                className="w-full pl-12 pr-4 py-3.5 bg-white border border-gray-100 rounded-2xl text-sm font-bold focus:ring-2 focus:ring-[#128686] outline-none shadow-sm"
              />
            </div>
          )}
        </div>
      </div>

      {/* ══════════════════════════════════════════
          VIEW: OVERVIEW
      ══════════════════════════════════════════ */}
      {view === "organizations" && isSuperAdmin && (
        <AdminMarketplaceDirectory mode="organizations" />
      )}
      {view === "creators" && isSuperAdmin && (
        <AdminMarketplaceDirectory mode="creators" />
      )}

      {view === "overview" && (
        <div className="space-y-6">
          {/* ══════════════════════════════════════════
              SECTION 1: KPI PRINCIPAUX
          ══════════════════════════════════════════ */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <StatCard
              title="Total Inscrits"
              value={stats.totalInscrits.toLocaleString()}
              icon={Users}
              color="blue"
              subtitle="ambassadeurs"
            />
            <StatCard
              title="Preuves en attente"
              value={stats.pendingProofs.toString()}
              icon={Clock}
              color="orange"
              subtitle="à valider"
            />
            <StatCard
              title="Total Distribué"
              value={stats.totalDistribute.toLocaleString() + " F"}
              icon={CheckCircle2}
              color="green"
              subtitle="payé aux ambassadeurs"
            />
            <StatCard
              title="Dette Ambassadeurs"
              value={stats.userDebt.toLocaleString() + " F"}
              icon={Banknote}
              color="indigo"
              subtitle="solde en attente"
            />
          </div>

          {/* ══════════════════════════════════════════
              SECTION 2: ANALYTICS CAMPAGNE
          ══════════════════════════════════════════ */}
          <div className="bg-gradient-to-br from-[#062127] via-[#0B3A44] to-[#0E4B55] rounded-2xl p-6 text-white shadow-lg">
            <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
              <div>
                <div className="inline-flex items-center gap-2 rounded-full bg-white/20 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.25em]">
                  <Sparkles size={14} /> Analytics de campagne
                </div>
                <h3 className="text-xl font-bold mt-3">
                  Performance globale des campagnes
                </h3>
                <p className="text-sm text-[#A9DADA] mt-1 max-w-2xl">
                  Suivi des partages, clics et conversion pour piloter les
                  actions marketing.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 min-w-[280px]">
                <div className="rounded-xl bg-white/15 p-4 backdrop-blur">
                  <p className="text-[11px] uppercase tracking-widest text-[#A9DADA]">
                    Partages
                  </p>
                  <p className="text-2xl font-bold mt-1">
                    {campaignAnalytics.totalShares.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-xl bg-white/15 p-4 backdrop-blur">
                  <p className="text-[11px] uppercase tracking-widest text-[#A9DADA]">
                    Clics
                  </p>
                  <p className="text-2xl font-bold mt-1">
                    {campaignAnalytics.totalClicks.toLocaleString()}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* ══════════════════════════════════════════
              SECTION 3: MÉTRIQUES CAMPAGNE
          ══════════════════════════════════════════ */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <StatCard
              title="Taux de conversion"
              value={`${campaignAnalytics.conversionRate.toFixed(1)}%`}
              icon={TrendingUp}
              color="emerald-700"
              subtitle="clics/partages"
            />
            <StatCard
              title="Campagnes actives"
              value={campaignAnalytics.activeCampaigns.toString()}
              icon={Target}
              color="blue"
              subtitle="en cours"
            />
            <StatCard
              title="Top campagne"
              value={campaignAnalytics.bestCampaign?.title || "—"}
              icon={ArrowUpRight}
              color="violet-700"
              subtitle={
                campaignAnalytics.bestCampaign
                  ? `${campaignAnalytics.bestCampaign.shares} partages`
                  : undefined
              }
            />
            <StatCard
              title="Score d'engagement"
              value={`${campaignAnalytics.conversionRate.toFixed(1)}%`}
              icon={Activity}
              color="amber-700"
              subtitle="performance"
            />
          </div>

          {/* ══════════════════════════════════════════
              SECTION 4: GRAPHIQUES DE PERFORMANCE
          ══════════════════════════════════════════ */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
              <div className="px-6 py-4 border-b border-gray-100">
                <h3 className="font-semibold text-gray-900">
                  Performance par campagne
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Clics, partages et conversion
                </p>
              </div>
              <div className="p-6 h-[320px]">
                {campaignAnalytics.campaigns.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-gray-400 text-sm">
                    Aucune donnée disponible
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={campaignAnalytics.campaigns.slice(0, 8)}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                      <XAxis
                        dataKey="title"
                        tick={{ fontSize: 11 }}
                        angle={-10}
                        textAnchor="end"
                        height={70}
                      />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#fff",
                          border: "1px solid #e2e8f0",
                          borderRadius: "8px",
                          fontSize: "12px",
                        }}
                      />
                      <Bar
                        dataKey="clicks"
                        name="Clics"
                        fill="#128686"
                        radius={[6, 6, 0, 0]}
                      />
                      <Bar
                        dataKey="shares"
                        name="Partages"
                        fill="#2BA8A8"
                        radius={[6, 6, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
              <div className="px-6 py-4 border-b border-gray-100">
                <h3 className="font-semibold text-gray-900">
                  Statuts des campagnes
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Répartition par statut
                </p>
              </div>
              <div className="p-6 h-[320px]">
                {campaignStatusChart.every((d) => d.value === 0) ? (
                  <div className="h-full flex items-center justify-center text-gray-400 text-sm">
                    Aucune donnée disponible
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={campaignStatusChart}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#fff",
                          border: "1px solid #e2e8f0",
                          borderRadius: "8px",
                          fontSize: "12px",
                        }}
                      />
                      <Bar dataKey="value">
                        {campaignStatusChart.map((entry, index) => (
                          <Cell
                            key={`cell-campaign-${index}`}
                            fill={entry.color}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>

          {/* ══════════════════════════════════════════
              SECTION 5: RÉPARTITIONS
          ══════════════════════════════════════════ */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
            <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
              <div className="px-6 py-4 border-b border-gray-100">
                <h3 className="font-semibold text-gray-900">
                  Répartition des preuves
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  En attente, validées, rejetées
                </p>
              </div>
              <div className="p-6 h-[280px]">
                {proofStatusChart.every((d) => d.value === 0) ? (
                  <div className="h-full flex items-center justify-center text-gray-400 text-sm">
                    Aucune donnée
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={proofStatusChart}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={60}
                        outerRadius={90}
                        paddingAngle={2}
                      >
                        {proofStatusChart.map((entry, index) => (
                          <Cell
                            key={`cell-proof-${index}`}
                            fill={entry.color}
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#fff",
                          border: "1px solid #e2e8f0",
                          borderRadius: "8px",
                          fontSize: "12px",
                        }}
                      />
                      <Legend verticalAlign="bottom" height={36} />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
              <div className="px-6 py-4 border-b border-gray-100">
                <h3 className="font-semibold text-gray-900">
                  Répartition des partages
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">Par plateforme</p>
              </div>
              <div className="p-6 h-[280px]">
                {campaignAnalytics.platformChart.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-gray-400 text-sm">
                    Aucune donnée
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={campaignAnalytics.platformChart}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={60}
                        outerRadius={90}
                        paddingAngle={2}
                      >
                        {campaignAnalytics.platformChart.map((entry, index) => (
                          <Cell
                            key={`platform-cell-${index}`}
                            fill={
                              [
                                "#128686",
                                "#2BA8A8",
                                "#F65E06",
                                "#ef4444",
                                "#0E6B6B",
                              ][index % 5]
                            }
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#fff",
                          border: "1px solid #e2e8f0",
                          borderRadius: "8px",
                          fontSize: "12px",
                        }}
                      />
                      <Legend verticalAlign="bottom" height={36} />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
              <div className="px-6 py-4 border-b border-gray-100">
                <h3 className="font-semibold text-gray-900">
                  Répartition des retraits
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  En attente, validés, rejetés
                </p>
              </div>
              <div className="p-6 h-[280px]">
                {payoutStatusChart.every((d) => d.value === 0) ? (
                  <div className="h-full flex items-center justify-center text-gray-400 text-sm">
                    Aucune donnée
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={payoutStatusChart}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={60}
                        outerRadius={90}
                        paddingAngle={2}
                      >
                        {payoutStatusChart.map((entry, index) => (
                          <Cell
                            key={`cell-withdraw-${index}`}
                            fill={entry.color}
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#fff",
                          border: "1px solid #e2e8f0",
                          borderRadius: "8px",
                          fontSize: "12px",
                        }}
                      />
                      <Legend verticalAlign="bottom" height={36} />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>

          {/* ══════════════════════════════════════════
              SECTION 6: TENDANCE DES RETRAITS
          ══════════════════════════════════════════ */}
          <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100">
              <h3 className="font-semibold text-gray-900">
                Tendance des retraits
              </h3>
              <p className="text-xs text-gray-500 mt-0.5">
                14 derniers jours — Demandé vs Payé
              </p>
            </div>
            <div className="p-6 h-[300px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={payoutTrend14d}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#fff",
                      border: "1px solid #e2e8f0",
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                  />
                  <Legend verticalAlign="bottom" height={36} />
                  <Line
                    type="monotone"
                    dataKey="requested"
                    name="Demandé"
                    stroke="#f59e0b"
                    strokeWidth={2}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="paid"
                    name="Payé"
                    stroke="#128686"
                    strokeWidth={2}
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* ══════════════════════════════════════════
              SECTION 7: CLASSEMENT DES CAMPAGNES
          ══════════════════════════════════════════ */}
          <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100">
              <h3 className="font-semibold text-gray-900">
                Classement des campagnes
              </h3>
              <p className="text-xs text-gray-500 mt-0.5">
                Les plus performantes selon l'engagement
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-gray-500 text-xs uppercase tracking-wider">
                  <tr>
                    <th className="px-6 py-3 text-left font-medium">
                      Campagne
                    </th>
                    <th className="px-6 py-3 text-right font-medium">
                      Partages
                    </th>
                    <th className="px-6 py-3 text-right font-medium">Clics</th>
                    <th className="px-6 py-3 text-right font-medium">
                      Conversion
                    </th>
                    <th className="px-6 py-3 text-left font-medium">Statut</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {campaignAnalytics.campaigns.slice(0, 10).map((campaign) => (
                    <tr
                      key={campaign.id}
                      className="hover:bg-gray-50 transition-colors"
                    >
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-lg bg-[#D9ECEC] text-[#0E6B6B] flex items-center justify-center font-bold text-sm">
                            {campaign.title.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <p className="font-medium text-gray-900">
                              {campaign.title}
                            </p>
                            <p className="text-xs text-gray-500">
                              {campaign.budget.toLocaleString()} F
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-right font-medium text-gray-900 tabular-nums">
                        {campaign.shares}
                      </td>
                      <td className="px-6 py-4 text-right font-medium text-gray-900 tabular-nums">
                        {campaign.clicks}
                      </td>
                      <td className="px-6 py-4 text-right font-medium text-gray-900 tabular-nums">
                        {campaign.conversionRate.toFixed(1)}%
                      </td>
                      <td className="px-6 py-4">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium ${
                            campaign.status === "active"
                              ? "bg-emerald-50 text-emerald-700"
                              : campaign.status === "paused"
                                ? "bg-amber-50 text-amber-700"
                                : "bg-gray-100 text-gray-600"
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              campaign.status === "active"
                                ? "bg-emerald-500"
                                : campaign.status === "paused"
                                  ? "bg-amber-500"
                                  : "bg-gray-400"
                            }`}
                          ></span>
                          {campaign.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════
          VIEW: CAMPAIGNS
      ══════════════════════════════════════════ */}
      {view === "campaigns" && (
        <div className="space-y-6">
          {/* ── Banner ── */}
          <div className="bg-[#128686] text-white p-8 rounded-[2rem] shadow-xl shadow-[#128686]/20 flex items-center justify-between relative overflow-hidden">
            <div className="relative z-10">
              <p className="text-[#A9DADA] text-[10px] font-bold uppercase tracking-widest mb-1">
                Gestion Campagnes
              </p>
              <h3 className="text-5xl font-bold tracking-tighter">
                {filteredCampaigns.length} campagne
                {filteredCampaigns.length !== 1 ? "s" : ""}
              </h3>
              {filteredCampaigns.length !== allCampaigns.length && (
                <p className="text-[#A9DADA] text-xs mt-1">
                  {allCampaigns.length} au total
                </p>
              )}
            </div>
            <Megaphone
              size={80}
              className="text-white/10 absolute -right-4 -bottom-4 -rotate-12"
            />
          </div>

          {/* ── Filtres ── */}
          <div className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm sm:p-6">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1fr_1fr_auto] lg:items-end">
              {/* Recherche */}
              <label className="block sm:col-span-2 lg:col-span-1">
                <span className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-gray-500">
                  <Search size={13} /> Recherche
                </span>
                <div className="relative">
                  <Search
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                    size={15}
                  />
                  <input
                    type="text"
                    placeholder="Titre, catégorie…"
                    value={campaignSearch}
                    onChange={(e) => setCampaignSearch(e.target.value)}
                    className="w-full rounded-lg border border-gray-200 pl-9 pr-3 py-2.5 text-sm font-medium text-gray-700 outline-none focus:border-[#128686] focus:ring-2 focus:ring-[#128686]/15"
                  />
                </div>
              </label>
              {/* Statut */}
              <label className="block">
                <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-widest text-gray-500">
                  Statut
                </span>
                <select
                  value={campaignStatusFilter}
                  onChange={(e) =>
                    setCampaignStatusFilter(e.target.value as any)
                  }
                  className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm font-medium text-gray-700 outline-none focus:border-[#128686] focus:ring-2 focus:ring-[#128686]/15"
                >
                  <option value="all">Tous les statuts</option>
                  <option value="active">Active</option>
                  <option value="paused">En pause</option>
                  <option value="pending">En attente</option>
                  <option value="completed">Terminée</option>
                  <option value="rejected">Rejetée</option>
                </select>
              </label>
              {/* Catégorie */}
              <label className="block">
                <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-widest text-gray-500">
                  Catégorie
                </span>
                <select
                  value={campaignCategoryFilter}
                  onChange={(e) => setCampaignCategoryFilter(e.target.value)}
                  className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm font-medium text-gray-700 outline-none focus:border-[#128686] focus:ring-2 focus:ring-[#128686]/15"
                >
                  <option value="all">Toutes catégories</option>
                  {campaignCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </label>
              {/* Budget min */}
              <label className="block">
                <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-widest text-gray-500">
                  Budget min (F)
                </span>
                <input
                  type="number"
                  min="0"
                  inputMode="numeric"
                  placeholder="0"
                  value={campaignBudgetMin}
                  onChange={(e) => setCampaignBudgetMin(e.target.value)}
                  className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm font-medium text-gray-700 outline-none focus:border-[#128686] focus:ring-2 focus:ring-[#128686]/15"
                />
              </label>
              {/* Budget max */}
              <label className="block">
                <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-widest text-gray-500">
                  Budget max (F)
                </span>
                <input
                  type="number"
                  min="0"
                  inputMode="numeric"
                  placeholder="Sans limite"
                  value={campaignBudgetMax}
                  onChange={(e) => setCampaignBudgetMax(e.target.value)}
                  className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm font-medium text-gray-700 outline-none focus:border-[#128686] focus:ring-2 focus:ring-[#128686]/15"
                />
              </label>
              {/* Reset */}
              <button
                type="button"
                onClick={() => {
                  setCampaignSearch("");
                  setCampaignStatusFilter("all");
                  setCampaignCategoryFilter("all");
                  setCampaignBudgetMin("");
                  setCampaignBudgetMax("");
                }}
                className="h-10 w-10 rounded-lg border border-gray-200 text-gray-500 transition-colors hover:border-[#128686] hover:bg-[#E7F4F4] hover:text-[#128686]"
                title="Réinitialiser les filtres"
                aria-label="Réinitialiser les filtres"
              >
                <RefreshCcw size={16} className="mx-auto" />
              </button>
            </div>
          </div>

          {/* ── Grille de Cards ── */}
          {paginatedCampaigns.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {paginatedCampaigns.map((camp) => {
                const spent = camp.totalBudget - camp.remainingBudget;
                const progress =
                  camp.totalBudget > 0
                    ? Math.min(
                        100,
                        Math.round((spent / camp.totalBudget) * 100),
                      )
                    : 0;
                const statusConfig = {
                  active: {
                    label: "Active",
                    cls: "bg-green-100 text-green-700",
                    icon: <Zap size={10} />,
                  },
                  paused: {
                    label: "En pause",
                    cls: "bg-yellow-100 text-yellow-700",
                    icon: <PauseCircle size={10} />,
                  },
                  pending: {
                    label: "En attente",
                    cls: "bg-amber-100 text-amber-700",
                    icon: <Clock size={10} />,
                  },
                  completed: {
                    label: "Terminée",
                    cls: "bg-gray-100 text-gray-600",
                    icon: <CheckCircle2 size={10} />,
                  },
                  rejected: {
                    label: "Rejetée",
                    cls: "bg-red-100 text-red-600",
                    icon: <X size={10} />,
                  },
                } as Record<
                  string,
                  { label: string; cls: string; icon: React.ReactNode }
                >;
                const st = statusConfig[camp.status] ?? {
                  label: camp.status,
                  cls: "bg-gray-100 text-gray-600",
                  icon: null,
                };
                return (
                  <article key={camp.id} className="rounded-2xl p-2 border border-gray-200 bg-white overflow-hidden shadow-sm transition-all hover:shadow-md flex flex-col">
                    {/* Grand visuel de la campagne */}
                    <div
                      className="relative h-48 sm:h-52 w-full verflow-hidden group cursor-pointer"
                      onClick={() => camp.imageUrl && setPreviewMedia({ url: camp.imageUrl, type: "image" })}
                    >
                      <img
                        src={camp.imageUrl}
                        alt={camp.title}
                        className="w-full h-full  rounded-2xl object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent opacity-60 group-hover:opacity-40 transition-opacity" />

                      {/* Badge de statut */}
                      <div className="absolute top-3 left-3">
                        <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest shadow-sm backdrop-blur-md ${st.cls}`}>
                          {st.icon}{st.label}
                        </span>
                      </div>

                      {/* Catégorie */}
                      {camp.category && (
                        <span className="absolute bottom-3 left-3 bg-black/70 backdrop-blur-md text-white text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-lg">
                          {camp.category}
                        </span>
                      )}

                      {/* Bouton Agrandir */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPreviewMedia({ url: camp.imageUrl, type: "image" });
                        }}
                        className="absolute top-3 right-3 p-2 bg-white/80 hover:bg-white text-gray-700 rounded-lg backdrop-blur-md transition-all shadow-sm opacity-80 group-hover:opacity-100"
                        title="Agrandir l'image"
                        aria-label="Agrandir l'image"
                      >
                        <Eye size={16} />
                      </button>
                    </div>

                    {/* Contenu de la card */}
                    <div className="p-2 flex flex-col gap-4 flex-1">
                      <div>
                        <h4 className="font-bold text-gray-900 text-base leading-tight truncate" title={camp.title}>
                          {camp.title}
                        </h4>
                        <h6 className=" mt-2 text-[15px] text-gray-900 font-medium">
                          Annonceur : {camp.advertiserName}
                        </h6>
                        <p className="text-[11px] text-gray-400 font-medium mt-1 flex items-center gap-1">
                          <CalendarDays size={12} />
                          Créée le {formatDate(camp.createdAt)}
                        </p>
                      </div>

                      {/* Budget Stats */}
                      <div className="grid grid-cols-2 gap-3">
                        <div className="rounded-xl bg-gray-50 p-3">
                          <p className="text-[9px] font-bold uppercase tracking-widest text-gray-400">Budget total</p>
                          <p className="mt-1 text-sm font-bold text-gray-900">{camp.totalBudget.toLocaleString()} F</p>
                        </div>
                        <div className="rounded-xl bg-gray-50 p-3">
                          <p className="text-[9px] font-bold uppercase tracking-widest text-gray-400">Restant</p>
                          <p className="mt-1 text-sm font-bold text-gray-900">{camp.remainingBudget.toLocaleString()} F</p>
                        </div>
                      </div>

                      {/* Progress Bar */}
                      <div>
                        <div className="flex justify-between mb-1.5">
                          <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Progression budget</span>
                          <span className="text-[10px] font-bold text-gray-600">{progress}%</span>
                        </div>
                        <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${progress >= 90 ? "bg-red-500" : progress >= 60 ? "bg-amber-500" : "bg-[#128686]"}`}
                            style={{ width: `${progress}%` }}
                          />
                        </div>
                      </div>

                      {/* Footer CPV + Bouton Gérer */}
                      <div className="mt-auto pt-3 border-t border-gray-100 flex items-center justify-between">
                        <span className="flex items-center gap-1 text-xs text-gray-500 font-medium">
                          <Coins size={13} className="text-[#128686]" />
                          CPV : <span className="text-gray-900 font-bold ml-0.5">{camp.cpv ?? "—"} F</span>
                        </span>

                        <button
                          onClick={(e) => {
                            const rect = e.currentTarget.getBoundingClientRect();
                            if (openMenuId === camp.id) {
                              setOpenMenuId(null);
                              setMenuPosition(null);
                            } else {
                              setOpenMenuId(camp.id);
                              setMenuPosition({
                                top: rect.bottom + window.scrollY + 8,
                                right: window.innerWidth - rect.right,
                              });
                            }
                          }}
                          className="inline-flex items-center gap-1.5 text-[#128686] hover:text-[#0A4F50] text-xs font-bold px-3 py-1.5 rounded-lg hover:bg-[#E7F4F4] transition-all"
                        >
                          Gérer
                          <ChevronDown
                            size={13}
                            className={`transition-transform duration-200 ${openMenuId === camp.id ? "rotate-180" : ""}`}
                          />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-gray-300 bg-white px-6 py-16 text-center text-sm font-medium text-gray-500">
              Aucune campagne ne correspond aux filtres sélectionnés.
            </div>
          )}

          <Pagination
            currentPage={campaignPage}
            totalPages={totalCampaignPages}
            onPageChange={setCampaignPage}
            totalItems={filteredCampaigns.length}
            itemsPerPage={ITEMS_PER_PAGE}
          />

          {/* Menu déroulant global pour les actions de campagne */}
          {openMenuId &&
            menuPosition &&
            (() => {
              const camp = allCampaigns.find((c) => c.id === openMenuId);
              if (!camp) return null;
              return (
                <>
                  <div
                    className="fixed inset-0 z-[100]"
                    onClick={() => {
                      setOpenMenuId(null);
                      setMenuPosition(null);
                    }}
                  />
                  <div
                    className="fixed w-52 bg-white rounded-2xl shadow-xl border border-gray-100 z-[101] overflow-hidden py-1"
                    style={{
                      top: `${menuPosition.top}px`,
                      right: `${menuPosition.right}px`,
                    }}
                  >
                    <button
                      onClick={() => {
                        setOpenMenuId(null);
                        setMenuPosition(null);
                        setEditingCampaign({ ...camp });
                      }}
                      className="w-full flex items-center gap-3 px-4 py-3 text-sm text-gray-700 hover:bg-[#E7F4F4] hover:text-[#0E6B6B] transition-all font-medium"
                    >
                      <span className="w-7 h-7 rounded-lg bg-[#D9ECEC] flex items-center justify-center flex-shrink-0">
                        <Pencil size={13} className="text-[#128686]" />
                      </span>
                      Modifier
                    </button>
                    <button
                      onClick={async () => {
                        setOpenMenuId(null);
                        setMenuPosition(null);
                        const isCurrentlyActive = camp.status === "active";
                        if (!isCurrentlyActive && (camp.remainingBudget ?? 0) <= 0) {
                          showFeedback(
                            "Impossible d'activer une campagne dont le budget est totalement épuisé. Veuillez d'abord augmenter son budget.",
                            "error",
                          );
                          return;
                        }
                        const newStatus = isCurrentlyActive ? "paused" : "active";
                        try {
                          await supabase
                            .from("campaigns")
                            .update({
                              status: newStatus,
                              updatedAt: new Date().toISOString(),
                            })
                            .eq("id", camp.id);
                          setAllCampaigns((prev) =>
                            prev.map((c) =>
                              c.id === camp.id ? { ...c, status: newStatus as any } : c,
                            ),
                          );
                          showFeedback(
                            `Campagne ${newStatus === "active" ? "activée" : "mise en pause"} !`,
                          );

                          if (newStatus === "active") {
                            sendCampaignActivatedPush(camp.title, camp.id)
                              .then(() =>
                                console.log(
                                  "Push alerte campagne activée envoyé",
                                ),
                              )
                              .catch((err) =>
                                console.warn(
                                  "Erreur envoi push campagne activée:",
                                  err,
                                ),
                              );
                          }
                        } catch (e: any) {
                          console.error(e);
                          showFeedback(
                            `Erreur: ${e?.message || "Impossible de mettre à jour"}`,
                            "error",
                          );
                        }
                      }}
                      className="w-full flex items-center gap-3 px-4 py-3 text-sm text-gray-700 hover:bg-yellow-50 hover:text-yellow-700 transition-all font-medium"
                    >
                      <span className="w-7 h-7 rounded-lg bg-yellow-100 flex items-center justify-center flex-shrink-0">
                        {camp.status === "active" ? (
                          <Pause size={13} className="text-yellow-600" />
                        ) : (
                          <Play size={13} className="text-yellow-600" />
                        )}
                      </span>
                      {camp.status === "active" ? "Mettre en pause" : "Activer"}
                    </button>
                    <button
                      onClick={() => {
                        setOpenMenuId(null);
                        setMenuPosition(null);
                        setStatsCampaign(camp);
                      }}
                      className="w-full flex items-center gap-3 px-4 py-3 text-sm text-gray-700 hover:bg-[#E7F4F4] hover:text-[#0E6B6B] transition-all font-medium"
                    >
                      <span className="w-7 h-7 rounded-lg bg-[#D9ECEC] flex items-center justify-center flex-shrink-0">
                        <BarChart2 size={13} className="text-[#128686]" />
                      </span>
                      Voir statistiques
                    </button>
                    <div className="mx-4 my-1 border-t border-gray-100" />
                    <button
                      onClick={() => {
                        setOpenMenuId(null);
                        setMenuPosition(null);
                        setDeletingCampaign(camp);
                      }}
                      className="w-full flex items-center gap-3 px-4 py-3 text-sm text-red-500 hover:bg-red-50 hover:text-red-700 transition-all font-medium"
                    >
                      <span className="w-7 h-7 rounded-lg bg-red-100 flex items-center justify-center flex-shrink-0">
                        <Trash2 size={13} className="text-red-500" />
                      </span>
                      Supprimer
                    </button>
                  </div>
                </>
              );
            })()}

          {/* Modal: Modifier */}
          {editingCampaign && (
            <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
              <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md p-8 space-y-5">
                <div className="flex items-center gap-3">
                  <span className="w-10 h-10 rounded-2xl bg-[#D9ECEC] flex items-center justify-center">
                    <Pencil size={18} className="text-[#128686]" />
                  </span>
                  <h2 className="font-bold text-gray-900 text-lg">
                    Modifier la campagne
                  </h2>
                </div>
                <div className="space-y-3">
                  <div>
                    <label className="text-xs font-bold text-gray-500 uppercase tracking-wider">
                      Titre
                    </label>
                    <input
                      className="mt-1 w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#128686]"
                      value={editingCampaign.title}
                      onChange={(e) =>
                        setEditingCampaign((p) => ({
                          ...p!,
                          title: e.target.value,
                        }))
                      }
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-gray-500 uppercase tracking-wider">
                      Budget total (F)
                    </label>
                    <input
                      type="number"
                      className="mt-1 w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#128686]"
                      value={editingCampaign.totalBudget}
                      onChange={(e) =>
                        setEditingCampaign((p) => ({
                          ...p!,
                          totalBudget: Number(e.target.value),
                        }))
                      }
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-gray-500 uppercase tracking-wider">
                      Catégorie
                    </label>
                    <input
                      className="mt-1 w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#128686]"
                      value={editingCampaign.category}
                      onChange={(e) =>
                        setEditingCampaign((p) => ({
                          ...p!,
                          category: e.target.value,
                        }))
                      }
                    />
                  </div>
                </div>
                <div className="flex gap-3 pt-2">
                  <button
                    onClick={() => setEditingCampaign(null)}
                    className="flex-1 py-2.5 rounded-xl border border-gray-200 text-sm font-bold text-gray-500 hover:bg-gray-50 transition-all"
                  >
                    Annuler
                  </button>
                  <button
                    onClick={async () => {
                      try {
                        await supabase
                          .from("campaigns")
                          .update({
                            title: editingCampaign.title,
                            totalBudget: editingCampaign.totalBudget,
                            category: editingCampaign.category,
                            updatedAt: new Date().toISOString(),
                          })
                          .eq("id", editingCampaign.id);
                        showFeedback("Campagne mise à jour avec succès !");
                        setEditingCampaign(null);
                      } catch (e: any) {
                        console.error(e);
                        showFeedback(
                          `Erreur: ${e?.message || "Impossible de mettre à jour"}`,
                          "error",
                        );
                      }
                    }}
                    className="flex-1 py-2.5 rounded-xl bg-[#128686] text-white text-sm font-bold hover:bg-[#0E6B6B] transition-all"
                  >
                    Enregistrer
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Modal: Statistiques */}
          {statsCampaign && (
            <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
              <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md p-8 space-y-5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="w-10 h-10 rounded-2xl bg-[#D9ECEC] flex items-center justify-center">
                      <BarChart2 size={18} className="text-[#128686]" />
                    </span>
                    <div>
                      <h2 className="font-bold text-gray-900 text-lg">
                        Statistiques
                      </h2>
                      <p className="text-xs text-gray-400 font-medium">
                        {statsCampaign.title}
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => setStatsCampaign(null)}
                    className="w-8 h-8 rounded-xl bg-gray-100 hover:bg-gray-200 flex items-center justify-center text-gray-500 transition-all"
                  >
                    ✕
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {[
                    {
                      label: "Budget total",
                      value: `${statsCampaign.totalBudget.toLocaleString()} F`,
                      bg: "bg-[#E7F4F4]",
                      text: "text-[#0E6B6B]",
                    },
                    {
                      label: "Budget restant",
                      value: `${statsCampaign.remainingBudget.toLocaleString()} F`,
                      bg: "bg-green-50",
                      text: "text-green-700",
                    },
                    {
                      label: "Dépensé",
                      value: `${(statsCampaign.totalBudget - statsCampaign.remainingBudget).toLocaleString()} F`,
                      bg: "bg-orange-50",
                      text: "text-orange-700",
                    },
                    {
                      label: "Progression",
                      value: `${Math.round(((statsCampaign.totalBudget - statsCampaign.remainingBudget) / statsCampaign.totalBudget) * 100)}%`,
                      bg: "bg-[#E7F4F4]",
                      text: "text-[#0E6B6B]",
                    },
                  ].map(({ label, value, bg, text }) => (
                    <div key={label} className={`${bg} rounded-2xl p-4`}>
                      <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">
                        {label}
                      </p>
                      <p className={`text-lg font-bold ${text} mt-1`}>
                        {value}
                      </p>
                    </div>
                  ))}
                </div>
                <div>
                  <div className="flex justify-between mb-2">
                    <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">
                      Progression du budget
                    </p>
                    <span className="text-[10px] font-bold text-gray-500">
                      {Math.round(
                        ((statsCampaign.totalBudget -
                          statsCampaign.remainingBudget) /
                          statsCampaign.totalBudget) *
                          100,
                      )}
                      %
                    </span>
                  </div>
                  <div className="w-full h-3 bg-gray-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#128686] rounded-full transition-all"
                      style={{
                        width: `${Math.min(100, ((statsCampaign.totalBudget - statsCampaign.remainingBudget) / statsCampaign.totalBudget) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
                <button
                  onClick={() => setStatsCampaign(null)}
                  className="w-full py-2.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-sm font-bold text-gray-600 transition-all"
                >
                  Fermer
                </button>
              </div>
            </div>
          )}

          {/* Modal: Suppression */}
          {deletingCampaign && (
            <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
              <div className="bg-white rounded-3xl shadow-2xl w-full max-w-sm p-8 space-y-5 text-center">
                <div className="flex justify-center">
                  <span className="w-16 h-16 rounded-3xl bg-red-100 flex items-center justify-center">
                    <Trash2 size={28} className="text-red-500" />
                  </span>
                </div>
                <div className="space-y-2">
                  <h2 className="font-bold text-gray-900 text-xl">
                    Supprimer la campagne ?
                  </h2>
                  <p className="text-sm text-gray-500 font-medium leading-relaxed">
                    Vous êtes sur le point de supprimer{" "}
                    <span className="font-bold text-gray-700">
                      "{deletingCampaign.title}"
                    </span>
                    . Cette action est irréversible.
                  </p>
                </div>
                <div className="flex gap-3 pt-1">
                  <button
                    onClick={() => setDeletingCampaign(null)}
                    className="flex-1 py-3 rounded-xl border border-gray-200 text-sm font-bold text-gray-500 hover:bg-gray-50 transition-all"
                  >
                    Annuler
                  </button>
                  <button
                    onClick={async () => {
                      try {
                        await supabase
                          .from("campaigns")
                          .delete()
                          .eq("id", deletingCampaign.id);
                        showFeedback("Campagne supprimée avec succès.");
                        setDeletingCampaign(null);
                      } catch (e: any) {
                        console.error(e);
                        showFeedback(
                          `Erreur: ${e?.message || "Impossible de supprimer"}`,
                          "error",
                        );
                      }
                    }}
                    className="flex-1 py-3 rounded-xl bg-red-500 hover:bg-red-600 text-white text-sm font-bold transition-all flex items-center justify-center gap-2"
                  >
                    <Trash2 size={14} />
                    Supprimer
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════
          VIEW: TEAM (SUPER ADMIN ONLY)
      ══════════════════════════════════════════ */}
      {view === "team" && isSuperAdmin && (
        <div className="space-y-8">
          <div className="bg-white rounded-[2.5rem] shadow-sm border border-gray-100 overflow-hidden">
            <div className="p-8 border-b border-gray-50 bg-gray-50/20">
              <h3 className="font-bold text-gray-900 tracking-tight flex items-center gap-3">
                <ShieldCheck className="text-[#128686]" />
                Membres de l'Équipe Administrative
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="bg-gray-50/50 text-gray-400 text-[10px] uppercase font-bold tracking-widest">
                  <tr>
                    <th className="px-8 py-6">Membre</th>
                    <th className="px-8 py-6">Email</th>
                    <th className="px-8 py-6">Rôle Actuel</th>
                    <th className="px-8 py-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {paginatedTeam.map((member) => (
                    <tr
                      key={member.id}
                      className="hover:bg-gray-50/30 transition-all"
                    >
                      <td className="px-8 py-6">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-[#E7F4F4] text-[#128686] flex items-center justify-center font-bold">
                            {member.name.charAt(0)}
                          </div>
                          <div>
                            <p className="font-bold text-gray-900 leading-none">
                              {member.name}
                            </p>
                            {member.id === currentAdminData?.id && (
                              <span className="text-[8px] font-bold uppercase text-[#7FD1D1]">
                                Moi
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-8 py-6">
                        <p className="text-sm text-gray-500 font-medium">
                          {member.email}
                        </p>
                      </td>
                      <td className="px-8 py-6">
                        <span
                          className={`px-3 py-1.5 rounded-lg text-[9px] font-bold uppercase tracking-widest ${
                            member.role === UserRole.ADMIN
                              ? "bg-[#D9ECEC] text-[#0E6B6B]"
                              : "bg-[#D9ECEC] text-[#0E6B6B]"
                          }`}
                        >
                          {member.role === UserRole.ADMIN
                            ? "SUPER_ADMIN"
                            : "MODÉRATEUR"}
                        </span>
                      </td>
                      <td className="px-8 py-6 text-right">
                        {member.id !== currentAdminData?.id && (
                          <button
                            onClick={() => handleDemoteMember(member.id)}
                            className="p-3 text-red-400 hover:bg-red-50 rounded-xl transition-all"
                            title="Rétrograder en Ambassadeur"
                          >
                            <Trash2 size={18} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              currentPage={teamPage}
              totalPages={totalTeamPages}
              onPageChange={setTeamPage}
              totalItems={teamMembers.length}
              itemsPerPage={ITEMS_PER_PAGE}
            />
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════
          VIEW: USERS (SUPER ADMIN ONLY)
      ══════════════════════════════════════════ */}
      {view === "users" && isSuperAdmin && (
        <div className="space-y-8">
          <div className="bg-[#128686] text-white p-8 rounded-[2rem] shadow-xl shadow-[#128686]/20 flex items-center justify-between relative overflow-hidden">
            <div className="relative z-10">
              <p className="text-[#A9DADA] text-[10px] font-bold uppercase tracking-widest mb-1">
                Croissance Communauté
              </p>
              <h3 className="text-5xl font-bold tracking-tighter">
                Total Inscrits : {stats.totalInscrits}
              </h3>
            </div>
            <Users
              size={80}
              className="text-white/10 absolute -right-4 -bottom-4 -rotate-12"
            />
          </div>

          <div className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm sm:p-6">
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-[1.2fr_1.2fr_1fr_1fr_auto] lg:items-end">
              <label className="block">
                <span className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-gray-500">
                  <CalendarDays size={14} /> Inscrit a partir du
                </span>
                <input
                  type="date"
                  value={userRegistrationStart}
                  onChange={(event) =>
                    setUserRegistrationStart(event.target.value)
                  }
                  className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm font-medium text-gray-700 outline-none focus:border-[#128686] focus:ring-2 focus:ring-[#128686]/15"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-widest text-gray-500">
                  Inscrit jusqu'au
                </span>
                <input
                  type="date"
                  value={userRegistrationEnd}
                  onChange={(event) =>
                    setUserRegistrationEnd(event.target.value)
                  }
                  className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm font-medium text-gray-700 outline-none focus:border-[#128686] focus:ring-2 focus:ring-[#128686]/15"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-widest text-gray-500">
                  Solde minimum
                </span>
                <input
                  type="number"
                  min="0"
                  inputMode="numeric"
                  placeholder="0 F"
                  value={userMinBalance}
                  onChange={(event) => setUserMinBalance(event.target.value)}
                  className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm font-medium text-gray-700 outline-none focus:border-[#128686] focus:ring-2 focus:ring-[#128686]/15"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-widest text-gray-500">
                  Solde maximum
                </span>
                <input
                  type="number"
                  min="0"
                  inputMode="numeric"
                  placeholder="Sans limite"
                  value={userMaxBalance}
                  onChange={(event) => setUserMaxBalance(event.target.value)}
                  className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm font-medium text-gray-700 outline-none focus:border-[#128686] focus:ring-2 focus:ring-[#128686]/15"
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  setUserRegistrationStart("");
                  setUserRegistrationEnd("");
                  setUserMinBalance("");
                  setUserMaxBalance("");
                }}
                className="h-10 w-10 rounded-lg border border-gray-200 text-gray-500 transition-colors hover:border-[#128686] hover:bg-[#E7F4F4] hover:text-[#128686]"
                title="Reinitialiser les filtres"
                aria-label="Reinitialiser les filtres"
              >
                <RefreshCcw size={16} className="mx-auto" />
              </button>
            </div>
          </div>

          {paginatedUsers.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {paginatedUsers.map((user) => {
                const abuseStatus = abuseStatusByUserId.get(user.id);
                const suspensionExpired =
                  abuseStatus?.suspension_until != null &&
                  new Date(abuseStatus.suspension_until).getTime() <=
                    Date.now();
                return (
                  <article
                    key={user.id}
                    className="min-h-[278px] rounded-lg border border-gray-200 bg-white p-5 shadow-sm transition-shadow hover:shadow-md"
                  >
                    <div className="flex min-h-[170px] flex-col">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#E7F4F4] text-base font-bold text-[#128686]">
                            {user.name?.charAt(0) || "U"}
                          </div>
                          <div className="min-w-0">
                            <h4 className="truncate font-bold text-gray-900">
                              {user.name || "Utilisateur sans nom"}
                            </h4>
                            <p
                              className="truncate text-xs font-medium text-gray-500"
                              title={user.email}
                            >
                              {user.email || "Email indisponible"}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2.5 py-1 text-[9px] font-bold uppercase tracking-widest ${abuseStatus?.is_suspended ? "bg-red-100 text-red-700" : user.status === "active" ? "bg-green-100 text-green-700" : user.status === "pending_verification" ? "bg-amber-100 text-amber-700" : "bg-red-100 text-red-700"}`}
                        >
                          {abuseStatus?.is_suspended
                            ? "Suspendu"
                            : user.status === "active"
                              ? "Actif"
                              : user.status === "pending_verification"
                                ? "A verifier"
                                : user.status === "rejected"
                                  ? "Refuse"
                                  : "Bloque"}
                        </span>
                      </div>
                      {abuseStatus?.is_suspended && (
                        <div className="mt-3 rounded-lg border border-red-100 bg-red-50 p-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-bold uppercase tracking-widest text-red-700">
                              {suspensionExpired
                                ? "Suspension expirée"
                                : "Compte suspendu"}
                            </span>
                            {isSuperAdmin && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleReactivateSuspendedUser(user)
                                }
                                disabled={reactivatingUserIds.has(user.id)}
                                className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-1 text-[10px] font-bold text-green-700 shadow-sm hover:bg-green-50 disabled:opacity-50"
                              >
                                {reactivatingUserIds.has(user.id) ? (
                                  <Loader2 size={12} className="animate-spin" />
                                ) : (
                                  <CheckCircle2 size={12} />
                                )}
                                Réactiver
                              </button>
                            )}
                          </div>
                          <p className="mt-1 text-xs text-red-700">
                            {abuseStatus.suspension_reason ||
                              "Suspension pour violations répétées"}
                          </p>
                          <p className="mt-1 text-[10px] text-red-600">
                            Preuves rejetées :{" "}
                            {abuseStatus.rejected_submissions} · Campagnes
                            rejetées : {abuseStatus.rejected_campaigns}
                            {abuseStatus.suspension_until && !suspensionExpired
                              ? ` · Jusqu’au ${new Date(abuseStatus.suspension_until).toLocaleString("fr-FR")}`
                              : ""}
                          </p>
                        </div>
                      )}
                      <div className="mt-5 grid grid-cols-2 gap-3">
                        <div className="rounded-lg bg-gray-50 p-3">
                          <p className="text-[9px] font-bold uppercase tracking-widest text-gray-400">
                            Solde
                          </p>
                          <p className="mt-1 text-sm font-bold text-gray-900">
                            {user.balance?.toLocaleString() || 0} F
                          </p>
                        </div>
                        <div className="rounded-lg bg-gray-50 p-3">
                          <p className="text-[9px] font-bold uppercase tracking-widest text-gray-400">
                            Inscription
                          </p>
                          <p
                            className="mt-1 truncate text-sm font-bold text-gray-900"
                            title={formatUserRegistrationDate(user.createdAt)}
                          >
                            {formatUserRegistrationDate(user.createdAt)}
                          </p>
                        </div>
                      </div>
                      <label className="mt-4 block">
                        <span className="sr-only">
                          Role de {user.name || "cet utilisateur"}
                        </span>
                        <select
                          value={user.role}
                          onChange={(event) =>
                            handleRoleChange(
                              user.id,
                              event.target.value as UserRole,
                            )
                          }
                          className={`w-full rounded-lg px-3 py-2 text-[10px] font-bold uppercase tracking-widest outline-none ring-1 ring-inset focus:ring-2 focus:ring-[#128686] ${user.role === UserRole.ADMIN || user.role === UserRole.MODERATOR ? "bg-[#D9ECEC] text-[#0E6B6B] ring-[#128686]/20" : "bg-gray-100 text-gray-600 ring-gray-200"}`}
                        >
                          <option value={UserRole.AMBASSADOR}>
                            Ambassadeur
                          </option>
                          <option value={UserRole.MODERATOR}>Moderateur</option>
                          <option value={UserRole.ADMIN}>Admin</option>
                        </select>
                      </label>
                      <div className="mt-auto flex flex-wrap items-center gap-1 pt-4">
                        {user.status === "pending_verification" &&
                          user.verification_document_path && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  openVerificationDocument(
                                    user.verification_document_path!,
                                  )
                                }
                                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#128686] hover:bg-[#E7F4F4]"
                                title="Ouvrir la piece d'identite"
                                aria-label="Ouvrir la piece d'identite"
                              >
                                <Eye size={17} />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleVerificationDecision(user, "active")
                                }
                                className="flex h-9 w-9 items-center justify-center rounded-lg text-green-600 hover:bg-green-50"
                                title="Valider la majorite"
                                aria-label="Valider la majorite"
                              >
                                <CheckCircle2 size={17} />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleVerificationDecision(user, "rejected")
                                }
                                className="flex h-9 w-9 items-center justify-center rounded-lg text-red-500 hover:bg-red-50"
                                title="Refuser la verification"
                                aria-label="Refuser la verification"
                              >
                                <X size={17} />
                              </button>
                            </>
                          )}
                        {user.email && (
                          <button
                            type="button"
                            onClick={() => handleResetPassword(user.email!)}
                            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#128686] hover:bg-[#E7F4F4]"
                            title="Reinitialiser le mot de passe"
                            aria-label="Reinitialiser le mot de passe"
                          >
                            <Key size={17} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            handleToggleUserBlock(user.id, user.status)
                          }
                          className={`flex h-9 w-9 items-center justify-center rounded-lg ${user.status === "active" ? "text-red-500 hover:bg-red-50" : "text-green-600 hover:bg-green-50"}`}
                          title={
                            user.status === "active"
                              ? "Bloquer l'utilisateur"
                              : "Debloquer l'utilisateur"
                          }
                          aria-label={
                            user.status === "active"
                              ? "Bloquer l'utilisateur"
                              : "Debloquer l'utilisateur"
                          }
                        >
                          {user.status === "active" ? (
                            <Ban size={17} />
                          ) : (
                            <CheckCircle2 size={17} />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteUser(user)}
                          className="ml-auto flex h-9 w-9 items-center justify-center rounded-lg text-red-600 hover:bg-red-50"
                          title="Supprimer definitivement"
                          aria-label="Supprimer definitivement"
                        >
                          <Trash2 size={17} />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-gray-300 bg-white px-6 py-16 text-center text-sm font-medium text-gray-500">
              Aucun utilisateur ne correspond aux filtres selectionnes.
            </div>
          )}

          <Pagination
            currentPage={userPage}
            totalPages={totalUserPages}
            onPageChange={setUserPage}
            totalItems={filteredUsers.length}
            itemsPerPage={ITEMS_PER_PAGE}
          />

          <div className="hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="bg-gray-50/50 text-gray-400 text-[10px] uppercase font-bold tracking-widest">
                  <tr>
                    <th className="px-8 py-6">Utilisateur</th>
                    <th className="px-8 py-6">Email</th>
                    <th className="px-8 py-6">Rôle</th>
                    <th className="px-8 py-6">Solde</th>
                    <th className="px-8 py-6">Statut</th>
                    <th className="px-8 py-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {paginatedUsers.map((user) => (
                    <tr
                      key={user.id}
                      className="hover:bg-gray-50/30 transition-colors"
                    >
                      <td className="px-8 py-6">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-[#E7F4F4] text-[#128686] flex items-center justify-center font-bold">
                            {user.name?.charAt(0) || "U"}
                          </div>
                          <p className="font-bold text-gray-900 leading-none">
                            {user.name || "Utilisateur sans nom"}
                          </p>
                        </div>
                      </td>
                      <td className="px-8 py-6">
                        <p className="text-sm text-gray-500 font-medium">
                          {user.email || "—"}
                        </p>
                      </td>
                      <td className="px-8 py-6">
                        <select
                          value={user.role}
                          onChange={(e) =>
                            handleRoleChange(
                              user.id,
                              e.target.value as UserRole,
                            )
                          }
                          className={`px-3 py-1.5 rounded-lg text-[9px] font-bold uppercase tracking-widest border-none focus:ring-2 focus:ring-[#128686] outline-none cursor-pointer ${
                            user.role === UserRole.ADMIN
                              ? "bg-[#D9ECEC] text-[#0E6B6B]"
                              : user.role === UserRole.MODERATOR
                                ? "bg-[#D9ECEC] text-[#0E6B6B]"
                                : "bg-gray-100 text-gray-600"
                          }`}
                        >
                          <option value={UserRole.AMBASSADOR}>
                            Ambassadeur
                          </option>
                          <option value={UserRole.MODERATOR}>Modérateur</option>
                          <option value={UserRole.ADMIN}>Admin</option>
                        </select>
                      </td>
                      <td className="px-8 py-6">
                        <p className="font-bold text-gray-900 text-sm">
                          {user.balance?.toLocaleString() || 0} F
                        </p>
                      </td>
                      <td className="px-8 py-6">
                        <span
                          className={`px-3 py-1 rounded-full text-[9px] font-bold uppercase tracking-widest ${
                            user.status === "active"
                              ? "bg-green-100 text-green-700"
                              : user.status === "pending_verification"
                                ? "bg-amber-100 text-amber-700"
                                : "bg-red-100 text-red-700"
                          }`}
                        >
                          {user.status === "active"
                            ? "ACTIF"
                            : user.status === "pending_verification"
                              ? "À VÉRIFIER"
                              : user.status === "rejected"
                                ? "REFUSÉ"
                                : "BLOQUÉ"}
                        </span>
                      </td>
                      <td className="px-8 py-6 text-right">
                        <div className="flex items-center justify-end gap-2">
                          {user.status === "pending_verification" &&
                            user.verification_document_path && (
                              <>
                                <button
                                  onClick={() =>
                                    openVerificationDocument(
                                      user.verification_document_path!,
                                    )
                                  }
                                  className="p-3 text-[#128686] hover:bg-[#E7F4F4] rounded-xl transition-all"
                                  title="Ouvrir la pièce d’identité"
                                >
                                  <Eye size={18} />
                                </button>
                                <button
                                  onClick={() =>
                                    handleVerificationDecision(user, "active")
                                  }
                                  className="p-3 text-green-600 hover:bg-green-50 rounded-xl transition-all"
                                  title="Valider la majorité"
                                >
                                  <CheckCircle2 size={18} />
                                </button>
                                <button
                                  onClick={() =>
                                    handleVerificationDecision(user, "rejected")
                                  }
                                  className="p-3 text-red-500 hover:bg-red-50 rounded-xl transition-all"
                                  title="Refuser la vérification"
                                >
                                  <X size={18} />
                                </button>
                              </>
                            )}
                          {user.email && (
                            <button
                              onClick={() => handleResetPassword(user.email!)}
                              className="p-3 text-[#128686] hover:bg-[#E7F4F4] rounded-xl transition-all"
                              title="Réinitialiser Mot de Passe"
                            >
                              <Key size={18} />
                            </button>
                          )}
                          <button
                            onClick={() =>
                              handleToggleUserBlock(user.id, user.status)
                            }
                            className={`p-3 rounded-xl transition-all ${
                              user.status === "active"
                                ? "text-red-400 hover:bg-red-50"
                                : "text-green-400 hover:bg-green-50"
                            }`}
                          >
                            {user.status === "active" ? (
                              <Ban size={18} />
                            ) : (
                              <CheckCircle2 size={18} />
                            )}
                          </button>
                          <button
                            onClick={() => handleDeleteUser(user)}
                            className="p-3 text-red-600 hover:bg-red-50 rounded-xl transition-all"
                            title="Supprimer définitivement"
                          >
                            <Trash2 size={18} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <Pagination
              currentPage={userPage}
              totalPages={totalUserPages}
              onPageChange={setUserPage}
              totalItems={filteredUsers.length}
              itemsPerPage={ITEMS_PER_PAGE}
            />
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════
          VIEW: PROMOTIONS (SUPER ADMIN ONLY)
      ══════════════════════════════════════════ */}
      {view === "promotions" && isSuperAdmin && (
        <div className="space-y-8 animate-in fade-in duration-300">
          {/* ── Banner ── */}
          <div className="bg-[#128686] text-white p-8 rounded-[2rem] shadow-xl shadow-[#128686]/20 flex items-center justify-between relative overflow-hidden">
            <div className="relative z-10 max-w-xl">
              <p className="text-[#A9DADA] text-[10px] font-bold uppercase tracking-widest mb-1">
                Programme d'Affiliation & Ambassadeurs
              </p>
              <h3 className="text-3xl sm:text-4xl font-bold tracking-tight">
                Codes Promotionnels
              </h3>
              <p className="text-sm text-[#E7F4F4] mt-2 leading-relaxed">
                Attribuez un code personnalisé aux ambassadeurs partenaires. Chaque nouveau compte vérifié utilisant ce code rapporte 2 points à l'ambassadeur (10 points = 1 FCFA).
              </p>
            </div>
            <div className="relative z-10 hidden sm:flex gap-4">
              <div className="bg-white/10 backdrop-blur-md rounded-2xl p-4 text-center min-w-[110px]">
                <p className="text-[10px] uppercase font-bold text-[#A9DADA]">Codes actifs</p>
                <p className="text-2xl font-bold mt-1">{promoAmbassadors.length}</p>
              </div>
              <div className="bg-white/10 backdrop-blur-md rounded-2xl p-4 text-center min-w-[110px]">
                <p className="text-[10px] uppercase font-bold text-[#A9DADA]">En attente</p>
                <p className="text-2xl font-bold mt-1 text-amber-300">
                  {promoConversionRequests.filter((r) => r.status === "pending").length}
                </p>
              </div>
            </div>
            <Tag size={120} className="text-white/10 absolute -right-6 -bottom-6 -rotate-12 pointer-events-none" />
          </div>

          {/* ── Formulaire d'attribution ── */}
          <div className="bg-white rounded-3xl border border-gray-100 p-6 sm:p-8 shadow-sm space-y-5">
            <div className="flex items-center gap-3 pb-3 border-b border-gray-100">
              <div className="w-10 h-10 rounded-xl bg-[#E7F4F4] text-[#128686] flex items-center justify-center font-bold">
                <Tag size={20} />
              </div>
              <div>
                <h3 className="font-bold text-gray-900 text-lg">Attribuer ou modifier un Code Promo</h3>
                <p className="text-xs text-gray-500 font-medium">Sélectionnez un ambassadeur et définissez son code promotionnel unique.</p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-end">
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2">
                  Ambassadeur
                </label>
                <select
                  value={selectedPromoUserId}
                  onChange={(e) => {
                    const userId = e.target.value;
                    setSelectedPromoUserId(userId);
                    const currentPromo = promoAmbassadors.find((p) => p.user_id === userId);
                    const user = allUsers.find((u) => u.id === userId);
                    setPromoCodeInput(currentPromo?.code || user?.referralCode || "");
                  }}
                  className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm font-medium text-gray-900 bg-white outline-none focus:border-[#128686] focus:ring-2 focus:ring-[#128686]/15"
                >
                  <option value="">Sélectionner un ambassadeur...</option>
                  {allUsers
                    .filter((u) => u.role === UserRole.AMBASSADOR || !u.role)
                    .map((user) => {
                      const hasPromo = promoAmbassadors.some((p) => p.user_id === user.id);
                      return (
                        <option key={user.id} value={user.id}>
                          {user.name || "Sans nom"} {user.email ? `(${user.email})` : ""} {hasPromo ? "★ (A déjà un code)" : ""}
                        </option>
                      );
                    })}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2">
                  Code Promotionnel (3 à 20 caractères)
                </label>
                <input
                  type="text"
                  value={promoCodeInput}
                  onChange={(e) =>
                    setPromoCodeInput(
                      e.target.value
                        .toUpperCase()
                        .replace(/[^A-Z0-9]/g, "")
                        .slice(0, 20),
                    )
                  }
                  placeholder="Ex: SIKA2026, VIPAMBASSADEUR..."
                  className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm font-mono font-bold uppercase text-gray-900 outline-none focus:border-[#128686] focus:ring-2 focus:ring-[#128686]/15"
                />
              </div>

              <div>
                <button
                  type="button"
                  onClick={handleAssignPromoCode}
                  disabled={isSavingPromoCode || !selectedPromoUserId || promoCodeInput.trim().length < 3}
                  className="w-full h-[46px] rounded-xl bg-[#128686] hover:bg-[#0E6B6B] text-white font-bold text-xs uppercase tracking-widest flex items-center justify-center gap-2 transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-md shadow-[#128686]/20"
                >
                  {isSavingPromoCode ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <Tag size={16} />
                  )}
                  {isSavingPromoCode ? "Enregistrement..." : "Attribuer le code"}
                </button>
              </div>
            </div>
          </div>

          {/* ── Demandes de Conversion de Points ── */}
          <div className="bg-white rounded-3xl border border-gray-100 p-6 sm:p-8 shadow-sm space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-gray-900 text-lg flex items-center gap-2">
                  <CreditCard size={18} className="text-[#128686]" />
                  Demandes de conversion de points
                </h3>
                <p className="text-xs text-gray-500 font-medium mt-0.5">
                  Les ambassadeurs convertissent leurs points promotionnels en FCFA vers leur solde.
                </p>
              </div>
              <span className="bg-amber-50 text-amber-700 text-xs font-bold px-3 py-1 rounded-full border border-amber-200">
                {promoConversionRequests.filter((r) => r.status === "pending").length} en attente
              </span>
            </div>

            {promoConversionRequests.length === 0 ? (
              <div className="py-12 border border-dashed border-gray-200 rounded-2xl text-center text-gray-400 text-sm">
                Aucune demande de conversion de points pour le moment.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="bg-gray-50/50 text-gray-400 text-[10px] uppercase font-bold tracking-widest border-b border-gray-100">
                    <tr>
                      <th className="px-6 py-4">Ambassadeur</th>
                      <th className="px-6 py-4">Points</th>
                      <th className="px-6 py-4">Montant FCFA</th>
                      <th className="px-6 py-4">Date</th>
                      <th className="px-6 py-4">Statut</th>
                      <th className="px-6 py-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 text-sm">
                    {promoConversionRequests.map((request) => {
                      const user = userById.get(request.user_id);
                      return (
                        <tr key={request.id} className="hover:bg-gray-50/40 transition-colors">
                          <td className="px-6 py-4">
                            <p className="font-bold text-gray-900">{user?.name || "Ambassadeur inconnu"}</p>
                            <p className="text-xs text-gray-400">{user?.email || request.user_id}</p>
                          </td>
                          <td className="px-6 py-4 font-bold text-gray-800">
                            {request.points?.toLocaleString()} pts
                          </td>
                          <td className="px-6 py-4 font-bold text-[#128686]">
                            {Number(request.amount_fcfa || 0).toLocaleString()} FCFA
                          </td>
                          <td className="px-6 py-4 text-xs text-gray-500">
                            {formatDate(request.created_at)}
                          </td>
                          <td className="px-6 py-4">
                            <span
                              className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest ${
                                request.status === "approved"
                                  ? "bg-green-100 text-green-700"
                                  : request.status === "rejected"
                                    ? "bg-red-100 text-red-700"
                                    : "bg-amber-100 text-amber-700"
                              }`}
                            >
                              {request.status === "approved"
                                ? "Validée"
                                : request.status === "rejected"
                                  ? "Refusée"
                                  : "En attente"}
                            </span>
                          </td>
                          <td className="px-6 py-4 text-right">
                            {request.status === "pending" ? (
                              <div className="flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleReviewPromoConversion(request.id, "approved")}
                                  className="inline-flex items-center gap-1 bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold transition-all shadow-sm"
                                >
                                  <Check size={14} /> Valider
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleReviewPromoConversion(request.id, "rejected")}
                                  className="inline-flex items-center gap-1 bg-red-600 hover:bg-red-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold transition-all shadow-sm"
                                >
                                  <X size={14} /> Refuser
                                </button>
                              </div>
                            ) : (
                              <span className="text-xs text-gray-400 font-medium">Traitée</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* ── Liste des codes promo actifs ── */}
          <div className="bg-white rounded-3xl border border-gray-100 p-6 sm:p-8 shadow-sm space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="font-bold text-gray-900 text-lg flex items-center gap-2">
                  <Tag size={18} className="text-[#128686]" />
                  Codes Promotionnels Actifs ({promoAmbassadors.length})
                </h3>
                <p className="text-xs text-gray-500 font-medium mt-0.5">
                  Liste des ambassadeurs autorisés à diffuser un code promotionnel.
                </p>
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={15} />
                <input
                  type="text"
                  placeholder="Filtrer nom ou code..."
                  value={promoSearchTerm}
                  onChange={(e) => setPromoSearchTerm(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-xs border border-gray-200 rounded-xl outline-none focus:border-[#128686]"
                />
              </div>
            </div>

            {promoAmbassadors.length === 0 ? (
              <div className="py-12 border border-dashed border-gray-200 rounded-2xl text-center text-gray-400 text-sm">
                Aucun code promotionnel attribué pour le moment.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="bg-gray-50/50 text-gray-400 text-[10px] uppercase font-bold tracking-widest border-b border-gray-100">
                    <tr>
                      <th className="px-6 py-4">Ambassadeur</th>
                      <th className="px-6 py-4">Code Promo</th>
                      <th className="px-6 py-4">Attribué le</th>
                      <th className="px-6 py-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 text-sm">
                    {promoAmbassadors
                      .filter((p) => {
                        const user = userById.get(p.user_id);
                        const search = promoSearchTerm.toLowerCase();
                        return (
                          !promoSearchTerm ||
                          (p.code || "").toLowerCase().includes(search) ||
                          (user?.name || "").toLowerCase().includes(search) ||
                          (user?.email || "").toLowerCase().includes(search)
                        );
                      })
                      .map((promo) => {
                        const user = userById.get(promo.user_id);
                        return (
                          <tr key={promo.user_id} className="hover:bg-gray-50/40 transition-colors">
                            <td className="px-6 py-4">
                              <p className="font-bold text-gray-900">{user?.name || "Ambassadeur"}</p>
                              <p className="text-xs text-gray-400">{user?.email || promo.user_id}</p>
                            </td>
                            <td className="px-6 py-4">
                              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#E7F4F4] text-[#0E6B6B] font-mono font-bold text-sm tracking-wider border border-[#128686]/20">
                                <Tag size={13} className="text-[#128686]" />
                                {promo.code}
                              </span>
                            </td>
                            <td className="px-6 py-4 text-xs text-gray-500">
                              {formatDate(promo.created_at)}
                            </td>
                            <td className="px-6 py-4 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedPromoUserId(promo.user_id);
                                  setPromoCodeInput(promo.code || "");
                                  window.scrollTo({ top: 0, behavior: "smooth" });
                                }}
                                className="inline-flex items-center gap-1 text-[#128686] hover:text-[#0A4F50] text-xs font-bold px-3 py-1.5 rounded-lg hover:bg-[#E7F4F4] transition-all"
                              >
                                <Pencil size={13} />
                                Modifier
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════
          VIEW: PAYOUTS / FINANCES (SUPER ADMIN ONLY)
      ══════════════════════════════════════════ */}
      {view === "payouts" && isSuperAdmin && (
        <div className="space-y-8">
          {/* Section: Rentabilité Totale */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
            <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100 flex items-center gap-4">
              <div className="bg-[#E7F4F4] text-[#128686] p-4 rounded-2xl">
                <CreditCard size={24} />
              </div>
              <div>
                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">
                  Revenus (Campagnes)
                </p>
                <p className="text-xl font-bold text-gray-900 leading-none">
                  {financialStats.totalRevenue.toLocaleString()} F
                </p>
              </div>
            </div>
            <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100 flex items-center gap-4">
              <div className="bg-orange-50 text-orange-600 p-4 rounded-2xl">
                <Banknote size={24} />
              </div>
              <div>
                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">
                  Reversé (Users)
                </p>
                <p className="text-xl font-bold text-gray-900 leading-none">
                  {financialStats.totalPayouts.toLocaleString()} F
                </p>
              </div>
            </div>
            <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100 flex items-center gap-4">
              <div className="bg-red-50 text-red-600 p-4 rounded-2xl">
                <Wallet size={24} />
              </div>
              <div>
                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">
                  Dette (Soldes)
                </p>
                <p className="text-xl font-bold text-gray-900 leading-none">
                  {financialStats.totalDebt.toLocaleString()} F
                </p>
              </div>
            </div>
            <div
              className={`p-6 rounded-3xl shadow-xl flex items-center gap-4 border ${financialStats.netProfit >= 0 ? "bg-emerald-600 border-emerald-500 shadow-emerald-100" : "bg-red-600 border-red-500 shadow-red-100"}`}
            >
              <div className="bg-white/20 text-white p-4 rounded-2xl">
                <Activity size={24} />
              </div>
              <div>
                <p className="text-[10px] font-bold text-white/70 uppercase tracking-widest mb-1">
                  Profit Net Estimé
                </p>
                <p className="text-xl font-bold text-white leading-none">
                  {financialStats.netProfit.toLocaleString()} F
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-8">
            {/* Top 10 Earners */}
            <div className="xl:col-span-2 bg-white rounded-[2.5rem] shadow-sm border border-gray-100 overflow-hidden">
              <div className="p-8 border-b border-gray-50 bg-gray-50/20 flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-gray-900 tracking-tight">
                    Top 10 des Ambassadeurs
                  </h3>
                  <p className="text-xs text-gray-400 font-medium mt-1">
                    Classés par gains totaux générés
                  </p>
                </div>
                <div className="bg-[#D9ECEC] text-[#0E6B6B] px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-widest">
                  Performances
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="bg-gray-50/50 text-gray-400 text-[10px] uppercase font-bold tracking-widest">
                    <tr>
                      <th className="px-8 py-6">Rang</th>
                      <th className="px-8 py-6">Utilisateur</th>
                      <th className="px-8 py-6">Gains Totaux</th>
                      <th className="px-8 py-6">Solde Actuel</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {topEarners.map((user, index) => (
                      <tr
                        key={user.id}
                        className="hover:bg-gray-50/30 transition-colors"
                      >
                        <td className="px-8 py-6">
                          <span
                            className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold ${index === 0 ? "bg-yellow-100 text-yellow-700" : index === 1 ? "bg-gray-100 text-gray-600" : index === 2 ? "bg-orange-100 text-orange-700" : "bg-gray-50 text-gray-400"}`}
                          >
                            {index + 1}
                          </span>
                        </td>
                        <td className="px-8 py-6">
                          <p className="font-bold text-gray-900">{user.name}</p>
                          <p className="text-xs text-gray-400">{user.email}</p>
                        </td>
                        <td className="px-8 py-6 font-bold text-emerald-600">
                          {user.totalEarned?.toLocaleString() || 0} F
                        </td>
                        <td className="px-8 py-6 font-bold text-gray-600">
                          {user.balance?.toLocaleString() || 0} F
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Aide-mémoire Finance */}
            <div className="bg-[#0B3A44] rounded-[2.5rem] h-96 p-8 text-white space-y-8 relative overflow-hidden shadow-2xl">
              <div className="relative z-10">
                <h3 className="text-2xl font-bold mb-6 leading-tight">
                  Comprendre vos Finances
                </h3>
                <div className="space-y-6">
                  <div className="space-y-2">
                    <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#7FD1D1]">
                      Formule Profit
                    </p>
                    <p className="text-sm font-medium text-[#A9DADA] leading-relaxed">
                      Votre profit net est calculé ainsi : <br />
                      <span className="font-bold text-white">
                        (Budget total des campagnes)
                      </span>{" "}
                      <br />
                      <span className="text-[#7FD1D1]">
                        - (Somme des retraits validés)
                      </span>{" "}
                      <br />
                      <span className="text-[#7FD1D1]">
                        - (Soldes actuels des utilisateurs)
                      </span>
                    </p>
                  </div>
                  <div className="pt-6 border-t border-[#128686]/20 space-y-4">
                    <div className="flex items-center gap-4">
                      <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center text-[#7FD1D1]">
                        <RefreshCcw size={20} />
                      </div>
                      <p className="text-xs font-bold">
                        Mise à jour en temps réel à chaque transaction.
                      </p>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center text-[#7FD1D1]">
                        <ShieldCheck size={20} />
                      </div>
                      <p className="text-xs font-bold">
                        Données sécurisées et synchronisées avec Firestore.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
              <Activity
                size={150}
                className="absolute -right-10 -bottom-10 text-white/5 rotate-12"
              />
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════
          VIEW: WITHDRAWALS
      ══════════════════════════════════════════ */}
      {view === "withdrawals" && (
        <div className="space-y-6">
          {/* Stat Cards — 3 frères dans le grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100 flex items-center gap-4">
              <div className="bg-yellow-200 text-yellow-600 p-4 rounded-2xl">
                <Clock size={24} />
              </div>
              <div>
                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">
                  En Attente
                </p>
                <p className="text-xl font-bold text-gray-900 leading-none">
                  {
                    allPayouts.filter(
                      (p) => normalizePayoutStatus(p.status) === "pending",
                    ).length
                  }
                </p>
              </div>
            </div>
            <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100 flex items-center gap-4">
              <div className="bg-green-200 text-green-600 p-4 rounded-2xl">
                <CheckCircle2 size={24} />
              </div>
              <div>
                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">
                  Validés
                </p>
                <p className="text-xl font-bold text-gray-900 leading-none">
                  {
                    allPayouts.filter(
                      (p) => normalizePayoutStatus(p.status) === "completed",
                    ).length
                  }
                </p>
              </div>
            </div>
            <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100 flex items-center gap-4">
              <div className="bg-red-200 text-red-600 p-4 rounded-2xl">
                <X size={24} />
              </div>
              <div>
                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">
                  Rejetés
                </p>
                <p className="text-xl font-bold text-gray-900 leading-none">
                  {
                    allPayouts.filter(
                      (p) => normalizePayoutStatus(p.status) === "failed",
                    ).length
                  }
                </p>
              </div>
            </div>
          </div>

          {/* Table des retraits */}
          <div className="bg-white rounded-[2.5rem] shadow-sm border border-gray-100 overflow-hidden">
            <div className="p-8 border-b border-gray-50 bg-gray-50/20 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <h3 className="font-bold text-gray-900 tracking-tight flex items-center gap-3">
                <Wallet className="text-[#128686]" />
                Demandes de Retraits
              </h3>

              <div className="flex flex-wrap items-center gap-3">
                <div className="relative">
                  <Search
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                    size={14}
                  />
                  <input
                    type="text"
                    placeholder="Nom ou téléphone..."
                    value={withdrawalSearch}
                    onChange={(e) => setWithdrawalSearch(e.target.value)}
                    className="pl-9 pr-4 py-2 bg-gray-50 border border-gray-100 rounded-xl text-xs font-bold focus:ring-2 focus:ring-[#128686] outline-none w-48"
                  />
                </div>

                <select
                  value={withdrawalStatusFilter}
                  onChange={(e) =>
                    setWithdrawalStatusFilter(e.target.value as any)
                  }
                  className="px-3 py-2 bg-gray-50 border border-gray-100 rounded-xl text-[10px] font-bold uppercase tracking-widest outline-none focus:ring-2 focus:ring-[#128686]"
                >
                  <option value="pending">En attente</option>
                  <option value="completed">Validés</option>
                  <option value="failed">Rejetés</option>
                  <option value="all">Tous</option>
                </select>

                <select
                  value={operatorFilter}
                  onChange={(e) => setOperatorFilter(e.target.value as any)}
                  className="px-3 py-2 bg-gray-50 border border-gray-100 rounded-xl text-[10px] font-bold uppercase tracking-widest outline-none focus:ring-2 focus:ring-[#128686]"
                >
                  <option value="all">Tous Opérateurs</option>
                  <option value="yas">TMoney (YAS)</option>
                  <option value="moov">Moov Money</option>
                </select>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="bg-gray-50/50 text-gray-400 text-[10px] uppercase font-bold tracking-widest">
                  <tr>
                    <th className="px-8 py-6">Ambassadeur</th>
                    <th className="px-8 py-6">Montant</th>
                    <th className="px-8 py-6">Opérateur</th>
                    <th className="px-8 py-6">Téléphone</th>
                    <th className="px-8 py-6">Date</th>
                    <th className="px-8 py-6">Statut</th>
                    <th className="px-8 py-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {paginatedWithdrawals.map((payout) => {
                    const payoutStatus = normalizePayoutStatus(payout.status);
                    return (
                      <tr
                        key={payout.id}
                        className="hover:bg-gray-50/30 transition-colors"
                      >
                        <td className="px-8 py-6">
                          <p className="font-bold text-gray-900 leading-none">
                            {payout.userName}
                          </p>
                        </td>
                        <td className="px-8 py-6 font-bold text-gray-900">
                          {payout.amount.toLocaleString()} FCFA
                        </td>
                        <td className="px-8 py-6">
                          <span
                            className={`px-3 py-1 rounded-lg text-[9px] font-bold uppercase tracking-widest ${
                              payout.provider === "yas"
                                ? "bg-[#D9ECEC] text-[#0E6B6B]"
                                : payout.provider === "moov"
                                  ? "bg-orange-100 text-orange-700"
                                  : "bg-gray-100 text-gray-600"
                            }`}
                          >
                            {payout.provider === "yas"
                              ? "TMoney (YAS)"
                              : payout.provider === "moov"
                                ? "Moov Money"
                                : payout.provider}
                          </span>
                        </td>
                        <td className="px-8 py-6 text-sm text-gray-500 font-medium">
                          {payout.phone}
                        </td>
                        <td className="px-8 py-6 text-xs text-gray-500 font-medium">
                          {formatDate(payout.createdAt || payout.date)}
                        </td>
                        <td className="px-8 py-6">
                          <span
                            className={`px-3 py-1 rounded-full text-[9px] font-bold uppercase tracking-widest ${
                              payoutStatus === "completed"
                                ? "bg-green-100 text-green-700"
                                : payoutStatus === "pending"
                                  ? "bg-yellow-100 text-yellow-700"
                                  : "bg-red-100 text-red-700"
                            }`}
                          >
                            {payoutStatus}
                          </span>
                        </td>
                        <td className="px-8 py-6 text-right">
                          {payoutStatus === "pending" && (
                            <div className="flex items-center justify-end gap-2">
                              <button
                                disabled={processingWithdrawals.has(payout.id)}
                                onClick={() => {
                                  openConfirmModal(
                                    {
                                      variant: "success",
                                      title: "Valider le retrait ?",
                                      message: `Confirmer le virement de ${payout.amount.toLocaleString()} FCFA vers ${payout.phone} (${payout.provider === "yas" ? "YAS" : payout.provider === "moov" ? "MOOV" : payout.provider || "opérateur"}) ?`,
                                      confirmLabel: "Valider",
                                      cancelLabel: "Annuler",
                                    },
                                    async () => {
                                      setProcessingWithdrawals((prev) =>
                                        new Set(prev).add(payout.id),
                                      );
                                      try {
                                        const res =
                                          await gomboAdminApproveWithdrawal({
                                            withdrawalId: payout.id,
                                          });
                                        if (res.success) {
                                          showFeedback(
                                            "Retrait validé et virement effectué !",
                                          );
                                        } else {
                                          showFeedback(
                                            "Erreur lors du virement Gombo Plus",
                                            "error",
                                          );
                                        }
                                      } catch (e: any) {
                                        console.error(e);
                                        showFeedback(
                                          `Erreur: ${e?.message || "Inconnue"}`,
                                          "error",
                                        );
                                      } finally {
                                        setProcessingWithdrawals((prev) => {
                                          const next = new Set(prev);
                                          next.delete(payout.id);
                                          return next;
                                        });
                                      }
                                    },
                                  );
                                }}
                                className="p-2 bg-green-50 text-green-600 hover:bg-green-100 rounded-xl transition-all disabled:opacity-50"
                                title="Valider le retrait (Gombo Plus)"
                              >
                                {processingWithdrawals.has(payout.id) ? (
                                  <Loader2 size={18} className="animate-spin" />
                                ) : (
                                  <CheckCircle2 size={18} />
                                )}
                              </button>
                              <button
                                disabled={processingWithdrawals.has(payout.id)}
                                onClick={() => {
                                  openConfirmModal(
                                    {
                                      variant: "danger",
                                      title: "Rejeter le retrait ?",
                                      message: `Rejeter la demande de ${payout.amount.toLocaleString()} FCFA vers ${payout.phone} ? (Remboursement automatique si le solde a été débité)`,
                                      confirmLabel: "Rejeter",
                                      cancelLabel: "Annuler",
                                    },
                                    async () => {
                                      setProcessingWithdrawals((prev) =>
                                        new Set(prev).add(payout.id),
                                      );
                                      try {
                                        const res =
                                          await gomboAdminRejectWithdrawal({
                                            withdrawalId: payout.id,
                                          });
                                        if (res.success) {
                                          showFeedback(
                                            "Retrait rejeté (remboursement effectué si débité).",
                                          );
                                        } else {
                                          showFeedback(
                                            "Erreur lors du rejet",
                                            "error",
                                          );
                                        }
                                      } catch (e: any) {
                                        console.error(e);
                                        showFeedback(
                                          `Erreur: ${e?.message || "Inconnue"}`,
                                          "error",
                                        );
                                      } finally {
                                        setProcessingWithdrawals((prev) => {
                                          const next = new Set(prev);
                                          next.delete(payout.id);
                                          return next;
                                        });
                                      }
                                    },
                                  );
                                }}
                                className="p-2 bg-red-50 text-red-600 hover:bg-red-100 rounded-xl transition-all disabled:opacity-50"
                                title="Rejeter le retrait"
                              >
                                <X size={18} />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {allPayouts.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-8 py-12 text-center">
                        <p className="text-gray-400 font-bold uppercase text-xs tracking-widest">
                          Aucune demande de retrait
                        </p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <Pagination
              currentPage={withdrawalPage}
              totalPages={totalWithdrawalPages}
              onPageChange={setWithdrawalPage}
              totalItems={allPayouts.length}
              itemsPerPage={ITEMS_PER_PAGE}
            />
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════
          VIEW: CAMPAIGN PAYMENTS (SUPER ADMIN ONLY)
      ══════════════════════════════════════════ */}
      {view === "campaignPayments" && isSuperAdmin && (
        <div className="space-y-6">
          {/* Stat Cards */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
            <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100 flex items-center gap-4">
              <div className="bg-yellow-200 text-yellow-600 p-4 rounded-2xl">
                <Clock size={24} />
              </div>
              <div>
                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">
                  En Attente
                </p>
                <p className="text-xl font-bold text-gray-900 leading-none">
                  {
                    allCampaigns.filter(
                      (c) =>
                        c.paymentStatus === "pending_payment" ||
                        c.paymentStatus === undefined,
                    ).length
                  }
                </p>
              </div>
            </div>
            <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100 flex items-center gap-4">
              <div className="bg-green-200 text-green-600 p-4 rounded-2xl">
                <CheckCircle2 size={24} />
              </div>
              <div>
                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">
                  Confirmés
                </p>
                <p className="text-xl font-bold text-gray-900 leading-none">
                  {
                    allCampaigns.filter((c) => c.paymentStatus === "paid")
                      .length
                  }
                </p>
              </div>
            </div>

            <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100 flex items-center gap-4">
              <div className="bg-red-200 text-red-600 p-4 rounded-2xl">
                <X size={24} />
              </div>
              <div>
                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">
                  Annulés
                </p>
                <p className="text-xl font-bold text-gray-900 leading-none">
                  {
                    allCampaigns.filter((c) => c.paymentStatus === "failed")
                      .length
                  }
                </p>
              </div>
            </div>
            <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100 flex items-center gap-4">
              <div className="bg-[#D9ECEC] text-[#128686] p-4 rounded-2xl">
                <CreditCard size={24} />
              </div>
              <div>
                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">
                  Total Budget
                </p>
                <p className="text-xl font-bold text-gray-900 leading-none">
                  {allCampaigns
                    .reduce((acc, c) => acc + (c.totalBudget || 0), 0)
                    .toLocaleString()}{" "}
                  F
                </p>
              </div>
            </div>
          </div>

          {/* Table des paiements */}
          <div className="bg-white rounded-[2.5rem] shadow-sm border border-gray-100 overflow-hidden">
            <div className="p-8 border-b border-gray-50 bg-gray-50/20">
              <h3 className="font-bold text-gray-900 tracking-tight flex items-center gap-3">
                <CreditCard className="text-[#128686]" />
                Paiements des Campagnes Utilisateurs
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="bg-gray-50/50 text-gray-400 text-[10px] uppercase font-bold tracking-widest">
                  <tr>
                    <th className="px-8 py-6">Campagne</th>
                    <th className="px-8 py-6">Annonceur</th>
                    <th className="px-8 py-6">Budget</th>
                    <th className="px-8 py-6">Pack</th>
                    <th className="px-8 py-6">Date Création</th>
                    <th className="px-8 py-6">Statut Paiement</th>
                    <th className="px-8 py-6">Reference de Transaction</th>
                    {/* <th className="px-8 py-6 text-right">Actions</th> */}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {paginatedCampaignPayments.map((campaign) => {
                    const advertiser = campaign.advertiserId
                      ? userById.get(campaign.advertiserId)
                      : undefined;
                    const advertiserName =
                      campaign.advertiserName ||
                      advertiser?.name ||
                      "Annonceur";
                    const advertiserPhone =
                      campaign.advertiserPhone || advertiser?.momoNumber || "-";

                    return (
                      <tr
                        key={campaign.id}
                        className="hover:bg-gray-50/30 transition-colors"
                      >
                        <td className="px-8 py-6">
                          <div className="flex items-center gap-3">
                            <img
                              src={campaign.imageUrl || "/placeholder.png"}
                              alt=""
                              className="w-10 h-10 rounded-lg object-cover bg-gray-100"
                            />
                            <p className="font-bold text-gray-900 leading-tight">
                              {campaign.title}
                            </p>
                          </div>
                        </td>
                        <td className="px-8 py-6">
                          <p className="text-sm text-gray-500 font-medium">
                            {advertiserName}
                          </p>
                          <p className="text-xs text-gray-400">
                            {advertiserPhone}
                          </p>
                        </td>
                        <td className="px-8 py-6 font-bold text-gray-900">
                          {campaign.totalBudget.toLocaleString()} F
                        </td>
                        <td className="px-8 py-6">
                          <span className="px-3 py-1 rounded-lg text-[9px] font-bold uppercase tracking-widest bg-[#D9ECEC] text-[#0E6B6B]">
                            {campaign.budgetPack || "Standard"}
                          </span>
                        </td>
                        <td className="px-8 py-6 text-xs text-gray-500 font-medium">
                          {formatDate(campaign.createdAt)}
                        </td>
                        <td className="px-8 py-6">
                          <span
                            className={`px-3 py-1 rounded-full text-[9px] font-bold uppercase tracking-widest ${
                              campaign.paymentStatus === "paid"
                                ? "bg-green-100 text-green-700"
                                : campaign.paymentStatus === "failed"
                                  ? "bg-red-100 text-red-700"
                                  : "bg-yellow-100 text-yellow-700"
                            }`}
                          >
                            {campaign.paymentStatus || "pending"}
                          </span>
                        </td>
                        <td className="px-8 py-6">
                          <p className="text-xs font-bold text-gray-500">
                            {campaign.paymentReference || "—"}
                          </p>
                        </td>
                        {/* Actions placeholder - migrated to Supabase */}
                      </tr>
                    );
                  })}
                  {allCampaigns.filter(
                    (c) => c.createdBy === "user" || c.createdBy === undefined,
                  ).length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-8 py-12 text-center">
                        <p className="text-gray-400 font-bold uppercase text-xs tracking-widest">
                          Aucune campagne utilisateur en attente
                        </p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <Pagination
              currentPage={campaignPaymentPage}
              totalPages={totalCampaignPaymentPages}
              onPageChange={setCampaignPaymentPage}
              totalItems={campaignPaymentsList.length}
              itemsPerPage={ITEMS_PER_PAGE}
            />
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════
          VIEW: GOMBO CHECKER
      ══════════════════════════════════════════ */}
      {view === "gomboChecker" && (
        <div className="max-w-4xl mx-auto space-y-8">
          <div className="bg-white rounded-[2.5rem] shadow-sm border border-gray-100 p-8 md:p-12 overflow-hidden">
            <div className="flex flex-col items-center text-center mb-10">
              <div className="bg-[#E7F4F4] p-6 rounded-3xl text-[#128686] mb-6">
                <ShieldCheck size={48} />
              </div>
              <h3 className="text-2xl font-bold text-gray-900 mb-2">
                Vérificateur de Statut GomboPlus
              </h3>
              <p className="text-gray-500 max-w-md font-medium">
                Saisissez une référence de transaction pour interroger
                directement l'API GomboPlus et voir les détails.
              </p>
            </div>

            <div className="max-w-xl mx-auto space-y-4">
              <div className="relative">
                <Search
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400"
                  size={20}
                />
                <input
                  type="text"
                  placeholder="Ex: TXN_20241002_001 ou CMP-..."
                  value={gomboRefInput}
                  onChange={(e) => setGomboRefInput(e.target.value)}
                  className="w-full pl-12 pr-4 py-4.5 bg-gray-50 border border-gray-100 rounded-2xl text-base font-bold focus:ring-2 focus:ring-[#128686] outline-none shadow-sm"
                />
              </div>
              <button
                onClick={handleManualGomboCheck}
                disabled={isCheckingGombo || !gomboRefInput.trim()}
                className="w-full h-10 bg-[#128686] text-white py-4.5 rounded-2xl font-bold uppercase text-xs tracking-widest shadow-xl shadow-[#128686]/20 flex items-center justify-center gap-3 active:scale-95 transition-all disabled:opacity-50"
              >
                {isCheckingGombo ? (
                  <Loader2 className="animate-spin" size={20} />
                ) : (
                  <Zap size={20} />
                )}
                {isCheckingGombo
                  ? "Vérification en cours..."
                  : "Vérifier le statut"}
              </button>
            </div>
          </div>

          {gomboCheckResult && (
            <div className="bg-white rounded-[2.5rem] shadow-sm border border-gray-100 overflow-hidden animate-in fade-in slide-in-from-top-4 duration-500">
              <div className="p-8 border-b border-gray-50 bg-gray-50/20 flex items-center justify-between">
                <h3 className="font-bold text-gray-900 tracking-tight flex items-center gap-3">
                  <Activity className="text-[#128686]" />
                  Détails de la Transaction
                </h3>
                <span
                  className={`px-4 py-1.5 rounded-full text-xs font-bold uppercase tracking-widest ${
                    ["completed", "success", "successful"].includes(
                      String(gomboCheckResult.status || "").toLowerCase(),
                    )
                      ? "bg-green-100 text-green-700"
                      : ["failed", "rejected", "error"].includes(
                            String(gomboCheckResult.status || "").toLowerCase(),
                          )
                        ? "bg-red-100 text-red-700"
                        : "bg-yellow-100 text-yellow-700"
                  }`}
                >
                  {gomboCheckResult.status || "Inconnu"}
                </span>
              </div>

              <div className="p-8 grid grid-cols-1 md:grid-cols-2 gap-8">
                <div className="space-y-6">
                  <div>
                    <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">
                      Référence
                    </p>
                    <p className="text-lg font-bold text-gray-900 break-all">
                      {gomboCheckResult.reference ||
                        gomboCheckResult.transaction_reference ||
                        gomboRefInput}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">
                      Montant
                    </p>
                    <p className="text-2xl font-bold text-gray-900">
                      {gomboCheckResult.amount?.toLocaleString() || "—"} F
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">
                      Opérateur
                    </p>
                    <p className="text-lg font-bold text-gray-900 uppercase">
                      {gomboCheckResult.operator || "—"}
                    </p>
                  </div>
                </div>

                <div className="space-y-6">
                  <div>
                    <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">
                      Message API
                    </p>
                    <p className="text-sm font-bold text-gray-600 bg-gray-50 p-4 rounded-xl border border-gray-100">
                      {gomboCheckResult.message ||
                        "Aucun message retourné par l'API."}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">
                      Date
                    </p>
                    <p className="text-lg font-bold text-gray-900">
                      {gomboCheckResult.created_at
                        ? new Date(gomboCheckResult.created_at).toLocaleString()
                        : "—"}
                    </p>
                  </div>
                  {gomboCheckResult.recipient_number && (
                    <div>
                      <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">
                        Numéro Client
                      </p>
                      <p className="text-lg font-bold text-gray-900">
                        {gomboCheckResult.recipient_number}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              <div className="p-8 bg-gray-50/50 border-t border-gray-50">
                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-3">
                  Réponse JSON Brute
                </p>
                <pre className="bg-gray-900 text-green-400 p-6 rounded-2xl text-xs overflow-x-auto font-mono shadow-inner leading-relaxed">
                  {JSON.stringify(gomboCheckResult, null, 2)}
                </pre>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════
          VIEW: PUSH BROADCAST (ONE SIGNAL)
      ══════════════════════════════════════════ */}
      {view === "pushBroadcast" && isSuperAdmin && (
        <div className="max-w-6xl mx-auto space-y-6">
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-5 sm:p-7 overflow-hidden">
            <div className="flex flex-col gap-4 border-b border-gray-100 pb-6 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[#128686]">
                  <Radio size={14} /> Diffusion instantanée
                </div>
                <h3 className="text-2xl font-bold text-gray-900">
                  Composer une notification
                </h3>
                <p className="mt-1 text-sm text-gray-500">
                  OneSignal · Push web et mobile
                </p>
              </div>
              <div className="inline-flex w-fit items-center gap-2 rounded-md border border-[#128686]/20 bg-[#E7F4F4] px-3 py-2 text-xs font-semibold text-[#0E6B6B]">
                <span className="h-2 w-2 rounded-full bg-emerald-500" /> Canal
                push
              </div>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!pushTitle.trim() || !pushMessage.trim()) {
                  showFeedback(
                    "Veuillez spécifier un titre et un message.",
                    "error",
                  );
                  return;
                }
                setIsSendingPush(true);
                try {
                  const res = await sendPushNotification({
                    title: pushTitle.trim(),
                    message: pushMessage.trim(),
                    url: pushUrl.trim(),
                    segment: pushSegment,
                  });
                  if (res.success) {
                    showFeedback(
                      "Notification push diffusée avec succès ! 🎉",
                      "success",
                    );
                    setPushTitle("");
                    setPushMessage("");
                  } else {
                    showFeedback(
                      `Échec d'envoi : ${res.error || "Vérifiez la configuration OneSignal."}`,
                      "error",
                    );
                  }
                } catch (err: any) {
                  showFeedback(
                    `Erreur : ${err?.message || "Inconnue"}`,
                    "error",
                  );
                } finally {
                  setIsSendingPush(false);
                }
              }}
              className="mx-auto max-w-5xl space-y-6 pt-6"
            >
              <div className="border-b border-gray-100 pb-6">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <label className="text-xs font-bold uppercase tracking-widest text-gray-500">
                    Modèles rapides
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setPushTitle("");
                      setPushMessage("");
                      setPushUrl("/app/marketplace");
                      setPushSegment("Total Subscriptions");
                    }}
                    className="text-xs font-semibold text-gray-500 transition-colors hover:text-[#128686]"
                  >
                    Réinitialiser
                  </button>
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  <button
                    type="button"
                    onClick={() => {
                      setPushTitle("⏰ Rappel Preuve 24h");
                      setPushMessage(
                        "N'oubliez pas de soumettre vos preuves de partage avant l'échéance des 24h pour valider vos gains !",
                      );
                      setPushUrl("https://www.sika-ads.com/app/tasks");
                      setPushSegment("Total Subscriptions");
                    }}
                    className="min-h-16 rounded-md border border-[#128686]/20 bg-[#E7F4F4] px-3 text-left text-xs font-bold text-[#0E6B6B] transition-colors hover:border-[#128686]/40 hover:bg-[#D9ECEC]"
                  >
                    ⏰ Rappel Preuve 24h
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPushTitle("🚀 Nouvelles Campagnes Disponibles !");
                      setPushMessage(
                        "De nouvelles campagnes rémunérées viennent d'être publiées. Venez vite les partager !",
                      );
                      setPushUrl("https://www.sika-ads.com/app/marketplace");
                      setPushSegment("Ambassadors");
                    }}
                    className="min-h-16 rounded-md border border-emerald-200 bg-emerald-50 px-3 text-left text-xs font-bold text-emerald-700 transition-colors hover:border-emerald-300 hover:bg-emerald-100"
                  >
                    🚀 Nouvelles Campagnes
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPushTitle("💰 Vos gains vous attendent");
                      setPushMessage(
                        "Connectez-vous sur SikaAds Togo pour suivre votre solde et demander vos retraits Mobile Money.",
                      );
                      setPushUrl("https://www.sika-ads.com/app/wallet");
                      setPushSegment("Ambassadors");
                    }}
                    className="min-h-16 rounded-md border border-amber-200 bg-amber-50 px-3 text-left text-xs font-bold text-amber-700 transition-colors hover:border-amber-300 hover:bg-amber-100"
                  >
                    💰 Rappel Gains
                  </button>
                </div>
              </div>

              {/* Titre */}
              <div>
                <div className="mb-2 flex items-center justify-between gap-3">
                  <label className="text-xs font-bold text-gray-700 uppercase tracking-wider">
                    Titre du Push <span className="text-red-500">*</span>
                  </label>
                  <span className="text-xs font-medium text-gray-400">
                    {pushTitle.length}/65
                  </span>
                </div>
                <input
                  type="text"
                  required
                  maxLength={65}
                  placeholder="Ex: Nouvelle opportunité disponible"
                  value={pushTitle}
                  onChange={(e) => setPushTitle(e.target.value)}
                  className="w-full rounded-md border border-gray-200 bg-white px-3 py-3 text-sm font-semibold text-gray-900 placeholder:text-gray-400 focus:border-[#128686] focus:ring-2 focus:ring-[#128686]/15"
                />
              </div>

              {/* Message */}
              <div>
                <div className="mb-2 flex items-center justify-between gap-3">
                  <label className="text-xs font-bold text-gray-700 uppercase tracking-wider">
                    Message du Push <span className="text-red-500">*</span>
                  </label>
                  <span className="text-xs font-medium text-gray-400">
                    {pushMessage.length}/180
                  </span>
                </div>
                <textarea
                  required
                  rows={5}
                  maxLength={180}
                  placeholder="Rédigez le texte de votre notification..."
                  value={pushMessage}
                  onChange={(e) => setPushMessage(e.target.value)}
                  className="w-full resize-none rounded-md border border-gray-200 bg-white px-3 py-3 text-sm font-medium text-gray-900 placeholder:text-gray-400 focus:border-[#128686] focus:ring-2 focus:ring-[#128686]/15"
                />
              </div>

              {/* URL de redirection */}
              <div className="grid grid-cols-1 gap-5 border-y border-gray-100 py-6 md:grid-cols-2">
                <div>
                  <label className="text-xs font-bold text-gray-700 uppercase tracking-wider block mb-2">
                    Lien au Clic (URL)
                  </label>
                  <div className="relative">
                    <Link2
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                      size={16}
                    />
                    <input
                      type="text"
                      placeholder="/app/marketplace"
                      value={pushUrl}
                      onChange={(e) => setPushUrl(e.target.value)}
                      className="w-full rounded-md border border-gray-200 bg-white py-3 pl-10 pr-3 text-sm font-medium text-gray-900 placeholder:text-gray-400 focus:border-[#128686] focus:ring-2 focus:ring-[#128686]/15"
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-2 flex items-center gap-2">
                    <UsersRound size={16} className="text-[#128686]" />
                    <p className="text-xs font-bold uppercase tracking-wider text-gray-700">
                      Audience
                    </p>
                  </div>
                  <div
                    className="grid grid-cols-2 gap-2"
                    role="group"
                    aria-label="Audience de la notification"
                  >
                    {(
                      [
                        {
                          value: "Total Subscriptions",
                          label: "Tous les abonnés",
                        },
                        { value: "Ambassadors", label: "Ambassadeurs" },
                      ] as const
                    ).map((audience) => {
                      const isSelected = pushSegment === audience.value;
                      return (
                        <button
                          key={audience.value}
                          type="button"
                          onClick={() => setPushSegment(audience.value)}
                          aria-pressed={isSelected}
                          className={`min-h-12 rounded-md border px-3 text-left text-xs font-bold transition-colors ${
                            isSelected
                              ? "border-[#128686] bg-[#E7F4F4] text-[#0E6B6B]"
                              : "border-gray-200 bg-white text-gray-500 hover:border-gray-300 hover:text-gray-700"
                          }`}
                        >
                          {audience.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="rounded-lg bg-[#0A2E38] p-5 text-white sm:p-6">
                <div className="mb-5 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[#7FD1D1]">
                    <LayoutTemplate size={15} /> Aperçu de la notification
                  </div>
                  <span className="text-xs font-medium text-white/60">
                    {pushSegment === "Ambassadors"
                      ? "Ambassadeurs"
                      : "Tous les abonnés"}
                  </span>
                </div>
                <div className="rounded-lg bg-white p-4 text-[#0A2E38] shadow-lg">
                  <div className="mb-4 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[#128686] text-white">
                        <Bell size={16} />
                      </div>
                      <span className="text-xs font-bold">SikaAds</span>
                    </div>
                    <span className="text-[11px] text-gray-400">
                      maintenant
                    </span>
                  </div>
                  <p className="text-sm font-bold leading-snug text-gray-900">
                    {pushTitle || "Titre de la notification"}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-gray-500">
                    {pushMessage ||
                      "Le contenu de votre message apparaîtra ici."}
                  </p>
                  <div className="mt-4 border-t border-gray-100 pt-3 text-xs font-semibold text-[#128686]">
                    {pushUrl || "https://www.sika-ads.com"}
                  </div>
                </div>
              </div>

              {/* Bouton d'envoi */}
              <button
                type="submit"
                disabled={
                  isSendingPush || !pushTitle.trim() || !pushMessage.trim()
                }
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-[#F65E06] px-4 text-sm font-bold text-white transition-colors hover:bg-[#D14E04] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {isSendingPush ? (
                  <Loader2 className="animate-spin" size={18} />
                ) : (
                  <Send size={18} />
                )}
                {isSendingPush
                  ? "Diffusion en cours..."
                  : "Envoyer la notification"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════
          VIEW: VALIDATION
      ══════════════════════════════════════════ */}
      {view === "validation" && (
        <ProofReviewWorkspace
          proofs={filteredProofs}
          selectedProof={selectedProof}
          statusFilter={proofStatusFilter}
          onStatusFilterChange={setProofStatusFilter}
          onSelect={setSelectedProofId}
          onPreview={setPreviewMedia}
          onReanalyze={handleReanalyzeProof}
          reanalyzingProofId={reanalyzingProofId}
          onApprove={(proof) => {
            setValidatingProof(proof);
            setViewsInput(proof.aiAnalysis?.viewsCount?.toString() || "0");
          }}
          onReject={(proof) => {
            setRejectingProof(proof);
            setRejectionReason("");
          }}
        />
      )}
      {false && view === "validation" && (
        <div className="space-y-6">
          {selectedProof && (
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              {[
                {
                  label: "Vues détectées",
                  value: (
                    selectedProof.aiAnalysis?.viewsCount ??
                    selectedProof.viewsCount ??
                    0
                  ).toLocaleString(),
                  icon: Eye,
                  color: "text-teal-700 bg-teal-50",
                },
                {
                  label: "Authenticité image",
                  value:
                    selectedProof.aiAnalysis?.imageAuthenticityConfidence ==
                    null
                      ? "—"
                      : `${selectedProof.aiAnalysis.imageAuthenticityConfidence}%`,
                  icon: ShieldCheck,
                  color: "text-violet-700 bg-violet-50",
                },
                {
                  label: "Authenticité vidéo",
                  value:
                    selectedProof.aiAnalysis?.videoAuthenticityConfidence ==
                    null
                      ? "—"
                      : `${selectedProof.aiAnalysis.videoAuthenticityConfidence}%`,
                  icon: Film,
                  color: "text-blue-700 bg-blue-50",
                },
                {
                  label: "Cohérence",
                  value:
                    selectedProof.aiAnalysis?.videoConsistencyScore == null
                      ? "—"
                      : `${selectedProof.aiAnalysis.videoConsistencyScore}%`,
                  icon: Activity,
                  color: "text-emerald-700 bg-emerald-50",
                },
              ].map(({ label, value, icon: Icon, color }) => (
                <div
                  key={label}
                  className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-gray-500">
                      {label}
                    </p>
                    <p className="mt-1 text-xl font-bold tabular-nums text-gray-900">
                      {value}
                    </p>
                  </div>
                  <span
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${color}`}
                  >
                    <Icon size={19} />
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Filtres */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-5 sm:p-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div>
                <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2 block">
                  Statut de la preuve
                </label>
                <select
                  value={proofStatusFilter}
                  onChange={(e) => setProofStatusFilter(e.target.value as any)}
                  className="w-full bg-gray-50 border-2 border-gray-100 rounded-2xl px-4 py-3 font-medium text-sm focus:outline-none focus:ring-2 focus:ring-[#128686]/40"
                >
                  <option value="all">Tous les statuts</option>
                  <option value="pending">En attente</option>
                  <option value="validated">Validées</option>
                  <option value="rejected">Rejetées</option>
                </select>
              </div>
              <div>
                <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2 block">
                  Action suggérée par l'IA
                </label>
                <select
                  value={suggestedActionFilter}
                  onChange={(e) =>
                    setSuggestedActionFilter(e.target.value as any)
                  }
                  className="w-full bg-gray-50 border-2 border-gray-100 rounded-2xl px-4 py-3 font-medium text-sm focus:outline-none focus:ring-2 focus:ring-[#128686]/40"
                >
                  <option value="all">Toutes les actions</option>
                  <option value="approve">À approuver</option>
                  <option value="reject">À rejeter</option>
                  <option value="manual_review">Révision manuelle</option>
                </select>
              </div>
              <div className="flex items-end">
                <button
                  onClick={() => {
                    setProofStatusFilter("pending");
                    setSuggestedActionFilter("manual_review");
                  }}
                  className="w-full bg-amber-50 hover:bg-amber-100 text-amber-600 py-3 rounded-2xl font-bold uppercase text-xs tracking-widest transition-all"
                >
                  Preuves à examiner
                </button>
              </div>
            </div>
          </div>

          {/* Liste des preuves filtrées */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(300px,0.8fr)_minmax(0,2fr)]">
            <aside className="overflow-hidden rounded-xl border border-gray-200 bg-[#10141d] text-white shadow-sm">
              <div className="flex items-center justify-between border-b border-white/10 px-4 py-4">
                <div>
                  <h3 className="font-semibold">Preuves à réviser</h3>
                  <p className="mt-1 text-xs text-gray-400">
                    {filteredProofs.length} résultat
                    {filteredProofs.length === 1 ? "" : "s"}
                  </p>
                </div>
                <Shield size={18} className="text-teal-300" />
              </div>
              <div className="max-h-[760px] overflow-y-auto">
                {filteredProofs.map((proof) => {
                  const isSelected = proof.id === selectedProof?.id;
                  const videoUrl = proof.videoUrl || (proof as any).video_url;
                  return (
                    <button
                      key={proof.id}
                      type="button"
                      onClick={() => setSelectedProofId(proof.id)}
                      aria-pressed={isSelected}
                      className={`flex w-full items-center gap-3 border-b border-white/10 p-3 text-left transition-colors hover:bg-white/10 ${isSelected ? "bg-teal-900/40 ring-1 ring-inset ring-teal-300" : ""}`}
                    >
                      <img
                        src={proof.downloadURL}
                        alt=""
                        className="h-16 w-20 shrink-0 rounded-md bg-gray-800 object-cover"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-white">
                          {proof.userName || "Ambassadeur"}
                        </span>
                        <span className="mt-1 block truncate text-xs text-gray-400">
                          {proof.campaignName}
                        </span>
                        <span className="mt-2 flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${proof.aiAnalysis?.fraudAlert ? "bg-red-500/20 text-red-200" : proof.aiAnalysis?.isValid ? "bg-emerald-500/20 text-emerald-200" : "bg-amber-500/20 text-amber-200"}`}
                          >
                            {proof.aiAnalysis?.fraudAlert
                              ? "Risque fraude"
                              : proof.aiAnalysis?.isValid
                                ? "IA favorable"
                                : "À examiner"}
                          </span>
                          {videoUrl && (
                            <Film
                              size={13}
                              className="text-gray-400"
                              aria-label="Vidéo jointe"
                            />
                          )}
                        </span>
                      </span>
                      <span className="shrink-0 text-[10px] text-gray-400">
                        {new Date(proof.submittedAt).toLocaleDateString(
                          "fr-FR",
                          {
                            day: "2-digit",
                            month: "short",
                          },
                        )}
                      </span>
                    </button>
                  );
                })}
                {filteredProofs.length === 0 && (
                  <p className="px-4 py-10 text-center text-sm text-gray-400">
                    Aucune preuve ne correspond aux filtres.
                  </p>
                )}
              </div>
            </aside>

            <div className="min-w-0">
              {filteredProofs
                .filter((proof) => proof.id === selectedProof?.id)
                .map((proof) => (
                  <div
                    key={proof.id}
                    className="min-h-[520px] overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm flex flex-col md:flex-row"
                  >
                    <div
                      className="group relative min-h-[260px] w-full shrink-0 cursor-pointer overflow-hidden bg-gray-100 md:min-h-full md:w-2/5"
                      onClick={() =>
                        setPreviewMedia({
                          url: proof.downloadURL,
                          type: "image",
                        })
                      }
                    >
                      <img
                        src={proof.downloadURL}
                        className="absolute inset-0 h-full w-full object-contain transition-transform duration-500 group-hover:scale-[1.02]"
                        alt="Proof"
                      />
                      <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-all flex items-center justify-center backdrop-blur-sm">
                        <Eye size={24} className="text-white" />
                      </div>
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col p-5 sm:p-7">
                      <div className="mb-4">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2">
                            <h3 className="font-bold text-lg text-gray-900 leading-none">
                              {proof.userName}
                            </h3>
                            {(proof.videoUrl || (proof as any).video_url) && (
                              <span className="px-2 py-0.5 bg-purple-50 text-purple-700 border border-purple-200 rounded-lg text-[9px] font-bold uppercase tracking-widest flex items-center gap-1">
                                <Film size={10} /> +Vidéo
                              </span>
                            )}
                          </div>
                          {(proof.videoUrl || (proof as any).video_url) && (
                            <button
                              onClick={() =>
                                setPreviewMedia({
                                  url: (proof.videoUrl ||
                                    (proof as any).video_url)!,
                                  type: "video",
                                })
                              }
                              className="bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 text-[10px] font-bold uppercase py-1.5 px-3 rounded-xl flex items-center gap-1.5 transition-colors"
                            >
                              <Play size={12} /> Lire Vidéo
                            </button>
                          )}
                        </div>
                        <p className="text-xs text-[#128686] font-bold uppercase tracking-widest mt-2">
                          {proof.campaignName}
                        </p>
                        <p className="text-[10px] text-gray-400 font-medium mt-1">
                          {new Date(proof.submittedAt).toLocaleDateString(
                            "fr-FR",
                            { day: "2-digit", month: "short", year: "numeric" },
                          )}
                        </p>
                      </div>

                      {(proof.videoUrl || (proof as any).video_url) && (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewMedia({
                              url: (proof.videoUrl ||
                                (proof as any).video_url)!,
                              type: "video",
                            })
                          }
                          className="group/video relative mb-4 flex min-h-36 items-center justify-center overflow-hidden rounded-lg bg-gray-950 text-white"
                          aria-label="Lire la vidéo de preuve"
                        >
                          <Film
                            size={32}
                            className="absolute left-4 top-4 text-white/50"
                          />
                          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-violet-600 shadow-lg transition-transform group-hover/video:scale-110">
                            <Play size={23} fill="currentColor" />
                          </span>
                          <span className="absolute bottom-3 left-4 text-xs font-semibold text-white/80">
                            Lire la vidéo soumise
                          </span>
                        </button>
                      )}

                      {/* Analyse IA */}
                      {proof.aiAnalysis ? (
                        <div
                          className={`rounded-2xl p-4 mb-4 border space-y-3 ${
                            proof.aiAnalysis.fraudAlert
                              ? "bg-red-50 border-red-100"
                              : proof.aiAnalysis.isValid
                                ? "bg-emerald-50 border-emerald-100"
                                : "bg-amber-50 border-amber-100"
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <Shield
                                size={13}
                                className={
                                  proof.aiAnalysis.fraudAlert
                                    ? "text-red-500"
                                    : proof.aiAnalysis.isValid
                                      ? "text-emerald-600"
                                      : "text-amber-500"
                                }
                              />
                              <span
                                className={`text-[10px] font-bold uppercase tracking-widest ${
                                  proof.aiAnalysis.fraudAlert
                                    ? "text-red-600"
                                    : proof.aiAnalysis.isValid
                                      ? "text-emerald-700"
                                      : "text-amber-600"
                                }`}
                              >
                                Analyse IA
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span
                                className={`px-2.5 py-1 rounded-lg text-[9px] font-bold uppercase tracking-widest ${
                                  proof.aiAnalysis.fraudAlert
                                    ? "bg-red-100 text-red-700"
                                    : proof.aiAnalysis.isValid
                                      ? "bg-emerald-100 text-emerald-700"
                                      : "bg-amber-100 text-amber-700"
                                }`}
                              >
                                {proof.aiAnalysis.fraudAlert
                                  ? "⚠ Fraude"
                                  : proof.aiAnalysis.isValid
                                    ? "✓ Valide"
                                    : "✗ Invalide"}
                              </span>
                              {proof.aiAnalysis.suggestedAction && (
                                <span
                                  className={`px-2.5 py-1 rounded-lg text-[9px] font-bold uppercase tracking-widest ${
                                    proof.aiAnalysis.suggestedAction ===
                                    "approve"
                                      ? "bg-green-100 text-green-700"
                                      : proof.aiAnalysis.suggestedAction ===
                                          "reject"
                                        ? "bg-red-100 text-red-700"
                                        : "bg-[#D9ECEC] text-[#0E6B6B]"
                                  }`}
                                >
                                  {proof.aiAnalysis.suggestedAction ===
                                  "approve"
                                    ? "✓ Auto-approuver"
                                    : proof.aiAnalysis.suggestedAction ===
                                        "reject"
                                      ? "✗ Auto-rejeter"
                                      : "👤 Révision manuelle"}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Scores de confiance */}
                          <div className="grid grid-cols-2 gap-2">
                            <div className="bg-white/70 rounded-xl p-2.5">
                              <p className="text-[9px] font-bold text-gray-400 uppercase tracking-widest mb-1">
                                Confiance globale
                              </p>
                              <div className="flex items-center gap-1.5">
                                <div className="flex-1 h-1.5 bg-gray-100 rounded-full overflow-hidden">
                                  <div
                                    className={`h-full rounded-full ${
                                      proof.aiAnalysis.confidence >= 70
                                        ? "bg-emerald-500"
                                        : proof.aiAnalysis.confidence >= 40
                                          ? "bg-amber-400"
                                          : "bg-red-400"
                                    }`}
                                    style={{
                                      width: `${proof.aiAnalysis.confidence}%`,
                                    }}
                                  />
                                </div>
                                <span className="text-xs font-bold text-gray-700">
                                  {proof.aiAnalysis.confidence}%
                                </span>
                              </div>
                            </div>
                            <div className="bg-white/70 rounded-xl p-2.5">
                              <p className="text-[9px] font-bold text-gray-400 uppercase tracking-widest mb-1">
                                Vues détectées
                              </p>
                              <p className="text-sm font-bold text-gray-900">
                                {proof.aiAnalysis.viewsCount.toLocaleString()}
                              </p>
                            </div>
                          </div>

                          {/* Scores de confiance granulaires */}
                          {(proof.aiAnalysis.imageAuthenticityConfidence ||
                            proof.aiAnalysis.viewCountDetectionConfidence ||
                            proof.aiAnalysis.platformUICompliance) && (
                            <div className="bg-white/70 rounded-xl p-2.5 space-y-2">
                              <p className="text-[9px] font-bold text-gray-400 uppercase tracking-widest">
                                Scores spécifiques
                              </p>
                              {proof.aiAnalysis.imageAuthenticityConfidence && (
                                <div className="flex items-center justify-between text-[10px]">
                                  <span className="text-gray-600 font-medium">
                                    Authenticité image
                                  </span>
                                  <span className="font-bold text-gray-900">
                                    {
                                      proof.aiAnalysis
                                        .imageAuthenticityConfidence
                                    }
                                    %
                                  </span>
                                </div>
                              )}
                              {proof.aiAnalysis
                                .viewCountDetectionConfidence && (
                                <div className="flex items-center justify-between text-[10px]">
                                  <span className="text-gray-600 font-medium">
                                    Détection vues
                                  </span>
                                  <span className="font-bold text-gray-900">
                                    {
                                      proof.aiAnalysis
                                        .viewCountDetectionConfidence
                                    }
                                    %
                                  </span>
                                </div>
                              )}
                              {proof.aiAnalysis.platformUICompliance && (
                                <div className="flex items-center justify-between text-[10px]">
                                  <span className="text-gray-600 font-medium">
                                    Conformité interface
                                  </span>
                                  <span className="font-bold text-gray-900">
                                    {proof.aiAnalysis.platformUICompliance}%
                                  </span>
                                </div>
                              )}
                            </div>
                          )}

                          {/* Type de fraude */}
                          {proof.aiAnalysis.fraudType &&
                            proof.aiAnalysis.fraudType !== "none" && (
                              <div className="bg-white/70 rounded-xl p-2.5">
                                <p className="text-[9px] font-bold text-gray-400 uppercase tracking-widest mb-1">
                                  Type de fraude
                                </p>
                                <p className="text-[11px] font-bold text-red-600">
                                  {proof.aiAnalysis.fraudType.replace(
                                    /_/g,
                                    " ",
                                  )}
                                </p>
                              </div>
                            )}

                          {/* Détails des éléments de fraude */}
                          {proof.aiAnalysis.fraudEvidenceDetails &&
                            proof.aiAnalysis.fraudEvidenceDetails.length >
                              0 && (
                              <div className="bg-white/70 rounded-xl p-2.5">
                                <p className="text-[9px] font-bold text-gray-400 uppercase tracking-widest mb-1">
                                  Éléments suspects
                                </p>
                                <ul className="space-y-1">
                                  {proof.aiAnalysis.fraudEvidenceDetails.map(
                                    (detail, idx) => (
                                      <li
                                        key={idx}
                                        className="text-[10px] text-red-600 font-medium flex gap-2"
                                      >
                                        <span className="shrink-0">•</span>
                                        <span>{detail}</span>
                                      </li>
                                    ),
                                  )}
                                </ul>
                              </div>
                            )}

                          {proof.aiAnalysis.reason && (
                            <div className="bg-white/70 rounded-xl p-2.5">
                              <p className="text-[9px] font-bold text-gray-400 uppercase tracking-widest mb-1">
                                Motif IA
                              </p>
                              <p className="text-[11px] text-gray-600 font-medium leading-snug">
                                {proof.aiAnalysis.reason}
                              </p>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 bg-gray-50 rounded-xl px-3 py-2.5 mb-4 border border-gray-100">
                          <AlertTriangle
                            size={13}
                            className="text-gray-400 shrink-0"
                          />
                          <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                            Aucune analyse IA disponible
                          </p>
                        </div>
                      )}

                      <div className="flex gap-3 mt-auto">
                        <button
                          onClick={() => setRejectingProof(proof)}
                          disabled={proof.status !== "pending"}
                          className="flex-1 rounded-lg bg-red-600 py-3.5 text-sm font-bold text-white transition-colors hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Refuser la preuve
                        </button>
                        <button
                          disabled={proof.status !== "pending"}
                          onClick={() => {
                            setValidatingProof(proof);
                            setViewsInput(
                              proof.aiAnalysis?.viewsCount?.toString() || "0",
                            );
                          }}
                          className="flex-1 rounded-lg bg-emerald-600 py-3.5 text-sm font-bold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Approuver manuellement
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              {filteredProofs.length > 0 &&
                selectedProof?.status !== "pending" && (
                  <p className="mt-3 text-center text-xs text-gray-500">
                    Cette preuve a déjà été traitée. Les actions sont
                    désactivées.
                  </p>
                )}
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════
          MODALS (tous au même niveau racine)
      ══════════════════════════════════════════ */}

      {/* Modal: Ajouter un membre */}
      {showAddMemberModal && (
        <div className="fixed inset-0 z-[300] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-[2.5rem] w-full max-w-md p-8 shadow-2xl animate-in zoom-in-95 duration-300">
            <div className="flex justify-between items-start mb-6">
              <div className="bg-[#D9ECEC] w-12 h-12 rounded-2xl flex items-center justify-center text-[#128686]">
                <UserPlus size={24} />
              </div>
              <button
                onClick={() => setShowAddMemberModal(false)}
                className="p-2 bg-gray-50 rounded-full text-gray-400 hover:text-gray-600"
              >
                <X size={24} />
              </button>
            </div>
            <h3 className="text-xl font-bold text-gray-900 mb-2">
              Ajouter un Modérateur
            </h3>
            <p className="text-gray-500 text-sm font-medium mb-6">
              Saisissez l'adresse email d'un utilisateur existant pour l'élever
              au rang de Staff.
            </p>
            <div className="space-y-4">
              <div className="relative">
                <Mail
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400"
                  size={18}
                />
                <input
                  type="email"
                  value={newMemberEmail}
                  onChange={(e) => setNewMemberEmail(e.target.value)}
                  placeholder="email@utilisateur.com"
                  className="w-full pl-12 pr-4 py-4 bg-gray-50 border border-gray-100 rounded-2xl text-sm font-bold focus:ring-2 focus:ring-[#128686] outline-none"
                />
              </div>
              <button
                onClick={handleAddStaffMember}
                disabled={isAddingMember || !newMemberEmail}
                className="w-full bg-[#128686] text-white py-4 rounded-2xl font-bold uppercase text-xs tracking-widest shadow-xl shadow-[#128686]/20 flex items-center justify-center gap-3 active:scale-95 transition-all disabled:opacity-50"
              >
                {isAddingMember ? (
                  <Loader2 className="animate-spin" size={20} />
                ) : (
                  "Confirmer la promotion"
                )}
                <ArrowRight size={16} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Preview image */}
      {previewMedia && (
        <div
          className="fixed inset-0 z-[200] flex items-center justify-center p-4 animate-in fade-in duration-200"
          style={{ backgroundColor: "rgba(0, 0, 0, 0.85)" }}
          onClick={() => setPreviewMedia(null)}
        >
          <button
            className="absolute top-6 right-6 text-white bg-white/10 hover:bg-white/20 p-3 rounded-full transition-all"
            onClick={() => setPreviewMedia(null)}
          >
            <X size={32} />
          </button>
          <div
            className="relative max-w-full max-h-full flex items-center justify-center"
            onClick={(e) => e.stopPropagation()}
          >
            {previewMedia.type === "video" ? (
              <video
                src={previewMedia.url}
                controls
                autoPlay
                className="max-w-full max-h-[88vh] rounded-2xl shadow-2xl border border-white/10"
              />
            ) : (
              <img
                src={previewMedia.url}
                className="max-w-full max-h-[90vh] object-contain rounded-xl shadow-2xl border border-white/10"
                alt="Preview"
              />
            )}
          </div>
        </div>
      )}

      {/* Modal: Refus de preuve */}
      {rejectingProof && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-[2.5rem] w-full max-w-sm p-8 shadow-2xl space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-red-100 flex items-center justify-center shrink-0">
                <X size={22} className="text-red-500" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-gray-900">
                  Refuser la preuve
                </h3>
                <p className="text-xs text-gray-400 font-medium">
                  {rejectingProof.userName} · {rejectingProof.campaignName}
                </p>
              </div>
            </div>
            <div>
              <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2 block">
                Motif du refus <span className="text-red-400">*</span>
              </label>
              <textarea
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="Ex: La capture ne correspond pas à la campagne demandée..."
                rows={3}
                className="w-full bg-gray-50 border-2 border-red-100 rounded-2xl p-4 text-sm font-medium resize-none focus:outline-none focus:ring-2 focus:ring-red-300"
                autoFocus
              />
            </div>
            <button
              onClick={handleRejectProof}
              disabled={isRejecting || !rejectionReason.trim()}
              className="w-full bg-red-500 hover:bg-red-600 text-white py-4 rounded-2xl font-bold uppercase text-xs tracking-widest disabled:opacity-40 transition-all flex items-center justify-center gap-2"
            >
              {isRejecting ? (
                <Loader2 className="animate-spin" size={18} />
              ) : (
                <X size={16} />
              )}
              {isRejecting ? "Traitement..." : "Confirmer le refus"}
            </button>
            <button
              onClick={() => {
                setRejectingProof(null);
                setRejectionReason("");
              }}
              className="w-full text-gray-400 text-xs font-bold py-2"
            >
              Annuler
            </button>
          </div>
        </div>
      )}

      {/* Modal: Validation de preuve */}
      {validatingProof &&
        (() => {
          const campaign = allCampaigns.find(
            (c) => c.id === validatingProof.campaignId,
          );
          const cpv = campaign?.cpv ?? 20;
          const computedEarnings = Math.round(
            (parseInt(viewsInput) || 0) * cpv,
          );
          return (
            <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
              <div className="bg-white rounded-[2.5rem] w-full max-w-sm p-8 shadow-2xl space-y-5">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-[#D9ECEC] flex items-center justify-center shrink-0">
                    <Check size={22} className="text-[#128686]" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-gray-900">
                      Valider la preuve
                    </h3>
                    <p className="text-xs text-gray-400 font-medium">
                      {validatingProof.userName} ·{" "}
                      {validatingProof.campaignName}
                    </p>
                  </div>
                </div>
                <div>
                  <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2 block">
                    Nombre de vues confirmées
                  </label>
                  <input
                    type="number"
                    value={viewsInput}
                    onChange={(e) => setViewsInput(e.target.value)}
                    className="w-full bg-gray-50 border-2 border-[#128686]/20 rounded-2xl p-4 text-center text-3xl font-bold focus:outline-none focus:ring-2 focus:ring-[#128686]/40"
                    autoFocus
                  />
                </div>
                <div className="bg-[#E7F4F4] rounded-2xl p-4 flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-bold text-[#7FD1D1] uppercase tracking-widest">
                      Rémunération calculée
                    </p>
                    <p className="text-2xl font-bold text-[#0E6B6B] mt-0.5">
                      {computedEarnings.toLocaleString()}{" "}
                      <span className="text-sm">FCFA</span>
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] font-bold text-[#7FD1D1] uppercase tracking-widest">
                      Taux / vue
                    </p>
                    <p className="text-sm font-bold text-[#128686]">
                      {cpv} FCFA
                    </p>
                  </div>
                </div>

                {wasBudgetLimited && (
                  <div className="flex items-start gap-2 p-3 bg-red-50 text-red-600 rounded-xl border border-red-100 animate-pulse">
                    <AlertTriangle size={16} className="shrink-0 mt-0.5" />
                    <p className="text-[10px] font-bold leading-tight uppercase tracking-wider">
                      Budget limité : Le nombre de vues a dû être ajusté au
                      budget restant de la campagne (
                      {campaign?.remainingBudget?.toLocaleString()} FCFA).
                    </p>
                  </div>
                )}
                <button
                  onClick={handleConfirmValidation}
                  disabled={
                    isValidating || !viewsInput || parseInt(viewsInput) <= 0
                  }
                  className="w-full bg-[#128686] hover:bg-[#0E6B6B] text-white py-4 rounded-2xl font-bold uppercase text-xs tracking-widest disabled:opacity-40 transition-all flex items-center justify-center gap-2"
                >
                  {isValidating ? (
                    <Loader2 className="animate-spin" size={18} />
                  ) : (
                    <Check size={16} />
                  )}
                  {isValidating
                    ? "Traitement..."
                    : `Valider · +${computedEarnings.toLocaleString()} FCFA`}
                </button>
                <button
                  onClick={() => {
                    setValidatingProof(null);
                    setWasBudgetLimited(false);
                  }}
                  className="w-full text-gray-400 text-xs font-bold py-2"
                >
                  Annuler
                </button>
              </div>
            </div>
          );
        })()}
    </div>
  );
};

export default AdminPanel;
