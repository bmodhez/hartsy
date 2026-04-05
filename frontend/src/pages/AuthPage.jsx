import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import loginImg from "../assets/loginimgd.png";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api";
const EMPTY_FORM = { username: "", email: "", password: "", confirm_password: "", display_name: "" };
const RESERVED_USERNAMES = new Set(["admin", "support", "hartsy", "official", "root", "verify", "moderator"]);
const BLACKLISTED_USERNAME_WORDS = ["fuck", "shit", "bitch", "asshole", "nude", "porn"];
const GMAIL_EMAIL_REGEX = /^[A-Za-z0-9._%+-]+@gmail\.com$/i;

const getCookieValue = (name) => {
  const cookieString = document.cookie || "";
  const parts = cookieString.split(";").map((part) => part.trim());
  const match = parts.find((part) => part.startsWith(`${name}=`));
  if (!match) return "";
  return decodeURIComponent(match.slice(name.length + 1));
};

const VIBE_THEMES = {
  neon: {
    name: "Neon",
    primary: "#0ab0ff",
    secondary: "#ff2f5d",
    glow: "rgba(10,176,255,0.32)",
  },
  sunset: {
    name: "Sunset",
    primary: "#ff7a18",
    secondary: "#ff3d8b",
    glow: "rgba(255,122,24,0.32)",
  },
  ocean: {
    name: "Ocean",
    primary: "#3ddad7",
    secondary: "#3a86ff",
    glow: "rgba(61,218,215,0.30)",
  },
};

const extractApiErrorMessage = (data, fallbackMessage, isRegisterFlow = false) => {
  if (!data || typeof data !== "object") return fallbackMessage;

  if (typeof data.detail === "string" && data.detail.trim()) {
    return data.detail;
  }

  const fieldOrder = ["email", "username", "display_name", "password", "non_field_errors"];
  for (const field of fieldOrder) {
    const fieldError = data[field];
    if (Array.isArray(fieldError) && fieldError.length > 0) {
      const raw = String(fieldError[0]);
      const normalized = raw.toLowerCase();

      if (
        isRegisterFlow &&
        (field === "email" || field === "username") &&
        (normalized.includes("already exists") || normalized.includes("already taken") || normalized.includes("already registered"))
      ) {
        return "Email already registered. Login or try with different email.";
      }

      return raw;
    }
  }

  return fallbackMessage;
};

const validateRegisterUsername = (rawUsername) => {
  const username = rawUsername.trim().toLowerCase();

  if (username.length < 3) return "Username must be at least 3 characters.";
  if (username.length > 20) return "Username cannot be longer than 20 characters.";
  if (!/^[a-z0-9._]+$/.test(username)) {
    return "Username can contain only lowercase letters, numbers, underscore, and period.";
  }
  if (username.includes("..")) return "Username cannot contain consecutive periods.";
  if (username.endsWith(".")) return "Username cannot end with a period.";
  if (RESERVED_USERNAMES.has(username)) return "This username is reserved.";
  if (BLACKLISTED_USERNAME_WORDS.some((word) => username.includes(word))) {
    return "This username is not allowed.";
  }
  return "";
};

const sanitizeUsernameInput = (rawUsername) => {
  return rawUsername.toLowerCase().replace(/\s+/g, "").replace(/[^a-z0-9._]/g, "");
};

