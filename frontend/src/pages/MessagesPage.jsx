import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import Picker from "@emoji-mart/react";
import emojiData from "@emoji-mart/data";

import navLogo from "../assets/navlogo.png";
import ConversionSidebar from "../components/ConversionSidebar";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api";
const API_ORIGIN = API_BASE.replace(/\/api\/?$/, "");
const DEFAULT_PROFILE_PFP = "/default-avatar.svg";
const FAVOURITES_STORAGE_KEY = "hartsy_favourite_profile_ids";
const AVAILABLE_FAVOURITES_STORAGE_KEY = "hartsy_available_favourite_profile_ids";
const MAX_VOICE_NOTE_SECONDS = 15;
const VOICE_HOLD_START_DELAY_MS = 420;

const normalizeMatchIds = (ids) =>
  Array.from(
    new Set(
      (Array.isArray(ids) ? ids : [])
        .map((item) => Number(item))
        .filter((item) => Number.isInteger(item) && item > 0)
    )
  );

const normalizeFavouriteProfileIds = (ids) =>
  Array.from(
    new Set(
      (Array.isArray(ids) ? ids : [])
        .map((item) => Number(item))
        .filter((item) => Number.isInteger(item) && item > 0)
    )
  );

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

const resolveMediaUrl = (value) => {
  const raw = String(value || "").trim();
  if (!raw) return "";
  if (
    raw.startsWith("http://") ||
    raw.startsWith("https://") ||
    raw.startsWith("data:") ||
    raw.startsWith("blob:")
  ) {
    return raw;
  }
  if (raw.startsWith("/")) {
    return `${API_ORIGIN}${raw}`;
  }
  return `${API_ORIGIN}/${raw}`;
};

const formatMessageTime = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
};

const formatConversationTime = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  const now = new Date();
  const isSameDay =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();

  if (isSameDay) {
    return formatMessageTime(value);
  }

  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
  }).format(date);
};

const isConversationOnline = (conversation) => {
  if (!conversation) return false;
  return Boolean(conversation.other_is_online);
};

const isLikeRelatedNotification = (notification) => /liked your profile/i.test(String(notification?.message || ""));
const isPremiumRelatedNotification = (notification) =>
  /premium|subscription|payment|verification/i.test(String(notification?.message || ""));
const filterInboxNotifications = (notifications) =>
  (Array.isArray(notifications) ? notifications : []).filter((item) => !isLikeRelatedNotification(item));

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

