import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { motion } from "framer-motion";

import SwipeDeck from "./pages/SwipeDeck";
import AuthPage from "./pages/AuthPage";
import SiteFooter from "./components/SiteFooter";
import InfoPage from "./pages/InfoPage";
import NotFoundPage from "./pages/NotFoundPage";
import ProfileViewPage from "./pages/ProfileViewPage";
import AdminPanelPage from "./pages/AdminPanelPage";
import MessagesPage from "./pages/MessagesPage";
import MySubscriptionsPage from "./pages/MySubscriptionsPage";
import BoostPlansPage from "./pages/BoostPlansPage";
import ContactUsPage from "./pages/ContactUsPage";
import PaymentStatusPage from "./pages/PaymentStatusPage";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api";
const AUTH_BOOTSTRAP_TIMEOUT_MS = 6000;

const safeParseStoredJson = (rawValue) => {
  if (!rawValue) return null;
  try {
    return JSON.parse(rawValue);
  } catch {
    return null;
  }
};

const getCookieValue = (name) => {
  const cookieString = document.cookie || "";
  const parts = cookieString.split(";").map((part) => part.trim());
  const match = parts.find((part) => part.startsWith(`${name}=`));
  if (!match) return "";
  return decodeURIComponent(match.slice(name.length + 1));
};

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