export default function AuthPage({ onAuthSuccess }) {
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState(EMPTY_FORM);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [infoMessage, setInfoMessage] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [saveLoginInfo, setSaveLoginInfo] = useState(false);
  const [usernameCheck, setUsernameCheck] = useState({ status: "idle", message: "" });
  const usernameCheckTimerRef = useRef(null);
  const usernameCheckRequestRef = useRef(0);

  const isRegister = mode === "register";
  const isForgot = mode === "forgot";

  const modeTitle = isForgot ? "Forgot Password" : isRegister ? "Create Account" : "Welcome Back";
  const modeSubtitle = isForgot
    ? "Enter your email and we will send password reset instructions."
    : isRegister
      ? "Create your Hartsy profile and meet your wavelength."
      : "Welcome back to your vibe circle.";
  const panelTitle = modeTitle;
  const panelSubtitle = modeSubtitle;

  const update = (key, value) => {
    if (error) setError("");
    if (infoMessage) setInfoMessage("");
    const nextValue = key === "username" ? sanitizeUsernameInput(value) : value;
    setForm((prev) => ({ ...prev, [key]: nextValue }));
  };

  const switchMode = (nextMode) => {
    setError("");
    setInfoMessage("");
    setForm(EMPTY_FORM);
    setShowPassword(false);
    setSaveLoginInfo(false);
    setUsernameCheck({ status: "idle", message: "" });
    setMode(nextMode);
  };

  const activeTheme = VIBE_THEMES.neon;

  useEffect(() => {
    const ensureCsrfCookie = async () => {
      try {
        await fetch(`${API_BASE}/accounts/csrf/`, {
          method: "GET",
          credentials: "include",
        });
      } catch {
        // Keep auth usable even when prefetch fails.
      }
    };

    ensureCsrfCookie();
  }, []);

  useEffect(() => {
    if (usernameCheckTimerRef.current) {
      window.clearTimeout(usernameCheckTimerRef.current);
      usernameCheckTimerRef.current = null;
    }

    if (!isRegister) {
      setUsernameCheck({ status: "idle", message: "" });
      return;
    }

    const username = form.username.trim().toLowerCase();
    if (!username) {
      setUsernameCheck({ status: "idle", message: "" });
      return;
    }

    const localValidationError = validateRegisterUsername(username);
    if (localValidationError) {
      setUsernameCheck({ status: "invalid", message: localValidationError });
      return;
    }

    setUsernameCheck({ status: "checking", message: "Checking username..." });
    const requestId = ++usernameCheckRequestRef.current;

    usernameCheckTimerRef.current = window.setTimeout(async () => {
      try {
        const response = await fetch(`${API_BASE}/accounts/username/check/?username=${encodeURIComponent(username)}`, {
          credentials: "include",
        });
        const data = await response.json().catch(() => ({}));

        if (requestId !== usernameCheckRequestRef.current) {
          return;
        }

        if (!response.ok) {
          setUsernameCheck({
            status: "unavailable",
            message: extractApiErrorMessage(data, "Username is not available."),
          });
          return;
        }

        if (data.available) {
          setUsernameCheck({
            status: "available",
            message: data.detail || "Username is available.",
          });
          return;
        }

        setUsernameCheck({
          status: "unavailable",
          message: data.detail || "Username already taken.",
        });
      } catch (_err) {
        if (requestId === usernameCheckRequestRef.current) {
          setUsernameCheck({
            status: "error",
            message: "Could not verify username right now.",
          });
        }
      }
    }, 380);

    return () => {
      if (usernameCheckTimerRef.current) {
        window.clearTimeout(usernameCheckTimerRef.current);
        usernameCheckTimerRef.current = null;
      }
    };
  }, [form.username, isRegister]);

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    setInfoMessage("");

    const csrfToken = getCookieValue("csrftoken");
    const csrfHeaders = csrfToken ? { "X-CSRFToken": csrfToken } : {};

    if (isForgot) {
      if (!form.email.trim()) {
        setError("Email is required");
        return;
      }

      if (!GMAIL_EMAIL_REGEX.test(form.email.trim())) {
        setError("Please enter a valid Gmail address (example@gmail.com).");
        return;
      }

      setLoading(true);
      try {
        const forgotRes = await fetch(`${API_BASE}/accounts/password/forgot/`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...csrfHeaders },
          credentials: "include",
          body: JSON.stringify({ email: form.email }),
        });

        const data = await forgotRes.json().catch(() => ({}));
        if (!forgotRes.ok) {
          throw new Error(extractApiErrorMessage(data, "Failed to request password reset."));
        }

        setInfoMessage(
          typeof data.detail === "string" && data.detail.trim()
            ? data.detail
            : "If an account exists with this email, reset instructions have been sent."
        );
      } catch (err) {
        setError(err.message || "Something went wrong");
      } finally {
        setLoading(false);
      }
      return;
    }

    if (isRegister && !form.display_name.trim()) {
      setError("Full name is required");
      return;
    }

    if (isRegister && form.display_name.trim().length > 30) {
      setError("Full name cannot be longer than 30 characters");
      return;
    }

    if (isRegister && !form.email.trim()) {
      setError("Email is required");
      return;
    }

    if (isRegister && !GMAIL_EMAIL_REGEX.test(form.email.trim())) {
      setError("Please enter a valid Gmail address (example@gmail.com).");
      return;
    }

    if (!form.username.trim()) {
      setError("Username is required");
      return;
    }

    if (isRegister) {
      const usernameError = validateRegisterUsername(form.username);
      if (usernameError) {
        setError(usernameError);
        return;
      }

      if (usernameCheck.status === "checking") {
        setError("Checking username availability...");
        return;
      }

      if (usernameCheck.status === "unavailable") {
        setError(usernameCheck.message || "Username already taken.");
        return;
      }
    }

    if (!form.password) {
      setError("Password is required");
      return;
    }

    if (isRegister && form.password !== form.confirm_password) {
      setError("Passwords do not match");
      return;
    }

    setLoading(true);

    try {
      if (isRegister) {
        const registerRes = await fetch(`${API_BASE}/accounts/register/`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...csrfHeaders },
          credentials: "include",
          body: JSON.stringify({
            username: form.username,
            email: form.email,
            password: form.password,
            display_name: form.display_name,
          }),
        });

        if (!registerRes.ok) {
          const data = await registerRes.json().catch(() => ({}));
          throw new Error(extractApiErrorMessage(data, "Registration failed", true));
        }

        const registeredUsername = form.username.trim().toLowerCase();
        const loginRes = await fetch(`${API_BASE}/accounts/login/`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...csrfHeaders },
          credentials: "include",
          body: JSON.stringify({
            username: registeredUsername,
            password: form.password,
          }),
        });

        if (!loginRes.ok) {
          const loginData = await loginRes.json().catch(() => ({}));
          throw new Error(extractApiErrorMessage(loginData, "Login failed"));
        }

        onAuthSuccess(
          { username: registeredUsername },
          { username: registeredUsername, password: form.password }
        );
        return;
      }

      const loginRes = await fetch(`${API_BASE}/accounts/login/`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...csrfHeaders },
        credentials: "include",
        body: JSON.stringify({
          username: form.username,
          password: form.password,
        }),
      });

      if (!loginRes.ok) {
        const data = await loginRes.json().catch(() => ({}));
        throw new Error(extractApiErrorMessage(data, "Login failed"));
      }

      onAuthSuccess({ username: form.username });
    } catch (err) {
      setError(err.message || "Something went wrong");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main
      className="overflow-hidden bg-matte bg-grain text-white"
      style={{
        "--vibe-primary": activeTheme.primary,
        "--vibe-secondary": activeTheme.secondary,
        "--vibe-glow": activeTheme.glow,
      }}
    >
      <section className="grid min-h-screen w-full overflow-hidden md:grid-cols-2">
        <aside className="relative min-h-[45vh] overflow-hidden border-b border-white/10 md:h-full md:min-h-0 md:border-b-0 md:border-r md:border-white/10">
          <img
            src={loginImg}
            alt="Dating app welcome visual"
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-black/45 via-black/30 to-black/65" />
          <div className="absolute inset-0 bg-gradient-to-r from-neonBlue/25 via-transparent to-transparent" />

          <div className="relative z-10 p-8 md:p-12">
            <p className="text-xs uppercase tracking-[0.22em] text-white/75">Your story starts here</p>
            <h1 className="mt-2 font-display text-5xl leading-none text-white">Hartsy</h1>
            <p className="mt-4 max-w-sm text-sm text-white/85">
              Music, movies, and real chemistry-driven matches.
            </p>
          </div>
        </aside>

        <div className="flex h-full overflow-y-auto p-6 md:items-center md:p-12">
          <div className="w-full max-w-xl">
            <div className="mb-6 max-w-xl overflow-hidden">
              <AnimatePresence mode="wait">
                <motion.div
                  key={panelTitle}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.24, ease: "easeOut" }}
                >
                  <h2 className="font-display text-4xl">{panelTitle}</h2>
                  <p className="mt-2 text-sm text-white/70">{panelSubtitle}</p>
                </motion.div>
              </AnimatePresence>
            </div>

            {!isForgot ? (
              <div className="relative mb-5 grid max-w-xl grid-cols-2 rounded-2xl border border-white/10 bg-black/30 p-1">
                <motion.div
                  initial={false}
                  animate={{ x: mode === "login" ? "0%" : "100%" }}
                  transition={{ type: "spring", stiffness: 380, damping: 30 }}
                  className="absolute inset-y-1 left-1 z-0 w-[calc(50%-0.25rem)] rounded-xl"
                  style={{
                    background:
                      mode === "login"
                        ? "color-mix(in srgb, var(--vibe-primary) 22%, transparent)"
                        : "color-mix(in srgb, var(--vibe-secondary) 22%, transparent)",
                  }}
                />
                <button
                  type="button"
                  onClick={() => switchMode("login")}
                  className="font-accent relative z-10 rounded-xl px-3 py-2 text-sm font-semibold text-white/70 transition"
                  style={{ color: mode === "login" ? "var(--vibe-primary)" : "rgba(255,255,255,0.7)" }}
                >
                  Login
                </button>
                <button
                  type="button"
                  onClick={() => switchMode("register")}
                  className="font-accent relative z-10 rounded-xl px-3 py-2 text-sm font-semibold text-white/70 transition"
                  style={{ color: mode === "register" ? "var(--vibe-secondary)" : "rgba(255,255,255,0.7)" }}
                >
                  Register
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => switchMode("login")}
                className="font-accent mb-5 text-sm text-white/70 transition-colors hover:text-white"
              >
                ← Back to Login
              </button>
            )}

            <motion.form
                key={mode}
                onSubmit={submit}
                noValidate
                autoComplete="off"
                className="max-w-xl space-y-4"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, ease: "easeOut" }}
              >
            <AnimatePresence>
              {isRegister && (
                <motion.label
                  className="block"
                  initial={{ opacity: 0, y: -8, height: 0 }}
                  animate={{ opacity: 1, y: 0, height: "auto" }}
                  exit={{ opacity: 0, y: -8, height: 0 }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                >
                  <span className="mb-1 block text-xs uppercase tracking-[0.18em] text-white/65">Full Name</span>
                  <input
                    name="full-name"
                    autoComplete="off"
                    value={form.display_name}
                    onChange={(e) => update("display_name", e.target.value)}
                    className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-sm text-white outline-none transition placeholder:font-accent placeholder:tracking-[0.02em] placeholder:text-white/45"
                    style={{
                      boxShadow: "none",
                    }}
                    onFocus={(e) => {
                      e.currentTarget.style.borderColor = "var(--vibe-primary)";
                    }}
                    onBlur={(e) => {
                      e.currentTarget.style.borderColor = "rgba(255,255,255,0.15)";
                    }}
                    placeholder="Your full name"
                    maxLength={30}
                  />
                </motion.label>
              )}
            </AnimatePresence>

            <AnimatePresence>
              {(isRegister || isForgot) && (
                <motion.label
                  className="block"
                  initial={{ opacity: 0, y: -8, height: 0 }}
                  animate={{ opacity: 1, y: 0, height: "auto" }}
                  exit={{ opacity: 0, y: -8, height: 0 }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                >
                  <span className="mb-1 block text-xs uppercase tracking-[0.18em] text-white/65">Email</span>
                  <input
                    type="email"
                    name="auth-email"
                    autoComplete="off"
                    value={form.email}
                    onChange={(e) => update("email", e.target.value)}
                    className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-sm text-white outline-none transition placeholder:font-accent placeholder:tracking-[0.02em] placeholder:text-white/45"
                    onFocus={(e) => {
                      e.currentTarget.style.borderColor = "var(--vibe-primary)";
                    }}
                    onBlur={(e) => {
                      e.currentTarget.style.borderColor = "rgba(255,255,255,0.15)";
                    }}
                    placeholder="you@gmail.com"
                  />
                </motion.label>
              )}
            </AnimatePresence>

            {!isForgot && (
            <label className="block">
              <span className="mb-1 block text-xs uppercase tracking-[0.18em] text-white/65">Username</span>
              <input
                name="auth-username"
                autoComplete="off"
                value={form.username}
                onChange={(e) => update("username", e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-sm text-white outline-none transition placeholder:font-accent placeholder:tracking-[0.02em] placeholder:text-white/45"
                onFocus={(e) => {
                  e.currentTarget.style.borderColor = "var(--vibe-primary)";
                }}
                onBlur={(e) => {
                  e.currentTarget.style.borderColor = "rgba(255,255,255,0.15)";
                }}
                placeholder="username"
                maxLength={20}
                inputMode="text"
                pattern="[a-z0-9._]+"
              />
              {(isRegister || form.username.length > 0) && (
                <p className="mt-1 text-xs text-white/55">Use only a-z, 0-9, underscore (_) and period (.). No spaces, emojis, or special symbols.</p>
              )}
              {isRegister && form.username.trim() && usernameCheck.status !== "idle" && (
                <p
                  className="mt-1 text-xs"
                  style={{
                    color:
                      usernameCheck.status === "available"
                        ? "#3ddad7"
                        : usernameCheck.status === "checking"
                          ? "rgba(255,255,255,0.72)"
                          : "#ff6d93",
                  }}
                >
                  {usernameCheck.message}
                </p>
              )}
            </label>
            )}

            {!isForgot && (
            <label className="block">
              <span className="mb-1 block text-xs uppercase tracking-[0.18em] text-white/65">Password</span>
              <div className="relative">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.input
                    key={showPassword ? "visible-password" : "hidden-password"}
                    type={showPassword ? "text" : "password"}
                    name="auth-password"
                    autoComplete="new-password"
                    value={form.password}
                    onChange={(e) => update("password", e.target.value)}
                    className="hide-password-native-toggle w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 pr-11 text-sm text-white outline-none transition placeholder:font-accent placeholder:tracking-[0.02em] placeholder:text-white/45"
                    onFocus={(e) => {
                      e.currentTarget.style.borderColor = "var(--vibe-primary)";
                    }}
                    onBlur={(e) => {
                      e.currentTarget.style.borderColor = "rgba(255,255,255,0.15)";
                    }}
                    placeholder="••••••••"
                    initial={{ opacity: 0.5, y: 4, filter: "blur(2px)" }}
                    animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                    exit={{ opacity: 0.5, y: -4, filter: "blur(2px)" }}
                    transition={{ duration: 0.18, ease: "easeOut" }}
                  />
                </AnimatePresence>

                {form.password.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-white/60 transition hover:text-white"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    <motion.span
                      initial={false}
                      animate={{ rotate: showPassword ? 0 : -12, scale: showPassword ? 1.05 : 1 }}
                      transition={{ duration: 0.18, ease: "easeOut" }}
                      className="block"
                    >
                      {showPassword ? (
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                          <path
                            d="M2.25 12s3.75-6.75 9.75-6.75S21.75 12 21.75 12s-3.75 6.75-9.75 6.75S2.25 12 2.25 12Z"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                          <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.8" />
                        </svg>
                      ) : (
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                          <path
                            d="M2.25 12s3.75-6.75 9.75-6.75c2.03 0 3.76.67 5.2 1.61M21.75 12s-3.75 6.75-9.75 6.75c-2.03 0-3.76-.67-5.2-1.61"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                          <path d="M3 3l18 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                        </svg>
                      )}
                    </motion.span>
                  </button>
                )}
              </div>
            </label>
            )}

            {!isRegister && !isForgot && (
              <label className="inline-flex cursor-pointer items-center gap-2.5 select-none">
                <input
                  type="checkbox"
                  checked={saveLoginInfo}
                  onChange={(e) => setSaveLoginInfo(e.target.checked)}
                  className="sr-only"
                />
                <span
                  className="flex h-5 w-5 items-center justify-center rounded-md border transition"
                  style={{
                    borderColor: saveLoginInfo ? "var(--vibe-primary)" : "rgba(255,255,255,0.28)",
                    background: saveLoginInfo
                      ? "color-mix(in srgb, var(--vibe-primary) 22%, transparent)"
                      : "rgba(255,255,255,0.04)",
                    boxShadow: saveLoginInfo ? "0 0 10px var(--vibe-glow)" : "none",
                  }}
                  aria-hidden="true"
                >
                  {saveLoginInfo && (
                    <svg width="12" height="12" viewBox="0 0 20 20" fill="none">
                      <path
                        d="M4.5 10.5L8.1 14L15.5 6"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  )}
                </span>
                <span className="text-sm text-white/75">Save login info</span>
              </label>
            )}

            {isRegister && (
              <label className="block">
                <span className="mb-1 block text-xs uppercase tracking-[0.18em] text-white/65">Re-enter Password</span>
                <input
                  type={showPassword ? "text" : "password"}
                  name="auth-confirm-password"
                  autoComplete="new-password"
                  value={form.confirm_password}
                  onChange={(e) => update("confirm_password", e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-sm text-white outline-none transition placeholder:font-accent placeholder:tracking-[0.02em] placeholder:text-white/45"
                  onFocus={(e) => {
                    e.currentTarget.style.borderColor = "var(--vibe-primary)";
                  }}
                  onBlur={(e) => {
                    e.currentTarget.style.borderColor = "rgba(255,255,255,0.15)";
                  }}
                  placeholder="••••••••"
                />
              </label>
            )}

            {infoMessage && (
              <p className="rounded-lg border border-neonBlue/35 bg-neonBlue/10 px-3 py-2 text-sm text-neonBlue">{infoMessage}</p>
            )}

            {error && (
              <p className="rounded-lg border border-neonRed/40 bg-neonRed/10 px-3 py-2 text-sm text-neonRed">{error}</p>
            )}

            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={loading}
                className="font-accent w-full rounded-xl border px-4 py-2 font-semibold transition disabled:cursor-not-allowed disabled:opacity-50"
                style={{
                  borderColor: "color-mix(in srgb, var(--vibe-primary) 65%, transparent)",
                  background: "color-mix(in srgb, var(--vibe-primary) 18%, transparent)",
                  color: "var(--vibe-primary)",
                  boxShadow: "0 0 20px var(--vibe-glow)",
                }}
              >
                {loading ? "Please wait..." : isForgot ? "Send reset link" : isRegister ? "Register" : "Login"}
              </button>
            </div>

            {!isRegister && !isForgot && (
              <div className="text-center">
                <button
                  type="button"
                  onClick={() => switchMode("forgot")}
                  className="font-accent text-sm text-white/70 transition-colors duration-200 hover:text-[#ff0066]"
                >
                  Forgot password?
                </button>
              </div>
            )}
              </motion.form>
          </div>
        </div>
      </section>
    </main>
  );
}
