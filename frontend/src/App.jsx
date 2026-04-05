import { useEffect, useLayoutEffect, useRef, useState } from "react";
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

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api";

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

    const profileMatch = pathname.match(/^\/profile\/(\d+)\/?$/);
    if (profileMatch) {
      return { kind: "profile", profileId: Number(profileMatch[1]), homeAction: null };
    }

    return { kind: "not-found", profileId: null, homeAction: null };
  };

  const [route, setRoute] = useState(() => parseRoute(window.location.pathname, window.location.search));
  const isMessagesRoute = route.kind === "messages";

  const [authUser, setAuthUser] = useState(() => {
    const raw = localStorage.getItem("vibe_auth_user");
    return safeParseStoredJson(raw);
  });
  const [profileSetupAuth, setProfileSetupAuth] = useState(() => {
    const raw = sessionStorage.getItem("vibe_profile_setup_auth");
    return safeParseStoredJson(raw);
  });

  const handleAuthSuccess = (user, setupAuth = null) => {
    localStorage.setItem("vibe_auth_user", JSON.stringify(user));
    setAuthUser(user);
    setProfileSetupAuth(setupAuth);

    if (setupAuth) {
      sessionStorage.setItem("vibe_profile_setup_auth", JSON.stringify(setupAuth));
      return;
    }

    sessionStorage.removeItem("vibe_profile_setup_auth");
  };

  const handleLogout = () => {
    const csrfToken = getCookieValue("csrftoken");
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

    localStorage.removeItem("vibe_auth_user");
    sessionStorage.removeItem("vibe_profile_setup_auth");
    setAuthUser(null);
    setProfileSetupAuth(null);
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
    };
  }, []);

  useEffect(() => {
    if (!authUser) return undefined;
    return undefined;
  }, [authUser]);

  const openInfoPageWithLoader = (pageKey) => {
    if (!pageKey) return;
    setActiveInfoPage(pageKey);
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
    route.matchId ?? "none",
    route.userId ?? "none",
    activeInfoPage || "none",
    authUser ? "auth" : "guest",
  ].join(":");

  const renderCurrentView = () => {
    if (route.kind === "not-found") {
      return <NotFoundPage onGoHome={handleGoHomeFrom404} />;
    }

    if (route.kind === "profile" && authUser) {
      return (
        <ProfileViewPage
          profileId={route.profileId}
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
        />
      );
    }

    if (!authUser) {
      return <AuthPage onAuthSuccess={handleAuthSuccess} />;
    }

    return (
      <SwipeDeck
        authUser={authUser}
        onLogout={handleLogout}
        profileSetupAuth={profileSetupAuth}
        onProfileSetupComplete={handleProfileSetupComplete}
        onOpenInfoPage={openInfoPageWithLoader}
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
      />
    );
  };

  return (
    <>
      <div className={`cute-theme-shell relative overflow-x-hidden ${isMessagesRoute ? "h-screen" : "min-h-screen"} ${isCaptureBlocked ? "anti-capture-blur" : ""}`}>
        <div aria-hidden="true" className="cute-theme-blob cute-theme-blob-cyan" />
        <div aria-hidden="true" className="cute-theme-blob cute-theme-blob-pink" />
        <div aria-hidden="true" className="cute-theme-blob cute-theme-blob-gold" />

        <div key={currentViewKey} className="relative z-[2]">
          {renderCurrentView()}
        </div>
      </div>

      {authUser && route.kind !== "not-found" && !isMessagesRoute && route.kind !== "subscriptions" && !activeInfoPage ? (
        <motion.section
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.42, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
          className="w-full border-y border-white/10 bg-gradient-to-r from-[#07111f] via-[#0f1f36] to-[#1a0f2e] px-3 py-4 sm:px-4 md:px-8 md:py-5"
        >
          <div className="mx-auto flex w-full max-w-[1460px] flex-col items-center justify-between gap-3 rounded-xl border border-[#0ab0ff]/35 bg-black/30 px-4 py-4 text-center shadow-[0_0_24px_rgba(10,176,255,0.18)] backdrop-blur-sm sm:rounded-2xl md:flex-row md:px-6 md:text-left">
            <div>
              <p className="font-accent text-[11px] uppercase tracking-[0.18em] text-[#9fdcff]">Sponsored</p>
              <p className="mt-1 font-display text-xl text-white sm:text-2xl">Spark Plus Banner</p>
              <p className="mt-1 text-sm text-white/75">Boost your profile and get seen by more real matches today.</p>
            </div>
            <button
              type="button"
              className="w-full rounded-full border border-[#ff4f9d]/45 bg-[#ff4f9d]/15 px-5 py-2 text-sm font-semibold text-[#ffd5e8] transition hover:bg-[#ff4f9d]/25 sm:w-auto"
            >
              Promote Now
            </button>
          </div>
        </motion.section>
      ) : null}

      {route.kind !== "not-found" && !isMessagesRoute && route.kind !== "subscriptions" && !activeInfoPage ? (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.38, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
        >
          <SiteFooter onOpenPage={openInfoPageWithLoader} />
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
    </>
  );
}