export default function App() {
  const forceScrollToTop = () => {
    const htmlElement = document.documentElement;
    const previousScrollBehavior = htmlElement.style.scrollBehavior;
    htmlElement.style.scrollBehavior = "auto";
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    if (typeof document !== "undefined") {
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    }
    htmlElement.style.scrollBehavior = previousScrollBehavior;
  };

  const parseRoute = (pathname, search = "") => {
    if (pathname === "/" || pathname === "") {
      const params = new URLSearchParams(search || "");
      const homeActionRaw = String(params.get("action") || "").trim().toLowerCase();
      const allowedHomeActions = new Set([
        "notifications",
        "favourites",
        "settings",
        "profile-menu",
        "premium-membership",
        "now-online",
        "search",
        "matches",
        "views",
      ]);
      return {
        kind: "home",
        profileId: null,
        homeAction: allowedHomeActions.has(homeActionRaw) ? homeActionRaw : null,
      };
    }

    if (pathname === "/bhavin_rich2026" || pathname === "/bhavin_rich2026/") {
      return { kind: "admin-panel", profileId: null, homeAction: null };
    }

    if (pathname === "/my-subscriptions" || pathname === "/my-subscriptions/") {
      return { kind: "subscriptions", profileId: null, homeAction: null };
    }

    if (pathname === "/boost-plans" || pathname === "/boost-plans/") {
      return { kind: "boost-plans", profileId: null, homeAction: null };
    }

    if (pathname === "/contact-us" || pathname === "/contact-us/") {
      return { kind: "contact-us", profileId: null, homeAction: null };
    }

    if (pathname === "/terms" || pathname === "/terms/" || pathname === "/terms-of-service" || pathname === "/terms-of-service/") {
      return { kind: "info", pageKey: "terms-of-service" };
    }

    if (pathname === "/policy" || pathname === "/policy/" || pathname === "/privacy-policy" || pathname === "/privacy-policy/") {
      return { kind: "info", pageKey: "privacy-policy" };
    }

    if (pathname === "/refund" || pathname === "/refund/" || pathname === "/refund-policy" || pathname === "/refund-policy/") {
      return { kind: "info", pageKey: "refund-cancellation-policy" };
    }

    if (pathname === "/payment-status" || pathname === "/payment-status/") {
      return { kind: "payment-status", profileId: null, homeAction: null };
    }

    if (pathname === "/reset-password" || pathname === "/reset-password/") {
      const params = new URLSearchParams(search || "");
      const uid = String(params.get("uid") || "").trim();
      const token = String(params.get("token") || "").trim();
      return {
        kind: "reset-password",
        profileId: null,
        homeAction: null,
        uid,
        token,
      };
    }

    const messagesMatch = pathname.match(/^\/messages(?:\/(\d+))?\/?$/);
    if (messagesMatch) {
      const params = new URLSearchParams(search || "");
      const initialUserId = Number(params.get("user") || 0);
      return {
        kind: "messages",
        profileId: null,
        homeAction: null,
        matchId: messagesMatch[1] ? Number(messagesMatch[1]) : null,
        userId: Number.isInteger(initialUserId) && initialUserId > 0 ? initialUserId : null,
      };
    }

    const profileMatch = pathname.match(/^\/profile\/([^/]+)\/?$/);
    if (profileMatch) {
      let decodedProfileSegment = "";
      try {
        decodedProfileSegment = decodeURIComponent(profileMatch[1]);
      } catch {
        decodedProfileSegment = profileMatch[1];
      }

      const profileSegment = String(decodedProfileSegment || "").trim();
      const numericProfileId = /^\d+$/.test(profileSegment) ? Number(profileSegment) : null;

      return {
        kind: "profile",
        profileId: numericProfileId,
        profileSlug: profileSegment || null,
        homeAction: null,
      };
    }

    return { kind: "not-found", profileId: null, homeAction: null };
  };

  const [route, setRoute] = useState(() => parseRoute(window.location.pathname, window.location.search));
  const isMessagesRoute = route.kind === "messages";

  const [authUser, setAuthUser] = useState(null);
  const [banClockNow, setBanClockNow] = useState(() => Date.now());
  const [isAuthBootstrapping, setIsAuthBootstrapping] = useState(true);
  const [profileSetupAuth, setProfileSetupAuth] = useState(() => {
    const raw = sessionStorage.getItem("vibe_profile_setup_auth");
    return safeParseStoredJson(raw);
  });
  const [paymentStatusPopup, setPaymentStatusPopup] = useState(null);
  const [redirectCountdown, setRedirectCountdown] = useState(0);
  const paymentStatusTimerRef = useRef(null);

  const syncAuthUserFromServer = useCallback(async (signal) => {
    try {
      const response = await fetch(`${API_BASE}/accounts/me/profile/`, {
        method: "GET",
        credentials: "include",
        signal,
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setAuthUser(null);
        return;
      }

      const normalizedUsername = String(data?.username || "").trim();
      if (!normalizedUsername) {
        setAuthUser(null);
        return;
      }

      setAuthUser({
        id: Number(data?.id || 0) || null,
        username: normalizedUsername,
        email: String(data?.email || "").trim(),
        is_admin: Boolean(data?.is_admin),
        is_premium_member: Boolean(data?.is_premium_member),
        is_email_verified: Boolean(data?.is_email_verified),
        is_banned: Boolean(data?.is_banned),
        banned_until: data?.banned_until || null,
      });
    } catch {
      setAuthUser(null);
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search || "");
    const paymentStatus = String(params.get("payment_status") || "").trim().toLowerCase();
    if (paymentStatus) {
      const errorMessage = String(params.get("error") || "").trim();
      const txnid = String(params.get("txnid") || "").trim();
      const amount = String(params.get("amount") || "").trim();
      const productinfo = String(params.get("productinfo") || "").trim().toLowerCase();

      setPaymentStatusPopup({
        status: paymentStatus === "success" ? "success" : "failure",
        error: errorMessage,
        txnid,
        amount,
        productinfo,
      });

      params.delete("payment_status");
      params.delete("error");
      params.delete("txnid");
      params.delete("amount");
      params.delete("productinfo");
      const nextQuery = params.toString();
      const nextUrl = nextQuery ? `${window.location.pathname}?${nextQuery}` : window.location.pathname;
      window.history.replaceState({}, "", nextUrl);

      setRedirectCountdown(7);
    }

    let isMounted = true;

    const bootstrapAuth = async () => {
      // Cleanup legacy auth cache now that server session is the auth source.
      localStorage.removeItem("vibe_auth_user");

      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), AUTH_BOOTSTRAP_TIMEOUT_MS);
      try {
        await syncAuthUserFromServer(controller.signal);
      } finally {
        window.clearTimeout(timeoutId);
        if (isMounted) {
          setIsAuthBootstrapping(false);
        }
      }
    };

    bootstrapAuth();

    return () => {
      isMounted = false;
    };
  }, [syncAuthUserFromServer]);

  const handleAuthSuccess = (user, setupAuth = null) => {
    const normalizedUser = user
      ? {
          ...user,
          is_email_verified: Boolean(user.is_email_verified || user.isEmailVerified),
        }
      : user;
    setAuthUser(normalizedUser);
    setIsAuthBootstrapping(false);
    setProfileSetupAuth(setupAuth);

    if (setupAuth) {
      sessionStorage.setItem("vibe_profile_setup_auth", JSON.stringify(setupAuth));
      return;
    }

    sessionStorage.removeItem("vibe_profile_setup_auth");
  };

  const handleLogout = async () => {
    const csrfToken = getCookieValue("csrftoken");

    await fetch(`${API_BASE}/accounts/logout/`, {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...(csrfToken ? { "X-CSRFToken": csrfToken } : {}),
      },
      body: JSON.stringify({}),
    }).catch(() => {
      // Continue with local logout even if network call fails.
    });

    fetch(`${API_BASE}/accounts/me/presence/`, {
      method: "POST",
      credentials: "include",
      keepalive: true,
      headers: {
        "Content-Type": "application/json",
        ...(csrfToken ? { "X-CSRFToken": csrfToken } : {}),
      },
      body: JSON.stringify({ is_online: false }),
    }).catch(() => {
      // Presence update is best-effort during logout.
    });

    sessionStorage.removeItem("vibe_profile_setup_auth");
    setAuthUser(null);
    setProfileSetupAuth(null);
    setIsAuthBootstrapping(false);
  };

  const handleProfileSetupComplete = () => {
    sessionStorage.removeItem("vibe_profile_setup_auth");
    setProfileSetupAuth(null);
  };

  const [isCaptureBlocked, setIsCaptureBlocked] = useState(false);
  const [activeInfoPage, setActiveInfoPage] = useState(null);
  const [reviewToast, setReviewToast] = useState(null);
  const reviewToastTimerRef = useRef(null);

  useEffect(() => {
    const handlePopState = () => {
      setRoute(parseRoute(window.location.pathname, window.location.search));
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const handleGoHomeFrom404 = () => {
    window.history.replaceState({}, "", "/");
    setRoute({ kind: "home", profileId: null });
    window.scrollTo({ top: 0, behavior: "auto" });
  };

  useEffect(() => {
    const onKeyDown = (event) => {
      const key = event.key.toLowerCase();
      const isDevToolsCombo =
        event.key === "F12" ||
        (event.ctrlKey && event.shiftKey && (key === "i" || key === "j" || key === "c")) ||
        (event.ctrlKey && key === "u");

      if (isDevToolsCombo) {
        event.preventDefault();
      }

      if (event.key === "PrintScreen") {
        setIsCaptureBlocked(true);
        window.setTimeout(() => setIsCaptureBlocked(false), 1400);
      }
    };

    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (reviewToastTimerRef.current) {
        window.clearTimeout(reviewToastTimerRef.current);
        reviewToastTimerRef.current = null;
      }
      if (paymentStatusTimerRef.current) {
        window.clearInterval(paymentStatusTimerRef.current);
        paymentStatusTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!paymentStatusPopup || redirectCountdown <= 0) return undefined;

    const timerId = window.setTimeout(() => {
      setRedirectCountdown((prev) => {
        const next = prev - 1;
        if (next <= 0) {
          setPaymentStatusPopup(null);
          window.history.replaceState({}, "", "/");
          window.location.reload();
        }
        return next;
      });
    }, 1000);

    return () => window.clearTimeout(timerId);
  }, [paymentStatusPopup, redirectCountdown]);

  const bannedUntilMs = authUser?.banned_until ? new Date(authUser.banned_until).getTime() : 0;
  const isBanActive = Boolean(authUser?.is_banned && Number.isFinite(bannedUntilMs) && bannedUntilMs > banClockNow);
  const shouldShowBanOverlay = isBanActive && route.kind !== "contact-us";

  useEffect(() => {
    if (!isBanActive) {
      return undefined;
    }

    const timerId = window.setInterval(() => {
      setBanClockNow(Date.now());
    }, 1000);

    return () => {
      window.clearInterval(timerId);
    };
  }, [isBanActive]);

  useEffect(() => {
    if (!authUser) return undefined;
    return undefined;
  }, [authUser]);

  const openInfoPageWithLoader = (pageKey) => {
    if (!pageKey) return;

    const legalRouteMap = {
      "privacy-policy": "/policy",
      "terms-of-service": "/terms",
      "refund-cancellation-policy": "/refund",
    };

    if (legalRouteMap[pageKey]) {
      setActiveInfoPage(null);
      window.history.pushState({}, "", legalRouteMap[pageKey]);
      setRoute(parseRoute(window.location.pathname, window.location.search));
      forceScrollToTop();
      return;
    }

    if (pageKey === "contact-us") {
      setActiveInfoPage(null);
      window.history.pushState({}, "", "/contact-us");
      setRoute(parseRoute(window.location.pathname, window.location.search));
      forceScrollToTop();
      return;
    }

    setActiveInfoPage(pageKey);
    forceScrollToTop();
  };

  const openSupportContactForm = () => {
    setActiveInfoPage(null);
    window.history.pushState({}, "", "/contact-us");
    setRoute(parseRoute(window.location.pathname, window.location.search));
    forceScrollToTop();
  };

  useLayoutEffect(() => {
    if (!activeInfoPage) return undefined;

    forceScrollToTop();
    const timerId = window.setTimeout(forceScrollToTop, 20);

    return () => {
      window.clearTimeout(timerId);
    };
  }, [activeInfoPage]);

  const currentViewKey = [
    route.kind,
    route.profileId ?? "none",
    route.profileSlug ?? "none",
    route.matchId ?? "none",
    route.userId ?? "none",
    activeInfoPage || "none",
    authUser ? "auth" : "guest",
  ].join(":");
  const isHomeDeckRoute = Boolean(authUser) && route.kind === "home" && !activeInfoPage;
  const isAuthLandingRoute = !authUser && route.kind === "home" && !activeInfoPage;
  const isContactRoute = route.kind === "contact-us";
  const isAdminPanelRoute = route.kind === "admin-panel";
  const shellThemeClass = isHomeDeckRoute
    ? "bg-[#04070f]"
    : isContactRoute || isAdminPanelRoute
      ? "bg-[#060912]"
      : "cute-theme-shell";
  const shouldShowThemeBlobs = !isHomeDeckRoute && !isContactRoute && !isAuthLandingRoute && !isAdminPanelRoute;

  const renderCurrentView = () => {
    if (route.kind === "not-found") {
      return <NotFoundPage onGoHome={handleGoHomeFrom404} />;
    }

    if (route.kind === "info") {
      return (
        <InfoPage
          pageKey={route.pageKey || "privacy-policy"}
          onBack={() => {
            setActiveInfoPage(null);
            window.history.replaceState({}, "", "/");
            setRoute(parseRoute("/", ""));
            window.scrollTo({ top: 0, behavior: "auto" });
          }}
          onAuthRefresh={syncAuthUserFromServer}
        />
      );
    }

    if (route.kind === "profile" && authUser) {
      return (
        <ProfileViewPage
          profileId={route.profileId}
          profileSlug={route.profileSlug}
          onLogout={handleLogout}
          onOpenMessages={(userId) => {
            const resolvedUserId = Number(userId || 0);
            const nextPath = resolvedUserId > 0 ? `/messages?user=${resolvedUserId}` : "/messages";
            window.history.pushState({}, "", nextPath);
            setRoute(parseRoute(window.location.pathname, window.location.search));
            window.scrollTo({ top: 0, behavior: "auto" });
          }}
          onBack={() => {
            window.history.pushState({}, "", "/");
            setRoute({ kind: "home", profileId: null });
            window.scrollTo({ top: 0, behavior: "auto" });
          }}
        />
      );
    }

    if (route.kind === "admin-panel" && authUser) {
      return (
        <AdminPanelPage
          onBack={() => {
            window.history.pushState({}, "", "/");
            setRoute({ kind: "home", profileId: null });
            window.scrollTo({ top: 0, behavior: "auto" });
          }}
        />
      );
    }

    if (route.kind === "messages" && authUser) {
      return (
        <MessagesPage
          authUser={authUser}
          onLogout={handleLogout}
          onOpenBoostPlans={() => {
            window.history.pushState({}, "", "/boost-plans");
            setRoute(parseRoute(window.location.pathname, window.location.search));
            window.scrollTo({ top: 0, behavior: "auto" });
          }}
          onOpenPremium={() => {
            window.history.pushState({}, "", "/?action=premium-membership");
            setRoute(parseRoute(window.location.pathname, window.location.search));
            window.scrollTo({ top: 0, behavior: "auto" });
          }}
          initialMatchId={route.matchId}
          initialUserId={route.userId}
          onBack={() => {
            window.history.pushState({}, "", "/");
            setRoute({ kind: "home", profileId: null });
            window.scrollTo({ top: 0, behavior: "auto" });
          }}
        />
      );
    }

    if (route.kind === "subscriptions" && authUser) {
      return (
        <MySubscriptionsPage
          onBack={() => {
            window.history.pushState({}, "", "/");
            setRoute({ kind: "home", profileId: null, homeAction: null });
            window.scrollTo({ top: 0, behavior: "auto" });
          }}
          onOpenBoostPlans={() => {
            window.history.pushState({}, "", "/boost-plans");
            setRoute(parseRoute(window.location.pathname, window.location.search));
            window.scrollTo({ top: 0, behavior: "auto" });
          }}
          onOpenHome={() => {
            window.history.pushState({}, "", "/?action=now-online");
            setRoute(parseRoute(window.location.pathname, window.location.search));
            window.scrollTo({ top: 0, behavior: "auto" });
          }}
          onOpenSearch={() => {
            window.history.pushState({}, "", "/?action=search");
            setRoute(parseRoute(window.location.pathname, window.location.search));
            window.scrollTo({ top: 0, behavior: "auto" });
          }}
          onOpenMatches={() => {
            window.history.pushState({}, "", "/?action=matches");
            setRoute(parseRoute(window.location.pathname, window.location.search));
            window.scrollTo({ top: 0, behavior: "auto" });
          }}
          onOpenViews={() => {
            window.history.pushState({}, "", "/?action=views");
            setRoute(parseRoute(window.location.pathname, window.location.search));
            window.scrollTo({ top: 0, behavior: "auto" });
          }}
          onOpenMessages={() => {
            window.history.pushState({}, "", "/messages");
            setRoute(parseRoute(window.location.pathname, window.location.search));
            window.scrollTo({ top: 0, behavior: "auto" });
          }}
          onOpenFavourites={() => {
            window.history.pushState({}, "", "/?action=favourites");
            setRoute(parseRoute(window.location.pathname, window.location.search));
            window.scrollTo({ top: 0, behavior: "auto" });
          }}
          onOpenSettings={() => {
            window.history.pushState({}, "", "/?action=settings");
            setRoute(parseRoute(window.location.pathname, window.location.search));
            window.scrollTo({ top: 0, behavior: "auto" });
          }}
          onOpenProfileMenu={() => {
            window.history.pushState({}, "", "/?action=profile-menu");
            setRoute(parseRoute(window.location.pathname, window.location.search));
            window.scrollTo({ top: 0, behavior: "auto" });
          }}
          onOpenPremium={() => {
            window.history.pushState({}, "", "/?action=premium-membership");
            setRoute(parseRoute(window.location.pathname, window.location.search));
            window.scrollTo({ top: 0, behavior: "auto" });
          }}
        />
      );
    }

    if (route.kind === "boost-plans" && authUser) {
      return (
        <BoostPlansPage
          onBack={() => {
            window.history.pushState({}, "", "/");
            setRoute({ kind: "home", profileId: null, homeAction: null });
            window.scrollTo({ top: 0, behavior: "auto" });
          }}
          onOpenHome={() => {
            window.history.pushState({}, "", "/?action=now-online");
            setRoute(parseRoute(window.location.pathname, window.location.search));
            window.scrollTo({ top: 0, behavior: "auto" });
          }}
          onOpenPremium={() => {
            setActiveInfoPage("premium-membership");
            forceScrollToTop();
          }}
        />
      );
    }

    if (route.kind === "contact-us") {
      return (
        <ContactUsPage
          onBack={() => {
            window.history.pushState({}, "", "/");
            setRoute({ kind: "home", profileId: null, homeAction: null });
            window.scrollTo({ top: 0, behavior: "auto" });
          }}
        />
      );
    }

    if (route.kind === "payment-status") {
      return (
        <PaymentStatusPage
          onBackToHome={() => {
            window.history.pushState({}, "", "/");
            setRoute({ kind: "home", profileId: null, homeAction: null });
            window.scrollTo({ top: 0, behavior: "auto" });
          }}
          onBackToPremium={() => {
            window.history.pushState({}, "", "/?action=premium-membership");
            setRoute(parseRoute(window.location.pathname, window.location.search));
            window.scrollTo({ top: 0, behavior: "auto" });
          }}
        />
      );
    }

    if (activeInfoPage) {
      return (
        <InfoPage
          pageKey={activeInfoPage}
          onBack={() => {
            setActiveInfoPage(null);
            window.history.replaceState({}, "", "/");
            setRoute(parseRoute("/", ""));
            window.scrollTo({ top: 0, behavior: "auto" });
          }}
          onAuthRefresh={syncAuthUserFromServer}
        />
      );
    }

    if (isAuthBootstrapping && !authUser) {
      return (
        <main
          className="flex min-h-screen items-center justify-center bg-matte bg-grain px-4 text-white"
          style={{ minHeight: "100vh", color: "#f8fafc", backgroundColor: "#08090b" }}
        >
          <div
            className="rounded-2xl border border-white/15 bg-black/30 px-5 py-4 text-sm text-white/80 backdrop-blur-sm"
            style={{
              border: "1px solid rgba(255,255,255,0.2)",
              borderRadius: "16px",
              background: "rgba(0,0,0,0.42)",
              fontFamily: "Poppins, sans-serif",
              color: "#e5e7eb",
            }}
          >
            Restoring secure session...
          </div>
        </main>
      );
    }

    if (!authUser) {
      return (
        <AuthPage
          onAuthSuccess={handleAuthSuccess}
          onOpenSupport={openSupportContactForm}
          initialMode={route.kind === "reset-password" ? "reset" : "login"}
          resetUid={route.kind === "reset-password" ? route.uid : ""}
          resetToken={route.kind === "reset-password" ? route.token : ""}
        />
      );
    }

    return (
      <SwipeDeck
        authUser={authUser}
        onLogout={handleLogout}
        profileSetupAuth={profileSetupAuth}
        onProfileSetupComplete={handleProfileSetupComplete}
        onOpenInfoPage={openInfoPageWithLoader}
        onOpenBoostPlans={() => {
          window.history.pushState({}, "", "/boost-plans");
          setRoute(parseRoute(window.location.pathname, window.location.search));
          window.scrollTo({ top: 0, behavior: "auto" });
        }}
        onOpenSubscriptions={() => {
          window.history.pushState({}, "", "/my-subscriptions");
          setRoute(parseRoute(window.location.pathname, window.location.search));
          window.scrollTo({ top: 0, behavior: "auto" });
        }}
        initialQuickAction={route.homeAction}
        onOpenMessages={(matchId = null, userId = null) => {
          const normalizedMatchId = Number(matchId || 0);
          const normalizedUserId = Number(userId || 0);

          if (normalizedMatchId > 0) {
            window.history.pushState({}, "", `/messages/${normalizedMatchId}`);
          } else if (normalizedUserId > 0) {
            window.history.pushState({}, "", `/messages?user=${normalizedUserId}`);
          } else {
            window.history.pushState({}, "", "/messages");
          }

          setRoute(parseRoute(window.location.pathname, window.location.search));
          window.scrollTo({ top: 0, behavior: "auto" });
        }}
        onOpenContactUs={() => {
          window.history.pushState({}, "", "/contact-us");
          setRoute(parseRoute(window.location.pathname, window.location.search));
          window.scrollTo({ top: 0, behavior: "auto" });
        }}
      />
    );
  };

  return (
    <>
      <div
        className={`${shellThemeClass} relative overflow-x-hidden ${isMessagesRoute ? "min-h-screen" : isHomeDeckRoute || isContactRoute || isAuthLandingRoute || isAdminPanelRoute ? "h-auto" : "min-h-screen"} ${isCaptureBlocked ? "anti-capture-blur" : ""}`}
        style={
          isMessagesRoute
            ? {
                height: "var(--app-height, 100dvh)",
                minHeight: "var(--app-height, 100dvh)",
              }
            : undefined
        }
      >
        {shouldShowThemeBlobs ? <div aria-hidden="true" className="cute-theme-blob cute-theme-blob-cyan" /> : null}
        {shouldShowThemeBlobs ? <div aria-hidden="true" className="cute-theme-blob cute-theme-blob-pink" /> : null}
        {shouldShowThemeBlobs ? <div aria-hidden="true" className="cute-theme-blob cute-theme-blob-gold" /> : null}

        <div key={currentViewKey} className="relative z-[2]">
          {renderCurrentView()}
        </div>
      </div>

      {route.kind !== "not-found" && !isMessagesRoute && route.kind !== "subscriptions" && route.kind !== "boost-plans" && !activeInfoPage ? (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.38, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
        >
          <SiteFooter onOpenPage={openInfoPageWithLoader} flat={route.kind === "contact-us"} />
        </motion.div>
      ) : null}

      {isCaptureBlocked && (
        <div className="security-toast">Screenshot attempt detected.</div>
      )}

      {reviewToast ? (
        <div
          className="fixed bottom-6 right-4 z-[170] w-[min(92vw,460px)] rounded-xl border px-4 py-3 shadow-[0_0_28px_rgba(0,0,0,0.45)] backdrop-blur-sm"
          style={{
            borderColor:
              reviewToast.level === "success"
                ? "rgba(109,242,190,0.55)"
                : reviewToast.level === "error"
                  ? "rgba(255,107,123,0.65)"
                  : "rgba(10,176,255,0.5)",
            background:
              reviewToast.level === "success"
                ? "rgba(20,68,52,0.82)"
                : reviewToast.level === "error"
                  ? "rgba(88,24,32,0.84)"
                  : "rgba(10,24,44,0.84)",
          }}
        >
          <p className="text-sm font-semibold text-white">Photo Review Update</p>
          <p className="mt-1 text-sm text-white/90">{reviewToast.message}</p>
        </div>
      ) : null}

      {paymentStatusPopup ? (
        <div className="fixed inset-0 z-[210] flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm">
          <div
            className="w-full max-w-md rounded-2xl border p-5 text-center shadow-[0_0_35px_rgba(0,0,0,0.45)]"
            style={{
              borderColor:
                paymentStatusPopup.status === "success"
                  ? "rgba(109,242,190,0.45)"
                  : "rgba(255,138,138,0.55)",
              background:
                paymentStatusPopup.status === "success"
                  ? "rgba(11,31,26,0.95)"
                  : "rgba(25,11,11,0.95)",
            }}
          >
            <p className="font-display text-2xl text-white">
              {paymentStatusPopup.status === "success" ? "Success" : "Payment Failed"}
            </p>
            <p className="mt-2 text-sm text-white/80">
              {paymentStatusPopup.status === "success"
                ? paymentStatusPopup.productinfo?.includes("boost")
                  ? "Your boost is now active on your account."
                  : "Premium perks are now active on your account."
                : "Payment was cancelled or failed. Please try again."}
            </p>
            {paymentStatusPopup.txnid ? (
              <p className="mt-2 text-xs text-white/60">Transaction ID: {paymentStatusPopup.txnid}</p>
            ) : null}
            <p className="mt-3 text-xs text-white/50">Redirecting in {redirectCountdown} second{redirectCountdown !== 1 ? "s" : ""}...</p>
          </div>
        </div>
      ) : null}

      {shouldShowBanOverlay ? (
        <div className="fixed inset-0 z-[320] flex items-center justify-center bg-[rgba(2,4,10,0.86)] px-4 py-6 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-[#ff6b6b]/45 bg-[linear-gradient(160deg,rgba(30,8,16,0.98),rgba(15,10,24,0.98))] p-5 shadow-[0_0_48px_rgba(255,107,107,0.25)]">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#ffb9c9]">Account Restricted</p>
            <p className="mt-2 font-display text-2xl text-white">Access Temporarily Blocked</p>
            <button
              type="button"
              onClick={openSupportContactForm}
              className="mt-3 inline-flex items-center gap-2 rounded-lg border border-[#ff8cab]/35 bg-[#ff8cab]/12 px-2.5 py-1 text-xs font-semibold text-[#ffd7e2] transition hover:bg-[#ff8cab]/20"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M4 12a8 8 0 0 1 16 0" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                <rect x="3" y="11" width="4" height="7" rx="1.4" stroke="currentColor" strokeWidth="1.6" />
                <rect x="17" y="11" width="4" height="7" rx="1.4" stroke="currentColor" strokeWidth="1.6" />
                <path d="M12 19v1.2a2 2 0 0 1-2 2H8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
              Support
            </button>
            <p className="mt-3 text-sm leading-relaxed text-white/85">
              You are banned from Hartsy for being violating the environment of Hartsy.
            </p>
            <p className="mt-4 rounded-lg border border-[#ff6b6b]/35 bg-[#ff6b6b]/12 px-3 py-2 text-sm font-semibold text-[#ffd1d1]">
              Time remaining: {formatBanRemainingLabel(authUser?.banned_until, banClockNow)}
            </p>
          </div>
        </div>
      ) : null}
    </>
  );
}
