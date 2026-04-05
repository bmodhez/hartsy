import { useEffect, useMemo, useState } from "react";
import navLogo from "../assets/navlogo.png";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api";

const formatDateLabel = (value) => {
  if (!value) return "-";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "-";
  return parsed.toLocaleDateString();
};

const getStatusMeta = (status) => {
  const normalized = String(status || "").trim().toLowerCase();
  if (normalized === "active") {
    return {
      label: "Active",
      borderColor: "rgba(109,242,190,0.5)",
      badgeBackground: "rgba(109,242,190,0.15)",
      badgeColor: "#b7ffe3",
      cardBackground: "rgba(15,47,35,0.45)",
    };
  }

  return {
    label: "Ended",
    borderColor: "rgba(255,179,120,0.45)",
    badgeBackground: "rgba(255,179,120,0.14)",
    badgeColor: "#ffd9bc",
    cardBackground: "rgba(54,30,14,0.4)",
  };
};

export default function MySubscriptionsPage({
  onBack,
  onOpenPremium,
  onOpenHome,
  onOpenSearch,
  onOpenMatches,
  onOpenViews,
  onOpenMessages,
  onOpenFavourites,
  onOpenSettings,
  onOpenProfileMenu,
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [isPremiumMember, setIsPremiumMember] = useState(false);
  const [pendingSubmission, setPendingSubmission] = useState(null);
  const [subscriptions, setSubscriptions] = useState([]);

  const loadSubscriptions = async () => {
    setLoading(true);
    setError("");

    try {
      const response = await fetch(`${API_BASE}/accounts/me/premium/submissions/`, {
        method: "GET",
        credentials: "include",
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(typeof data?.detail === "string" ? data.detail : "Unable to load subscriptions right now.");
      }

      setIsPremiumMember(Boolean(data?.is_premium_member));
      setPendingSubmission(data?.submission || null);
      setSubscriptions(Array.isArray(data?.subscriptions) ? data.subscriptions : []);
    } catch (err) {
      setError(err.message || "Unable to load subscriptions right now.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSubscriptions();
  }, []);

  const sortedSubscriptions = useMemo(() => {
    return subscriptions
      .slice()
      .sort((left, right) => {
        const leftTime = new Date(left?.activated_at || left?.created_at || 0).getTime();
        const rightTime = new Date(right?.activated_at || right?.created_at || 0).getTime();
        return rightTime - leftTime;
      });
  }, [subscriptions]);

  const topNavItems = [
    { key: "home", label: "Hartsy Members", action: onOpenHome },
    { key: "search", label: "Search", action: onOpenSearch },
    { key: "matches", label: "Matches", action: onOpenMatches },
    { key: "views", label: "Views", action: onOpenViews },
    { key: "messages", label: "Messages", action: onOpenMessages },
  ];

  const pendingCount = pendingSubmission ? 1 : 0;

  return (
    <main className="h-[calc(100vh-0.5rem)] bg-matte bg-grain px-3 pb-2 pt-2 text-white sm:px-4 sm:pb-3 sm:pt-3">
      <section className="mx-auto h-full w-full max-w-[1460px]">
        <div className="flex h-full flex-col rounded-2xl border border-white/15 bg-[#0a1222]/88 shadow-[0_0_40px_rgba(10,176,255,0.14)] backdrop-blur-xl">
          <div className="flex flex-wrap items-center gap-2 border-b border-white/10 bg-gradient-to-r from-[#09172a] via-[#122845] to-[#211336] px-3 py-2.5 sm:px-4 sm:py-3">
            <img src={navLogo} alt="Hartsy" className="order-1 h-10 w-auto sm:h-12" />

            <div className="order-3 w-full overflow-x-auto whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:order-2 md:w-auto md:flex-1 md:px-2">
              <div className="inline-flex min-w-max items-center gap-1 text-white">
                {topNavItems.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => item.action?.()}
                    className="relative shrink-0 rounded-xl px-3 py-2 text-sm font-semibold text-[rgba(255,255,255,0.78)] transition duration-200 hover:text-white sm:px-4 sm:text-base md:px-5 md:text-lg"
                  >
                    {item.label}
                  </button>
                ))}

                <button
                  type="button"
                  className="relative shrink-0 rounded-xl px-3 py-2 text-sm font-semibold text-white transition duration-200 sm:px-4 sm:text-base md:px-5 md:text-lg"
                >
                  <span className="absolute inset-0 -z-10 rounded-xl border border-[#0ab0ff]/45 bg-gradient-to-r from-[#0ab0ff]/25 to-[#ff4f9d]/20 shadow-[0_0_18px_rgba(10,176,255,0.25)]" />
                  <span className="absolute bottom-0 left-3 right-3 h-[2px] rounded-full bg-[#9fdcff] shadow-[0_0_10px_rgba(159,220,255,0.85)]" />
                  My Subscriptions
                </button>

                <button
                  type="button"
                  onClick={() => onOpenPremium?.()}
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
              <button
                type="button"
                aria-label="Notifications"
                title="Notifications"
                onClick={() => loadSubscriptions()}
                className="relative rounded-xl border border-white/20 bg-white/5 p-1.5 text-white/80 transition hover:-translate-y-0.5 hover:border-[#0ab0ff]/45 hover:text-[#9fdcff]"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M6 9a6 6 0 1 1 12 0v4.5l1.5 2.5h-15L6 13.5V9Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
                  <path d="M9.5 18a2.5 2.5 0 0 0 5 0" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                </svg>
                {pendingCount > 0 ? (
                  <span className="absolute -right-1 -top-1 min-w-[16px] rounded-full bg-[#ff4f9d] px-1 text-center text-[10px] font-semibold text-white">
                    {pendingCount}
                  </span>
                ) : null}
              </button>

              <button
                type="button"
                aria-label="Favourites"
                title="Favourites"
                onClick={() => onOpenFavourites?.()}
                className="relative rounded-xl border border-white/20 bg-white/5 p-1.5 text-white/80 transition hover:-translate-y-0.5 hover:border-[#ff4f9d]/45 hover:text-[#ffd5e8]"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M12 20s-6.5-4.25-8.5-7.25A5 5 0 0 1 12 6a5 5 0 0 1 8.5 6.75C18.5 15.75 12 20 12 20Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
                </svg>
              </button>

              <button
                type="button"
                aria-label="Settings"
                title="Settings"
                onClick={() => onOpenSettings?.()}
                className="rounded-xl border border-white/20 bg-white/5 p-1.5 text-white/80 transition hover:-translate-y-0.5 hover:border-[#0ab0ff]/45 hover:text-[#9fdcff]"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M12 8.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7Z" stroke="currentColor" strokeWidth="1.7" />
                  <path d="m19.4 15.5 1.1 1.9-2 3.4-2.1-.6a8.6 8.6 0 0 1-1.7 1l-.4 2.2H9.7l-.4-2.2a8.6 8.6 0 0 1-1.7-1l-2.1.6-2-3.4 1.1-1.9a8.9 8.9 0 0 1 0-2.1L3.5 11.5l2-3.4 2.1.6a8.6 8.6 0 0 1 1.7-1l.4-2.2h4.6l.4 2.2a8.6 8.6 0 0 1 1.7 1l2.1-.6 2 3.4-1.1 1.9c.1.7.1 1.4 0 2.1Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
                </svg>
              </button>

              <button
                type="button"
                onClick={() => onOpenProfileMenu?.()}
                className="ml-0.5 flex h-8 w-8 items-center justify-center rounded-full border border-[#0ab0ff]/40 bg-[#0ab0ff]/15 text-xs font-semibold text-[#9fdcff] shadow-[0_0_15px_rgba(10,176,255,0.25)]"
                title="Open profile options"
                aria-label="Open profile options"
              >
                <img
                  src="/default-avatar.svg"
                  alt="Profile"
                  className="h-full w-full rounded-full object-cover"
                />
              </button>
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

            <section className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-white/10 bg-black/18">
              <header className="flex items-center gap-3 border-b border-white/10 bg-white/[0.02] px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-white">My Subscriptions</p>
                  <p className="text-xs text-white/65">Manage your premium plan timeline and status.</p>
                </div>

                <button
                  type="button"
                  onClick={loadSubscriptions}
                  disabled={loading}
                  className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/5 px-2.5 py-1.5 text-[11px] font-semibold text-white/80 transition hover:border-[#0ab0ff]/45 hover:text-[#9fdcff] disabled:opacity-60"
                >
                  {loading ? "Refreshing..." : "Refresh"}
                </button>

                <button
                  type="button"
                  onClick={onBack}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/5 px-2.5 py-1.5 text-[11px] font-semibold text-white/80 transition hover:border-[#0ab0ff]/45 hover:text-[#9fdcff]"
                >
                  Back
                </button>
              </header>

              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
                {error ? (
                  <p className="rounded-lg border border-[#ff6b6b]/45 bg-[#ff6b6b]/10 px-3 py-2 text-xs text-[#ffd1d1]">{error}</p>
                ) : null}

                <div className="rounded-xl border border-[#7b5a27]/65 bg-[#120d08]/85 px-3 py-2.5">
                  <p className="text-xs uppercase tracking-[0.11em] text-[#d3b374]">Membership Status</p>
                  <p className="mt-1 text-sm font-semibold text-[#f6d79b]">{isPremiumMember ? "Premium Active" : "No Active Premium Plan"}</p>
                </div>

                {pendingSubmission ? (
                  <div className="rounded-xl border border-[#7b5a27]/65 bg-[#120d08]/85 px-3 py-2.5">
                    <p className="text-xs uppercase tracking-[0.11em] text-[#d3b374]">Pending Verification</p>
                    <p className="mt-1 text-sm font-semibold text-[#f6d79b]">Status: Waiting / Pending</p>
                    <p className="mt-1 text-xs text-[#dfc79a]">
                      Transaction ID: {pendingSubmission.transaction_id || "-"} | Amount: INR {pendingSubmission.amount_inr || 0}/-
                    </p>
                    <p className="mt-1 text-xs text-[#e8d4ac]">Wait for short time, we are verifying your payment.</p>
                  </div>
                ) : null}

                <div className="rounded-xl border border-[#7b5a27]/65 bg-[#120d08]/85 px-3 py-3">
                  <p className="mb-2 text-xs uppercase tracking-[0.11em] text-[#d3b374]">Subscription History</p>

                  {loading ? (
                    <p className="text-xs text-[#dfc79a]">Loading subscriptions...</p>
                  ) : sortedSubscriptions.length === 0 ? (
                    <div className="rounded-lg border border-white/10 bg-black/25 px-3 py-3">
                      <p className="text-xs text-[#dfc79a]">No active or past subscription found.</p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {sortedSubscriptions.map((item) => {
                        const lifecycleStatus = String(item?.lifecycle_status || "ended").toLowerCase() === "active" ? "active" : "ended";
                        const statusMeta = getStatusMeta(lifecycleStatus);

                        return (
                          <article
                            key={`subscription-history-${item.id}`}
                            className="rounded-lg border px-2.5 py-2"
                            style={{
                              borderColor: statusMeta.borderColor,
                              background: statusMeta.cardBackground,
                            }}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-xs font-semibold text-[#f6d79b]">
                                {String(item?.billing_cycle || "monthly").toLowerCase() === "annual" ? "Annual" : "Monthly"} Plan
                              </p>
                              <span
                                className="inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em]"
                                style={{
                                  borderColor: statusMeta.borderColor,
                                  background: statusMeta.badgeBackground,
                                  color: statusMeta.badgeColor,
                                }}
                              >
                                {statusMeta.label}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-[#dfc79a]">Amount: INR {Number(item?.amount_inr || 0)}/-</p>
                            <p className="mt-1 text-xs text-[#dfc79a]">
                              Active from {formatDateLabel(item?.activated_at)} till {formatDateLabel(item?.expires_at)}
                            </p>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              <footer className="border-t border-white/10 bg-white/[0.02] px-3 py-3">
                <button
                  type="button"
                  onClick={() => onOpenPremium?.()}
                  className="w-full rounded-xl border border-[#d6a85a]/55 bg-[#171009] px-4 py-2.5 text-left text-sm font-semibold text-white/90 shadow-[0_0_18px_rgba(214,168,90,0.22)] transition hover:border-[#f5cb85]/70"
                >
                  Buy premium to extend your plan and unlock all chat limits.
                </button>
              </footer>
            </section>

            <aside className="hidden lg:flex lg:justify-center">
              <div className="sticky top-3 flex h-[600px] w-[160px] flex-col items-center justify-center rounded-[1.5rem] border border-white/12 bg-black/20 px-3 text-center backdrop-blur-sm">
                <p className="font-display text-3xl text-white/90">Ads</p>
                <p className="mt-4 text-lg font-semibold text-[#9fdcff]">Slidebar Ads</p>
                <p className="mt-1 text-sm text-white/70">Boost premium clicks.</p>
                <p className="mt-2 text-xs tracking-[0.12em] text-white/60">160px x 600px</p>
              </div>
            </aside>
          </div>
        </div>
      </section>
    </main>
  );
}
