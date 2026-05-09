import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Country, State } from "country-state-city";
import { createPortal } from "react-dom";

import ProfileSetupFlow from "../components/ProfileSetupFlow";
import ConversionSidebar from "../components/ConversionSidebar";
import navLogo from "../assets/navlogo.png";
import notificationSound from "../assets/notification.mp3";
import headerImg from "../assets/headerimg.png";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api";
const API_ORIGIN = API_BASE.replace(/\/api\/?$/, "");
const DEFAULT_PROFILE_PFP = "/default-avatar.svg";

const getCookieValue = (name) => {
  const cookieString = document.cookie || "";
  const parts = cookieString.split(";").map((part) => part.trim());
  const match = parts.find((part) => part.startsWith(`${name}=`));
  if (!match) return "";
  return decodeURIComponent(match.slice(name.length + 1));
};

const HEIGHT_OPTIONS = ["4'10\"", "5'0\"", "5'2\"", "5'4\"", "5'6\"", "5'8\"", "6'0\"", "6'2\""];
const MARITAL_STATUS_OPTIONS = ["Never Married", "Divorced", "Widowed", "Separated", "Any"];

const CITY_TO_COUNTRY_MAP = {
  mumbai: "India",
  delhi: "India",
  bangalore: "India",
  hyderabad: "India",
  pune: "India",
  dubai: "UAE",
  "abu dhabi": "UAE",
  sharjah: "UAE",
  ajman: "UAE",
  "al ain": "UAE",
  "new york": "USA",
  "los angeles": "USA",
  chicago: "USA",
  houston: "USA",
  "san francisco": "USA",
  london: "UK",
  manchester: "UK",
  birmingham: "UK",
  leeds: "UK",
  liverpool: "UK",
  toronto: "Canada",
  vancouver: "Canada",
  montreal: "Canada",
  calgary: "Canada",
  ottawa: "Canada",
};

const PROFILES_PER_PAGE = 9;
const NOTIFICATIONS_PER_PAGE = 4;
const INCOMING_REQUESTS_PER_PAGE = 4;
const NOTIFICATION_SYNC_INTERVAL_MS = 5000;
const CANDIDATES_SYNC_INTERVAL_MS = 30000;
const CHAT_UNREAD_SYNC_INTERVAL_MS = 10000;
const INCOMING_REQUESTS_SYNC_INTERVAL_MS = 10000;
const PRESENCE_HEARTBEAT_INTERVAL_MS = 30000;
const AGE_MIN_LIMIT = 18;
const AGE_MAX_LIMIT = 60;
const DEFAULT_PREFERENCE_FILTERS = {
  ageMin: "18",
  ageMax: "60",
  heightMin: "4'10\"",
  heightMax: "6'2\"",
  maritalStatus: "Any",
  religion: "Any",
  country: "Any",
  smoking: "Any",
  drinking: "Any",
};
const SEARCH_PLACEHOLDER_ROTATION = [
  "Search by Vibe, City or Work (e.g. NRI in London)",
  "Search by Name, City or Religion",
  "Try: Mumbai Doctor or Aryan",
];
const SEARCH_TRENDING_TAGS = ["Nearby", "Recently Online", "New Members"];
const SEARCH_HISTORY_STORAGE_KEY = "hartsy_recent_searches";
const FAVOURITES_STORAGE_KEY = "hartsy_favourite_profile_ids";
const AVAILABLE_FAVOURITES_STORAGE_KEY = "hartsy_available_favourite_profile_ids";
const MAX_RECENT_SEARCHES = 5;
const NEW_MEMBER_WINDOW_DAYS = 4;
const NEW_MEMBER_WINDOW_MS = NEW_MEMBER_WINDOW_DAYS * 24 * 60 * 60 * 1000;
const REPORT_REASON_OPTIONS = [
  { value: "FAKE_PROFILE", label: "Fake profile" },
  { value: "ABUSE", label: "Abuse / bad behavior" },
  { value: "INAPPROPRIATE_PHOTOS", label: "Inappropriate photos" },
  { value: "SCAM", label: "Scam / fraud" },
  { value: "OTHER", label: "Other" },
];
const REPORT_OTHER_MAX_LENGTH = 150;
const MATCH_BACK_NOTIFICATION_REGEX =
  /^Congratulations!\s+(.+?)\s+has\s+liked\s+back\s+your\s+profile\.{1,2}\s+You\s+are\s+currently\s+matched\s+(.+?)\s*(?:â¤ï¸|â¤)?\s*$/i;
const MATCH_BREAK_NOTIFICATION_REGEX =
  /(?:Uh-Oh|Uhha),\s*Hard to hear\s+.+?\s+has\s+broke\s+the\s+Hartsy\s+relationship\s+with\s+you\./i;
const ADMIN_REASON_STYLES = {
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

const SCROLL_REVEAL_VARIANTS = {
  hidden: { opacity: 0, y: 26, filter: "blur(5px)" },
  visible: {
    opacity: 1,
    y: 0,
    filter: "blur(0px)",
    transition: { duration: 0.52, ease: [0.22, 1, 0.36, 1] },
  },
};

const SCROLL_REVEAL_CARD_VARIANTS = {
  hidden: { opacity: 0, y: 18, scale: 0.99, filter: "blur(3px)" },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    filter: "blur(0px)",
    transition: { duration: 0.42, ease: [0.22, 1, 0.36, 1] },
  },
};

const isLikeRelatedNotification = (notification) => /\bliked your profile\b/i.test(String(notification?.message || ""));
const isMatchBreakRelatedNotification = (notification) =>
  MATCH_BREAK_NOTIFICATION_REGEX.test(String(notification?.message || ""));
const isPremiumRelatedNotification = (notification) => {
  const message = String(notification?.message || "");
  return /\bpremium membership is active\b|\bpremium payment\b|\bpremium payment request\b|\bhartsy premium has been extended\b|\bhartsy premium has been activated\b|\byour boost has been active from\b/i.test(message);
};
const isProfileReviewNotification = (notification) => {
  const message = String(notification?.message || "");
  return /uploaded profile image.+accepted|uploaded profile image.+rejected|re-upload a clear face photo|profile photo.+approved|profile photo.+rejected/i.test(message);
};
const filterInboxNotifications = (notifications) =>
  (Array.isArray(notifications) ? notifications : []).filter((item) => !isLikeRelatedNotification(item));

const getInboxNotifications = (notifications, pushEnabled) => {
  const items = Array.isArray(notifications) ? notifications : [];
  return pushEnabled ? items : filterInboxNotifications(items);
};

const normalizeFilterValue = (value) => String(value || "").trim().toLowerCase();

const resolveProfileCountry = (profile) => {
  const explicitCountry = String(profile?.country || "").trim();
  if (explicitCountry) return explicitCountry;

  const city = String(profile?.city || "").trim();
  if (!city) return "";

  const cityParts = city
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);

  if (cityParts.length >= 2) {
    return cityParts[cityParts.length - 1];
  }

  return CITY_TO_COUNTRY_MAP[normalizeFilterValue(city)] || "";
};

const matchesPreferenceFilters = (profile, filters) => {
  const minAge = Number(filters.ageMin);
  const maxAge = Number(filters.ageMax);
  const profileAge = Number(profile.age);

  if (Number.isFinite(minAge) && Number.isFinite(profileAge) && profileAge < minAge) return false;
  if (Number.isFinite(maxAge) && Number.isFinite(profileAge) && profileAge > maxAge) return false;

  const minHeightIndex = HEIGHT_OPTIONS.indexOf(filters.heightMin);
  const maxHeightIndex = HEIGHT_OPTIONS.indexOf(filters.heightMax);
  const profileHeightIndex = HEIGHT_OPTIONS.indexOf(String(profile.profileHeight || ""));
  if (minHeightIndex >= 0 && maxHeightIndex >= 0 && profileHeightIndex >= 0) {
    if (profileHeightIndex < minHeightIndex || profileHeightIndex > maxHeightIndex) return false;
  }

  const maritalStatusFilter = normalizeFilterValue(filters.maritalStatus);
  if (maritalStatusFilter !== "any") {
    if (normalizeFilterValue(profile.profileMaritalStatus) !== maritalStatusFilter) return false;
  }

  const religionFilter = normalizeFilterValue(filters.religion);
  if (religionFilter !== "any") {
    if (normalizeFilterValue(profile.religion) !== religionFilter) return false;
  }

  const countryFilter = normalizeFilterValue(filters.country);
  if (countryFilter !== "any") {
    const profileCountry = normalizeFilterValue(resolveProfileCountry(profile));
    if (!profileCountry || profileCountry !== countryFilter) return false;
  }

  const smokingFilter = normalizeFilterValue(filters.smoking);
  if (smokingFilter !== "any") {
    if (normalizeFilterValue(profile.smoke) !== smokingFilter) return false;
  }

  const drinkingFilter = normalizeFilterValue(filters.drinking);
  if (drinkingFilter !== "any") {
    if (normalizeFilterValue(profile.drink) !== drinkingFilter) return false;
  }

  return true;
};

const arePreferenceFiltersEqual = (leftFilters, rightFilters) =>
  Object.keys(DEFAULT_PREFERENCE_FILTERS).every(
    (key) => String(leftFilters?.[key] ?? "") === String(rightFilters?.[key] ?? "")
  );

