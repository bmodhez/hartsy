import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api";
const API_ORIGIN = API_BASE.replace(/\/api\/?$/, "");

const getCookieValue = (name) => {
  const cookieString = document.cookie || "";
  const parts = cookieString.split(";").map((part) => part.trim());
  const match = parts.find((part) => part.startsWith(`${name}=`));
  if (!match) return "";
  return decodeURIComponent(match.slice(name.length + 1));
};

const REASON_STYLES = {
  FAKE_PROFILE: {
    borderColor: "rgba(255,176,120,0.55)",
    background: "rgba(255,138,61,0.18)",
    color: "#ffd9bc",
  },
  ABUSE: {
    borderColor: "rgba(255,107,107,0.6)",
    background: "rgba(255,107,107,0.16)",
    color: "#ffd1d1",
  },
  INAPPROPRIATE_PHOTOS: {
    borderColor: "rgba(255,79,157,0.6)",
    background: "rgba(255,79,157,0.16)",
    color: "#ffd5e8",
  },
  SCAM: {
    borderColor: "rgba(255,213,111,0.6)",
    background: "rgba(255,213,111,0.16)",
    color: "#ffe7aa",
  },
  OTHER: {
    borderColor: "rgba(10,176,255,0.55)",
    background: "rgba(10,176,255,0.15)",
    color: "#ccefff",
  },
};

const formatDateTimeLabel = (value) => {
  if (!value) return "-";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "-";
  return parsed.toLocaleString();
};

const extractApiErrorMessage = (data, fallbackMessage) => {
  if (!data || typeof data !== "object") return fallbackMessage;
  if (typeof data.detail === "string" && data.detail.trim()) return data.detail;
  return fallbackMessage;
};

const getPremiumExpiryWarningMeta = (statusValue, expiresAtValue) => {
  const normalizedStatus = String(statusValue || "").trim().toLowerCase();
  if (normalizedStatus !== "approved" || !expiresAtValue) return null;

  const expiresAt = new Date(expiresAtValue);
  if (Number.isNaN(expiresAt.getTime())) return null;

  const now = new Date();
  const diffMs = expiresAt.getTime() - now.getTime();
  if (diffMs < 0) return null;

  const daysLeft = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  if (daysLeft > 10) return null;

  return { daysLeft };
};

const SIDEBAR_PANEL_CLASS =
  "rounded-[1.2rem] border border-white/14 bg-[linear-gradient(160deg,rgba(6,13,25,0.88),rgba(8,16,29,0.9))] p-4 shadow-[0_0_24px_rgba(10,176,255,0.1)] backdrop-blur-sm";

const ADMIN_SECTION_DEFINITIONS = [
  { key: "moderation", label: "Moderation Snapshot" },
  { key: "reason", label: "Reason Distribution" },
  { key: "reports", label: "Latest User Reports" },
  { key: "premium", label: "Premium Payment Verification Queue" },
];