export default function MessagesPage({
  authUser,
  onBack,
  onLogout,
  onOpenBoostPlans,
  onOpenPremium,
  initialMatchId = null,
  initialUserId = null,
}) {
  const [conversations, setConversations] = useState([]);
  const [inboxLoading, setInboxLoading] = useState(true);
  const [inboxError, setInboxError] = useState("");
  const [selectedMatchId, setSelectedMatchId] = useState(initialMatchId ? Number(initialMatchId) : null);
  const [messages, setMessages] = useState([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [messagesError, setMessagesError] = useState("");
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
  const [upgradeModalTargetName, setUpgradeModalTargetName] = useState("");
  const [deleteMessageCandidate, setDeleteMessageCandidate] = useState(null);
  const [conversationConfirm, setConversationConfirm] = useState(null);
  const [blockedConversationIds, setBlockedConversationIds] = useState([]);
  const [userBlockedConversationIds, setUserBlockedConversationIds] = useState([]);
  const [blockedByOtherConversationIds, setBlockedByOtherConversationIds] = useState([]);
  const [showInlinePremiumCta, setShowInlinePremiumCta] = useState(false);
  const [inlinePremiumCtaMatchId, setInlinePremiumCtaMatchId] = useState(null);
  const [lockIntroMatchId, setLockIntroMatchId] = useState(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [voiceRecordingState, setVoiceRecordingState] = useState("idle");
  const [voiceDurationSec, setVoiceDurationSec] = useState(0);
  const [voicePreviewUrl, setVoicePreviewUrl] = useState("");
  const [voiceBlob, setVoiceBlob] = useState(null);
  const [voiceRecordingError, setVoiceRecordingError] = useState("");
  const [isVoiceSending, setIsVoiceSending] = useState(false);
  const [isVoicePreviewPlaying, setIsVoicePreviewPlaying] = useState(false);
  const [voiceDurationOverrides, setVoiceDurationOverrides] = useState({});
  const [isEmojiPickerOpen, setIsEmojiPickerOpen] = useState(false);
  const [isEmojiPickerPinned, setIsEmojiPickerPinned] = useState(false);
  const [isSocketConnected, setIsSocketConnected] = useState(false);
  const [unreadTotal, setUnreadTotal] = useState(0);
  const [notifications, setNotifications] = useState([]);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [isFavouritesMenuOpen, setIsFavouritesMenuOpen] = useState(false);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [floatingNotification, setFloatingNotification] = useState(null);
  const [floatingNotificationPhase, setFloatingNotificationPhase] = useState("idle");
  const [chatsPanelWidth, setChatsPanelWidth] = useState(360);
  const [isDraggingSidebar, setIsDraggingSidebar] = useState(false);
  const [isChatsPanelCompressed, setIsChatsPanelCompressed] = useState(false);
  const responsiveDisabled = false;
  const resolveIsMobileLayout = () => {
    if (typeof window === "undefined") return false;
    return window.innerWidth < 1024;
  };

  const [isMobileChatsDrawerOpen, setIsMobileChatsDrawerOpen] = useState(() => {
    if (initialMatchId || initialUserId) return false;
    return resolveIsMobileLayout();
  });
  const [isMobileLayout, setIsMobileLayout] = useState(() => resolveIsMobileLayout());
  const [isConversationActionsOpen, setIsConversationActionsOpen] = useState(false);
  const [hoveredMessageId, setHoveredMessageId] = useState(null);
  const [openMessageMenuId, setOpenMessageMenuId] = useState(null);
  const [openMessageMenuPosition, setOpenMessageMenuPosition] = useState({ side: "left", top: 0, left: 0 });
  const [editingMessageId, setEditingMessageId] = useState(null);
  const [favouriteProfileIds, setFavouriteProfileIds] = useState(() => {
    if (typeof window === "undefined") return [];
    try {
      const parsed = JSON.parse(window.localStorage.getItem(FAVOURITES_STORAGE_KEY) || "[]");
      return normalizeFavouriteProfileIds(parsed);
    } catch {
      return [];
    }
  });
  const [availableFavouriteProfileIds, setAvailableFavouriteProfileIds] = useState(() => {
    if (typeof window === "undefined") return [];
    try {
      const parsed = JSON.parse(window.localStorage.getItem(AVAILABLE_FAVOURITES_STORAGE_KEY) || "[]");
      return normalizeFavouriteProfileIds(parsed);
    } catch {
      return [];
    }
  });
  const [selfProfile, setSelfProfile] = useState({
    userId: Number(authUser?.id || 0) || null,
    username: String(authUser?.username || "").trim(),
    displayName: String(authUser?.username || "You").trim() || "You",
    avatarUrl: "",
  });

  const chatLayoutRef = useRef(null);
  const socketRef = useRef(null);
  const selectedMatchIdRef = useRef(selectedMatchId);
  const activeConversationRef = useRef(null);
  const messagesScrollContainerRef = useRef(null);
  const messagesEndRef = useRef(null);
  const notificationsMenuRef = useRef(null);
  const profileMenuRef = useRef(null);
  const favouritesMenuRef = useRef(null);
  const conversationActionsMenuRef = useRef(null);
  const premiumCtaRevealTimerRef = useRef(null);
  const inboxAbortRef = useRef(null);
  const messagesAbortRef = useRef(null);
  const notificationsAbortRef = useRef(null);
  const knownNotificationIdsRef = useRef(new Set());
  const notificationsBootstrappedRef = useRef(false);
  const floatingQueueRef = useRef([]);
  const queuedFloatingIdsRef = useRef(new Set());
  const floatingTimersRef = useRef([]);
  const isFloatingNotificationAnimatingRef = useRef(false);
  const messageLongPressTimerRef = useRef(null);
  const shouldAutoScrollToBottomRef = useRef(true);
  const composerTextareaRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const voiceChunksRef = useRef([]);
  const voiceStartedAtRef = useRef(null);
  const voiceDurationTickerRef = useRef(null);
  const voiceForceStopTimerRef = useRef(null);
  const voicePreviewAudioRef = useRef(null);
  const voiceHoldPointerIdRef = useRef(null);
  const shouldAutoSendVoiceRef = useRef(false);
  const pendingVoicePayloadRef = useRef(null);
  const sendVoiceNoteRef = useRef(null);
  const emojiPickerRef = useRef(null);
  const emojiButtonRef = useRef(null);
  const isVoiceHoldActiveRef = useRef(false);
  const voiceHoldStartTimerRef = useRef(null);
  const hasVoiceHoldStartedRef = useRef(false);
  const voiceGlobalReleaseHandlerRef = useRef(null);
  const isVoiceStopRequestedRef = useRef(false);

  const meId = Number(authUser?.id || 0);
  const resolvedUsername = String(selfProfile?.username || authUser?.username || "").trim().toLowerCase();
  const resolvedEmail = String(authUser?.email || "").trim();
  const isCurrentUserAdmin = Boolean(authUser?.is_admin || authUser?.is_staff || authUser?.is_superuser);
  const currentUsername = String(authUser?.username || "")
    .trim()
    .toLowerCase();
  const isChatsRailMode = isChatsPanelCompressed && !isMobileLayout;
  const isNarrowLayout = isMobileLayout;
  const activeConversation = useMemo(
    () => conversations.find((item) => Number(item.match_id) === Number(selectedMatchId)) || null,
    [conversations, selectedMatchId]
  );
  const shouldShowChatPanel = !isNarrowLayout || isChatsPanelCompressed;
  const shouldShowChatsPanel = !isNarrowLayout || !isChatsPanelCompressed;
  const chatsPanelVisibilityClass = isNarrowLayout
    ? shouldShowChatsPanel
      ? "z-10 opacity-100 translate-x-0 pointer-events-auto"
      : "z-0 opacity-0 -translate-x-3 pointer-events-none"
    : "";
  const chatPanelVisibilityClass = isNarrowLayout
    ? shouldShowChatPanel
      ? "z-10 opacity-100 translate-x-0 pointer-events-auto"
      : "z-0 opacity-0 translate-x-3 pointer-events-none"
    : "";

  useEffect(() => {
    if (typeof window === "undefined") return undefined;

    const mediaQuery = window.matchMedia ? window.matchMedia("(max-width: 1023px)") : null;
    const onChange = (event) => {
      if (typeof event?.matches === "boolean") {
        setIsMobileLayout(event.matches);
        return;
      }
      setIsMobileLayout(resolveIsMobileLayout());
    };

    onChange(mediaQuery);
    if (mediaQuery?.addEventListener) {
      mediaQuery.addEventListener("change", onChange);
    } else if (mediaQuery?.addListener) {
      mediaQuery.addListener(onChange);
    } else {
      window.addEventListener("resize", onChange);
    }

    return () => {
      if (mediaQuery?.removeEventListener) {
        mediaQuery.removeEventListener("change", onChange);
      } else if (mediaQuery?.removeListener) {
        mediaQuery.removeListener(onChange);
      } else {
        window.removeEventListener("resize", onChange);
      }
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;

    const setAppHeight = () => {
      document.documentElement.style.setProperty("--app-height", `${window.innerHeight}px`);
    };

    setAppHeight();
    window.addEventListener("resize", setAppHeight);
    window.visualViewport?.addEventListener("resize", setAppHeight);

    return () => {
      window.removeEventListener("resize", setAppHeight);
      window.visualViewport?.removeEventListener("resize", setAppHeight);
    };
  }, []);

  useEffect(() => {
    if (!isMobileLayout) {
      setIsMobileChatsDrawerOpen(false);
      return;
    }
    setIsMobileChatsDrawerOpen(false);
  }, [isMobileLayout, activeConversation]);



  useEffect(() => {
    if (!isEmojiPickerOpen) return undefined;

    const handleOutside = (event) => {
      if (isEmojiPickerPinned) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (emojiPickerRef.current?.contains(target)) return;
      if (emojiButtonRef.current?.contains(target)) return;
      setIsEmojiPickerOpen(false);
    };

    const handleEscape = (event) => {
      if (event.key === "Escape") {
        setIsEmojiPickerPinned(false);
        setIsEmojiPickerOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [isEmojiPickerOpen, isEmojiPickerPinned]);

  useEffect(() => {
    if (typeof document === "undefined" || !isMobileLayout) return undefined;

    const originalOverflow = document.body.style.overflow;
    if (isMobileChatsDrawerOpen) {
      document.body.style.overflow = "hidden";
    }

    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, [isMobileLayout, isMobileChatsDrawerOpen]);

  const startSidebarDrag = useCallback((e) => {
    if (isMobileLayout || isChatsPanelCompressed) return;
    e.preventDefault();
    setIsDraggingSidebar(true);
    
    const startX = e.clientX;
    const startWidth = chatsPanelWidth;

    const onMouseMove = (moveEvent) => {
      const deltaX = moveEvent.clientX - startX;
      let newWidth = startWidth + deltaX;
      if (newWidth < 280) newWidth = 280;
      if (newWidth > 600) newWidth = 600;
      
      if (chatLayoutRef.current) {
        chatLayoutRef.current.style.gridTemplateColumns = `${newWidth}px 1fr`;
      }
    };

    const onMouseUp = (upEvent) => {
      setIsDraggingSidebar(false);
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseup", onMouseUp);
      
      const deltaX = upEvent.clientX - startX;
      let finalWidth = startWidth + deltaX;
      if (finalWidth < 280) finalWidth = 280;
      if (finalWidth > 600) finalWidth = 600;
      setChatsPanelWidth(finalWidth);
    };

    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mouseup", onMouseUp);
  }, [chatsPanelWidth, isMobileLayout, isChatsPanelCompressed]);

  useEffect(() => {
    selectedMatchIdRef.current = selectedMatchId;
  }, [selectedMatchId]);

  const resizeComposerTextarea = useCallback((element) => {
    if (!element) return;
    const maxHeight = 112;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, maxHeight)}px`;
  }, []);

  useEffect(() => {
    if (!composerTextareaRef.current) return;
    resizeComposerTextarea(composerTextareaRef.current);
  }, [draft, editingMessageId, resizeComposerTextarea]);

  useEffect(() => {
    return () => {
      if (premiumCtaRevealTimerRef.current) {
        window.clearTimeout(premiumCtaRevealTimerRef.current);
        premiumCtaRevealTimerRef.current = null;
      }

      if (inboxAbortRef.current) {
        inboxAbortRef.current.abort();
        inboxAbortRef.current = null;
      }

      if (messagesAbortRef.current) {
        messagesAbortRef.current.abort();
        messagesAbortRef.current = null;
      }

      if (notificationsAbortRef.current) {
        notificationsAbortRef.current.abort();
        notificationsAbortRef.current = null;
      }

      floatingTimersRef.current.forEach((timerId) => window.clearTimeout(timerId));
      floatingTimersRef.current = [];
      floatingQueueRef.current = [];
      queuedFloatingIdsRef.current = new Set();
      isFloatingNotificationAnimatingRef.current = false;
      if (messageLongPressTimerRef.current) {
        window.clearTimeout(messageLongPressTimerRef.current);
        messageLongPressTimerRef.current = null;
      }

      if (voiceDurationTickerRef.current) {
        window.clearInterval(voiceDurationTickerRef.current);
        voiceDurationTickerRef.current = null;
      }
      if (voiceForceStopTimerRef.current) {
        window.clearTimeout(voiceForceStopTimerRef.current);
        voiceForceStopTimerRef.current = null;
      }
      if (voiceHoldStartTimerRef.current) {
        window.clearTimeout(voiceHoldStartTimerRef.current);
        voiceHoldStartTimerRef.current = null;
      }
      if (voicePreviewUrl) {
        URL.revokeObjectURL(voicePreviewUrl);
      }
      if (voicePreviewAudioRef.current) {
        voicePreviewAudioRef.current.pause();
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => {
          try {
            track.stop();
          } catch {
            // Best effort cleanup for tracks.
          }
        });
      }

      isVoiceHoldActiveRef.current = false;
      voiceHoldPointerIdRef.current = null;
      hasVoiceHoldStartedRef.current = false;
      if (voiceGlobalReleaseHandlerRef.current) {
        const handler = voiceGlobalReleaseHandlerRef.current;
        window.removeEventListener("pointerup", handler);
        window.removeEventListener("pointercancel", handler);
        window.removeEventListener("mouseup", handler);
        window.removeEventListener("touchend", handler);
        window.removeEventListener("touchcancel", handler);
        window.removeEventListener("blur", handler);
        voiceGlobalReleaseHandlerRef.current = null;
      }
    };
  }, [voicePreviewUrl]);

  const clearFloatingNotificationTimers = () => {
    floatingTimersRef.current.forEach((timerId) => window.clearTimeout(timerId));
    floatingTimersRef.current = [];
  };

  const getFloatingNotificationUiMeta = (notification) => {
    const level = String(notification?.level || "info").toLowerCase();
    const isPremiumUpdate = isPremiumRelatedNotification(notification);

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
      title: "Notification",
      borderColor: "rgba(10,176,255,0.5)",
      background: "rgba(10,24,44,0.92)",
      glow: "0 0 28px rgba(10,176,255,0.24)",
      titleColor: "#bfe9ff",
    };
  };

  const processFloatingQueue = () => {
    if (isFloatingNotificationAnimatingRef.current) return;
    const nextItem = floatingQueueRef.current.shift();
    if (!nextItem) return;

    const nextId = Number(nextItem?.id || 0);
    if (nextId) {
      queuedFloatingIdsRef.current.delete(nextId);
    }

    isFloatingNotificationAnimatingRef.current = true;
    clearFloatingNotificationTimers();
    setFloatingNotification(nextItem);
    setFloatingNotificationPhase("floating");

    const flyTimer = window.setTimeout(() => {
      setFloatingNotificationPhase("flying");
    }, 3200);

    const settleTimer = window.setTimeout(() => {
      setFloatingNotification(null);
      setFloatingNotificationPhase("idle");
      isFloatingNotificationAnimatingRef.current = false;
      processFloatingQueue();
    }, 4000);

    floatingTimersRef.current.push(flyTimer, settleTimer);
  };

  const enqueueFloatingNotification = (notification) => {
    const notificationId = Number(notification?.id || 0);
    const isCurrent = Number(floatingNotification?.id || 0) === notificationId;

    if (notificationId && (queuedFloatingIdsRef.current.has(notificationId) || isCurrent)) {
      return;
    }

    if (notificationId) {
      queuedFloatingIdsRef.current.add(notificationId);
    }

    floatingQueueRef.current.push(notification);
    processFloatingQueue();
  };

  useEffect(() => {
    if (!isMobileLayout) return;
    if (!activeConversation) {
      setIsMobileChatsDrawerOpen(true);
    } else {
      setIsMobileChatsDrawerOpen(false);
    }
  }, [activeConversation, isMobileLayout]);

  useEffect(() => {
    activeConversationRef.current = activeConversation;
  }, [activeConversation]);

  const isCurrentConversationBlocked = useMemo(() => {
    const currentMatchId = Number(selectedMatchId || 0);
    if (!currentMatchId) return false;
    return blockedConversationIds.some((id) => Number(id) === currentMatchId);
  }, [blockedConversationIds, selectedMatchId]);
  const isCurrentConversationBlockedByMe = useMemo(() => {
    const currentMatchId = Number(selectedMatchId || 0);
    if (!currentMatchId) return false;
    return userBlockedConversationIds.some((id) => Number(id) === currentMatchId);
  }, [selectedMatchId, userBlockedConversationIds]);
  const isCurrentConversationBlockedByOther = useMemo(() => {
    const currentMatchId = Number(selectedMatchId || 0);
    if (!currentMatchId) return false;
    return blockedByOtherConversationIds.some((id) => Number(id) === currentMatchId);
  }, [blockedByOtherConversationIds, selectedMatchId]);
  const isCurrentConversationActionBlocked =
    isCurrentConversationBlocked || isCurrentConversationBlockedByMe || isCurrentConversationBlockedByOther;
  const isCurrentConversationInlinePremiumCta =
    isCurrentConversationBlocked &&
    showInlinePremiumCta &&
    Number(inlinePremiumCtaMatchId || 0) === Number(selectedMatchId || 0);
  const isCurrentConversationLockIntro =
    isCurrentConversationBlocked && Number(lockIntroMatchId || 0) === Number(selectedMatchId || 0);
  const activeConversationOnline = isConversationOnline(activeConversation);
  const blockedByOtherConversationIdSet = useMemo(
    () => new Set(blockedByOtherConversationIds.map((id) => Number(id))),
    [blockedByOtherConversationIds]
  );
  const activeConversationOriginalName =
    String(activeConversation?.other_display_name || "").trim() ||
    String(activeConversation?.other_username || "").trim() ||
    "Unknown";
  const activeConversationDisplayName = isCurrentConversationBlockedByOther ? "Hartsy User" : activeConversationOriginalName;
  const blockedNoticeName = activeConversationOriginalName === "Unknown" ? "this user" : activeConversationOriginalName;
  const activeConversationStatusLine = isCurrentConversationBlockedByOther
    ? "Offline"
    : `${activeConversationOnline ? "Online now" : "Offline"}${
        activeConversation?.other_last_active_at && !activeConversationOnline
          ? ` | Last active ${formatConversationTime(activeConversation.other_last_active_at)}`
          : ""
      }`;
  const favouriteConversationsByUserId = useMemo(() => {
    const map = new Map();
    conversations.forEach((item) => {
      const otherUserId = Number(item?.other_user_id || 0);
      if (otherUserId > 0 && !map.has(otherUserId)) {
        map.set(otherUserId, item);
      }
    });
    return map;
  }, [conversations]);
  const favouritesSourceIds = useMemo(
    () => (availableFavouriteProfileIds.length > 0 ? availableFavouriteProfileIds : favouriteProfileIds),
    [availableFavouriteProfileIds, favouriteProfileIds]
  );
  const favouriteMenuItems = useMemo(
    () =>
      favouritesSourceIds.map((userId) => ({
        userId,
        conversation: favouriteConversationsByUserId.get(userId) || null,
      })),
    [favouriteConversationsByUserId, favouritesSourceIds]
  );
  const visibleFavouriteMenuItems = useMemo(
    () => favouriteMenuItems.filter((item) => !item.conversation),
    [favouriteMenuItems]
  );
  const favouritesCount = visibleFavouriteMenuItems.length;
  const selfAvatarSrc = resolveProfileAvatar(selfProfile.avatarUrl);
  const unreadNotificationsCount = notifications.filter((item) => !item?.is_read).length;

  const isMyMessage = useCallback(
    (message, conversation = activeConversation) => {
      const senderId = Number(message?.sender || 0);
      if (meId > 0 && senderId > 0) {
        return senderId === meId;
      }

      const otherUserId = Number(conversation?.other_user_id || 0);
      if (otherUserId > 0 && senderId > 0) {
        return senderId !== otherUserId;
      }

      const senderUsername = String(message?.sender_username || "")
        .trim()
        .toLowerCase();
      if (senderUsername && currentUsername) {
        return senderUsername === currentUsername;
      }

      return false;
    },
    [activeConversation, currentUsername, meId]
  );

  const scrollMessagesToBottom = () => {
    const scrollContainer = messagesScrollContainerRef.current;
    if (scrollContainer) {
      scrollContainer.scrollTop = scrollContainer.scrollHeight;
      return;
    }

    if (!messagesEndRef.current) return;
    messagesEndRef.current.scrollIntoView({ behavior: "auto", block: "end" });
  };

  const isNearBottom = (element) => {
    if (!element) return true;
    const remaining = element.scrollHeight - element.scrollTop - element.clientHeight;
    return remaining <= 88;
  };

  const clearVoiceTimers = useCallback(() => {
    if (voiceDurationTickerRef.current) {
      window.clearInterval(voiceDurationTickerRef.current);
      voiceDurationTickerRef.current = null;
    }
    if (voiceForceStopTimerRef.current) {
      window.clearTimeout(voiceForceStopTimerRef.current);
      voiceForceStopTimerRef.current = null;
    }
  }, []);

  const stopVoiceMediaTracks = useCallback(() => {
    if (!mediaStreamRef.current) return;
    mediaStreamRef.current.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {
        // Best effort cleanup for track shutdown.
      }
    });
    mediaStreamRef.current = null;
  }, []);

  const resetVoiceComposer = useCallback(() => {
    clearVoiceTimers();
    setVoiceRecordingState("idle");
    setVoiceDurationSec(0);
    setVoiceBlob(null);
    setVoiceRecordingError("");
    setIsVoicePreviewPlaying(false);
    if (voicePreviewAudioRef.current) {
      voicePreviewAudioRef.current.pause();
      voicePreviewAudioRef.current.currentTime = 0;
    }
    if (voicePreviewUrl) {
      URL.revokeObjectURL(voicePreviewUrl);
    }
    setVoicePreviewUrl("");
    voiceChunksRef.current = [];
    voiceStartedAtRef.current = null;
    mediaRecorderRef.current = null;
    isVoiceStopRequestedRef.current = false;
    shouldAutoSendVoiceRef.current = false;
    pendingVoicePayloadRef.current = null;
    stopVoiceMediaTracks();
  }, [clearVoiceTimers, stopVoiceMediaTracks, voicePreviewUrl]);

  const resolveAudioDurationSec = useCallback((url, fallbackSec) => {
    return new Promise((resolve) => {
      const audio = new Audio();
      const timeoutId = window.setTimeout(() => resolve(fallbackSec), 800);

      audio.preload = "metadata";
      audio.onloadedmetadata = () => {
        window.clearTimeout(timeoutId);
        const duration = Number(audio.duration || 0);
        if (Number.isFinite(duration) && duration > 0) {
          resolve(Math.max(1, Math.min(MAX_VOICE_NOTE_SECONDS, Math.round(duration))));
          return;
        }
        resolve(fallbackSec);
      };
      audio.onerror = () => {
        window.clearTimeout(timeoutId);
        resolve(fallbackSec);
      };
      audio.src = url;
    });
  }, []);

  const stopVoiceRecording = useCallback(() => {
    if (isVoiceStopRequestedRef.current) return;

    clearVoiceTimers();
    const recorder = mediaRecorderRef.current;

    if (!recorder) {
      return;
    }

    if (recorder.state === "inactive") {
      return;
    }

    isVoiceStopRequestedRef.current = true;
    recorder.stop();
    setVoiceRecordingState("processing");
  }, [clearVoiceTimers, stopVoiceMediaTracks]);

  const detachVoiceGlobalReleaseListeners = useCallback(() => {
    const handler = voiceGlobalReleaseHandlerRef.current;
    if (!handler) return;

    document.removeEventListener("pointerup", handler, true);
    document.removeEventListener("pointercancel", handler, true);
    document.removeEventListener("mouseup", handler, true);
    document.removeEventListener("touchend", handler, true);
    document.removeEventListener("touchcancel", handler, true);
    window.removeEventListener("blur", handler, true);
    voiceGlobalReleaseHandlerRef.current = null;
  }, []);

  const startVoiceRecordingHold = useCallback(async () => {
    if (voiceRecordingState === "recording" || voiceRecordingState === "processing" || isVoiceSending) return;
    if (Number(editingMessageId || 0) > 0) return;
    if (String(draft || "").trim()) return;

    setVoiceRecordingError("");
    setIsVoicePreviewPlaying(false);
    if (voicePreviewAudioRef.current) {
      voicePreviewAudioRef.current.pause();
      voicePreviewAudioRef.current.currentTime = 0;
    }
    if (voicePreviewUrl) {
      URL.revokeObjectURL(voicePreviewUrl);
      setVoicePreviewUrl("");
    }
    setVoiceBlob(null);
    setVoiceDurationSec(0);

    if (!navigator?.mediaDevices?.getUserMedia || typeof window.MediaRecorder === "undefined") {
      setVoiceRecordingError("Voice note is not supported in this browser.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : "audio/webm";
      const recorder = new MediaRecorder(stream, { mimeType });

      mediaStreamRef.current = stream;
      mediaRecorderRef.current = recorder;
      voiceChunksRef.current = [];
      voiceStartedAtRef.current = Date.now();
      isVoiceStopRequestedRef.current = false;
      setVoiceRecordingState("recording");

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          voiceChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        clearVoiceTimers();
        isVoiceStopRequestedRef.current = false;
        const elapsedMs = Date.now() - Number(voiceStartedAtRef.current || Date.now());
        const measuredSec = Math.max(1, Math.min(MAX_VOICE_NOTE_SECONDS, Math.round(elapsedMs / 1000)));

        const blob = new Blob(voiceChunksRef.current, { type: "audio/webm" });
        voiceChunksRef.current = [];
        voiceStartedAtRef.current = null;
        stopVoiceMediaTracks();
        mediaRecorderRef.current = null;

        if (!blob || blob.size <= 0) {
          setVoiceRecordingState("idle");
          setVoiceRecordingError("Recording failed. Please try again.");
          return;
        }

        const nextUrl = URL.createObjectURL(blob);
        const resolvedSec = await resolveAudioDurationSec(nextUrl, measuredSec);
        pendingVoicePayloadRef.current = {
          blob,
          previewUrl: nextUrl,
          durationSec: resolvedSec,
        };
        setVoiceBlob(blob);
        setVoicePreviewUrl(nextUrl);
        setVoiceDurationSec(resolvedSec);
        setVoiceRecordingState("preview");

        if (shouldAutoSendVoiceRef.current) {
          shouldAutoSendVoiceRef.current = false;
          window.setTimeout(() => {
            sendVoiceNoteRef.current?.(pendingVoicePayloadRef.current);
          }, 0);
        }
      };

      recorder.start(240);

      voiceDurationTickerRef.current = window.setInterval(() => {
        const elapsedMs = Date.now() - Number(voiceStartedAtRef.current || Date.now());
        const elapsedSec = Math.max(0, Math.min(MAX_VOICE_NOTE_SECONDS, Math.floor(elapsedMs / 1000)));
        setVoiceDurationSec(elapsedSec);
      }, 120);

      voiceForceStopTimerRef.current = window.setTimeout(() => {
        shouldAutoSendVoiceRef.current = true;
        stopVoiceRecording();
      }, MAX_VOICE_NOTE_SECONDS * 1000);
    } catch {
      isVoiceStopRequestedRef.current = false;
      setVoiceRecordingState("idle");
      setVoiceRecordingError("Mic permission is required for voice notes.");
      stopVoiceMediaTracks();
    }
  }, [
    clearVoiceTimers,
    draft,
    editingMessageId,
    isVoiceSending,
    resolveAudioDurationSec,
    stopVoiceMediaTracks,
    stopVoiceRecording,
    voicePreviewUrl,
    voiceRecordingState,
  ]);

  const startVoiceHoldInteraction = useCallback(
    (event) => {
      if (event?.button != null && event.button !== 0) return;
      if (isVoiceHoldActiveRef.current) return;

      event?.preventDefault?.();
      event?.stopPropagation?.();

      detachVoiceGlobalReleaseListeners();

      isVoiceHoldActiveRef.current = true;
      hasVoiceHoldStartedRef.current = false;
      voiceHoldPointerIdRef.current = event?.pointerId ?? null;

      if (event?.currentTarget && event?.pointerId != null) {
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // Pointer capture can fail on some browsers; fall back to global listeners.
        }
      }

      const onGlobalRelease = (releaseEvent) => {
        if (!isVoiceHoldActiveRef.current) return;
        if (
          voiceHoldPointerIdRef.current != null &&
          releaseEvent?.pointerId != null &&
          releaseEvent.pointerId !== voiceHoldPointerIdRef.current
        ) {
          return;
        }

        if (voiceHoldStartTimerRef.current) {
          window.clearTimeout(voiceHoldStartTimerRef.current);
          voiceHoldStartTimerRef.current = null;
        }

        isVoiceHoldActiveRef.current = false;
        voiceHoldPointerIdRef.current = null;

        if (hasVoiceHoldStartedRef.current || voiceRecordingState === "recording") {
          shouldAutoSendVoiceRef.current = true;
          stopVoiceRecording();
        }

        hasVoiceHoldStartedRef.current = false;
        detachVoiceGlobalReleaseListeners();
      };

      voiceGlobalReleaseHandlerRef.current = onGlobalRelease;
      document.addEventListener("pointerup", onGlobalRelease, true);
      document.addEventListener("pointercancel", onGlobalRelease, true);
      document.addEventListener("mouseup", onGlobalRelease, true);
      document.addEventListener("touchend", onGlobalRelease, true);
      document.addEventListener("touchcancel", onGlobalRelease, true);
      window.addEventListener("blur", onGlobalRelease, true);

      if (voiceHoldStartTimerRef.current) {
        window.clearTimeout(voiceHoldStartTimerRef.current);
      }

      // Guard against accidental taps: start recording only after a brief hold.
      voiceHoldStartTimerRef.current = window.setTimeout(async () => {
        if (!isVoiceHoldActiveRef.current) return;
        hasVoiceHoldStartedRef.current = true;
        await startVoiceRecordingHold();
      }, VOICE_HOLD_START_DELAY_MS);
    },
    [startVoiceRecordingHold, stopVoiceRecording, voiceRecordingState]
  );

  const endVoiceHoldInteraction = useCallback(() => {
    if (!isVoiceHoldActiveRef.current) return;

    if (voiceHoldStartTimerRef.current) {
      window.clearTimeout(voiceHoldStartTimerRef.current);
      voiceHoldStartTimerRef.current = null;
    }

    isVoiceHoldActiveRef.current = false;
    voiceHoldPointerIdRef.current = null;

    if (hasVoiceHoldStartedRef.current || voiceRecordingState === "recording") {
      shouldAutoSendVoiceRef.current = true;
      stopVoiceRecording();
    }

    hasVoiceHoldStartedRef.current = false;
    detachVoiceGlobalReleaseListeners();
  }, [detachVoiceGlobalReleaseListeners, stopVoiceRecording, voiceRecordingState]);

  useEffect(() => {
    if (voiceRecordingState !== "recording") return undefined;

    const handleRelease = () => {
      shouldAutoSendVoiceRef.current = true;
      isVoiceHoldActiveRef.current = false;
      voiceHoldPointerIdRef.current = null;
      hasVoiceHoldStartedRef.current = false;
      detachVoiceGlobalReleaseListeners();
      stopVoiceRecording();
    };

    window.addEventListener("pointerup", handleRelease, true);
    window.addEventListener("mouseup", handleRelease, true);
    window.addEventListener("touchend", handleRelease, true);
    window.addEventListener("pointercancel", handleRelease, true);
    window.addEventListener("touchcancel", handleRelease, true);
    window.addEventListener("blur", handleRelease, true);
    return () => {
      window.removeEventListener("pointerup", handleRelease, true);
      window.removeEventListener("mouseup", handleRelease, true);
      window.removeEventListener("touchend", handleRelease, true);
      window.removeEventListener("pointercancel", handleRelease, true);
      window.removeEventListener("touchcancel", handleRelease, true);
      window.removeEventListener("blur", handleRelease, true);
    };
  }, [detachVoiceGlobalReleaseListeners, stopVoiceRecording, voiceRecordingState]);

  const toggleVoicePreviewPlayback = useCallback(() => {
    if (!voicePreviewAudioRef.current) return;
    if (isVoicePreviewPlaying) {
      voicePreviewAudioRef.current.pause();
      return;
    }

    const playPromise = voicePreviewAudioRef.current.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch(() => {
        setIsVoicePreviewPlaying(false);
      });
    }
  }, [isVoicePreviewPlaying]);

  useEffect(() => {
    const scrollContainer = messagesScrollContainerRef.current;
    if (!scrollContainer) return;

    const handleScroll = () => {
      shouldAutoScrollToBottomRef.current = isNearBottom(scrollContainer);
    };

    handleScroll();
    scrollContainer.addEventListener("scroll", handleScroll);
    return () => {
      scrollContainer.removeEventListener("scroll", handleScroll);
    };
  }, [selectedMatchId]);

  useEffect(() => {
    shouldAutoScrollToBottomRef.current = true;
  }, [selectedMatchId]);

  useEffect(() => {
    if (shouldAutoScrollToBottomRef.current || messages.length <= 1) {
      scrollMessagesToBottom();
    }
  }, [messages]);

  const safelyHandleAuthFailure = (statusCode, detailText = "") => {
    if (statusCode !== 401 && statusCode !== 403) return false;
    const normalized = String(detailText || "").toLowerCase();
    if (normalized.includes("authentication") || normalized.includes("not authenticated") || !normalized) {
      onLogout?.();
      return true;
    }
    return false;
  };

  useEffect(() => {
    if (!isNotificationsOpen) return;

    const handleOutside = (event) => {
      if (!notificationsMenuRef.current) return;
      if (!notificationsMenuRef.current.contains(event.target)) {
        setIsNotificationsOpen(false);
      }
    };

    const handleEscape = (event) => {
      if (event.key === "Escape") {
        setIsNotificationsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [isNotificationsOpen]);

  useEffect(() => {
    if (!isConversationActionsOpen) return;

    const handleOutside = (event) => {
      if (!conversationActionsMenuRef.current) return;
      if (!conversationActionsMenuRef.current.contains(event.target)) {
        setIsConversationActionsOpen(false);
      }
    };

    const handleEscape = (event) => {
      if (event.key === "Escape") {
        setIsConversationActionsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [isConversationActionsOpen]);

  useEffect(() => {
    if (!openMessageMenuId && !hoveredMessageId) return;

    const handlePointerDown = (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest("[data-message-menu]")) return;
      if (target.closest("[data-message-menu-trigger]")) return;
      setOpenMessageMenuId(null);
      setHoveredMessageId(null);
    };

    const handleEscape = (event) => {
      if (event.key === "Escape") {
        setOpenMessageMenuId(null);
        setHoveredMessageId(null);
      }
    };

    const handleScroll = () => {
      setOpenMessageMenuId(null);
      setHoveredMessageId(null);
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleEscape);
    window.addEventListener("scroll", handleScroll, true);
    const scrollContainer = messagesScrollContainerRef.current;
    if (scrollContainer) {
      scrollContainer.addEventListener("scroll", handleScroll, { passive: true });
    }
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleEscape);
      window.removeEventListener("scroll", handleScroll, true);
      if (scrollContainer) {
        scrollContainer.removeEventListener("scroll", handleScroll);
      }
    };
  }, [hoveredMessageId, openMessageMenuId]);

  useEffect(() => {
    if (!isProfileMenuOpen) return;

    const handleOutside = (event) => {
      if (!profileMenuRef.current) return;
      if (!profileMenuRef.current.contains(event.target)) {
        setIsProfileMenuOpen(false);
      }
    };

    const handleEscape = (event) => {
      if (event.key === "Escape") {
        setIsProfileMenuOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [isProfileMenuOpen]);

  useEffect(() => {
    if (!isFavouritesMenuOpen) return;

    const handleOutside = (event) => {
      if (!favouritesMenuRef.current) return;
      if (!favouritesMenuRef.current.contains(event.target)) {
        setIsFavouritesMenuOpen(false);
      }
    };

    const handleEscape = (event) => {
      if (event.key === "Escape") {
        setIsFavouritesMenuOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [isFavouritesMenuOpen]);

  useEffect(() => {
    setIsConversationActionsOpen(false);
    setOpenMessageMenuId(null);
    setHoveredMessageId(null);
    setEditingMessageId(null);
    resetVoiceComposer();
  }, [resetVoiceComposer, selectedMatchId]);

  useEffect(() => {
    const openId = Number(openMessageMenuId || 0);
    if (!openId) return;
    const isStillPresent = messages.some((item) => Number(item?.id || 0) === openId);
    if (!isStillPresent) {
      setOpenMessageMenuId(null);
      setHoveredMessageId(null);
    }
  }, [messages, openMessageMenuId]);

  const markConversationRead = useCallback(async (matchId) => {
    const id = Number(matchId || 0);
    if (!id) return;

    const csrfToken = getCookieValue("csrftoken");
    try {
      await fetch(`${API_BASE}/chat/matches/${id}/messages/mark-read/`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(csrfToken ? { "X-CSRFToken": csrfToken } : {}),
        },
        body: JSON.stringify({}),
      });
    } catch {
      // Keep read action best-effort for flaky network conditions.
    }

    let nextConversations = [];
    setConversations((prev) => {
      nextConversations = prev.map((item) => (Number(item.match_id) === id ? { ...item, unread_count: 0 } : item));
      return nextConversations;
    });
    if (nextConversations.length > 0) {
      const nextUnreadTotal = nextConversations.reduce((sum, item) => sum + Number(item.unread_count || 0), 0);
      setUnreadTotal(nextUnreadTotal);
    }
  }, []);

  const loadInbox = useCallback(async ({ showLoader = false } = {}) => {
    if (!showLoader && inboxAbortRef.current) {
      return;
    }

    if (inboxAbortRef.current) {
      inboxAbortRef.current.abort();
    }
    const controller = new AbortController();
    inboxAbortRef.current = controller;

    if (showLoader) {
      setInboxLoading(true);
    }
    setInboxError("");

    try {
      const response = await fetch(`${API_BASE}/chat/inbox/`, {
        method: "GET",
        credentials: "include",
        signal: controller.signal,
      });

      const data = await response.json().catch(() => ({}));

      if (safelyHandleAuthFailure(response.status, data?.detail)) {
        return;
      }

      if (!response.ok) {
        throw new Error("Unable to load messages inbox.");
      }

      const nextConversations = Array.isArray(data?.conversations) ? data.conversations : [];
      setConversations(nextConversations);
      const nextUnreadTotal = nextConversations.reduce((sum, item) => sum + Number(item?.unread_count || 0), 0);
      setUnreadTotal(nextUnreadTotal);
      const serverBlockedIds = nextConversations
        .filter((item) => Boolean(item?.free_limit_reached))
        .map((item) => Number(item.match_id || 0))
        .filter((id) => id > 0);
      const serverBlockedByMeIds = nextConversations
        .filter((item) => Boolean(item?.is_blocked_by_me))
        .map((item) => Number(item.match_id || 0))
        .filter((id) => id > 0);
      const serverBlockedByOtherIds = nextConversations
        .filter((item) => Boolean(item?.is_blocked_by_other))
        .map((item) => Number(item.match_id || 0))
        .filter((id) => id > 0);
      setBlockedConversationIds(serverBlockedIds);
      setUserBlockedConversationIds(serverBlockedByMeIds);
      setBlockedByOtherConversationIds(serverBlockedByOtherIds);

      setSelectedMatchId((prev) => {
        const current = Number(prev || 0);
        if (current && nextConversations.some((item) => Number(item.match_id) === current)) {
          return current;
        }

        const preferredMatchId = Number(initialMatchId || 0);
        if (preferredMatchId && nextConversations.some((item) => Number(item.match_id) === preferredMatchId)) {
          return preferredMatchId;
        }

        const preferredUserId = Number(initialUserId || 0);
        if (preferredUserId) {
          const byUser = nextConversations.find((item) => Number(item.other_user_id) === preferredUserId);
          if (byUser) {
            return Number(byUser.match_id);
          }
        }

        if (isMobileLayout && !preferredMatchId && !preferredUserId) {
          return null;
        }

        return nextConversations.length > 0 ? Number(nextConversations[0].match_id) : null;
      });
    } catch (err) {
      if (err?.name === "AbortError") {
        return;
      }
      setInboxError(err.message || "Unable to load messages inbox.");
    } finally {
      if (inboxAbortRef.current === controller) {
        inboxAbortRef.current = null;
      }
      if (showLoader) {
        setInboxLoading(false);
      }
    }
  }, [initialMatchId, initialUserId, isMobileLayout, onLogout]);

  const loadMessages = useCallback(
    async (matchId, { showLoader = false } = {}) => {
      const id = Number(matchId || 0);
      if (!id) {
        if (messagesAbortRef.current) {
          messagesAbortRef.current.abort();
          messagesAbortRef.current = null;
        }
        setMessages([]);
        return;
      }

      if (!showLoader && messagesAbortRef.current) {
        return;
      }

      if (messagesAbortRef.current) {
        messagesAbortRef.current.abort();
      }
      const controller = new AbortController();
      messagesAbortRef.current = controller;

      if (showLoader) {
        setMessagesLoading(true);
      }
      setMessagesError("");

      try {
        const response = await fetch(`${API_BASE}/chat/matches/${id}/messages/`, {
          method: "GET",
          credentials: "include",
          signal: controller.signal,
        });
        const data = await response.json().catch(() => []);

        if (safelyHandleAuthFailure(response.status, data?.detail)) {
          return;
        }

        if (!response.ok || !Array.isArray(data)) {
          throw new Error("Unable to load conversation.");
        }

        if (Number(selectedMatchIdRef.current) !== id) {
          return;
        }

        setMessages((prev) => {
          if (!Array.isArray(data)) return prev;
          return data.map((item) => {
            const prevItem = prev.find((entry) => Number(entry?.id || 0) === Number(item?.id || 0));
            if (prevItem?.is_edited_local) {
              return { ...item, is_edited_local: true };
            }
            return item;
          });
        });
        markConversationRead(id);
      } catch (err) {
        if (err?.name === "AbortError") {
          return;
        }

        if (Number(selectedMatchIdRef.current) !== id) {
          return;
        }

        setMessagesError(err.message || "Unable to load conversation.");
      } finally {
        if (messagesAbortRef.current === controller) {
          messagesAbortRef.current = null;
        }
        if (showLoader) {
          setMessagesLoading(false);
        }
      }
    },
    [markConversationRead, onLogout]
  );

  const updatePresence = useCallback(async (isOnline, keepalive = false) => {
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
      // Ignore transient presence failures.
    }
  }, []);

  useEffect(() => {
    let isMounted = true;

    const loadSelfProfile = async () => {
      try {
        const response = await fetch(`${API_BASE}/accounts/me/profile/`, {
          method: "GET",
          credentials: "include",
        });
        const data = await response.json().catch(() => ({}));

        if (!isMounted) return;

        if (safelyHandleAuthFailure(response.status, data?.detail)) {
          return;
        }

        if (!response.ok) return;

        const username = String(data?.username || authUser?.username || "").trim();
        const displayName = String(data?.display_name || "").trim() || username || "You";
        const avatarUrl = String(data?.avatar_url || "").trim();
        const userId = Number(data?.id || authUser?.id || 0) || null;

        setSelfProfile({ userId, username, displayName, avatarUrl });
      } catch {
        // Keep self profile display resilient if profile endpoint fails.
      }
    };

    loadSelfProfile();

    return () => {
      isMounted = false;
    };
  }, [authUser?.username, onLogout]);

  useEffect(() => {
    const syncFavouriteProfiles = () => {
      try {
        const parsed = JSON.parse(window.localStorage.getItem(FAVOURITES_STORAGE_KEY) || "[]");
        setFavouriteProfileIds(normalizeFavouriteProfileIds(parsed));
      } catch {
        setFavouriteProfileIds([]);
      }
    };

    const syncAvailableFavourites = () => {
      try {
        const parsed = JSON.parse(window.localStorage.getItem(AVAILABLE_FAVOURITES_STORAGE_KEY) || "[]");
        setAvailableFavouriteProfileIds(normalizeFavouriteProfileIds(parsed));
      } catch {
        setAvailableFavouriteProfileIds([]);
      }
    };

    syncFavouriteProfiles();
    syncAvailableFavourites();
    const onStorage = (event) => {
      if (event.key === FAVOURITES_STORAGE_KEY) {
        syncFavouriteProfiles();
      }
      if (event.key === AVAILABLE_FAVOURITES_STORAGE_KEY) {
        syncAvailableFavourites();
      }
    };

    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const loadNotifications = useCallback(async ({ showLoader = false } = {}) => {
    if (!showLoader && notificationsAbortRef.current) {
      return;
    }

    if (notificationsAbortRef.current) {
      notificationsAbortRef.current.abort();
    }
    const controller = new AbortController();
    notificationsAbortRef.current = controller;

    if (showLoader) {
      setNotificationsLoading(true);
    }

    try {
      const response = await fetch(`${API_BASE}/accounts/me/notifications/`, {
        method: "GET",
        credentials: "include",
        signal: controller.signal,
      });
      const data = await response.json().catch(() => ({}));

      if (safelyHandleAuthFailure(response.status, data?.detail)) {
        return;
      }
      if (!response.ok) return;

      const nextNotifications = Array.isArray(data?.notifications) ? data.notifications : [];
      const filteredInboxNotifications = filterInboxNotifications(nextNotifications);
      setNotifications(filteredInboxNotifications);

      const nextIds = new Set(nextNotifications.map((item) => Number(item?.id || 0)).filter((id) => id > 0));
      if (!notificationsBootstrappedRef.current) {
        knownNotificationIdsRef.current = nextIds;
        notificationsBootstrappedRef.current = true;
        return;
      }

      filteredInboxNotifications
        .filter((item) => {
          const id = Number(item?.id || 0);
          return id > 0 && !knownNotificationIdsRef.current.has(id) && !item?.is_read;
        })
        .forEach((item) => enqueueFloatingNotification(item));

      knownNotificationIdsRef.current = nextIds;
    } catch {
      if (controller.signal.aborted) {
        return;
      }
      // Keep notification badge resilient on transient failures.
    } finally {
      if (notificationsAbortRef.current === controller) {
        notificationsAbortRef.current = null;
      }
      if (showLoader) {
        setNotificationsLoading(false);
      }
    }
  }, [onLogout]);

  const markNotificationAsRead = async (notificationId) => {
    const id = Number(notificationId || 0);
    if (!id) return;

    setNotifications((prev) => prev.map((item) => (Number(item.id) === id ? { ...item, is_read: true } : item)));

    const csrfToken = getCookieValue("csrftoken");
    try {
      await fetch(`${API_BASE}/accounts/me/notifications/mark-read/`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(csrfToken ? { "X-CSRFToken": csrfToken } : {}),
        },
        body: JSON.stringify({ notification_id: id }),
      });
    } catch {
      // Keep mark-read best effort.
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
      const data = await response.json().catch(() => ({}));

      if (safelyHandleAuthFailure(response.status, data?.detail)) {
        return;
      }

      if (!response.ok) return;
      setNotifications([]);
    } catch {
      // Keep clear action resilient.
    }
  };

  useEffect(() => {
    loadNotifications({ showLoader: false });
    const intervalId = window.setInterval(() => {
      loadNotifications({ showLoader: false });
    }, 5000);
    return () => {
      window.clearInterval(intervalId);
    };
  }, [loadNotifications]);

  useEffect(() => {
    loadInbox({ showLoader: true });
    const intervalId = window.setInterval(() => {
      loadInbox({ showLoader: false });
    }, 5000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [loadInbox]);

  useEffect(() => {
    if (!selectedMatchId) {
      setMessages([]);
      setMessagesError("");
      return;
    }

    loadMessages(selectedMatchId, { showLoader: true });
    const intervalId = window.setInterval(() => {
      loadMessages(selectedMatchId, { showLoader: false });
    }, 5000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [loadMessages, selectedMatchId]);

  useEffect(() => {
    if (!selectedMatchId) {
      if (socketRef.current) {
        socketRef.current.close();
      }
      socketRef.current = null;
      setIsSocketConnected(false);
      return;
    }

    const wsBase = API_ORIGIN.replace(/^http/, "ws");
    const socketMatchId = Number(selectedMatchId || 0);
    const socket = new WebSocket(`${wsBase}/ws/chat/${socketMatchId}/`);
    socketRef.current = socket;

    socket.onopen = () => {
      setIsSocketConnected(true);
    };

    socket.onclose = () => {
      setIsSocketConnected(false);
      if (socketRef.current === socket) {
        socketRef.current = null;
      }
    };

    socket.onerror = () => {
      setIsSocketConnected(false);
    };

    socket.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data || "{}");
        const conversationSnapshot = activeConversationRef.current;
        const senderId = Number(payload.sender || 0);
        const otherUserId = Number(conversationSnapshot?.other_user_id || 0);
        const senderIsMine =
          (meId > 0 && senderId > 0 && senderId === meId) ||
          (meId <= 0 && otherUserId > 0 && senderId > 0 && senderId !== otherUserId);

        const normalized = {
          id: Number(payload.id || 0),
          sender: senderId,
          sender_username: senderIsMine ? authUser?.username || "you" : conversationSnapshot?.other_username || "",
          sender_display_name:
            senderIsMine
              ? authUser?.username || "You"
              : conversationSnapshot?.other_display_name || conversationSnapshot?.other_username || "User",
          sender_avatar_url: senderIsMine ? "" : conversationSnapshot?.other_avatar_url || "",
          body: String(payload.body || ""),
          created_at: payload.created_at,
          read_at: senderIsMine ? null : new Date().toISOString(),
        };

        if (!normalized.id || !normalized.body) return;

        if (Number(selectedMatchIdRef.current) !== socketMatchId) return;

        setMessages((prev) => {
          if (prev.some((item) => Number(item.id) === normalized.id)) {
            return prev;
          }
          return [...prev, normalized];
        });

        setConversations((prev) =>
          prev.map((item) => {
            if (Number(item.match_id) !== socketMatchId) return item;
            return {
              ...item,
              last_message_body: normalized.body,
              last_message_sender_id: normalized.sender,
              last_message_created_at: normalized.created_at,
              unread_count: 0,
            };
          })
        );

        if (!senderIsMine) {
          markConversationRead(socketMatchId);
        }
      } catch {
        // Ignore malformed websocket payloads.
      }
    };

    return () => {
      socket.close();
    };
  }, [authUser?.username, markConversationRead, meId, selectedMatchId]);

  useEffect(() => {
    updatePresence(true);

    const heartbeatTimer = window.setInterval(() => {
      updatePresence(true);
    }, 10000);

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
  }, [updatePresence]);

  const startMessageLongPress = (messageId) => {
    if (messageLongPressTimerRef.current) {
      window.clearTimeout(messageLongPressTimerRef.current);
      messageLongPressTimerRef.current = null;
    }

    messageLongPressTimerRef.current = window.setTimeout(() => {
      setHoveredMessageId(Number(messageId || 0) || null);
      messageLongPressTimerRef.current = null;
    }, 420);
  };

  const stopMessageLongPress = () => {
    if (!messageLongPressTimerRef.current) return;
    window.clearTimeout(messageLongPressTimerRef.current);
    messageLongPressTimerRef.current = null;
  };

  const openMessageActionsMenuWithPosition = (messageId, event, isMine = false) => {
    const normalizedId = Number(messageId || 0);
    if (!normalizedId) return;

    const trigger = event?.currentTarget;

    if (trigger instanceof HTMLElement) {
      const triggerRect = trigger.getBoundingClientRect();
      const menuWidthEstimate = 172;
      const menuHeightEstimate = 120;
      const gap = 10;
      const spaceOnRight = window.innerWidth - triggerRect.right;
      const spaceOnLeft = triggerRect.left;
      const canOpenRight = spaceOnRight >= menuWidthEstimate;
      const canOpenLeft = spaceOnLeft >= menuWidthEstimate;
      const preferredSide = isMine ? "left" : "right";

      let side = preferredSide;
      if (preferredSide === "left" && !canOpenLeft && canOpenRight) {
        side = "right";
      } else if (preferredSide === "right" && !canOpenRight && canOpenLeft) {
        side = "left";
      } else if (!canOpenLeft && !canOpenRight) {
        side = spaceOnRight >= spaceOnLeft ? "right" : "left";
      }
      let nextLeft =
        side === "right" ? triggerRect.right + gap : triggerRect.left - menuWidthEstimate - gap;
      if (nextLeft < 8) {
        nextLeft = 8;
      }
      if (nextLeft + menuWidthEstimate > window.innerWidth - 8) {
        nextLeft = Math.max(8, window.innerWidth - menuWidthEstimate - 8);
      }

      let nextTop = triggerRect.top - 6;
      const maxTop = Math.max(8, window.innerHeight - menuHeightEstimate - 8);
      if (nextTop < 8) {
        nextTop = 8;
      }
      if (nextTop > maxTop) {
        nextTop = maxTop;
      }

      setOpenMessageMenuPosition({ side, top: nextTop, left: nextLeft });
    }

    setHoveredMessageId(normalizedId);
    setOpenMessageMenuId((prev) => (Number(prev || 0) === normalizedId ? null : normalizedId));
  };

  const copyMessageBody = async (body) => {
    const text = String(body || "");
    if (!text.trim()) return;

    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }

    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "true");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    document.execCommand("copy");
    document.body.removeChild(textarea);
  };

  const handleCopyMessage = async (message) => {
    try {
      await copyMessageBody(message?.body);
      setMessagesError("");
    } catch {
      setMessagesError("Unable to copy message right now.");
    } finally {
      setOpenMessageMenuId(null);
    }
  };

  const handleEditMessage = (message) => {
    if (!isMyMessage(message)) {
      setMessagesError("You can edit only your own messages.");
      setOpenMessageMenuId(null);
      return;
    }

    if (String(message?.message_type || "text") !== "text") {
      setMessagesError("Voice notes cannot be edited.");
      setOpenMessageMenuId(null);
      return;
    }

    const messageId = Number(message?.id || 0);
    if (!messageId) return;

    resetVoiceComposer();
    setEditingMessageId(messageId);
    setDraft(String(message?.body || "").slice(0, 1500));
    setMessagesError("");
    setOpenMessageMenuId(null);
    setHoveredMessageId(null);
  };

  const cancelEditMode = () => {
    setEditingMessageId(null);
    setDraft("");
  };

  const handleDeleteMessage = async (message) => {
    if (!isMyMessage(message)) {
      setMessagesError("You can delete only your own messages.");
      setOpenMessageMenuId(null);
      return;
    }

    const messageId = Number(message?.id || 0);
    if (!messageId) return;

    setDeleteMessageCandidate({ id: messageId });
    setOpenMessageMenuId(null);
  };

  const closeDeleteMessageModal = () => {
    setDeleteMessageCandidate(null);
  };

  const confirmDeleteMessage = async () => {
    const messageId = Number(deleteMessageCandidate?.id || 0);
    if (!messageId) return;

    const csrfToken = getCookieValue("csrftoken");
    try {
      const response = await fetch(`${API_BASE}/chat/messages/${messageId}/delete/`, {
        method: "DELETE",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(csrfToken ? { "X-CSRFToken": csrfToken } : {}),
        },
      });

      const data = await response.json().catch(() => ({}));

      if (safelyHandleAuthFailure(response.status, data?.detail)) {
        return;
      }

      if (!response.ok) {
        throw new Error(typeof data?.detail === "string" ? data.detail : "Unable to delete message right now.");
      }

      setMessages((prev) =>
        prev.map((item) => {
          if (Number(item?.id || 0) !== messageId) {
            return item;
          }
          return {
            ...item,
            message_type: "deleted",
            body: "Message deleted",
            is_deleted_local: true,
          };
        })
      );
      if (Number(editingMessageId || 0) === messageId) {
        setEditingMessageId(null);
        setDraft("");
      }
      setMessagesError("");
      setOpenMessageMenuId(null);
      setHoveredMessageId(null);
      loadInbox({ showLoader: false });
      closeDeleteMessageModal();
    } catch (err) {
      setMessagesError(err.message || "Unable to delete message right now.");
    }
  };

  const handleVoiceMetadataLoaded = useCallback((messageId, event) => {
    const duration = Number(event?.currentTarget?.duration || 0);
    if (!Number.isFinite(duration) || duration <= 0) return;
    const rounded = Math.max(1, Math.round(duration));
    setVoiceDurationOverrides((prev) => {
      if (Number(prev?.[messageId] || 0) === rounded) return prev;
      return { ...prev, [messageId]: rounded };
    });
  }, []);

  const sendVoiceNote = async (payload = null) => {
    const matchId = Number(selectedMatchId || 0);
    const resolvedPayload = payload?.blob
      ? payload
      : {
          blob: voiceBlob,
          previewUrl: voicePreviewUrl,
          durationSec: Number(voiceDurationSec || 0),
        };
    const hasPreviewReady = Boolean(payload?.blob) || voiceRecordingState === "preview";
    if (!matchId || !resolvedPayload?.blob || !hasPreviewReady || isVoiceSending) {
      return;
    }

    if (isCurrentConversationBlockedByMe || isCurrentConversationBlockedByOther) {
      setMessagesError("Messaging is blocked for this chat.");
      return;
    }

    if (isCurrentConversationBlocked) {
      const targetName =
        String(activeConversation?.other_display_name || "").trim() ||
        String(activeConversation?.other_username || "").trim() ||
        "this member";
      setMessagesError("");
      setUpgradeModalTargetName(targetName);
      setIsUpgradeModalOpen(true);
      setShowInlinePremiumCta(false);
      setInlinePremiumCtaMatchId(null);
      setLockIntroMatchId(null);
      return;
    }

    const tempMessageId = -Date.now();
    const fallbackDuration = Math.max(1, Math.min(MAX_VOICE_NOTE_SECONDS, Number(resolvedPayload?.durationSec || 0) || 1));
    const optimisticVoiceMessage = {
      id: tempMessageId,
      sender: meId || Number(authUser?.id || 0) || 0,
      sender_username: String(authUser?.username || "you"),
      sender_display_name: String(authUser?.username || "You"),
      sender_avatar_url: "",
      message_type: "voice",
      body: "Voice note",
      voice_note_url: String(resolvedPayload?.previewUrl || voicePreviewUrl || ""),
      voice_duration_sec: fallbackDuration,
      is_voice_expired: false,
      created_at: new Date().toISOString(),
      read_at: null,
      pending: true,
    };

    const csrfToken = getCookieValue("csrftoken");
    const formData = new FormData();
    formData.append("message_type", "voice");
    formData.append("voice_duration_sec", String(fallbackDuration));
    formData.append("voice_note", resolvedPayload.blob, `voice-note-${Date.now()}.webm`);

    setIsVoiceSending(true);
    setMessagesError("");
    setMessages((prev) => [...prev, optimisticVoiceMessage]);
    setConversations((prev) =>
      prev.map((item) => {
        if (Number(item.match_id) !== matchId) return item;
        return {
          ...item,
          last_message_body: "Voice note",
          last_message_sender_id: Number(optimisticVoiceMessage.sender || meId),
          last_message_created_at: optimisticVoiceMessage.created_at,
          my_sent_count: Number(item?.my_sent_count || 0) + 1,
        };
      })
    );

    try {
      const response = await fetch(`${API_BASE}/chat/matches/${matchId}/messages/send/`, {
        method: "POST",
        credentials: "include",
        headers: {
          ...(csrfToken ? { "X-CSRFToken": csrfToken } : {}),
        },
        body: formData,
      });
      const data = await response.json().catch(() => ({}));

      if (safelyHandleAuthFailure(response.status, data?.detail)) {
        return;
      }

      const normalizedCode = String(data?.code || "").trim().toLowerCase();
      const normalizedDetail = String(data?.detail || "").trim().toLowerCase();
      if (response.status === 403 && normalizedCode === "voice_daily_limit") {
        throw new Error("Daily voice note limit reached (5 per day).");
      }

      const freeLimitReached =
        response.status === 403 &&
        (normalizedCode === "free_message_limit" ||
          normalizedCode === "free_message_limit_reached" ||
          normalizedDetail.includes("free plan allows only 3 messages"));
      if (freeLimitReached) {
        const targetName =
          String(activeConversation?.other_display_name || "").trim() ||
          String(activeConversation?.other_username || "").trim() ||
          "this member";
        setMessagesError("");
        setUpgradeModalTargetName(targetName);
        setIsUpgradeModalOpen(true);
        setShowInlinePremiumCta(false);
        setInlinePremiumCtaMatchId(null);
        setLockIntroMatchId(null);
        setBlockedConversationIds((prev) => {
          if (prev.some((id) => Number(id) === matchId)) {
            return prev;
          }
          return [...prev, matchId];
        });
        throw new Error("Free plan limit reached.");
      }

      const isBlockedByOther = response.status === 403 && normalizedCode === "chat_blocked_by_other";
      const isBlockedByMe = response.status === 403 && normalizedCode === "chat_blocked_by_me";
      if (isBlockedByOther || isBlockedByMe) {
        if (isBlockedByOther) {
          setBlockedByOtherConversationIds((prev) => normalizeMatchIds([...prev, matchId]));
        }
        if (isBlockedByMe) {
          setUserBlockedConversationIds((prev) => normalizeMatchIds([...prev, matchId]));
        }
        setMessagesError(typeof data?.detail === "string" ? data.detail : "Messaging is blocked for this chat.");
        loadInbox({ showLoader: false });
        throw new Error("Messaging blocked.");
      }

      if (!response.ok || !data?.id) {
        throw new Error(typeof data?.detail === "string" ? data.detail : "Unable to send voice note.");
      }

      setMessages((prev) => {
        let replaced = false;
        const next = prev.map((item) => {
          if (Number(item?.id || 0) !== tempMessageId) {
            return item;
          }
          replaced = true;
          return data;
        });

        if (replaced) return next;
        if (next.some((item) => Number(item?.id || 0) === Number(data?.id || 0))) {
          return next;
        }
        return [...next, data];
      });

      setConversations((prev) =>
        prev.map((item) => {
          if (Number(item.match_id) !== matchId) return item;
          return {
            ...item,
            last_message_body: "Voice note",
            last_message_sender_id: Number(data.sender || meId),
            last_message_created_at: data.created_at,
            my_sent_count: Number(data?.my_sent_count || item?.my_sent_count || 0),
            free_limit: Number(data?.free_limit || item?.free_limit || 3),
            free_limit_reached: Boolean(data?.free_limit_reached_after_send || item?.free_limit_reached),
          };
        })
      );

      resetVoiceComposer();
    } catch (err) {
      setMessages((prev) => prev.filter((item) => Number(item?.id || 0) !== tempMessageId));
      setMessagesError(err.message || "Unable to send voice note.");
    } finally {
      setIsVoiceSending(false);
    }
  };

  useEffect(() => {
    sendVoiceNoteRef.current = sendVoiceNote;
  }, [sendVoiceNote]);

  useEffect(() => {
    if (!shouldAutoSendVoiceRef.current) return;
    const pendingPayload = pendingVoicePayloadRef.current;
    if (!pendingPayload?.blob && (voiceRecordingState !== "preview" || !voiceBlob)) return;

    shouldAutoSendVoiceRef.current = false;
    sendVoiceNote(pendingPayload);
  }, [sendVoiceNote, voiceBlob, voiceRecordingState]);

  const sendMessage = async () => {
    const messageBody = String(draft || "").trim();
    const matchId = Number(selectedMatchId || 0);
    if (!messageBody || !matchId || sending || isCurrentConversationActionBlocked) return;
    if (voiceRecordingState === "recording" || voiceRecordingState === "processing" || isVoiceSending) return;

    const editingId = Number(editingMessageId || 0);
    if (editingId > 0) {
      setSending(true);

      const csrfToken = getCookieValue("csrftoken");
      try {
        const response = await fetch(`${API_BASE}/chat/messages/${editingId}/edit/`, {
          method: "PATCH",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            ...(csrfToken ? { "X-CSRFToken": csrfToken } : {}),
          },
          body: JSON.stringify({ body: messageBody }),
        });
        const data = await response.json().catch(() => ({}));

        if (safelyHandleAuthFailure(response.status, data?.detail)) {
          return;
        }

        if (!response.ok || !data?.id) {
          throw new Error(typeof data?.detail === "string" ? data.detail : "Unable to edit message right now.");
        }

        setMessages((prev) =>
          prev.map((item) =>
            Number(item?.id || 0) === editingId ? { ...item, body: data.body, is_edited_local: true } : item
          )
        );
        setDraft("");
        setEditingMessageId(null);
        setMessagesError("");
        setOpenMessageMenuId(null);
        setHoveredMessageId(null);
        loadInbox({ showLoader: false });
      } catch (err) {
        setMessagesError(err.message || "Unable to edit message right now.");
      } finally {
        setSending(false);
      }
      return;
    }

    const tempMessageId = -Date.now();
    const optimisticMessage = {
      id: tempMessageId,
      sender: meId || Number(authUser?.id || 0) || 0,
      sender_username: String(authUser?.username || "you"),
      sender_display_name: String(authUser?.username || "You"),
      sender_avatar_url: "",
      body: messageBody,
      created_at: new Date().toISOString(),
      read_at: null,
      pending: true,
    };

    setDraft("");
    setMessages((prev) => [...prev, optimisticMessage]);
    setConversations((prev) =>
      prev.map((item) => {
        if (Number(item.match_id) !== matchId) return item;
        return {
          ...item,
          last_message_body: messageBody,
          last_message_sender_id: Number(optimisticMessage.sender || meId),
          last_message_created_at: optimisticMessage.created_at,
          my_sent_count: Number(item?.my_sent_count || 0) + 1,
        };
      })
    );
    setMessagesError("");

    const csrfToken = getCookieValue("csrftoken");
    try {
      const response = await fetch(`${API_BASE}/chat/matches/${matchId}/messages/send/`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(csrfToken ? { "X-CSRFToken": csrfToken } : {}),
        },
        body: JSON.stringify({ body: messageBody }),
      });
      const data = await response.json().catch(() => ({}));

      if (safelyHandleAuthFailure(response.status, data?.detail)) {
        return;
      }

      const normalizedCode = String(data?.code || "").trim().toLowerCase();
      const normalizedDetail = String(data?.detail || "").trim().toLowerCase();
      const freeLimitReached =
        response.status === 403 &&
        (normalizedCode === "free_message_limit" ||
          normalizedCode === "free_message_limit_reached" ||
          normalizedDetail.includes("free plan allows only 3 messages"));
      if (freeLimitReached) {
        const targetName =
          String(activeConversation?.other_display_name || "").trim() ||
          String(activeConversation?.other_username || "").trim() ||
          "this member";
        setMessagesError("");
        setUpgradeModalTargetName(targetName);
        setIsUpgradeModalOpen(true);
        setShowInlinePremiumCta(false);
        setInlinePremiumCtaMatchId(null);
        setLockIntroMatchId(null);
        setBlockedConversationIds((prev) => {
          if (prev.some((id) => Number(id) === matchId)) {
            return prev;
          }
          return [...prev, matchId];
        });
        return;
      }

      const isBlockedByOther = response.status === 403 && normalizedCode === "chat_blocked_by_other";
      const isBlockedByMe = response.status === 403 && normalizedCode === "chat_blocked_by_me";
      if (isBlockedByOther || isBlockedByMe) {
        if (isBlockedByOther) {
          setBlockedByOtherConversationIds((prev) => normalizeMatchIds([...prev, matchId]));
        }
        if (isBlockedByMe) {
          setUserBlockedConversationIds((prev) => normalizeMatchIds([...prev, matchId]));
        }
        setMessagesError(typeof data?.detail === "string" ? data.detail : "Messaging is blocked for this chat.");
        loadInbox({ showLoader: false });
        return;
      }

      if (!response.ok || !data?.id) {
        throw new Error(typeof data?.detail === "string" ? data.detail : "Unable to send message.");
      }

      setMessages((prev) => {
        let hasSwapped = false;
        const next = prev.map((item) => {
          if (Number(item?.id || 0) !== tempMessageId) {
            return item;
          }
          hasSwapped = true;
          return data;
        });

        if (hasSwapped) {
          return next;
        }

        if (next.some((item) => Number(item?.id || 0) === Number(data.id || 0))) {
          return next;
        }

        return [...next, data];
      });
      setConversations((prev) =>
        prev.map((item) => {
          if (Number(item.match_id) !== matchId) return item;
          return {
            ...item,
            last_message_body: data.body,
            last_message_sender_id: Number(data.sender || meId),
            last_message_created_at: data.created_at,
            my_sent_count: Number(data?.my_sent_count || item?.my_sent_count || 0),
            free_limit: Number(data?.free_limit || item?.free_limit || 3),
            free_limit_reached: Boolean(data?.free_limit_reached_after_send || item?.free_limit_reached),
          };
        })
      );

      const reachedAfterSend = Boolean(data?.free_limit_reached_after_send);
      if (reachedAfterSend) {
        const targetName =
          String(activeConversation?.other_display_name || "").trim() ||
          String(activeConversation?.other_username || "").trim() ||
          "this member";

        setUpgradeModalTargetName(targetName);
        setIsUpgradeModalOpen(true);
        setShowInlinePremiumCta(false);
        setInlinePremiumCtaMatchId(null);
        setLockIntroMatchId(null);
        setBlockedConversationIds((prev) => {
          if (prev.some((id) => Number(id) === matchId)) {
            return prev;
          }
          return [...prev, matchId];
        });
      }
    } catch (err) {
      setMessagesError(err.message || "Unable to send message.");
      setMessages((prev) => prev.filter((item) => Number(item?.id || 0) !== tempMessageId));
      if (!String(draft || "").trim()) {
        setDraft(messageBody);
      }
    } finally {
      setSending(false);
    }
  };

  const openHomeAction = (action) => {
    setIsNotificationsOpen(false);
    setIsProfileMenuOpen(false);
    setIsFavouritesMenuOpen(false);
    const safeAction = String(action || "").trim().toLowerCase();
    if (!safeAction) {
      onBack?.();
      return;
    }

    window.history.pushState({}, "", `/?action=${encodeURIComponent(safeAction)}`);
    window.dispatchEvent(new PopStateEvent("popstate"));
    window.scrollTo({ top: 0, behavior: "auto" });
  };

  const navigateInApp = (path) => {
    setIsNotificationsOpen(false);
    setIsProfileMenuOpen(false);
    setIsFavouritesMenuOpen(false);
    window.history.pushState({}, "", path);
    window.dispatchEvent(new PopStateEvent("popstate"));
    window.scrollTo({ top: 0, behavior: "auto" });
  };

  const resolveOwnProfileId = async () => {
    const existingUserId = Number(selfProfile?.userId || authUser?.id || 0);
    if (Number.isInteger(existingUserId) && existingUserId > 0) {
      return existingUserId;
    }

    try {
      const response = await fetch(`${API_BASE}/accounts/me/profile/`, {
        method: "GET",
        credentials: "include",
      });
      const data = await response.json().catch(() => ({}));

      if (safelyHandleAuthFailure(response.status, data?.detail)) {
        return 0;
      }
      if (!response.ok) {
        return 0;
      }

      const resolvedUserId = Number(data?.id || 0);
      if (!Number.isInteger(resolvedUserId) || resolvedUserId <= 0) {
        return 0;
      }

      const username = String(data?.username || selfProfile?.username || authUser?.username || "").trim();
      const displayName = String(data?.display_name || "").trim() || username || "You";
      const avatarUrl = String(data?.avatar_url || selfProfile?.avatarUrl || "").trim();

      setSelfProfile({
        userId: resolvedUserId,
        username,
        displayName,
        avatarUrl,
      });

      return resolvedUserId;
    } catch {
      return 0;
    }
  };

  const openOwnProfileFromMessages = async () => {
    setIsNotificationsOpen(false);
    setIsProfileMenuOpen(false);
    setIsFavouritesMenuOpen(false);

    const myUserId = await resolveOwnProfileId();
    if (!Number.isInteger(myUserId) || myUserId <= 0) {
      return;
    }

    const ownProfilePath = buildProfileRoutePath(myUserId, selfProfile?.username || authUser?.username);
    if (!ownProfilePath) {
      return;
    }

    window.history.pushState({}, "", ownProfilePath);
    window.dispatchEvent(new PopStateEvent("popstate"));
    window.scrollTo({ top: 0, behavior: "auto" });
  };

  const openFavouriteProfileFromMessages = (userId, username = "") => {
    const resolvedUserId = Number(userId || 0);
    if (!Number.isInteger(resolvedUserId) || resolvedUserId <= 0) {
      return;
    }

    setIsNotificationsOpen(false);
    setIsProfileMenuOpen(false);
    setIsFavouritesMenuOpen(false);

    const profilePath = buildProfileRoutePath(resolvedUserId, username);
    if (!profilePath) {
      return;
    }

    window.history.pushState({}, "", profilePath);
    window.dispatchEvent(new PopStateEvent("popstate"));
    window.scrollTo({ top: 0, behavior: "auto" });
  };

  const openFavouriteConversationFromMessages = (matchId) => {
    const resolvedMatchId = Number(matchId || 0);
    if (!Number.isInteger(resolvedMatchId) || resolvedMatchId <= 0) {
      return;
    }

    setIsNotificationsOpen(false);
    setIsProfileMenuOpen(false);
    setIsFavouritesMenuOpen(false);
    setSelectedMatchId(resolvedMatchId);
  };

  const closeUpgradeModal = () => {
    setIsUpgradeModalOpen(false);
  };

  const handleUpgradeNotNow = () => {
    const currentMatchId = Number(selectedMatchId || 0);
    setIsUpgradeModalOpen(false);

    if (!currentMatchId) {
      setShowInlinePremiumCta(true);
      return;
    }

    setShowInlinePremiumCta(false);
    setInlinePremiumCtaMatchId(null);
    setLockIntroMatchId(currentMatchId);

    if (premiumCtaRevealTimerRef.current) {
      window.clearTimeout(premiumCtaRevealTimerRef.current);
    }

    premiumCtaRevealTimerRef.current = window.setTimeout(() => {
      setLockIntroMatchId(null);
      setInlinePremiumCtaMatchId(currentMatchId);
      setShowInlinePremiumCta(true);
      premiumCtaRevealTimerRef.current = null;
    }, 950);
  };

  const openPremiumFromFooterCta = () => {
    openHomeAction("premium-membership");
  };

  const handleDeleteCurrentConversation = async () => {
    const matchId = Number(activeConversation?.match_id || 0);
    if (!matchId) return;

    const targetName =
      String(activeConversation?.other_display_name || "").trim() ||
      String(activeConversation?.other_username || "").trim() ||
      "this chat";

    setIsConversationActionsOpen(false);
    setConversationConfirm({
      type: "delete-chat",
      matchId,
      targetName,
    });
  };

  const closeConversationConfirm = () => {
    setConversationConfirm(null);
  };

  const confirmDeleteCurrentConversation = async () => {
    const matchId = Number(conversationConfirm?.matchId || 0);
    if (!matchId) return;

    const csrfToken = getCookieValue("csrftoken");
    try {
      const response = await fetch(`${API_BASE}/chat/matches/${matchId}/delete/`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(csrfToken ? { "X-CSRFToken": csrfToken } : {}),
        },
        body: JSON.stringify({}),
      });

      const data = await response.json().catch(() => ({}));

      if (safelyHandleAuthFailure(response.status, data?.detail)) {
        return;
      }

      if (!response.ok) {
        throw new Error(typeof data?.detail === "string" ? data.detail : "Unable to delete chat right now.");
      }

      const remainingConversations = conversations.filter((item) => Number(item?.match_id || 0) !== matchId);
      setConversations(remainingConversations);
      setSelectedMatchId(remainingConversations.length > 0 ? Number(remainingConversations[0].match_id) : null);
      setMessages([]);
      setDraft("");
      setMessagesError("");
      setUserBlockedConversationIds((prev) => prev.filter((id) => Number(id) !== matchId));
      setBlockedByOtherConversationIds((prev) => prev.filter((id) => Number(id) !== matchId));
      setBlockedConversationIds((prev) => prev.filter((id) => Number(id) !== matchId));
      setShowInlinePremiumCta(false);
      setInlinePremiumCtaMatchId(null);
      setLockIntroMatchId(null);
      loadInbox({ showLoader: false });
      closeConversationConfirm();
    } catch (err) {
      setMessagesError(err.message || "Unable to delete chat right now.");
    }
  };

  const handleToggleBlockCurrentConversation = async () => {
    const matchId = Number(activeConversation?.match_id || 0);
    if (!matchId) return;

    const targetName =
      String(activeConversation?.other_display_name || "").trim() ||
      String(activeConversation?.other_username || "").trim() ||
      "this user";

    setIsConversationActionsOpen(false);
    setConversationConfirm({
      type: isCurrentConversationBlockedByMe ? "unblock-chat" : "block-chat",
      matchId,
      targetName,
    });
  };

  const confirmToggleBlockConversation = async () => {
    const matchId = Number(conversationConfirm?.matchId || 0);
    if (!matchId) return;

    const csrfToken = getCookieValue("csrftoken");
    try {
      const response = await fetch(`${API_BASE}/chat/matches/${matchId}/block/`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(csrfToken ? { "X-CSRFToken": csrfToken } : {}),
        },
        body: JSON.stringify({}),
      });
      const data = await response.json().catch(() => ({}));

      if (safelyHandleAuthFailure(response.status, data?.detail)) {
        return;
      }

      if (!response.ok) {
        throw new Error(typeof data?.detail === "string" ? data.detail : "Unable to update block status.");
      }

      const nextBlockedByMe = Boolean(data?.is_blocked_by_me);
      const nextBlockedByOther = Boolean(data?.is_blocked_by_other);

      setConversations((prev) =>
        prev.map((item) => {
          if (Number(item?.match_id || 0) !== matchId) return item;
          return {
            ...item,
            is_blocked_by_me: nextBlockedByMe,
            is_blocked_by_other: nextBlockedByOther,
          };
        })
      );

      setUserBlockedConversationIds((prev) => {
        if (!nextBlockedByMe) {
          return prev.filter((id) => Number(id) !== matchId);
        }
        return normalizeMatchIds([...prev, matchId]);
      });

      setBlockedByOtherConversationIds((prev) => {
        if (!nextBlockedByOther) {
          return prev.filter((id) => Number(id) !== matchId);
        }
        return normalizeMatchIds([...prev, matchId]);
      });

      if (nextBlockedByMe) {
        setDraft("");
      }
      setMessagesError("");
      loadInbox({ showLoader: false });
      closeConversationConfirm();
    } catch (err) {
      setMessagesError(err.message || "Unable to update block status.");
    }
  };

  return (
    <main
      className="bg-matte bg-grain px-3 pb-[calc(env(safe-area-inset-bottom)+0.5rem)] pt-2 text-white sm:px-4 sm:pb-3 sm:pt-3"
      style={{
        height: "var(--app-height, 100dvh)",
        minHeight: "var(--app-height, 100dvh)",
        maxHeight: "var(--app-height, 100dvh)",
        overflow: "hidden",
        position: "relative",
      }}
    >
      <section className="mx-auto h-full w-full">
        <AnimatePresence>
          {floatingNotification ? (
            (() => {
              const floatingUiMeta = getFloatingNotificationUiMeta(floatingNotification);
              return (
                <motion.div
                  initial={{ opacity: 0, y: -10, x: 0, scale: 0.96 }}
                  animate={
                    floatingNotificationPhase === "flying"
                      ? { opacity: 0, x: 190, y: -120, scale: 0.35 }
                      : { opacity: 1, y: 0, x: 0, scale: 1 }
                  }
                  exit={{ opacity: 0, y: -8, scale: 0.95 }}
                  transition={
                    floatingNotificationPhase === "flying"
                      ? { duration: 0.75, ease: "easeInOut" }
                      : { duration: 0.22, ease: "easeOut" }
                  }
                  className="pointer-events-none fixed left-3 right-3 top-24 z-[190] mx-auto w-[min(340px,calc(100vw-1.5rem))] rounded-xl border p-3 backdrop-blur-sm sm:left-auto sm:right-6 sm:mx-0"
                  style={{
                    borderColor: floatingUiMeta.borderColor,
                    background: floatingUiMeta.background,
                    boxShadow: floatingUiMeta.glow,
                  }}
                >
                  <p className="text-xs font-semibold uppercase tracking-[0.12em]" style={{ color: floatingUiMeta.titleColor }}>
                    {floatingUiMeta.title}
                  </p>
                  <p className="mt-1 max-w-full whitespace-normal break-words text-sm leading-relaxed text-white/90">{floatingNotification.message}</p>
                </motion.div>
              );
            })()
          ) : null}
        </AnimatePresence>

        <div className="flex h-full flex-col rounded-2xl border border-white/15 bg-[#0a1222]/88 shadow-[0_0_40px_rgba(10,176,255,0.14)] backdrop-blur-xl">
          <div className="flex flex-wrap items-center gap-2 border-b border-white/10 bg-gradient-to-r from-[#09172a] via-[#122845] to-[#211336] px-3 py-2.5 sm:px-4 sm:py-3">
            <img loading="lazy" decoding="async" src={navLogo} alt="Hartsy" className="order-1 h-10 w-auto sm:h-12" />

            <div className="order-3 w-full overflow-x-auto whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:order-2 md:w-auto md:flex-1 md:px-2">
              <div className="inline-flex min-w-max items-center justify-center gap-0.5 text-white md:justify-start">
                <button
                  type="button"
                  onClick={() => openHomeAction("now-online")}
                  className="relative shrink-0 rounded-xl px-2 py-1.5 text-xs font-semibold text-[rgba(255,255,255,0.78)] transition duration-200 hover:text-white sm:px-2.5 sm:py-2 sm:text-sm lg:px-3 lg:text-base xl:px-3.5 xl:text-lg"
                >
                  Hartsy Members
                </button>
                <button
                  type="button"
                  onClick={() => openHomeAction("search")}
                  className="relative shrink-0 rounded-xl px-2 py-1.5 text-xs font-semibold text-[rgba(255,255,255,0.78)] transition duration-200 hover:text-white sm:px-2.5 sm:py-2 sm:text-sm lg:px-3 lg:text-base xl:px-3.5 xl:text-lg"
                >
                  Search
                </button>
                <button
                  type="button"
                  onClick={() => openHomeAction("matches")}
                  className="relative shrink-0 rounded-xl px-2 py-1.5 text-xs font-semibold text-[rgba(255,255,255,0.78)] transition duration-200 hover:text-white sm:px-2.5 sm:py-2 sm:text-sm lg:px-3 lg:text-base xl:px-3.5 xl:text-lg"
                >
                  Matches
                </button>
                <button
                  type="button"
                  onClick={() => openHomeAction("views")}
                  className="relative shrink-0 rounded-xl px-2 py-1.5 text-xs font-semibold text-[rgba(255,255,255,0.78)] transition duration-200 hover:text-white sm:px-2.5 sm:py-2 sm:text-sm lg:px-3 lg:text-base xl:px-3.5 xl:text-lg"
                >
                  Views
                </button>
                <button
                  type="button"
                  className="relative shrink-0 rounded-xl px-2 py-1.5 text-xs font-semibold text-white transition duration-200 sm:px-2.5 sm:py-2 sm:text-sm lg:px-3 lg:text-base xl:px-3.5 xl:text-lg"
                >
                  <span className="absolute inset-0 -z-10 rounded-xl border border-[#0ab0ff]/45 bg-gradient-to-r from-[#0ab0ff]/25 to-[#ff4f9d]/20 shadow-[0_0_18px_rgba(10,176,255,0.25)]" />
                  <span className="absolute bottom-0 left-3 right-3 h-[2px] rounded-full bg-[#9fdcff] shadow-[0_0_10px_rgba(159,220,255,0.85)]" />
                  Messages
                </button>
                <button
                  type="button"
                  onClick={() => openHomeAction("premium-membership")}
                  className="shrink-0 rounded-xl border px-2 py-1.5 text-xs font-semibold transition duration-200 hover:brightness-110 sm:px-2.5 sm:py-2 sm:text-sm lg:px-3 lg:text-base xl:px-3.5 xl:text-lg"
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
              </div>
            </div>

            <div className="order-2 ml-auto flex items-center gap-2 md:order-3">
              <div ref={notificationsMenuRef} className="relative">
                <button
                  type="button"
                  aria-label="Notifications"
                  title="Notifications"
                  onClick={() => {
                    setIsNotificationsOpen((prev) => !prev);
                    loadNotifications({ showLoader: true });
                  }}
                  className="relative rounded-xl border border-white/20 bg-white/5 p-1.5 text-white/80 transition hover:-translate-y-0.5 hover:border-[#0ab0ff]/45 hover:text-[#9fdcff]"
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

                {isNotificationsOpen ? (
                  <div className="absolute right-0 top-[calc(100%+8px)] z-[170] w-[330px] rounded-xl border border-white/15 bg-[#0a1222]/95 p-3 shadow-[0_0_24px_rgba(10,176,255,0.2)]">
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
                        {notifications.map((item) => (
                          <div key={item.id} className="rounded-lg border border-white/10 bg-white/[0.03] p-2.5">
                            <p className="max-w-full whitespace-normal break-words text-xs leading-relaxed text-white/85">{item.message}</p>
                            <div className="mt-2 flex items-center justify-between gap-2">
                              <span className="text-[11px] text-white/50">{item.is_read ? "Read" : "Unread"}</span>
                              {!item.is_read ? (
                                <button
                                  type="button"
                                  onClick={() => markNotificationAsRead(item.id)}
                                  className="rounded-md border border-[#0ab0ff]/35 bg-[#0ab0ff]/10 px-2 py-1 text-[11px] text-[#9fdcff] transition hover:bg-[#0ab0ff]/20"
                                >
                                  Mark as read
                                </button>
                              ) : null}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : null}
              </div>

              <div ref={favouritesMenuRef} className="relative">
                <button
                  type="button"
                  aria-label="Favourites"
                  title="Favourites"
                  onClick={() => openHomeAction("favourites")}
                  className="relative rounded-xl border border-white/20 bg-white/5 p-1.5 text-white/80 transition hover:-translate-y-0.5 hover:border-[#ff4f9d]/45 hover:text-[#ffd5e8]"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M12 20s-6.5-4.25-8.5-7.25A5 5 0 0 1 12 6a5 5 0 0 1 8.5 6.75C18.5 15.75 12 20 12 20Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
                  </svg>
                  {favouritesCount > 0 ? (
                    <span className="absolute -right-1 -top-1 min-w-[16px] rounded-full bg-[#ff4f9d] px-1 text-center text-[10px] font-semibold text-white">
                      {favouritesCount > 9 ? "9+" : favouritesCount}
                    </span>
                  ) : null}
                </button>

                <AnimatePresence>
                  {isFavouritesMenuOpen ? (
                    <motion.div
                      initial={{ opacity: 0, y: -8, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -8, scale: 0.96 }}
                      transition={{ duration: 0.2, ease: "easeOut" }}
                      className="absolute right-0 top-[calc(100%+8px)] z-[170] w-[320px] rounded-xl border border-white/15 bg-[#0a1222]/95 p-3 shadow-[0_0_22px_rgba(255,79,157,0.22)]"
                    >
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <p className="text-xs uppercase tracking-[0.14em] text-white/55">Favourites</p>
                        <span className="rounded-full border border-[#ff4f9d]/45 bg-[#ff4f9d]/12 px-2 py-0.5 text-[11px] font-semibold text-[#ffd5e8]">
                          {favouritesCount}
                        </span>
                      </div>

                      {visibleFavouriteMenuItems.length === 0 ? (
                        <p className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-white/70">
                          No favourites yet.
                        </p>
                      ) : (
                        <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                          {visibleFavouriteMenuItems.map(({ userId, conversation }) => {
                            const isNameMasked =
                              conversation && blockedByOtherConversationIdSet.has(Number(conversation?.match_id || 0));
                            const displayName = isNameMasked
                              ? "Hartsy User"
                              : String(conversation?.other_display_name || conversation?.other_username || "").trim() ||
                                `Member ${userId}`;
                            const handleText = String(conversation?.other_username || "").trim();

                            return (
                              <div key={userId} className="rounded-lg border border-white/10 bg-white/[0.03] p-2.5">
                                <p className="text-sm font-semibold text-white/90">{displayName}</p>
                                <p className="mt-0.5 text-[11px] text-white/60">
                                  {handleText && !isNameMasked ? `@${handleText}` : `User ID: ${userId}`}
                                </p>

                                <div className="mt-2 flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => openFavouriteProfileFromMessages(userId, conversation?.other_username)}
                                    className="rounded-md border border-[#0ab0ff]/40 bg-[#0ab0ff]/12 px-2.5 py-1.5 text-[11px] font-semibold text-[#cdeeff] transition hover:bg-[#0ab0ff]/22"
                                  >
                                    Open Profile
                                  </button>

                                  {conversation ? (
                                    <button
                                      type="button"
                                      onClick={() => openFavouriteConversationFromMessages(conversation.match_id)}
                                      className="rounded-md border border-[#ff4f9d]/40 bg-[#ff4f9d]/12 px-2.5 py-1.5 text-[11px] font-semibold text-[#ffd7ea] transition hover:bg-[#ff4f9d]/22"
                                    >
                                      Open Chat
                                    </button>
                                  ) : null}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              </div>

              <div ref={profileMenuRef} className="relative flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Settings"
                  title="Settings"
                  onClick={() => openHomeAction("settings")}
                  className="rounded-xl border border-white/20 bg-white/5 p-1.5 text-white/80 transition hover:-translate-y-0.5 hover:border-[#0ab0ff]/45 hover:text-[#9fdcff]"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M12 8.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7Z" stroke="currentColor" strokeWidth="1.7" />
                    <path d="m19.4 15.5 1.1 1.9-2 3.4-2.1-.6a8.6 8.6 0 0 1-1.7 1l-.4 2.2H9.7l-.4-2.2a8.6 8.6 0 0 1-1.7-1l-2.1.6-2-3.4 1.1-1.9a8.9 8.9 0 0 1 0-2.1L3.5 11.5l2-3.4 2.1.6a8.6 8.6 0 0 1 1.7-1l.4-2.2h4.6l.4 2.2a8.6 8.6 0 0 1 1.7 1l2.1-.6 2 3.4-1.1 1.9c.1.7.1 1.4 0 2.1Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
                  </svg>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsNotificationsOpen(false);
                    setIsProfileMenuOpen((prev) => !prev);
                  }}
                  className="ml-0.5 flex h-8 w-8 items-center justify-center rounded-full border border-[#0ab0ff]/40 bg-[#0ab0ff]/15 text-xs font-semibold text-[#9fdcff] shadow-[0_0_15px_rgba(10,176,255,0.25)]"
                  title="Open profile options"
                  aria-label="Open profile options"
                >
                  <img loading="lazy" decoding="async"
                    src={selfAvatarSrc}
                    alt={selfProfile.displayName || "You"}
                    onError={(event) => {
                      event.currentTarget.onerror = null;
                      event.currentTarget.src = DEFAULT_PROFILE_PFP;
                    }}
                    className="h-full w-full rounded-full object-cover"
                  />
                </button>

                <AnimatePresence>
                  {isProfileMenuOpen ? (
                    <motion.div
                      initial={{ opacity: 0, y: -8, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -8, scale: 0.96 }}
                      transition={{ duration: 0.2, ease: "easeOut" }}
                      className="absolute right-0 top-[calc(100%+8px)] z-[170] w-64 rounded-xl border border-white/15 bg-[#0a1222]/95 p-3 shadow-[0_0_22px_rgba(10,176,255,0.2)]"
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
                          onClick={() => navigateInApp("/bhavin_rich2026")}
                          className="mt-3 w-full rounded-lg border border-[#34d399]/45 bg-[#34d399]/14 px-3 py-2 text-sm font-semibold text-[#bdf7df] transition hover:bg-[#34d399]/24"
                        >
                          Admin Panel
                        </button>
                      ) : null}

                      <button
                        type="button"
                        onClick={openOwnProfileFromMessages}
                        className="mt-2 w-full rounded-lg border border-white/20 bg-white/[0.04] px-3 py-2 text-sm font-semibold text-white/85 transition hover:border-[#0ab0ff]/45 hover:text-[#bfe9ff]"
                      >
                        My Profile
                      </button>

                      <button
                        type="button"
                        onClick={() => navigateInApp("/my-subscriptions")}
                        className="mt-2 w-full rounded-lg border border-[#f5d28a]/45 bg-[#f5d28a]/12 px-3 py-2 text-sm font-semibold text-[#ffe8b6] transition hover:bg-[#f5d28a]/22"
                      >
                        My Subscriptions
                      </button>

                      <button
                        type="button"
                        onClick={() => navigateInApp("/contact-us")}
                        className="mt-2 w-full rounded-lg border border-[#0ab0ff]/40 bg-[#0ab0ff]/12 px-3 py-2 text-sm font-semibold text-[#d2f1ff] transition hover:bg-[#0ab0ff]/22"
                      >
                        Contact Us
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setIsProfileMenuOpen(false);
                          onLogout?.();
                        }}
                        className="mt-2 w-full rounded-lg border border-[#ff4f9d]/40 bg-[#ff4f9d]/12 px-3 py-2 text-sm font-semibold text-[#ffd5e8] transition hover:bg-[#ff4f9d]/22"
                      >
                        Logout
                      </button>
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              </div>
            </div>
          </div>

          <div
            className={`h-full min-h-0 flex-1 ${isMobileLayout ? "flex flex-col overflow-hidden" : "grid grid-cols-1 grid-rows-1 xl:grid-cols-[200px_minmax(0,1fr)_200px]"} gap-3 p-2 sm:gap-4 sm:p-3`}
            style={
              isMobileLayout
                ? { height: "100%", minHeight: 0, flex: "1 1 0", overflow: "hidden" }
                : undefined
            }
          >
            <aside className="hidden 2xl:flex 2xl:justify-center">
              <ConversionSidebar
                variant="messages"
                showBoostCard={false}
                onBoostNow={() => {
                  if (typeof onOpenBoostPlans === "function") {
                    onOpenBoostPlans();
                    return;
                  }
                  onOpenPremium?.();
                }}
                onUnlockViews={() => onOpenPremium?.()}
              />
            </aside>

            <div
              ref={chatLayoutRef}
              data-chat-layout
              className={`relative h-full min-h-0 flex-1 items-stretch overflow-hidden rounded-xl border border-white/10 bg-black/18 grid grid-cols-1 grid-rows-1 ${
                isDraggingSidebar ? "" : "transition-[grid-template-columns] duration-300"
              }`}
              style={
                isNarrowLayout
                  ? { gridTemplateColumns: "1fr" }
                  : shouldShowChatPanel
                    ? {
                        gridTemplateColumns: `${
                          isChatsPanelCompressed
                            ? 88
                            : window.innerWidth < 1280
                              ? 280
                              : chatsPanelWidth
                        }px 1fr`,
                      }
                    : {
                        gridTemplateColumns: "1fr",
                      }
              }
            >
            <aside
              className={`flex min-h-0 flex-col self-stretch border-b border-white/10 bg-black/22 transition-all duration-300 ease-out lg:border-b-0 lg:border-r lg:border-white/10 ${
                isNarrowLayout ? "absolute inset-0" : "relative"
              } ${chatsPanelVisibilityClass}`}
            >
              {!isMobileLayout && !isChatsPanelCompressed ? (
                <div
                  onMouseDown={startSidebarDrag}
                  className="absolute bottom-0 right-0 top-0 z-[160] w-1.5 translate-x-1/2 cursor-col-resize transition-colors hover:bg-[#0ab0ff]/40 active:bg-[#0ab0ff]/60"
                  aria-hidden="true"
                />
              ) : null}
              <div className={`flex items-center justify-between gap-2 border-b border-white/10 ${isMobileLayout ? "px-4 py-4" : "px-3 py-3"}`}>
                <p className="text-xs uppercase tracking-[0.14em] text-white/55">Chats</p>
                <button
                  type="button"
                  onClick={() => setIsChatsPanelCompressed((prev) => !prev)}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/20 bg-white/5 text-white/75 transition hover:border-[#0ab0ff]/45 hover:text-[#9fdcff]"
                  title={isChatsPanelCompressed ? "Expand chats panel" : "Compress chats panel"}
                  aria-label={isChatsPanelCompressed ? "Expand chats panel" : "Compress chats panel"}
                >
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    className={`transition-transform duration-300 ${isChatsPanelCompressed ? "rotate-180" : ""}`}
                    aria-hidden="true"
                  >
                    <path d="m9 6 6 6-6 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              </div>

              {inboxLoading ? (
                <p className="px-3 pb-3 text-sm text-white/70">Loading chats...</p>
              ) : inboxError ? (
                <p className="mx-3 mb-3 rounded-lg border border-[#ff6b6b]/45 bg-[#ff6b6b]/10 px-3 py-2 text-xs text-[#ffd1d1]">{inboxError}</p>
              ) : conversations.length === 0 ? (
                isChatsRailMode ? (
                  <div className="px-2 pb-3">
                    <div
                      className="flex h-12 w-full items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] text-white/60"
                      title="No conversations yet"
                      aria-label="No conversations yet"
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                        <path d="M5 6.5h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H9l-4 3v-3.1a2 2 0 0 1-2-1.9v-7a2 2 0 0 1 2-2Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
                        <path d="M8 11h8M8 14h5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                      </svg>
                    </div>
                  </div>
                ) : (
                  <p className="px-3 pb-3 text-sm text-white/70">No conversations yet. Match first to start chatting.</p>
                )
              ) : (
                <div className={`min-h-0 flex-1 space-y-1 overflow-y-auto pb-2 ${isChatsRailMode ? "px-1.5" : isMobileLayout ? "px-3" : "px-2"}`}>
                  {conversations.map((conversation) => {
                    const isActive = Number(conversation.match_id) === Number(selectedMatchId);
                    const isBlockedByOtherConversation = blockedByOtherConversationIdSet.has(Number(conversation.match_id || 0));
                    const isOnline = isBlockedByOtherConversation ? false : isConversationOnline(conversation);
                    const unreadCount = Number(conversation.unread_count || 0);
                    const preview = String(conversation.last_message_body || "").trim() || "Say hi and start the vibe.";
                    const conversationDisplayName = isBlockedByOtherConversation
                      ? "Hartsy User"
                      : conversation.other_display_name || conversation.other_username || "Unknown";
                    return (
                      <button
                        key={conversation.match_id}
                        type="button"
                        onClick={() => {
                          setSelectedMatchId(Number(conversation.match_id));
                          if (isNarrowLayout) {
                            setIsChatsPanelCompressed(true);
                          }
                        }}
                        className={`w-full rounded-xl border p-2 transition ${isChatsRailMode ? "flex items-center justify-center" : "text-left"}`}
                        style={{
                          borderColor: isActive ? "rgba(10,176,255,0.62)" : "rgba(255,255,255,0.12)",
                          background: isActive ? "rgba(10,176,255,0.2)" : "rgba(255,255,255,0.02)",
                        }}
                      >
                        {isChatsRailMode ? (
                          <div className="relative">
                            <img loading="lazy" decoding="async"
                              src={resolveProfileAvatar(conversation.other_avatar_url)}
                              alt={conversationDisplayName}
                              onError={(event) => {
                                event.currentTarget.onerror = null;
                                event.currentTarget.src = DEFAULT_PROFILE_PFP;
                              }}
                              className={`h-11 w-11 rounded-full object-cover ${isBlockedByOtherConversation ? "blur-[3px] saturate-0" : ""}`}
                            />
                            <span
                              className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border border-[#0a1222]"
                              style={{
                                background: isOnline ? "#34d399" : "rgba(255,255,255,0.45)",
                                boxShadow: isOnline
                                  ? "0 0 10px rgba(52,211,153,0.8)"
                                  : "0 0 10px rgba(255,255,255,0.2)",
                              }}
                            />
                            {unreadCount > 0 ? (
                              <span className="absolute -right-1.5 -top-1.5 inline-flex min-w-[18px] items-center justify-center rounded-full bg-[#ff4f9d] px-1.5 text-[10px] font-bold text-white">
                                {unreadCount > 99 ? "99+" : unreadCount}
                              </span>
                            ) : null}
                          </div>
                        ) : (
                          <div className="flex items-start gap-2.5">
                            <div className="relative">
                              <img loading="lazy" decoding="async"
                                src={resolveProfileAvatar(conversation.other_avatar_url)}
                                alt={conversationDisplayName}
                                onError={(event) => {
                                  event.currentTarget.onerror = null;
                                  event.currentTarget.src = DEFAULT_PROFILE_PFP;
                                }}
                                className={`h-11 w-11 rounded-full object-cover ${isBlockedByOtherConversation ? "blur-[3px] saturate-0" : ""}`}
                              />
                              <span
                                className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border border-[#0a1222]"
                                style={{
                                  background: isOnline ? "#34d399" : "rgba(255,255,255,0.45)",
                                  boxShadow: isOnline
                                    ? "0 0 10px rgba(52,211,153,0.8)"
                                    : "0 0 10px rgba(255,255,255,0.2)",
                                }}
                              />
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <p className="truncate text-sm font-semibold text-white">
                                  {conversationDisplayName}
                                </p>
                                <span className="ml-auto shrink-0 whitespace-nowrap text-[11px] text-white/55">{formatConversationTime(conversation.last_message_created_at)}</span>
                              </div>
                              <p className="mt-0.5 line-clamp-1 text-xs text-white/72">{preview}</p>
                              <p className="mt-0.5 text-[11px] text-white/52">{isOnline ? "Online" : "Offline"}</p>
                            </div>

                            {unreadCount > 0 ? (
                              <span className="inline-flex min-w-[18px] items-center justify-center rounded-full bg-[#ff4f9d] px-1.5 text-[10px] font-bold text-white">
                                {unreadCount > 99 ? "99+" : unreadCount}
                              </span>
                            ) : null}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </aside>

            {shouldShowChatPanel ? (
              <section
                data-chat-panel
                className={`flex h-full min-h-0 flex-1 flex-col overflow-hidden self-stretch transition-all duration-300 ease-out ${
                  isNarrowLayout ? "absolute inset-0" : "relative"
                } ${chatPanelVisibilityClass}`}
                style={
                  isMobileLayout
                    ? { height: "100%", minHeight: 0, flex: "1 1 0", overflow: "hidden" }
                    : undefined
                }
              >
              {!activeConversation ? (
                <div className="flex min-h-0 flex-1 flex-col">
                  <div className="m-auto max-w-md rounded-2xl border border-white/12 bg-white/[0.03] px-6 py-5 text-center">
                    <p className="text-lg font-semibold text-white">Select a chat</p>
                    <p className="mt-1 text-sm text-white/70">Open a conversation from the left panel to start messaging.</p>
                  </div>
                </div>
              ) : (
                <>
                  <header className="flex items-center gap-3 border-b border-white/10 bg-white/[0.02] px-4 py-3">
                    {isNarrowLayout ? (
                      <button
                        type="button"
                        onClick={() => {
                          setIsChatsPanelCompressed(false);
                        }}
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/20 bg-white/5 text-white/80 transition hover:border-[#0ab0ff]/45 hover:text-[#9fdcff]"
                        aria-label="Open chats"
                        title="Open chats"
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                          <path d="m9 6 6 6-6 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      </button>
                    ) : null}
                    <div className="h-10 w-10 shrink-0">
                      <img
                        loading="lazy"
                        decoding="async"
                        src={resolveProfileAvatar(activeConversation.other_avatar_url)}
                        alt={activeConversationDisplayName}
                        onError={(event) => {
                          event.currentTarget.onerror = null;
                          event.currentTarget.src = DEFAULT_PROFILE_PFP;
                        }}
                        className={`h-full w-full rounded-full object-cover ${isCurrentConversationBlockedByOther ? "blur-[3px] saturate-0" : ""}`}
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-white">
                        {activeConversationDisplayName}
                      </p>
                      <p className="text-xs text-white/65">{activeConversationStatusLine}</p>
                    </div>

                    <div ref={conversationActionsMenuRef} className="relative ml-auto">
                      <button
                        type="button"
                        aria-label="Conversation actions"
                        title="Conversation actions"
                        onClick={() => setIsConversationActionsOpen((prev) => !prev)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/20 bg-white/5 text-white/80 transition hover:border-[#0ab0ff]/45 hover:text-[#9fdcff]"
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                          <circle cx="6" cy="12" r="1.6" fill="currentColor" />
                          <circle cx="12" cy="12" r="1.6" fill="currentColor" />
                          <circle cx="18" cy="12" r="1.6" fill="currentColor" />
                        </svg>
                      </button>

                      {isConversationActionsOpen ? (
                        <div className="absolute right-0 top-[calc(100%+8px)] z-[170] min-w-[180px] rounded-xl border border-white/15 bg-[#0a1222]/96 p-1.5 shadow-[0_0_24px_rgba(10,176,255,0.18)] sm:right-[calc(100%+10px)] sm:top-1/2 sm:-translate-y-1/2">
                          <button
                            type="button"
                            onClick={handleDeleteCurrentConversation}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-[#ffd1d1] transition hover:bg-[#ff6b6b]/12"
                          >
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                              <path d="M4 7h16" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                              <path d="M9.5 7V5.8A1.8 1.8 0 0 1 11.3 4h1.4a1.8 1.8 0 0 1 1.8 1.8V7" stroke="currentColor" strokeWidth="1.7" />
                              <path d="M8 9.5V18a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2V9.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                            </svg>
                            Delete chat
                          </button>
                          <button
                            type="button"
                            onClick={handleToggleBlockCurrentConversation}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-[#f6d79b] transition hover:bg-[#f5d28a]/12"
                          >
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                              <path d="M7.5 10V7.8a4.5 4.5 0 1 1 9 0V10" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                              <rect x="5" y="10" width="14" height="10" rx="2.5" stroke="currentColor" strokeWidth="1.7" />
                            </svg>
                            {isCurrentConversationBlockedByMe ? "Unblock user" : "Block user"}
                          </button>
                        </div>
                      ) : null}
                    </div>

                  </header>

                  <div ref={messagesScrollContainerRef} className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-3">
                    {messagesLoading ? (
                      <p className="text-sm text-white/70">Loading conversation...</p>
                    ) : messagesError ? (
                      <p className="rounded-lg border border-[#ff6b6b]/45 bg-[#ff6b6b]/10 px-3 py-2 text-xs text-[#ffd1d1]">{messagesError}</p>
                    ) : messages.length === 0 ? (
                      <div className="flex min-h-full items-center justify-center py-6">
                        <div className="w-full max-w-md rounded-2xl border border-white/20 bg-white/[0.06] px-5 py-4 text-center shadow-[0_10px_40px_rgba(0,0,0,0.35)] backdrop-blur-xl">
                          <p className="text-xs uppercase tracking-[0.14em] text-[#9fdcff]">Start Conversation</p>
                          <p className="mt-2 text-sm font-medium text-white/85">No messages yet. Send the first message.</p>
                        </div>
                      </div>
                    ) : (
                      messages.map((item) => {
                        const isMine = isMyMessage(item);
                        const messageId = Number(item?.id || 0);
                        const messageType = String(item?.message_type || "text").trim().toLowerCase();
                        const isVoiceExpired =
                          Boolean(item?.is_voice_expired) || messageType === "voice_expired";
                        const isVoiceMessage = messageType === "voice" && !isVoiceExpired;
                        const isDeletedMessage = messageType === "deleted" || Boolean(item?.is_deleted_local);
                        const isEditedMessage = Boolean(item?.is_edited_local);
                        const resolvedVoiceDurationSec =
                          Number(voiceDurationOverrides?.[messageId] || 0) || Number(item?.voice_duration_sec || 0);
                        const voiceDurationLabel = `${Math.max(0, resolvedVoiceDurationSec)}s`;
                        const isMenuOpen = Number(openMessageMenuId || 0) === messageId;
                        const shouldShowTrigger = Number(hoveredMessageId || 0) === messageId || isMenuOpen;
                        const canManage = isMine && !isDeletedMessage;
                        const canEdit = isMine && messageType === "text" && !isDeletedMessage;
                        const canCopy = messageType === "text" && !isDeletedMessage;

                        return (
                          <div
                            key={item.id}
                            className={`flex ${isMine ? "justify-end" : "justify-start"}`}
                            onMouseEnter={() => setHoveredMessageId(messageId || null)}
                            onMouseLeave={() => {
                              if (isMenuOpen) return;
                              setHoveredMessageId((prev) => (Number(prev || 0) === messageId ? null : prev));
                            }}
                            onTouchStart={() => startMessageLongPress(messageId)}
                            onTouchEnd={stopMessageLongPress}
                            onTouchCancel={stopMessageLongPress}
                          >
                            <div className="relative max-w-[84%]">
                              {!isDeletedMessage ? (
                                <button
                                  type="button"
                                  data-message-menu-trigger
                                  aria-label="Message options"
                                  onClick={(event) => openMessageActionsMenuWithPosition(messageId, event, isMine)}
                                  className={`absolute ${isMine ? "-left-8" : "-right-8"} top-1 inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/20 bg-[#09162c]/92 text-white/85 transition ${
                                    shouldShowTrigger ? "opacity-100" : "pointer-events-none opacity-0"
                                  }`}
                                >
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                                    <circle cx="6" cy="12" r="1.6" fill="currentColor" />
                                    <circle cx="12" cy="12" r="1.6" fill="currentColor" />
                                    <circle cx="18" cy="12" r="1.6" fill="currentColor" />
                                  </svg>
                                </button>
                              ) : null}

                              <AnimatePresence>
                                {isMenuOpen ? (
                                  <motion.div
                                    data-message-menu
                                    initial={{ opacity: 0, y: -6, scale: 0.96 }}
                                    animate={{ opacity: 1, y: 0, scale: 1 }}
                                    exit={{ opacity: 0, y: -6, scale: 0.96 }}
                                    transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                                    className={`fixed z-[190] min-w-[132px] max-w-[min(220px,calc(100vw-2rem))] rounded-lg border border-white/15 bg-[#0a1222]/97 p-1.5 shadow-[0_0_24px_rgba(10,176,255,0.18)] ${
                                      openMessageMenuPosition.side === "right" ? "origin-top-left" : "origin-top-right"
                                    }`}
                                    style={{
                                      top: `${openMessageMenuPosition.top || 0}px`,
                                      left: `${openMessageMenuPosition.left || 0}px`,
                                    }}
                                  >
                                    {canEdit ? (
                                      <button
                                        type="button"
                                        onClick={() => handleEditMessage(item)}
                                        className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs font-semibold text-white/85 transition hover:bg-white/10"
                                      >
                                        Edit
                                      </button>
                                    ) : null}
                                    {canCopy ? (
                                      <button
                                        type="button"
                                        onClick={() => handleCopyMessage(item)}
                                        className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs font-semibold text-[#9fdcff] transition hover:bg-[#0ab0ff]/12"
                                      >
                                        Copy
                                      </button>
                                    ) : null}
                                    {canManage ? (
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteMessage(item)}
                                        className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs font-semibold text-[#ffd1d1] transition hover:bg-[#ff6b6b]/12"
                                      >
                                        Delete
                                      </button>
                                    ) : null}
                                  </motion.div>
                                ) : null}
                              </AnimatePresence>

                              <div
                                className="rounded-2xl border px-3 py-2"
                                style={{
                                  borderColor: isMine ? "rgba(10,176,255,0.55)" : "rgba(255,255,255,0.16)",
                                  background: isMine ? "rgba(10,176,255,0.16)" : "rgba(255,255,255,0.06)",
                                }}
                              >
                                {isDeletedMessage ? (
                                  <p className="text-sm italic text-white/55">Message deleted</p>
                                ) : isVoiceMessage ? (
                                  <div className="w-[220px] max-w-full space-y-1.5">
                                    <audio
                                      controls
                                      controlsList="nodownload"
                                      preload="metadata"
                                      className="h-9 w-full"
                                      src={resolveMediaUrl(item?.voice_note_url || "")}
                                      onLoadedMetadata={(event) => handleVoiceMetadataLoaded(messageId, event)}
                                    />
                                  </div>
                                ) : isVoiceExpired ? (
                                  <p className="text-sm italic text-white/55">Voice note expired</p>
                                ) : (
                                  <p className="whitespace-pre-wrap [overflow-wrap:anywhere] text-sm text-white/94">{item.body}</p>
                                )}
                                <div className="mt-1 flex items-center justify-end gap-2 text-[10px] text-white/60">
                                  {isEditedMessage ? <span>Edited</span> : null}
                                  <span>{formatMessageTime(item.created_at)}</span>
                                  {isMine ? <span>{item.read_at ? "Seen" : "Sent"}</span> : null}
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                    <div ref={messagesEndRef} />
                  </div>

                  <footer className="sticky bottom-0 shrink-0 border-t border-white/10 bg-[#0b1222]/92 px-3 pt-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)]">
                    <div className="flex w-full items-end gap-2">
                      {isCurrentConversationBlockedByOther ? (
                        <div className="w-full rounded-xl border border-[#f5d28a]/45 bg-[linear-gradient(135deg,rgba(23,17,9,0.92),rgba(20,14,8,0.92))] px-4 py-3">
                          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#f5d28a]">Messaging blocked</p>
                          <p className="mt-1 text-sm text-[#e8d3aa]">You are been blocked by {blockedNoticeName}.</p>
                        </div>
                      ) : isCurrentConversationBlockedByMe ? (
                        <div className="w-full rounded-xl border border-[#f5d28a]/45 bg-[linear-gradient(135deg,rgba(23,17,9,0.92),rgba(20,14,8,0.92))] px-4 py-3">
                          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#f5d28a]">User blocked</p>
                          <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm text-[#e8d3aa]">You blocked this user. Unblock to continue messaging.</p>
                            <button
                              type="button"
                              onClick={handleToggleBlockCurrentConversation}
                              className="rounded-lg border border-[#f5d28a]/55 bg-[#2a1a08] px-3 py-1 text-xs font-semibold text-[#ffe3a8] transition hover:brightness-110"
                            >
                              Unblock
                            </button>
                          </div>
                        </div>
                      ) : isCurrentConversationBlocked ? (
                        <AnimatePresence mode="wait" initial={false}>
                          {isCurrentConversationLockIntro ? (
                            <motion.div
                              key="premium-lock-intro"
                              initial={{ opacity: 0, y: 8, scale: 0.96 }}
                              animate={{ opacity: 1, y: 0, scale: 1 }}
                              exit={{ opacity: 0, y: -6, scale: 0.98 }}
                              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                              className="w-full rounded-xl border border-[#b8862f]/55 bg-[linear-gradient(135deg,rgba(16,11,7,0.96),rgba(30,19,9,0.96))] px-4 py-3 text-center shadow-[0_0_20px_rgba(184,134,47,0.24)]"
                            >
                              <motion.div
                                animate={{ scale: [0.85, 1.08, 1], y: [7, -1, 0], rotate: [0, -4, 4, 0] }}
                                transition={{ duration: 0.72, ease: "easeOut" }}
                                className="mx-auto flex h-8 w-8 items-center justify-center rounded-full border border-[#d9b36a]/55 bg-[#201305] text-[#f6d79b]"
                                aria-hidden="true"
                              >
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                                  <path d="M7.5 10V7.75a4.5 4.5 0 1 1 9 0V10" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                                  <rect x="5" y="10" width="14" height="10" rx="2.5" stroke="currentColor" strokeWidth="1.7" />
                                  <circle cx="12" cy="15" r="1.2" fill="currentColor" />
                                </svg>
                              </motion.div>
                              <motion.p
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                transition={{ delay: 0.22, duration: 0.26 }}
                                className="mt-2 text-xs font-semibold uppercase tracking-[0.12em] text-[#f2cc83]"
                              >
                                Premium chat locked
                              </motion.p>
                            </motion.div>
                          ) : (
                            <motion.button
                              key={isCurrentConversationInlinePremiumCta ? "premium-cta-delayed" : "premium-cta-direct"}
                              type="button"
                              onClick={openPremiumFromFooterCta}
                              initial={{ opacity: 0, y: 10, scale: 0.98 }}
                              animate={{ opacity: 1, y: 0, scale: 1 }}
                              exit={{ opacity: 0, y: -6, scale: 0.99 }}
                              transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
                              className="group relative isolate w-full overflow-hidden rounded-xl border border-[#d6a85a]/55 bg-[#171009] px-4 py-3 text-left text-sm font-semibold text-white/90 shadow-[0_0_24px_rgba(214,168,90,0.26)] transition duration-300 hover:border-[#f5cb85]/70 hover:shadow-[0_0_30px_rgba(214,168,90,0.4)] active:scale-[0.998]"
                            >
                              <span
                                aria-hidden="true"
                                className="premium-cta-gradient-loop pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(120deg,rgba(22,14,8,0.96),rgba(53,31,10,0.96),rgba(31,19,8,0.96))]"
                              />
                              <span
                                aria-hidden="true"
                                className="premium-cta-shimmer-loop pointer-events-none absolute -left-1/3 top-0 h-full w-1/3 bg-gradient-to-r from-transparent via-[#ffe0ad]/30 to-transparent"
                              />

                              <span className="relative flex flex-wrap items-center gap-2 sm:gap-2.5">
                                <span
                                  aria-hidden="true"
                                  className="premium-cta-icon-loop inline-flex h-6 w-6 items-center justify-center rounded-full border border-[#f4ce8f]/55 bg-[#2a1908] text-[#ffd392] shadow-[0_0_14px_rgba(255,211,146,0.26)]"
                                >
                                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none">
                                    <path d="M7.5 10V7.8a4.5 4.5 0 1 1 9 0V10" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                                    <rect x="5" y="10" width="14" height="10" rx="2.5" stroke="currentColor" strokeWidth="1.7" />
                                  </svg>
                                </span>

                                <span className="text-white/88">Wanna continue the conversation?</span>
                                <span className="rounded-full border border-[#f6c46b]/55 bg-[#3a250c]/80 px-2.5 py-0.5 text-[#ffd890]">
                                  Buy premium
                                </span>
                                <span
                                  aria-hidden="true"
                                  className="premium-cta-arrow-loop hidden text-[#ffd890] sm:inline-flex"
                                >
                                  -&gt;
                                </span>
                              </span>
                            </motion.button>
                          )}
                        </AnimatePresence>
                      ) : (
                        <div className="flex w-full flex-col gap-2">
                          {Number(editingMessageId || 0) > 0 ? (
                            <div className="flex items-center justify-between rounded-lg border border-[#f5d28a]/45 bg-[#2a1a08]/70 px-3 py-1.5 text-xs text-[#ffe3a8]">
                              <span>Editing message</span>
                              <button
                                type="button"
                                onClick={cancelEditMode}
                                className="rounded-md border border-[#f5d28a]/55 bg-[#2a1a08] px-2 py-0.5 font-semibold text-[#ffe3a8] transition hover:brightness-110"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : null}

                          <div className="relative w-full rounded-2xl border border-white/10 bg-white/[0.03] pl-[48px] pr-[104px] shadow-[inset_0_2px_12px_rgba(255,255,255,0.02)] backdrop-blur-md transition-all duration-300 focus-within:border-[#0ab0ff]/40 focus-within:bg-[#0ab0ff]/[0.03] focus-within:shadow-[0_0_20px_rgba(10,176,255,0.15)]">
                            {voiceRecordingState === "recording" || voiceRecordingState === "processing" ? (
                              <div className="flex min-h-[40px] items-center justify-between gap-2 px-3 py-2 text-sm text-white/88">
                                <div className="flex items-center gap-2">
                                  <span className="h-2.5 w-2.5 rounded-full bg-[#ff6b7b] shadow-[0_0_12px_rgba(255,107,123,0.6)]" />
                                  <span>
                                    {voiceRecordingState === "processing"
                                      ? "Preparing preview..."
                                      : `Recording ${Math.max(0, Number(voiceDurationSec || 0))}s / ${MAX_VOICE_NOTE_SECONDS}s`}
                                  </span>
                                </div>
                                <span className="text-xs text-[#9fdcff]">Release to stop</span>
                              </div>
                            ) : voiceRecordingState === "preview" && voiceBlob ? (
                              <div className="flex min-h-[40px] items-center gap-2 px-2 py-1.5">
                                <button
                                  type="button"
                                  onClick={resetVoiceComposer}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#ff6b7b]/65 bg-[#ff6b7b]/12 text-[#ffd1d1] transition hover:bg-[#ff6b7b]/22"
                                  aria-label="Delete voice note"
                                >
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                                    <path d="M4 7h16" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                                    <path d="M9.5 7V5.8A1.8 1.8 0 0 1 11.3 4h1.4a1.8 1.8 0 0 1 1.8 1.8V7" stroke="currentColor" strokeWidth="1.7" />
                                    <path d="M8 9.5V18a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2V9.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                                  </svg>
                                </button>

                                <button
                                  type="button"
                                  onClick={toggleVoicePreviewPlayback}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#8fd3ff]/55 bg-[#0b1b35]/75 text-[#d4f1ff] transition hover:bg-[#0b1b35]"
                                  aria-label={isVoicePreviewPlaying ? "Pause voice preview" : "Play voice preview"}
                                >
                                  {isVoicePreviewPlaying ? (
                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                                      <rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" />
                                      <rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" />
                                    </svg>
                                  ) : (
                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                                      <path d="M8 6.5v11l9-5.5-9-5.5Z" fill="currentColor" />
                                    </svg>
                                  )}
                                </button>

                                <audio
                                  ref={voicePreviewAudioRef}
                                  src={voicePreviewUrl}
                                  preload="metadata"
                                  onPlay={() => setIsVoicePreviewPlaying(true)}
                                  onPause={() => setIsVoicePreviewPlaying(false)}
                                  onEnded={() => setIsVoicePreviewPlaying(false)}
                                  className="hidden"
                                />

                                <div className="min-w-0 flex-1 rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-1.5 text-xs text-white/80">
                                  Voice note ready • {Math.max(1, Number(voiceDurationSec || 0))}s
                                </div>

                                <button
                                  type="button"
                                  onClick={sendVoiceNote}
                                  disabled={isVoiceSending}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#34d399]/55 bg-[#34d399]/16 text-[#c9ffe9] transition hover:bg-[#34d399]/24 disabled:cursor-not-allowed disabled:opacity-55"
                                  aria-label="Send voice note"
                                  title={isVoiceSending ? "Sending..." : "Send voice note"}
                                >
                                  {isVoiceSending ? (
                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                                      <path d="M12 5v6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                                      <circle cx="12" cy="17" r="1.2" fill="currentColor" />
                                    </svg>
                                  ) : (
                                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                                      <path d="m3 11 17-8-4.5 18-3.7-6.3L3 11Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
                                      <path d="M12 14.7 20 3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                                    </svg>
                                  )}
                                </button>
                              </div>
                            ) : (
                              <>
                                <button
                                  ref={emojiButtonRef}
                                  type="button"
                                  onMouseEnter={() => {
                                    if (!isEmojiPickerPinned) {
                                      setIsEmojiPickerOpen(true);
                                    }
                                  }}
                                  onMouseLeave={() => {
                                    if (!isEmojiPickerPinned) {
                                      setIsEmojiPickerOpen(false);
                                    }
                                  }}
                                  onClick={() => {
                                    if (isEmojiPickerPinned) {
                                      setIsEmojiPickerPinned(false);
                                      setIsEmojiPickerOpen(false);
                                      return;
                                    }
                                    setIsEmojiPickerPinned(true);
                                    setIsEmojiPickerOpen(true);
                                  }}
                                  className="absolute left-2.5 top-1/2 -translate-y-1/2 hover:-translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-white/[0.06] text-white/75 transition hover:border-[#ffdca1]/55 hover:text-[#ffdca1]"
                                  aria-label="Open emoji picker"
                                  title={isEmojiPickerPinned ? "Emoji picker pinned" : "Emoji"}
                                >
                                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                                    <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.7" />
                                    <circle cx="9" cy="10" r="1" fill="currentColor" />
                                    <circle cx="15" cy="10" r="1" fill="currentColor" />
                                    <path d="M8.5 14c1.1 1.1 2.3 1.6 3.5 1.6s2.4-.5 3.5-1.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                                  </svg>
                                </button>

                                <AnimatePresence>
                                  {isEmojiPickerOpen ? (
                                    <motion.div
                                      ref={emojiPickerRef}
                                      key="emoji-picker"
                                      initial={{ opacity: 0, y: 6, scale: 0.98 }}
                                      animate={{ opacity: 1, y: 0, scale: 1 }}
                                      exit={{ opacity: 0, y: 6, scale: 0.98 }}
                                      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                                      className="absolute left-2.5 bottom-12 z-[210]"
                                      onMouseEnter={() => {
                                        if (!isEmojiPickerPinned) {
                                          setIsEmojiPickerOpen(true);
                                        }
                                      }}
                                      onMouseLeave={() => {
                                        if (!isEmojiPickerPinned) {
                                          setIsEmojiPickerOpen(false);
                                        }
                                      }}
                                    >
                                      <div className="overflow-hidden rounded-2xl border border-white/12 bg-[#0b1222]/95 shadow-[0_0_24px_rgba(0,0,0,0.35)]">
                                        <Picker
                                          data={emojiData}
                                          theme="dark"
                                          previewPosition="none"
                                          navPosition="top"
                                          onEmojiSelect={(emoji) => {
                                            const nativeEmoji = String(emoji?.native || "");
                                            if (!nativeEmoji) return;
                                            setDraft((prev) => `${prev}${nativeEmoji}`);
                                            requestAnimationFrame(() => {
                                              if (composerTextareaRef.current) {
                                                resizeComposerTextarea(composerTextareaRef.current);
                                                composerTextareaRef.current.focus();
                                              }
                                            });
                                          }}
                                        />
                                      </div>
                                    </motion.div>
                                  ) : null}
                                </AnimatePresence>
                                <textarea
                                  ref={composerTextareaRef}
                                  value={draft}
                                  onChange={(event) => {
                                    setVoiceRecordingError("");
                                    setDraft(String(event.target.value || "").slice(0, 1500));
                                    resizeComposerTextarea(event.currentTarget);
                                  }}
                                  onKeyDown={(event) => {
                                    if (event.key === "Enter" && !event.shiftKey) {
                                      event.preventDefault();
                                      sendMessage();
                                    }
                                  }}
                                  rows={1}
                                  placeholder={Number(editingMessageId || 0) > 0 ? "Edit your message" : "Type a message"}
                                  className="min-h-[40px] max-h-[112px] w-full resize-none overflow-y-auto !bg-transparent !border-transparent pr-3 pt-[11px] pb-[9px] text-sm leading-5 text-white outline-none focus:!ring-0"
                                />

                                {!draft.trim() && Number(editingMessageId || 0) <= 0 ? (
                                  <button
                                    type="button"
                                    onPointerDown={(event) => {
                                      event.preventDefault();
                                      startVoiceHoldInteraction(event);
                                    }}
                                    onPointerUp={endVoiceHoldInteraction}
                                    onPointerLeave={endVoiceHoldInteraction}
                                    onPointerCancel={endVoiceHoldInteraction}
                                    onClick={(event) => {
                                      event.preventDefault();
                                    }}
                                    onContextMenu={(event) => event.preventDefault()}
                                    className="absolute right-1.5 top-1/2 -translate-y-1/2 hover:-translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/28 bg-white/[0.08] text-white/85 transition hover:border-[#8fd3ff]/55 hover:text-[#c8eeff]"
                                    aria-label="Hold to record voice note"
                                    title={voiceRecordingState === "recording" ? "Release to stop" : "Hold to record"}
                                  >
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                                      <rect x="9" y="4" width="6" height="11" rx="3" stroke="currentColor" strokeWidth="1.7" />
                                      <path d="M6.5 11.5a5.5 5.5 0 0 0 11 0" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                                      <path d="M12 17v3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                                    </svg>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={sendMessage}
                                    disabled={!draft.trim() || (Number(editingMessageId || 0) > 0 && sending)}
                                    className="absolute right-1.5 top-1/2 -translate-y-1/2 hover:-translate-y-1/2 inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#0ab0ff]/50 bg-[#0ab0ff]/20 text-[#c8eeff] transition hover:bg-[#0ab0ff]/30 disabled:cursor-not-allowed disabled:opacity-55"
                                    aria-label={Number(editingMessageId || 0) > 0 ? "Update message" : "Send message"}
                                    title={Number(editingMessageId || 0) > 0 ? "Update" : "Send"}
                                  >
                                    {Number(editingMessageId || 0) > 0 && sending ? (
                                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                                        <path d="M12 5v6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                                        <circle cx="12" cy="17" r="1.2" fill="currentColor" />
                                      </svg>
                                    ) : (
                                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                                        <path d="m3 11 17-8-4.5 18-3.7-6.3L3 11Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
                                        <path d="M12 14.7 20 3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                                      </svg>
                                    )}
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                          {voiceRecordingError ? <p className="text-xs text-[#ff9baa]">{voiceRecordingError}</p> : null}
                        </div>
                      )}
                    </div>
                  </footer>
                </>
              )}
              </section>
            ) : null}
            </div>

            <aside className="hidden 2xl:flex 2xl:justify-center">
              <ConversionSidebar
                variant="messages"
                showBoostCard={false}
                onBoostNow={() => {
                  if (typeof onOpenBoostPlans === "function") {
                    onOpenBoostPlans();
                    return;
                  }
                  onOpenPremium?.();
                }}
                onUnlockViews={() => onOpenPremium?.()}
              />
            </aside>

          </div>
        </div>
      </section>

      <AnimatePresence>
        {isUpgradeModalOpen ? (
          <motion.div
            key="upgrade-modal-overlay"
            className="fixed inset-0 z-[220] flex items-center justify-center px-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
          >
            <motion.div
              className="absolute inset-0 bg-black/72 backdrop-blur-[2px]"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.24, ease: "easeOut" }}
            />
            <button type="button" aria-label="Close upgrade modal" className="absolute inset-0" onClick={closeUpgradeModal} />

            <motion.section
              key="upgrade-modal-card"
              initial={{ opacity: 0, y: 18, scale: 0.94, filter: "blur(6px)" }}
              animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
              exit={{ opacity: 0, y: 14, scale: 0.97, filter: "blur(3px)" }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              className="relative z-10 w-full max-w-md rounded-2xl border border-[#c99b46]/65 bg-[linear-gradient(155deg,rgba(8,8,9,0.98),rgba(30,20,10,0.96))] p-5 shadow-[0_0_38px_rgba(201,155,70,0.3)]"
            >
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#e6c98a]">Hartsy Premium</p>
              <p className="mt-3 text-lg font-semibold text-[#f6d79b]">Wanna continue the conversation?</p>
              <p className="mt-2 text-sm text-[#efdcb2]">
                Free plan allows only 3 messages per chat. Upgrade to Hartsy Premium to continue messaging.
              </p>
              <p className="mt-2 text-xs text-[#cfb273]">Chat with {upgradeModalTargetName || "this member"} without limits.</p>

              <div className="mt-5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleUpgradeNotNow}
                  className="rounded-lg border border-white/20 bg-white/[0.04] px-4 py-2 text-sm font-semibold text-white/85 transition hover:border-white/35"
                >
                  Not Now
                </button>
                <button
                  type="button"
                  onClick={() => {
                    closeUpgradeModal();
                    openHomeAction("premium-membership");
                  }}
                  className="rounded-lg border border-[#9e7530] bg-[linear-gradient(120deg,#201305,#0f0b07)] px-4 py-2 text-sm font-bold text-[#f6d79b] transition hover:brightness-110"
                >
                  Buy Premium
                </button>
              </div>
            </motion.section>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {deleteMessageCandidate ? (
          <motion.div
            key="delete-message-modal"
            className="fixed inset-0 z-[230] flex items-center justify-center px-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
          >
            <motion.div
              className="absolute inset-0 bg-black/70 backdrop-blur-[1px]"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
            />
            <button
              type="button"
              aria-label="Close delete confirmation"
              className="absolute inset-0"
              onClick={closeDeleteMessageModal}
            />

            <motion.section
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.98 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="relative z-10 w-full max-w-sm rounded-2xl border border-white/12 bg-[#0b1222]/95 p-5 shadow-[0_0_30px_rgba(0,0,0,0.35)]"
            >
              <p className="text-sm font-semibold text-white/90">Delete message?</p>
              <p className="mt-2 text-xs text-white/70">This action cannot be undone.</p>

              <div className="mt-4 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={closeDeleteMessageModal}
                  className="rounded-lg border border-white/15 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-white/80 transition hover:border-white/30"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={confirmDeleteMessage}
                  className="rounded-lg border border-[#ff6b6b]/50 bg-[#2a0c12] px-3 py-2 text-xs font-semibold text-[#ffd1d1] transition hover:border-[#ff8a8a]/60 hover:bg-[#3a0f18]"
                >
                  Delete
                </button>
              </div>
            </motion.section>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {conversationConfirm ? (
          <motion.div
            key="conversation-confirm-modal"
            className="fixed inset-0 z-[235] flex items-center justify-center px-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
          >
            <motion.div
              className="absolute inset-0 bg-black/70 backdrop-blur-[1px]"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
            />
            <button
              type="button"
              aria-label="Close chat confirmation"
              className="absolute inset-0"
              onClick={closeConversationConfirm}
            />

            <motion.section
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.98 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="relative z-10 w-full max-w-sm rounded-2xl border border-white/12 bg-[#0b1222]/95 p-5 shadow-[0_0_30px_rgba(0,0,0,0.35)]"
            >
              <p className="text-sm font-semibold text-white/90">
                {conversationConfirm.type === "delete-chat"
                  ? "Delete chat?"
                  : conversationConfirm.type === "block-chat"
                    ? "Block user?"
                    : "Unblock user?"}
              </p>
              <p className="mt-2 text-xs text-white/70">
                {conversationConfirm.type === "delete-chat"
                  ? `Delete chat with ${conversationConfirm.targetName || "this member"}? This cannot be undone.`
                  : conversationConfirm.type === "block-chat"
                    ? `Block ${conversationConfirm.targetName || "this member"}? You will not be able to message them.`
                    : `Unblock ${conversationConfirm.targetName || "this member"} to continue messaging.`}
              </p>

              <div className="mt-4 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={closeConversationConfirm}
                  className="rounded-lg border border-white/15 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-white/80 transition hover:border-white/30"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={
                    conversationConfirm.type === "delete-chat"
                      ? confirmDeleteCurrentConversation
                      : confirmToggleBlockConversation
                  }
                  className={
                    conversationConfirm.type === "delete-chat"
                      ? "rounded-lg border border-[#ff6b6b]/50 bg-[#2a0c12] px-3 py-2 text-xs font-semibold text-[#ffd1d1] transition hover:border-[#ff8a8a]/60 hover:bg-[#3a0f18]"
                      : conversationConfirm.type === "block-chat"
                        ? "rounded-lg border border-[#f6c46b]/55 bg-[#2a1a08] px-3 py-2 text-xs font-semibold text-[#ffe3a8] transition hover:brightness-110"
                        : "rounded-lg border border-[#34d399]/55 bg-[#0b2218] px-3 py-2 text-xs font-semibold text-[#c9ffe9] transition hover:brightness-110"
                  }
                >
                  {conversationConfirm.type === "delete-chat"
                    ? "Delete"
                    : conversationConfirm.type === "block-chat"
                      ? "Block"
                      : "Unblock"}
                </button>
              </div>
            </motion.section>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </main>
  );
}
