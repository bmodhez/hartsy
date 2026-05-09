import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import matchSound from "../assets/matchsound.mp3";
import navLogo from "../assets/navlogo.png";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api";
const API_ORIGIN = API_BASE.replace(/\/api\/?$/, "");
const DEFAULT_PROFILE_PFP = "/default-avatar.svg";
const MATCH_CELEBRATION_DURATION_MS = 5000;
const REPORT_REASON_OPTIONS = [
  { value: "FAKE_PROFILE", label: "Fake profile" },
  { value: "ABUSE", label: "Abuse / bad behavior" },
  { value: "INAPPROPRIATE_PHOTOS", label: "Inappropriate photos" },
  { value: "SCAM", label: "Scam / fraud" },
  { value: "OTHER", label: "Other" },
];
const REPORT_OTHER_MAX_LENGTH = 150;
const PROFILE_LOAD_TIMEOUT_MS = 15000;

const getCookieValue = (name) => {
  const cookieString = document.cookie || "";
  const parts = cookieString.split(";").map((part) => part.trim());
  const match = parts.find((part) => part.startsWith(`${name}=`));
  if (!match) return "";
  return decodeURIComponent(match.slice(name.length + 1));
};

const resolveProfileAvatar = (avatarUrl) => {
  const raw = String(avatarUrl || "").trim();
  if (!raw || raw.toLowerCase() === "null" || raw.toLowerCase() === "undefined") {
    return DEFAULT_PROFILE_PFP;
  }

  if (raw.startsWith("http://") || raw.startsWith("https://") || raw.startsWith("data:")) {
    return raw;
  }

  return `${API_ORIGIN}${raw}`;
};

const calculateAgeFromDate = (dateValue) => {
  if (!dateValue) return null;
  const dob = new Date(dateValue);
  if (Number.isNaN(dob.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const monthDiff = today.getMonth() - dob.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < dob.getDate())) {
    age -= 1;
  }
  return age > 0 ? age : null;
};

const getZodiacFromDate = (dateValue) => {
  if (!dateValue) return "";
  const dob = new Date(dateValue);
  if (Number.isNaN(dob.getTime())) return "";

  const month = dob.getMonth() + 1;
  const day = dob.getDate();

  if ((month === 3 && day >= 21) || (month === 4 && day <= 19)) return "Aries";
  if ((month === 4 && day >= 20) || (month === 5 && day <= 20)) return "Taurus";
  if ((month === 5 && day >= 21) || (month === 6 && day <= 20)) return "Gemini";
  if ((month === 6 && day >= 21) || (month === 7 && day <= 22)) return "Cancer";
  if ((month === 7 && day >= 23) || (month === 8 && day <= 22)) return "Leo";
  if ((month === 8 && day >= 23) || (month === 9 && day <= 22)) return "Virgo";
  if ((month === 9 && day >= 23) || (month === 10 && day <= 22)) return "Libra";
  if ((month === 10 && day >= 23) || (month === 11 && day <= 21)) return "Scorpio";
  if ((month === 11 && day >= 22) || (month === 12 && day <= 21)) return "Sagittarius";
  if ((month === 12 && day >= 22) || (month === 1 && day <= 19)) return "Capricorn";
  if ((month === 1 && day >= 20) || (month === 2 && day <= 18)) return "Aquarius";
  if ((month === 2 && day >= 19) || (month === 3 && day <= 20)) return "Pisces";

  return "";
};

const formatProfileValue = (value) => {
  const raw = String(value || "").trim();
  if (!raw) return "-";
  if (/\d/.test(raw)) return raw;

  return raw
    .split(" ")
    .filter(Boolean)
    .map((word) =>
      word
        .split("-")
        .map((part) => (part ? `${part.charAt(0).toUpperCase()}${part.slice(1).toLowerCase()}` : part))
        .join("-")
    )
    .join(" ");
};

const isBoostProfileActive = (profile, nowTimestamp = Date.now()) => {
  const boostPlan = String(profile?.boost_plan || "").trim().toLowerCase();
  if (!boostPlan) return false;

  const expiresAtRaw = profile?.boost_expires_at;
  if (!expiresAtRaw) return true;

  const expiresAtMs = new Date(expiresAtRaw).getTime();
  if (Number.isNaN(expiresAtMs)) return true;

  return expiresAtMs > nowTimestamp;
};

const ActiveBoostGemIcon = ({ className = "" }) => (
  <span
    className={`hartsy-boost-gem relative inline-flex items-center justify-center rounded-full border border-[#ff4f9d]/80 bg-[radial-gradient(circle_at_30%_30%,rgba(255,170,215,0.5),rgba(255,79,157,0.2)_52%,rgba(20,9,28,0.65)_100%)] shadow-[0_0_18px_rgba(255,79,157,0.55)] ${className}`}
    title="Boost Active"
    aria-label="Boost Active"
  >
    <span className="pointer-events-none absolute inset-0 rounded-full bg-[#ff4f9d]/38 blur-[6px]" />
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="relative z-[1]">
      <path
        d="M12 2.8 20 10 12 21.2 4 10 12 2.8Z"
        fill="rgba(255,122,193,0.95)"
        stroke="rgba(255,214,236,0.95)"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      <path d="M12 2.8v18.4M4 10h16" stroke="rgba(255,237,247,0.92)" strokeWidth="0.9" strokeLinecap="round" />
      <path d="m8 6 4 4 4-4" stroke="rgba(255,237,247,0.88)" strokeWidth="0.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  </span>
);

const getBoostBadgeType = (planKey) => {
  const normalized = String(planKey || "").trim().toLowerCase();
  if (!normalized) return "default";
  if (normalized === "elite") return "elite";
  if (normalized === "popular") return "highlight";
  return "default";
};

