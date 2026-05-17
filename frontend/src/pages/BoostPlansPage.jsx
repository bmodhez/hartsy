import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import payuQr39Image from "../assets/39b.jpg";
import payuQr99Image from "../assets/99b.jpg";
import payuQr199Image from "../assets/199b.jpg";
import payuQr399Image from "../assets/399b.jpg";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api";
const BOOST_APPROVAL_POLL_INTERVAL_MS = 1200;

const BOOST_PLANS = [
  {
    key: "starter",
    title: "Starter",
    badge: "Impulse Buy",
    price: "Rs 39",
    paypalPrice: "$0.49",
    features: ["30 mins Boost", "High Discovery Priority"],
    boosts: "1",
    duration: "30 min",
    visibility: "3x",
    accent: "from-[#0ab0ff]/24 via-[#0ab0ff]/10 to-transparent",
    border: "border-[#0ab0ff]/42",
    glow: "shadow-[0_0_28px_rgba(10,176,255,0.2)]",
  },
  {
    key: "popular",
    title: "Popular",
    badge: "Most Popular",
    price: "Rs 99",
    paypalPrice: "$1.29",
    features: ["90 Minutes Instant Boost", "High Discovery Priority", "Highlight badge"],
    boosts: "3",
    duration: "30 min each",
    visibility: "5x",
    accent: "from-[#ff4f9d]/30 via-[#ff4f9d]/14 to-transparent",
    border: "border-[#ff4f9d]/5",
    glow: "shadow-[0_0_34px_rgba(255,79,157,0.28)]",
    spotlight: true,
  },
  {
    key: "power",
    title: "Power Boost",
    badge: "For Serious Users",
    price: "Rs 199",
    paypalPrice: "$2.49",
    features: ["1 Hour Top Placement", "High Discovery Priority", "Top-Tier Feed Placement"],
    boosts: "1",
    duration: "1 hour",
    visibility: "8x",
    accent: "from-[#f5d28a]/28 via-[#f5d28a]/10 to-transparent",
    border: "border-[#f5d28a]/5",
    glow: "shadow-[0_0_30px_rgba(245,210,138,0.2)]",
  },
  {
    key: "elite",
    title: "Elite Pack",
    badge: "Best Value",
    price: "Rs 399",
    paypalPrice: "$4.99",
    features: ["10 Boosts", "24 Hour priority rotation", "Exclusive Gem Badge"],
    boosts: "10",
    duration: "24 hour priority rotation",
    visibility: "Premium-first placement",
    accent: "from-[#34d399]/26 via-[#34d399]/10 to-transparent",
    border: "border-[#34d399]/5",
    glow: "shadow-[0_0_34px_rgba(52,211,153,0.22)]",
    bestValue: true,
  },
];

const BOOST_APPROVAL_NOTIFICATION_REGEX = /your boost has been active from/i;
const NO_REFUND_BADGE_CLASS =
  "inline-flex items-center rounded-full border border-[#ff6b6b]/65 bg-[#ff6b6b]/16 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#ffd1d1]";
const BOOST_QR_BY_PLAN_KEY = {
  starter: payuQr39Image,
  popular: payuQr99Image,
  power: payuQr199Image,
  elite: payuQr399Image,
};

const getCookieValue = (name) => {
  const cookieString = document.cookie || "";
  const parts = cookieString.split(";").map((part) => part.trim());
  const match = parts.find((part) => part.startsWith(`${name}=`));
  if (!match) return "";
  return decodeURIComponent(match.slice(name.length + 1));
};

