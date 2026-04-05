import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";

import navLogo from "../assets/navlogo.png";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api";
const API_ORIGIN = API_BASE.replace(/\/api\/?$/, "");
const DEFAULT_PROFILE_PFP = "/default-avatar.svg";
const FAVOURITES_STORAGE_KEY = "hartsy_favourite_profile_ids";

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

export default function MessagesPage({ authUser, onBack, onLogout, initialMatchId = null, initialUserId = null }) {
  const [conversations, setConversations] = useState([]);
  const [inboxLoading, setInboxLoading] = useState(true);
  const [inboxError, setInboxError] = useState("");
  const [selectedMatchId, setSelectedMatchId] = useState(initialMatchId ? Number(initialMatchId) : null);
  const [messages, setMessages] = useState([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [messagesError, setMessagesError] = useState("");
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
  const [upgradeModalTargetName, setUpgradeModalTargetName] = useState("");
  const [blockedConversationIds, setBlockedConversationIds] = useState([]);
  const [showInlinePremiumCta, setShowInlinePremiumCta] = useState(false);
  const [inlinePremiumCtaMatchId, setInlinePremiumCtaMatchId] = useState(null);
  const [lockIntroMatchId, setLockIntroMatchId] = useState(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [isSocketConnected, setIsSocketConnected] = useState(false);
  const [unreadTotal, setUnreadTotal] = useState(0);
  const [notifications, setNotifications] = useState([]);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [floatingNotification, setFloatingNotification] = useState(null);
  const [floatingNotificationPhase, setFloatingNotificationPhase] = useState("idle");
  const [isChatsPanelCompressed, setIsChatsPanelCompressed] = useState(false);
  const [favouritesCount, setFavouritesCount] = useState(() => {
    if (typeof window === "undefined") return 0;
    try {
      const parsed = JSON.parse(window.localStorage.getItem(FAVOURITES_STORAGE_KEY) || "[]");
      if (!Array.isArray(parsed)) return 0;
      return parsed.filter((item) => Number.isInteger(Number(item)) && Number(item) > 0).length;
    } catch {
      return 0;
    }
  });
  const [selfProfile, setSelfProfile] = useState({
    username: String(authUser?.username || "").trim(),
    displayName: String(authUser?.username || "You").trim() || "You",
    avatarUrl: "",
  });

  const socketRef = useRef(null);
  const selectedMatchIdRef = useRef(selectedMatchId);
  const activeConversationRef = useRef(null);
  const messagesScrollContainerRef = useRef(null);
  const messagesEndRef = useRef(null);
  const notificationsMenuRef = useRef(null);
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

  const meId = Number(authUser?.id || 0);
  const currentUsername = String(authUser?.username || "")
    .trim()
    .toLowerCase();

  useEffect(() => {
    selectedMatchIdRef.current = selectedMatchId;
  }, [selectedMatchId]);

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
    };
  }, []);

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

  const activeConversation = useMemo(
    () => conversations.find((item) => Number(item.match_id) === Number(selectedMatchId)) || null,
    [conversations, selectedMatchId]
  );

  useEffect(() => {
    activeConversationRef.current = activeConversation;
  }, [activeConversation]);

  const isCurrentConversationBlocked = useMemo(() => {
    const currentMatchId = Number(selectedMatchId || 0);
    if (!currentMatchId) return false;
    return blockedConversationIds.some((id) => Number(id) === currentMatchId);
  }, [blockedConversationIds, selectedMatchId]);
  const isCurrentConversationInlinePremiumCta =
    isCurrentConversationBlocked &&
    showInlinePremiumCta &&
    Number(inlinePremiumCtaMatchId || 0) === Number(selectedMatchId || 0);
  const isCurrentConversationLockIntro =
    isCurrentConversationBlocked && Number(lockIntroMatchId || 0) === Number(selectedMatchId || 0);
  const activeConversationOnline = isConversationOnline(activeConversation);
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

  useEffect(() => {
    scrollMessagesToBottom();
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
      setUnreadTotal(Number(data?.unread_total || 0));
      const serverBlockedIds = nextConversations
        .filter((item) => Boolean(item?.free_limit_reached))
        .map((item) => Number(item.match_id || 0))
        .filter((id) => id > 0);
      setBlockedConversationIds(serverBlockedIds);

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
  }, [initialMatchId, initialUserId, onLogout]);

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

        setMessages(data);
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

        setSelfProfile({ username, displayName, avatarUrl });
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
    const syncFavouritesCount = () => {
      try {
        const parsed = JSON.parse(window.localStorage.getItem(FAVOURITES_STORAGE_KEY) || "[]");
        if (!Array.isArray(parsed)) {
          setFavouritesCount(0);
          return;
        }
        const count = parsed.filter((item) => Number.isInteger(Number(item)) && Number(item) > 0).length;
        setFavouritesCount(count);
      } catch {
        setFavouritesCount(0);
      }
    };

    syncFavouritesCount();
    const onStorage = (event) => {
      if (event.key === FAVOURITES_STORAGE_KEY) {
        syncFavouritesCount();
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

  const sendMessage = async () => {
    const messageBody = String(draft || "").trim();
    const matchId = Number(selectedMatchId || 0);
    if (!messageBody || !matchId || sending || isCurrentConversationBlocked) return;

    setDraft("");
    setSending(true);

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

      if (!response.ok || !data?.id) {
        throw new Error(typeof data?.detail === "string" ? data.detail : "Unable to send message.");
      }

      setMessages((prev) => [...prev, data]);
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
      setDraft(messageBody);
    } finally {
      setSending(false);
    }
  };

  const openHomeAction = (action) => {
    setIsNotificationsOpen(false);
    const safeAction = String(action || "").trim().toLowerCase();
    if (!safeAction) {
      onBack?.();
      return;
    }

    window.history.pushState({}, "", `/?action=${encodeURIComponent(safeAction)}`);
    window.dispatchEvent(new PopStateEvent("popstate"));
    window.scrollTo({ top: 0, behavior: "auto" });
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

  return (
    <main className="h-[calc(100vh-0.5rem)] bg-matte bg-grain px-3 pb-2 pt-2 text-white sm:px-4 sm:pb-3 sm:pt-3">
      <section className="mx-auto h-full w-full max-w-[1460px]">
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
                  className="pointer-events-none fixed right-6 top-24 z-[190] w-[340px] rounded-xl border p-3 backdrop-blur-sm"
                  style={{
                    borderColor: floatingUiMeta.borderColor,
                    background: floatingUiMeta.background,
                    boxShadow: floatingUiMeta.glow,
                  }}
                >
                  <p className="text-xs font-semibold uppercase tracking-[0.12em]" style={{ color: floatingUiMeta.titleColor }}>
                    {floatingUiMeta.title}
                  </p>
                  <p className="mt-1 max-w-full break-all text-sm text-white/90 [overflow-wrap:anywhere]">{floatingNotification.message}</p>
                </motion.div>
              );
            })()
          ) : null}
        </AnimatePresence>

        <div className="flex h-full flex-col rounded-2xl border border-white/15 bg-[#0a1222]/88 shadow-[0_0_40px_rgba(10,176,255,0.14)] backdrop-blur-xl">
          <div className="flex flex-wrap items-center gap-2 border-b border-white/10 bg-gradient-to-r from-[#09172a] via-[#122845] to-[#211336] px-3 py-2.5 sm:px-4 sm:py-3">
            <img src={navLogo} alt="Hartsy" className="order-1 h-10 w-auto sm:h-12" />

            <div className="order-3 w-full overflow-x-auto whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:order-2 md:w-auto md:flex-1 md:px-2">
              <div className="inline-flex min-w-max items-center gap-1 text-white">
                <button
                  type="button"
                  onClick={() => openHomeAction("now-online")}
                  className="relative shrink-0 rounded-xl px-3 py-2 text-sm font-semibold text-[rgba(255,255,255,0.78)] transition duration-200 hover:text-white sm:px-4 sm:text-base md:px-5 md:text-lg"
                >
                  Hartsy Members
                </button>
                <button
                  type="button"
                  onClick={() => openHomeAction("search")}
                  className="relative shrink-0 rounded-xl px-3 py-2 text-sm font-semibold text-[rgba(255,255,255,0.78)] transition duration-200 hover:text-white sm:px-4 sm:text-base md:px-5 md:text-lg"
                >
                  Search
                </button>
                <button
                  type="button"
                  onClick={() => openHomeAction("matches")}
                  className="relative shrink-0 rounded-xl px-3 py-2 text-sm font-semibold text-[rgba(255,255,255,0.78)] transition duration-200 hover:text-white sm:px-4 sm:text-base md:px-5 md:text-lg"
                >
                  Matches
                </button>
                <button
                  type="button"
                  onClick={() => openHomeAction("views")}
                  className="relative shrink-0 rounded-xl px-3 py-2 text-sm font-semibold text-[rgba(255,255,255,0.78)] transition duration-200 hover:text-white sm:px-4 sm:text-base md:px-5 md:text-lg"
                >
                  Views
                </button>
                <button
                  type="button"
                  className="relative shrink-0 rounded-xl px-3 py-2 text-sm font-semibold text-white transition duration-200 sm:px-4 sm:text-base md:px-5 md:text-lg"
                >
                  <span className="absolute inset-0 -z-10 rounded-xl border border-[#0ab0ff]/45 bg-gradient-to-r from-[#0ab0ff]/25 to-[#ff4f9d]/20 shadow-[0_0_18px_rgba(10,176,255,0.25)]" />
                  <span className="absolute bottom-0 left-3 right-3 h-[2px] rounded-full bg-[#9fdcff] shadow-[0_0_10px_rgba(159,220,255,0.85)]" />
                  Messages
                </button>
                <button
                  type="button"
                  onClick={() => openHomeAction("premium-membership")}
                  className="shrink-0 rounded-xl border px-3 py-2 text-sm font-semibold transition duration-200 hover:brightness-110 sm:px-4 sm:text-base md:px-5 md:text-lg"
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
                            <p className="max-w-full break-all text-xs text-white/85 [overflow-wrap:anywhere]">{item.message}</p>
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

              <div className="relative flex items-center gap-2">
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
                  onClick={() => openHomeAction("profile-menu")}
                  className="ml-0.5 flex h-8 w-8 items-center justify-center rounded-full border border-[#0ab0ff]/40 bg-[#0ab0ff]/15 text-xs font-semibold text-[#9fdcff] shadow-[0_0_15px_rgba(10,176,255,0.25)]"
                  title="Open profile options"
                  aria-label="Open profile options"
                >
                  <img
                    src={selfAvatarSrc}
                    alt={selfProfile.displayName || "You"}
                    onError={(event) => {
                      event.currentTarget.onerror = null;
                      event.currentTarget.src = DEFAULT_PROFILE_PFP;
                    }}
                    className="h-full w-full rounded-full object-cover"
                  />
                </button>
              </div>
            </div>
          </div>

          <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 p-2 sm:gap-4 sm:p-3 lg:grid-cols-[160px_minmax(0,1fr)_160px]">
            <aside className="hidden lg:flex lg:justify-center">
              <div className="sticky top-3 flex h-[600px] w-[160px] flex-col items-center justify-center rounded-[1.5rem] border border-white/12 bg-black/20 px-3 text-center backdrop-blur-sm">
                <p className="font-display text-3xl text-white/90">Ads</p>
                <p className="mt-4 text-lg font-semibold text-[#9fdcff]">Slidebar Ads</p>
                <p className="mt-1 text-sm text-white/70">Promote your profile boost here.</p>
                <p className="mt-2 text-xs tracking-[0.12em] text-white/60">160px x 600px</p>
              </div>
            </aside>

            <div
              className={`grid min-h-0 grid-cols-1 overflow-hidden rounded-xl border border-white/10 bg-black/18 transition-[grid-template-columns] duration-300 ${
                isChatsPanelCompressed ? "lg:grid-cols-[88px_1fr]" : "lg:grid-cols-[360px_1fr]"
              }`}
            >
            <aside className="flex min-h-0 flex-col border-b border-white/10 bg-black/22 lg:border-b-0 lg:border-r lg:border-white/10">
              <div className="flex items-center justify-between gap-2 px-3 py-3">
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
                <p className="px-3 pb-3 text-sm text-white/70">No conversations yet. Match first to start chatting.</p>
              ) : (
                <div className={`min-h-0 flex-1 space-y-1 overflow-y-auto pb-2 ${isChatsPanelCompressed ? "px-1.5" : "px-2"}`}>
                  {conversations.map((conversation) => {
                    const isActive = Number(conversation.match_id) === Number(selectedMatchId);
                    const isOnline = isConversationOnline(conversation);
                    const unreadCount = Number(conversation.unread_count || 0);
                    const preview = String(conversation.last_message_body || "").trim() || "Say hi and start the vibe.";
                    return (
                      <button
                        key={conversation.match_id}
                        type="button"
                        onClick={() => setSelectedMatchId(Number(conversation.match_id))}
                        className={`w-full rounded-xl border p-2 transition ${isChatsPanelCompressed ? "flex items-center justify-center" : "text-left"}`}
                        style={{
                          borderColor: isActive ? "rgba(10,176,255,0.5)" : "rgba(255,255,255,0.12)",
                          background: isActive ? "rgba(10,176,255,0.12)" : "rgba(255,255,255,0.03)",
                        }}
                      >
                        {isChatsPanelCompressed ? (
                          <div className="relative">
                            <img
                              src={resolveProfileAvatar(conversation.other_avatar_url)}
                              alt={conversation.other_display_name || conversation.other_username}
                              onError={(event) => {
                                event.currentTarget.onerror = null;
                                event.currentTarget.src = DEFAULT_PROFILE_PFP;
                              }}
                              className="h-11 w-11 rounded-full object-cover"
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
                              <img
                                src={resolveProfileAvatar(conversation.other_avatar_url)}
                                alt={conversation.other_display_name || conversation.other_username}
                                onError={(event) => {
                                  event.currentTarget.onerror = null;
                                  event.currentTarget.src = DEFAULT_PROFILE_PFP;
                                }}
                                className="h-11 w-11 rounded-full object-cover"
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
                                  {conversation.other_display_name || conversation.other_username || "Unknown"}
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

            <section className="flex min-h-0 flex-col">
              {!activeConversation ? (
                <div className="m-auto max-w-md rounded-2xl border border-white/12 bg-white/[0.03] px-6 py-5 text-center">
                  <p className="text-lg font-semibold text-white">Select a chat</p>
                  <p className="mt-1 text-sm text-white/70">Open a conversation from the left panel to start messaging.</p>
                </div>
              ) : (
                <>
                  <header className="flex items-center gap-3 border-b border-white/10 bg-white/[0.02] px-4 py-3">
                    <img
                      src={resolveProfileAvatar(activeConversation.other_avatar_url)}
                      alt={activeConversation.other_display_name || activeConversation.other_username}
                      onError={(event) => {
                        event.currentTarget.onerror = null;
                        event.currentTarget.src = DEFAULT_PROFILE_PFP;
                      }}
                      className="h-10 w-10 rounded-full object-cover"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-white">
                        {activeConversation.other_display_name || activeConversation.other_username || "Unknown"}
                      </p>
                      <p className="text-xs text-white/65">
                        {activeConversationOnline ? "Online now" : "Offline"}
                        {activeConversation.other_last_active_at && !activeConversationOnline
                          ? ` • Last active ${formatConversationTime(activeConversation.other_last_active_at)}`
                          : ""}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setIsChatsPanelCompressed((prev) => !prev)}
                      className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/5 px-2.5 py-1.5 text-[11px] font-semibold text-white/80 transition hover:border-[#0ab0ff]/45 hover:text-[#9fdcff]"
                      title={isChatsPanelCompressed ? "Expand chats panel" : "Compress chats panel"}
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
                      {isChatsPanelCompressed ? "Expand chats" : "Compress chats"}
                    </button>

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
                        return (
                          <div key={item.id} className={`flex ${isMine ? "justify-end" : "justify-start"}`}>
                            <div
                              className="max-w-[84%] rounded-2xl border px-3 py-2"
                              style={{
                                borderColor: isMine ? "rgba(10,176,255,0.55)" : "rgba(255,255,255,0.16)",
                                background: isMine ? "rgba(10,176,255,0.16)" : "rgba(255,255,255,0.06)",
                              }}
                            >
                              <p className="whitespace-pre-wrap break-words text-sm text-white/94">{item.body}</p>
                              <div className="mt-1 flex items-center justify-end gap-2 text-[10px] text-white/60">
                                <span>{formatMessageTime(item.created_at)}</span>
                                {isMine ? <span>{item.read_at ? "Seen" : "Sent"}</span> : null}
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                    <div ref={messagesEndRef} />
                  </div>

                  <footer className="border-t border-white/10 bg-white/[0.02] px-3 py-3">
                    <div className="flex items-end gap-2">
                      {isCurrentConversationBlocked ? (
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
                        <>
                          <textarea
                            value={draft}
                            onChange={(event) => setDraft(String(event.target.value || "").slice(0, 1500))}
                            onKeyDown={(event) => {
                              if (event.key === "Enter" && !event.shiftKey) {
                                event.preventDefault();
                                sendMessage();
                              }
                            }}
                            rows={2}
                            placeholder="Type a message"
                            className="min-h-[46px] flex-1 resize-none rounded-xl border border-white/20 bg-black/35 px-3 py-2 text-sm text-white outline-none transition focus:border-[#0ab0ff]/55"
                          />
                          <button
                            type="button"
                            onClick={sendMessage}
                            disabled={!draft.trim() || sending}
                            className="rounded-xl border border-[#0ab0ff]/50 bg-[#0ab0ff]/20 px-4 py-2 text-sm font-semibold text-[#c8eeff] transition hover:bg-[#0ab0ff]/30 disabled:cursor-not-allowed disabled:opacity-55"
                          >
                            {sending ? "Sending..." : "Send"}
                          </button>
                        </>
                      )}
                    </div>
                  </footer>
                </>
              )}
            </section>
            </div>

            <aside className="hidden lg:flex lg:justify-center">
              <div className="sticky top-3 flex h-[600px] w-[160px] flex-col items-center justify-center rounded-[1.5rem] border border-white/12 bg-black/20 px-3 text-center backdrop-blur-sm">
                <p className="font-display text-3xl text-white/90">Ads</p>
                <p className="mt-4 text-lg font-semibold text-[#9fdcff]">Slidebar Ads</p>
                <p className="mt-1 text-sm text-white/70">Boost chats and premium clicks.</p>
                <p className="mt-2 text-xs tracking-[0.12em] text-white/60">160px x 600px</p>
              </div>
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
    </main>
  );
}