const BoostBadge = ({ planKey, className = "" }) => {
  const badgeType = getBoostBadgeType(planKey);
  if (badgeType === "elite") {
    return <ActiveBoostGemIcon className={className} />;
  }
  if (badgeType === "highlight") {
    return (
      <span
        className={`inline-flex items-center rounded-full border border-[#ff4f9d]/65 bg-[#ff4f9d]/18 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#ffd5e8] ${className}`}
        title="Highlight Badge"
        aria-label="Highlight Badge"
      >
        Highlight
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center rounded-full border border-[#0ab0ff]/60 bg-[#0ab0ff]/16 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#cfeeff] ${className}`}
      title="Boost Badge"
      aria-label="Boost Badge"
    >
      Boost
    </span>
  );
};

export default function ProfileViewPage({ profileId, profileSlug, onBack, onLogout, onOpenMessages }) {
  const [profile, setProfile] = useState(null);
  const [currentUserId, setCurrentUserId] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [matchPopupOpen, setMatchPopupOpen] = useState(false);
  const [likeBackLoading, setLikeBackLoading] = useState(false);
  const [actionMessage, setActionMessage] = useState("");
  const [isMatchedWithProfile, setIsMatchedWithProfile] = useState(false);
  const [isLikeBackSent, setIsLikeBackSent] = useState(false);
  const [isNavLogoLoadFailed, setIsNavLogoLoadFailed] = useState(false);
  const [withdrawConfirmOpen, setWithdrawConfirmOpen] = useState(false);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [selectedReportReason, setSelectedReportReason] = useState(REPORT_REASON_OPTIONS[0].value);
  const [reportOtherText, setReportOtherText] = useState("");
  const [isReportSubmitting, setIsReportSubmitting] = useState(false);
  const [reportSubmitError, setReportSubmitError] = useState("");
  const [matchBurstParticles, setMatchBurstParticles] = useState([]);
  const [currentPhotoIndex, setCurrentPhotoIndex] = useState(0);
  const [photoSlideDirection, setPhotoSlideDirection] = useState(1);
  const celebrationTimerRef = useRef(null);
  const matchSoundRef = useRef(null);
  const profileViewLoggedRef = useRef(0);

  const isOwnProfileView =
    Number(currentUserId || 0) > 0 && Number(profile?.user_id || 0) > 0 && Number(currentUserId) === Number(profile?.user_id);

  useEffect(() => {
    let isMounted = true;

    const loadCurrentUser = async () => {
      try {
        const response = await fetch(`${API_BASE}/accounts/me/profile/`, {
          method: "GET",
          credentials: "include",
        });
        const data = await response.json().catch(() => ({}));

        if (!isMounted) return;

        if ((response.status === 401 || response.status === 403) && typeof data?.detail === "string") {
          const detail = data.detail.toLowerCase();
          if (detail.includes("authentication credentials") || detail.includes("not authenticated")) {
            onLogout?.();
            return;
          }
        }

        if (!response.ok) return;

        setCurrentUserId(Number(data?.id || 0));
      } catch {
        // Keep profile page usable even if current user lookup fails.
      }
    };

    loadCurrentUser();

    return () => {
      isMounted = false;
    };
  }, [onLogout]);

  useEffect(() => {
    let isMounted = true;
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => {
      controller.abort();
    }, PROFILE_LOAD_TIMEOUT_MS);

    const loadProfile = async () => {
      setLoading(true);
      setError("");

      const normalizedProfileId = Number(profileId || 0);
      const normalizedProfileSlug = String(profileSlug || "")
        .trim()
        .toLowerCase();

      try {
        const response = await fetch(`${API_BASE}/matching/candidates/`, {
          method: "GET",
          credentials: "include",
          signal: controller.signal,
        });

        const data = await response.json().catch(() => []);

        if ((response.status === 401 || response.status === 403) && isMounted) {
          const detail = typeof data?.detail === "string" ? data.detail.toLowerCase() : "";
          if (detail.includes("authentication credentials") || detail.includes("not authenticated")) {
            onLogout?.();
            return;
          }
        }

        if (!response.ok || !Array.isArray(data)) {
          throw new Error("Unable to load profile.");
        }

        let found = data.find((item) => {
          const candidateId = Number(item?.user_id || 0);
          const candidateUsername = String(item?.username || "")
            .trim()
            .toLowerCase();

          if (normalizedProfileId > 0 && candidateId === normalizedProfileId) {
            return true;
          }

          if (normalizedProfileSlug && candidateUsername === normalizedProfileSlug) {
            return true;
          }

          return false;
        });

        if (!found) {
          const selfResponse = await fetch(`${API_BASE}/accounts/me/profile/`, {
            method: "GET",
            credentials: "include",
            signal: controller.signal,
          });
          const selfData = await selfResponse.json().catch(() => ({}));

          if ((selfResponse.status === 401 || selfResponse.status === 403) && isMounted) {
            const detail = typeof selfData?.detail === "string" ? selfData.detail.toLowerCase() : "";
            if (detail.includes("authentication credentials") || detail.includes("not authenticated")) {
              onLogout?.();
              return;
            }
          }

          const selfId = Number(selfData?.id || 0);
          const selfUsername = String(selfData?.username || "")
            .trim()
            .toLowerCase();
          const isSelfTargetMatch =
            (normalizedProfileId > 0 && selfId === normalizedProfileId) ||
            (Boolean(normalizedProfileSlug) && selfUsername === normalizedProfileSlug);

          if (selfResponse.ok && isSelfTargetMatch) {
            found = {
              user_id: Number(selfData?.id || 0),
              username: String(selfData?.username || "").trim(),
              display_name: String(selfData?.display_name || selfData?.username || "").trim(),
              avatar_url: String(selfData?.avatar_url || "").trim(),
              photo_urls: Array.isArray(selfData?.photo_urls) ? selfData.photo_urls : [],
              is_email_verified: Boolean(selfData?.is_email_verified),
              is_premium_member: Boolean(selfData?.is_premium_member),
              boost_plan: selfData?.boost_plan || null,
              boost_expires_at: selfData?.boost_expires_at || null,
              is_online: Boolean(selfData?.is_online_now),
              city: String(selfData?.city || "").trim(),
              date_of_birth: selfData?.date_of_birth || null,
              gender: selfData?.gender || "",
              looking_for: selfData?.looking_for || "",
              height: selfData?.height || "",
              weight: selfData?.weight || "",
              hair_color: selfData?.hair_color || "",
              body_type: selfData?.body_type || "",
              marital_status: selfData?.marital_status || "",
              relation_type: selfData?.relation_type || "",
              smoke: selfData?.smoke || "",
              drink: selfData?.drink || "",
              drugs: selfData?.drugs || "",
              children: selfData?.children || "",
              religion: selfData?.religion || "",
              ethnicity: selfData?.ethnicity || "",
              self_description: selfData?.self_description || "",
              bio: selfData?.bio || selfData?.self_description || "",
              interests: Array.isArray(selfData?.interests) ? selfData.interests : [],
              vibes: {
                music: Array.isArray(selfData?.vibe_music) ? selfData.vibe_music : [],
                movies: Array.isArray(selfData?.vibe_movies) ? selfData.vibe_movies : [],
                code_style: Array.isArray(selfData?.vibe_code_style) ? selfData.vibe_code_style : [],
              },
            };
          }
        }

        if (!found) {
          throw new Error("Profile not found.");
        }

        if (!isMounted) return;

        const age = calculateAgeFromDate(found.date_of_birth);
        setProfile({
          ...found,
          age,
          sign: getZodiacFromDate(found.date_of_birth) || "-",
          profileHeight: found.height || "-",
          profileMaritalStatus: found.marital_status || "-",
          bio: found.bio || found.self_description || "No bio added yet.",
        });
        setIsLikeBackSent(Boolean(found?.is_liked));

        if (!Number(found.user_id)) {
          setIsMatchedWithProfile(false);
        }

        const matchesResponse = await fetch(`${API_BASE}/matching/matches/`, {
          method: "GET",
          credentials: "include",
          signal: controller.signal,
        });
        const matchesData = await matchesResponse.json().catch(() => []);
        if ((matchesResponse.status === 401 || matchesResponse.status === 403) && isMounted) {
          const detail = typeof matchesData?.detail === "string" ? matchesData.detail.toLowerCase() : "";
          if (detail.includes("authentication credentials") || detail.includes("not authenticated")) {
            onLogout?.();
            return;
          }
        }
        if (matchesResponse.ok && Array.isArray(matchesData) && isMounted) {
          const hasMatch = matchesData.some((item) => Number(item?.other_user_id) === Number(found.user_id));
          setIsMatchedWithProfile(hasMatch);
        }
      } catch (err) {
        if (!isMounted) return;
        if (err?.name === "AbortError") {
          setError("Request timed out. Please try again.");
          return;
        }
        setError(err.message || "Unable to load profile.");
      } finally {
        if (!isMounted) return;
        window.clearTimeout(timeoutId);
        setLoading(false);
      }
    };

    loadProfile();

    return () => {
      isMounted = false;
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [profileId, profileSlug, onLogout]);

  useEffect(() => {
    const targetId = Number(profile?.user_id || 0);
    if (!targetId || isOwnProfileView) return;
    if (profileViewLoggedRef.current === targetId) return;

    profileViewLoggedRef.current = targetId;
    const recordView = async () => {
      const csrfToken = getCookieValue("csrftoken");
      try {
        await fetch(`${API_BASE}/matching/profile-views/`, {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            ...(csrfToken ? { "X-CSRFToken": csrfToken } : {}),
          },
          body: JSON.stringify({ viewed_user_id: targetId }),
        });
      } catch {
        // Ignore view tracking failures.
      }
    };

    recordView();
  }, [profile?.user_id, isOwnProfileView]);

  useEffect(() => {
    return () => {
      if (celebrationTimerRef.current) {
        window.clearTimeout(celebrationTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const audio = new Audio(matchSound);
    audio.preload = "auto";
    matchSoundRef.current = audio;

    return () => {
      if (!matchSoundRef.current) return;
      matchSoundRef.current.pause();
      matchSoundRef.current.currentTime = 0;
      matchSoundRef.current = null;
    };
  }, []);

  const profileTags = useMemo(() => {
    if (!profile) return [];
    return Array.from(
      new Set(
        [
          ...(Array.isArray(profile.interests) ? profile.interests : []),
          ...(Array.isArray(profile.vibes?.music) ? profile.vibes.music : []),
          ...(Array.isArray(profile.vibes?.movies) ? profile.vibes.movies : []),
          ...(Array.isArray(profile.vibes?.code_style) ? profile.vibes.code_style : []),
        ]
          .map((item) => String(item || "").trim())
          .filter(Boolean)
      )
    ).slice(0, 8);
  }, [profile]);

  const profilePhotoGallery = useMemo(() => {
    if (!profile) return [DEFAULT_PROFILE_PFP];

    const rawUrls = [
      ...(Array.isArray(profile.photo_urls) ? profile.photo_urls : []),
      profile.avatar_url,
    ];

    const normalized = [];
    for (const raw of rawUrls) {
      const resolved = resolveProfileAvatar(raw);
      if (!resolved || normalized.includes(resolved)) continue;
      normalized.push(resolved);
    }

    return normalized.length > 0 ? normalized : [DEFAULT_PROFILE_PFP];
  }, [profile]);

  useEffect(() => {
    setCurrentPhotoIndex(0);
    setPhotoSlideDirection(1);
  }, [profile?.user_id]);

  const goToNextPhoto = () => {
    if (profilePhotoGallery.length <= 1) return;
    setPhotoSlideDirection(1);
    setCurrentPhotoIndex((prev) => (prev + 1) % profilePhotoGallery.length);
  };

  const currentPhotoSrc = profilePhotoGallery[Math.min(currentPhotoIndex, profilePhotoGallery.length - 1)] || DEFAULT_PROFILE_PFP;

  const photoSlideVariants = {
    enter: (direction) => ({ opacity: 0.2, x: direction > 0 ? 80 : -80, scale: 0.98 }),
    center: { opacity: 1, x: 0, scale: 1 },
    exit: (direction) => ({ opacity: 0.2, x: direction > 0 ? -80 : 80, scale: 0.98 }),
  };

  const launchMatchCelebration = () => {
    const baseSeed = Date.now();
    const palette = ["rgba(255,79,157,0.92)", "rgba(10,176,255,0.9)", "rgba(255,215,120,0.92)", "rgba(255,138,61,0.9)"];

    const particles = Array.from({ length: 120 }, (_, index) => ({
      id: `${baseSeed}-${index}-${Math.random().toString(36).slice(2, 7)}`,
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      dx: Math.random() * 280 - 140,
      dy: Math.random() * 280 - 140,
      size: 10 + Math.random() * 14,
      duration: 4.2 + Math.random() * 0.8,
      delay: Math.random() * 0.35,
      rotate: Math.random() * 320 - 160,
      color: palette[index % palette.length],
      symbol: index % 5 === 0 ? "â¤" : index % 2 === 0 ? "âœ¦" : "âœº",
    }));

    if (celebrationTimerRef.current) {
      window.clearTimeout(celebrationTimerRef.current);
    }

    setMatchBurstParticles(particles);
    celebrationTimerRef.current = window.setTimeout(() => {
      setMatchBurstParticles([]);
      celebrationTimerRef.current = null;
    }, MATCH_CELEBRATION_DURATION_MS);
  };

  const playMatchSound = () => {
    const audio = matchSoundRef.current;
    if (!audio) return;

    audio.currentTime = 0;
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch(() => null);
    }
  };

  const handleLikeBack = async () => {
    if (!profile?.user_id || likeBackLoading || isOwnProfileView) return;

    if (isMatchedWithProfile) {
      setWithdrawConfirmOpen(true);
      return;
    }

    setActionMessage("");
    setLikeBackLoading(true);

    try {
      const csrfToken = getCookieValue("csrftoken");
      const response = await fetch(`${API_BASE}/matching/swipe/`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(csrfToken ? { "X-CSRFToken": csrfToken } : {}),
        },
        body: JSON.stringify({ to_user_id: Number(profile.user_id), action: "RIGHT" }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof data?.detail === "string" ? data.detail : "Unable to send like right now.");
      }

      const isMatch = Boolean(data?.is_match);
      if (isMatch) {
        launchMatchCelebration();
        playMatchSound();
        setIsMatchedWithProfile(true);
        setIsLikeBackSent(true);
        setMatchPopupOpen(true);
      } else {
        setIsLikeBackSent(true);
        setActionMessage("Like back sent. Fingers crossed.");
      }
    } catch (err) {
      setActionMessage(err.message || "Unable to send like right now.");
    } finally {
      setLikeBackLoading(false);
    }
  };

  const closeMatchPopup = () => {
    setMatchPopupOpen(false);
  };

  const openReportModal = () => {
    if (!profile?.user_id || isOwnProfileView) return;
    setReportSubmitError("");
    setSelectedReportReason(REPORT_REASON_OPTIONS[0].value);
    setReportOtherText("");
    setIsReportModalOpen(true);
  };

  const closeReportModal = () => {
    if (isReportSubmitting) return;
    setIsReportModalOpen(false);
    setReportSubmitError("");
    setReportOtherText("");
  };

  const formatRetryAfterMessage = (seconds) => {
    const totalSeconds = Math.max(Number(seconds) || 0, 0);
    if (!totalSeconds) return "";

    const minutes = Math.floor(totalSeconds / 60);
    const remainingSeconds = totalSeconds % 60;
    if (minutes > 0) {
      return ` Try again in ${minutes}m ${String(remainingSeconds).padStart(2, "0")}s.`;
    }
    return ` Try again in ${remainingSeconds}s.`;
  };

  const submitUserReport = async () => {
    const targetUserId = Number(profile?.user_id || 0);
    if (!targetUserId) {
      setReportSubmitError("Select a valid profile to report.");
      return;
    }

    const normalizedOtherText = String(reportOtherText || "").slice(0, REPORT_OTHER_MAX_LENGTH).trim();
    if (selectedReportReason === "OTHER" && !normalizedOtherText) {
      setReportSubmitError("Please add details for Other reason (max 150 chars).");
      return;
    }

    setIsReportSubmitting(true);
    setReportSubmitError("");

    try {
      const csrfToken = getCookieValue("csrftoken");
      const response = await fetch(`${API_BASE}/matching/reports/`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(csrfToken ? { "X-CSRFToken": csrfToken } : {}),
        },
        body: JSON.stringify({
          to_user_id: targetUserId,
          reason: selectedReportReason,
          other_text: selectedReportReason === "OTHER" ? normalizedOtherText : "",
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const baseError = typeof data?.detail === "string" ? data.detail : "Unable to submit report right now.";
        const retryHint = formatRetryAfterMessage(data?.retry_after_seconds);
        setReportSubmitError(`${baseError}${retryHint}`.trim());
        return;
      }

      setIsReportModalOpen(false);
      setReportOtherText("");
      setActionMessage("Report submitted. Our team will review it.");
    } catch {
      setReportSubmitError("Unable to submit report right now.");
    } finally {
      setIsReportSubmitting(false);
    }
  };

  const handleWithdrawMatch = async () => {
    if (!profile?.user_id || likeBackLoading) return;

    setLikeBackLoading(true);
    setActionMessage("");

    try {
      const csrfToken = getCookieValue("csrftoken");
      const response = await fetch(`${API_BASE}/matching/swipe/`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(csrfToken ? { "X-CSRFToken": csrfToken } : {}),
        },
        body: JSON.stringify({ to_user_id: Number(profile.user_id), action: "LEFT", pass_hours: 0 }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof data?.detail === "string" ? data.detail : "Unable to withdraw match right now.");
      }

      setIsMatchedWithProfile(false);
      setIsLikeBackSent(false);
      setWithdrawConfirmOpen(false);
      setActionMessage("Hartsy match withdrawn.");
    } catch (err) {
      setActionMessage(err.message || "Unable to withdraw match right now.");
    } finally {
      setLikeBackLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-matte bg-grain px-3 pb-8 pt-3 text-white sm:px-4 sm:pb-10 sm:pt-4">
      <section className="mx-auto w-full max-w-[1120px]">
        <div className="mb-4 flex items-center justify-between rounded-2xl border border-white/15 bg-[#0a1222]/85 px-4 py-3 backdrop-blur-xl">
          <button
            type="button"
            onClick={onBack}
            className="rounded-lg border border-white/20 bg-white/5 px-3 py-1.5 text-sm font-semibold text-white/85 transition hover:border-[#0ab0ff]/45 hover:text-[#cfeeff]"
          >
            Back
          </button>
          <p className="text-sm text-white/70">Profile Preview</p>
        </div>

        {loading ? (
          <div className="space-y-2.5 rounded-2xl border border-white/10 bg-black/25 p-4 backdrop-blur-sm animate-pulse">
            <div className="h-7 w-52 rounded bg-white/10" />
            <div className="h-40 rounded-xl bg-white/10" />
            <div className="h-28 rounded-xl bg-white/10" />
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-neonRed/35 bg-neonRed/10 px-4 py-3 text-sm text-neonRed">
            {error}
          </div>
        ) : profile ? (
          <section className="overflow-hidden rounded-2xl border border-white/15 bg-[#0a1222]/95 shadow-[0_0_45px_rgba(10,176,255,0.2)]">
            <div className="grid gap-0 md:grid-cols-[340px_1fr]">
              <div className="relative h-[340px] bg-black/35 md:h-full">
                <AnimatePresence mode="wait" custom={photoSlideDirection}>
                  <motion.img
                    key={`${currentPhotoSrc}-${currentPhotoIndex}`}
                    custom={photoSlideDirection}
                    variants={photoSlideVariants}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
                    src={currentPhotoSrc}
                    alt={profile.display_name || "Profile"}
                    onError={(event) => {
                      event.currentTarget.onerror = null;
                      event.currentTarget.src = DEFAULT_PROFILE_PFP;
                    }}
                    className="h-full w-full object-cover"
                  />
                </AnimatePresence>

                {profilePhotoGallery.length > 1 ? (
                  <button
                    type="button"
                    onClick={goToNextPhoto}
                    className="absolute right-3 top-1/2 z-[2] -translate-y-1/2 rounded-full border border-white/25 bg-black/45 p-2 text-white/90 transition hover:border-[#0ab0ff]/55 hover:bg-black/62 hover:text-[#d1efff]"
                    aria-label="Next photo"
                    title="Next photo"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path d="m9 5 7 7-7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                ) : null}

                {profilePhotoGallery.length > 1 ? (
                  <span className="absolute bottom-3 right-3 rounded-full border border-white/20 bg-black/45 px-2 py-0.5 text-[10px] font-semibold text-white/80">
                    {currentPhotoIndex + 1}/{profilePhotoGallery.length}
                  </span>
                ) : null}
                <span
                  className="absolute left-3 top-3 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em]"
                  style={{
                    borderColor: profile.is_online ? "rgba(255,255,255,0.55)" : "rgba(255,255,255,0.3)",
                    background: profile.is_online ? "rgba(255,255,255,0.9)" : "rgba(15,22,35,0.75)",
                    color: profile.is_online ? "#047857" : "rgba(255,255,255,0.85)",
                  }}
                >
                  {profile.is_online ? "Online" : "Offline"}
                </span>
              </div>

              <div className="max-h-[78vh] overflow-y-auto p-5 sm:p-6">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1 pr-2">
                    <div className="flex flex-col gap-2">
                      <p className="max-w-full break-all text-3xl leading-tight text-white [overflow-wrap:anywhere] font-display">{profile.display_name || "Unknown"}</p>
                      <div className="flex flex-wrap items-center gap-2">
                        {isBoostProfileActive(profile) ? (
                          <BoostBadge
                            planKey={profile?.boost_plan}
                            className={getBoostBadgeType(profile?.boost_plan) === "elite" ? "h-9 w-9 shrink-0" : "shrink-0"}
                          />
                        ) : null}
                        {profile.is_email_verified ? (
                          <span
                            className="rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em]"
                            style={{
                              borderColor: "rgba(255,215,120,0.65)",
                              background: "rgba(255,215,120,0.14)",
                              color: "#ffd56f",
                            }}
                          >
                            Verified
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center rounded-full border border-[#0ab0ff]/45 bg-[#0ab0ff]/12 px-3 py-1 text-sm font-semibold text-[#c8efff] shadow-[0_0_10px_rgba(10,176,255,0.18)]">
                        {typeof profile.age === "number" ? `Age: ${profile.age} Yrs` : "Age: Unknown"}
                      </span>
                    </div>
                    <p className="mt-2 text-sm text-white/75">{profile.city || "Unknown city"}</p>
                  </div>
                </div>

                <div className="mt-5 rounded-xl border border-white/10 bg-white/[0.03] p-4">
                  <p className="text-xs uppercase tracking-[0.14em] text-[#9fdcff]">About</p>
                  <p className="mt-2 break-all text-sm text-white/85 [overflow-wrap:anywhere]">{profile.self_description || profile.bio || "No bio added yet."}</p>
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                    <p className="text-xs uppercase tracking-[0.14em] text-[#9fdcff]">Zodiac</p>
                    <p className="mt-1 text-sm text-white/90">{profile.sign || "-"}</p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                    <p className="text-xs uppercase tracking-[0.14em] text-[#9fdcff]">Distance</p>
                    <p className="mt-1 text-sm text-white/90">
                      {typeof profile.distance_km === "number" ? `${profile.distance_km} km away` : "Unknown"}
                    </p>
                  </div>
                </div>

                <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] p-4">
                  <p className="text-xs uppercase tracking-[0.14em] text-[#9fdcff]">Profile Details</p>
                  <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                    {[
                      ["Gender", profile.gender],
                      ["Looking For", profile.looking_for],
                      ["Height", profile.profileHeight],
                      ["Weight", profile.weight],
                      ["Hair", profile.hair_color],
                      ["Body Type", profile.body_type],
                      ["Marital Status", profile.profileMaritalStatus],
                      ["Relation Type", profile.relation_type],
                    ].map(([label, value]) => (
                      <div
                        key={label}
                        className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/[0.025] px-3 py-2"
                      >
                        <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-white/65">{label}</span>
                        <span className="max-w-[72%] break-all rounded-full border border-white/15 bg-white/[0.04] px-2.5 py-0.5 text-right text-sm font-medium text-white/95 [overflow-wrap:anywhere]">
                          {formatProfileValue(value)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] p-4">
                  <p className="text-xs uppercase tracking-[0.14em] text-[#9fdcff]">Lifestyle</p>
                  <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                    {[
                      ["Smoke", profile.smoke],
                      ["Drink", profile.drink],
                      ["Drugs", profile.drugs],
                      ["Children", profile.children],
                      ["Religion", profile.religion],
                      ["Ethnicity", profile.ethnicity],
                    ].map(([label, value]) => (
                      <div
                        key={label}
                        className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/[0.025] px-3 py-2"
                      >
                        <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-white/65">{label}</span>
                        <span className="max-w-[72%] break-all rounded-full border border-white/15 bg-white/[0.04] px-2.5 py-0.5 text-right text-sm font-medium text-white/95 [overflow-wrap:anywhere]">
                          {formatProfileValue(value)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {profileTags.length > 0 ? (
                  <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] p-4">
                    <p className="text-xs uppercase tracking-[0.14em] text-[#9fdcff]">Interests</p>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {profileTags.map((tag) => (
                        <span key={tag} className="rounded-full border border-white/15 bg-white/[0.04] px-2.5 py-1 text-xs text-white/85">
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>
                ) : null}

                {!isOwnProfileView ? (
                  <div className="mt-5 flex items-center justify-center gap-3">
                    {isMatchedWithProfile ? (
                      <span className="rounded-full border border-emerald-400/55 bg-emerald-500/14 px-2.5 py-1 text-xs font-semibold text-emerald-300 shadow-[0_0_14px_rgba(16,185,129,0.24)]">
                        Matched
                      </span>
                    ) : null}
                    <button
                      type="button"
                      onClick={handleLikeBack}
                      disabled={likeBackLoading}
                      aria-label={isMatchedWithProfile ? "Withdraw Hartsy match" : "Like back"}
                      title={isMatchedWithProfile ? "Withdraw Hartsy match" : "Like back"}
                      className={`flex h-11 w-11 items-center justify-center rounded-full border transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-55 ${
                        isMatchedWithProfile
                          ? "border-[#ffd56f]/65 bg-[#ffd56f]/12 shadow-[0_0_16px_rgba(255,213,111,0.32)]"
                          : isLikeBackSent
                            ? "border-[#ff4f9d]/75 bg-[#ff4f9d]/30 text-[#ffd2e7] shadow-[0_0_14px_rgba(255,79,157,0.35)] hover:bg-[#ff4f9d]/36"
                            : "border-[#ff4f9d]/55 bg-[#ff4f9d]/14 text-[#ff9fcb] hover:bg-[#ff4f9d]/24"
                      }`}
                    >
                      {isMatchedWithProfile ? (
                        isNavLogoLoadFailed ? (
                          <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-black/45 text-[10px] font-bold text-[#ffd56f] shadow-[0_0_12px_rgba(255,213,111,0.45)]">
                            H
                          </span>
                        ) : (
                          <span className="inline-flex h-7 w-7 items-center justify-center overflow-hidden rounded-full bg-black/45 ring-1 ring-[#ffd56f]/45 shadow-[0_0_12px_rgba(255,213,111,0.35)]">
                            <img loading="lazy" decoding="async"
                              src={navLogo}
                              alt="Hartsy"
                              onError={() => setIsNavLogoLoadFailed(true)}
                              className="h-full w-full scale-[2.35] object-cover object-[50%_36%] mix-blend-screen saturate-150 brightness-125 contrast-125"
                            />
                          </span>
                        )
                      ) : (
                        <svg
                          width="18"
                          height="18"
                          viewBox="0 0 24 24"
                          fill={isLikeBackSent ? "currentColor" : "none"}
                          aria-hidden="true"
                        >
                          <path d="M12 20s-6.5-4.25-8.5-7.25A5 5 0 0 1 12 6a5 5 0 0 1 8.5 6.75C18.5 15.75 12 20 12 20Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
                        </svg>
                      )}
                    </button>
                    <button
                      type="button"
                      aria-label="Report"
                      title="Report"
                      onClick={openReportModal}
                      className="flex h-11 w-11 items-center justify-center rounded-full border border-[#ff6b6b]/55 bg-[#ff6b6b]/12 text-[#ff9f9f] transition hover:-translate-y-0.5 hover:bg-[#ff6b6b]/20"
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                        <path d="M12 8.5v5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
                        <path d="M12 16.8h.01" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                        <path d="M10.4 3.9a1.8 1.8 0 0 1 3.2 0l7.5 13.6a1.8 1.8 0 0 1-1.6 2.7H4.5a1.8 1.8 0 0 1-1.6-2.7L10.4 3.9Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
                      </svg>
                    </button>
                    <AnimatePresence>
                      {isMatchedWithProfile ? (
                        <motion.button
                          type="button"
                          aria-label="Message"
                          title="Message"
                          onClick={() => {
                            const targetUserId = Number(profile?.user_id || 0);
                            if (!targetUserId) return;
                            onOpenMessages?.(targetUserId);
                          }}
                          initial={{ opacity: 0, scale: 0.82, x: 8 }}
                          animate={{ opacity: 1, scale: 1, x: 0 }}
                          exit={{ opacity: 0, scale: 0.82, x: 8 }}
                          transition={{ duration: 0.2, ease: "easeOut" }}
                          className="flex h-11 w-11 items-center justify-center rounded-full border border-[#0ab0ff]/45 bg-[#0ab0ff]/12 text-[#9fdcff] shadow-[0_0_14px_rgba(10,176,255,0.2)] transition hover:-translate-y-0.5 hover:bg-[#0ab0ff]/20"
                        >
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                            <path d="M5 6.5h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H9l-4 3v-3.1a2 2 0 0 1-2-1.9v-7a2 2 0 0 1 2-2Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
                            <path d="M8 11h8M8 14h5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                          </svg>
                        </motion.button>
                      ) : null}
                    </AnimatePresence>
                  </div>
                ) : null}

                {actionMessage ? (
                  <p className="mt-3 text-center text-sm text-[#ffd5e8]">{actionMessage}</p>
                ) : null}
              </div>
            </div>
          </section>
        ) : null}

        <AnimatePresence>
          {matchBurstParticles.map((particle) => (
            <motion.span
              key={particle.id}
              className="pointer-events-none fixed z-[200] select-none drop-shadow-[0_0_10px_rgba(255,255,255,0.4)]"
              style={{ left: particle.x, top: particle.y, color: particle.color, fontSize: `${particle.size}px` }}
              initial={{ opacity: 0, x: 0, y: 0, scale: 0.2, rotate: 0 }}
              animate={{
                opacity: [0, 1, 1, 0],
                x: [0, particle.dx * 0.45, particle.dx],
                y: [0, particle.dy * 0.45, particle.dy],
                scale: [0.25, 1.1, 0.95, 0.2],
                rotate: [0, particle.rotate * 0.5, particle.rotate],
              }}
              transition={{ duration: particle.duration, delay: particle.delay, ease: "easeInOut" }}
            >
              {particle.symbol}
            </motion.span>
          ))}
        </AnimatePresence>

        <AnimatePresence>
          {isReportModalOpen ? (
            <motion.div
              className="fixed inset-0 z-[231] flex items-center justify-center bg-black/76 px-4 backdrop-blur-[2px]"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <button
                type="button"
                aria-label="Close report modal"
                className="absolute inset-0"
                onClick={closeReportModal}
                disabled={isReportSubmitting}
              />

              <motion.section
                initial={{ opacity: 0, y: 16, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 14, scale: 0.96 }}
                transition={{ duration: 0.2, ease: "easeOut" }}
                className="relative z-10 w-full max-w-md rounded-2xl border border-[#ff6b6b]/55 bg-[linear-gradient(145deg,rgba(31,16,20,0.97),rgba(23,13,27,0.98))] p-5 shadow-[0_0_40px_rgba(255,107,107,0.22),0_0_0_1px_rgba(255,255,255,0.05)_inset]"
              >
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#ffb0b0]">Report Profile</p>
                <p className="mt-2 text-sm text-white/90">Choose a reason for reporting this user.</p>

                <div className="mt-4 space-y-2">
                  {REPORT_REASON_OPTIONS.map((option) => {
                    const isActive = selectedReportReason === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => setSelectedReportReason(option.value)}
                        className="flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left transition"
                        style={{
                          borderColor: isActive ? "rgba(255,107,107,0.65)" : "rgba(255,255,255,0.14)",
                          background: isActive ? "rgba(255,107,107,0.14)" : "rgba(255,255,255,0.03)",
                        }}
                      >
                        <span className="text-sm font-medium text-white/92">{option.label}</span>
                        <span
                          className="h-4 w-4 rounded-full border"
                          style={{
                            borderColor: isActive ? "rgba(255,137,137,0.95)" : "rgba(255,255,255,0.35)",
                            background: isActive ? "rgba(255,107,107,0.92)" : "transparent",
                          }}
                        />
                      </button>
                    );
                  })}
                </div>

                {selectedReportReason === "OTHER" ? (
                  <div className="mt-3">
                    <label className="text-xs font-semibold uppercase tracking-[0.1em] text-white/70">Tell us more</label>
                    <textarea
                      value={reportOtherText}
                      onChange={(event) => setReportOtherText(String(event.target.value || "").slice(0, REPORT_OTHER_MAX_LENGTH))}
                      maxLength={REPORT_OTHER_MAX_LENGTH}
                      rows={3}
                      placeholder="Write your reason (max 150 characters)"
                      className="mt-1 w-full resize-none rounded-lg border border-white/20 bg-black/35 px-3 py-2 text-sm text-white outline-none transition focus:border-[#ff6b6b]/55"
                    />
                    <p className="mt-1 text-right text-[11px] text-white/60">{reportOtherText.length}/{REPORT_OTHER_MAX_LENGTH}</p>
                  </div>
                ) : null}

                {reportSubmitError ? (
                  <p className="mt-3 rounded-lg border border-[#ff6b6b]/45 bg-[#ff6b6b]/10 px-3 py-2 text-xs text-[#ffd1d1]">{reportSubmitError}</p>
                ) : null}

                <div className="mt-5 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={closeReportModal}
                    disabled={isReportSubmitting}
                    className="rounded-lg border border-white/20 bg-white/5 px-4 py-2 text-sm font-semibold text-white/85 transition hover:border-white/35 disabled:opacity-60"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={submitUserReport}
                    disabled={isReportSubmitting}
                    className="rounded-lg border border-[#ff6b6b]/45 bg-[#ff6b6b]/16 px-4 py-2 text-sm font-semibold text-[#ffd1d1] transition hover:bg-[#ff6b6b]/24 disabled:opacity-60"
                  >
                    {isReportSubmitting ? "Submitting..." : "Submit Report"}
                  </button>
                </div>
              </motion.section>
            </motion.div>
          ) : null}
        </AnimatePresence>

        <AnimatePresence>
          {matchPopupOpen ? (
            <motion.div
              className="fixed inset-0 z-[230] flex items-center justify-center bg-black/72 px-4 backdrop-blur-[2px]"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <button
                type="button"
                aria-label="Close match popup"
                className="absolute inset-0"
                onClick={closeMatchPopup}
              />

              <motion.section
                initial={{ opacity: 0, y: 24, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 20, scale: 0.95 }}
                transition={{ duration: 0.24, ease: "easeOut" }}
                className="relative z-10 w-full max-w-lg rounded-2xl border border-[#ff7db9]/60 bg-[linear-gradient(145deg,rgba(34,17,39,0.96),rgba(19,12,31,0.98))] p-6 shadow-[0_0_50px_rgba(255,79,157,0.42),0_0_0_1px_rgba(255,255,255,0.06)_inset]"
              >
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#ff9bb0]">New Match</p>
                <p className="mt-2 font-display text-3xl text-[#ffe3ef] drop-shadow-[0_0_10px_rgba(255,120,175,0.3)]">It's a Hartsy Match!</p>
                <p className="mt-2 text-sm text-white/95">Uhuuuu! Sparks are flying. Say hi and start your story now.</p>

                <div className="mt-5 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      closeMatchPopup();
                      const targetUserId = Number(profile?.user_id || 0);
                      if (!targetUserId) {
                        onBack?.();
                        return;
                      }
                      onOpenMessages?.(targetUserId);
                    }}
                    className="rounded-lg border border-[#0ab0ff]/60 bg-[#0ab0ff]/20 px-4 py-2 text-sm font-semibold text-[#d9f3ff] transition hover:bg-[#0ab0ff]/30"
                  >
                    Message now
                  </button>
                  <button
                    type="button"
                    onClick={closeMatchPopup}
                    className="rounded-lg border border-white/20 bg-white/5 px-4 py-2 text-sm font-semibold text-white/85 transition hover:border-white/35"
                  >
                    Not now
                  </button>
                </div>
              </motion.section>
            </motion.div>
          ) : null}
        </AnimatePresence>

        <AnimatePresence>
          {withdrawConfirmOpen ? (
            <motion.div
              className="fixed inset-0 z-[232] flex items-center justify-center bg-black/76 px-4 backdrop-blur-[2px]"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <button
                type="button"
                aria-label="Close withdraw confirmation"
                className="absolute inset-0"
                onClick={() => setWithdrawConfirmOpen(false)}
              />

              <motion.section
                initial={{ opacity: 0, y: 20, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 16, scale: 0.96 }}
                transition={{ duration: 0.2, ease: "easeOut" }}
                className="relative z-10 w-full max-w-lg rounded-2xl border border-[#ffd56f]/55 bg-[linear-gradient(145deg,rgba(31,22,14,0.97),rgba(23,15,22,0.98))] p-6 shadow-[0_0_45px_rgba(255,213,111,0.28),0_0_0_1px_rgba(255,255,255,0.06)_inset]"
              >
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#ffd56f]">Withdraw Match</p>
                <p className="mt-2 text-lg font-semibold text-white drop-shadow-[0_0_8px_rgba(255,213,111,0.2)]">
                  Are you sure you want to withdraw your Hartsy match?
                </p>

                <div className="mt-5 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setWithdrawConfirmOpen(false)}
                    className="rounded-lg border border-white/20 bg-white/5 px-4 py-2 text-sm font-semibold text-white/85 transition hover:border-white/35"
                  >
                    Keep Match
                  </button>
                  <button
                    type="button"
                    onClick={handleWithdrawMatch}
                    disabled={likeBackLoading}
                    className="rounded-lg border border-[#ff6b6b]/45 bg-[#ff6b6b]/16 px-4 py-2 text-sm font-semibold text-[#ffd1d1] transition hover:bg-[#ff6b6b]/24 disabled:opacity-60"
                  >
                    Withdraw
                  </button>
                </div>
              </motion.section>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </section>
    </main>
  );
}

