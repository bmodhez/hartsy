import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { createPortal } from "react-dom";
import navLogo from "../assets/navlogo.png";

const COOLDOWN_MS = 5 * 60 * 1000;
const STORAGE_KEY = "hartsy_contact_last_submit_at";
const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api";

const getCookieValue = (name) => {
  const cookieString = document.cookie || "";
  const parts = cookieString.split(";").map((part) => part.trim());
  const match = parts.find((part) => part.startsWith(`${name}=`));
  if (!match) return "";
  return decodeURIComponent(match.slice(name.length + 1));
};

const formatCooldownRemaining = (remainingMs) => {
  const totalSeconds = Math.max(1, Math.ceil(remainingMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
};

export default function ContactUsPage({ onBack }) {
  const [form, setForm] = useState({
    hartsyName: "",
    hartsyEmail: "",
    message: "",
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [toast, setToast] = useState({ visible: false, level: "success", text: "", placement: "center" });
  const toastTimerRef = useRef(null);
  const redirectTimerRef = useRef(null);

  const showToast = (text, level = "success", options = {}) => {
    const { placement = "center", durationMs = 5000 } = options;

    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }

    setToast({ visible: true, level, text, placement });

    toastTimerRef.current = window.setTimeout(() => {
      setToast((prev) => ({ ...prev, visible: false }));
      toastTimerRef.current = null;
    }, durationMs);
  };

  const onFormChange = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const submitForm = async (event) => {
    event.preventDefault();

    if (isSubmitting) {
      return;
    }

    const hartsyName = form.hartsyName.trim();
    const hartsyEmail = form.hartsyEmail.trim().toLowerCase();
    const message = form.message.trim();

    if (!hartsyName || !hartsyEmail || !message) {
      showToast("Please fill all fields before submitting.", "error");
      return;
    }

    const now = Date.now();
    const lastSubmitAt = Number(window.localStorage.getItem(STORAGE_KEY) || 0);
    const remainingMs = COOLDOWN_MS - (now - lastSubmitAt);

    if (lastSubmitAt > 0 && remainingMs > 0) {
      showToast(`You can only submit after ${formatCooldownRemaining(remainingMs)}.`, "error");
      return;
    }

    setIsSubmitting(true);
    try {
      let csrfToken = getCookieValue("csrftoken");
      if (!csrfToken) {
        await fetch(`${API_BASE}/accounts/csrf/`, {
          method: "GET",
          credentials: "include",
        });
        csrfToken = getCookieValue("csrftoken");
      }

      const response = await fetch(`${API_BASE}/accounts/contact/submit/`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(csrfToken ? { "X-CSRFToken": csrfToken } : {}),
        },
        body: JSON.stringify({
          hartsy_name: hartsyName,
          hartsy_email: hartsyEmail,
          message,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const detail = data?.detail || data?.message || "Unable to send your message right now. Please try again.";
        showToast(String(detail), "error");
        return;
      }

      window.localStorage.setItem(STORAGE_KEY, String(now));
      setForm({ hartsyName: "", hartsyEmail: "", message: "" });
      showToast("Submitted successfully. Redirecting to home...", "success", { placement: "center", durationMs: 2200 });

      if (redirectTimerRef.current) {
        window.clearTimeout(redirectTimerRef.current);
        redirectTimerRef.current = null;
      }

      redirectTimerRef.current = window.setTimeout(() => {
        if (typeof onBack === "function") {
          onBack();
        }
        redirectTimerRef.current = null;
      }, 1700);
    } catch {
      showToast("Network error. Please check connection and try again.", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  useEffect(() => {
    const ensureCsrfCookie = async () => {
      try {
        await fetch(`${API_BASE}/accounts/csrf/`, {
          method: "GET",
          credentials: "include",
        });
      } catch {
        // Submit handler retries CSRF fetch when needed.
      }
    };

    ensureCsrfCookie();

    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }

      if (redirectTimerRef.current) {
        window.clearTimeout(redirectTimerRef.current);
        redirectTimerRef.current = null;
      }
    };
  }, []);

  return (
    <main className="relative min-h-screen bg-matte bg-grain px-2.5 pb-12 pt-7 text-white sm:px-4 sm:pb-20 sm:pt-12 md:px-6 md:pb-24 md:pt-16">
      {typeof document !== "undefined"
        ? createPortal(
            <AnimatePresence>
              {toast.visible ? (
                <motion.div
                  initial={{ opacity: 0, y: -12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  className="fixed inset-0 z-[240] flex items-center justify-center px-2.5 pointer-events-none sm:px-4"
                  role="status"
                  aria-live="polite"
                >
                  <div
                    className={`w-full max-w-[360px] rounded-lg border px-3 py-2.5 text-center text-[14px] font-semibold leading-5 shadow-[0_10px_28px_rgba(0,0,0,0.35)] sm:max-w-[420px] sm:px-4 sm:py-3 sm:text-sm ${
                      toast.level === "error"
                        ? "border-[#ffb8ca]/40 bg-[rgba(190,52,87,0.95)] text-white"
                        : "border-[#b6ffdd]/40 bg-[rgba(47,137,92,0.95)] text-white"
                    }`}
                  >
                    <span className="block [overflow-wrap:anywhere]">{toast.text}</span>
                  </div>
                </motion.div>
              ) : null}
            </AnimatePresence>,
            document.body
          )
        : null}

      <section className="mx-auto w-full max-w-[920px] rounded-xl border border-white/12 bg-black/25 p-3 backdrop-blur-md sm:rounded-2xl sm:p-4 md:p-5">
        <header className="mb-4 flex items-center justify-between gap-3 border-b border-white/10 pb-3">
          <div className="flex items-center gap-3">
            <img loading="lazy" decoding="async" src={navLogo} alt="Hartsy" className="h-8 w-auto" />
            <p className="font-display text-xl text-white">Hartsy</p>
          </div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 px-2.5 py-1 text-xs text-white/75 transition hover:text-white"
            aria-label="Go back"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="m15 5-7 7 7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span>Back</span>
          </button>
        </header>

        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
          className="mx-auto grid w-full gap-4 rounded-2xl border border-[#8f6a25]/45 bg-[radial-gradient(circle_at_top,rgba(49,33,14,0.65),rgba(8,7,6,0.96))] p-3 shadow-[0_24px_80px_rgba(0,0,0,0.55)] ring-1 ring-white/10 sm:p-4 md:grid-cols-[minmax(0,1.35fr)_minmax(0,0.85fr)]"
        >
          <section>
            <h1 className="font-display text-[1.85rem] leading-tight text-[#f6d79b] drop-shadow-[0_8px_24px_rgba(0,0,0,0.55)] sm:text-[2.2rem] md:text-[2.45rem]">Contact Us</h1>
            <p className="mt-1.5 text-sm text-[#ddc593]">Need help, report issue, or feedback? Reach us here.</p>
            <form onSubmit={submitForm} className="mt-4 grid gap-2.5" noValidate>
              <input
                type="text"
                value={form.hartsyName}
                onChange={(event) => onFormChange("hartsyName", event.target.value)}
                placeholder="Your Hartsy name"
                className="h-12 w-full rounded-xl border border-[#8f6a25]/65 bg-[linear-gradient(180deg,rgba(18,14,9,0.9),rgba(7,6,4,0.92))] px-3.5 py-2.5 text-[0.98rem] font-medium text-[#fff5dc] outline-none shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] transition placeholder:text-[#d8c79f]/85 focus:border-[#f7dba3] focus:ring-2 focus:ring-[#f7d58b]/25"
                autoComplete="name"
              />
              <input
                type="email"
                value={form.hartsyEmail}
                onChange={(event) => onFormChange("hartsyEmail", event.target.value)}
                placeholder="Hartsy email"
                className="h-12 w-full rounded-xl border border-[#8f6a25]/65 bg-[linear-gradient(180deg,rgba(18,14,9,0.9),rgba(7,6,4,0.92))] px-3.5 py-2.5 text-[0.98rem] font-medium text-[#fff5dc] outline-none shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] transition placeholder:text-[#d8c79f]/85 focus:border-[#f7dba3] focus:ring-2 focus:ring-[#f7d58b]/25"
                autoComplete="email"
              />
              <textarea
                rows={5}
                value={form.message}
                onChange={(event) => onFormChange("message", event.target.value)}
                placeholder="Your message"
                className="min-h-[146px] w-full resize-y rounded-xl border border-[#8f6a25]/65 bg-[linear-gradient(180deg,rgba(18,14,9,0.9),rgba(7,6,4,0.92))] px-3.5 py-2.5 text-[0.98rem] font-medium text-[#fff5dc] outline-none shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] transition placeholder:text-[#d8c79f]/85 focus:border-[#f7dba3] focus:ring-2 focus:ring-[#f7d58b]/25"
              />
              <button
                type="submit"
                disabled={isSubmitting}
                className="mt-1 h-12 rounded-xl bg-gradient-to-r from-[#b99651] via-[#e8c77b] to-[#f6e2a9] px-5 font-display text-[1.3rem] font-semibold leading-none tracking-tight text-[#2d1f08] shadow-[0_18px_40px_rgba(245,210,138,0.28)] transition hover:brightness-105 hover:translate-y-[-1px] active:translate-y-[0px] sm:text-[1.55rem] md:text-[1.75rem]"
              >
                {isSubmitting ? "Sending..." : "Send Message"}
              </button>
            </form>
          </section>

          <aside className="border-t border-[#8f6a25]/35 pt-4 md:border-l md:border-t-0 md:pl-5 md:pt-1">
            <div className="rounded-2xl border border-[#8f6a25]/35 bg-[linear-gradient(160deg,rgba(16,12,8,0.92),rgba(6,5,4,0.95))] px-4 py-4 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
              <p className="text-xs uppercase tracking-[0.2em] text-[#f6d79b]">Support</p>
              <p className="mt-2 text-sm text-[#fff5dc]">teamhartsy@gmail.com</p>
            </div>
            <p className="mt-6 text-center font-display text-[2.1rem] font-semibold leading-[0.95] tracking-tight text-[#e2c989] sm:text-[2.45rem] md:text-[2.85rem]">Connect With Us</p>
            <div className="mt-5 text-center">
              <a
                href="https://www.instagram.com/bhavinmodhh/"
                target="_blank"
                rel="noopener noreferrer"
                className="mx-auto inline-flex h-[76px] w-[76px] items-center justify-center rounded-2xl border border-[#d8bb78]/35 bg-[linear-gradient(140deg,rgba(15,12,9,0.8),rgba(8,7,5,0.95))] text-[#f4e1b5] shadow-[0_10px_24px_rgba(0,0,0,0.45)] transition hover:border-[#e2c989] hover:shadow-[0_0_20px_rgba(226,201,137,0.5)]"
                aria-label="Open Instagram"
              >
                <svg width="42" height="42" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <rect x="3" y="3" width="18" height="18" rx="5" stroke="currentColor" strokeWidth="1.6" />
                  <circle cx="12" cy="12" r="4.5" stroke="currentColor" strokeWidth="1.6" />
                  <circle cx="17.5" cy="6.5" r="1" fill="currentColor" />
                </svg>
              </a>
              <p className="mt-3 font-accent text-[1.35rem] font-semibold tracking-tight text-[#fff7e4] sm:text-[1.65rem] md:text-[1.85rem]">@bhavinmodhh</p>
            </div>
          </aside>
        </motion.div>
      </section>

    </main>
  );
}