export default function BoostPlansPage({ onBack, onOpenPremium, onOpenHome }) {
  const [selectedPlanKey, setSelectedPlanKey] = useState("");
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isPaymentOpen, setIsPaymentOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState("");
  const [paymentCopied, setPaymentCopied] = useState(false);
  const [transactionId, setTransactionId] = useState("");
  const [transactionError, setTransactionError] = useState("");
  const [transactionSubmitted, setTransactionSubmitted] = useState(false);
  const [isSubmittingTransaction, setIsSubmittingTransaction] = useState(false);
  const [showBoostTimingNotice, setShowBoostTimingNotice] = useState(false);
  const [boostApprovalNotice, setBoostApprovalNotice] = useState(null);
  const [activeBoost, setActiveBoost] = useState(null);
  const handledBoostNoticeIdsRef = useRef(new Set());
  const boostTimingNoticeTimerRef = useRef(null);

  const selectedPlan = useMemo(
    () => BOOST_PLANS.find((plan) => plan.key === selectedPlanKey) || null,
    [selectedPlanKey]
  );
  const selectedPlanQrImage = BOOST_QR_BY_PLAN_KEY[selectedPlan?.key] || payuQr39Image;
  const selectedPlanPaymentAmount =
    paymentMethod === "paypal" ? selectedPlan?.paypalPrice || selectedPlan?.price : selectedPlan?.price;

  const gpayUpiId = "mailbhavin12@oksbi";
  const paypalHandle = "@BhaviinModh";

  const openConfirmForPlan = (plan) => {
    setSelectedPlanKey(plan.key);
    setPaymentMethod("");
    setPaymentCopied(false);
    setTransactionId("");
    setTransactionError("");
    setTransactionSubmitted(false);
    setIsPaymentOpen(false);
    setIsConfirmOpen(true);
  };

  const closeConfirmModal = () => {
    setIsConfirmOpen(false);
  };

  const closePaymentModal = () => {
    setIsPaymentOpen(false);
    setPaymentCopied(false);
    setTransactionError("");
    setShowBoostTimingNotice(false);
  };

  const proceedToPayment = () => {
    setIsConfirmOpen(false);
    setIsPaymentOpen(true);
    setShowBoostTimingNotice(true);
    if (boostTimingNoticeTimerRef.current) {
      window.clearTimeout(boostTimingNoticeTimerRef.current);
    }
    boostTimingNoticeTimerRef.current = window.setTimeout(() => {
      setShowBoostTimingNotice(false);
    }, 4000);
  };

  const copyPaymentId = async () => {
    const content = paymentMethod === "paypal" ? paypalHandle : gpayUpiId;
    try {
      await navigator.clipboard.writeText(content);
      setPaymentCopied(true);
      window.setTimeout(() => setPaymentCopied(false), 1600);
    } catch {
      setPaymentCopied(false);
    }
  };

  const ensureCsrfToken = async () => {
    let csrfToken = getCookieValue("csrftoken");
    if (csrfToken) return csrfToken;

    await fetch(`${API_BASE}/accounts/csrf/`, {
      method: "GET",
      credentials: "include",
    });

    csrfToken = getCookieValue("csrftoken");
    if (!csrfToken) {
      throw new Error("Unable to get CSRF token. Refresh page and try again.");
    }

    return csrfToken;
  };

  const markNotificationAsRead = async (notificationId) => {
    const normalizedId = Number(notificationId || 0);
    if (!normalizedId) return;

    try {
      const csrfToken = await ensureCsrfToken();
      await fetch(`${API_BASE}/accounts/me/notifications/mark-read/`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "X-CSRFToken": csrfToken,
        },
        body: JSON.stringify({ notification_id: normalizedId }),
      });
    } catch {
      // Ignore mark-read failures; dismissal should still proceed.
    }
  };

  const handleBoostNoticeOkay = async () => {
    const notificationId = Number(boostApprovalNotice?.id || 0);
    if (notificationId) {
      handledBoostNoticeIdsRef.current.add(notificationId);
      await markNotificationAsRead(notificationId);
    }

    setBoostApprovalNotice(null);
    if (typeof onOpenHome === "function") {
      onOpenHome();
      return;
    }
    onBack?.();
  };

  useEffect(() => {
    let isMounted = true;

    const syncBoostApprovalNotification = async () => {
      try {
        const response = await fetch(`${API_BASE}/accounts/me/notifications/`, {
          method: "GET",
          credentials: "include",
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !isMounted) return;

        const notifications = Array.isArray(data?.notifications) ? data.notifications : [];
        const pendingBoostNotification = notifications.find((item) => {
          const notificationId = Number(item?.id || 0);
          if (!notificationId || item?.is_read) return false;
          if (handledBoostNoticeIdsRef.current.has(notificationId)) return false;
          return BOOST_APPROVAL_NOTIFICATION_REGEX.test(String(item?.message || ""));
        });

        if (pendingBoostNotification) {
          setBoostApprovalNotice(pendingBoostNotification);
        }
      } catch {
        // Keep page stable on transient polling failures.
      }
    };

    syncBoostApprovalNotification();
    const intervalId = window.setInterval(syncBoostApprovalNotification, BOOST_APPROVAL_POLL_INTERVAL_MS);

    const fetchActiveBoost = async () => {
      try {
        const response = await fetch(`${API_BASE}/accounts/me/boost/submissions/`, {
          method: "GET",
          credentials: "include",
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !isMounted) return;

        if (data?.active_boost) {
          setActiveBoost(data.active_boost);
        }
      } catch {
        // Ignore fetch error
      }
    };
    fetchActiveBoost();

    return () => {
      isMounted = false;
      window.clearInterval(intervalId);
      if (boostTimingNoticeTimerRef.current) {
        window.clearTimeout(boostTimingNoticeTimerRef.current);
      }
    };
  }, []);

  const submitTransactionId = async () => {
    const normalizedTransactionId = String(transactionId || "").trim().toUpperCase();
    if (!normalizedTransactionId) {
      setTransactionError("Transaction ID required.");
      setTransactionSubmitted(false);
      return;
    }
    if (normalizedTransactionId.length < 6) {
      setTransactionError("Please enter a valid transaction ID.");
      setTransactionSubmitted(false);
      return;
    }
    if (!selectedPlan?.key) {
      setTransactionError("Please select a boost plan first.");
      setTransactionSubmitted(false);
      return;
    }

    setIsSubmittingTransaction(true);
    try {
      const csrfToken = await ensureCsrfToken();
      const response = await fetch(`${API_BASE}/accounts/me/boost/submissions/`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "X-CSRFToken": csrfToken,
        },
        body: JSON.stringify({
          payment_method: paymentMethod === "gpay" ? "payu" : "paypal",
          plan_key: selectedPlan.key,
          transaction_id: normalizedTransactionId,
        }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(typeof data?.detail === "string" ? data.detail : "Unable to submit boost payment right now.");
      }

      setTransactionError("");
      setTransactionSubmitted(true);
      setTransactionId("");
    } catch (err) {
      setTransactionError(err.message || "Unable to submit boost payment right now.");
      setTransactionSubmitted(false);
    } finally {
      setIsSubmittingTransaction(false);
    }
  };

  useEffect(() => {
    if (!transactionSubmitted) return undefined;

    const timeoutId = window.setTimeout(() => {
      setTransactionSubmitted(false);
      setIsPaymentOpen(false);
      setIsConfirmOpen(false);
      setTransactionError("");
      setTransactionId("");

      if (typeof onOpenHome === "function") {
        onOpenHome();
        return;
      }

      onBack?.();
    }, 3000);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [transactionSubmitted, onOpenHome, onBack]);

  return (
    <main className="min-h-screen bg-[#04070f] px-3 pb-10 pt-3 text-white sm:px-4 sm:pb-12 sm:pt-4 md:px-6">
      <section className="mx-auto w-full max-w-[1200px]">
        <AnimatePresence>
          {boostApprovalNotice ? (
            <motion.div
              className="fixed inset-0 z-[230] flex items-center justify-center bg-black/70 px-4 py-8 backdrop-blur-sm"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
            >
              <motion.section
                initial={{ opacity: 0, y: 22, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 12, scale: 0.97 }}
                transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                className="w-full max-w-md rounded-2xl border border-[#34d399]/45 bg-[#0a1222]/95 p-5 shadow-[0_0_34px_rgba(52,211,153,0.24)]"
              >
                <p className="text-[11px] uppercase tracking-[0.14em] text-[#b9f6df]">Boost Activated</p>
                <p className="mt-2 text-sm leading-relaxed text-white/90">{String(boostApprovalNotice?.message || "")}</p>
                <button
                  type="button"
                  onClick={handleBoostNoticeOkay}
                  className="mt-4 w-full rounded-lg border border-[#34d399]/55 bg-[#34d399]/16 px-3 py-2 text-sm font-semibold text-[#b9f6df] transition hover:bg-[#34d399]/24"
                >
                  Okay
                </button>
              </motion.section>
            </motion.div>
          ) : null}
        </AnimatePresence>

        <div className="mb-4 flex items-center justify-between rounded-2xl border border-white/15 bg-[#0a1222]/85 px-4 py-3 backdrop-blur-xl">
          <button
            type="button"
            onClick={onBack}
            className="rounded-lg border border-white/20 bg-white/5 px-3 py-1.5 text-sm font-semibold text-white/85 transition hover:border-[#0ab0ff]/45 hover:text-[#cfeeff]"
          >
            Back
          </button>
          <p className="text-sm text-white/70">Boost Plans</p>
        </div>

        <motion.section
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
          className="relative overflow-hidden rounded-3xl border border-[#0ab0ff]/28 bg-[linear-gradient(135deg,rgba(8,22,40,0.95),rgba(18,15,36,0.94))] px-5 py-7 shadow-[0_0_45px_rgba(10,176,255,0.16)] sm:px-7 sm:py-8"
        >
          <div className="pointer-events-none absolute -left-10 top-6 h-44 w-44 rounded-full bg-[#0ab0ff]/16 blur-3xl" />
          <div className="pointer-events-none absolute -right-8 bottom-0 h-40 w-40 rounded-full bg-[#ff4f9d]/16 blur-3xl" />

          <p className="font-accent text-[11px] uppercase tracking-[0.18em] text-[#9fdcff]">Boost Placement Engine</p>
          <h1 className="mt-2 font-display text-3xl leading-tight text-white sm:text-4xl md:text-[2.6rem]">
            More Views. More Replies. Faster Matches.
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-white/75 sm:text-base">
            Select a boost pack that fits your pace. Every plan pushes your profile higher in discovery and increases
            your visibility where it matters most.
          </p>
        </motion.section>

        <section className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {BOOST_PLANS.map((plan, index) => (
            <motion.article
              key={plan.key}
              initial={{ opacity: 0, y: 20, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.34, delay: index * 0.06, ease: [0.22, 1, 0.36, 1] }}
              className={`relative overflow-hidden rounded-2xl border bg-[#090f1d]/92 p-4 ${plan.border} ${plan.glow}`}
            >
              <div className={`pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b ${plan.accent}`} />

              <div className="relative z-[2]">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] uppercase tracking-[0.13em] text-white/55">{plan.badge}</p>
                    <h3 className="mt-1 font-display text-2xl text-white">{plan.title}</h3>
                  </div>
                  {plan.spotlight ? (
                    <span className="rounded-full border border-[#ff4f9d]/65 bg-[#ff4f9d]/18 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#ffd5e8]">
                      Hot
                    </span>
                  ) : null}
                  {plan.bestValue ? (
                    <span className="rounded-full border border-[#34d399]/65 bg-[#34d399]/16 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#b9f6df]">
                      Value
                    </span>
                  ) : null}
                </div>

                <div className="mt-3 flex items-center justify-between">
                  <p className="text-3xl font-bold text-white">{plan.price}</p>
                  {activeBoost && activeBoost.plan_key === plan.key ? (
                    <div className="text-right">
                      <p className="text-[10px] uppercase tracking-[0.08em] text-[#34d399]">Active Since</p>
                      <p className="text-xs font-semibold text-white">
                        {new Date(activeBoost.activated_at).toLocaleDateString("en-GB", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                        })}
                      </p>
                    </div>
                  ) : null}
                </div>
                <p className="mt-2">
                  <span className={NO_REFUND_BADGE_CLASS}>No refund</span>
                </p>

                <ul className="mt-4 space-y-2">
                  {plan.features.map((item) => (
                    <li key={`${plan.key}-${item}`} className="flex items-start gap-2 text-sm text-white/86">
                      <span className="mt-[2px] inline-flex h-4 w-4 items-center justify-center rounded-full border border-white/25 bg-white/5 text-[10px] text-[#9fdcff]">
                        +
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>

                <button
                  type="button"
                  onClick={() => openConfirmForPlan(plan)}
                  className="mt-5 w-full rounded-xl border border-[#0ab0ff]/40 bg-[linear-gradient(120deg,rgba(10,176,255,0.16),rgba(255,79,157,0.12))] px-3 py-2 text-sm font-semibold text-white transition hover:-translate-y-0.5 hover:border-[#0ab0ff]/70"
                >
                  Pick Plan
                </button>
              </div>
            </motion.article>
          ))}
        </section>

        <motion.section
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
          className="mt-6 rounded-2xl border border-white/12 bg-[#0a1222]/82 px-4 py-4 backdrop-blur-sm"
        >
          <p className="text-sm text-white/70">
            Tips: Start with Starter for quick reach, Popular for regular results, and Elite for maximum profile exposure.
          </p>
          <p className="mt-1 text-xs text-white/60">All prices are inclusive of applicable taxes.</p>
        </motion.section>

        <AnimatePresence>
          {isConfirmOpen && selectedPlan ? (
            <motion.div
              className="fixed inset-0 z-[180] flex items-center justify-center bg-black/70 px-4 py-8 backdrop-blur-sm"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
            >
              <button
                type="button"
                className="absolute inset-0"
                aria-label="Close confirm boost"
                onClick={closeConfirmModal}
              />

              <motion.section
                initial={{ opacity: 0, y: 24, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 14, scale: 0.97 }}
                transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
                className="relative z-10 w-full max-w-md rounded-2xl border border-[#0ab0ff]/40 bg-[#0a1222]/95 p-5 shadow-[0_0_34px_rgba(10,176,255,0.22)]"
              >
                <p className="text-[11px] uppercase tracking-[0.16em] text-[#9fdcff]">Confirm Boost</p>
                <h3 className="mt-2 text-xl font-semibold text-white">{selectedPlan.title} Plan</h3>
                <p className="mt-2">
                  <span className={NO_REFUND_BADGE_CLASS}>No refund</span>
                </p>

                <div className="mt-4 space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-3">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-white/65">Selected Plan</span>
                    <span className="font-semibold text-white">{selectedPlan.price}</span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-white/65">Boosts</span>
                    <span className="font-semibold text-white">{selectedPlan.boosts}</span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-white/65">Duration</span>
                    <span className="font-semibold text-white">{selectedPlan.duration}</span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-white/65">Visibility</span>
                    <span className="font-semibold text-white">{selectedPlan.visibility}</span>
                  </div>
                </div>

                <div className="mt-4 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={closeConfirmModal}
                    className="flex-1 rounded-lg border border-white/20 bg-white/[0.04] px-3 py-2 text-sm font-semibold text-white/85 transition hover:bg-white/[0.09]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={proceedToPayment}
                    className="flex-1 rounded-lg border border-[#0ab0ff]/55 bg-[#0ab0ff]/18 px-3 py-2 text-sm font-semibold text-[#d2f1ff] transition hover:bg-[#0ab0ff]/26"
                  >
                    Proceed to Payment
                  </button>
                </div>
              </motion.section>
            </motion.div>
          ) : null}
        </AnimatePresence>

        <AnimatePresence>
          {isPaymentOpen && selectedPlan ? (
            <motion.div
              className="fixed inset-0 z-[182] flex items-center justify-center bg-black/75 px-4 py-8 backdrop-blur-sm"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
            >
              <button
                type="button"
                className="absolute inset-0"
                aria-label="Close payment screen"
                onClick={closePaymentModal}
              />

              <motion.section
                initial={{ opacity: 0, y: 24, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 14, scale: 0.97 }}
                transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
                className="relative z-10 w-full max-w-lg rounded-2xl border border-[#f5d28a]/40 bg-[#0a1222]/95 p-5 shadow-[0_0_36px_rgba(245,210,138,0.2)]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] uppercase tracking-[0.16em] text-[#f5d28a]">Payment</p>
                    <h3 className="mt-1 text-xl font-semibold text-white">
                      {selectedPlan.title} - {selectedPlanPaymentAmount}
                    </h3>
                    <p className="mt-1 text-sm text-white/70">Complete payment to activate your boost plan.</p>
                    <p className="mt-2">
                      <span className={NO_REFUND_BADGE_CLASS}>No refund</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={closePaymentModal}
                    className="rounded-md border border-white/20 bg-white/[0.05] px-2 py-1 text-xs text-white/75 transition hover:bg-white/[0.12]"
                  >
                    Close
                  </button>
                </div>

                {showBoostTimingNotice ? (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.22 }}
                    className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/55 backdrop-blur-sm"
                  >
                    <div className="max-w-md rounded-xl border border-[#f5d28a]/70 bg-[#2a200d]/95 px-4 py-3 text-center text-xs text-[#f5d28a] shadow-[0_0_18px_rgba(245,210,138,0.25)]">
                      Your boost perks will get approved on working times i.e 9:00 AM - 10 PM*
                    </div>
                  </motion.div>
                ) : null}

                <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentMethod("gpay");
                      setPaymentCopied(false);
                      setTransactionError("");
                    }}
                    className={`rounded-lg border px-3 py-2 text-sm font-semibold transition ${
                      paymentMethod === "gpay"
                        ? "border-[#0ab0ff]/65 bg-[#0ab0ff]/16 text-[#cfeeff]"
                        : "border-white/15 bg-transparent text-white/70 hover:bg-white/[0.06]"
                    }`}
                  >
                    GPay
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentMethod("paypal");
                      setPaymentCopied(false);
                      setTransactionError("");
                    }}
                    className={`rounded-lg border px-3 py-2 text-sm font-semibold transition ${
                      paymentMethod === "paypal"
                        ? "border-[#f5d28a]/65 bg-[#f5d28a]/14 text-[#ffe8b6]"
                        : "border-white/15 bg-transparent text-white/70 hover:bg-white/[0.06]"
                    }`}
                  >
                    PayPal
                  </button>
                </div>

                {paymentMethod ? (
                  <>
                    <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] p-3">
                      {paymentMethod === "gpay" ? (
                        <div className="flex flex-col items-center gap-3 py-2 text-center">
                          <p className="text-sm font-semibold text-[#0ab0ff]">GPay</p>
                          <p className="text-xs text-white/70">Scan the QR or send to UPI ID. Amount shown below.</p>
                          <p className="mt-1 inline-flex rounded-full border border-[#0ab0ff]/45 bg-[#0ab0ff]/12 px-2 py-0.5 text-[11px] font-semibold text-[#cfeeff]">
                            Amount to Pay: {selectedPlan?.price}
                          </p>
                          <img
                            src={selectedPlanQrImage}
                            alt="GPay QR"
                            className="mt-2 h-36 w-36 rounded-xl border border-white/15 object-contain shadow-[0_0_18px_rgba(10,176,255,0.2)]"
                          />
                          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-white/15 bg-black/30 px-3 py-2">
                            <span className="text-sm font-semibold text-white/90">{gpayUpiId}</span>
                            <button
                              type="button"
                              onClick={copyPaymentId}
                              className="ml-auto rounded-md border border-white/25 bg-white/5 px-2.5 py-1 text-xs font-semibold text-white/80 transition hover:bg-white/10"
                            >
                              {paymentCopied ? "Copied" : "Copy"}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-lg border border-[#f5d28a]/35 bg-[#f5d28a]/10 px-3 py-3 text-center">
                          <p className="text-[11px] uppercase tracking-[0.12em] text-[#f5d28a]">PayPal Handle</p>
                          <p className="mt-1 text-sm font-semibold text-white">{paypalHandle}</p>
                          <p className="mt-2 text-[11px] uppercase tracking-[0.12em] text-[#f5d28a]">Amount</p>
                          <p className="mt-1 text-sm font-semibold text-white">{selectedPlan?.paypalPrice || "$0.00"}</p>
                        </div>
                      )}
                    </div>

                    <div className="mt-3 rounded-xl border border-white/10 bg-white/[0.03] p-3">
                      <label htmlFor="boost-transaction-id" className="text-[11px] uppercase tracking-[0.12em] text-white/60">
                        Transaction ID
                      </label>
                      <p className="mt-1">
                        <span className={NO_REFUND_BADGE_CLASS}>No refund after payment submission</span>
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <input
                          id="boost-transaction-id"
                          type="text"
                          value={transactionId}
                          onChange={(event) => {
                            setTransactionId(event.target.value);
                            if (transactionError) setTransactionError("");
                            if (transactionSubmitted) setTransactionSubmitted(false);
                          }}
                          placeholder="Enter payment transaction reference"
                          className="min-w-[220px] flex-1 rounded-lg border border-white/15 bg-black/25 px-3 py-2 text-sm text-white outline-none transition placeholder:text-white/35 focus:border-[#f5d28a]/55"
                        />
                        <button
                          type="button"
                          onClick={submitTransactionId}
                          disabled={isSubmittingTransaction}
                          className="rounded-lg border border-[#f5d28a]/45 bg-[#f5d28a]/16 px-3 py-2 text-sm font-semibold text-[#ffe8b6] transition hover:bg-[#f5d28a]/24 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {isSubmittingTransaction ? "Submitting..." : "Submit ID"}
                        </button>
                      </div>
                      {transactionError ? <p className="mt-2 text-sm text-[#ff9f9f]">{transactionError}</p> : null}
                    </div>
                  </>
                ) : null}

                {transactionSubmitted ? (
                  <p className="mt-3 rounded-lg border border-[#34d399]/45 bg-[#34d399]/12 px-3 py-2 text-sm text-[#b9f6df]">
                    Transaction ID submitted. Team will verify and activate your boost shortly.
                  </p>
                ) : null}
              </motion.section>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </section>
    </main>
  );
}