export default function AdminPanelPage({ onBack }) {
  const [activeSection, setActiveSection] = useState("moderation");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [openReplyReportId, setOpenReplyReportId] = useState(null);
  const [replyDraftByReportId, setReplyDraftByReportId] = useState({});
  const [reportReplySendingId, setReportReplySendingId] = useState(null);
  const [reportReplyError, setReportReplyError] = useState("");
  const [reportReplyInfo, setReportReplyInfo] = useState("");
  const [premiumQueueLoading, setPremiumQueueLoading] = useState(true);
  const [premiumQueueError, setPremiumQueueError] = useState("");
  const [premiumActionTargetId, setPremiumActionTargetId] = useState(null);
  const [openPremiumReplySubmissionId, setOpenPremiumReplySubmissionId] = useState(null);
  const [premiumReplyDraftBySubmissionId, setPremiumReplyDraftBySubmissionId] = useState({});
  const [premiumReplySendingId, setPremiumReplySendingId] = useState(null);
  const [premiumReplyError, setPremiumReplyError] = useState("");
  const [premiumReplyInfo, setPremiumReplyInfo] = useState("");
  const [dashboardData, setDashboardData] = useState({
    summary: {
      total_users: 0,
      total_reports: 0,
      reports_last_24h: 0,
      unique_reporters: 0,
      unique_reported_users: 0,
    },
    by_reason: [],
    reports: [],
  });
  const [premiumQueueData, setPremiumQueueData] = useState({
    summary: {
      total: 0,
      pending: 0,
      approved: 0,
      rejected: 0,
    },
    submissions: [],
  });

  const loadDashboard = async () => {
    setLoading(true);
    setError("");

    try {
      const response = await fetch(`${API_BASE}/matching/reports/admin-dashboard/?limit=120`, {
        method: "GET",
        credentials: "include",
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(extractApiErrorMessage(data, "Unable to load admin panel right now."));
      }

      setDashboardData({
        summary: {
          total_users: Number(data?.summary?.total_users || 0),
          total_reports: Number(data?.summary?.total_reports || 0),
          reports_last_24h: Number(data?.summary?.reports_last_24h || 0),
          unique_reporters: Number(data?.summary?.unique_reporters || 0),
          unique_reported_users: Number(data?.summary?.unique_reported_users || 0),
        },
        by_reason: Array.isArray(data?.by_reason) ? data.by_reason : [],
        reports: Array.isArray(data?.reports) ? data.reports : [],
      });
    } catch (err) {
      setError(err.message || "Unable to load admin panel right now.");
    } finally {
      setLoading(false);
    }
  };

  const loadPremiumQueue = async () => {
    setPremiumQueueLoading(true);
    setPremiumQueueError("");

    try {
      const response = await fetch(`${API_BASE}/accounts/admin/premium/submissions/?limit=150`, {
        method: "GET",
        credentials: "include",
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(extractApiErrorMessage(data, "Unable to load premium verification queue."));
      }

      setPremiumQueueData({
        summary: {
          total: Number(data?.summary?.total || 0),
          pending: Number(data?.summary?.pending || 0),
          approved: Number(data?.summary?.approved || 0),
          rejected: Number(data?.summary?.rejected || 0),
        },
        submissions: Array.isArray(data?.submissions) ? data.submissions : [],
      });
    } catch (err) {
      setPremiumQueueError(err.message || "Unable to load premium verification queue.");
    } finally {
      setPremiumQueueLoading(false);
    }
  };

  const reviewPremiumSubmission = async (submissionId, action) => {
    setPremiumActionTargetId(submissionId);
    setPremiumQueueError("");
    try {
      let csrfToken = getCookieValue("csrftoken");
      if (!csrfToken) {
        await fetch(`${API_BASE}/accounts/csrf/`, {
          method: "GET",
          credentials: "include",
        });
        csrfToken = getCookieValue("csrftoken");
      }

      if (!csrfToken) {
        throw new Error("Unable to get CSRF token. Refresh page and try again.");
      }

      const response = await fetch(`${API_BASE}/accounts/admin/premium/submissions/action/`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "X-CSRFToken": csrfToken,
        },
        body: JSON.stringify({
          submission_id: submissionId,
          action,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(extractApiErrorMessage(data, "Unable to review premium payment submission."));
      }
      await loadPremiumQueue();
    } catch (err) {
      setPremiumQueueError(err.message || "Unable to review premium payment submission.");
    } finally {
      setPremiumActionTargetId(null);
    }
  };

  const refreshAll = async () => {
    await Promise.all([loadDashboard(), loadPremiumQueue()]);
  };

  useEffect(() => {
    refreshAll();
  }, []);

  const summary = dashboardData.summary || {};
  const totalUsers = Number(summary.total_users || 0);
  const totalReports = Number(summary.total_reports || 0);
  const reasonBreakdown = Array.isArray(dashboardData.by_reason) ? dashboardData.by_reason : [];
  const reports = Array.isArray(dashboardData.reports) ? dashboardData.reports : [];
  const premiumSummary = premiumQueueData.summary || {};
  const premiumSubmissions = Array.isArray(premiumQueueData.submissions) ? premiumQueueData.submissions : [];
  const sectionItems = [
    { key: "moderation", label: "Moderation Snapshot", meta: `${totalUsers.toLocaleString()} users` },
    { key: "reason", label: "Reason Distribution", meta: `${reasonBreakdown.length} reasons` },
    { key: "reports", label: "Latest User Reports", meta: `${reports.length} loaded` },
    { key: "premium", label: "Premium Verification Queue", meta: `${premiumSubmissions.length} loaded` },
  ];

  const topReason = useMemo(() => {
    return (
      reasonBreakdown
        .slice()
        .sort((left, right) => Number(right?.count || 0) - Number(left?.count || 0))[0] || null
    );
  }, [reasonBreakdown]);

  const renderModerationSnapshot = () => (
    <section>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-lg border border-[#9f8cff]/35 bg-[#9f8cff]/10 px-3 py-2">
          <p className="text-[11px] uppercase tracking-[0.12em] text-[#d8d1ff]">Total Users</p>
          <p className="mt-1 text-2xl font-semibold text-white">{totalUsers.toLocaleString()}</p>
        </div>
        <div className="rounded-lg border border-[#0ab0ff]/35 bg-[#0ab0ff]/10 px-3 py-2">
          <p className="text-[11px] uppercase tracking-[0.12em] text-[#9fdcff]">Total Reports</p>
          <p className="mt-1 text-2xl font-semibold text-white">{totalReports.toLocaleString()}</p>
        </div>
        <div className="rounded-lg border border-[#ff4f9d]/35 bg-[#ff4f9d]/10 px-3 py-2">
          <p className="text-[11px] uppercase tracking-[0.12em] text-[#ffb9d6]">Last 24 Hours</p>
          <p className="mt-1 text-2xl font-semibold text-white">{Number(summary.reports_last_24h || 0).toLocaleString()}</p>
        </div>
        <div className="rounded-lg border border-[#ffd56f]/35 bg-[#ffd56f]/10 px-3 py-2">
          <p className="text-[11px] uppercase tracking-[0.12em] text-[#ffe7aa]">Unique Reporters</p>
          <p className="mt-1 text-2xl font-semibold text-white">{Number(summary.unique_reporters || 0).toLocaleString()}</p>
        </div>
        <div className="rounded-lg border border-[#34d399]/35 bg-[#34d399]/10 px-3 py-2">
          <p className="text-[11px] uppercase tracking-[0.12em] text-[#bdf7df]">Reported Users</p>
          <p className="mt-1 text-2xl font-semibold text-white">{Number(summary.unique_reported_users || 0).toLocaleString()}</p>
        </div>
      </div>
      <p className="mt-3 text-xs text-white/60">
        Top reason: {topReason ? `${topReason.label} (${Number(topReason.count || 0).toLocaleString()})` : "No reports yet"}
      </p>
    </section>
  );

  const renderReasonDistribution = () => (
    <section>
      {reasonBreakdown.length === 0 ? (
        <p className="text-sm text-white/70">No reason stats available yet.</p>
      ) : (
        <div className="space-y-2">
          {reasonBreakdown.map((item, index) => {
            const count = Number(item?.count || 0);
            const ratio = totalReports > 0 ? Math.max(2, (count / totalReports) * 100) : 0;
            return (
              <div key={String(item?.reason || item?.label || `reason-${index}`)}>
                <div className="mb-1 flex items-center justify-between text-xs text-white/75">
                  <span>{item?.label || "Other"}</span>
                  <span>{count.toLocaleString()}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#0ab0ff] via-[#34d399] to-[#ff4f9d]"
                    style={{ width: `${Math.min(ratio, 100)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );

  const renderLatestReports = () => {
    const setReplyDraft = (reportId, value) => {
      setReplyDraftByReportId((prev) => ({
        ...prev,
        [reportId]: value,
      }));
    };

    const sendReportReply = async (reportItem) => {
      const reportId = Number(reportItem?.id || 0);
      const replyText = String(replyDraftByReportId?.[reportId] || "").trim();

      setReportReplyError("");
      setReportReplyInfo("");

      if (!reportId) {
        setReportReplyError("Invalid report selected.");
        return;
      }

      if (!replyText) {
        setReportReplyError("Reply message required.");
        return;
      }

      setReportReplySendingId(reportId);
      try {
        let csrfToken = getCookieValue("csrftoken");
        if (!csrfToken) {
          await fetch(`${API_BASE}/accounts/csrf/`, {
            method: "GET",
            credentials: "include",
          });
          csrfToken = getCookieValue("csrftoken");
        }

        if (!csrfToken) {
          throw new Error("Unable to get CSRF token. Refresh and try again.");
        }

        const response = await fetch(`${API_BASE}/matching/reports/admin-reply/`, {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            "X-CSRFToken": csrfToken,
          },
          body: JSON.stringify({
            report_id: reportId,
            message: replyText,
          }),
        });

        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(extractApiErrorMessage(data, "Unable to send reply right now."));
        }

        setReportReplyInfo(`Reply sent to @${reportItem?.reporter_username || "user"} as Team Hartsy.`);
        setReplyDraft(reportId, "");
        setOpenReplyReportId(null);
      } catch (err) {
        setReportReplyError(err.message || "Unable to send reply right now.");
      } finally {
        setReportReplySendingId(null);
      }
    };

    if (loading) {
      return (
        <div className="space-y-2">
          {[0, 1, 2].map((skeleton) => (
            <div key={`admin-report-skeleton-${skeleton}`} className="h-12 animate-pulse rounded-lg border border-white/10 bg-white/5" />
          ))}
        </div>
      );
    }

    if (reports.length === 0) {
      return <p className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white/70">No reports submitted yet.</p>;
    }

    return (
      <div className="space-y-2">
        {reportReplyError ? (
          <div className="rounded-lg border border-[#ff6b6b]/45 bg-[#ff6b6b]/10 px-3 py-2 text-xs text-[#ffd1d1]">{reportReplyError}</div>
        ) : null}
        {reportReplyInfo ? (
          <div className="rounded-lg border border-[#34d399]/45 bg-[#34d399]/10 px-3 py-2 text-xs text-[#bdf7df]">{reportReplyInfo}</div>
        ) : null}

        {reports.map((reportItem) => {
          const style = REASON_STYLES[String(reportItem?.reason || "")] || REASON_STYLES.OTHER;
          const detailText = String(reportItem?.other_text || "").trim();
          const reportId = Number(reportItem?.id || 0);
          const isReplyOpen = openReplyReportId === reportId;
          const replyDraft = String(replyDraftByReportId?.[reportId] || "");
          const isSendingReply = reportReplySendingId === reportId;
          return (
            <article
              key={`admin-report-${reportItem.id}`}
              className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-white/85"
            >
              <div className="grid gap-2 md:grid-cols-[1fr_1fr_1fr_auto]">
                <span className="text-xs text-white/65">#{reportItem.id} - {formatDateTimeLabel(reportItem.created_at)}</span>
                <span className="text-xs text-white/80">Reporter: <span className="font-semibold text-white">@{reportItem.reporter_username || "unknown"}</span></span>
                <span className="text-xs text-white/80">Target: <span className="font-semibold text-white">@{reportItem.reported_username || "unknown"}</span></span>
                <div className="flex items-center justify-end gap-2">
                  <span
                    className="inline-flex items-center justify-center rounded-full border px-2 py-0.5 text-[11px] font-semibold"
                    style={style}
                  >
                    {reportItem.reason_label || "Other"}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setReportReplyError("");
                      setReportReplyInfo("");
                      setOpenReplyReportId((prev) => (prev === reportId ? null : reportId));
                    }}
                    className="rounded-md border border-[#0ab0ff]/45 bg-[#0ab0ff]/14 px-2.5 py-0.5 text-[11px] font-semibold text-[#cfeeff] transition hover:bg-[#0ab0ff]/24"
                  >
                    {isReplyOpen ? "Close" : "Reply"}
                  </button>
                </div>
              </div>
              {detailText ? (
                <p className="mt-2 rounded-md border border-white/10 bg-black/25 px-2.5 py-1.5 text-xs text-white/80">
                  Details: {detailText}
                </p>
              ) : null}

              {isReplyOpen ? (
                <form
                  className="mt-2 space-y-2 rounded-md border border-white/10 bg-black/25 p-2.5"
                  onSubmit={(event) => {
                    event.preventDefault();
                    sendReportReply(reportItem);
                  }}
                >
                  <label className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-white/65">
                    Reply To @{reportItem.reporter_username || "user"} (Team Hartsy)
                  </label>
                  <textarea
                    value={replyDraft}
                    onChange={(event) => setReplyDraft(reportId, String(event.target.value || "").slice(0, 500))}
                    rows={2}
                    placeholder="Write your response to the report..."
                    className="w-full resize-none rounded-md border border-white/15 bg-black/35 px-2.5 py-2 text-xs text-white outline-none transition focus:border-[#0ab0ff]/55"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] text-white/45">{replyDraft.length}/500</span>
                    <button
                      type="submit"
                      disabled={isSendingReply}
                      className="rounded-md border border-[#34d399]/45 bg-[#34d399]/14 px-3 py-1 text-xs font-semibold text-[#bdf7df] transition hover:bg-[#34d399]/24 disabled:opacity-60"
                    >
                      {isSendingReply ? "Sending..." : "Submit Reply"}
                    </button>
                  </div>
                </form>
              ) : null}
            </article>
          );
        })}
      </div>
    );
  };

  const renderPremiumQueue = () => {
    const setPremiumReplyDraft = (submissionId, value) => {
      setPremiumReplyDraftBySubmissionId((prev) => ({
        ...prev,
        [submissionId]: value,
      }));
    };

    const sendPremiumReply = async (submissionItem) => {
      const submissionId = Number(submissionItem?.id || 0);
      const replyText = String(premiumReplyDraftBySubmissionId?.[submissionId] || "").trim();

      setPremiumReplyError("");
      setPremiumReplyInfo("");

      if (!submissionId) {
        setPremiumReplyError("Invalid premium submission selected.");
        return;
      }

      if (!replyText) {
        setPremiumReplyError("Reply message required.");
        return;
      }

      setPremiumReplySendingId(submissionId);
      try {
        let csrfToken = getCookieValue("csrftoken");
        if (!csrfToken) {
          await fetch(`${API_BASE}/accounts/csrf/`, {
            method: "GET",
            credentials: "include",
          });
          csrfToken = getCookieValue("csrftoken");
        }

        if (!csrfToken) {
          throw new Error("Unable to get CSRF token. Refresh and try again.");
        }

        const response = await fetch(`${API_BASE}/accounts/admin/premium/submissions/reply/`, {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            "X-CSRFToken": csrfToken,
          },
          body: JSON.stringify({
            submission_id: submissionId,
            message: replyText,
          }),
        });

        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(extractApiErrorMessage(data, "Unable to send premium reply right now."));
        }

        setPremiumReplyInfo(`Reply sent to @${submissionItem?.username || "user"} as Team Hartsy.`);
        setPremiumReplyDraft(submissionId, "");
        setOpenPremiumReplySubmissionId(null);
      } catch (err) {
        setPremiumReplyError(err.message || "Unable to send premium reply right now.");
      } finally {
        setPremiumReplySendingId(null);
      }
    };

    if (premiumQueueLoading) {
      return (
        <div className="space-y-2">
          {[0, 1, 2].map((skeleton) => (
            <div key={`admin-premium-skeleton-${skeleton}`} className="h-12 animate-pulse rounded-lg border border-white/10 bg-white/5" />
          ))}
        </div>
      );
    }

    if (premiumSubmissions.length === 0) {
      return <p className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white/70">No premium submissions yet.</p>;
    }

    return (
      <div className="space-y-2">
        {premiumReplyError ? (
          <div className="rounded-lg border border-[#ff6b6b]/45 bg-[#ff6b6b]/10 px-3 py-2 text-xs text-[#ffd1d1]">{premiumReplyError}</div>
        ) : null}
        {premiumReplyInfo ? (
          <div className="rounded-lg border border-[#34d399]/45 bg-[#34d399]/10 px-3 py-2 text-xs text-[#bdf7df]">{premiumReplyInfo}</div>
        ) : null}

        {premiumSubmissions.map((item) => {
          const status = String(item?.status || "").toLowerCase();
          const isPending = status === "pending";
          const submissionId = Number(item?.id || 0);
          const isReplyOpen = openPremiumReplySubmissionId === submissionId;
          const replyDraft = String(premiumReplyDraftBySubmissionId?.[submissionId] || "");
          const isSendingReply = premiumReplySendingId === submissionId;
          const expiryWarningMeta = getPremiumExpiryWarningMeta(status, item?.expires_at);
          const isExpiringSoon = Boolean(expiryWarningMeta);

          return (
            <article
              key={`premium-submission-${item.id}`}
              className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-white/85"
              style={
                isExpiringSoon
                  ? {
                      borderColor: "rgba(255,213,111,0.62)",
                      background: "linear-gradient(120deg, rgba(58,42,12,0.34), rgba(38,30,10,0.3))",
                      boxShadow: "0 0 18px rgba(255,213,111,0.14)",
                    }
                  : undefined
              }
            >
              <div className="grid gap-2 md:grid-cols-[170px_1fr_1fr_auto]">
                <span className="text-xs text-white/65">#{item.id} - {formatDateTimeLabel(item.created_at)}</span>
                <span className="text-xs text-white/80">User: <span className="font-semibold text-white">@{item.username || "unknown"}</span></span>
                <span className="text-xs text-white/80">Txn ID: <span className="font-semibold text-white">{item.transaction_id || "-"}</span></span>
                <span
                  className="inline-flex items-center justify-center rounded-full border px-2 py-0.5 text-[11px] font-semibold"
                  style={
                    isPending
                      ? { borderColor: "rgba(255,213,111,0.6)", background: "rgba(255,213,111,0.16)", color: "#ffe7aa" }
                      : status === "approved"
                        ? { borderColor: "rgba(52,211,153,0.55)", background: "rgba(52,211,153,0.16)", color: "#bdf7df" }
                        : { borderColor: "rgba(255,107,107,0.55)", background: "rgba(255,107,107,0.16)", color: "#ffd1d1" }
                  }
                >
                  {status === "approved" ? "Approved" : status === "rejected" ? "Rejected" : "Waiting / Pending"}
                </span>
              </div>

              {isExpiringSoon ? (
                <p className="mt-2 inline-flex rounded-full border border-[#ffd56f]/65 bg-[#ffd56f]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#ffe7aa]">
                  Expiring in {expiryWarningMeta.daysLeft} day{expiryWarningMeta.daysLeft === 1 ? "" : "s"}
                </p>
              ) : null}

              <div className="mt-2 grid gap-2 text-xs text-white/75 md:grid-cols-4">
                <span>Amount: <span className="font-semibold text-white">INR {Number(item.amount_inr || 0)}/-</span></span>
                <span>Method: <span className="font-semibold text-white">{item.payment_method_label || item.payment_method || "-"}</span></span>
                <span>Cycle: <span className="font-semibold text-white">{item.billing_cycle_label || item.billing_cycle || "-"}</span></span>
                <span>Email: <span className="font-semibold text-white">{item.email || "-"}</span></span>
              </div>

              {item.activated_at || item.expires_at ? (
                <p className="mt-2 text-xs text-white/75">
                  Validity: <span className="font-semibold text-white">{formatDateTimeLabel(item.activated_at)}</span> to <span className="font-semibold text-white">{formatDateTimeLabel(item.expires_at)}</span>
                </p>
              ) : null}

              {item.admin_note ? (
                <p className="mt-2 rounded-md border border-white/10 bg-black/25 px-2.5 py-1.5 text-xs text-white/80">
                  Admin Note: {item.admin_note}
                </p>
              ) : null}

              {isPending ? (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => reviewPremiumSubmission(item.id, "approve")}
                    disabled={premiumActionTargetId === item.id}
                    className="rounded-md border border-[#34d399]/45 bg-[#34d399]/14 px-3 py-1 text-xs font-semibold text-[#bdf7df] transition hover:bg-[#34d399]/24 disabled:opacity-60"
                  >
                    {premiumActionTargetId === item.id ? "Processing..." : "Approve"}
                  </button>
                  <button
                    type="button"
                    onClick={() => reviewPremiumSubmission(item.id, "reject")}
                    disabled={premiumActionTargetId === item.id}
                    className="rounded-md border border-[#ff6b6b]/45 bg-[#ff6b6b]/14 px-3 py-1 text-xs font-semibold text-[#ffd1d1] transition hover:bg-[#ff6b6b]/24 disabled:opacity-60"
                  >
                    {premiumActionTargetId === item.id ? "Processing..." : "Reject"}
                  </button>
                </div>
              ) : null}

              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPremiumReplyError("");
                    setPremiumReplyInfo("");
                    setOpenPremiumReplySubmissionId((prev) => (prev === submissionId ? null : submissionId));
                  }}
                  className="rounded-md border border-[#0ab0ff]/45 bg-[#0ab0ff]/14 px-3 py-1 text-xs font-semibold text-[#cfeeff] transition hover:bg-[#0ab0ff]/24"
                >
                  {isReplyOpen ? "Close Reply" : "Reply"}
                </button>
              </div>

              {isReplyOpen ? (
                <form
                  className="mt-2 space-y-2 rounded-md border border-white/10 bg-black/25 p-2.5"
                  onSubmit={(event) => {
                    event.preventDefault();
                    sendPremiumReply(item);
                  }}
                >
                  <label className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-white/65">
                    Reply To @{item.username || "user"} (Team Hartsy)
                  </label>
                  <textarea
                    value={replyDraft}
                    onChange={(event) => setPremiumReplyDraft(submissionId, String(event.target.value || "").slice(0, 500))}
                    rows={2}
                    placeholder="Write your premium update message..."
                    className="w-full resize-none rounded-md border border-white/15 bg-black/35 px-2.5 py-2 text-xs text-white outline-none transition focus:border-[#0ab0ff]/55"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] text-white/45">{replyDraft.length}/500</span>
                    <button
                      type="submit"
                      disabled={isSendingReply}
                      className="rounded-md border border-[#34d399]/45 bg-[#34d399]/14 px-3 py-1 text-xs font-semibold text-[#bdf7df] transition hover:bg-[#34d399]/24 disabled:opacity-60"
                    >
                      {isSendingReply ? "Sending..." : "Submit Reply"}
                    </button>
                  </div>
                </form>
              ) : null}
            </article>
          );
        })}
      </div>
    );
  };

  const renderActiveSection = () => {
    if (activeSection === "moderation") {
      return renderModerationSnapshot();
    }
    if (activeSection === "reason") {
      return renderReasonDistribution();
    }
    if (activeSection === "reports") {
      return renderLatestReports();
    }
    return renderPremiumQueue();
  };

  return (
    <main className="h-[calc(100vh-0.5rem)] bg-matte bg-grain px-3 pb-2 pt-2 text-white sm:px-4 sm:pb-3 sm:pt-3">
      <section className="mx-auto h-full w-full max-w-[1460px]">
        <motion.section
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, ease: "easeOut" }}
          className="flex h-full flex-col overflow-hidden rounded-2xl border border-[#34d399]/35 bg-[linear-gradient(150deg,rgba(8,18,32,0.98),rgba(10,15,28,0.98))] shadow-[0_0_50px_rgba(52,211,153,0.14),0_0_0_1px_rgba(255,255,255,0.06)_inset]"
        >
          <div className="flex flex-wrap items-center gap-2 border-b border-white/10 bg-gradient-to-r from-[#09172a] via-[#122845] to-[#211336] px-3 py-2.5 sm:px-4 sm:py-3">
            <div className="order-1">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6ee7b7]">Admin Console</p>
              <p className="font-display text-xl text-white sm:text-2xl">Safety and Reports Panel</p>
              <p className="text-xs text-white/65 sm:text-sm">Moderation overview for reported users and abuse trends.</p>
            </div>
            <div className="order-2 ml-auto flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onBack}
                className="rounded-lg border border-white/20 bg-white/5 px-3 py-1.5 text-sm font-semibold text-white/85 transition hover:border-[#0ab0ff]/45 hover:text-[#cfeeff]"
              >
                Back
              </button>
              <button
                type="button"
                onClick={refreshAll}
                disabled={loading || premiumQueueLoading}
                className="rounded-lg border border-[#0ab0ff]/45 bg-[#0ab0ff]/15 px-3 py-1.5 text-sm font-semibold text-[#bfe9ff] transition hover:bg-[#0ab0ff]/24 disabled:opacity-60"
              >
                {loading || premiumQueueLoading ? "Refreshing..." : "Refresh"}
              </button>
              <button
                type="button"
                onClick={() => window.open(`${API_ORIGIN}/admin/`, "_blank", "noopener,noreferrer")}
                className="rounded-lg border border-[#34d399]/45 bg-[#34d399]/14 px-3 py-1.5 text-sm font-semibold text-[#bdf7df] transition hover:bg-[#34d399]/24"
              >
                Open Django Admin
              </button>
            </div>
          </div>

          <div className="min-h-0 flex-1 p-2 sm:p-3">
            {error ? (
              <div className="mb-3 rounded-xl border border-[#ff6b6b]/45 bg-[#ff6b6b]/10 px-4 py-3 text-sm text-[#ffd1d1]">
                {error}
              </div>
            ) : null}

            <div className="grid h-full min-h-0 grid-cols-1 gap-3 lg:grid-cols-[280px_minmax(0,1fr)]">
              <aside className="flex min-h-0 flex-col rounded-xl border border-white/10 bg-black/18 p-3">
                <p className="text-xs uppercase tracking-[0.14em] text-white/60">Sections</p>
                <div className="mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
                  {sectionItems.map((item) => {
                    const isActive = activeSection === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => setActiveSection(item.key)}
                        className="w-full rounded-xl border px-3 py-2 text-left transition"
                        style={{
                          borderColor: isActive ? "rgba(10,176,255,0.55)" : "rgba(255,255,255,0.12)",
                          background: isActive
                            ? "linear-gradient(120deg, rgba(10,176,255,0.2), rgba(255,79,157,0.12))"
                            : "rgba(255,255,255,0.03)",
                          boxShadow: isActive ? "0 0 16px rgba(10,176,255,0.2)" : "none",
                        }}
                      >
                        <p className="text-sm font-semibold text-white">{item.label}</p>
                        <p className="mt-0.5 text-xs text-white/65">{item.meta}</p>
                      </button>
                    );
                  })}
                </div>
              </aside>

              <section className={`${SIDEBAR_PANEL_CLASS} min-h-0`}> 
                <div className="mb-3 flex items-center justify-between gap-2">
                  <p className="text-xs uppercase tracking-[0.14em] text-white/60">
                    {ADMIN_SECTION_DEFINITIONS.find((item) => item.key === activeSection)?.label || "Section"}
                  </p>
                  {activeSection === "reports" ? <span className="text-xs text-white/55">{reports.length} loaded</span> : null}
                  {activeSection === "premium" ? <span className="text-xs text-white/55">{premiumSubmissions.length} loaded</span> : null}
                </div>

                {activeSection === "premium" && premiumQueueError ? (
                  <div className="mb-3 rounded-lg border border-[#ff6b6b]/45 bg-[#ff6b6b]/10 px-3 py-2 text-xs text-[#ffd1d1]">
                    {premiumQueueError}
                  </div>
                ) : null}

                {activeSection === "premium" ? (
                  <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                    <div className="rounded-lg border border-white/15 bg-white/[0.03] px-3 py-2">
                      <p className="text-[11px] uppercase tracking-[0.1em] text-white/60">Total</p>
                      <p className="mt-1 text-xl font-semibold text-white">{Number(premiumSummary.total || 0).toLocaleString()}</p>
                    </div>
                    <div className="rounded-lg border border-[#ffd56f]/35 bg-[#ffd56f]/10 px-3 py-2">
                      <p className="text-[11px] uppercase tracking-[0.1em] text-[#ffe7aa]">Pending</p>
                      <p className="mt-1 text-xl font-semibold text-white">{Number(premiumSummary.pending || 0).toLocaleString()}</p>
                    </div>
                    <div className="rounded-lg border border-[#34d399]/35 bg-[#34d399]/10 px-3 py-2">
                      <p className="text-[11px] uppercase tracking-[0.1em] text-[#bdf7df]">Approved</p>
                      <p className="mt-1 text-xl font-semibold text-white">{Number(premiumSummary.approved || 0).toLocaleString()}</p>
                    </div>
                    <div className="rounded-lg border border-[#ff6b6b]/35 bg-[#ff6b6b]/10 px-3 py-2">
                      <p className="text-[11px] uppercase tracking-[0.1em] text-[#ffd1d1]">Rejected</p>
                      <p className="mt-1 text-xl font-semibold text-white">{Number(premiumSummary.rejected || 0).toLocaleString()}</p>
                    </div>
                  </div>
                ) : null}

                <div className="h-[calc(100%-3.75rem)] overflow-y-auto pr-1">
                  {renderActiveSection()}
                </div>
              </section>
            </div>
          </div>
        </motion.section>
      </section>
    </main>
  );
}
