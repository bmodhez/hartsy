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

const resolveMediaUrl = (value) => {
  const raw = String(value || "").trim();
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith("//")) return `${window.location.protocol}${raw}`;
  if (raw.startsWith("/")) return `${API_ORIGIN}${raw}`;
  return `${API_ORIGIN}/${raw}`;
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

const BAN_DURATION_PRESETS = [
  { label: "30m", minutes: 30 },
  { label: "1h", minutes: 60 },
  { label: "6h", minutes: 360 },
  { label: "1d", minutes: 1440 },
  { label: "7d", minutes: 10080 },
];

const formatBanRemainingLabel = (bannedUntilValue, nowTs = Date.now()) => {
  if (!bannedUntilValue) return "0m 00s";
  const expiresAtTs = new Date(bannedUntilValue).getTime();
  if (Number.isNaN(expiresAtTs)) return "0m 00s";

  const remainingMs = expiresAtTs - nowTs;
  if (remainingMs <= 0) return "0m 00s";

  const totalSeconds = Math.ceil(remainingMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`;
  return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
};

const SIDEBAR_PANEL_CLASS =
  "rounded-[1.2rem] border border-white/14 bg-[linear-gradient(160deg,rgba(6,13,25,0.88),rgba(8,16,29,0.9))] p-4 shadow-[0_0_24px_rgba(10,176,255,0.1)] backdrop-blur-sm";

const ADMIN_SECTION_DEFINITIONS = [
  { key: "users", label: "All Users" },
  { key: "photos", label: "Profile Photo Verification Queue" },
  { key: "moderation", label: "Moderation Snapshot" },
  { key: "reason", label: "Reason Distribution" },
  { key: "reports", label: "Latest User Reports" },
  { key: "premium", label: "Premium Payment Verification Queue" },
  { key: "boost", label: "Boost Payment Verification Queue" },
];

const matchesStatusFilter = (statusValue, filterKey) => {
  if (filterKey === "all") return true;
  return String(statusValue || "").trim().toLowerCase() === filterKey;
};

const matchesUsersFilter = (userItem, filterKey) => {
  if (filterKey === "all") return true;
  if (filterKey === "premium") return Boolean(userItem?.is_premium_member);
  if (filterKey === "boost") return Boolean(userItem?.is_boost_active);
  if (filterKey === "banned") return Boolean(userItem?.is_banned);
  return true;
};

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
  const [copiedPremiumSubmissionId, setCopiedPremiumSubmissionId] = useState(null);
  const [boostQueueLoading, setBoostQueueLoading] = useState(true);
  const [boostQueueError, setBoostQueueError] = useState("");
  const [boostActionTargetId, setBoostActionTargetId] = useState(null);
  const [photoQueueLoading, setPhotoQueueLoading] = useState(true);
  const [photoQueueError, setPhotoQueueError] = useState("");
  const [photoActionTargetId, setPhotoActionTargetId] = useState(null);
  const [premiumStatusFilter, setPremiumStatusFilter] = useState("all");
  const [boostStatusFilter, setBoostStatusFilter] = useState("all");
  const [photoStatusFilter, setPhotoStatusFilter] = useState("all");
  const [usersStatusFilter, setUsersStatusFilter] = useState("all");
  const [usersLoading, setUsersLoading] = useState(true);
  const [usersError, setUsersError] = useState("");
  const [banModalUser, setBanModalUser] = useState(null);
  const [banDurationMinutes, setBanDurationMinutes] = useState("60");
  const [userBanActionLoadingId, setUserBanActionLoadingId] = useState(null);
  const [userBanActionError, setUserBanActionError] = useState("");
  const [userBanActionInfo, setUserBanActionInfo] = useState("");
  const [banClockNow, setBanClockNow] = useState(() => Date.now());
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
      total_earned: 0,
      total: 0,
      pending: 0,
      approved: 0,
      rejected: 0,
    },
    submissions: [],
  });
  const [boostQueueData, setBoostQueueData] = useState({
    summary: {
      total_earned: 0,
      total: 0,
      pending: 0,
      approved: 0,
      rejected: 0,
    },
    submissions: [],
  });
  const [photoQueueData, setPhotoQueueData] = useState({
    summary: {
      total: 0,
      pending: 0,
      approved: 0,
      rejected: 0,
    },
    submissions: [],
  });
  const [usersData, setUsersData] = useState({
    summary: {
      total: 0,
      loaded: 0,
      premium_members: 0,
      active_boost_members: 0,
      banned_users: 0,
    },
    users: [],
  });

  const loadUsers = async () => {
    setUsersLoading(true);
    setUsersError("");

    try {
      const response = await fetch(`${API_BASE}/accounts/admin/users/?limit=500`, {
        method: "GET",
        credentials: "include",
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(extractApiErrorMessage(data, "Unable to load users overview."));
      }

      setUsersData({
        summary: {
          total: Number(data?.summary?.total || 0),
          loaded: Number(data?.summary?.loaded || 0),
          premium_members: Number(data?.summary?.premium_members || 0),
          active_boost_members: Number(data?.summary?.active_boost_members || 0),
          banned_users: Number(data?.summary?.banned_users || 0),
        },
        users: Array.isArray(data?.users) ? data.users : [],
      });
    } catch (err) {
      setUsersError(err.message || "Unable to load users overview.");
    } finally {
      setUsersLoading(false);
    }
  };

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
          total_earned: Number(data?.summary?.total_earned || 0),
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

  const loadBoostQueue = async () => {
    setBoostQueueLoading(true);
    setBoostQueueError("");

    try {
      const response = await fetch(`${API_BASE}/accounts/admin/boost/submissions/?limit=150`, {
        method: "GET",
        credentials: "include",
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(extractApiErrorMessage(data, "Unable to load boost verification queue."));
      }

      setBoostQueueData({
        summary: {
          total_earned: Number(data?.summary?.total_earned || 0),
          total: Number(data?.summary?.total || 0),
          pending: Number(data?.summary?.pending || 0),
          approved: Number(data?.summary?.approved || 0),
          rejected: Number(data?.summary?.rejected || 0),
        },
        submissions: Array.isArray(data?.submissions) ? data.submissions : [],
      });
    } catch (err) {
      setBoostQueueError(err.message || "Unable to load boost verification queue.");
    } finally {
      setBoostQueueLoading(false);
    }
  };

  const reviewBoostSubmission = async (submissionId, action) => {
    setBoostActionTargetId(submissionId);
    setBoostQueueError("");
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

      const response = await fetch(`${API_BASE}/accounts/admin/boost/submissions/action/`, {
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
        throw new Error(extractApiErrorMessage(data, "Unable to review boost payment submission."));
      }
      await loadBoostQueue();
    } catch (err) {
      setBoostQueueError(err.message || "Unable to review boost payment submission.");
    } finally {
      setBoostActionTargetId(null);
    }
  };

  const loadPhotoQueue = async () => {
    setPhotoQueueLoading(true);
    setPhotoQueueError("");

    try {
      const response = await fetch(`${API_BASE}/accounts/admin/photos/submissions/?limit=200`, {
        method: "GET",
        credentials: "include",
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(extractApiErrorMessage(data, "Unable to load profile photo verification queue."));
      }

      setPhotoQueueData({
        summary: {
          total: Number(data?.summary?.total || 0),
          pending: Number(data?.summary?.pending || 0),
          approved: Number(data?.summary?.approved || 0),
          rejected: Number(data?.summary?.rejected || 0),
        },
        submissions: Array.isArray(data?.submissions) ? data.submissions : [],
      });
    } catch (err) {
      setPhotoQueueError(err.message || "Unable to load profile photo verification queue.");
    } finally {
      setPhotoQueueLoading(false);
    }
  };

  const reviewPhotoSubmission = async (submissionId, action) => {
    setPhotoActionTargetId(submissionId);
    setPhotoQueueError("");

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

      const response = await fetch(`${API_BASE}/accounts/admin/photos/submissions/action/`, {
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
        throw new Error(extractApiErrorMessage(data, "Unable to review profile photo submission."));
      }

      await loadPhotoQueue();
    } catch (err) {
      setPhotoQueueError(err.message || "Unable to review profile photo submission.");
    } finally {
      setPhotoActionTargetId(null);
    }
  };

  const refreshAll = async () => {
    await Promise.all([loadDashboard(), loadPremiumQueue(), loadBoostQueue(), loadPhotoQueue(), loadUsers()]);
  };

  useEffect(() => {
    refreshAll();
  }, []);

  useEffect(() => {
    const hasBannedUsers = usersData.users.some((item) => Boolean(item?.is_banned));
    if (!hasBannedUsers && !banModalUser) {
      return undefined;
    }

    const timerId = window.setInterval(() => {
      setBanClockNow(Date.now());
    }, 1000);

    return () => {
      window.clearInterval(timerId);
    };
  }, [usersData.users, banModalUser]);

  const summary = dashboardData.summary || {};
  const totalUsers = Number(summary.total_users || 0);
  const totalReports = Number(summary.total_reports || 0);
  const reasonBreakdown = Array.isArray(dashboardData.by_reason) ? dashboardData.by_reason : [];
  const reports = Array.isArray(dashboardData.reports) ? dashboardData.reports : [];
  const premiumSummary = premiumQueueData.summary || {};
  const premiumSubmissions = Array.isArray(premiumQueueData.submissions) ? premiumQueueData.submissions : [];
  const boostSummary = boostQueueData.summary || {};
  const boostSubmissions = Array.isArray(boostQueueData.submissions) ? boostQueueData.submissions : [];
  const photoSummary = photoQueueData.summary || {};
  const photoSubmissions = Array.isArray(photoQueueData.submissions) ? photoQueueData.submissions : [];
  const filteredPremiumSubmissions = useMemo(
    () => premiumSubmissions.filter((item) => matchesStatusFilter(item?.status, premiumStatusFilter)),
    [premiumSubmissions, premiumStatusFilter]
  );
  const filteredBoostSubmissions = useMemo(
    () => boostSubmissions.filter((item) => matchesStatusFilter(item?.status, boostStatusFilter)),
    [boostSubmissions, boostStatusFilter]
  );
  const filteredPhotoSubmissions = useMemo(
    () => photoSubmissions.filter((item) => matchesStatusFilter(item?.status, photoStatusFilter)),
    [photoSubmissions, photoStatusFilter]
  );
  const premiumLoadedLabel =
    premiumStatusFilter === "all"
      ? `${premiumSubmissions.length} loaded`
      : `${filteredPremiumSubmissions.length}/${premiumSubmissions.length} shown`;
  const boostLoadedLabel =
    boostStatusFilter === "all"
      ? `${boostSubmissions.length} loaded`
      : `${filteredBoostSubmissions.length}/${boostSubmissions.length} shown`;
  const photoLoadedLabel =
    photoStatusFilter === "all"
      ? `${photoSubmissions.length} loaded`
      : `${filteredPhotoSubmissions.length}/${photoSubmissions.length} shown`;
  const usersSummary = usersData.summary || {};
  const usersList = Array.isArray(usersData.users) ? usersData.users : [];
  const filteredUsersList = useMemo(
    () => usersList.filter((item) => matchesUsersFilter(item, usersStatusFilter)),
    [usersList, usersStatusFilter]
  );
  const usersLoadedLabel =
    usersStatusFilter === "all"
      ? `${usersList.length} loaded`
      : `${filteredUsersList.length}/${usersList.length} shown`;
  const sectionItems = [
    { key: "users", label: "All Users", meta: `${usersList.length} loaded` },
    { key: "photos", label: "Profile Photo Queue", meta: `${photoSubmissions.length} loaded` },
    { key: "moderation", label: "Moderation Snapshot", meta: `${totalUsers.toLocaleString()} users` },
    { key: "reason", label: "Reason Distribution", meta: `${reasonBreakdown.length} reasons` },
    { key: "reports", label: "Latest User Reports", meta: `${reports.length} loaded` },
    { key: "premium", label: "Premium Verification Queue", meta: `${premiumSubmissions.length} loaded` },
    { key: "boost", label: "Boost Verification Queue", meta: `${boostSubmissions.length} loaded` },
  ];

  const submitUserBanAction = async (targetUserId, actionType, durationMinutesValue = null) => {
    const userId = Number(targetUserId || 0);
    if (!userId) {
      setUserBanActionError("Invalid user selected.");
      return;
    }

    setUserBanActionLoadingId(userId);
    setUserBanActionError("");
    setUserBanActionInfo("");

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

      const payload = {
        user_id: userId,
        action: actionType,
      };

      if (actionType === "ban") {
        payload.duration_minutes = durationMinutesValue;
      }

      const response = await fetch(`${API_BASE}/accounts/admin/users/ban-action/`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "X-CSRFToken": csrfToken,
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(extractApiErrorMessage(data, "Unable to update user ban status."));
      }

      setUserBanActionInfo(String(data?.detail || "User ban status updated."));
      await loadUsers();
      setBanModalUser(null);
    } catch (err) {
      setUserBanActionError(err.message || "Unable to update user ban status.");
    } finally {
      setUserBanActionLoadingId(null);
    }
  };

  const renderAllUsers = () => {
    if (usersLoading) {
      return (
        <div className="space-y-2">
          {[0, 1, 2, 3].map((skeleton) => (
            <div key={`admin-users-skeleton-${skeleton}`} className="h-11 animate-pulse rounded-lg border border-white/10 bg-white/5" />
          ))}
        </div>
      );
    }

    if (usersList.length === 0) {
      return <p className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white/70">No users found.</p>;
    }

    if (filteredUsersList.length === 0) {
      return <p className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white/70">No users found for selected filter.</p>;
    }

    return (
      <div className="overflow-hidden rounded-lg border border-white/10 bg-black/20">
        <div className="max-h-[540px] overflow-auto">
          <table className="min-w-full text-left text-sm text-white/85">
            <thead className="sticky top-0 z-10 bg-[#0c1727] text-[11px] uppercase tracking-[0.12em] text-white/65">
              <tr>
                <th className="px-3 py-2">Name</th>
                <th className="px-3 py-2">Email</th>
                <th className="px-3 py-2">City</th>
                <th className="px-3 py-2">Email Verified</th>
                <th className="px-3 py-2">IsPremium Member</th>
                <th className="px-3 py-2">IsBoostActive</th>
                <th className="px-3 py-2">Ban</th>
              </tr>
            </thead>
            <tbody>
              {filteredUsersList.map((item) => {
                const isEmailVerified = Boolean(item?.is_email_verified);
                const isPremium = Boolean(item?.is_premium_member);
                const isBoostActive = Boolean(item?.is_boost_active);
                const isBanned = Boolean(item?.is_banned);
                const isRowActionLoading = userBanActionLoadingId === Number(item?.id || 0);
                return (
                  <tr key={`admin-user-${item?.id || item?.username || "unknown"}`} className="border-t border-white/8">
                    <td className="px-3 py-2.5">
                      <p className="font-semibold text-white">{item?.name || item?.username || "-"}</p>
                      <p className="text-xs text-white/55">@{item?.username || "unknown"}</p>
                    </td>
                    <td className="px-3 py-2.5 text-white/85">{item?.email || "-"}</td>
                    <td className="px-3 py-2.5 text-white/85">{item?.city || "-"}</td>
                    <td className="px-3 py-2.5">
                      <span
                        className="inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold"
                        style={
                          isEmailVerified
                            ? { borderColor: "rgba(52,211,153,0.55)", background: "rgba(52,211,153,0.16)", color: "#bdf7df" }
                            : { borderColor: "rgba(255,255,255,0.2)", background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.78)" }
                        }
                      >
                        {isEmailVerified ? "Yes" : "No"}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className="inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold"
                        style={
                          isPremium
                            ? { borderColor: "rgba(52,211,153,0.55)", background: "rgba(52,211,153,0.16)", color: "#bdf7df" }
                            : { borderColor: "rgba(255,255,255,0.2)", background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.78)" }
                        }
                      >
                        {isPremium ? "Yes" : "No"}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className="inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold"
                        style={
                          isBoostActive
                            ? { borderColor: "rgba(10,176,255,0.55)", background: "rgba(10,176,255,0.16)", color: "#ccefff" }
                            : { borderColor: "rgba(255,255,255,0.2)", background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.78)" }
                        }
                      >
                        {isBoostActive ? "Yes" : "No"}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setUserBanActionError("");
                            setUserBanActionInfo("");
                            setBanDurationMinutes("60");
                            setBanModalUser(item);
                          }}
                          disabled={isRowActionLoading}
                          className="rounded-md border border-[#ff6b6b]/55 bg-[#ff6b6b]/16 px-2.5 py-1 text-[11px] font-semibold text-[#ffd1d1] transition hover:bg-[#ff6b6b]/26 disabled:opacity-60"
                        >
                          {isBanned ? "Edit Ban" : "Ban"}
                        </button>

                        {isBanned ? (
                          <button
                            type="button"
                            onClick={() => submitUserBanAction(item?.id, "unban")}
                            disabled={isRowActionLoading}
                            className="rounded-md border border-[#34d399]/50 bg-[#34d399]/14 px-2.5 py-1 text-[11px] font-semibold text-[#bdf7df] transition hover:bg-[#34d399]/24 disabled:opacity-60"
                          >
                            {isRowActionLoading ? "..." : "Unban"}
                          </button>
                        ) : null}

                        {isBanned ? (
                          <span className="text-[10px] font-semibold text-[#ffb9c9]">
                            {formatBanRemainingLabel(item?.banned_until, banClockNow)}
                          </span>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  const renderPhotoQueue = () => {
    if (photoQueueLoading) {
      return (
        <div className="space-y-2">
          {[0, 1, 2].map((skeleton) => (
            <div key={`admin-photo-skeleton-${skeleton}`} className="h-12 animate-pulse rounded-lg border border-white/10 bg-white/5" />
          ))}
        </div>
      );
    }

    if (photoSubmissions.length === 0) {
      return <p className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white/70">No profile photo submissions yet.</p>;
    }

    if (filteredPhotoSubmissions.length === 0) {
      return <p className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white/70">No photo submissions for selected status.</p>;
    }

    return (
      <div className="space-y-2">
        {filteredPhotoSubmissions.map((item) => {
          const status = String(item?.status || "").toLowerCase();
          const isPending = status === "pending";
          const photoUrl = resolveMediaUrl(item?.photo_url);
          const hasPhoto = Boolean(photoUrl);
          return (
            <article
              key={`photo-submission-${item.id}`}
              className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-white/85"
            >
              <div className="grid gap-2 md:grid-cols-[170px_1fr_1fr_auto]">
                <span className="text-xs text-white/65">#{item.id} - {formatDateTimeLabel(item.created_at)}</span>
                <span className="text-xs text-white/80">User: <span className="font-semibold text-white">@{item.username || "unknown"}</span></span>
                <span className="text-xs text-white/80">Reviewed By: <span className="font-semibold text-white">{item.reviewed_by || "-"}</span></span>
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

              <div className="mt-2 flex flex-wrap items-center gap-3">
                <div className="h-16 w-16 overflow-hidden rounded-md border border-white/15 bg-black/25">
                  {hasPhoto ? (
                    <img src={photoUrl} alt={`Profile submission ${item.id}`} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[10px] text-white/50">No Photo</div>
                  )}
                </div>
                {hasPhoto ? (
                  <a
                    href={photoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-md border border-[#0ab0ff]/45 bg-[#0ab0ff]/12 px-3 py-1 text-xs font-semibold text-[#cfeeff] transition hover:bg-[#0ab0ff]/24"
                  >
                    Open Photo
                  </a>
                ) : null}
                <span className="text-xs text-white/60">Reviewed At: {formatDateTimeLabel(item.reviewed_at)}</span>
              </div>

              {item.admin_note ? (
                <p className="mt-2 rounded-md border border-white/10 bg-black/25 px-2.5 py-1.5 text-xs text-white/80">
                  Admin Note: {item.admin_note}
                </p>
              ) : null}

              {isPending ? (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => reviewPhotoSubmission(item.id, "approve")}
                    disabled={photoActionTargetId === item.id}
                    className="rounded-md border border-[#34d399]/45 bg-[#34d399]/14 px-3 py-1 text-xs font-semibold text-[#bdf7df] transition hover:bg-[#34d399]/24 disabled:opacity-60"
                  >
                    {photoActionTargetId === item.id ? "Processing..." : "Approve"}
                  </button>
                  <button
                    type="button"
                    onClick={() => reviewPhotoSubmission(item.id, "reject")}
                    disabled={photoActionTargetId === item.id}
                    className="rounded-md border border-[#ff6b6b]/45 bg-[#ff6b6b]/14 px-3 py-1 text-xs font-semibold text-[#ffd1d1] transition hover:bg-[#ff6b6b]/24 disabled:opacity-60"
                  >
                    {photoActionTargetId === item.id ? "Processing..." : "Reject"}
                  </button>
                </div>
              ) : null}
            </article>
          );
        })}
      </div>
    );
  };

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
    const copyPremiumTransactionId = async (submissionId, transactionIdValue) => {
      const transactionId = String(transactionIdValue || "").trim();
      if (!transactionId || transactionId === "-") return;

      try {
        await navigator.clipboard.writeText(transactionId);
        setCopiedPremiumSubmissionId(submissionId);
        window.setTimeout(() => {
          setCopiedPremiumSubmissionId((prev) => (prev === submissionId ? null : prev));
        }, 1500);
      } catch {
        setPremiumQueueError("Unable to copy transaction ID right now.");
      }
    };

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

    if (filteredPremiumSubmissions.length === 0) {
      return <p className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white/70">No premium submissions for selected status.</p>;
    }

    return (
      <div className="space-y-2">
        {premiumReplyError ? (
          <div className="rounded-lg border border-[#ff6b6b]/45 bg-[#ff6b6b]/10 px-3 py-2 text-xs text-[#ffd1d1]">{premiumReplyError}</div>
        ) : null}
        {premiumReplyInfo ? (
          <div className="rounded-lg border border-[#34d399]/45 bg-[#34d399]/10 px-3 py-2 text-xs text-[#bdf7df]">{premiumReplyInfo}</div>
        ) : null}

        {filteredPremiumSubmissions.map((item) => {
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
                <span className="text-xs text-white/65">{formatDateTimeLabel(item.created_at)}</span>
                <span className="text-xs text-white/80">User: <span className="font-semibold text-white">@{item.username || "unknown"}</span></span>
                <div className="flex items-center gap-1.5 text-xs text-white/80">
                  <span>Txn ID: <span className="font-semibold text-white">{item.transaction_id || "-"}</span></span>
                  {String(item.transaction_id || "").trim() ? (
                    <button
                      type="button"
                      onClick={() => copyPremiumTransactionId(submissionId, item.transaction_id)}
                      className="inline-flex h-5 w-5 items-center justify-center rounded border border-white/20 bg-white/5 text-white/70 transition hover:border-[#0ab0ff]/45 hover:text-[#9fdcff]"
                      title={copiedPremiumSubmissionId === submissionId ? "Copied" : "Copy transaction ID"}
                      aria-label={copiedPremiumSubmissionId === submissionId ? "Copied transaction ID" : "Copy transaction ID"}
                    >
                      {copiedPremiumSubmissionId === submissionId ? (
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                          <path d="M20 7L9 18l-5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      ) : (
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                          <rect x="9" y="9" width="10" height="10" rx="2" stroke="currentColor" strokeWidth="1.6" />
                          <rect x="5" y="5" width="10" height="10" rx="2" stroke="currentColor" strokeWidth="1.6" />
                        </svg>
                      )}
                    </button>
                  ) : null}
                </div>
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

  const renderBoostQueue = () => {
    if (boostQueueLoading) {
      return (
        <div className="space-y-2">
          {[0, 1, 2].map((skeleton) => (
            <div key={`admin-boost-skeleton-${skeleton}`} className="h-12 animate-pulse rounded-lg border border-white/10 bg-white/5" />
          ))}
        </div>
      );
    }

    if (boostSubmissions.length === 0) {
      return <p className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white/70">No boost submissions yet.</p>;
    }

    if (filteredBoostSubmissions.length === 0) {
      return <p className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white/70">No boost submissions for selected status.</p>;
    }

    return (
      <div className="space-y-2">
        {filteredBoostSubmissions.map((item) => {
          const status = String(item?.status || "").toLowerCase();
          const isPending = status === "pending";
          const isActive = String(item?.lifecycle_status || "").toLowerCase() === "active";

          return (
            <article
              key={`boost-submission-${item.id}`}
              className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-white/85"
              style={
                isActive
                  ? {
                      borderColor: "rgba(52,211,153,0.58)",
                      background: "linear-gradient(120deg, rgba(15,47,35,0.4), rgba(12,38,30,0.34))",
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

              <div className="mt-2 grid gap-2 text-xs text-white/75 md:grid-cols-4">
                <span>Amount: <span className="font-semibold text-white">INR {Number(item.amount_inr || 0)}/-</span></span>
                <span>Method: <span className="font-semibold text-white">{item.payment_method_label || item.payment_method || "-"}</span></span>
                <span>Plan: <span className="font-semibold text-white">{item.plan_label || item.plan_key || "-"}</span></span>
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
                    onClick={() => reviewBoostSubmission(item.id, "approve")}
                    disabled={boostActionTargetId === item.id}
                    className="rounded-md border border-[#34d399]/45 bg-[#34d399]/14 px-3 py-1 text-xs font-semibold text-[#bdf7df] transition hover:bg-[#34d399]/24 disabled:opacity-60"
                  >
                    {boostActionTargetId === item.id ? "Processing..." : "Approve"}
                  </button>
                  <button
                    type="button"
                    onClick={() => reviewBoostSubmission(item.id, "reject")}
                    disabled={boostActionTargetId === item.id}
                    className="rounded-md border border-[#ff6b6b]/45 bg-[#ff6b6b]/14 px-3 py-1 text-xs font-semibold text-[#ffd1d1] transition hover:bg-[#ff6b6b]/24 disabled:opacity-60"
                  >
                    {boostActionTargetId === item.id ? "Processing..." : "Reject"}
                  </button>
                </div>
              ) : null}
            </article>
          );
        })}
      </div>
    );
  };

  const renderActiveSection = () => {
    if (activeSection === "users") {
      return renderAllUsers();
    }
    if (activeSection === "photos") {
      return renderPhotoQueue();
    }
    if (activeSection === "moderation") {
      return renderModerationSnapshot();
    }
    if (activeSection === "reason") {
      return renderReasonDistribution();
    }
    if (activeSection === "reports") {
      return renderLatestReports();
    }
    if (activeSection === "premium") {
      return renderPremiumQueue();
    }
    return renderBoostQueue();
  };

  return (
    <>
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
                disabled={loading || premiumQueueLoading || boostQueueLoading || photoQueueLoading || usersLoading}
                className="rounded-lg border border-[#0ab0ff]/45 bg-[#0ab0ff]/15 px-3 py-1.5 text-sm font-semibold text-[#bfe9ff] transition hover:bg-[#0ab0ff]/24 disabled:opacity-60"
              >
                {loading || premiumQueueLoading || boostQueueLoading || photoQueueLoading || usersLoading ? "Refreshing..." : "Refresh"}
              </button>
              <button
                type="button"
                onClick={() => window.open(`${API_ORIGIN}/bhavin_rich/`, "_blank", "noopener,noreferrer")}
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

              <section className={`${SIDEBAR_PANEL_CLASS} flex min-h-0 flex-col`}>
                <div className="mb-3 flex items-center justify-between gap-2">
                  <p className="text-xs uppercase tracking-[0.14em] text-white/60">
                    {ADMIN_SECTION_DEFINITIONS.find((item) => item.key === activeSection)?.label || "Section"}
                  </p>
                  {activeSection === "users" ? <span className="text-xs text-white/55">{usersLoadedLabel}</span> : null}
                  {activeSection === "photos" ? <span className="text-xs text-white/55">{photoLoadedLabel}</span> : null}
                  {activeSection === "reports" ? <span className="text-xs text-white/55">{reports.length} loaded</span> : null}
                  {activeSection === "premium" ? <span className="text-xs text-white/55">{premiumLoadedLabel}</span> : null}
                  {activeSection === "boost" ? <span className="text-xs text-white/55">{boostLoadedLabel}</span> : null}
                </div>

                {activeSection === "users" && usersError ? (
                  <div className="mb-3 rounded-lg border border-[#ff6b6b]/45 bg-[#ff6b6b]/10 px-3 py-2 text-xs text-[#ffd1d1]">
                    {usersError}
                  </div>
                ) : null}

                {activeSection === "users" && userBanActionError ? (
                  <div className="mb-3 rounded-lg border border-[#ff6b6b]/45 bg-[#ff6b6b]/10 px-3 py-2 text-xs text-[#ffd1d1]">
                    {userBanActionError}
                  </div>
                ) : null}

                {activeSection === "users" && userBanActionInfo ? (
                  <div className="mb-3 rounded-lg border border-[#34d399]/45 bg-[#34d399]/10 px-3 py-2 text-xs text-[#bdf7df]">
                    {userBanActionInfo}
                  </div>
                ) : null}

                {activeSection === "photos" && photoQueueError ? (
                  <div className="mb-3 rounded-lg border border-[#ff6b6b]/45 bg-[#ff6b6b]/10 px-3 py-2 text-xs text-[#ffd1d1]">
                    {photoQueueError}
                  </div>
                ) : null}

                {activeSection === "users" ? (
                  <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
                    <div className="rounded-lg border border-white/15 bg-white/[0.03] px-3 py-2">
                      <p className="text-[11px] uppercase tracking-[0.1em] text-white/60">Total Users</p>
                      <p className="mt-1 text-xl font-semibold text-white">{Number(usersSummary.total || 0).toLocaleString()}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setUsersStatusFilter("all")}
                      className="rounded-lg border px-3 py-2 text-left transition"
                      style={{
                        borderColor: usersStatusFilter === "all" ? "rgba(10,176,255,0.7)" : "rgba(10,176,255,0.35)",
                        background: usersStatusFilter === "all" ? "rgba(10,176,255,0.18)" : "rgba(10,176,255,0.1)",
                        boxShadow: usersStatusFilter === "all" ? "0 0 14px rgba(10,176,255,0.22)" : "none",
                      }}
                    >
                      <p className="text-[11px] uppercase tracking-[0.1em] text-[#ccefff]">Loaded</p>
                      <p className="mt-1 text-xl font-semibold text-white">{Number(usersSummary.loaded || 0).toLocaleString()}</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setUsersStatusFilter("premium")}
                      className="rounded-lg border px-3 py-2 text-left transition"
                      style={{
                        borderColor: usersStatusFilter === "premium" ? "rgba(52,211,153,0.72)" : "rgba(52,211,153,0.35)",
                        background: usersStatusFilter === "premium" ? "rgba(52,211,153,0.2)" : "rgba(52,211,153,0.1)",
                        boxShadow: usersStatusFilter === "premium" ? "0 0 14px rgba(52,211,153,0.22)" : "none",
                      }}
                    >
                      <p className="text-[11px] uppercase tracking-[0.1em] text-[#bdf7df]">Premium Members</p>
                      <p className="mt-1 text-xl font-semibold text-white">{Number(usersSummary.premium_members || 0).toLocaleString()}</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setUsersStatusFilter("boost")}
                      className="rounded-lg border px-3 py-2 text-left transition"
                      style={{
                        borderColor: usersStatusFilter === "boost" ? "rgba(255,213,111,0.72)" : "rgba(255,213,111,0.35)",
                        background: usersStatusFilter === "boost" ? "rgba(255,213,111,0.2)" : "rgba(255,213,111,0.1)",
                        boxShadow: usersStatusFilter === "boost" ? "0 0 14px rgba(255,213,111,0.22)" : "none",
                      }}
                    >
                      <p className="text-[11px] uppercase tracking-[0.1em] text-[#ffe7aa]">Active Boost</p>
                      <p className="mt-1 text-xl font-semibold text-white">{Number(usersSummary.active_boost_members || 0).toLocaleString()}</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setUsersStatusFilter("banned")}
                      className="rounded-lg border px-3 py-2 text-left transition"
                      style={{
                        borderColor: usersStatusFilter === "banned" ? "rgba(255,107,107,0.72)" : "rgba(255,107,107,0.35)",
                        background: usersStatusFilter === "banned" ? "rgba(255,107,107,0.2)" : "rgba(255,107,107,0.1)",
                        boxShadow: usersStatusFilter === "banned" ? "0 0 14px rgba(255,107,107,0.22)" : "none",
                      }}
                    >
                      <p className="text-[11px] uppercase tracking-[0.1em] text-[#ffd1d1]">Banned Users</p>
                      <p className="mt-1 text-xl font-semibold text-white">{Number(usersSummary.banned_users || 0).toLocaleString()}</p>
                    </button>
                  </div>
                ) : null}

                {activeSection === "photos" ? (
                  <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
                    <button
                      type="button"
                      onClick={() => setPhotoStatusFilter("pending")}
                      className="rounded-lg border px-3 py-2 text-left transition"
                      style={{
                        borderColor: photoStatusFilter === "pending" ? "rgba(255,213,111,0.72)" : "rgba(255,213,111,0.35)",
                        background: photoStatusFilter === "pending" ? "rgba(255,213,111,0.2)" : "rgba(255,213,111,0.1)",
                        boxShadow: photoStatusFilter === "pending" ? "0 0 16px rgba(255,213,111,0.2)" : "none",
                      }}
                    >
                      <p className="text-[11px] uppercase tracking-[0.1em] text-[#ffe7aa]">Pending</p>
                      <p className="mt-1 text-xl font-semibold text-white">{Number(photoSummary.pending || 0).toLocaleString()}</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPhotoStatusFilter("approved")}
                      className="rounded-lg border px-3 py-2 text-left transition"
                      style={{
                        borderColor: photoStatusFilter === "approved" ? "rgba(52,211,153,0.72)" : "rgba(52,211,153,0.35)",
                        background: photoStatusFilter === "approved" ? "rgba(52,211,153,0.2)" : "rgba(52,211,153,0.1)",
                        boxShadow: photoStatusFilter === "approved" ? "0 0 16px rgba(52,211,153,0.2)" : "none",
                      }}
                    >
                      <p className="text-[11px] uppercase tracking-[0.1em] text-[#bdf7df]">Approved</p>
                      <p className="mt-1 text-xl font-semibold text-white">{Number(photoSummary.approved || 0).toLocaleString()}</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPhotoStatusFilter("rejected")}
                      className="rounded-lg border px-3 py-2 text-left transition"
                      style={{
                        borderColor: photoStatusFilter === "rejected" ? "rgba(255,107,107,0.72)" : "rgba(255,107,107,0.35)",
                        background: photoStatusFilter === "rejected" ? "rgba(255,107,107,0.2)" : "rgba(255,107,107,0.1)",
                        boxShadow: photoStatusFilter === "rejected" ? "0 0 16px rgba(255,107,107,0.2)" : "none",
                      }}
                    >
                      <p className="text-[11px] uppercase tracking-[0.1em] text-[#ffd1d1]">Rejected</p>
                      <p className="mt-1 text-xl font-semibold text-white">{Number(photoSummary.rejected || 0).toLocaleString()}</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPhotoStatusFilter("all")}
                      className="rounded-lg border px-3 py-2 text-left transition"
                      style={{
                        borderColor: photoStatusFilter === "all" ? "rgba(255,255,255,0.38)" : "rgba(255,255,255,0.15)",
                        background: photoStatusFilter === "all" ? "rgba(255,255,255,0.1)" : "rgba(255,255,255,0.03)",
                        boxShadow: photoStatusFilter === "all" ? "0 0 12px rgba(255,255,255,0.12)" : "none",
                      }}
                    >
                      <p className="text-[11px] uppercase tracking-[0.1em] text-white/60">Total</p>
                      <p className="mt-1 text-xl font-semibold text-white">{Number(photoSummary.total || 0).toLocaleString()}</p>
                    </button>
                  </div>
                ) : null}

                {activeSection === "premium" && premiumQueueError ? (
                  <div className="mb-3 rounded-lg border border-[#ff6b6b]/45 bg-[#ff6b6b]/10 px-3 py-2 text-xs text-[#ffd1d1]">
                    {premiumQueueError}
                  </div>
                ) : null}

                {activeSection === "boost" && boostQueueError ? (
                  <div className="mb-3 rounded-lg border border-[#ff6b6b]/45 bg-[#ff6b6b]/10 px-3 py-2 text-xs text-[#ffd1d1]">
                    {boostQueueError}
                  </div>
                ) : null}

                {activeSection === "premium" ? (
                  <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
                    <div className="rounded-lg border border-white/15 bg-white/[0.03] px-3 py-2">
                      <p className="text-[11px] uppercase tracking-[0.1em] text-white/60">Total Earned</p>
                      <p className="mt-1 text-xl font-semibold text-white">INR {Number(premiumSummary.total_earned || 0).toLocaleString()}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPremiumStatusFilter("pending")}
                      className="rounded-lg border px-3 py-2 text-left transition"
                      style={{
                        borderColor:
                          premiumStatusFilter === "pending" ? "rgba(255,213,111,0.72)" : "rgba(255,213,111,0.35)",
                        background:
                          premiumStatusFilter === "pending" ? "rgba(255,213,111,0.2)" : "rgba(255,213,111,0.1)",
                        boxShadow: premiumStatusFilter === "pending" ? "0 0 16px rgba(255,213,111,0.2)" : "none",
                      }}
                    >
                      <p className="text-[11px] uppercase tracking-[0.1em] text-[#ffe7aa]">Pending</p>
                      <p className="mt-1 text-xl font-semibold text-white">{Number(premiumSummary.pending || 0).toLocaleString()}</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPremiumStatusFilter("approved")}
                      className="rounded-lg border px-3 py-2 text-left transition"
                      style={{
                        borderColor:
                          premiumStatusFilter === "approved" ? "rgba(52,211,153,0.72)" : "rgba(52,211,153,0.35)",
                        background:
                          premiumStatusFilter === "approved" ? "rgba(52,211,153,0.2)" : "rgba(52,211,153,0.1)",
                        boxShadow: premiumStatusFilter === "approved" ? "0 0 16px rgba(52,211,153,0.2)" : "none",
                      }}
                    >
                      <p className="text-[11px] uppercase tracking-[0.1em] text-[#bdf7df]">Approved</p>
                      <p className="mt-1 text-xl font-semibold text-white">{Number(premiumSummary.approved || 0).toLocaleString()}</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPremiumStatusFilter("rejected")}
                      className="rounded-lg border px-3 py-2 text-left transition"
                      style={{
                        borderColor:
                          premiumStatusFilter === "rejected" ? "rgba(255,107,107,0.72)" : "rgba(255,107,107,0.35)",
                        background:
                          premiumStatusFilter === "rejected" ? "rgba(255,107,107,0.2)" : "rgba(255,107,107,0.1)",
                        boxShadow: premiumStatusFilter === "rejected" ? "0 0 16px rgba(255,107,107,0.2)" : "none",
                      }}
                    >
                      <p className="text-[11px] uppercase tracking-[0.1em] text-[#ffd1d1]">Rejected</p>
                      <p className="mt-1 text-xl font-semibold text-white">{Number(premiumSummary.rejected || 0).toLocaleString()}</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPremiumStatusFilter("all")}
                      className="rounded-lg border px-3 py-2 text-left transition"
                      style={{
                        borderColor: premiumStatusFilter === "all" ? "rgba(255,255,255,0.38)" : "rgba(255,255,255,0.15)",
                        background: premiumStatusFilter === "all" ? "rgba(255,255,255,0.1)" : "rgba(255,255,255,0.03)",
                        boxShadow: premiumStatusFilter === "all" ? "0 0 12px rgba(255,255,255,0.12)" : "none",
                      }}
                    >
                      <p className="text-[11px] uppercase tracking-[0.1em] text-white/60">Total</p>
                      <p className="mt-1 text-xl font-semibold text-white">{Number(premiumSummary.total || 0).toLocaleString()}</p>
                    </button>
                  </div>
                ) : null}

                {activeSection === "boost" ? (
                  <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
                    <div className="rounded-lg border border-white/15 bg-white/[0.03] px-3 py-2">
                      <p className="text-[11px] uppercase tracking-[0.1em] text-white/60">Total Earned</p>
                      <p className="mt-1 text-xl font-semibold text-white">INR {Number(boostSummary.total_earned || 0).toLocaleString()}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setBoostStatusFilter("pending")}
                      className="rounded-lg border px-3 py-2 text-left transition"
                      style={{
                        borderColor:
                          boostStatusFilter === "pending" ? "rgba(255,213,111,0.72)" : "rgba(255,213,111,0.35)",
                        background:
                          boostStatusFilter === "pending" ? "rgba(255,213,111,0.2)" : "rgba(255,213,111,0.1)",
                        boxShadow: boostStatusFilter === "pending" ? "0 0 16px rgba(255,213,111,0.2)" : "none",
                      }}
                    >
                      <p className="text-[11px] uppercase tracking-[0.1em] text-[#ffe7aa]">Pending</p>
                      <p className="mt-1 text-xl font-semibold text-white">{Number(boostSummary.pending || 0).toLocaleString()}</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setBoostStatusFilter("approved")}
                      className="rounded-lg border px-3 py-2 text-left transition"
                      style={{
                        borderColor:
                          boostStatusFilter === "approved" ? "rgba(52,211,153,0.72)" : "rgba(52,211,153,0.35)",
                        background:
                          boostStatusFilter === "approved" ? "rgba(52,211,153,0.2)" : "rgba(52,211,153,0.1)",
                        boxShadow: boostStatusFilter === "approved" ? "0 0 16px rgba(52,211,153,0.2)" : "none",
                      }}
                    >
                      <p className="text-[11px] uppercase tracking-[0.1em] text-[#bdf7df]">Approved</p>
                      <p className="mt-1 text-xl font-semibold text-white">{Number(boostSummary.approved || 0).toLocaleString()}</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setBoostStatusFilter("rejected")}
                      className="rounded-lg border px-3 py-2 text-left transition"
                      style={{
                        borderColor:
                          boostStatusFilter === "rejected" ? "rgba(255,107,107,0.72)" : "rgba(255,107,107,0.35)",
                        background:
                          boostStatusFilter === "rejected" ? "rgba(255,107,107,0.2)" : "rgba(255,107,107,0.1)",
                        boxShadow: boostStatusFilter === "rejected" ? "0 0 16px rgba(255,107,107,0.2)" : "none",
                      }}
                    >
                      <p className="text-[11px] uppercase tracking-[0.1em] text-[#ffd1d1]">Rejected</p>
                      <p className="mt-1 text-xl font-semibold text-white">{Number(boostSummary.rejected || 0).toLocaleString()}</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setBoostStatusFilter("all")}
                      className="rounded-lg border px-3 py-2 text-left transition"
                      style={{
                        borderColor: boostStatusFilter === "all" ? "rgba(255,255,255,0.38)" : "rgba(255,255,255,0.15)",
                        background: boostStatusFilter === "all" ? "rgba(255,255,255,0.1)" : "rgba(255,255,255,0.03)",
                        boxShadow: boostStatusFilter === "all" ? "0 0 12px rgba(255,255,255,0.12)" : "none",
                      }}
                    >
                      <p className="text-[11px] uppercase tracking-[0.1em] text-white/60">Total</p>
                      <p className="mt-1 text-xl font-semibold text-white">{Number(boostSummary.total || 0).toLocaleString()}</p>
                    </button>
                  </div>
                ) : null}

                <div className="min-h-0 flex-1 overflow-y-auto pr-1">
                  {renderActiveSection()}
                </div>
              </section>
            </div>
          </div>
        </motion.section>
      </section>
      </main>

      {banModalUser ? (
        <div className="fixed inset-0 z-[190] flex items-center justify-center bg-[rgba(2,6,14,0.82)] px-4 py-6 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-[#ff6b6b]/35 bg-[linear-gradient(160deg,rgba(20,10,16,0.98),rgba(13,10,20,0.98))] p-4 shadow-[0_0_40px_rgba(255,107,107,0.24)]">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#ffb9c9]">Ban Control</p>
            <p className="mt-1 font-display text-2xl text-white">@{banModalUser?.username || "user"}</p>
            <p className="mt-1 text-sm text-white/70">Select ban duration to block this account from Hartsy.</p>

            {Boolean(banModalUser?.is_banned) ? (
              <p className="mt-3 rounded-lg border border-[#ff6b6b]/35 bg-[#ff6b6b]/10 px-3 py-2 text-xs text-[#ffd1d1]">
                Already banned. Time left: {formatBanRemainingLabel(banModalUser?.banned_until, banClockNow)}
              </p>
            ) : null}

            <div className="mt-3 flex flex-wrap gap-2">
              {BAN_DURATION_PRESETS.map((item) => {
                const isSelected = Number(banDurationMinutes || 0) === item.minutes;
                return (
                  <button
                    key={`ban-duration-${item.minutes}`}
                    type="button"
                    onClick={() => setBanDurationMinutes(String(item.minutes))}
                    className="rounded-md border px-2.5 py-1 text-xs font-semibold transition"
                    style={{
                      borderColor: isSelected ? "rgba(255,107,107,0.62)" : "rgba(255,255,255,0.2)",
                      background: isSelected ? "rgba(255,107,107,0.2)" : "rgba(255,255,255,0.04)",
                      color: isSelected ? "#ffd1d1" : "rgba(255,255,255,0.78)",
                    }}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            <label className="mt-3 block">
              <span className="mb-1 block text-xs uppercase tracking-[0.12em] text-white/60">Custom Minutes</span>
              <input
                type="number"
                min="1"
                max="525600"
                value={banDurationMinutes}
                onChange={(event) => setBanDurationMinutes(String(event.target.value || ""))}
                className="w-full rounded-lg border border-white/15 bg-black/35 px-3 py-2 text-sm text-white outline-none transition focus:border-[#ff6b6b]/55"
              />
            </label>

            <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setBanModalUser(null)}
                className="rounded-md border border-white/20 bg-white/5 px-3 py-1.5 text-sm font-semibold text-white/80 transition hover:text-white"
              >
                Cancel
              </button>

              {Boolean(banModalUser?.is_banned) ? (
                <button
                  type="button"
                  onClick={() => submitUserBanAction(banModalUser?.id, "unban")}
                  disabled={userBanActionLoadingId === Number(banModalUser?.id || 0)}
                  className="rounded-md border border-[#34d399]/45 bg-[#34d399]/14 px-3 py-1.5 text-sm font-semibold text-[#bdf7df] transition hover:bg-[#34d399]/24 disabled:opacity-60"
                >
                  {userBanActionLoadingId === Number(banModalUser?.id || 0) ? "Working..." : "Unban"}
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => {
                  const parsedMinutes = Number.parseInt(String(banDurationMinutes || "0"), 10);
                  if (!Number.isFinite(parsedMinutes) || parsedMinutes <= 0) {
                    setUserBanActionError("Please enter a valid ban duration in minutes.");
                    return;
                  }
                  submitUserBanAction(banModalUser?.id, "ban", parsedMinutes);
                }}
                disabled={userBanActionLoadingId === Number(banModalUser?.id || 0)}
                className="rounded-md border border-[#ff6b6b]/55 bg-[#ff6b6b]/16 px-3 py-1.5 text-sm font-semibold text-[#ffd1d1] transition hover:bg-[#ff6b6b]/26 disabled:opacity-60"
              >
                {userBanActionLoadingId === Number(banModalUser?.id || 0) ? "Banning..." : "Ban User"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