const extractApiErrorMessage = (data, fallbackMessage) => {
  if (!data || typeof data !== "object") return fallbackMessage;

  if (typeof data.detail === "string" && data.detail.trim()) {
    return data.detail;
  }

  const fields = ["username", "password", "gender", "looking_for", "date_of_birth", "city", "interests", "to_user_id", "reason"];
  for (const field of fields) {
    const fieldError = data[field];
    if (Array.isArray(fieldError) && fieldError.length > 0) {
      return String(fieldError[0]);
    }
  }

  return fallbackMessage;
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

const isDefaultProfileAvatar = (url) => {
  const normalized = String(url || "").trim().toLowerCase();
  if (!normalized) return false;

  return (
    normalized === DEFAULT_PROFILE_PFP.toLowerCase() ||
    normalized.endsWith(DEFAULT_PROFILE_PFP.toLowerCase()) ||
    normalized.includes("/default-avatar.svg")
  );
};

const buildProfilePhotoGallery = (profile) => {
  if (!profile) return [DEFAULT_PROFILE_PFP];

  const normalized = [];
  const photoUrls = Array.isArray(profile.photo_urls) ? profile.photo_urls : [];
  for (const raw of photoUrls) {
    const resolved = resolveProfileAvatar(raw);
    if (!resolved || isDefaultProfileAvatar(resolved) || normalized.includes(resolved)) continue;
    normalized.push(resolved);
  }

  if (normalized.length === 0) {
    const avatarResolved = resolveProfileAvatar(profile.avatar_url);
    if (avatarResolved && !isDefaultProfileAvatar(avatarResolved)) {
      normalized.push(avatarResolved);
    }
  }

  return normalized.length > 0 ? normalized : [DEFAULT_PROFILE_PFP];
};

const normalizeGenderValue = (value) => {
  const normalized = String(value || "").trim().toLowerCase();
  if (!normalized) return "";

  if (["male", "man", "men", "m", "boy"].includes(normalized)) return "male";
  if (["female", "woman", "women", "f", "girl"].includes(normalized)) return "female";
  if (["other", "non-binary", "nonbinary", "nb"].includes(normalized)) return "other";

  return normalized;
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

const formatTagText = (value) => {
  const raw = String(value || "").trim();
  if (!raw) return "";
  return raw
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((word) => `${word.charAt(0).toUpperCase()}${word.slice(1).toLowerCase()}`)
    .join(" ");
};

const formatDateTimeLabel = (value) => {
  if (!value) return "-";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "-";
  return parsed.toLocaleString();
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

const isProfileNewMember = (createdAtValue) => {
  if (!createdAtValue) return false;
  const createdAt = new Date(createdAtValue);
  if (Number.isNaN(createdAt.getTime())) return false;
  return Date.now() - createdAt.getTime() <= NEW_MEMBER_WINDOW_MS;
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

export default function SwipeDeck({
  authUser,
  onLogout,
  profileSetupAuth,
  onProfileSetupComplete,
  onOpenInfoPage,
  onOpenBoostPlans,
  onOpenSubscriptions,
  onOpenMessages,
  onOpenContactUs,
  initialQuickAction,
}) {
  const [activeNav, setActiveNav] = useState("Now Online");
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [genderFilter, setGenderFilter] = useState("all");
  const [profileSetupLoading, setProfileSetupLoading] = useState(false);
  const [profileSetupError, setProfileSetupError] = useState("");
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isPreferencesOpen, setIsPreferencesOpen] = useState(false);
  const [isGhostMode, setIsGhostMode] = useState(false);
  const [isGhostModeDirty, setIsGhostModeDirty] = useState(false);
  const [mailNotifications, setMailNotifications] = useState(true);
  const [pushNotifications, setPushNotifications] = useState(false);
  const [settingsSaved, setSettingsSaved] = useState(false);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [settingsError, setSettingsError] = useState("");
  const [isBlockListOpen, setIsBlockListOpen] = useState(false);
  const [blockedUsers, setBlockedUsers] = useState([]);
  const [blockedUsersLoading, setBlockedUsersLoading] = useState(false);
  const [blockedUsersError, setBlockedUsersError] = useState("");
  const [pendingUnblockUser, setPendingUnblockUser] = useState(null);
  const [unblockLoadingKey, setUnblockLoadingKey] = useState("");
  const [unblockError, setUnblockError] = useState("");
  const [isDeleteAccountModalOpen, setIsDeleteAccountModalOpen] = useState(false);
  const [deleteAccountLoading, setDeleteAccountLoading] = useState(false);
  const [deleteAccountError, setDeleteAccountError] = useState("");
  const [preferencesSaved, setPreferencesSaved] = useState(false);
  const [preferencesMessage, setPreferencesMessage] = useState("");
  const [isPreferencesDiscardWarningOpen, setIsPreferencesDiscardWarningOpen] = useState(false);
  const [profiles, setProfiles] = useState([]);
  const [profilesLoading, setProfilesLoading] = useState(true);
  const [isListTransitionLoading, setIsListTransitionLoading] = useState(false);
  const [profilesError, setProfilesError] = useState("");
  const [profilesRetryTick, setProfilesRetryTick] = useState(0);
  const [notifications, setNotifications] = useState([]);
  const [chatUnreadCount, setChatUnreadCount] = useState(0);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [notificationsPage, setNotificationsPage] = useState(1);
  const [incomingRequests, setIncomingRequests] = useState([]);
  const [isIncomingRequestsOpen, setIsIncomingRequestsOpen] = useState(false);
  const [isStatusPanelOpen, setIsStatusPanelOpen] = useState(false);
  const [incomingRequestsLoading, setIncomingRequestsLoading] = useState(false);
  const [incomingRequestsPage, setIncomingRequestsPage] = useState(1);
  const [incomingRequestActionUserId, setIncomingRequestActionUserId] = useState(null);
  const [incomingNotification, setIncomingNotification] = useState(null);
  const [incomingNotificationPhase, setIncomingNotificationPhase] = useState("idle");
  const [selectedProfile, setSelectedProfile] = useState(null);
  const [isProfileWelcomeVisible, setIsProfileWelcomeVisible] = useState(false);
  const [selectedProfilePhotoIndex, setSelectedProfilePhotoIndex] = useState(0);
  const [selectedProfilePhotoDirection, setSelectedProfilePhotoDirection] = useState(1);
  const [failedSelectedProfilePhotos, setFailedSelectedProfilePhotos] = useState([]);
  const welcomeTimerRef = useRef(null);
  const lastWelcomeProfileIdRef = useRef(0);
  const [isAdminPanelOpen, setIsAdminPanelOpen] = useState(false);
  const [isAdminPanelLoading, setIsAdminPanelLoading] = useState(false);
  const [adminPanelError, setAdminPanelError] = useState("");
  const [adminDashboardData, setAdminDashboardData] = useState({
    summary: {
      total_reports: 0,
      reports_last_24h: 0,
      unique_reporters: 0,
      unique_reported_users: 0,
    },
    by_reason: [],
    reports: [],
  });
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [selectedReportReason, setSelectedReportReason] = useState(REPORT_REASON_OPTIONS[0].value);
  const [reportOtherText, setReportOtherText] = useState("");
  const [reportSubmitError, setReportSubmitError] = useState("");
  const [isReportSubmitting, setIsReportSubmitting] = useState(false);
  const [isHartsyMatchPopupOpen, setIsHartsyMatchPopupOpen] = useState(false);
  const [hartsyMatchName, setHartsyMatchName] = useState("");
  const [pendingDislikeProfile, setPendingDislikeProfile] = useState(null);
  const [isLogoutConfirmOpen, setIsLogoutConfirmOpen] = useState(false);
  const [isFavouriteToastVisible, setIsFavouriteToastVisible] = useState(false);
  const [favouriteToastMessage, setFavouriteToastMessage] = useState("Profile added to your favourites");
  const [isViewsPremiumPromptOpen, setIsViewsPremiumPromptOpen] = useState(false);
  const [isDailyLikeLimitPopupOpen, setIsDailyLikeLimitPopupOpen] = useState(false);
  const [viewedProfiles, setViewedProfiles] = useState([]);
  const [viewsLoading, setViewsLoading] = useState(false);
  const [viewsError, setViewsError] = useState("");
  const [favouriteProfileIds, setFavouriteProfileIds] = useState(() => {
    if (typeof window === "undefined") return [];
    try {
      const parsed = JSON.parse(window.localStorage.getItem(FAVOURITES_STORAGE_KEY) || "[]");
      if (!Array.isArray(parsed)) return [];
      return parsed.map((item) => Number(item)).filter((item) => Number.isInteger(item) && item > 0);
    } catch {
      return [];
    }
  });
  const [matchedProfileIds, setMatchedProfileIds] = useState([]);
  const [flyingHearts, setFlyingHearts] = useState([]);
  const [profileMeta, setProfileMeta] = useState(() => ({
    userId: 0,
    username: "",
    email: "",
    avatarUrl: "",
    photoUrls: [],
    isEmailVerified: Boolean(authUser?.is_email_verified || authUser?.isEmailVerified),
    isPremiumMember: false,
    isAdmin: false,
    displayName: "",
    dateOfBirth: "",
    bio: "",
    selfDescription: "",
    city: "",
    gender: "",
    lookingFor: "",
    height: "",
    hairColor: "",
    weight: "",
    smoke: "",
    bodyType: "",
    drugs: "",
    maritalStatus: "",
    drink: "",
    children: "",
    relationType: "",
    religion: "",
    ethnicity: "",
    interests: [],
    vibeMusic: [],
    vibeMovies: [],
    vibeCodeStyle: [],
  }));
  const [hasUploadedProfilePhoto, setHasUploadedProfilePhoto] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [preferenceFilters, setPreferenceFilters] = useState(DEFAULT_PREFERENCE_FILTERS);
  const [appliedPreferenceFilters, setAppliedPreferenceFilters] = useState(DEFAULT_PREFERENCE_FILTERS);
  const [searchInput, setSearchInput] = useState("");
  const [appliedSearchQuery, setAppliedSearchQuery] = useState("");
  const [searchPlaceholderIndex, setSearchPlaceholderIndex] = useState(0);
  const [isSearchDropdownOpen, setIsSearchDropdownOpen] = useState(false);
  const [activeSearchTag, setActiveSearchTag] = useState("");
  const [isFavouritesOpening, setIsFavouritesOpening] = useState(false);
  const [shouldUseLiteHeader, setShouldUseLiteHeader] = useState(() => {
    if (typeof window === "undefined") return false;
    const isSmallScreen = window.innerWidth < 640;
    const saveDataEnabled = Boolean(window.navigator?.connection?.saveData);
    return isSmallScreen || saveDataEnabled;
  });
  const [favouritesBubbleParticles, setFavouritesBubbleParticles] = useState([]);
  const [recentSearches, setRecentSearches] = useState(() => {
    if (typeof window === "undefined") return [];
    try {
      const parsed = JSON.parse(window.localStorage.getItem(SEARCH_HISTORY_STORAGE_KEY) || "[]");
      if (!Array.isArray(parsed)) return [];
      return parsed
        .map((item) => String(item || "").trim())
        .filter(Boolean)
        .slice(0, MAX_RECENT_SEARCHES);
    } catch {
      return [];
    }
  });
  const profileMenuRef = useRef(null);
  const profileAvatarButtonRef = useRef(null);
  const notificationsMenuRef = useRef(null);
  const notificationsPanelRef = useRef(null);
  const ignoreNotificationOutsideClickUntilRef = useRef(0);
  const lastNotificationPointerToggleAtRef = useRef(0);
  const incomingRequestsMenuRef = useRef(null);
  const incomingRequestsPanelRef = useRef(null);
  const statusPanelRef = useRef(null);
  const searchPanelRef = useRef(null);
  const favouritesHeadingRef = useRef(null);
  const incomingTimersRef = useRef([]);
  const isNotificationPulseOpenRef = useRef(false);
  const incomingNotificationQueueRef = useRef([]);
  const queuedIncomingNotificationIdsRef = useRef(new Set());
  const isIncomingNotificationAnimatingRef = useRef(false);
  const notificationAudioRef = useRef(null);

  useEffect(() => {
    if (!authUser) return;
    const hasVerifiedFlag =
      typeof authUser.is_email_verified !== "undefined" || typeof authUser.isEmailVerified !== "undefined";
    if (!hasVerifiedFlag) return;
    const nextValue = Boolean(authUser.is_email_verified || authUser.isEmailVerified);
    setProfileMeta((prev) => (prev.isEmailVerified === nextValue ? prev : { ...prev, isEmailVerified: nextValue }));
  }, [authUser]);

  const scrollToTop = (behavior = "smooth") => {
    if (typeof window === "undefined") return;
    window.scrollTo({ top: 0, behavior });
  };

  const handlePageChange = (nextPage) => {
    scrollToTop();
    setIsListTransitionLoading(true);
    if (listLoadingTimerRef.current) {
      window.clearTimeout(listLoadingTimerRef.current);
    }
    listLoadingTimerRef.current = window.setTimeout(() => {
      setCurrentPage(nextPage);
      setIsListTransitionLoading(false);
      requestAnimationFrame(() => scrollToTop());
    }, 2000);
  };
  const listLoadingTimerRef = useRef(null);
  const favouriteToastTimerRef = useRef(null);
  const favouritesOpenTimerRef = useRef(null);
  const knownNotificationIdsRef = useRef(new Set());
  const notificationsBootstrappedRef = useRef(false);
  const hasHydratedFavouritesFromBackendRef = useRef(false);
  const pendingFavouriteAddProfileIdsRef = useRef(new Set());
  const hasAttemptedProfilesQuickRetryRef = useRef(false);
  const profilesQuickRetryTimerRef = useRef(null);
  const previousActiveNavRef = useRef("Now Online");
  const consumedQuickActionRef = useRef(null);
  const profileOpenSuppressUntilRef = useRef(0);

  const navItems = ["Now Online", "Search", "Matches", "Views", "Messages"];

  const resolvedUsername = String(profileMeta.username || authUser?.username || "").trim();
  const resolvedEmail = String(profileMeta.email || authUser?.email || "").trim();
  const userInitial = String(resolvedUsername || "U").slice(0, 1).toUpperCase();
  const userAvatarSrc = resolveProfileAvatar(profileMeta.avatarUrl);
  const isFavouritesSectionActive = activeNav === "Favourites";
  const isMatchesSectionActive = activeNav === "Matches";
  const isViewsSectionActive = activeNav === "Views";
  const isEmailVerified = Boolean(profileMeta.isEmailVerified);
  const isPremiumMember = Boolean(profileMeta.isPremiumMember);
  const isCurrentUserAdmin = Boolean(profileMeta.isAdmin);
  const unreadNotificationsCount = notifications.filter((item) => !item.is_read).length;
  const unreadMessagesCount = Number(chatUnreadCount || 0);
  const incomingRequestsCount = incomingRequests.length;
  const totalNotificationPages = Math.max(1, Math.ceil(notifications.length / NOTIFICATIONS_PER_PAGE));
  const totalIncomingRequestsPages = Math.max(1, Math.ceil(incomingRequests.length / INCOMING_REQUESTS_PER_PAGE));
  const paginatedNotifications = notifications.slice(
    (notificationsPage - 1) * NOTIFICATIONS_PER_PAGE,
    notificationsPage * NOTIFICATIONS_PER_PAGE
  );
  const paginatedIncomingRequests = incomingRequests.slice(
    (incomingRequestsPage - 1) * INCOMING_REQUESTS_PER_PAGE,
    incomingRequestsPage * INCOMING_REQUESTS_PER_PAGE
  );
  const adminSummary = adminDashboardData.summary || {};
  const adminTotalReports = Number(adminSummary.total_reports || 0);
  const adminReasonBreakdown = Array.isArray(adminDashboardData.by_reason) ? adminDashboardData.by_reason : [];
  const adminReports = Array.isArray(adminDashboardData.reports) ? adminDashboardData.reports : [];
  const adminTopReason = adminReasonBreakdown
    .slice()
    .sort((left, right) => Number(right?.count || 0) - Number(left?.count || 0))[0] || null;
  const ageMinValue = Number(preferenceFilters.ageMin);
  const ageMaxValue = Number(preferenceFilters.ageMax);
  const ageRangeSpan = AGE_MAX_LIMIT - AGE_MIN_LIMIT;
  const ageMinPercent = ((ageMinValue - AGE_MIN_LIMIT) / ageRangeSpan) * 100;
  const ageMaxPercent = ((ageMaxValue - AGE_MIN_LIMIT) / ageRangeSpan) * 100;
  const searchPlaceholder = SEARCH_PLACEHOLDER_ROTATION[searchPlaceholderIndex % SEARCH_PLACEHOLDER_ROTATION.length];
  const countryOptions = useMemo(() => {
    const countries = Country.getAllCountries()
      .filter((country) => State.getStatesOfCountry(country.isoCode).length > 0)
      .map((country) => country.name)
      .sort((a, b) => a.localeCompare(b));

    return ["Any", ...countries];
  }, []);

  const discoverableProfiles = useMemo(() => {
    const ages = [24, 26, 28, 30, 32, 34, 36];
    const meUsername = String(resolvedUsername || "").trim().toLowerCase();

    return profiles
      .filter((profile) => {
        const profileUsername = String(profile.username || "").trim().toLowerCase();
        if (meUsername && profileUsername && profileUsername === meUsername) {
          return false;
        }
        return true;
      })
      .map((profile, index) => {
        const idSeed = Number(profile.user_id || index);
        const profileHeight = HEIGHT_OPTIONS[idSeed % HEIGHT_OPTIONS.length];
        const profileMaritalStatus = MARITAL_STATUS_OPTIONS[idSeed % MARITAL_STATUS_OPTIONS.length];
        const derivedAge = calculateAgeFromDate(profile.date_of_birth);

        return {
          ...profile,
          age: derivedAge || ages[index % ages.length],
          sign: getZodiacFromDate(profile.date_of_birth) || "-",
          bio: profile.bio || profile.self_description || "No bio added yet.",
          vibes: profile.vibes || { music: [], movies: [], code_style: [] },
          profileHeight: profile.height || profileHeight,
          profileMaritalStatus: profile.marital_status || profileMaritalStatus,
          profileCreatedAt: profile.profile_created_at || profile.created_at || null,
          isNewMember: Boolean(profile.is_new_member) || isProfileNewMember(profile.profile_created_at || profile.created_at),
        };
      });
  }, [profiles, resolvedUsername]);

  const availableFavouriteProfileIds = useMemo(() => {
    if (favouriteProfileIds.length === 0 || discoverableProfiles.length === 0) return [];

    const discoverableIdSet = new Set(
      discoverableProfiles
        .map((profile) => Number(profile.user_id || 0))
        .filter((id) => Number.isInteger(id) && id > 0)
    );
    const matchedIdSet = new Set(matchedProfileIds.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0));

    return favouriteProfileIds.filter((id) => {
      const normalizedId = Number(id);
      return discoverableIdSet.has(normalizedId) && !matchedIdSet.has(normalizedId);
    });
  }, [favouriteProfileIds, discoverableProfiles, matchedProfileIds]);

  const availableMatchedProfileIds = useMemo(() => {
    if (matchedProfileIds.length === 0 || discoverableProfiles.length === 0) return [];

    const discoverableIdSet = new Set(
      discoverableProfiles
        .map((profile) => Number(profile.user_id || 0))
        .filter((id) => Number.isInteger(id) && id > 0)
    );

    return matchedProfileIds.filter((id) => discoverableIdSet.has(Number(id)));
  }, [matchedProfileIds, discoverableProfiles]);

  const livePreferenceMatchCount = useMemo(
    () => discoverableProfiles.filter((profile) => matchesPreferenceFilters(profile, preferenceFilters)).length,
    [discoverableProfiles, preferenceFilters]
  );
  const hasPendingPreferenceChanges = useMemo(
    () => !arePreferenceFiltersEqual(preferenceFilters, appliedPreferenceFilters),
    [preferenceFilters, appliedPreferenceFilters]
  );

  const selectedProfilePhotoGallery = useMemo(() => {
    return buildProfilePhotoGallery(selectedProfile);
  }, [selectedProfile]);

  const selectedProfilePhotoGallerySafe = useMemo(() => {
    const failedSet = new Set(
      (Array.isArray(failedSelectedProfilePhotos) ? failedSelectedProfilePhotos : [])
        .map((item) => String(item || "").trim())
        .filter(Boolean)
    );

    if (failedSet.size === 0) return selectedProfilePhotoGallery;

    const filtered = selectedProfilePhotoGallery.filter((src) => !failedSet.has(String(src || "").trim()));
    return filtered.length > 0 ? filtered : [DEFAULT_PROFILE_PFP];
  }, [selectedProfilePhotoGallery, failedSelectedProfilePhotos]);

  useEffect(() => {
    setSelectedProfilePhotoIndex(0);
    setSelectedProfilePhotoDirection(1);
    setFailedSelectedProfilePhotos([]);
  }, [selectedProfile?.user_id]);

  useEffect(() => {
    if (welcomeTimerRef.current) {
      window.clearTimeout(welcomeTimerRef.current);
      welcomeTimerRef.current = null;
    }

    const profileId = Number(selectedProfile?.user_id || 0);
    if (!profileId) {
      setIsProfileWelcomeVisible(false);
      return;
    }

    const selectedBoostPlanKey = String(selectedProfile?.boost_plan || "").trim().toLowerCase();
    const hasEliteBoost = selectedBoostPlanKey === "elite" && isBoostProfileActive(selectedProfile);
    if (!hasEliteBoost) {
      setIsProfileWelcomeVisible(false);
      return;
    }

    if (lastWelcomeProfileIdRef.current === profileId) {
      return;
    }

    lastWelcomeProfileIdRef.current = profileId;
    setIsProfileWelcomeVisible(true);
    welcomeTimerRef.current = window.setTimeout(() => {
      setIsProfileWelcomeVisible(false);
    }, 3000);

    return () => {
      if (welcomeTimerRef.current) {
        window.clearTimeout(welcomeTimerRef.current);
        welcomeTimerRef.current = null;
      }
    };
  }, [selectedProfile?.user_id, selectedProfile?.boost_plan]);

  useEffect(() => {
    setSelectedProfilePhotoIndex((prev) => Math.min(prev, Math.max(0, selectedProfilePhotoGallerySafe.length - 1)));
  }, [selectedProfilePhotoGallerySafe.length]);

  const openSettings = () => {
    setIsSettingsOpen(true);
    setIsPreferencesOpen(false);
    setIsProfileMenuOpen(false);
    setIsStatusPanelOpen(false);
    setSettingsError("");
  };

  const openPreferences = () => {
    setIsPreferencesOpen(true);
    setIsSettingsOpen(false);
    setIsProfileMenuOpen(false);
    setIsStatusPanelOpen(false);
    setIsPreferencesDiscardWarningOpen(false);
  };

  const closeAdminPanel = () => {
    setIsAdminPanelOpen(false);
    setAdminPanelError("");
  };

  const openAdminPanel = () => {
    if (!isCurrentUserAdmin) return;
    setIsProfileMenuOpen(false);
    window.history.pushState({}, "", "/bhavin_rich2026");
    window.dispatchEvent(new PopStateEvent("popstate"));
    window.scrollTo({ top: 0, behavior: "auto" });
  };

  const loadAdminDashboardData = async ({ showLoader = false } = {}) => {
    if (!isCurrentUserAdmin) return;

    if (showLoader) {
      setIsAdminPanelLoading(true);
    }
    setAdminPanelError("");

    try {
      const response = await fetch(`${API_BASE}/matching/reports/admin-dashboard/?limit=120`, {
        method: "GET",
        credentials: "include",
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(extractApiErrorMessage(data, "Unable to load admin panel right now."));
      }

      setAdminDashboardData({
        summary: {
          total_reports: Number(data?.summary?.total_reports || 0),
          reports_last_24h: Number(data?.summary?.reports_last_24h || 0),
          unique_reporters: Number(data?.summary?.unique_reporters || 0),
          unique_reported_users: Number(data?.summary?.unique_reported_users || 0),
        },
        by_reason: Array.isArray(data?.by_reason) ? data.by_reason : [],
        reports: Array.isArray(data?.reports) ? data.reports : [],
      });
    } catch (err) {
      setAdminPanelError(err.message || "Unable to load admin panel right now.");
    } finally {
      if (showLoader) {
        setIsAdminPanelLoading(false);
      }
    }
  };

  const requestClosePreferences = () => {
    if (hasPendingPreferenceChanges) {
      setIsPreferencesDiscardWarningOpen(true);
      return;
    }
    setIsPreferencesOpen(false);
  };

  const discardPreferenceChangesAndClose = () => {
    setPreferenceFilters({ ...appliedPreferenceFilters });
    setIsPreferencesDiscardWarningOpen(false);
    setIsPreferencesOpen(false);
  };

  const resetPreferencesToDefault = () => {
    setPreferenceFilters({ ...DEFAULT_PREFERENCE_FILTERS });
    setAppliedPreferenceFilters({ ...DEFAULT_PREFERENCE_FILTERS });
    setIsPreferencesDiscardWarningOpen(false);
  };

  const openProfileMenu = () => {
    setActiveNav("Profile");
    setIsStatusPanelOpen(false);
    setIsProfileMenuOpen((prev) => !prev);
    setIsSettingsOpen(false);
  };

  const toggleNotificationsPanel = (event) => {
    if (typeof event?.button === "number" && event.button !== 0) {
      return;
    }
    event?.preventDefault?.();
    event?.stopPropagation?.();

    isNotificationPulseOpenRef.current = false;
    clearIncomingNotificationTimers();
    setIsStatusPanelOpen(false);
    setIsIncomingRequestsOpen(false);
    setNotificationsPage(1);

    setIsNotificationsOpen((prev) => {
      const nextOpen = !prev;
      if (nextOpen) {
        ignoreNotificationOutsideClickUntilRef.current = Date.now() + 260;
      }
      return nextOpen;
    });

    loadNotifications({ showLoader: true });
  };

  const toggleIncomingRequestsPanel = (event) => {
    if (typeof event?.button === "number" && event.button !== 0) {
      return;
    }
    event?.preventDefault?.();
    event?.stopPropagation?.();

    setIsIncomingRequestsOpen((prev) => !prev);
    setIsNotificationsOpen(false);
    setIncomingRequestsPage(1);
    loadIncomingRequests({ showLoader: true });
  };

  const getCenteredPanelTop = (triggerContainerRef, fallbackTopPx) => {
    if (typeof window === "undefined") return fallbackTopPx;

    const triggerButton = triggerContainerRef?.current?.querySelector?.("button");
    const triggerRect = triggerButton?.getBoundingClientRect?.();
    if (!triggerRect) return fallbackTopPx;

    const idealTop = triggerRect.bottom + 8;
    const maxTop = Math.max(64, window.innerHeight - 120);
    return Math.min(idealTop, maxTop);
  };

  const getAnchoredPanelStyle = (triggerContainerRef, fallbackTopPx) => {
    const topPx = getCenteredPanelTop(triggerContainerRef, fallbackTopPx);
    if (typeof window === "undefined") {
      return { top: `${topPx}px`, left: "50%", transform: "translateX(-50%)" };
    }

    const panelWidth = Math.min(window.innerWidth * 0.9, 328);
    const triggerButton = triggerContainerRef?.current?.querySelector?.("button");
    const triggerRect = triggerButton?.getBoundingClientRect?.();
    const viewportPadding = 12;
    const maxLeft = Math.max(viewportPadding, window.innerWidth - panelWidth - viewportPadding);

    let leftPx = (window.innerWidth - panelWidth) / 2;
    if (triggerRect) {
      const isLargeScreen = window.innerWidth >= 1024;
      const preferredLeft = isLargeScreen
        ? triggerRect.right - panelWidth
        : triggerRect.left + triggerRect.width / 2 - panelWidth / 2;
      leftPx = preferredLeft;
    }

    const clampedLeftPx = Math.min(Math.max(leftPx, viewportPadding), maxLeft);
    return { top: `${topPx}px`, left: `${Math.round(clampedLeftPx)}px` };
  };

  useEffect(() => {
    if (typeof window === "undefined") return undefined;

    const updateLiteHeaderPreference = () => {
      const isSmallScreen = window.innerWidth < 640;
      const saveDataEnabled = Boolean(window.navigator?.connection?.saveData);
      setShouldUseLiteHeader(isSmallScreen || saveDataEnabled);
    };

    const connection = window.navigator?.connection;
    updateLiteHeaderPreference();
    window.addEventListener("resize", updateLiteHeaderPreference);
    connection?.addEventListener?.("change", updateLiteHeaderPreference);

    return () => {
      window.removeEventListener("resize", updateLiteHeaderPreference);
      connection?.removeEventListener?.("change", updateLiteHeaderPreference);
    };
  }, []);

  const buildProfileRoutePath = (userId, username) => {
    const cleanUsername = String(username || "").trim();
    if (cleanUsername) {
      return `/profile/${encodeURIComponent(cleanUsername)}`;
    }

    const numericUserId = Number(userId || 0);
    if (numericUserId > 0) {
      return `/profile/${numericUserId}`;
    }

    return "";
  };

  const openOwnProfilePreview = async () => {
    let ownUserId = Number(profileMeta.userId || authUser?.id || authUser?.user_id || 0);
    let ownUsername = String(resolvedUsername || "").trim();

    if (!(ownUserId > 0)) {
      try {
        const response = await fetch(`${API_BASE}/accounts/me/profile/`, {
          method: "GET",
          credentials: "include",
        });
        const data = await response.json().catch(() => ({}));
        if (response.ok) {
          const resolvedUserId = Number(data?.id || 0);
          const resolvedOwnUsername = String(data?.username || "").trim();
          if (resolvedUserId > 0) {
            ownUserId = resolvedUserId;
            ownUsername = resolvedOwnUsername || ownUsername;
            setProfileMeta((prev) => ({
              ...prev,
              userId: resolvedUserId,
              ...(resolvedOwnUsername ? { username: resolvedOwnUsername } : {}),
            }));
          }
        }
      } catch {
        // Keep graceful fallback below when profile id cannot be resolved.
      }
    }

    const ownProfilePath = buildProfileRoutePath(ownUserId, ownUsername);
    if (ownProfilePath) {
      setIsProfileMenuOpen(false);
      window.history.pushState({}, "", ownProfilePath);
      window.dispatchEvent(new PopStateEvent("popstate"));
      window.scrollTo({ top: 0, behavior: "auto" });
      return;
    }

    const ownAge = calculateAgeFromDate(profileMeta.dateOfBirth);
    setIsProfileMenuOpen(false);
    setSelectedProfile({
      user_id: Number(authUser?.id || authUser?.user_id || 0),
      isOwnProfilePreview: true,
      is_premium_member: Boolean(profileMeta.isPremiumMember),
      display_name: profileMeta.displayName || resolvedUsername || "You",
      avatar_url: profileMeta.avatarUrl || "",
      photo_urls: Array.isArray(profileMeta.photoUrls) ? profileMeta.photoUrls : [],
      is_email_verified: Boolean(profileMeta.isEmailVerified),
      is_online: true,
      age: ownAge,
      city: profileMeta.city || "Unknown city",
      sign: getZodiacFromDate(profileMeta.dateOfBirth) || "-",
      self_description: profileMeta.selfDescription || "",
      bio: profileMeta.bio || profileMeta.selfDescription || "No bio added yet.",
      distance_km: null,
      gender: profileMeta.gender || "",
      looking_for: profileMeta.lookingFor || "",
      profileHeight: profileMeta.height || "",
      weight: profileMeta.weight || "",
      hair_color: profileMeta.hairColor || "",
      body_type: profileMeta.bodyType || "",
      profileMaritalStatus: profileMeta.maritalStatus || "",
      relation_type: profileMeta.relationType || "",
      smoke: profileMeta.smoke || "",
      drink: profileMeta.drink || "",
      drugs: profileMeta.drugs || "",
      children: profileMeta.children || "",
      religion: profileMeta.religion || "",
      ethnicity: profileMeta.ethnicity || "",
      interests: Array.isArray(profileMeta.interests) ? profileMeta.interests : [],
      vibes: {
        music: Array.isArray(profileMeta.vibeMusic) ? profileMeta.vibeMusic : [],
        movies: Array.isArray(profileMeta.vibeMovies) ? profileMeta.vibeMovies : [],
        code_style: Array.isArray(profileMeta.vibeCodeStyle) ? profileMeta.vibeCodeStyle : [],
      },
    });
  };

  const handleNavClick = (item) => {
    if (item === "Messages") {
      setIsProfileMenuOpen(false);
      setIsStatusPanelOpen(false);
      onOpenMessages?.();
      return;
    }

    const isSwitchingTab = item !== activeNav;
    if (item !== "Profile" && isSwitchingTab) {
      triggerListTransitionLoading(600);
    }

    setActiveNav(item);

    if (item === "Profile") {
      setIsStatusPanelOpen(false);
      setIsProfileMenuOpen((prev) => !prev);
      return;
    }

    setIsProfileMenuOpen(false);
    setIsStatusPanelOpen(false);
  };

  const handleGenderFilterChange = (value) => {
    if (value === genderFilter) return;

    triggerListTransitionLoading(600);
    setGenderFilter(value);
  };

  const triggerListTransitionLoading = (duration = 600) => {
    setIsListTransitionLoading(true);
    if (listLoadingTimerRef.current) {
      window.clearTimeout(listLoadingTimerRef.current);
    }
    listLoadingTimerRef.current = window.setTimeout(() => {
      setIsListTransitionLoading(false);
    }, duration);
  };

  const openFavouritesWithAnimation = () => {
    if (isFavouritesSectionActive) return;

    setIsFavouritesOpening(true);
    triggerListTransitionLoading(700);
    handleNavClick("Favourites");

    if (favouritesOpenTimerRef.current) {
      window.clearTimeout(favouritesOpenTimerRef.current);
    }

    favouritesOpenTimerRef.current = window.setTimeout(() => {
      setIsFavouritesOpening(false);
      favouritesOpenTimerRef.current = null;
    }, 420);
  };

  const findProfileFromNotification = (notification) => {
    const message = String(notification?.message || "").trim();
    const likeMatch = message.match(/^(.+?) liked your profile\.?$/i);

    const matchBackMatch = message.match(MATCH_BACK_NOTIFICATION_REGEX);
    if (!likeMatch && !matchBackMatch) return null;

    const likedBy = String(matchBackMatch?.[2] || matchBackMatch?.[1] || likeMatch?.[1] || "")
      .trim()
      .toLowerCase();
    if (!likedBy) return null;

    return (
      profiles.find((profile) => {
        const displayName = String(profile?.display_name || "").trim().toLowerCase();
        const username = String(profile?.username || "").trim().toLowerCase();
        return displayName === likedBy || username === likedBy;
      }) || null
    );
  };

  const getHighlightedNotificationParts = (messageText) => {
    const message = String(messageText || "").trim();
    if (!message) return null;

    const matchBackMatch = message.match(MATCH_BACK_NOTIFICATION_REGEX);
    if (matchBackMatch) {
      const firstName = String(matchBackMatch[1] || "").trim();
      const secondName = String(matchBackMatch[2] || "").trim();
      return {
        prefix: "Congratulations! ",
        name: firstName,
        suffix: " has liked back your profile.. You are currently matched ",
        nameTwo: secondName,
        suffixTwo: " â¤ï¸",
      };
    }

    const likeMatch = message.match(/^(.+?)( liked your profile\.?)$/i);
    if (likeMatch) {
      return {
        prefix: "",
        name: String(likeMatch[1] || "").trim(),
        suffix: String(likeMatch[2] || ""),
      };
    }

    const breakMatch = message.match(/^((?:Uh-Oh|Uhha),\s*Hard to hear\s+)(.+?)(\s+has\s+broke\s+the\s+Hartsy\s+relationship\s+with\s+you\..*)$/i);
    if (breakMatch) {
      return {
        prefix: String(breakMatch[1] || ""),
        name: String(breakMatch[2] || "").trim(),
        suffix: String(breakMatch[3] || ""),
      };
    }

    return null;
  };

  const openProfileFromNotification = (event, notification) => {
    event?.preventDefault?.();
    event?.stopPropagation?.();

    const message = String(notification?.message || "").trim();
    const isMatchBackNotification = MATCH_BACK_NOTIFICATION_REGEX.test(message);

    const notificationId = Number(notification?.id || 0);
    if (notificationId && !notification?.is_read) {
      setNotifications((prev) =>
        prev.map((item) => (item.id === notificationId ? { ...item, is_read: true } : item))
      );
      markNotificationAsRead(notificationId);
    }

    if (isMatchBackNotification) {
      setIsNotificationsOpen(false);
      handleNavClick("Matches");
      return;
    }

    const matchedProfile = findProfileFromNotification(notification);
    if (!matchedProfile?.user_id) return;

    setIsNotificationsOpen(false);
    const profilePath = buildProfileRoutePath(matchedProfile.user_id, matchedProfile.username);
    if (!profilePath) return;
    window.history.pushState({}, "", profilePath);
    window.dispatchEvent(new PopStateEvent("popstate"));
  };

  const persistRecentSearches = (queryText) => {
    const cleanedQuery = String(queryText || "").trim();
    if (!cleanedQuery) return;

    setRecentSearches((prev) => {
      const next = [cleanedQuery, ...prev.filter((item) => item.toLowerCase() !== cleanedQuery.toLowerCase())].slice(
        0,
        MAX_RECENT_SEARCHES
      );
      if (typeof window !== "undefined") {
        window.localStorage.setItem(SEARCH_HISTORY_STORAGE_KEY, JSON.stringify(next));
      }
      return next;
    });
  };

  const removeRecentSearch = (queryToRemove) => {
    const target = String(queryToRemove || "").trim().toLowerCase();
    if (!target) return;

    setRecentSearches((prev) => {
      const next = prev.filter((item) => item.toLowerCase() !== target);
      if (typeof window !== "undefined") {
        window.localStorage.setItem(SEARCH_HISTORY_STORAGE_KEY, JSON.stringify(next));
      }
      return next;
    });
  };

  const applyUniversalSearch = (queryText) => {
    const cleanedQuery = String(queryText || "").trim();
    triggerListTransitionLoading(550);
    setSearchInput(cleanedQuery);
    setAppliedSearchQuery(cleanedQuery);
    setActiveSearchTag("");
    setCurrentPage(1);
    setIsSearchDropdownOpen(false);
    if (cleanedQuery) {
      persistRecentSearches(cleanedQuery);
    }
  };

  const applySearchTag = (tagValue) => {
    setActiveSearchTag(tagValue);
    setAppliedSearchQuery("");
    setSearchInput("");
    setCurrentPage(1);
    setIsSearchDropdownOpen(false);
  };

  const updatePresence = async (isOnline, keepalive = false) => {
    const csrfToken = getCookieValue("csrftoken");
    try {
      await fetch(`${API_BASE}/accounts/me/presence/`, {
        method: "POST",
        credentials: "include",
        keepalive,
        headers: {
          "Content-Type": "application/json",
          ...(csrfToken ? { "X-CSRFToken": csrfToken } : {}),
        },
        body: JSON.stringify({ is_online: Boolean(isOnline) }),
      });
    } catch {
      // Ignore transient presence update failures.
    }
  };

  const recordProfileView = async (profileId) => {
    const targetId = Number(profileId || 0);
    if (!targetId) return;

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

  const loadViewedProfiles = async () => {
    setViewsLoading(true);
    setViewsError("");

    try {
      const response = await fetch(`${API_BASE}/matching/profile-views/`, {
        method: "GET",
        credentials: "include",
      });

      const data = await response.json().catch(() => []);
      if (response.status === 401 || response.status === 403) {
        const detail = typeof data?.detail === "string" ? data.detail.toLowerCase() : "";
        if (detail.includes("authentication credentials") || detail.includes("not authenticated")) {
          onLogout();
          return;
        }
      }

      if (!response.ok) {
        throw new Error(extractApiErrorMessage(data, "Unable to load profile views."));
      }

      if (!Array.isArray(data)) {
        throw new Error("Invalid profile views data received.");
      }

      setViewedProfiles(data);
    } catch (err) {
      setViewsError(err.message || "Unable to load profile views.");
    } finally {
      setViewsLoading(false);
    }
  };

  const openLogoutConfirm = () => {
    setIsProfileMenuOpen(false);
    setIsLogoutConfirmOpen(true);
  };

  const confirmLogout = () => {
    setIsLogoutConfirmOpen(false);
    updatePresence(false, true);
    onLogout();
  };

  const showFavouriteToast = (message) => {
    setFavouriteToastMessage(message);
    setIsFavouriteToastVisible(true);

    if (favouriteToastTimerRef.current) {
      window.clearTimeout(favouriteToastTimerRef.current);
    }

    favouriteToastTimerRef.current = window.setTimeout(() => {
      setIsFavouriteToastVisible(false);
    }, 5000);
  };

  const handleAddToFavourites = (event) => {
    showFavouriteToast("Profile added to your favourites");

    const likeButtonRect = event?.currentTarget?.getBoundingClientRect?.();
    const profileButtonRect = profileAvatarButtonRef.current?.getBoundingClientRect?.();
    if (!likeButtonRect || !profileButtonRect) return;

    const startX = likeButtonRect.left + likeButtonRect.width / 2;
    const startY = likeButtonRect.top + likeButtonRect.height / 2;
    const endX = profileButtonRect.left + profileButtonRect.width / 2;
    const endY = profileButtonRect.top + profileButtonRect.height / 2;

    const nowSeed = Date.now();
    const hearts = Array.from({ length: 6 }, (_, index) => ({
      id: `${nowSeed}-${index}-${Math.random().toString(36).slice(2, 7)}`,
      startX: startX + (Math.random() * 14 - 7),
      startY: startY + (Math.random() * 10 - 5),
      endX: endX + (Math.random() * 12 - 6),
      endY: endY + (Math.random() * 12 - 6),
      duration: 0.7 + index * 0.08,
      delay: index * 0.04,
      rotate: Math.random() * 32 - 16,
      size: 16 + (index % 3) * 2,
    }));

    setFlyingHearts((prev) => [...prev, ...hearts]);
  };

  const fetchMatchedProfileIds = async () => {
    try {
      const response = await fetch(`${API_BASE}/matching/matches/`, {
        method: "GET",
        credentials: "include",
      });
      const data = await response.json().catch(() => []);
      if (!response.ok || !Array.isArray(data)) return null;

      return Array.from(
        new Set(
          data
            .map((item) => Number(item?.other_user_id || 0))
            .filter((id) => Number.isInteger(id) && id > 0)
        )
      );
    } catch {
      return null;
    }
  };

  const syncLikeToBackend = async (profileId) => {
    const csrfToken = getCookieValue("csrftoken");
    const response = await fetch(`${API_BASE}/matching/swipe/`, {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...(csrfToken ? { "X-CSRFToken": csrfToken } : {}),
      },
      body: JSON.stringify({ to_user_id: profileId, action: "RIGHT" }),
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      const error = new Error(extractApiErrorMessage(data, "Unable to send like right now."));
      error.code = typeof data?.code === "string" ? data.code : "";
      error.status = response.status;
      error.dailyLikeLimit = Number(data?.daily_like_limit || 0);
      throw error;
    }

    return data;
  };

  const syncUnlikeToBackend = async (profileId) => {
    const csrfToken = getCookieValue("csrftoken");
    const response = await fetch(`${API_BASE}/matching/swipe/`, {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...(csrfToken ? { "X-CSRFToken": csrfToken } : {}),
      },
      body: JSON.stringify({ to_user_id: profileId, action: "LEFT", pass_hours: 0 }),
    });

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(extractApiErrorMessage(data, "Unable to withdraw like right now."));
    }
  };

  const removeFromFavourites = (profileId) => {
    hasHydratedFavouritesFromBackendRef.current = true;

    setFavouriteProfileIds((prev) => prev.filter((id) => id !== profileId));

    setProfiles((prev) =>
      prev.map((item) => {
        if (Number(item?.user_id || 0) !== profileId) return item;
        return { ...item, is_liked: false };
      })
    );

    setSelectedProfile((prev) => {
      if (!prev) return prev;
      if (Number(prev.user_id || 0) !== profileId) return prev;
      return { ...prev, is_liked: false };
    });

    showFavouriteToast("Removed from favourites");
    if (isFavouritesSectionActive) {
      triggerListTransitionLoading(250);
    }
  };

  const confirmDislikeRemoval = async () => {
    const profileId = Number(pendingDislikeProfile?.profileId || 0);
    if (!profileId) {
      setPendingDislikeProfile(null);
      return;
    }

    const wasMatchedBeforeRemoval = Boolean(
      pendingDislikeProfile?.isMatched || matchedProfileIds.includes(profileId)
    );

    pendingFavouriteAddProfileIdsRef.current.delete(profileId);
    removeFromFavourites(profileId);
    if (wasMatchedBeforeRemoval) {
      setMatchedProfileIds((prev) => prev.filter((id) => Number(id) !== profileId));
    }
    setPendingDislikeProfile(null);
    setSelectedProfile(null);

    try {
      await syncUnlikeToBackend(profileId);
      await loadIncomingRequests();

      const response = await fetch(`${API_BASE}/matching/candidates/`, {
        method: "GET",
        credentials: "include",
      });
      const data = await response.json().catch(() => []);
      if (response.ok && Array.isArray(data)) {
        setProfiles(data);
      }

      const nextMatchedIds = await fetchMatchedProfileIds();
      if (Array.isArray(nextMatchedIds)) {
        setMatchedProfileIds(nextMatchedIds);
      }
    } catch (err) {
      setFavouriteProfileIds((prev) => (prev.includes(profileId) ? prev : [...prev, profileId]));
      if (wasMatchedBeforeRemoval) {
        setMatchedProfileIds((prev) => (prev.includes(profileId) ? prev : [...prev, profileId]));
      }
      setProfiles((prev) =>
        prev.map((item) => {
          if (Number(item?.user_id || 0) !== profileId) return item;
          return { ...item, is_liked: true };
        })
      );
      setSelectedProfile((prev) => {
        if (!prev) return prev;
        if (Number(prev.user_id || 0) !== profileId) return prev;
        return { ...prev, is_liked: true };
      });
      showFavouriteToast(err.message || "Unable to withdraw like right now.");
    }
  };

  const handleToggleFavourite = async (event, profile) => {
    const profileId = Number(profile?.user_id || 0);
    if (!profileId) {
      setSelectedProfile(null);
      return;
    }

    const isIncomingRequestProfile = Boolean(profile?.fromIncomingRequest);
    const isMatchedProfile = matchedProfileIds.includes(profileId);

    const alreadyFavourite = favouriteProfileIds.includes(profileId);
    if (alreadyFavourite || isMatchedProfile) {
      setPendingDislikeProfile({
        profileId,
        displayName: String(profile?.display_name || profile?.username || "this profile"),
        isMatched: isMatchedProfile,
      });
      return;
    }

    hasHydratedFavouritesFromBackendRef.current = true;
    pendingFavouriteAddProfileIdsRef.current.add(profileId);
    setFavouriteProfileIds((prev) => [...prev, profileId]);

    setProfiles((prev) =>
      prev.map((item) => {
        if (Number(item?.user_id || 0) !== profileId) return item;
        return { ...item, is_liked: true };
      })
    );

    setSelectedProfile((prev) => {
      if (!prev) return prev;
      if (Number(prev.user_id || 0) !== profileId) return prev;
      return { ...prev, is_liked: true };
    });

    handleAddToFavourites(event);
    profileOpenSuppressUntilRef.current = Date.now() + 2500;
    setSelectedProfile(null);

    try {
      const swipeResponse = await syncLikeToBackend(profileId);

      if (Boolean(swipeResponse?.is_match)) {
        setMatchedProfileIds((prev) => (prev.includes(profileId) ? prev : [...prev, profileId]));
      }

      if (isIncomingRequestProfile) {
        await loadIncomingRequests();
      }

      if (isIncomingRequestProfile && Boolean(swipeResponse?.is_match)) {
        setHartsyMatchName(String(profile?.display_name || profile?.username || "there"));
        setIsHartsyMatchPopupOpen(true);
      }

      const nextMatchedIds = await fetchMatchedProfileIds();
      if (Array.isArray(nextMatchedIds)) {
        if (Boolean(swipeResponse?.is_match)) {
          setMatchedProfileIds(Array.from(new Set([...nextMatchedIds, profileId])));
        } else {
          setMatchedProfileIds(nextMatchedIds);
        }
      }
    } catch (err) {
      pendingFavouriteAddProfileIdsRef.current.delete(profileId);
      setFavouriteProfileIds((prev) => prev.filter((id) => id !== profileId));
      setProfiles((prev) =>
        prev.map((item) => {
          if (Number(item?.user_id || 0) !== profileId) return item;
          return { ...item, is_liked: false };
        })
      );
      if (err?.code === "daily_like_limit_reached" || Number(err?.status) === 429) {
        setIsDailyLikeLimitPopupOpen(true);
      } else {
        showFavouriteToast(err.message || "Unable to send like right now.");
      }
    }
  };

  const openReportModal = (profile) => {
    const profileId = Number(profile?.user_id || 0);
    if (!profileId) return;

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
    const profileId = Number(selectedProfile?.user_id || 0);
    if (!profileId) {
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

    const csrfToken = getCookieValue("csrftoken");
    try {
      const response = await fetch(`${API_BASE}/matching/reports/`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(csrfToken ? { "X-CSRFToken": csrfToken } : {}),
        },
        body: JSON.stringify({
          to_user_id: profileId,
          reason: selectedReportReason,
          other_text: selectedReportReason === "OTHER" ? normalizedOtherText : "",
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const baseError = extractApiErrorMessage(data, "Unable to submit report right now.");
        const retryHint = formatRetryAfterMessage(data?.retry_after_seconds);
        setReportSubmitError(`${baseError}${retryHint}`.trim());
        return;
      }

      setIsReportModalOpen(false);
      setReportOtherText("");
      showFavouriteToast("Report submitted. Our team will review it.");
    } catch {
      setReportSubmitError("Unable to submit report right now.");
    } finally {
      setIsReportSubmitting(false);
    }
  };

  const hydrateFavouritesFromBackendLikes = (candidateList) => {
    if (!Array.isArray(candidateList)) return;

    const candidateIds = new Set(
      candidateList
        .map((profile) => Number(profile?.user_id || 0))
        .filter((id) => Number.isInteger(id) && id > 0)
    );

    const likedIdSet = new Set(
      candidateList
        .filter((profile) => Boolean(profile?.is_liked))
        .map((profile) => Number(profile?.user_id || 0))
        .filter((id) => Number.isInteger(id) && id > 0)
    );

    likedIdSet.forEach((id) => {
      pendingFavouriteAddProfileIdsRef.current.delete(id);
    });

    const pendingFavouriteAdds = Array.from(pendingFavouriteAddProfileIdsRef.current).filter((id) => candidateIds.has(id));

    hasHydratedFavouritesFromBackendRef.current = true;

    setFavouriteProfileIds((prev) => {
      const keepOutsideSnapshot = prev.filter((id) => !candidateIds.has(Number(id)));
      return Array.from(new Set([...keepOutsideSnapshot, ...Array.from(likedIdSet), ...pendingFavouriteAdds]));
    });
  };

  const updatePreferenceFilter = (field, value) => {
    setPreferenceFilters((prev) => ({ ...prev, [field]: value }));
  };

  const handleAgeMinChange = (value) => {
    setPreferenceFilters((prev) => {
      const nextMin = Number(value);
      const nextMax = Number(prev.ageMax);
      return {
        ...prev,
        ageMin: String(nextMin),
        ageMax: String(nextMin > nextMax ? nextMin : nextMax),
      };
    });
  };

  const handleAgeMaxChange = (value) => {
    setPreferenceFilters((prev) => {
      const nextMax = Number(value);
      const nextMin = Number(prev.ageMin);
      return {
        ...prev,
        ageMin: String(nextMax < nextMin ? nextMax : nextMin),
        ageMax: String(nextMax),
      };
    });
  };

  const handleHeightMinChange = (value) => {
    setPreferenceFilters((prev) => {
      const minIndex = HEIGHT_OPTIONS.indexOf(value);
      const maxIndex = HEIGHT_OPTIONS.indexOf(prev.heightMax);
      return {
        ...prev,
        heightMin: value,
        heightMax: minIndex > maxIndex ? value : prev.heightMax,
      };
    });
  };

  const handleHeightMaxChange = (value) => {
    setPreferenceFilters((prev) => {
      const maxIndex = HEIGHT_OPTIONS.indexOf(value);
      const minIndex = HEIGHT_OPTIONS.indexOf(prev.heightMin);
      return {
        ...prev,
        heightMin: maxIndex < minIndex ? value : prev.heightMin,
        heightMax: value,
      };
    });
  };

  const saveSettings = async () => {
    setSettingsSaving(true);
    setSettingsError("");
    try {
      const csrfToken = getCookieValue("csrftoken");
      const response = await fetch(`${API_BASE}/accounts/me/profile/`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(csrfToken ? { "X-CSRFToken": csrfToken } : {}),
        },
        credentials: "include",
        body: JSON.stringify({ is_ghost_mode: isGhostMode }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(extractApiErrorMessage(data, "Unable to save settings."));
      }

      setIsGhostMode(Boolean(data.is_ghost_mode));
      setIsGhostModeDirty(false);

      setSettingsSaved(true);
      window.setTimeout(() => setSettingsSaved(false), 1600);
      setIsSettingsOpen(false);
    } catch (err) {
      setSettingsSaved(false);
      setSettingsError(err.message || "Unable to save settings.");
    } finally {
      setSettingsSaving(false);
    }
  };

  const openBlockList = async () => {
    setIsBlockListOpen(true);
    setBlockedUsersLoading(true);
    setBlockedUsersError("");
    setPendingUnblockUser(null);
    setUnblockError("");

    try {
      const response = await fetch(`${API_BASE}/chat/blocks/`, {
        method: "GET",
        credentials: "include",
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(extractApiErrorMessage(data, "Unable to load blocked users right now."));
      }

      setBlockedUsers(Array.isArray(data.blocked_users) ? data.blocked_users : []);
    } catch (err) {
      setBlockedUsers([]);
      setBlockedUsersError(err.message || "Unable to load blocked users right now.");
    } finally {
      setBlockedUsersLoading(false);
    }
  };

  const openUnblockConfirmation = (blockedUser) => {
    setUnblockError("");
    setPendingUnblockUser(blockedUser);
  };

  const confirmUnblockUser = async () => {
    if (!pendingUnblockUser || unblockLoadingKey) return;

    const matchId = Number(pendingUnblockUser.match_id || 0);
    if (!Number.isInteger(matchId) || matchId <= 0) {
      setUnblockError("Unable to unblock this user right now.");
      return;
    }

    const actionKey = `${pendingUnblockUser.user_id}-${matchId}`;
    setUnblockLoadingKey(actionKey);
    setUnblockError("");

    try {
      const csrfToken = getCookieValue("csrftoken");
      const response = await fetch(`${API_BASE}/chat/matches/${matchId}/block/`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(csrfToken ? { "X-CSRFToken": csrfToken } : {}),
        },
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(extractApiErrorMessage(data, "Unable to unblock this user right now."));
      }

      if (Boolean(data.is_blocked_by_me)) {
        throw new Error("Unable to unblock this user right now.");
      }

      setBlockedUsers((prev) =>
        prev.filter(
          (item) =>
            !(Number(item?.user_id || 0) === Number(pendingUnblockUser.user_id || 0) && Number(item?.match_id || 0) === matchId)
        )
      );
      setPendingUnblockUser(null);
    } catch (err) {
      setUnblockError(err.message || "Unable to unblock this user right now.");
    } finally {
      setUnblockLoadingKey("");
    }
  };

  const confirmDeleteAccount = async () => {
    if (deleteAccountLoading) return;

    setDeleteAccountLoading(true);
    setDeleteAccountError("");

    try {
      const csrfToken = getCookieValue("csrftoken");
      const response = await fetch(`${API_BASE}/accounts/me/delete/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(csrfToken ? { "X-CSRFToken": csrfToken } : {}),
        },
        credentials: "include",
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(extractApiErrorMessage(data, "Unable to delete account right now."));
      }

      if (typeof window !== "undefined") {
        localStorage.removeItem(SEARCH_HISTORY_STORAGE_KEY);
        localStorage.removeItem(FAVOURITES_STORAGE_KEY);
      }

      setIsDeleteAccountModalOpen(false);
      setIsSettingsOpen(false);
      onLogout?.();
    } catch (err) {
      setDeleteAccountError(err.message || "Unable to delete account right now.");
    } finally {
      setDeleteAccountLoading(false);
    }
  };

  const loadNotifications = async ({ showLoader = false } = {}) => {
    if (showLoader) {
      setNotificationsLoading(true);
    }

    try {
      const response = await fetch(`${API_BASE}/accounts/me/notifications/`, {
        method: "GET",
        credentials: "include",
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) return;
      setNotifications(getInboxNotifications(data.notifications, pushNotifications));
    } catch {
      // Keep notification box resilient on transient failures.
    } finally {
      if (showLoader) {
        setNotificationsLoading(false);
      }
    }
  };

  useEffect(() => {
    const action = String(initialQuickAction || "").trim().toLowerCase();
    if (!action) return;

    consumedQuickActionRef.current = action;

    if (action === "notifications") {
      setIsNotificationsOpen(true);
      setIsIncomingRequestsOpen(false);
      setNotificationsPage(1);
      loadNotifications({ showLoader: true });
    } else if (action === "favourites") {
      openFavouritesWithAnimation();
    } else if (action === "settings") {
      openSettings();
    } else if (action === "profile-menu") {
      setIsProfileMenuOpen(true);
      setIsSettingsOpen(false);
      setIsPreferencesOpen(false);
    } else if (action === "premium-membership") {
      onOpenInfoPage?.("premium-membership");
    } else if (action === "now-online") {
      setActiveNav("Now Online");
      setIsProfileMenuOpen(false);
      setIsSettingsOpen(false);
      setIsPreferencesOpen(false);
    } else if (action === "search") {
      setActiveNav("Search");
      setIsProfileMenuOpen(false);
      setIsSettingsOpen(false);
      setIsPreferencesOpen(false);
    } else if (action === "matches") {
      setActiveNav("Matches");
      setIsProfileMenuOpen(false);
      setIsSettingsOpen(false);
      setIsPreferencesOpen(false);
    } else if (action === "views") {
      setActiveNav("Views");
      setIsProfileMenuOpen(false);
      setIsSettingsOpen(false);
      setIsPreferencesOpen(false);
    }

    if (typeof window !== "undefined") {
      window.history.replaceState({}, "", "/");
    }
  }, [initialQuickAction]);

  const loadChatUnreadSummary = async () => {
    try {
      const response = await fetch(`${API_BASE}/chat/inbox/`, {
        method: "GET",
        credentials: "include",
      });
      const data = await response.json().catch(() => ({}));
      if ((response.status === 401 || response.status === 403) && typeof data?.detail === "string") {
        const detail = data.detail.toLowerCase();
        if (detail.includes("authentication credentials") || detail.includes("not authenticated")) {
          onLogout?.();
          return;
        }
      }
      if (!response.ok) return;
      setChatUnreadCount(Number(data?.unread_total || 0));
    } catch {
      // Keep unread badge resilient on transient failures.
    }
  };

  const loadIncomingRequests = async ({ showLoader = false } = {}) => {
    if (showLoader) {
      setIncomingRequestsLoading(true);
    }

    try {
      const response = await fetch(`${API_BASE}/matching/incoming-requests/`, {
        method: "GET",
        credentials: "include",
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) return;
      setIncomingRequests(Array.isArray(data.requests) ? data.requests : []);
    } catch {
      // Keep incoming requests resilient on transient failures.
    } finally {
      if (showLoader) {
        setIncomingRequestsLoading(false);
      }
    }
  };

  const loadCandidatesSnapshot = async () => {
    try {
      const response = await fetch(`${API_BASE}/matching/candidates/`, {
        method: "GET",
        credentials: "include",
      });
      const data = await response.json().catch(() => []);
      if (!response.ok || !Array.isArray(data)) return;

      setProfiles(data);
      hydrateFavouritesFromBackendLikes(data);
    } catch {
      // Keep current candidate list when refresh fails.
    }
  };

  const handleIncomingRequestSeeProfile = (event, requestItem) => {
    event?.preventDefault?.();
    event?.stopPropagation?.();

    const profileId = Number(requestItem?.user_id || 0);
    if (!profileId || incomingRequestActionUserId === profileId) return;

    setIncomingRequestActionUserId(profileId);
    try {
      setIsIncomingRequestsOpen(false);
      const profilePath = buildProfileRoutePath(profileId, requestItem?.username);
      if (!profilePath) return;
      window.history.pushState({}, "", profilePath);
      window.dispatchEvent(new PopStateEvent("popstate"));
    } finally {
      setIncomingRequestActionUserId(null);
    }
  };

  const markNotificationAsRead = async (notificationId) => {
    const csrfToken = getCookieValue("csrftoken");
    try {
      const response = await fetch(`${API_BASE}/accounts/me/notifications/mark-read/`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(csrfToken ? { "X-CSRFToken": csrfToken } : {}),
        },
        body: JSON.stringify({ notification_id: notificationId }),
      });
      if (!response.ok) return;
      setNotifications((prev) => prev.map((item) => (item.id === notificationId ? { ...item, is_read: true } : item)));
    } catch {
      // Ignore and keep current state.
    }
  };

  const clearNotifications = async () => {
    const csrfToken = getCookieValue("csrftoken");
    try {
      const response = await fetch(`${API_BASE}/accounts/me/notifications/clear/`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(csrfToken ? { "X-CSRFToken": csrfToken } : {}),
        },
      });
      if (!response.ok) return;
      setNotifications([]);
    } catch {
      // Ignore and keep current state.
    }
  };

  const clearIncomingNotificationTimers = () => {
    incomingTimersRef.current.forEach((timerId) => window.clearTimeout(timerId));
    incomingTimersRef.current = [];
  };

  const playNotificationSound = () => {
    const audio = notificationAudioRef.current;
    if (!audio) return;

    audio.currentTime = 0;
    const playAttempt = audio.play();
    if (playAttempt && typeof playAttempt.catch === "function") {
      playAttempt.catch(() => {
        // Ignore autoplay-blocked attempts; next user interaction usually unlocks audio.
      });
    }
  };

  const processIncomingNotificationQueue = () => {
    if (isIncomingNotificationAnimatingRef.current) return;
    const nextNotification = incomingNotificationQueueRef.current.shift();
    if (!nextNotification) return;

    const nextId = Number(nextNotification?.id || 0);
    if (nextId) {
      queuedIncomingNotificationIdsRef.current.delete(nextId);
    }

    playIncomingNotificationAnimation(nextNotification);
  };

  const enqueueIncomingNotification = (notification) => {
    if (!notification?.message) return;

    const notificationId = Number(notification.id || 0);
    const isCurrentIncoming = Number(incomingNotification?.id || 0) === notificationId;
    if (notificationId && (queuedIncomingNotificationIdsRef.current.has(notificationId) || isCurrentIncoming)) {
      return;
    }

    if (notificationId) {
      queuedIncomingNotificationIdsRef.current.add(notificationId);
    }

    incomingNotificationQueueRef.current.push(notification);
    processIncomingNotificationQueue();
  };

  const getIncomingNotificationUiMeta = (notification) => {
    const isPremiumUpdate = isPremiumRelatedNotification(notification);
    const isProfileReviewUpdate = isProfileReviewNotification(notification);
    const level = String(notification?.level || "info").toLowerCase();

    if (isProfileReviewUpdate) {
      if (level === "success") {
        return {
          title: "Profile Review",
          borderColor: "rgba(109,242,190,0.48)",
          background: "rgba(11,41,30,0.92)",
          glow: "0 0 28px rgba(109,242,190,0.28)",
          titleColor: "#b7ffe3",
        };
      }

      if (level === "error") {
        return {
          title: "Profile Review",
          borderColor: "rgba(255,107,123,0.52)",
          background: "rgba(64,18,24,0.93)",
          glow: "0 0 28px rgba(255,107,123,0.22)",
          titleColor: "#ffd3dc",
        };
      }

      return {
        title: "Profile Review",
        borderColor: "rgba(10,176,255,0.52)",
        background: "rgba(11,24,44,0.92)",
        glow: "0 0 28px rgba(10,176,255,0.24)",
        titleColor: "#cdeeff",
      };
    }

    if (isPremiumUpdate) {
      if (level === "success") {
        return {
          title: "Premium Update",
          borderColor: "rgba(109,242,190,0.48)",
          background: "rgba(11,41,30,0.92)",
          glow: "0 0 28px rgba(109,242,190,0.28)",
          titleColor: "#b7ffe3",
        };
      }

      if (level === "error") {
        return {
          title: "Premium Update",
          borderColor: "rgba(255,107,123,0.52)",
          background: "rgba(64,18,24,0.93)",
          glow: "0 0 28px rgba(255,107,123,0.22)",
          titleColor: "#ffd3dc",
        };
      }

      return {
        title: "Premium Update",
        borderColor: "rgba(245,210,138,0.5)",
        background: "rgba(40,27,12,0.92)",
        glow: "0 0 28px rgba(245,210,138,0.24)",
        titleColor: "#ffe2b0",
      };
    }

    return {
      title: "New Message",
      borderColor: "rgba(255,79,157,0.35)",
      background: "rgba(42,15,31,0.92)",
      glow: "0 0 26px rgba(255,79,157,0.35)",
      titleColor: "#ffb6d6",
    };
  };

  const pulseNotificationInbox = () => {
    if (isNotificationsOpen) return;
    isNotificationPulseOpenRef.current = true;
    setIsNotificationsOpen(true);
    const closeTimer = window.setTimeout(() => {
      if (isNotificationPulseOpenRef.current) {
        setIsNotificationsOpen(false);
      }
      isNotificationPulseOpenRef.current = false;
    }, 700);
    incomingTimersRef.current.push(closeTimer);
  };

  const playIncomingNotificationAnimation = (notification) => {
    if (!notification?.message) return;

    playNotificationSound();
    isIncomingNotificationAnimatingRef.current = true;
    clearIncomingNotificationTimers();
    setIncomingNotification(notification);
    setIncomingNotificationPhase("floating");

    const flyTimer = window.setTimeout(() => {
      setIncomingNotificationPhase("flying");
    }, 3500);

    const settleTimer = window.setTimeout(() => {
      setIncomingNotification(null);
      setIncomingNotificationPhase("idle");
      pulseNotificationInbox();
      isIncomingNotificationAnimatingRef.current = false;
      processIncomingNotificationQueue();
    }, 4300);

    incomingTimersRef.current.push(flyTimer, settleTimer);
  };

  const openProfileDetails = async (profile) => {
    if (Date.now() < Number(profileOpenSuppressUntilRef.current || 0)) {
      return;
    }

    if (!profile?.user_id) {
      setSelectedProfile(profile || null);
      return;
    }

    recordProfileView(profile.user_id);

    setSelectedProfile(profile);

    try {
      const response = await fetch(`${API_BASE}/matching/candidates/`, {
        method: "GET",
        credentials: "include",
      });
      const data = await response.json().catch(() => []);
      if (!response.ok || !Array.isArray(data)) return;

      setProfiles(data);
      hydrateFavouritesFromBackendLikes(data);
      const latestSelected = data.find((item) => item.user_id === profile.user_id);
      if (latestSelected) {
        setSelectedProfile((prev) => {
          if (!prev) return prev;
          if (Number(prev.user_id || 0) !== Number(profile?.user_id || 0)) return prev;
          return { ...prev, ...latestSelected };
        });
      }

      const nextMatchedIds = await fetchMatchedProfileIds();
      if (Array.isArray(nextMatchedIds)) {
        setMatchedProfileIds(nextMatchedIds);
      }
    } catch {
      // Keep existing card data if live refresh fails.
    }
  };

  const retryProfilesLoad = () => {
    hasAttemptedProfilesQuickRetryRef.current = false;
    setProfilesError("");
    setProfilesRetryTick((prev) => prev + 1);
  };

  useEffect(() => {
    let isMounted = true;

    const loadCandidates = async (isInitial = false) => {
      if (isInitial && isMounted) {
        setProfilesLoading(true);
      }
      if (isMounted) {
        setProfilesError("");
      }

      try {
        const response = await fetch(`${API_BASE}/matching/candidates/`, {
          method: "GET",
          credentials: "include",
        });

        const data = await response.json().catch(() => []);
        if (response.status === 401 || response.status === 403) {
          const detail = typeof data?.detail === "string" ? data.detail.toLowerCase() : "";
          if (detail.includes("authentication credentials") || detail.includes("not authenticated")) {
            onLogout();
            return;
          }
        }

        if (!response.ok) {
          throw new Error(extractApiErrorMessage(data, "Unable to load profiles."));
        }

        if (!Array.isArray(data)) {
          throw new Error("Invalid profile data received.");
        }

        const nextMatchedIds = await fetchMatchedProfileIds();

        if (isMounted) {
          hasAttemptedProfilesQuickRetryRef.current = false;
          setProfiles(data);
          hydrateFavouritesFromBackendLikes(data);
          if (Array.isArray(nextMatchedIds)) {
            setMatchedProfileIds(nextMatchedIds);
          }
          setSelectedProfile((prev) => {
            if (!prev) return prev;
            const latestSelected = data.find((item) => item.user_id === prev.user_id);
            return latestSelected ? { ...prev, ...latestSelected } : prev;
          });
        }
      } catch (err) {
        if (isMounted) {
          setProfilesError(err.message || "Unable to load profiles.");

          if (!hasAttemptedProfilesQuickRetryRef.current) {
            hasAttemptedProfilesQuickRetryRef.current = true;

            if (profilesQuickRetryTimerRef.current) {
              window.clearTimeout(profilesQuickRetryTimerRef.current);
            }

            profilesQuickRetryTimerRef.current = window.setTimeout(() => {
              if (!isMounted) return;
              loadCandidates(false);
            }, 2200);
          }
        }
      } finally {
        if (isInitial && isMounted) {
          setProfilesLoading(false);
        }
      }
    };

    loadCandidates(true);
    const refreshTimer = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      loadCandidates(false);
    }, CANDIDATES_SYNC_INTERVAL_MS);

    return () => {
      isMounted = false;
      if (profilesQuickRetryTimerRef.current) {
        window.clearTimeout(profilesQuickRetryTimerRef.current);
        profilesQuickRetryTimerRef.current = null;
      }
      window.clearInterval(refreshTimer);
    };
  }, [onLogout, profilesRetryTick]);

  useEffect(() => {
    const syncUnreadSummary = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      loadChatUnreadSummary();
    };

    syncUnreadSummary();
    const intervalId = window.setInterval(syncUnreadSummary, CHAT_UNREAD_SYNC_INTERVAL_MS);
    return () => {
      window.clearInterval(intervalId);
    };
  }, []);

  useEffect(() => {
    updatePresence(true);

    const heartbeatTimer = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      updatePresence(true);
    }, PRESENCE_HEARTBEAT_INTERVAL_MS);

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        updatePresence(false, true);
        return;
      }
      updatePresence(true);
    };

    const onBeforeUnload = () => {
      updatePresence(false, true);
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("beforeunload", onBeforeUnload);

    return () => {
      window.clearInterval(heartbeatTimer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, []);

  useEffect(() => {
    let isMounted = true;

    const syncIncomingRequests = async () => {
      try {
        const response = await fetch(`${API_BASE}/matching/incoming-requests/`, {
          method: "GET",
          credentials: "include",
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !isMounted) return;
        setIncomingRequests(Array.isArray(data.requests) ? data.requests : []);
      } catch {
        if (!isMounted) return;
      }
    };

    syncIncomingRequests();
    const intervalId = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      syncIncomingRequests();
    }, INCOMING_REQUESTS_SYNC_INTERVAL_MS);

    return () => {
      isMounted = false;
      window.clearInterval(intervalId);
    };
  }, []);

  useEffect(() => {
    let isMounted = true;

    const loadLatestPhotoSubmission = async () => {
      try {
        const response = await fetch(`${API_BASE}/accounts/me/photos/upload/`, {
          method: "GET",
          credentials: "include",
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !isMounted) return;

        setHasUploadedProfilePhoto(Boolean(data?.submission?.photo));
      } catch {
        if (!isMounted) return;
        setHasUploadedProfilePhoto(false);
      }
    };

    loadLatestPhotoSubmission();

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    let isMounted = true;

    const loadMyProfile = async () => {
      try {
        const response = await fetch(`${API_BASE}/accounts/me/profile/`, {
          method: "GET",
          credentials: "include",
        });
        const data = await response.json().catch(() => ({}));

        if ((response.status === 401 || response.status === 403) && isMounted) {
          const detail = typeof data?.detail === "string" ? data.detail.toLowerCase() : "";
          if (detail.includes("authentication credentials") || detail.includes("not authenticated")) {
            onLogout();
            return;
          }
        }

        if (!response.ok || !isMounted) return;

        setProfileMeta({
          userId: Number(data.user_id || data.id || authUser?.id || authUser?.user_id || 0),
          username: String(data.username || ""),
          email: String(data.email || ""),
          avatarUrl: String(data.avatar_url || ""),
          photoUrls: Array.isArray(data.photo_urls) ? data.photo_urls : [],
          isEmailVerified: Boolean(data.is_email_verified),
          isPremiumMember: Boolean(data.is_premium_member),
          isAdmin: Boolean(data.is_admin),
          displayName: String(data.display_name || ""),
          dateOfBirth: String(data.date_of_birth || ""),
          bio: String(data.bio || ""),
          selfDescription: String(data.self_description || ""),
          city: String(data.city || ""),
          gender: String(data.gender || ""),
          lookingFor: String(data.looking_for || ""),
          height: String(data.height || ""),
          hairColor: String(data.hair_color || ""),
          weight: String(data.weight || ""),
          smoke: String(data.smoke || ""),
          bodyType: String(data.body_type || ""),
          drugs: String(data.drugs || ""),
          maritalStatus: String(data.marital_status || ""),
          drink: String(data.drink || ""),
          children: String(data.children || ""),
          relationType: String(data.relation_type || ""),
          religion: String(data.religion || ""),
          ethnicity: String(data.ethnicity || ""),
          interests: Array.isArray(data.interests) ? data.interests : [],
          vibeMusic: Array.isArray(data.vibe_music) ? data.vibe_music : [],
          vibeMovies: Array.isArray(data.vibe_movies) ? data.vibe_movies : [],
          vibeCodeStyle: Array.isArray(data.vibe_code_style) ? data.vibe_code_style : [],
        });
        if (!settingsSaving && !isGhostModeDirty) {
          setIsGhostMode(Boolean(data.is_ghost_mode));
        }
      } catch {
        if (!isMounted) return;
      }
    };

    loadMyProfile();

    return () => {
      isMounted = false;
    };
  }, [onLogout, settingsSaving, isGhostModeDirty]);

  useEffect(() => {
    let isMounted = true;

    const syncNotifications = async () => {
      if (typeof document !== "undefined" && document.hidden) return;

      try {
        const response = await fetch(`${API_BASE}/accounts/me/notifications/`, {
          method: "GET",
          credentials: "include",
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !isMounted) return;
        const rawNotifications = Array.isArray(data.notifications) ? data.notifications : [];
        const nextNotifications = getInboxNotifications(rawNotifications, pushNotifications);
        setNotifications(nextNotifications);

        const nextIds = new Set(rawNotifications.map((item) => item.id));
        if (!notificationsBootstrappedRef.current) {
          knownNotificationIdsRef.current = nextIds;
          notificationsBootstrappedRef.current = true;
          return;
        }

        if (!pushNotifications) {
          const newIncomingItems = rawNotifications
            .filter((item) => !knownNotificationIdsRef.current.has(item.id))
            .filter(
              (item) =>
                isLikeRelatedNotification(item) ||
                isPremiumRelatedNotification(item) ||
                isProfileReviewNotification(item)
            );
          if (newIncomingItems.length > 0) {
            newIncomingItems
              .slice()
              .reverse()
              .forEach((item) => enqueueIncomingNotification(item));
          }
        }

        const newBreakItems = rawNotifications
          .filter((item) => !knownNotificationIdsRef.current.has(item.id))
          .filter((item) => isMatchBreakRelatedNotification(item));

        if (newBreakItems.length > 0) {
          await loadCandidatesSnapshot();
          await loadIncomingRequests();
          const nextMatchedIds = await fetchMatchedProfileIds();
          if (isMounted && Array.isArray(nextMatchedIds)) {
            setMatchedProfileIds(nextMatchedIds);
          }
        }

        knownNotificationIdsRef.current = nextIds;
      } catch {
        if (!isMounted) return;
      }
    };

    syncNotifications();
    const intervalId = window.setInterval(syncNotifications, NOTIFICATION_SYNC_INTERVAL_MS);

    return () => {
      isMounted = false;
      window.clearInterval(intervalId);
    };
  }, [pushNotifications]);

  useEffect(() => {
    if (!pushNotifications) return;

    clearIncomingNotificationTimers();
    incomingNotificationQueueRef.current = [];
    queuedIncomingNotificationIdsRef.current = new Set();
    isIncomingNotificationAnimatingRef.current = false;
    setIncomingNotification(null);
    setIncomingNotificationPhase("idle");
  }, [pushNotifications]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const audio = new Audio(notificationSound);
    audio.preload = "auto";
    notificationAudioRef.current = audio;

    return () => {
      notificationAudioRef.current = null;
    };
  }, []);

  useEffect(() => {
    return () => {
      clearIncomingNotificationTimers();
      incomingNotificationQueueRef.current = [];
      queuedIncomingNotificationIdsRef.current = new Set();
      isIncomingNotificationAnimatingRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!isSettingsOpen && !isPreferencesOpen) return;

    const handleKeyDown = (event) => {
      if (event.key !== "Escape") return;
      if (isPreferencesOpen) {
        requestClosePreferences();
        return;
      }
      setIsSettingsOpen(false);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isSettingsOpen, isPreferencesOpen, hasPendingPreferenceChanges, preferenceFilters, appliedPreferenceFilters]);

  useEffect(() => {
    if (activeNav !== "Search") {
      setIsSearchDropdownOpen(false);
      setSearchInput("");
      setAppliedSearchQuery("");
      setActiveSearchTag("");
      setCurrentPage(1);
      return;
    }

    const rotationTimer = window.setInterval(() => {
      setSearchPlaceholderIndex((prev) => (prev + 1) % SEARCH_PLACEHOLDER_ROTATION.length);
    }, 3200);

    return () => {
      window.clearInterval(rotationTimer);
    };
  }, [activeNav]);

  useEffect(() => {
    if (activeNav !== "Now Online") return;
    resetPreferencesToDefault();
  }, [activeNav]);

  useEffect(() => {
    if (activeNav === "Matches") return;
    setIsIncomingRequestsOpen(false);
  }, [activeNav]);

  useEffect(() => {
    if (!isSearchDropdownOpen) return;

    const handleOutsideClick = (event) => {
      if (!searchPanelRef.current) return;
      if (!searchPanelRef.current.contains(event.target)) {
        setIsSearchDropdownOpen(false);
      }
    };

    const handleEscapeClose = (event) => {
      if (event.key === "Escape") {
        setIsSearchDropdownOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscapeClose);

    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscapeClose);
    };
  }, [isSearchDropdownOpen]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(FAVOURITES_STORAGE_KEY, JSON.stringify(favouriteProfileIds));
  }, [favouriteProfileIds]);
  
  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(AVAILABLE_FAVOURITES_STORAGE_KEY, JSON.stringify(availableFavouriteProfileIds));
  }, [availableFavouriteProfileIds]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(AVAILABLE_FAVOURITES_STORAGE_KEY, JSON.stringify(availableFavouriteProfileIds));
  }, [availableFavouriteProfileIds]);

  useEffect(() => {
    if (matchedProfileIds.length === 0) return;
    const matchedIdSet = new Set(matchedProfileIds.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0));

    setFavouriteProfileIds((prev) => prev.filter((id) => !matchedIdSet.has(Number(id))));
    setProfiles((prev) =>
      prev.map((item) => {
        const userId = Number(item?.user_id || 0);
        if (!matchedIdSet.has(userId)) return item;
        return { ...item, is_liked: false };
      })
    );
    setSelectedProfile((prev) => {
      if (!prev) return prev;
      const userId = Number(prev?.user_id || 0);
      if (!matchedIdSet.has(userId)) return prev;
      return { ...prev, is_liked: false };
    });
  }, [matchedProfileIds]);

  useEffect(() => {
    const previousNav = previousActiveNavRef.current;
    previousActiveNavRef.current = activeNav;

    const bubbleBurstSections = new Set(["Favourites", "Now Online"]);
    if (!bubbleBurstSections.has(activeNav) || previousNav === activeNav) return;

    const burstTimer = window.setTimeout(() => {
      const headingElement = favouritesHeadingRef.current;
      if (!headingElement) return;

      const width = headingElement.offsetWidth || 0;
      const particleCount = 16;
      const baseSeed = Date.now();
      const bubblePalette = [
        "rgba(10,176,255,0.88)",
        "rgba(255,79,157,0.88)",
        "rgba(255,138,61,0.86)",
        "rgba(185,236,255,0.9)",
      ];

      const nextParticles = Array.from({ length: particleCount }, (_, index) => ({
        id: `${baseSeed}-${index}-${Math.random().toString(36).slice(2, 7)}`,
        x: 14 + Math.random() * Math.max(width * 0.75, 260),
        y: 66 + Math.random() * 12,
        dx: Math.random() * 130 - 65,
        dy: -(35 + Math.random() * 92),
        size: 6 + Math.random() * 10,
        duration: 0.85 + Math.random() * 0.7,
        delay: index * 0.02,
        color: bubblePalette[index % bubblePalette.length],
      }));

      setFavouritesBubbleParticles(nextParticles);
    }, 40);

    return () => {
      window.clearTimeout(burstTimer);
    };
  }, [activeNav]);

  useEffect(() => {
    if (!isProfileMenuOpen) return;

    const handleEscapeClose = (event) => {
      if (event.key === "Escape") {
        setIsProfileMenuOpen(false);
      }
    };

    const handleOutsideClick = (event) => {
      if (!profileMenuRef.current) return;
      if (!profileMenuRef.current.contains(event.target)) {
        setIsProfileMenuOpen(false);
      }
    };

    const handleScrollClose = () => {
      setIsProfileMenuOpen(false);
    };

    document.addEventListener("keydown", handleEscapeClose);
    document.addEventListener("mousedown", handleOutsideClick);
    window.addEventListener("scroll", handleScrollClose, { passive: true });
    window.addEventListener("wheel", handleScrollClose, { passive: true });

    return () => {
      document.removeEventListener("keydown", handleEscapeClose);
      document.removeEventListener("mousedown", handleOutsideClick);
      window.removeEventListener("scroll", handleScrollClose);
      window.removeEventListener("wheel", handleScrollClose);
    };
  }, [isProfileMenuOpen]);

  useEffect(() => {
    if (!isNotificationsOpen) return;

    const handleEscapeClose = (event) => {
      if (event.key === "Escape") {
        setIsNotificationsOpen(false);
      }
    };

    document.addEventListener("keydown", handleEscapeClose);

    return () => {
      document.removeEventListener("keydown", handleEscapeClose);
    };
  }, [isNotificationsOpen]);

  useEffect(() => {
    if (!isStatusPanelOpen) return;

    const handleEscapeClose = (event) => {
      if (event.key === "Escape") {
        setIsStatusPanelOpen(false);
      }
    };

    const handleOutsideClick = (event) => {
      if (!statusPanelRef.current) return;
      if (!statusPanelRef.current.contains(event.target)) {
        setIsStatusPanelOpen(false);
      }
    };

    document.addEventListener("keydown", handleEscapeClose);
    document.addEventListener("mousedown", handleOutsideClick);

    return () => {
      document.removeEventListener("keydown", handleEscapeClose);
      document.removeEventListener("mousedown", handleOutsideClick);
    };
  }, [isStatusPanelOpen]);

  useEffect(() => {
    if (!isIncomingRequestsOpen) return;

    const handleEscapeClose = (event) => {
      if (event.key === "Escape") {
        setIsIncomingRequestsOpen(false);
      }
    };

    document.addEventListener("keydown", handleEscapeClose);

    return () => {
      document.removeEventListener("keydown", handleEscapeClose);
    };
  }, [isIncomingRequestsOpen]);

  useEffect(() => {
    if (!isAdminPanelOpen) return;

    loadAdminDashboardData({ showLoader: true });
  }, [isAdminPanelOpen]);

  useEffect(() => {
    if (!isAdminPanelOpen) return;

    const onEsc = (event) => {
      if (event.key === "Escape") {
        closeAdminPanel();
      }
    };

    document.addEventListener("keydown", onEsc);
    return () => document.removeEventListener("keydown", onEsc);
  }, [isAdminPanelOpen]);

  useEffect(() => {
    if (notificationsPage > totalNotificationPages) {
      setNotificationsPage(totalNotificationPages);
    }
  }, [notificationsPage, totalNotificationPages]);

  useEffect(() => {
    if (incomingRequestsPage > totalIncomingRequestsPages) {
      setIncomingRequestsPage(totalIncomingRequestsPages);
    }
  }, [incomingRequestsPage, totalIncomingRequestsPages]);

  useEffect(() => {
    if (!selectedProfile || pendingDislikeProfile || isReportModalOpen) return;

    const onEsc = (event) => {
      if (event.key === "Escape") {
        setSelectedProfile(null);
      }
    };

    document.addEventListener("keydown", onEsc);
    return () => document.removeEventListener("keydown", onEsc);
  }, [selectedProfile, pendingDislikeProfile, isReportModalOpen]);

  useEffect(() => {
    if (!isReportModalOpen) return;

    const onEsc = (event) => {
      if (event.key === "Escape" && !isReportSubmitting) {
        setIsReportModalOpen(false);
        setReportSubmitError("");
      }
    };

    document.addEventListener("keydown", onEsc);
    return () => document.removeEventListener("keydown", onEsc);
  }, [isReportModalOpen, isReportSubmitting]);

  useEffect(() => {
    if (!selectedProfile) {
      setIsReportModalOpen(false);
      setReportSubmitError("");
      setIsReportSubmitting(false);
    }
  }, [selectedProfile]);

  useEffect(() => {
    if (!pendingDislikeProfile) return;

    const onEsc = (event) => {
      if (event.key === "Escape") {
        setPendingDislikeProfile(null);
      }
    };

    document.addEventListener("keydown", onEsc);
    return () => document.removeEventListener("keydown", onEsc);
  }, [pendingDislikeProfile]);

  useEffect(() => {
    if (activeNav !== "Views") return;
    loadViewedProfiles();
  }, [activeNav]);

  const listProfiles = useMemo(() => {
    const shouldShowMatches = activeNav === "Matches";
    const shouldShowViews = activeNav === "Views";
    const sourceProfiles = shouldShowViews ? viewedProfiles : discoverableProfiles;
    const genderFiltered = shouldShowMatches
      ? sourceProfiles
      : sourceProfiles.filter((profile) => {
          if (genderFilter === "all") return true;
          return normalizeGenderValue(profile.gender) === genderFilter;
        });

    let finalProfiles = shouldShowMatches
      ? genderFiltered
      : shouldShowViews
        ? genderFiltered
        : genderFiltered.filter((profile) => matchesPreferenceFilters(profile, appliedPreferenceFilters));
    const shouldApplySearch = activeNav === "Search";
    const shouldShowFavourites = activeNav === "Favourites";

    if (shouldShowFavourites) {
      const favouriteSet = new Set(availableFavouriteProfileIds.map((item) => Number(item)));
      finalProfiles = finalProfiles.filter((profile) => favouriteSet.has(Number(profile.user_id || 0)));
    }

    if (shouldShowMatches) {
      const matchedSet = new Set(availableMatchedProfileIds.map((item) => Number(item)));
      finalProfiles = finalProfiles.filter((profile) => matchedSet.has(Number(profile.user_id || 0)));
    }

    if (shouldApplySearch && appliedSearchQuery.trim()) {
      const queryTokens = appliedSearchQuery
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean);

      finalProfiles = finalProfiles.filter((profile) => {
        const searchableText = [
          profile.display_name,
          profile.username,
          profile.city,
          profile.religion,
          profile.bio,
          profile.self_description,
          profile.relation_type,
          profile.ethnicity,
          profile.profileMaritalStatus,
          ...(Array.isArray(profile.interests) ? profile.interests : []),
          ...(Array.isArray(profile.vibes?.music) ? profile.vibes.music : []),
          ...(Array.isArray(profile.vibes?.movies) ? profile.vibes.movies : []),
          ...(Array.isArray(profile.vibes?.code_style) ? profile.vibes.code_style : []),
        ]
          .map((item) => String(item || "").toLowerCase())
          .join(" ");

        return queryTokens.every((token) => searchableText.includes(token));
      });
    }

    if (shouldApplySearch && activeSearchTag === "Recently Online") {
      finalProfiles = finalProfiles.filter((profile) => Boolean(profile.is_online));
    }

    if (shouldApplySearch && activeSearchTag === "Nearby") {
      finalProfiles = [...finalProfiles].sort((a, b) => {
        const distanceA = typeof a.distance_km === "number" ? a.distance_km : Number.MAX_SAFE_INTEGER;
        const distanceB = typeof b.distance_km === "number" ? b.distance_km : Number.MAX_SAFE_INTEGER;
        return distanceA - distanceB;
      });
    }

    if (shouldApplySearch && activeSearchTag === "New Members") {
      finalProfiles = finalProfiles.filter((profile) => Boolean(profile.isNewMember));
    }

    return finalProfiles;
  }, [
    viewedProfiles,
    discoverableProfiles,
    genderFilter,
    appliedPreferenceFilters,
    appliedSearchQuery,
    activeSearchTag,
    activeNav,
    availableFavouriteProfileIds,
    availableMatchedProfileIds,
  ]);

  const isListLoading = isListTransitionLoading || (isViewsSectionActive ? viewsLoading : profilesLoading);
  const listError = isViewsSectionActive ? viewsError : profilesError;
  const hasListError = Boolean(listError);
  const retryListLoad = isViewsSectionActive ? loadViewedProfiles : retryProfilesLoad;

  const totalProfilePages = Math.max(1, Math.ceil(listProfiles.length / PROFILES_PER_PAGE));
  const normalizedCurrentPage = Math.min(Math.max(currentPage, 1), totalProfilePages);

  const paginatedProfiles = useMemo(() => {
    const start = (normalizedCurrentPage - 1) * PROFILES_PER_PAGE;
    return listProfiles.slice(start, start + PROFILES_PER_PAGE);
  }, [normalizedCurrentPage, listProfiles]);
  const totalFilteredResults = listProfiles.length;
  const visibleRangeStart = totalFilteredResults === 0 ? 0 : (normalizedCurrentPage - 1) * PROFILES_PER_PAGE + 1;
  const visibleRangeEnd = Math.min(normalizedCurrentPage * PROFILES_PER_PAGE, totalFilteredResults);

  useEffect(() => {
    setCurrentPage(1);
  }, [genderFilter, profiles.length, viewedProfiles.length, appliedSearchQuery, activeSearchTag, activeNav]);

  useEffect(() => {
    if (currentPage !== normalizedCurrentPage) {
      setCurrentPage(normalizedCurrentPage);
    }
  }, [currentPage, normalizedCurrentPage]);

  useEffect(() => {
    return () => {
      if (listLoadingTimerRef.current) {
        window.clearTimeout(listLoadingTimerRef.current);
      }
      if (favouriteToastTimerRef.current) {
        window.clearTimeout(favouriteToastTimerRef.current);
      }
      if (favouritesOpenTimerRef.current) {
        window.clearTimeout(favouritesOpenTimerRef.current);
      }
    };
  }, []);

  const completeProfileSetup = async (payload) => {
    if (!profileSetupAuth?.username || !profileSetupAuth?.password) {
      setProfileSetupError("Please login again and complete profile setup.");
      return;
    }

    setProfileSetupError("");
    setProfileSetupLoading(true);

    try {
      await fetch(`${API_BASE}/accounts/csrf/`, {
        method: "GET",
        credentials: "include",
      });

      const csrfToken = getCookieValue("csrftoken");

      const setupRes = await fetch(`${API_BASE}/accounts/profile/setup/`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(csrfToken ? { "X-CSRFToken": csrfToken } : {}),
        },
        body: JSON.stringify({
          ...payload,
          gender: payload.gender || profileSetupAuth?.prefill?.gender || "other",
          looking_for: payload.looking_for || profileSetupAuth?.prefill?.looking_for || "everyone",
          username: profileSetupAuth.username,
          password: profileSetupAuth.password,
        }),
      });

      const setupData = await setupRes.json().catch(() => ({}));
      if (!setupRes.ok) {
        throw new Error(extractApiErrorMessage(setupData, "Profile setup failed."));
      }

      setProfileSetupError("");
      window.scrollTo({ top: 0, behavior: "auto" });
      onProfileSetupComplete?.();
    } catch (err) {
      setProfileSetupError(err.message || "Unable to complete profile setup.");
    } finally {
      setProfileSetupLoading(false);
    }
  };

  return (
    <main className="min-h-[118vh] bg-matte bg-grain px-4 pb-6 pt-2 text-white sm:min-h-[108vh] sm:px-4 sm:pb-10 sm:pt-4 md:min-h-screen">
      <section className="mx-auto w-full max-w-[1460px] px-1 sm:px-0">
        <AnimatePresence>
          {incomingNotification ? (
            (() => {
              const notificationUiMeta = getIncomingNotificationUiMeta(incomingNotification);
              return (
            <motion.div
              initial={{ opacity: 0, y: -10, x: 0, scale: 0.96 }}
              animate={
                incomingNotificationPhase === "flying"
                  ? { opacity: 0, x: 190, y: -120, scale: 0.35 }
                  : { opacity: 1, y: 0, x: 0, scale: 1 }
              }
              exit={{ opacity: 0, y: -8, scale: 0.95 }}
              transition={
                incomingNotificationPhase === "flying"
                  ? { duration: 0.75, ease: "easeInOut" }
                  : { duration: 0.22, ease: "easeOut" }
              }
              className="pointer-events-none fixed right-2 top-20 z-[150] w-[min(92vw,340px)] rounded-xl border p-3 backdrop-blur-sm md:right-6 md:top-24"
              style={{
                borderColor: notificationUiMeta.borderColor,
                background: notificationUiMeta.background,
                boxShadow: notificationUiMeta.glow,
              }}
            >
              <p className="text-xs font-semibold uppercase tracking-[0.12em]" style={{ color: notificationUiMeta.titleColor }}>
                {notificationUiMeta.title}
              </p>
              <p className="mt-1 text-sm text-white/90">{incomingNotification.message}</p>
            </motion.div>
              );
            })()
          ) : null}
        </AnimatePresence>

        <motion.nav
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, ease: "easeOut" }}
          className="relative z-[90] w-full overflow-visible rounded-3xl border border-white/12 bg-[linear-gradient(180deg,rgba(255,255,255,0.09),rgba(255,255,255,0.045))] shadow-[0_28px_80px_rgba(0,0,0,0.42)] backdrop-blur-2xl"
        >
          <div className="relative flex flex-wrap items-center gap-2 overflow-visible px-3 py-2.5 text-xs text-white sm:px-4 sm:py-3 md:gap-3 md:text-sm">
            {!shouldUseLiteHeader ? (
              <img loading="lazy" decoding="async"
                src={headerImg}
                alt=""
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-0 h-full w-full object-cover object-[50%_28%] opacity-80"
              />
            ) : null}
            <div className="pointer-events-none absolute inset-0 z-0 bg-[linear-gradient(105deg,rgba(3,3,5,0.78),rgba(20,13,34,0.62),rgba(50,18,45,0.48))]" />
            <div className="pointer-events-none absolute inset-y-0 right-0 z-[1] w-72 bg-[radial-gradient(circle_at_center,rgba(216,200,255,0.18),transparent_70%)]" />

            <div className="relative z-[2] order-1 flex items-center">
              <button
                type="button"
                onClick={() => handleNavClick("Now Online")}
                aria-label="Go to Now Online"
                className="rounded-lg transition hover:opacity-95 focus:outline-none focus-visible:outline-none"
              >
                <img loading="lazy" decoding="async"
                  src={navLogo}
                  alt="Hartsy"
                  className="h-12 w-auto max-w-[190px] object-contain drop-shadow-[0_16px_30px_rgba(0,0,0,0.5)] sm:h-14 sm:max-w-[220px] md:h-20 md:max-w-[285px]"
                />
              </button>
            </div>

            <div className="relative z-[2] order-3 w-full overflow-x-auto pb-1 text-[10px] whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:text-[11px] md:hidden">
              <div className="inline-flex min-w-max items-center rounded-full border border-white/15 bg-[linear-gradient(120deg,rgba(6,14,28,0.88),rgba(20,11,33,0.86))] px-2 py-1 text-white/88 shadow-[0_8px_24px_rgba(0,0,0,0.28)]">
                <button
                  type="button"
                  onClick={() => onOpenInfoPage?.("account-verification")}
                  className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 transition hover:bg-white/10 hover:text-white"
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true" className={isEmailVerified ? "text-emerald-300" : "text-[#d8c8ff]"}>
                    <path d="M20 7L9 18l-5-5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <span className={isEmailVerified ? "text-emerald-300" : "text-[#d8c8ff]"}>{isEmailVerified ? "Verified" : "Unverified"}</span>
                </button>

                <span className="px-1 text-white/30" aria-hidden="true">|</span>

                <button
                  type="button"
                  onClick={() => onOpenInfoPage?.("premium-membership")}
                  className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 transition hover:bg-white/10 hover:text-white"
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true" className={isPremiumMember ? "text-[#f5d28a]" : "text-[#d8c8ff]"}>
                    <path d="M12 3l2.9 5.86L21.4 10l-4.7 4.58 1.1 6.42L12 17.92 6.2 21l1.1-6.42L2.6 10l6.5-1.14L12 3z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
                  </svg>
                  <span className={isPremiumMember ? "text-[#f5d28a]" : "text-[#d8c8ff]"}>Premium: {isPremiumMember ? "Yes" : "No"}</span>
                </button>

                <span className="px-1 text-white/30" aria-hidden="true">|</span>

                <button
                  type="button"
                  onClick={() => {
                    if (typeof onOpenBoostPlans === "function") {
                      onOpenBoostPlans();
                      return;
                    }
                    onOpenInfoPage?.("premium-membership");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[#ffd5e8] transition hover:bg-white/10"
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="text-[#ff8cc1]">
                    <path d="M6.5 17.5L17.5 6.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
                    <path d="M9 6h9v9" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M5.5 10.5v8h8" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <span>Boost</span>
                </button>
              </div>
            </div>

            <div ref={profileMenuRef} className="relative z-[2] order-2 ml-auto flex items-center gap-2">
              <div className="flex items-center gap-2 text-white/95">
              <div ref={statusPanelRef} className="relative hidden sm:block">
                <button
                  type="button"
                  aria-label="Open account status"
                  title="Account Status"
                  onClick={() => {
                    setIsStatusPanelOpen((prev) => !prev);
                    setIsNotificationsOpen(false);
                    setIsIncomingRequestsOpen(false);
                    setIsProfileMenuOpen(false);
                  }}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-[#a78bfa]/35 bg-[linear-gradient(145deg,rgba(10,176,255,0.22),rgba(255,79,157,0.18))] p-0.5 shadow-[0_0_14px_rgba(10,176,255,0.24)] transition hover:-translate-y-0.5 hover:border-[#a78bfa]/65"
                >
                  <span className="inline-flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-[#08152b]">
                    <img loading="lazy" decoding="async" src={navLogo} alt="Hartsy" className="h-full w-full scale-[2.2] object-cover object-[50%_38%]" />
                  </span>
                </button>

                <AnimatePresence>
                  {isStatusPanelOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: -8, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -8, scale: 0.96 }}
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      className="absolute right-0 top-[42px] z-[130] w-[min(90vw,280px)] max-h-[70vh] overflow-y-auto rounded-xl border border-[#a78bfa]/35 bg-[#0a1222]/95 p-3 shadow-[0_0_28px_rgba(10,176,255,0.2)] backdrop-blur-xl"
                    >
                      <p className="text-[11px] uppercase tracking-[0.14em] text-white/55">Account Snapshot</p>

                      <div className="mt-2 space-y-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setIsStatusPanelOpen(false);
                            onOpenInfoPage?.("account-verification");
                          }}
                          className="flex w-full items-center justify-between rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-2 text-left transition hover:border-white/20 hover:bg-white/[0.06]"
                        >
                          <span className="inline-flex items-center gap-2 text-sm text-white/90">
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true" className={isEmailVerified ? "text-emerald-300" : "text-[#d8c8ff]"}>
                              <path d="M20 7L9 18l-5-5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                            Verified
                          </span>
                          <span className={isEmailVerified ? "text-emerald-300 text-sm font-semibold" : "text-[#d8c8ff] text-sm font-semibold"}>
                            {isEmailVerified ? "Yes" : "No"}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setIsStatusPanelOpen(false);
                            onOpenInfoPage?.("premium-membership");
                          }}
                          className="flex w-full items-center justify-between rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-2 text-left transition hover:border-white/20 hover:bg-white/[0.06]"
                        >
                          <span className="inline-flex items-center gap-2 text-sm text-white/90">
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true" className={isPremiumMember ? "text-[#f5d28a]" : "text-[#d8c8ff]"}>
                              <path d="M12 3l2.9 5.86L21.4 10l-4.7 4.58 1.1 6.42L12 17.92 6.2 21l1.1-6.42L2.6 10l6.5-1.14L12 3z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
                            </svg>
                            Premium
                          </span>
                          <span className={isPremiumMember ? "text-[#f5d28a] text-sm font-semibold" : "text-[#d8c8ff] text-sm font-semibold"}>
                            {isPremiumMember ? "Yes" : "No"}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setIsStatusPanelOpen(false);
                            if (typeof onOpenBoostPlans === "function") {
                              onOpenBoostPlans();
                              return;
                            }
                            onOpenInfoPage?.("premium-membership");
                          }}
                          className="flex w-full items-center justify-between rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-2 text-left transition hover:border-white/20 hover:bg-white/[0.06]"
                        >
                          <span className="inline-flex items-center gap-2 text-sm text-white/90">
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="text-[#ff8cc1]">
                              <path d="M6.5 17.5L17.5 6.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
                              <path d="M9 6h9v9" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
                              <path d="M5.5 10.5v8h8" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                            Boost
                          </span>
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <div ref={notificationsMenuRef} className="relative">
                <button
                  type="button"
                  aria-label="Notifications"
                  title="Notifications"
                  onClick={toggleNotificationsPanel}
                  className="relative inline-flex h-8 w-8 items-center justify-center rounded-xl border border-white/20 bg-white/5 p-1.5 text-white/80 transition hover:-translate-y-0.5 hover:border-[#a78bfa]/45 hover:text-[#d8c8ff]"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M6 9a6 6 0 1 1 12 0v4.5l1.5 2.5h-15L6 13.5V9Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
                    <path d="M9.5 18a2.5 2.5 0 0 0 5 0" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                  </svg>
                  {unreadNotificationsCount > 0 ? (
                    <span className="absolute -right-1 -top-1 min-w-[16px] rounded-full bg-[#ff4f9d] px-1 text-center text-[10px] font-semibold text-white">
                      {unreadNotificationsCount > 9 ? "9+" : unreadNotificationsCount}
                    </span>
                  ) : null}
                </button>

                {isNotificationsOpen
                  ? createPortal(
                    <div
                      className="fixed inset-0 z-[9999]"
                      onMouseDown={() => setIsNotificationsOpen(false)}
                    >
                    <motion.div
                      ref={notificationsPanelRef}
                      initial={{ opacity: 0, y: -8, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -8, scale: 0.96 }}
                      transition={{ duration: 0.2, ease: "easeOut" }}
                      className="fixed z-[10000] w-[min(90vw,20.5rem)] max-h-[70vh] overflow-y-auto rounded-xl border border-white/15 bg-[#0a1222] p-3 shadow-[0_0_24px_rgba(10,176,255,0.2)]"
                      style={getAnchoredPanelStyle(notificationsMenuRef, 108)}
                      onMouseDown={(event) => event.stopPropagation()}
                    >
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <p className="text-xs uppercase tracking-[0.14em] text-white/60">Notifications</p>
                        <button
                          type="button"
                          onClick={clearNotifications}
                          className="rounded-md border border-white/20 bg-white/5 px-2 py-1 text-[11px] text-white/80 transition hover:border-white/35"
                        >
                          Clear
                        </button>
                      </div>

                      {notificationsLoading ? (
                        <p className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-white/70">Loading...</p>
                      ) : notifications.length === 0 ? (
                        <p className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-white/70">No notifications yet.</p>
                      ) : (
                        <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                          {paginatedNotifications.map((item) => (
                            <div key={item.id} className="rounded-lg border border-white/10 bg-white/[0.03] p-2.5">
                              <p className="max-w-full break-words text-xs leading-relaxed text-white/85">
                                {(() => {
                                  const highlightedParts = getHighlightedNotificationParts(item.message);
                                  if (!highlightedParts) return item.message;

                                  return (
                                    <>
                                      {highlightedParts.prefix}
                                      <span className="font-semibold text-[#ffd56f]">{highlightedParts.name}</span>
                                      {highlightedParts.suffix}
                                    </>
                                  );
                                })()}
                              </p>
                              <div className="mt-2 flex items-center justify-between gap-2">
                                <span className="text-[11px] text-white/50">{item.is_read ? "Read" : "Unread"}</span>
                                <div className="flex items-center gap-1.5">
                                  {findProfileFromNotification(item) ? (
                                    <button
                                      type="button"
                                      onClick={(event) => openProfileFromNotification(event, item)}
                                      className="rounded-md border border-[#ff4f9d]/40 bg-[#ff4f9d]/10 px-2 py-1 text-[11px] text-[#ffd5e8] transition hover:bg-[#ff4f9d]/18"
                                    >
                                      See profile
                                    </button>
                                  ) : null}
                                  {!item.is_read ? (
                                    <button
                                      type="button"
                                      onClick={() => markNotificationAsRead(item.id)}
                                      className="rounded-md border border-[#a78bfa]/35 bg-[#a78bfa]/10 px-2 py-1 text-[11px] text-[#d8c8ff] transition hover:bg-[#a78bfa]/20"
                                    >
                                      Mark as read
                                    </button>
                                  ) : null}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {notifications.length > NOTIFICATIONS_PER_PAGE ? (
                        <div className="mt-2 flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setNotificationsPage((prev) => Math.max(prev - 1, 1))}
                            disabled={notificationsPage === 1}
                            className="rounded border border-white/20 px-1.5 py-0.5 text-[10px] text-white/80 disabled:opacity-40"
                          >
                            Prev
                          </button>
                          {Array.from({ length: totalNotificationPages }, (_, index) => index + 1).map((page) => {
                            const isActive = page === notificationsPage;
                            return (
                              <button
                                key={`noti-page-${page}`}
                                type="button"
                                onClick={() => setNotificationsPage(page)}
                                className="h-5 min-w-5 rounded-full border text-[10px]"
                                style={{
                                  borderColor: isActive ? "rgba(255,215,120,0.65)" : "rgba(255,255,255,0.2)",
                                  color: isActive ? "#ffd56f" : "rgba(255,255,255,0.75)",
                                  background: isActive ? "rgba(255,215,120,0.12)" : "rgba(255,255,255,0.03)",
                                }}
                              >
                                {page}
                              </button>
                            );
                          })}
                          <button
                            type="button"
                            onClick={() => setNotificationsPage((prev) => Math.min(prev + 1, totalNotificationPages))}
                            disabled={notificationsPage === totalNotificationPages}
                            className="rounded border border-white/20 px-1.5 py-0.5 text-[10px] text-white/80 disabled:opacity-40"
                          >
                            Next
                          </button>
                        </div>
                      ) : null}
                    </motion.div>
                    </div>,
                    document.body
                    )
                  : null}
              </div>
              <button
                type="button"
                aria-label="Messages"
                title="Messages"
                onClick={() => onOpenMessages?.()}
                className="relative hidden rounded-xl border border-white/20 bg-white/5 p-1.5 text-white/80 transition hover:-translate-y-0.5 hover:border-[#a78bfa]/45 hover:text-[#d8c8ff] sm:inline-flex"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M5 6.5h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H9l-4 3v-3.1a2 2 0 0 1-2-1.9v-7a2 2 0 0 1 2-2Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
                  <path d="M8 11h8M8 14h5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
                {unreadMessagesCount > 0 ? (
                  <span className="absolute -right-1 -top-1 min-w-[16px] rounded-full bg-[#ff4f9d] px-1 text-center text-[10px] font-semibold text-white">
                    {unreadMessagesCount > 9 ? "9+" : unreadMessagesCount}
                  </span>
                ) : null}
              </button>
              <button
                type="button"
                aria-label="Favorites"
                title="Favorites"
                onClick={openFavouritesWithAnimation}
                className="relative inline-flex h-8 w-8 items-center justify-center rounded-xl border bg-white/5 p-1.5 transition hover:-translate-y-0.5"
                style={{
                  borderColor: isFavouritesSectionActive ? "rgba(255,79,157,0.6)" : "rgba(255,255,255,0.2)",
                  color: isFavouritesSectionActive ? "#ff9ac8" : "rgba(255,255,255,0.8)",
                  background: isFavouritesSectionActive ? "rgba(255,79,157,0.14)" : "rgba(255,255,255,0.05)",
                }}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M12 20s-6.5-4.25-8.5-7.25A5 5 0 0 1 12 6a5 5 0 0 1 8.5 6.75C18.5 15.75 12 20 12 20Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
                </svg>
                {isFavouritesOpening ? (
                  <span className="pointer-events-none absolute inset-0 rounded-xl border border-[#ff9ac8]/60 animate-pulse" />
                ) : null}
                {availableFavouriteProfileIds.length > 0 ? (
                  <span className="absolute -right-1 -top-1 min-w-[16px] rounded-full bg-[#ff4f9d] px-1 text-center text-[10px] font-semibold leading-4 text-white">
                    {availableFavouriteProfileIds.length > 9 ? "9+" : availableFavouriteProfileIds.length}
                  </span>
                ) : null}
              </button>
              <button
                type="button"
                aria-label="Settings"
                title="Settings"
                onClick={openSettings}
                className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-white/20 bg-white/5 p-1.5 text-white/80 transition hover:-translate-y-0.5 hover:border-[#a78bfa]/45 hover:text-[#d8c8ff]"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M12 8.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7Z" stroke="currentColor" strokeWidth="1.7" />
                  <path d="m19.4 15.5 1.1 1.9-2 3.4-2.1-.6a8.6 8.6 0 0 1-1.7 1l-.4 2.2H9.7l-.4-2.2a8.6 8.6 0 0 1-1.7-1l-2.1.6-2-3.4 1.1-1.9a8.9 8.9 0 0 1 0-2.1L3.5 11.5l2-3.4 2.1.6a8.6 8.6 0 0 1 1.7-1l.4-2.2h4.6l.4 2.2a8.6 8.6 0 0 1 1.7 1l2.1-.6 2 3.4-1.1 1.9c.1.7.1 1.4 0 2.1Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
                </svg>
              </button>
              <button
                ref={profileAvatarButtonRef}
                type="button"
                onClick={openProfileMenu}
                className="ml-1 hidden h-8 w-8 items-center justify-center rounded-full border border-[#a78bfa]/40 bg-[#a78bfa]/15 text-xs font-semibold text-[#d8c8ff] shadow-[0_0_15px_rgba(10,176,255,0.25)] md:flex"
                title="Open profile menu"
              >
                <img loading="lazy" decoding="async"
                  src={userAvatarSrc}
                  alt="Profile"
                  onError={(event) => {
                    event.currentTarget.onerror = null;
                    event.currentTarget.src = DEFAULT_PROFILE_PFP;
                  }}
                  className="h-full w-full rounded-full object-cover"
                />
              </button>
              </div>

              <div className="inline-flex md:hidden">
                <button
                  type="button"
                  onClick={openProfileMenu}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-[#a78bfa]/40 bg-[#a78bfa]/15 text-xs font-semibold text-[#d8c8ff] shadow-[0_0_15px_rgba(10,176,255,0.25)]"
                  title="Open profile menu"
                  aria-label="Open profile menu"
                >
                  <img loading="lazy" decoding="async"
                    src={userAvatarSrc}
                    alt="Profile"
                    onError={(event) => {
                      event.currentTarget.onerror = null;
                      event.currentTarget.src = DEFAULT_PROFILE_PFP;
                    }}
                    className="h-full w-full rounded-full object-cover"
                  />
                </button>
              </div>

              <AnimatePresence>
                {isProfileMenuOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -8, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -8, scale: 0.96 }}
                    transition={{ duration: 0.2, ease: "easeOut" }}
                    className="absolute right-0 top-[44px] z-[130] w-[min(92vw,16rem)] rounded-xl border border-white/15 bg-[#0a1222]/95 p-3 shadow-[0_0_22px_rgba(10,176,255,0.2)] md:right-3 md:top-[56px] md:w-64"
                  >
                    <p className="text-[11px] uppercase tracking-[0.14em] text-white/50">Signed In As</p>
                    <p className="mt-1 max-w-full break-all text-sm font-semibold text-white [overflow-wrap:anywhere]">
                      {resolvedUsername ? `@${resolvedUsername}` : "@user"}
                    </p>
                    {isCurrentUserAdmin ? (
                      <span className="mt-1 inline-flex rounded-full border border-[#34d399]/65 bg-[#34d399]/16 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#6ee7b7]">
                        Admin
                      </span>
                    ) : null}
                    <p className="mt-0.5 max-w-full break-all text-xs text-white/70 [overflow-wrap:anywhere]">
                      {resolvedEmail || "No email found"}
                    </p>

                    {isCurrentUserAdmin ? (
                      <button
                        type="button"
                        onClick={openAdminPanel}
                        className="mt-3 w-full rounded-lg border border-[#34d399]/45 bg-[#34d399]/14 px-3 py-2 text-sm font-semibold text-[#bdf7df] transition hover:bg-[#34d399]/24"
                      >
                        Admin Panel
                      </button>
                    ) : null}

                    <button
                      type="button"
                      onClick={openOwnProfilePreview}
                      className="mt-2 w-full rounded-lg border border-white/20 bg-white/[0.04] px-3 py-2 text-sm font-semibold text-white/85 transition hover:border-[#a78bfa]/45 hover:text-[#bfe9ff]"
                    >
                      My Profile
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        onOpenSubscriptions?.();
                      }}
                      className="mt-2 w-full rounded-lg border border-[#f5d28a]/45 bg-[#f5d28a]/12 px-3 py-2 text-sm font-semibold text-[#ffe8b6] transition hover:bg-[#f5d28a]/22"
                    >
                      My Subscriptions
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        onOpenContactUs?.();
                      }}
                      className="mt-2 w-full rounded-lg border border-[#a78bfa]/40 bg-[#a78bfa]/12 px-3 py-2 text-sm font-semibold text-[#d2f1ff] transition hover:bg-[#a78bfa]/22"
                    >
                      Contact Us
                    </button>

                    <button
                      type="button"
                      onClick={openLogoutConfirm}
                      className="mt-2 w-full rounded-lg border border-[#ff4f9d]/40 bg-[#ff4f9d]/12 px-3 py-2 text-sm font-semibold text-[#ffd5e8] transition hover:bg-[#ff4f9d]/22"
                    >
                      Logout
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto border-t border-white/10 bg-black/35 px-2 py-2.5 text-white whitespace-nowrap backdrop-blur-xl [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:px-3">
            {navItems.map((item) => {
              const isActive = activeNav === item;
              const isMatchesTab = item === "Matches";
              const isMessagesTab = item === "Messages";
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => handleNavClick(item)}
                  className="font-body relative shrink-0 rounded-xl px-3 py-2 text-sm font-semibold transition duration-200 hover:text-white sm:px-4 sm:text-base md:px-6 md:text-lg"
                  style={{ color: isActive ? "#ffffff" : "rgba(255,255,255,0.78)" }}
                >
                  {isActive && (
                    <motion.span
                      layoutId="active-dashboard-tab"
                      className="absolute inset-0 -z-10 rounded-xl border border-[#d8c8ff]/42 bg-gradient-to-r from-[#a78bfa]/28 to-[#ff6fae]/18 shadow-[0_0_22px_rgba(167,139,250,0.24)]"
                      transition={{ type: "spring", stiffness: 380, damping: 32 }}
                    />
                  )}
                  {isActive && (
                    <motion.span
                      layoutId="active-dashboard-tab-line"
                      className="absolute bottom-0 left-3 right-3 h-[2px] rounded-full bg-[#d8c8ff] shadow-[0_0_10px_rgba(216,200,255,0.85)]"
                      transition={{ type: "spring", stiffness: 420, damping: 36 }}
                    />
                  )}
                  {item === "Now Online" ? "Hartsy Members" : item}
                  {isMatchesTab && incomingRequestsCount > 0 ? (
                    <span className="absolute -right-1 -top-1 min-w-[16px] rounded-full bg-[#ff4f9d] px-1 text-center text-[10px] font-semibold leading-4 text-white">
                      {incomingRequestsCount > 9 ? "9+" : incomingRequestsCount}
                    </span>
                  ) : null}
                  {isMessagesTab && unreadMessagesCount > 0 ? (
                    <span className="absolute -right-1 -top-1 min-w-[16px] rounded-full bg-[#ff4f9d] px-1 text-center text-[10px] font-semibold leading-4 text-white">
                      {unreadMessagesCount > 9 ? "9+" : unreadMessagesCount}
                    </span>
                  ) : null}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => onOpenInfoPage?.("premium-membership")}
              className="font-body shrink-0 rounded-xl border px-3 py-2 text-sm font-semibold transition duration-200 hover:brightness-110 sm:px-4 sm:text-base md:px-5 md:text-lg"
              style={{
                borderColor: "rgba(201,162,77,0.62)",
                color: "#f5d28a",
                background: "linear-gradient(140deg, rgba(10,10,10,0.95), rgba(46,33,16,0.95))",
                boxShadow: "0 0 16px rgba(201,162,77,0.24)",
              }}
              title="Hartsy Premium"
            >
              Hartsy Premium
            </button>

            <div className="ml-auto" />
          </div>
        </motion.nav>

        <div className="mt-6 grid gap-5 lg:mt-7 lg:grid-cols-[200px_minmax(760px,980px)_200px] lg:gap-6 xl:gap-8">
          <aside className="hidden lg:flex lg:justify-center">
            <ConversionSidebar
              onBoostNow={() => {
                if (typeof onOpenBoostPlans === "function") {
                  onOpenBoostPlans();
                  return;
                }
                onOpenInfoPage?.("premium-membership");
              }}
              onUpgradeNow={() => onOpenInfoPage?.("premium-membership")}
              onUnlockViews={() => onOpenInfoPage?.("premium-membership")}
            />
          </aside>

          <div className="flex w-full max-w-[980px] flex-col items-center gap-7 sm:gap-10">

            <motion.header
              ref={favouritesHeadingRef}
              variants={SCROLL_REVEAL_VARIANTS}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, amount: 0.12 }}
              className="relative z-30 w-full overflow-visible text-left"
            >
              <AnimatePresence>
                {favouritesBubbleParticles.map((bubble) => (
                  <motion.span
                    key={bubble.id}
                    className="pointer-events-none absolute z-[5] rounded-full"
                    style={{
                      left: bubble.x,
                      top: bubble.y,
                      width: bubble.size,
                      height: bubble.size,
                      background: bubble.color,
                      boxShadow: `0 0 14px ${bubble.color}`,
                    }}
                    initial={{ opacity: 0, x: 0, y: 0, scale: 0.15 }}
                    animate={{
                      opacity: [0, 0.95, 0],
                      x: bubble.dx,
                      y: bubble.dy,
                      scale: [0.15, 1, 0.42],
                    }}
                    transition={{ duration: bubble.duration, delay: bubble.delay, ease: "easeOut" }}
                    onAnimationComplete={() => {
                      setFavouritesBubbleParticles((prev) => prev.filter((item) => item.id !== bubble.id));
                    }}
                  />
                ))}
              </AnimatePresence>
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={`${activeNav}-${isFavouritesSectionActive ? "fav" : "normal"}-${isMatchesSectionActive ? "matches" : "feed"}`}
                  initial={{ opacity: 0, y: 12, filter: "blur(2.5px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  exit={{ opacity: 0, y: -8, filter: "blur(2px)" }}
                  transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
                >
                  <p className="font-display text-4xl tracking-normal text-white drop-shadow-[0_18px_46px_rgba(0,0,0,0.36)] sm:text-5xl md:text-6xl">
                    {isFavouritesSectionActive
                      ? "Your favourite profiles"
                      : isMatchesSectionActive
                        ? "My Matches"
                        : activeNav === "Views"
                          ? "Who viewed your profile"
                        : activeNav === "Search"
                          ? "Find Your Perfect Match"
                          : "Members online now"}
                  </p>
                        <p className="font-body mt-2 text-[13px] font-medium text-white/75">{activeNav} section</p>
                </motion.div>
              </AnimatePresence>
              <AnimatePresence mode="wait" initial={false}>
                {activeNav === "Search" ? (
                  <motion.div
                    key="search-toolbar"
                    ref={searchPanelRef}
                    className="relative z-40 mt-3 w-full"
                    initial={{ opacity: 0, y: 18, scale: 0.985, filter: "blur(2px)" }}
                    animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
                    exit={{ opacity: 0, y: -8, scale: 0.99, filter: "blur(1px)" }}
                    transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <motion.div
                      className="flex flex-col gap-2 rounded-2xl border border-white/15 bg-transparent p-2.5 shadow-[0_0_24px_rgba(10,176,255,0.12)] sm:flex-row sm:items-center"
                      initial="hidden"
                      animate="visible"
                      variants={{
                        hidden: { opacity: 0.9 },
                        visible: { opacity: 1, transition: { staggerChildren: 0.08, delayChildren: 0.06 } },
                      }}
                    >
                      <motion.div
                        className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-white/15 bg-transparent px-3 py-2"
                        variants={{ hidden: { opacity: 0, x: -14 }, visible: { opacity: 1, x: 0 } }}
                      >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0 text-white/65">
                          <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="1.8" />
                          <path d="m20 20-3.2-3.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                        </svg>
                        <input
                          type="text"
                          value={searchInput}
                          onFocus={() => setIsSearchDropdownOpen(true)}
                          onChange={(event) => {
                            setSearchInput(event.target.value);
                            setActiveSearchTag("");
                          }}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              applyUniversalSearch(searchInput);
                            }
                          }}
                          placeholder={searchPlaceholder}
                          className="hartsy-search-input w-full bg-transparent text-sm text-white outline-none placeholder:text-white/45"
                        />
                      </motion.div>

                      <motion.div
                        className="flex items-center gap-2"
                        variants={{ hidden: { opacity: 0, x: 14 }, visible: { opacity: 1, x: 0 } }}
                      >
                        <button
                          type="button"
                          onClick={() => applyUniversalSearch(searchInput)}
                          className="h-[42px] shrink-0 rounded-xl border border-[#ff8c8c]/45 bg-gradient-to-r from-[#ff4f9d] to-[#ff8a3d] px-4 text-sm font-semibold text-white shadow-[0_0_18px_rgba(255,79,157,0.35)] transition hover:brightness-110"
                        >
                          Find Match
                        </button>
                      </motion.div>
                    </motion.div>

                    <AnimatePresence>
                      {isSearchDropdownOpen && (
                        <motion.div
                          initial={{ opacity: 0, y: -8, scale: 0.98 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: -8, scale: 0.98 }}
                          transition={{ duration: 0.2, ease: "easeOut" }}
                          className="absolute left-0 right-0 top-[calc(100%+10px)] z-[70] rounded-2xl border border-white/25 bg-[#0b162b]/95 p-3 backdrop-blur-2xl shadow-[0_8px_36px_rgba(6,13,25,0.75),0_0_30px_rgba(10,176,255,0.2)]"
                        >
                          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/60">Quick Select</p>
                          <div className="mt-2 flex flex-wrap gap-2">
                            {SEARCH_TRENDING_TAGS.map((tag) => {
                              const isActiveTag = activeSearchTag === tag;
                              return (
                                <button
                                  key={tag}
                                  type="button"
                                  onClick={() => applySearchTag(tag)}
                                  className="rounded-full border px-3 py-1 text-xs font-semibold transition"
                                  style={{
                                    borderColor: isActiveTag ? "rgba(255,79,157,0.6)" : "rgba(255,255,255,0.25)",
                                    color: isActiveTag ? "#ffd5e8" : "rgba(255,255,255,0.85)",
                                    background: isActiveTag
                                      ? "linear-gradient(120deg, rgba(255,79,157,0.3), rgba(255,138,61,0.25))"
                                      : "rgba(9,16,28,0.45)",
                                  }}
                                >
                                  {tag}
                                </button>
                              );
                            })}
                          </div>

                          <div className="mt-3 border-t border-white/15 pt-3">
                            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/60">Recent Searches</p>
                            {recentSearches.length === 0 ? (
                              <p className="mt-2 text-xs text-white/60">No recent searches yet.</p>
                            ) : (
                              <div className="mt-2 flex flex-wrap gap-2">
                                {recentSearches.map((query) => (
                                  <div key={query} className="group relative">
                                    <button
                                      type="button"
                                      onClick={() => applyUniversalSearch(query)}
                                      className="rounded-full border border-white/20 bg-black/30 px-3 py-1 pr-6 text-xs text-white/80 transition hover:border-[#a78bfa]/45 hover:text-[#cfeeff]"
                                    >
                                      {query}
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={`Delete recent search ${query}`}
                                      title="Delete"
                                      onClick={(event) => {
                                        event.stopPropagation();
                                        removeRecentSearch(query);
                                      }}
                                      className="absolute right-0.5 top-1/2 flex h-6 w-6 -translate-y-1/2 translate-x-1 scale-75 items-center justify-center rounded-full text-xs font-bold text-white/75 opacity-0 transition-all duration-200 ease-out hover:bg-white/20 hover:text-white group-hover:translate-x-0 group-hover:scale-100 group-hover:opacity-100 focus-visible:translate-x-0 focus-visible:scale-100 focus-visible:opacity-100"
                                    >
                                      x
                                    </button>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </motion.div>
                ) : (
                  <motion.div
                    key="default-toolbar"
                    className="mt-3 flex flex-col items-stretch gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.22, ease: "easeOut" }}
                  >
                  {isMatchesSectionActive || activeNav === "Views" ? <div /> : (
                    <div className="flex flex-wrap items-center gap-2 text-sm text-[#d8c8ff]">
                      {[
                        { value: "all", label: "All" },
                        { value: "male", label: "Male" },
                        { value: "female", label: "Female" },
                        { value: "other", label: "Other" },
                      ].map((option) => {
                        const isActive = genderFilter === option.value;
                        return (
                          <button
                            key={option.value}
                            type="button"
                            onClick={() => handleGenderFilterChange(option.value)}
                            className="rounded-full border px-3 py-1 text-sm font-semibold transition"
                            style={{
                              borderColor: isActive ? "rgba(10,176,255,0.7)" : "rgba(255,255,255,0.2)",
                              color: isActive ? "#ffffff" : "#9fdcff",
                              background: isActive
                                ? "linear-gradient(120deg, rgba(10,176,255,0.22), rgba(255,79,157,0.14))"
                                : "rgba(255,255,255,0.02)",
                            }}
                          >
                            {option.label}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="flex w-full flex-wrap items-center justify-center gap-2 sm:w-auto sm:flex-nowrap sm:justify-end">
                    {activeNav === "Matches" ? (
                      <div ref={incomingRequestsMenuRef} className="relative">
                        <button
                          type="button"
                          onClick={toggleIncomingRequestsPanel}
                          className="inline-flex items-center gap-2 rounded-lg border border-[#34d399]/40 bg-[#34d399]/10 px-3 py-1.5 text-sm font-semibold text-[#9bf6d4] transition hover:border-[#34d399]/65 hover:bg-[#34d399]/18"
                        >
                          Incoming Requests
                          {incomingRequestsCount > 0 ? (
                            <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-[#ff4f9d] px-1.5 text-[11px] font-bold text-white">
                              {incomingRequestsCount > 99 ? "99+" : incomingRequestsCount}
                            </span>
                          ) : null}
                        </button>

                        {isIncomingRequestsOpen
                          ? createPortal(
                            <div
                              className="fixed inset-0 z-[9999]"
                              onMouseDown={() => setIsIncomingRequestsOpen(false)}
                            >
                            <motion.div
                              ref={incomingRequestsPanelRef}
                              initial={{ opacity: 0, y: -8, scale: 0.96 }}
                              animate={{ opacity: 1, y: 0, scale: 1 }}
                              exit={{ opacity: 0, y: -8, scale: 0.96 }}
                              transition={{ duration: 0.2, ease: "easeOut" }}
                              className="fixed z-[10000] w-[min(90vw,20.5rem)] max-h-[70vh] overflow-y-auto rounded-xl border border-white/15 bg-[#0a1222] p-3 shadow-[0_0_24px_rgba(10,176,255,0.2)]"
                              style={getAnchoredPanelStyle(incomingRequestsMenuRef, 156)}
                              onMouseDown={(event) => event.stopPropagation()}
                            >
                              <div className="mb-2 flex items-center justify-between gap-2">
                                <p className="text-xs uppercase tracking-[0.14em] text-white/60">Incoming Requests</p>
                                <span className="text-[11px] text-white/55">{incomingRequestsCount} total</span>
                              </div>

                              {incomingRequestsLoading ? (
                                <p className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-white/70">Loading...</p>
                              ) : incomingRequests.length === 0 ? (
                                <p className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-white/70">No incoming requests.</p>
                              ) : (
                                <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                                  {paginatedIncomingRequests.map((item) => {
                                    const senderId = Number(item.user_id || 0);
                                    const isProcessing = incomingRequestActionUserId === senderId;
                                    return (
                                      <div key={`incoming-${senderId}`} className="rounded-lg border border-white/10 bg-white/[0.03] p-2.5">
                                        <p className="max-w-full break-all text-xs text-white/85 [overflow-wrap:anywhere]">{item.message || "New incoming like request."}</p>
                                        <div className="mt-2 flex items-center justify-between gap-2">
                                          <span className="text-[11px] text-white/50">@{item.username}</span>
                                          <button
                                            type="button"
                                            onClick={(event) => handleIncomingRequestSeeProfile(event, item)}
                                            disabled={isProcessing}
                                            className="rounded-md border border-[#34d399]/40 bg-[#34d399]/12 px-2 py-1 text-[11px] font-semibold text-[#9bf6d4] transition hover:bg-[#34d399]/22 disabled:cursor-not-allowed disabled:opacity-55"
                                          >
                                            {isProcessing ? "Opening..." : "See profile"}
                                          </button>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}

                              {incomingRequests.length > INCOMING_REQUESTS_PER_PAGE ? (
                                <div className="mt-2 flex items-center justify-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setIncomingRequestsPage((prev) => Math.max(prev - 1, 1))}
                                    disabled={incomingRequestsPage === 1}
                                    className="rounded border border-white/20 px-1.5 py-0.5 text-[10px] text-white/80 disabled:opacity-40"
                                  >
                                    Prev
                                  </button>
                                  {Array.from({ length: totalIncomingRequestsPages }, (_, index) => index + 1).map((page) => {
                                    const isActive = page === incomingRequestsPage;
                                    return (
                                      <button
                                        key={`incoming-page-${page}`}
                                        type="button"
                                        onClick={() => setIncomingRequestsPage(page)}
                                        className="h-5 min-w-5 rounded-full border text-[10px]"
                                        style={{
                                          borderColor: isActive ? "rgba(255,215,120,0.65)" : "rgba(255,255,255,0.2)",
                                          color: isActive ? "#ffd56f" : "rgba(255,255,255,0.75)",
                                          background: isActive ? "rgba(255,215,120,0.12)" : "rgba(255,255,255,0.03)",
                                        }}
                                      >
                                        {page}
                                      </button>
                                    );
                                  })}
                                  <button
                                    type="button"
                                    onClick={() => setIncomingRequestsPage((prev) => Math.min(prev + 1, totalIncomingRequestsPages))}
                                    disabled={incomingRequestsPage === totalIncomingRequestsPages}
                                    className="rounded border border-white/20 px-1.5 py-0.5 text-[10px] text-white/80 disabled:opacity-40"
                                  >
                                    Next
                                  </button>
                                </div>
                              ) : null}
                            </motion.div>
                            </div>,
                            document.body
                            )
                          : null}
                      </div>
                    ) : null}

                  </div>
                  </motion.div>
                )}
              </AnimatePresence>

            </motion.header>

            <motion.div
              variants={SCROLL_REVEAL_VARIANTS}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, amount: 0.1 }}
              className="mx-auto w-[calc(100%-0.5rem)] space-y-4 overflow-x-hidden rounded-2xl border border-white/10 bg-black/25 px-4 py-4 backdrop-blur-sm sm:w-full sm:p-4"
            >
              {isListLoading && (
                <div className="space-y-2.5">
                  {[0, 1].map((item) => (
                    <div key={`list-skeleton-${item}`} className="flex items-start gap-2 rounded-xl border border-white/10 bg-black/20 p-2.5 animate-pulse">
                      <div className="h-[94px] w-[82px] rounded-lg border border-white/10 bg-white/5 sm:w-[84px]" />
                      <div className="min-w-0 flex-1 space-y-2.5 py-1">
                        <div className="h-4 w-48 rounded bg-white/10" />
                        <div className="h-3 w-56 rounded bg-white/10" />
                        <div className="h-3 w-40 rounded bg-white/10" />
                        <div className="flex gap-2">
                          <div className="h-6 w-16 rounded-full bg-white/10" />
                          <div className="h-6 w-20 rounded-full bg-white/10" />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {!isListLoading && hasListError && (
                <div className="rounded-xl border border-neonRed/35 bg-neonRed/10 px-4 py-3 text-sm text-neonRed">
                  <p>{listError}</p>
                  <button
                    type="button"
                    onClick={retryListLoad}
                    className="mt-3 rounded-lg border border-neonRed/45 bg-neonRed/12 px-3 py-1.5 text-xs font-semibold text-neonRed transition hover:bg-neonRed/20"
                  >
                    Retry now
                  </button>
                </div>
              )}

              {!isListLoading && !hasListError && listProfiles.length === 0 && (
                <p className="rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/80">
                  {isFavouritesSectionActive
                    ? "No favourites yet. Tap the heart on a profile to add it here."
                    : activeNav === "Views"
                      ? "No profile views to show yet."
                    : "No profiles available right now."}
                </p>
              )}

              {!isListLoading && !hasListError && listProfiles.length > 0 && paginatedProfiles.length === 0 && (
                <div className="rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/80">
                  <p>Profiles are available, but this page has no visible items.</p>
                  <button
                    type="button"
                    onClick={() => setCurrentPage(1)}
                    className="mt-2 rounded-lg border border-[#a78bfa]/45 bg-[#a78bfa]/12 px-3 py-1.5 text-xs font-semibold text-[#b7eaff] transition hover:border-[#ff4f9d]/45 hover:bg-[#ff4f9d]/12 hover:text-[#ffe2f1]"
                  >
                    Back to first page
                  </button>
                </div>
              )}

              {!isListLoading && !hasListError && paginatedProfiles.map((profile, index) => (
                <motion.article
                  key={profile.user_id}
                  className={`relative mx-1 min-w-0 rounded-xl border border-white/10 bg-black/20 p-3 transition sm:mx-0 sm:p-2.5 ${
                    ((activeNav === "Views") || (genderFilter !== "all" && activeNav !== "Matches" && activeNav !== "Views")) && !isPremiumMember
                      ? "cursor-not-allowed hover:border-[#f5d28a]/35 hover:bg-black/35"
                      : "cursor-pointer hover:border-[#a78bfa]/35 hover:bg-black/30"
                  }`}
                  variants={SCROLL_REVEAL_CARD_VARIANTS}
                  initial="hidden"
                  animate="visible"
                  transition={{ duration: 0.42, delay: Math.min(index * 0.04, 0.18), ease: [0.22, 1, 0.36, 1] }}
                  onClick={() => {
                    const isViewsLocked = activeNav === "Views" && !isPremiumMember;
                    const isGenderFilteredLocked =
                      genderFilter !== "all" && activeNav !== "Matches" && activeNav !== "Views" && !isPremiumMember;
                    if (isViewsLocked) {
                      setIsViewsPremiumPromptOpen(true);
                      return;
                    }
                    if (isGenderFilteredLocked) {
                      onOpenInfoPage?.("premium-membership");
                      return;
                    }
                    openProfileDetails(profile);
                  }}
                >
                  {(() => {
                    const isLockedViewCard = activeNav === "Views" && !isPremiumMember;
                    const isLockedFilteredCard =
                      genderFilter !== "all" && activeNav !== "Matches" && activeNav !== "Views" && !isPremiumMember;
                    const isLockedCard = isLockedViewCard || isLockedFilteredCard;
                    const isProfileOnline = Boolean(profile.is_online);
                    const isPremiumProfile = Boolean(profile.is_premium_member);
                    const hasActiveBoost = isBoostProfileActive(profile);
                    const boostPlanKey = String(profile?.boost_plan || "").trim().toLowerCase();
                    const profileTags = Array.from(
                      new Set(
                        [
                          ...(Array.isArray(profile.interests) ? profile.interests : []),
                          ...((profile.vibes && Array.isArray(profile.vibes.music)) ? profile.vibes.music : []),
                          ...((profile.vibes && Array.isArray(profile.vibes.movies)) ? profile.vibes.movies : []),
                          ...((profile.vibes && Array.isArray(profile.vibes.code_style)) ? profile.vibes.code_style : []),
                        ]
                          .map((item) => String(item || "").trim().toLowerCase())
                          .filter(Boolean)
                      )
                    )
                      .map(formatTagText)
                      .filter(Boolean)
                      .slice(0, 6);

                    return (
                      <>
                  {isLockedViewCard ? (
                    <span
                      className="absolute right-3 top-3 z-30 inline-flex items-center gap-1 rounded-full border border-[#f5d28a]/65 bg-[#1a1023]/92 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-[#f5d28a]"
                      title="Premium required"
                    >
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                        <rect x="5" y="11" width="14" height="10" rx="2" stroke="currentColor" strokeWidth="1.8" />
                        <path d="M8 11V8a4 4 0 1 1 8 0v3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                      </svg>
                      Locked
                    </span>
                  ) : null}

                  {isLockedFilteredCard ? (
                    <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center p-4">
                      <div className="max-w-md rounded-xl border border-[#f5d28a]/50 bg-[#0b1427]/90 px-4 py-3 text-center shadow-[0_0_26px_rgba(245,210,138,0.2)] backdrop-blur-sm">
                        <p className="text-sm font-semibold text-[#ffe8be]">🔒 Unlock Filtered Profiles</p>
                        <p className="mt-1 text-xs leading-relaxed text-white/80">
                          &quot;You&apos;re trying to view filtered profiles. Upgrade to unlock and see members based on your preference.&quot;
                        </p>
                      </div>
                    </div>
                  ) : null}

                  <div
                    className={`flex items-start gap-2 ${
                      isLockedCard ? "hartsy-locked-profile-content pointer-events-none select-none" : ""
                    }`}
                  >
                  <div className="relative h-[94px] w-[82px] shrink-0 overflow-hidden rounded-lg border border-white/20 sm:w-[84px]">
                    <img loading="lazy" decoding="async"
                      src={buildProfilePhotoGallery(profile)[0]}
                      alt={profile.display_name}
                      onError={(event) => {
                        event.currentTarget.onerror = null;
                        event.currentTarget.src = DEFAULT_PROFILE_PFP;
                      }}
                      className="h-full w-full object-cover object-center"
                    />
                    <span
                      className="absolute left-1.5 top-1.5 h-2.5 w-2.5 rounded-full"
                      style={{
                        background: isProfileOnline ? "#34d399" : "rgba(255,255,255,0.45)",
                        boxShadow: isProfileOnline ? "0 0 10px rgba(52,211,153,0.85)" : "0 0 10px rgba(255,255,255,0.2)",
                      }}
                    />
                  </div>

                  <div className="min-w-0 flex-1 pr-1 sm:pr-0">
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <p className={`font-body min-w-0 break-words text-lg font-semibold leading-tight sm:text-xl ${isPremiumProfile ? "premium-member-name-glow" : "text-white"}`}>
                          {profile.display_name || "Unknown"}
                        </p>
                        {isPremiumProfile ? (
                          <img loading="lazy" decoding="async"
                            src={navLogo}
                            alt="Hartsy Premium"
                            className="h-7 w-7 shrink-0 rounded-full border border-[#f5d28a]/70 bg-[#1a1023] object-cover shadow-[0_0_12px_rgba(245,210,138,0.5)]"
                          />
                        ) : null}
                        {hasActiveBoost ? <BoostBadge planKey={boostPlanKey} className="shrink-0" /> : null}
                      </div>
                      {profile.isNewMember ? (
                        <span
                          className="inline-flex items-center self-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em]"
                          style={{
                            borderColor: "rgba(255,138,61,0.72)",
                            background: "linear-gradient(120deg, rgba(255,79,157,0.28), rgba(255,138,61,0.3))",
                            color: "#ffe6d7",
                          }}
                        >
                          New Member
                        </span>
                      ) : null}
                      {profile.is_email_verified ? (
                        <span
                          className="inline-flex items-center self-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em]"
                          style={{
                            borderColor: "rgba(255,215,120,0.65)",
                            background: "rgba(255,215,120,0.14)",
                            color: "#ffd56f",
                          }}
                        >
                          Verified
                        </span>
                      ) : null}
                      <span
                        className="inline-flex items-center self-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em]"
                        style={{
                          borderColor: isProfileOnline ? "rgba(255,255,255,0.7)" : "rgba(255,255,255,0.35)",
                          background: isProfileOnline ? "rgba(255,255,255,0.85)" : "rgba(255,255,255,0.12)",
                          color: isProfileOnline ? "#047857" : "rgba(255,255,255,0.8)",
                        }}
                      >
                        {isProfileOnline ? "Online" : "Offline"}
                      </span>
                    </div>
                    <div className="mt-1 flex min-w-0 flex-wrap items-center gap-2">
                      <span className="font-body inline-flex items-center rounded-full border border-[#a78bfa]/45 bg-[#a78bfa]/12 px-2.5 py-0.5 text-[13px] font-semibold text-[#d8f3ff] shadow-[0_0_10px_rgba(10,176,255,0.18)]">
                        Age: {profile.age} Yrs
                      </span>
                      <span className="font-body min-w-0 break-all text-[13px] font-medium text-white/85">{profile.city || "Unknown city"}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <p className="font-body text-[13px] font-medium text-white/78">{profile.sign}</p>
                      {availableMatchedProfileIds.includes(Number(profile.user_id || 0)) ? (
                        <span
                          className="rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em]"
                          style={{
                            borderColor: "rgba(255,215,120,0.65)",
                            background: "rgba(10,10,10,0.92)",
                            color: "#ffd56f",
                          }}
                        >
                          Hartsy matched
                        </span>
                      ) : favouriteProfileIds.includes(Number(profile.user_id || 0)) ? (
                        <span className="font-body text-[13px] font-semibold text-[#34d399]">Already liked</span>
                      ) : null}
                    </div>
                    <p className="font-body mt-2 text-[13px] font-medium text-white/85 [overflow-wrap:anywhere]">{profile.bio}</p>
                    <div className="font-body mt-2 flex flex-wrap gap-1.5 text-[13px] font-medium text-white/78">
                      {profileTags.length > 0 ? (
                        profileTags.map((tag) => (
                          <span key={`${profile.user_id}-${tag}`} className="rounded-full border border-white/15 bg-white/5 px-2 py-1">
                            {tag}
                          </span>
                        ))
                      ) : (
                        <span className="rounded-full border border-white/15 bg-white/5 px-2 py-1 text-white/70">No interests yet</span>
                      )}
                    </div>
                  </div>
                  </div>
                  {isLockedCard ? (
                    <div className="hartsy-locked-profile-shield pointer-events-none absolute inset-0 z-20 rounded-xl border border-[#f5d28a]/25" />
                  ) : null}
                      </>
                    );
                  })()}
                </motion.article>
              ))}

              {!profilesLoading && !profilesError && listProfiles.length > PROFILES_PER_PAGE && (
                <div className="mt-3 flex flex-wrap items-center justify-center gap-2 border-t border-white/10 pt-4">
                  <button
                    type="button"
                    onClick={() => handlePageChange(Math.max(normalizedCurrentPage - 1, 1))}
                    disabled={normalizedCurrentPage === 1}
                    className="rounded-lg border border-white/20 bg-white/5 px-3 py-1.5 text-sm font-semibold text-white/85 transition hover:border-[#a78bfa]/45 hover:text-[#d8c8ff] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    Prev
                  </button>

                  {Array.from({ length: totalProfilePages }, (_, index) => index + 1).map((page) => {
                    const isActivePage = page === normalizedCurrentPage;
                    return (
                      <button
                        key={page}
                        type="button"
                        onClick={() => handlePageChange(page)}
                        className="min-w-9 rounded-lg border px-3 py-1.5 text-sm font-semibold transition"
                        style={{
                          borderColor: isActivePage ? "rgba(10,176,255,0.7)" : "rgba(255,255,255,0.2)",
                          color: isActivePage ? "#c6eeff" : "rgba(255,255,255,0.85)",
                          background: isActivePage
                            ? "linear-gradient(120deg, rgba(10,176,255,0.28), rgba(255,79,157,0.22))"
                            : "rgba(255,255,255,0.04)",
                          boxShadow: isActivePage ? "0 0 16px rgba(10,176,255,0.28)" : "none",
                        }}
                      >
                        {page}
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => handlePageChange(Math.min(normalizedCurrentPage + 1, totalProfilePages))}
                    disabled={normalizedCurrentPage === totalProfilePages}
                    className="rounded-lg border border-white/20 bg-white/5 px-3 py-1.5 text-sm font-semibold text-white/85 transition hover:border-[#ff4f9d]/45 hover:text-[#ffd5e8] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    Next
                  </button>
                </div>
              )}

              {!profilesLoading && !isListTransitionLoading && totalFilteredResults > 0 && activeNav !== "Now Online" && (
                <p className="mt-2 border-t border-white/10 pt-3 text-sm text-white/65">
                  {`Showing ${visibleRangeStart}-${visibleRangeEnd} of ${totalFilteredResults} results`}
                </p>
              )}
            </motion.div>

            {typeof document !== "undefined"
              ? createPortal(
                <AnimatePresence>
                  {selectedProfile && (
                    <motion.div
                  className="fixed inset-0 z-[135] flex items-center justify-center overflow-hidden bg-black/70 px-4 py-6 backdrop-blur-sm sm:py-8"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                >
                  <button
                    type="button"
                    className="absolute inset-0"
                    aria-label="Close profile details"
                    onClick={() => setSelectedProfile(null)}
                  />

                  <motion.section
                    initial={{ opacity: 0, y: 28, scale: 0.97, filter: "blur(2px)" }}
                    animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
                    exit={{ opacity: 0, y: 20, scale: 0.98, filter: "blur(1.5px)" }}
                    transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
                    className="hartsy-premium-modal relative z-10 w-full max-w-4xl max-h-[calc(100vh-3rem)] overflow-y-auto overflow-x-hidden rounded-[26px] border border-white/10 bg-[linear-gradient(155deg,rgba(9,14,24,0.96),rgba(12,18,32,0.94))] shadow-[0_24px_80px_rgba(5,10,22,0.65)] md:overflow-hidden"
                  >
                    <div className="pointer-events-none absolute inset-0 opacity-90" aria-hidden="true" />
                    <AnimatePresence>
                      {isProfileWelcomeVisible ? (
                        <motion.div
                          key="profile-welcome"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.28, ease: "easeOut" }}
                          className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-[#050a14]/55 backdrop-blur-[2px]"
                        >
                          <motion.div
                            initial={{ y: 16, opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            exit={{ y: 8, opacity: 0 }}
                            transition={{ duration: 0.32, ease: "easeOut" }}
                            className="flex flex-col items-center gap-3"
                          >
                            <motion.div
                              initial={{ scale: 0.65, rotate: -6 }}
                              animate={{ scale: 1, rotate: 0 }}
                              exit={{ scale: 0.9, rotate: 4 }}
                              transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
                            >
                              <ActiveBoostGemIcon className="hartsy-welcome-gem h-20 w-20" />
                            </motion.div>
                            <div className="rounded-2xl border border-white/12 bg-[linear-gradient(160deg,rgba(10,16,28,0.96),rgba(13,19,34,0.94))] px-6 py-4 text-center shadow-[0_0_24px_rgba(10,176,255,0.18)]">
                              <p className="text-[11px] uppercase tracking-[0.2em] text-[#9fdcff]">Welcome</p>
                              <p className="mt-1 text-2xl font-semibold text-white">
                                {selectedProfile?.display_name || "Member"}
                              </p>
                              <p className="mt-1 text-xs text-white/70">Take a quick look around the profile.</p>
                            </div>
                          </motion.div>
                        </motion.div>
                      ) : null}
                    </AnimatePresence>
                    {(() => {
                      const currentPhotoSrc =
                        selectedProfilePhotoGallerySafe[
                          Math.min(selectedProfilePhotoIndex, selectedProfilePhotoGallerySafe.length - 1)
                        ] || DEFAULT_PROFILE_PFP;

                      const goToNextPhoto = () => {
                        if (selectedProfilePhotoGallerySafe.length <= 1) return;
                        setSelectedProfilePhotoDirection(1);
                        setSelectedProfilePhotoIndex((prev) => (prev + 1) % selectedProfilePhotoGallerySafe.length);
                      };

                      const goToPrevPhoto = () => {
                        if (selectedProfilePhotoGallerySafe.length <= 1) return;
                        setSelectedProfilePhotoDirection(-1);
                        setSelectedProfilePhotoIndex((prev) =>
                          (prev - 1 + selectedProfilePhotoGallerySafe.length) % selectedProfilePhotoGallerySafe.length
                        );
                      };

                      return (
                    <div className="grid gap-0 md:grid-cols-[340px_1fr]">
                      <div className="relative h-[260px] bg-black/35 md:h-full">

                        <img
                          src={currentPhotoSrc}
                          alt={selectedProfile.display_name || "Profile"}
                          onError={() => {
                            if (!currentPhotoSrc || isDefaultProfileAvatar(currentPhotoSrc)) return;
                            setFailedSelectedProfilePhotos((prev) => {
                              if (prev.includes(currentPhotoSrc)) return prev;
                              return [...prev, currentPhotoSrc];
                            });
                          }}
                          className="h-full w-full object-cover object-center"
                        />

                        {selectedProfilePhotoGallerySafe.length > 1 ? (
                          <>
                            <button
                              type="button"
                              onClick={goToPrevPhoto}
                              className="hartsy-photo-arrow absolute left-3 top-1/2 z-[2] -translate-y-1/2 rounded-full border border-white/22 bg-black/45 p-2 text-white/90 transition-colors hover:border-[#a78bfa]/55 hover:bg-black/60 hover:text-[#d1efff]"
                              aria-label="Previous photo"
                              title="Previous photo"
                            >
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                                <path d="m15 5-7 7 7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                              </svg>
                            </button>
                            <button
                              type="button"
                              onClick={goToNextPhoto}
                              className="hartsy-photo-arrow absolute right-3 top-1/2 z-[2] -translate-y-1/2 rounded-full border border-white/22 bg-black/45 p-2 text-white/90 transition-colors hover:border-[#a78bfa]/55 hover:bg-black/60 hover:text-[#d1efff]"
                              aria-label="Next photo"
                              title="Next photo"
                            >
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                                <path d="m9 5 7 7-7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                              </svg>
                            </button>
                            <span className="absolute bottom-3 right-3 rounded-full border border-white/20 bg-black/45 px-2 py-0.5 text-[10px] font-semibold text-white/80">
                              {selectedProfilePhotoIndex + 1}/{selectedProfilePhotoGallerySafe.length}
                            </span>
                          </>
                        ) : null}
                        <span
                          className="absolute left-3 top-3 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em]"
                          style={{
                            borderColor: selectedProfile.is_online ? "rgba(255,255,255,0.55)" : "rgba(255,255,255,0.3)",
                            background: selectedProfile.is_online ? "rgba(255,255,255,0.9)" : "rgba(15,22,35,0.75)",
                            color: selectedProfile.is_online ? "#047857" : "rgba(255,255,255,0.85)",
                          }}
                        >
                          {selectedProfile.is_online ? "Online" : "Offline"}
                        </span>
                      </div>

                      <div className="p-5 sm:p-6 md:max-h-[78vh] md:overflow-y-auto">
                        <div className="flex items-start justify-between gap-4">
                          <div className="min-w-0 flex-1 pr-2">
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              {(() => {
                                const hasSelectedProfileActiveBoost = isBoostProfileActive(selectedProfile);
                                const selectedBoostPlanKey = String(selectedProfile?.boost_plan || "").trim().toLowerCase();
                                return (
                                  <p
                                    className={`font-body max-w-full break-words text-3xl font-semibold leading-tight ${
                                      selectedProfile.is_premium_member ? "premium-member-name-glow" : "text-white"
                                    }`}
                                  >
                                    <span>{selectedProfile.display_name || "Unknown"}</span>
                                    {selectedProfile.is_premium_member ? (
                                      <img loading="lazy" decoding="async"
                                        src={navLogo}
                                        alt="Hartsy Premium"
                                        className="ml-2 inline-block h-8 w-8 rounded-full border border-[#f5d28a]/70 bg-[#1a1023] object-cover align-middle shadow-[0_0_14px_rgba(245,210,138,0.52)]"
                                      />
                                    ) : null}
                                    {hasSelectedProfileActiveBoost ? (
                                      <span className="ml-1 inline-flex align-middle">
                                        <BoostBadge
                                          planKey={selectedBoostPlanKey}
                                          className={getBoostBadgeType(selectedBoostPlanKey) === "elite" ? "h-9 w-9" : "shrink-0"}
                                        />
                                      </span>
                                    ) : null}
                                  </p>
                                );
                              })()}
                              {selectedProfile.is_email_verified ? (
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
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              <span className="font-body inline-flex items-center rounded-full border border-[#a78bfa]/45 bg-[#a78bfa]/12 px-3 py-1 text-[13px] font-semibold text-[#d8f3ff] shadow-[0_0_10px_rgba(10,176,255,0.18)]">
                                {typeof selectedProfile.age === "number" ? `Age: ${selectedProfile.age} Yrs` : "Age: Unknown"}
                              </span>
                              {selectedProfile.isOwnProfilePreview ? (
                                <span className="font-body inline-flex items-center rounded-full border border-[#ff4f9d]/45 bg-[#ff4f9d]/12 px-3 py-1 text-[13px] font-semibold text-[#ffd5e8]">
                                  Preview
                                </span>
                              ) : null}
                            </div>
                            <p className="font-body mt-2 text-[13px] font-medium text-white/78">
                              {selectedProfile.city || "Unknown city"}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            {selectedProfile.isOwnProfilePreview ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedProfile(null);
                                  onOpenInfoPage?.("edit-info");
                                }}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-[#a78bfa]/40 bg-[#a78bfa]/10 px-2.5 py-1.5 text-sm font-semibold text-[#bde8ff] transition hover:border-[#a78bfa]/55 hover:bg-[#a78bfa]/18"
                              >
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                                  <path d="m4 20 4.2-1 9.6-9.6a2 2 0 0 0 0-2.8l-.4-.4a2 2 0 0 0-2.8 0L5 15.8 4 20Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
                                  <path d="m13.5 7.5 3 3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                                </svg>
                                Edit
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => setSelectedProfile(null)}
                              className="shrink-0 rounded-lg border border-white/20 bg-white/5 px-3 py-1.5 text-sm text-white/80 transition hover:text-white"
                            >
                              Close
                            </button>
                          </div>
                        </div>

                        <div className="mt-5 rounded-xl border border-white/10 bg-white/[0.03] p-4">
                          <p className="text-xs uppercase tracking-[0.14em] text-[#d8c8ff]">About</p>
                          <p className="mt-2 break-all text-sm text-white/85 [overflow-wrap:anywhere]">{selectedProfile.self_description || selectedProfile.bio || "No bio added yet."}</p>
                        </div>

                        <div className="mt-4 grid gap-3 sm:grid-cols-2">
                          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                            <p className="text-xs uppercase tracking-[0.14em] text-[#d8c8ff]">Zodiac</p>
                            <p className="mt-1 text-sm text-white/90">{selectedProfile.sign || "-"}</p>
                          </div>
                          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                            <p className="text-xs uppercase tracking-[0.14em] text-[#d8c8ff]">Distance</p>
                            <p className="mt-1 text-sm text-white/90">
                              {typeof selectedProfile.distance_km === "number" ? `${selectedProfile.distance_km} km away` : "Unknown"}
                            </p>
                          </div>
                        </div>

                        <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] p-4">
                          <p className="text-xs uppercase tracking-[0.14em] text-[#d8c8ff]">Profile Details</p>
                          <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                            {[
                              ["Gender", selectedProfile.gender],
                              ["Looking For", selectedProfile.looking_for],
                              ["Height", selectedProfile.profileHeight],
                              ["Weight", selectedProfile.weight],
                              ["Hair", selectedProfile.hair_color],
                              ["Body Type", selectedProfile.body_type],
                              ["Marital Status", selectedProfile.profileMaritalStatus],
                              ["Relation Type", selectedProfile.relation_type],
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
                          <p className="text-xs uppercase tracking-[0.14em] text-[#d8c8ff]">Lifestyle</p>
                          <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                            {[
                              ["Smoke", selectedProfile.smoke],
                              ["Drink", selectedProfile.drink],
                              ["Drugs", selectedProfile.drugs],
                              ["Children", selectedProfile.children],
                              ["Religion", selectedProfile.religion],
                              ["Ethnicity", selectedProfile.ethnicity],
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

                        {!selectedProfile.isOwnProfilePreview ? (
                        <div className="mt-4 flex items-center justify-center gap-3">
                          {matchedProfileIds.includes(Number(selectedProfile?.user_id || 0)) ? (
                            <span className="rounded-full border border-[#34d399]/70 bg-[#145f47]/45 px-2.5 py-1 text-xs font-semibold uppercase tracking-[0.08em] text-[#6ee7b7]">
                              Matched
                            </span>
                          ) : null}
                          <button
                            type="button"
                            aria-label="Like favourite"
                            title="Like Favourite"
                            onClick={(event) => handleToggleFavourite(event, selectedProfile)}
                            className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-full border p-0 text-[#ff8ec1] transition hover:-translate-y-0.5"
                            style={{
                              borderColor: favouriteProfileIds.includes(Number(selectedProfile?.user_id || 0))
                                ? "rgba(255,79,157,0.9)"
                                : "rgba(255,79,157,0.5)",
                              background: favouriteProfileIds.includes(Number(selectedProfile?.user_id || 0))
                                ? "rgba(255,79,157,0.42)"
                                : "rgba(255,79,157,0.12)",
                              boxShadow: favouriteProfileIds.includes(Number(selectedProfile?.user_id || 0))
                                ? "0 0 16px rgba(255,79,157,0.5)"
                                : "none",
                            }}
                          >
                            {matchedProfileIds.includes(Number(selectedProfile?.user_id || 0)) ? (
                              <img loading="lazy" decoding="async"
                                src={navLogo}
                                alt="Hartsy"
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <svg
                                width="18"
                                height="18"
                                viewBox="0 0 24 24"
                                fill={favouriteProfileIds.includes(Number(selectedProfile?.user_id || 0)) ? "currentColor" : "none"}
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
                            onClick={() => openReportModal(selectedProfile)}
                            className="flex h-11 w-11 items-center justify-center rounded-full border border-[#ff6b6b]/55 bg-[#ff6b6b]/12 text-[#ff9f9f] transition hover:-translate-y-0.5 hover:bg-[#ff6b6b]/20"
                          >
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                              <path d="M12 8.5v5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
                              <path d="M12 16.8h.01" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                              <path d="M10.4 3.9a1.8 1.8 0 0 1 3.2 0l7.5 13.6a1.8 1.8 0 0 1-1.6 2.7H4.5a1.8 1.8 0 0 1-1.6-2.7L10.4 3.9Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
                            </svg>
                          </button>
                          {matchedProfileIds.includes(Number(selectedProfile?.user_id || 0)) ? (
                            <button
                              type="button"
                              aria-label="Message"
                              title="Message"
                              onClick={() => {
                                const profileId = Number(selectedProfile?.user_id || 0);
                                if (!profileId) return;
                                setSelectedProfile(null);
                                onOpenMessages?.(null, profileId);
                              }}
                              className="flex h-11 w-11 items-center justify-center rounded-full border border-[#a78bfa]/45 bg-[#a78bfa]/12 text-[#d8c8ff] transition hover:-translate-y-0.5 hover:bg-[#a78bfa]/20"
                            >
                              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                                <path d="M5 6.5h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H9l-4 3v-3.1a2 2 0 0 1-2-1.9v-7a2 2 0 0 1 2-2Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
                                <path d="M8 11h8M8 14h5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                              </svg>
                            </button>
                          ) : null}
                        </div>
                        ) : null}

                      </div>
                    </div>
                      );
                    })()}
                  </motion.section>
                </motion.div>
                  )}
                </AnimatePresence>,
                document.body
              )
              : null}

            {typeof document !== "undefined"
              ? createPortal(
                <AnimatePresence>
                  {isViewsPremiumPromptOpen && !isPremiumMember ? (
                    <motion.div
                      className="fixed inset-0 z-[142] flex items-center justify-center bg-black/70 px-4 py-8 backdrop-blur-sm"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.2, ease: "easeOut" }}
                    >
                      <button
                        type="button"
                        className="absolute inset-0"
                        aria-label="Close premium prompt"
                        onClick={() => setIsViewsPremiumPromptOpen(false)}
                      />

                      <motion.section
                        initial={{ opacity: 0, y: 24, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 16, scale: 0.97 }}
                        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                        className="relative z-10 w-full max-w-md max-h-[calc(100vh-1.5rem)] overflow-y-auto rounded-2xl border border-[#f5d28a]/40 bg-[#0b1427]/95 p-5 shadow-[0_0_36px_rgba(245,210,138,0.22)]"
                      >
                        <div className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[#f5d28a]/55 bg-[#f5d28a]/12 text-[#f5d28a]">
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                            <rect x="5" y="11" width="14" height="10" rx="2" stroke="currentColor" strokeWidth="1.8" />
                            <path d="M8 11V8a4 4 0 1 1 8 0v3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                          </svg>
                        </div>
                        <h3 className="mt-3 text-xl font-semibold text-white">Wanna see who viewed your profile?</h3>
                        <p className="mt-2 text-sm leading-relaxed text-white/75">
                          Try one month plan of Hartsy where you get all exclusive benefits.
                        </p>

                        <div className="mt-5 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setIsViewsPremiumPromptOpen(false);
                              onOpenInfoPage?.("premium-membership");
                            }}
                            className="rounded-lg border border-[#f5d28a]/65 bg-gradient-to-r from-[#f5d28a]/30 to-[#d8a03d]/30 px-4 py-2 text-sm font-semibold text-[#ffe8be] transition hover:brightness-110"
                          >
                            Try 1 month
                          </button>
                          <button
                            type="button"
                            onClick={() => setIsViewsPremiumPromptOpen(false)}
                            className="rounded-lg border border-white/20 bg-white/5 px-4 py-2 text-sm font-semibold text-white/80 transition hover:border-white/35"
                          >
                            Not now
                          </button>
                        </div>
                      </motion.section>
                    </motion.div>
                  ) : null}
                </AnimatePresence>,
                document.body
              )
              : null}

            {typeof document !== "undefined"
              ? createPortal(
                <AnimatePresence>
                  {isDailyLikeLimitPopupOpen ? (
                    <motion.div
                      className="fixed inset-0 z-[143] flex items-center justify-center bg-black/70 px-4 py-8 backdrop-blur-sm"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.2, ease: "easeOut" }}
                    >
                      <button
                        type="button"
                        className="absolute inset-0"
                        aria-label="Close daily like limit popup"
                        onClick={() => setIsDailyLikeLimitPopupOpen(false)}
                      />

                      <motion.section
                        initial={{ opacity: 0, y: 24, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 16, scale: 0.97 }}
                        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                        className="relative z-10 w-full max-w-md max-h-[calc(100vh-1.5rem)] overflow-y-auto rounded-2xl border border-[#ff4f9d]/45 bg-[#120b18]/95 p-5 shadow-[0_0_35px_rgba(255,79,157,0.25)]"
                      >
                        <h3 className="text-xl font-semibold text-white">Wait! Don&apos;t lose this match 💔</h3>
                        <p className="mt-2 text-sm leading-relaxed text-white/80">You&apos;ve reached your daily like limit.</p>
                        <p className="mt-3 text-sm leading-relaxed text-white/80">
                          ✨ Upgrade to Premium to keep liking and increase your chances of matching.
                        </p>
                        <div className="mt-5 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setIsDailyLikeLimitPopupOpen(false);
                              onOpenInfoPage?.("premium-membership");
                            }}
                            className="rounded-lg border border-[#f5d28a]/65 bg-gradient-to-r from-[#f5d28a]/30 to-[#d8a03d]/30 px-4 py-2 text-sm font-semibold text-[#ffe8be] transition hover:brightness-110"
                          >
                            Unlock Premium
                          </button>
                          <button
                            type="button"
                            onClick={() => setIsDailyLikeLimitPopupOpen(false)}
                            className="rounded-lg border border-white/20 bg-white/5 px-4 py-2 text-sm font-semibold text-white/80 transition hover:border-white/35"
                          >
                            Not now
                          </button>
                        </div>
                      </motion.section>
                    </motion.div>
                  ) : null}
                </AnimatePresence>,
                document.body
              )
              : null}

            {typeof document !== "undefined"
              ? createPortal(
                <AnimatePresence>
                  {isReportModalOpen ? (
                    <motion.div
                      className="fixed inset-0 z-[141] flex items-center justify-center bg-black/74 px-4 backdrop-blur-[2px]"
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
                        className="relative z-10 w-full max-w-md max-h-[calc(100vh-1.5rem)] overflow-y-auto rounded-2xl border border-[#ff6b6b]/55 bg-[linear-gradient(145deg,rgba(31,16,20,0.97),rgba(23,13,27,0.98))] p-5 shadow-[0_0_40px_rgba(255,107,107,0.22),0_0_0_1px_rgba(255,255,255,0.05)_inset]"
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
                            className="rounded-lg border border-[#ff6b6b]/50 bg-[#ff6b6b]/18 px-4 py-2 text-sm font-semibold text-[#ffd1d1] transition hover:bg-[#ff6b6b]/28 disabled:opacity-60"
                          >
                            {isReportSubmitting ? "Submitting..." : "Submit Report"}
                          </button>
                        </div>
                      </motion.section>
                    </motion.div>
                  ) : null}
                </AnimatePresence>,
                document.body
              )
              : null}

            {typeof document !== "undefined"
              ? createPortal(
                <AnimatePresence>
                  {isHartsyMatchPopupOpen ? (
                    <motion.div
                      className="fixed inset-0 z-[140] flex items-center justify-center bg-black/72 px-4 backdrop-blur-[2px]"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                    >
                      <button
                        type="button"
                        aria-label="Close match popup"
                        className="absolute inset-0"
                        onClick={() => {
                          setIsHartsyMatchPopupOpen(false);
                          setHartsyMatchName("");
                        }}
                      />

                      <motion.section
                        initial={{ opacity: 0, y: 24, scale: 0.94 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 20, scale: 0.95 }}
                        transition={{ duration: 0.24, ease: "easeOut" }}
                        className="relative z-10 w-full max-w-lg rounded-2xl border border-[#ff7db9]/60 bg-[linear-gradient(145deg,rgba(34,17,39,0.96),rgba(19,12,31,0.98))] p-6 shadow-[0_0_50px_rgba(255,79,157,0.42),0_0_0_1px_rgba(255,255,255,0.06)_inset]"
                      >
                        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#ff9bb0]">New Match</p>
                        <p className="mt-2 font-display text-3xl text-[#ffe3ef] drop-shadow-[0_0_10px_rgba(255,120,175,0.3)]">It&apos;s a Hartsy Match!</p>
                        <p className="mt-2 text-sm text-white/95">
                          {hartsyMatchName ? `You and ${hartsyMatchName} liked each other.` : "You both liked each other."} Start the conversation now.
                        </p>

                        <div className="mt-5 grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setIsHartsyMatchPopupOpen(false);
                              setHartsyMatchName("");
                              onOpenMessages?.();
                            }}
                            className="rounded-lg border border-[#a78bfa]/60 bg-[#a78bfa]/20 px-4 py-2 text-sm font-semibold text-[#d9f3ff] transition hover:bg-[#a78bfa]/30"
                          >
                            Message now
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsHartsyMatchPopupOpen(false);
                              setHartsyMatchName("");
                            }}
                            className="rounded-lg border border-white/20 bg-white/5 px-4 py-2 text-sm font-semibold text-white/85 transition hover:border-white/35"
                          >
                            Not now
                          </button>
                        </div>
                      </motion.section>
                    </motion.div>
                  ) : null}
                </AnimatePresence>,
                document.body
              )
              : null}
          </div>

          <aside className="hidden lg:flex lg:justify-center">
            <ConversionSidebar
              onBoostNow={() => {
                if (typeof onOpenBoostPlans === "function") {
                  onOpenBoostPlans();
                  return;
                }
                onOpenInfoPage?.("premium-membership");
              }}
              onUpgradeNow={() => onOpenInfoPage?.("premium-membership")}
              onUnlockViews={() => onOpenInfoPage?.("premium-membership")}
            />
          </aside>

        </div>
      </section>

      <AnimatePresence>
        {isAdminPanelOpen ? (
          <motion.div
            className="fixed inset-0 z-[128] flex items-center justify-center bg-black/75 px-4 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
          >
            <button
              type="button"
              aria-label="Close admin panel"
              className="absolute inset-0"
              onClick={closeAdminPanel}
            />

            <motion.section
              initial={{ opacity: 0, y: 16, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 14, scale: 0.98 }}
              transition={{ duration: 0.22, ease: "easeOut" }}
              className="relative z-10 flex max-h-[88vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-[#34d399]/35 bg-[linear-gradient(150deg,rgba(8,18,32,0.98),rgba(10,15,28,0.98))] shadow-[0_0_50px_rgba(52,211,153,0.14),0_0_0_1px_rgba(255,255,255,0.06)_inset]"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6ee7b7]">Admin Console</p>
                  <p className="mt-1 font-display text-2xl text-white">Safety & Reports Panel</p>
                  <p className="text-sm text-white/65">Moderation overview for reported users and abuse trends.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => loadAdminDashboardData({ showLoader: true })}
                    disabled={isAdminPanelLoading}
                    className="rounded-lg border border-[#a78bfa]/45 bg-[#a78bfa]/15 px-3 py-1.5 text-sm font-semibold text-[#bfe9ff] transition hover:bg-[#a78bfa]/24 disabled:opacity-60"
                  >
                    {isAdminPanelLoading ? "Refreshing..." : "Refresh"}
                  </button>
                  <button
                    type="button"
                    onClick={() => window.open(`${API_ORIGIN}/admin/`, "_blank", "noopener,noreferrer")}
                    className="rounded-lg border border-[#34d399]/45 bg-[#34d399]/14 px-3 py-1.5 text-sm font-semibold text-[#bdf7df] transition hover:bg-[#34d399]/24"
                  >
                    Open Django Admin
                  </button>
                  <button
                    type="button"
                    onClick={closeAdminPanel}
                    className="rounded-lg border border-white/20 bg-white/5 px-3 py-1.5 text-sm font-semibold text-white/85 transition hover:border-white/35"
                  >
                    Close
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4">
                {adminPanelError ? (
                  <div className="mb-4 rounded-xl border border-[#ff6b6b]/45 bg-[#ff6b6b]/10 px-4 py-3 text-sm text-[#ffd1d1]">
                    {adminPanelError}
                  </div>
                ) : null}

                <div className="grid gap-4 lg:grid-cols-2">
                  <section className="rounded-xl border border-white/12 bg-black/25 p-4">
                    <p className="text-xs uppercase tracking-[0.14em] text-white/60">Moderation Snapshot</p>
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      <div className="rounded-lg border border-[#a78bfa]/35 bg-[#a78bfa]/10 px-3 py-2">
                        <p className="text-[11px] uppercase tracking-[0.12em] text-[#d8c8ff]">Total Reports</p>
                        <p className="mt-1 text-2xl font-semibold text-white">{adminTotalReports.toLocaleString()}</p>
                      </div>
                      <div className="rounded-lg border border-[#ff4f9d]/35 bg-[#ff4f9d]/10 px-3 py-2">
                        <p className="text-[11px] uppercase tracking-[0.12em] text-[#ffb9d6]">Last 24 Hours</p>
                        <p className="mt-1 text-2xl font-semibold text-white">{Number(adminSummary.reports_last_24h || 0).toLocaleString()}</p>
                      </div>
                      <div className="rounded-lg border border-[#ffd56f]/35 bg-[#ffd56f]/10 px-3 py-2">
                        <p className="text-[11px] uppercase tracking-[0.12em] text-[#ffe7aa]">Unique Reporters</p>
                        <p className="mt-1 text-2xl font-semibold text-white">{Number(adminSummary.unique_reporters || 0).toLocaleString()}</p>
                      </div>
                      <div className="rounded-lg border border-[#34d399]/35 bg-[#34d399]/10 px-3 py-2">
                        <p className="text-[11px] uppercase tracking-[0.12em] text-[#bdf7df]">Reported Users</p>
                        <p className="mt-1 text-2xl font-semibold text-white">{Number(adminSummary.unique_reported_users || 0).toLocaleString()}</p>
                      </div>
                    </div>
                    <p className="mt-3 text-xs text-white/60">
                      Top reason: {adminTopReason ? `${adminTopReason.label} (${Number(adminTopReason.count || 0).toLocaleString()})` : "No reports yet"}
                    </p>
                  </section>

                  <section className="rounded-xl border border-white/12 bg-black/25 p-4">
                    <p className="text-xs uppercase tracking-[0.14em] text-white/60">Reason Distribution</p>
                    {adminReasonBreakdown.length === 0 ? (
                      <p className="mt-3 text-sm text-white/70">No reason stats available yet.</p>
                    ) : (
                      <div className="mt-3 space-y-2">
                        {adminReasonBreakdown.map((item, index) => {
                          const count = Number(item?.count || 0);
                          const ratio = adminTotalReports > 0 ? Math.max(2, (count / adminTotalReports) * 100) : 0;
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

                  <section className="rounded-xl border border-white/12 bg-black/25 p-4 lg:col-span-2">
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <p className="text-xs uppercase tracking-[0.14em] text-white/60">Latest User Reports</p>
                      <span className="text-xs text-white/55">{adminReports.length} loaded</span>
                    </div>

                    {isAdminPanelLoading ? (
                      <div className="space-y-2">
                        {[0, 1, 2].map((skeleton) => (
                          <div key={`admin-report-skeleton-${skeleton}`} className="h-12 animate-pulse rounded-lg border border-white/10 bg-white/5" />
                        ))}
                      </div>
                    ) : adminReports.length === 0 ? (
                      <p className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white/70">No reports submitted yet.</p>
                    ) : (
                      <div className="max-h-[340px] space-y-2 overflow-y-auto pr-1">
                        {adminReports.map((reportItem) => {
                          const style = ADMIN_REASON_STYLES[String(reportItem?.reason || "")] || ADMIN_REASON_STYLES.OTHER;
                          const detailText = String(reportItem?.other_text || "").trim();
                          return (
                            <article
                              key={`admin-report-${reportItem.id}`}
                              className="grid gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-white/85 md:grid-cols-[150px_1fr_1fr_auto]"
                            >
                              <span className="text-xs text-white/65">#{reportItem.id} â€¢ {formatDateTimeLabel(reportItem.created_at)}</span>
                              <span className="text-xs text-white/80">Reporter: <span className="font-semibold text-white">@{reportItem.reporter_username || "unknown"}</span></span>
                              <span className="text-xs text-white/80">Target: <span className="font-semibold text-white">@{reportItem.reported_username || "unknown"}</span></span>
                              <span
                                className="inline-flex items-center justify-center rounded-full border px-2 py-0.5 text-[11px] font-semibold"
                                style={style}
                              >
                                {reportItem.reason_label || "Other"}
                              </span>
                              {detailText ? (
                                <p className="md:col-span-4 rounded-md border border-white/10 bg-black/25 px-2.5 py-1.5 text-xs text-white/80">
                                  Details: {detailText}
                                </p>
                              ) : null}
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </section>
                </div>
              </div>
            </motion.section>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {isSettingsOpen && (
        <motion.div
          className="fixed inset-0 z-[120] flex items-start justify-end bg-black/55 p-3 backdrop-blur-sm sm:p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: "easeOut" }}
        >
          <button
            type="button"
            aria-label="Close settings"
            className="h-full flex-1"
            onClick={() => setIsSettingsOpen(false)}
          />

          <motion.aside
            initial={{ x: 420, opacity: 0.6 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 420, opacity: 0.6 }}
            transition={{ duration: 0.25, ease: "easeOut" }}
            className="max-h-[calc(100vh-1.5rem)] w-full max-w-md overflow-y-auto rounded-2xl border border-white/15 bg-gradient-to-b from-[#0f1f38]/95 via-[#10162f]/95 to-[#1c0f30]/95 p-5 shadow-[0_0_40px_rgba(10,176,255,0.2)] sm:max-h-[calc(100vh-2rem)]"
          >
            <div className="mb-5 flex items-center justify-between">
              <div>
                <p className="font-display text-2xl text-white">Profile Settings</p>
                <p className="text-sm text-white/65">Manage profile, privacy and notifications.</p>
              </div>
              <button
                type="button"
                onClick={() => setIsSettingsOpen(false)}
                className="rounded-lg border border-white/20 px-2 py-1 text-sm text-white/80"
              >
                Close
              </button>
            </div>

            <div className="space-y-4">
              <section className="rounded-xl border border-white/12 bg-black/25 p-4">
                <p className="font-semibold text-white">Profile & Photos</p>
                <p className="mt-1 text-sm text-white/65">Edit profile details and upload your best photos.</p>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsSettingsOpen(false);
                      onOpenInfoPage?.("edit-info");
                    }}
                    className="rounded-lg border border-white/20 bg-white/5 px-3 py-1.5 text-sm text-white/85"
                  >
                    Edit Info
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsSettingsOpen(false);
                      onOpenInfoPage?.("upload-pics");
                    }}
                    className="rounded-lg border border-[#a78bfa]/40 bg-[#a78bfa]/10 px-3 py-1.5 text-sm text-[#d8c8ff]"
                  >
                    {hasUploadedProfilePhoto ? "Update Photo" : "Set Profile Photo"}
                  </button>
                </div>
              </section>

              <section className="rounded-xl border border-white/12 bg-black/25 p-4">
                <p className="font-semibold text-white">Privacy & Safety</p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={openBlockList}
                    className="rounded-lg border border-white/20 bg-white/5 px-3 py-1.5 text-sm text-white/80"
                  >
                    Block List
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteAccountError("");
                      setIsDeleteAccountModalOpen(true);
                    }}
                    className="rounded-lg border border-neonRed/40 bg-neonRed/10 px-3 py-1.5 text-sm text-neonRed"
                  >
                    Delete Account
                  </button>
                </div>
              </section>

              <section className="rounded-xl border border-white/12 bg-black/25 p-4">
                <p className="font-semibold text-white">Notifications</p>
                <div className="mt-3 space-y-2 text-sm text-white/80">
                  <label className="flex items-center justify-between rounded-lg border border-white/10 bg-white/5 px-3 py-2">
                    <span>Mail Notifications</span>
                    <input type="checkbox" checked={mailNotifications} onChange={(e) => setMailNotifications(e.target.checked)} />
                  </label>
                  <label className="flex items-center justify-between rounded-lg border border-white/10 bg-white/5 px-3 py-2">
                    <span>Push Notifications</span>
                    <input type="checkbox" checked={pushNotifications} onChange={(e) => setPushNotifications(e.target.checked)} />
                  </label>
                </div>
              </section>

              <div className="sticky bottom-0 z-10 -mx-5 mt-2 border-t border-white/12 bg-[#0d1730]/95 px-5 py-4 backdrop-blur-sm">
                <button
                  type="button"
                  onClick={saveSettings}
                  disabled={settingsSaving}
                  className="w-full rounded-lg border border-[#a78bfa]/45 bg-[#a78bfa]/15 px-4 py-2 text-sm font-semibold text-[#d8c8ff] transition hover:bg-[#a78bfa]/25"
                >
                  {settingsSaving ? "Saving..." : "Save Settings"}
                </button>
                {settingsSaved && (
                  <p className="mt-2 text-center text-xs text-emerald-300">Settings saved successfully.</p>
                )}
                {settingsError && (
                  <p className="mt-2 text-center text-xs text-neonRed">{settingsError}</p>
                )}
              </div>
            </div>
          </motion.aside>
        </motion.div>
      )}
      </AnimatePresence>

      <AnimatePresence>
        {isBlockListOpen && (
          <motion.div
            className="fixed inset-0 z-[132] flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <button
              type="button"
              aria-label="Close blocked users"
              className="absolute inset-0"
              onClick={() => {
                setIsBlockListOpen(false);
                setPendingUnblockUser(null);
                setUnblockError("");
              }}
            />

            <motion.section
              initial={{ opacity: 0, y: 16, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.97 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="relative z-10 w-full max-w-md max-h-[calc(100vh-1.5rem)] overflow-y-auto rounded-2xl border border-[#a78bfa]/30 bg-[#0c1529]/95 p-5 shadow-[0_0_35px_rgba(10,176,255,0.22)]"
            >
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#d8c8ff]">Privacy</p>
              <p className="mt-2 text-xl font-semibold text-white">Blocked Users</p>
              <p className="mt-1 text-sm text-white/70">People you blocked will be listed here.</p>

              <div className="mt-4 max-h-64 space-y-2 overflow-y-auto pr-1">
                {blockedUsersLoading ? (
                  <div className="space-y-2">
                    {[0, 1, 2].map((item) => (
                      <div key={`blocked-user-skeleton-${item}`} className="h-10 animate-pulse rounded-lg border border-white/10 bg-white/5" />
                    ))}
                  </div>
                ) : blockedUsersError ? (
                  <p className="rounded-lg border border-neonRed/45 bg-neonRed/10 px-3 py-2 text-sm text-neonRed">{blockedUsersError}</p>
                ) : blockedUsers.length === 0 ? (
                  <p className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white/75">No blocked users yet.</p>
                ) : (
                  blockedUsers.map((blockedUser) => {
                    const name = String(blockedUser?.display_name || blockedUser?.username || "Hartsy User").trim() || "Hartsy User";
                    const matchId = Number(blockedUser?.match_id || 0);
                    const isActionLoading = unblockLoadingKey === `${blockedUser?.user_id}-${matchId}`;
                    return (
                      <div
                        key={`blocked-user-${blockedUser?.user_id || name}-${matchId}`}
                        className="flex items-center justify-between gap-2 rounded-lg border border-white/12 bg-white/[0.04] px-3 py-2"
                      >
                        <p className="text-sm font-semibold text-white">{name}</p>
                        <button
                          type="button"
                          onClick={() => openUnblockConfirmation(blockedUser)}
                          disabled={isActionLoading || !Number.isInteger(matchId) || matchId <= 0}
                          className="rounded-md border border-[#ffb07a]/45 bg-[#ff8a3d]/12 px-2.5 py-1 text-xs font-semibold text-[#ffd9bc] transition hover:bg-[#ff8a3d]/20 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {isActionLoading ? "Unblocking..." : "Unblock"}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>

              {pendingUnblockUser ? (
                <div className="mt-4 rounded-lg border border-[#ffb07a]/45 bg-[#2a1a10]/70 p-3">
                  <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[#ffd1a8]">Confirmation</p>
                  <p className="mt-1 text-sm text-white/85">
                    Unblock {String(pendingUnblockUser?.display_name || pendingUnblockUser?.username || "this user")}?
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (unblockLoadingKey) return;
                        setPendingUnblockUser(null);
                        setUnblockError("");
                      }}
                      className="rounded-md border border-white/20 bg-white/5 px-3 py-1.5 text-xs font-semibold text-white/85"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={confirmUnblockUser}
                      disabled={Boolean(unblockLoadingKey)}
                      className="rounded-md border border-[#ffb07a]/45 bg-[#ff8a3d]/18 px-3 py-1.5 text-xs font-semibold text-[#ffd9bc] disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {unblockLoadingKey ? "Please wait..." : "Yes, Unblock"}
                    </button>
                  </div>
                </div>
              ) : null}

              {unblockError ? (
                <p className="mt-3 rounded-lg border border-neonRed/45 bg-neonRed/10 px-3 py-2 text-sm text-neonRed">{unblockError}</p>
              ) : null}

              <div className="mt-5">
                <button
                  type="button"
                  onClick={() => {
                    if (unblockLoadingKey) return;
                    setIsBlockListOpen(false);
                    setPendingUnblockUser(null);
                    setUnblockError("");
                  }}
                  className="w-full rounded-lg border border-white/20 bg-white/5 px-4 py-2 text-sm font-semibold text-white/85 transition hover:border-[#9fdcff]/40 hover:text-[#dff6ff]"
                >
                  Close
                </button>
              </div>
            </motion.section>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isDeleteAccountModalOpen && (
          <motion.div
            className="fixed inset-0 z-[133] flex items-center justify-center bg-black/75 px-4 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <button
              type="button"
              aria-label="Close delete account confirmation"
              className="absolute inset-0"
              onClick={() => {
                if (deleteAccountLoading) return;
                setIsDeleteAccountModalOpen(false);
                setDeleteAccountError("");
              }}
            />

            <motion.section
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 18, scale: 0.96 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="relative z-10 w-full max-w-md max-h-[calc(100vh-1.5rem)] overflow-y-auto rounded-2xl border border-[#ff6b7b]/45 bg-[#120b18]/95 p-5 shadow-[0_0_35px_rgba(255,79,157,0.22)]"
            >
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#ff9bb0]">Danger Zone</p>
              <p className="mt-2 text-xl font-semibold text-white">Are you sure you want to delete your Hartsy account ?</p>
              <p className="mt-1 text-sm text-white/70">You will be losing all the benefits and datas!</p>

              {deleteAccountError ? (
                <p className="mt-4 rounded-lg border border-neonRed/45 bg-neonRed/10 px-3 py-2 text-sm text-neonRed">{deleteAccountError}</p>
              ) : null}

              <div className="mt-5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (deleteAccountLoading) return;
                    setIsDeleteAccountModalOpen(false);
                    setDeleteAccountError("");
                  }}
                  className="rounded-lg border border-white/20 bg-white/5 px-4 py-2 text-sm font-semibold text-white/85 transition hover:border-[#9fdcff]/40 hover:text-[#dff6ff]"
                >
                  Take me back
                </button>
                <button
                  type="button"
                  onClick={confirmDeleteAccount}
                  disabled={deleteAccountLoading}
                  className="rounded-lg border border-[#ff4f9d]/45 bg-[#ff4f9d]/18 px-4 py-2 text-sm font-semibold text-[#ffd5e8] transition hover:bg-[#ff4f9d]/28 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {deleteAccountLoading ? "Deleting..." : "Yes, Delete"}
                </button>
              </div>
            </motion.section>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isPreferencesOpen && (
        <motion.div
          className="fixed inset-0 z-[125] flex justify-end bg-black/60 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: "easeOut" }}
        >
          <button
            type="button"
            aria-label="Close preferences"
            className="h-full flex-1"
            onClick={requestClosePreferences}
          />

          <motion.aside
            initial={{ x: 440, opacity: 0.65 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 440, opacity: 0.65 }}
            transition={{ duration: 0.26, ease: "easeOut" }}
            className="h-full w-full max-w-lg overflow-y-auto border-l border-white/15 bg-gradient-to-b from-[#0a1c35]/95 via-[#101831]/95 to-[#1f1034]/95 p-5 shadow-[0_0_40px_rgba(255,79,157,0.2)]"
          >
            <div className="mb-5 flex items-center justify-between">
              <div>
                <p className="font-display text-2xl text-white">Match Preferences</p>
                <p className="text-sm text-white/65">Choose detailed filters for serious matches.</p>
              </div>
              <button
                type="button"
                onClick={requestClosePreferences}
                className="rounded-lg border border-white/20 px-2 py-1 text-sm text-white/80"
              >
                Close
              </button>
            </div>

            <div className="space-y-4 pb-5">
              <section className="rounded-xl border border-white/12 bg-black/25 p-4">
                <p className="font-semibold text-white">Basic Filters</p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <label className="col-span-2 text-sm text-white/80">
                    Age Range: {preferenceFilters.ageMin} - {preferenceFilters.ageMax}
                    <div className="mt-2 rounded-lg border border-white/10 bg-white/5 px-3 py-3">
                      <div className="relative h-8">
                        <div className="absolute left-0 right-0 top-1/2 h-[6px] -translate-y-1/2 rounded-full bg-white/20" />
                        <div
                          className="absolute top-1/2 h-[6px] -translate-y-1/2 rounded-full bg-gradient-to-r from-[#0ab0ff] to-[#ff4f9d]"
                          style={{ left: `${ageMinPercent}%`, width: `${Math.max(ageMaxPercent - ageMinPercent, 0)}%` }}
                        />

                        <input
                          type="range"
                          min={AGE_MIN_LIMIT}
                          max={AGE_MAX_LIMIT}
                          value={ageMinValue}
                          onInput={(e) => handleAgeMinChange(e.currentTarget.value)}
                          className="dual-range-slider dual-range-slider-min"
                        />
                        <input
                          type="range"
                          min={AGE_MIN_LIMIT}
                          max={AGE_MAX_LIMIT}
                          value={ageMaxValue}
                          onInput={(e) => handleAgeMaxChange(e.currentTarget.value)}
                          className="dual-range-slider dual-range-slider-max"
                        />
                      </div>

                      <div className="mt-2 flex items-center justify-between text-xs text-white/60">
                        <span>{AGE_MIN_LIMIT}</span>
                        <span>{AGE_MAX_LIMIT}</span>
                      </div>
                    </div>
                  </label>
                  <label className="text-sm text-white/80">
                    Height Min
                    <select value={preferenceFilters.heightMin} onChange={(e) => handleHeightMinChange(e.target.value)} className="mt-1 w-full rounded-lg border border-white/15 bg-[#0f1c35] px-3 py-2 text-sm text-white">
                      {HEIGHT_OPTIONS.map((height) => (
                        <option key={`min-${height}`} value={height}>{height}</option>
                      ))}
                    </select>
                  </label>
                  <label className="text-sm text-white/80">
                    Height Max
                    <select value={preferenceFilters.heightMax} onChange={(e) => handleHeightMaxChange(e.target.value)} className="mt-1 w-full rounded-lg border border-white/15 bg-[#0f1c35] px-3 py-2 text-sm text-white">
                      {HEIGHT_OPTIONS.map((height) => (
                        <option key={`max-${height}`} value={height}>{height}</option>
                      ))}
                    </select>
                  </label>
                  <label className="col-span-2 text-sm text-white/80">
                    Marital Status
                    <select value={preferenceFilters.maritalStatus} onChange={(e) => updatePreferenceFilter("maritalStatus", e.target.value)} className="mt-1 w-full rounded-lg border border-white/15 bg-[#0f1c35] px-3 py-2 text-sm text-white">
                      <option>Never Married</option>
                      <option>Divorced</option>
                      <option>Widowed</option>
                      <option>Separated</option>
                      <option>Any</option>
                    </select>
                  </label>
                </div>
              </section>

              <section className="rounded-xl border border-white/12 bg-black/25 p-4">
                <p className="font-semibold text-white">Background</p>
                <div className="mt-3 grid grid-cols-1 gap-2">
                  <label className="text-sm text-white/80">
                    Religion
                    <select value={preferenceFilters.religion} onChange={(e) => updatePreferenceFilter("religion", e.target.value)} className="mt-1 w-full rounded-lg border border-white/15 bg-[#0f1c35] px-3 py-2 text-sm text-white">
                      <option>Any</option>
                      <option>Hindu</option>
                      <option>Muslim</option>
                      <option>Sikh</option>
                      <option>Christian</option>
                      <option>Buddhist</option>
                      <option>Other</option>
                      <option>Prefer not to say</option>
                    </select>
                  </label>
                </div>
              </section>

              <section className="rounded-xl border border-white/12 bg-black/25 p-4">
                <p className="font-semibold text-white">Location & Lifestyle</p>
                <div className="mt-3 grid grid-cols-1 gap-2">
                  <label className="text-sm text-white/80">
                    Country
                    <select
                      value={preferenceFilters.country}
                      onChange={(e) => updatePreferenceFilter("country", e.target.value)}
                      className="mt-1 w-full rounded-lg border border-white/15 bg-[#0f1c35] px-3 py-2 text-sm text-white"
                    >
                      {countryOptions.map((country) => (
                        <option key={country} value={country}>{country}</option>
                      ))}
                    </select>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-sm text-white/80">
                      Smoking
                      <select value={preferenceFilters.smoking} onChange={(e) => updatePreferenceFilter("smoking", e.target.value)} className="mt-1 w-full rounded-lg border border-white/15 bg-[#0f1c35] px-3 py-2 text-sm text-white">
                        <option>Any</option>
                        <option>Never</option>
                        <option>Occasionally</option>
                        <option>Regularly</option>
                      </select>
                    </label>
                    <label className="text-sm text-white/80">
                      Drinking
                      <select value={preferenceFilters.drinking} onChange={(e) => updatePreferenceFilter("drinking", e.target.value)} className="mt-1 w-full rounded-lg border border-white/15 bg-[#0f1c35] px-3 py-2 text-sm text-white">
                        <option>Any</option>
                        <option>Never</option>
                        <option>Socially</option>
                        <option>Regularly</option>
                      </select>
                    </label>
                  </div>
                </div>
              </section>

              <div className="sticky bottom-0 z-10 -mx-5 mt-2 border-t border-white/12 bg-[#0d1730]/95 px-5 py-4 backdrop-blur-sm">
                <p className="mb-2 text-center text-xs text-white/70">
                  Found <span className="font-semibold text-[#cfeeff]">{livePreferenceMatchCount.toLocaleString()}</span> matches with these filters.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      resetPreferencesToDefault();
                      setCurrentPage(1);
                      setPreferencesMessage("Preferences reset to default.");
                      setPreferencesSaved(true);
                      window.setTimeout(() => setPreferencesSaved(false), 1600);
                    }}
                    className="w-full rounded-lg border border-white/20 bg-white/5 px-4 py-2 text-sm font-semibold text-white/85 transition hover:border-[#9fdcff]/40 hover:text-[#cfeeff]"
                  >
                    Reset
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerListTransitionLoading(700);
                      setAppliedPreferenceFilters({ ...preferenceFilters });
                      setPreferencesMessage("Preferences applied successfully.");
                      setPreferencesSaved(true);
                      setIsPreferencesDiscardWarningOpen(false);
                      setIsPreferencesOpen(false);
                      setCurrentPage(1);
                      window.setTimeout(() => setPreferencesSaved(false), 1600);
                    }}
                    className="w-full rounded-lg border border-[#ff4f9d]/50 bg-[#ff4f9d]/15 px-4 py-2 text-sm font-semibold text-[#ffd5e8] transition hover:bg-[#ff4f9d]/25"
                  >
                    Apply Preferences
                  </button>
                </div>
                {preferencesSaved && (
                  <p className="mt-2 text-center text-xs text-emerald-300">{preferencesMessage}</p>
                )}
              </div>
            </div>
          </motion.aside>
        </motion.div>
      )}
      </AnimatePresence>

      <AnimatePresence>
        {isPreferencesDiscardWarningOpen && isPreferencesOpen ? (
          <motion.div
            className="fixed inset-0 z-[130] flex items-center justify-center bg-black/72 px-4 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
          >
            <button
              type="button"
              aria-label="Continue editing preferences"
              className="absolute inset-0"
              onClick={() => setIsPreferencesDiscardWarningOpen(false)}
            />

            <motion.section
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 18, scale: 0.96 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="relative z-10 w-full max-w-md max-h-[calc(100vh-1.5rem)] overflow-y-auto rounded-2xl border border-[#ff6b7b]/45 bg-[#120b18]/95 p-5 shadow-[0_0_35px_rgba(255,79,157,0.22)]"
            >
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#ff9bb0]">Unsaved Changes</p>
              <p className="mt-2 text-xl font-semibold text-white">Close without applying changes?</p>
              <p className="mt-1 text-sm text-white/70">Your current preference edits are not saved yet.</p>

              <div className="mt-5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIsPreferencesDiscardWarningOpen(false)}
                  className="rounded-lg border border-white/20 bg-white/5 px-4 py-2 text-sm font-semibold text-white/85 transition hover:border-[#9fdcff]/40 hover:text-[#dff6ff]"
                >
                  Continue Editing
                </button>
                <button
                  type="button"
                  onClick={discardPreferenceChangesAndClose}
                  className="rounded-lg border border-[#ff4f9d]/45 bg-[#ff4f9d]/18 px-4 py-2 text-sm font-semibold text-[#ffd5e8] transition hover:bg-[#ff4f9d]/28"
                >
                  Discard & Close
                </button>
              </div>
            </motion.section>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {flyingHearts.map((heart) => (
          <motion.span
            key={heart.id}
            className="pointer-events-none fixed z-[154] select-none text-[#ff8ec1] drop-shadow-[0_0_10px_rgba(255,79,157,0.55)]"
            style={{ left: heart.startX, top: heart.startY, fontSize: `${heart.size}px` }}
            initial={{ opacity: 0, x: -8, y: 8, scale: 0.8, rotate: 0 }}
            animate={{
              opacity: [0.15, 1, 0],
              x: heart.endX - heart.startX,
              y: heart.endY - heart.startY,
              scale: [0.8, 1.05, 0.35],
              rotate: heart.rotate,
            }}
            transition={{ duration: heart.duration, delay: heart.delay, ease: "easeInOut" }}
            onAnimationComplete={() => {
              setFlyingHearts((prev) => prev.filter((item) => item.id !== heart.id));
            }}
          >
            â¤
          </motion.span>
        ))}
      </AnimatePresence>

      {typeof document !== "undefined"
        ? createPortal(
            <AnimatePresence>
              {isFavouriteToastVisible && (
                <motion.div
                  className="fixed inset-0 z-[155] flex items-center justify-center px-2.5 pointer-events-none sm:px-4"
                  initial={{ opacity: 0, y: 14, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 12, scale: 0.96 }}
                  transition={{ duration: 0.22, ease: "easeOut" }}
                >
                  <div className="w-full max-w-[340px] rounded-xl border border-[#ff4f9d]/45 bg-[#2b0f20]/95 px-3 py-3 text-center shadow-[0_0_28px_rgba(255,79,157,0.35)] backdrop-blur-sm sm:max-w-[420px] sm:px-4">
                    <p className="text-sm font-semibold text-[#ffd5e8] [overflow-wrap:anywhere]">{favouriteToastMessage}</p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>,
            document.body
          )
        : null}

      <AnimatePresence>
        {isLogoutConfirmOpen && (
          <motion.div
            className="fixed inset-0 z-[145] flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <button
              type="button"
              aria-label="Close logout confirmation"
              className="absolute inset-0"
              onClick={() => setIsLogoutConfirmOpen(false)}
            />

            <motion.div
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 18, scale: 0.96 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="relative z-10 w-full max-w-md max-h-[calc(100vh-1.5rem)] overflow-y-auto rounded-2xl border border-[#ff6b7b]/45 bg-[#120b18]/95 p-5 shadow-[0_0_35px_rgba(255,79,157,0.22)]"
            >
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#ff9bb0]">Danger Zone</p>
              <p className="mt-2 text-xl font-semibold text-white">Are you sure you want to logout?</p>
              <p className="mt-1 text-sm text-white/70">You will need to sign in again to continue.</p>

              <div className="mt-5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIsLogoutConfirmOpen(false)}
                  className="rounded-lg border border-white/20 bg-white/5 px-4 py-2 text-sm font-semibold text-white/85 transition hover:border-[#9fdcff]/40 hover:text-[#dff6ff]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={confirmLogout}
                  className="rounded-lg border border-[#ff4f9d]/45 bg-[#ff4f9d]/18 px-4 py-2 text-sm font-semibold text-[#ffd5e8] transition hover:bg-[#ff4f9d]/28"
                >
                  Logout
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {typeof document !== "undefined"
        ? createPortal(
            <AnimatePresence>
              {pendingDislikeProfile ? (
                <motion.div
                  className="fixed inset-0 z-[156] flex items-center justify-center bg-black/72 px-4 backdrop-blur-sm"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.18, ease: "easeOut" }}
                >
                  <button
                    type="button"
                    aria-label="Cancel dislike confirmation"
                    className="absolute inset-0"
                    onClick={() => setPendingDislikeProfile(null)}
                  />

                  <motion.section
                    initial={{ opacity: 0, y: 18, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 18, scale: 0.96 }}
                    transition={{ duration: 0.2, ease: "easeOut" }}
                    className="relative z-10 w-full max-w-md max-h-[calc(100vh-1.5rem)] overflow-y-auto rounded-2xl border border-[#ff6b7b]/45 bg-[#120b18]/95 p-5 shadow-[0_0_35px_rgba(255,79,157,0.22)]"
                  >
                    <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#ff9bb0]">Confirm Dislike</p>
                    <p className="mt-2 text-xl font-semibold text-white">
                      {pendingDislikeProfile.isMatched
                        ? "Are you sure you want to break the Hartsy relationship?"
                        : "Remove from likes?"}
                    </p>
                    <p className="mt-1 text-sm text-white/70">
                      {pendingDislikeProfile.isMatched
                        ? `${pendingDislikeProfile.displayName} will be removed from your matches list.`
                        : `${pendingDislikeProfile.displayName} will be removed from your likes list.`}
                    </p>

                    <div className="mt-5 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setPendingDislikeProfile(null)}
                        className="rounded-lg border border-white/20 bg-white/5 px-4 py-2 text-sm font-semibold text-white/85 transition hover:border-[#9fdcff]/40 hover:text-[#dff6ff]"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={confirmDislikeRemoval}
                        className="rounded-lg border border-[#ff4f9d]/45 bg-[#ff4f9d]/18 px-4 py-2 text-sm font-semibold text-[#ffd5e8] transition hover:bg-[#ff4f9d]/28"
                      >
                        {pendingDislikeProfile.isMatched ? "Yes, break" : "Yes, Remove"}
                      </button>
                    </div>
                  </motion.section>
                </motion.div>
              ) : null}
            </AnimatePresence>,
            document.body
          )
        : null}

      {profileSetupAuth && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center overflow-y-auto bg-[rgba(2,4,12,0.88)] p-4 backdrop-blur-md md:p-8">
          <div className="w-full max-w-2xl">
            <ProfileSetupFlow
              registerUsername={profileSetupAuth.username}
              initialPrefill={profileSetupAuth.prefill || null}
              loading={profileSetupLoading}
              apiBase={API_BASE}
              initialHasPhoto={hasUploadedProfilePhoto}
              onPhotoUploaded={setHasUploadedProfilePhoto}
              onComplete={completeProfileSetup}
            />

            {profileSetupError && (
              <p className="mt-4 rounded-lg border border-neonRed/40 bg-neonRed/10 px-3 py-2 text-sm text-neonRed">{profileSetupError}</p>
            )}
          </div>
        </div>
      )}
    </main>
  );
}

