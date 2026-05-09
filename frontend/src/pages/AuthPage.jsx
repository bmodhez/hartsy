import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import loginImg from "../assets/main.jpeg";
import storyImg1 from "../assets/1.png";
import storyImg2 from "../assets/2.png";
import storyImg3 from "../assets/3.png";
import storyImg4 from "../assets/4.png";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api";
const EMPTY_FORM = {
  username: "",
  email: "",
  password: "",
  confirm_password: "",
  display_name: "",
  gender: "",
  looking_for: "",
  date_of_birth: "",
  city: "",
};
const REGISTER_SETUP_STEP_COUNT = 4;
const RESERVED_USERNAMES = new Set(["admin", "support", "hartsy", "official", "root", "verify", "moderator"]);
const BLACKLISTED_USERNAME_WORDS = ["fuck", "shit", "bitch", "asshole", "nude", "porn"];
const GMAIL_EMAIL_REGEX = /^[A-Za-z0-9._%+-]+@gmail\.com$/i;
const HERO_GENDER_OPTIONS = [
  { value: "female", label: "a woman" },
  { value: "male", label: "a man" },
  { value: "other", label: "nonbinary" },
];
const HERO_LOOKING_FOR_OPTIONS = [
  { value: "female", label: "a woman" },
  { value: "male", label: "a man" },
  { value: "everyone", label: "nonbinary people" },
];
const HERO_DATING_EXPERIENCE_OPTIONS = [
  { value: "new", label: "I'm new to it" },
  { value: "few_times", label: "Once or twice" },
  { value: "pro", label: "I'm an online dating pro" },
];
const HERO_RELATIONSHIP_INTENT_OPTIONS = [
  { value: "casual", label: "Casual" },
  { value: "serious", label: "Serious" },
  { value: "browsing", label: "Not sure, just browsing" },
];
const HERO_QUESTION_SLIDE_VARIANTS = {
  hidden: { opacity: 0, x: -34, filter: "blur(2px)" },
  visible: { opacity: 1, x: 0, filter: "blur(0px)" },
  exit: { opacity: 0, x: -26, filter: "blur(2px)" },
};
const HERO_QUESTION_SLIDE_TRANSITION = {
  duration: 0.24,
  ease: [0.22, 1, 0.36, 1],
};
const HERO_EXPAND_SCROLL_PX = 170;
const HERO_BG_SCROLL_FACTOR = 0.34;

function useTypingText(fullText, speed = 120, pauseTime = 4000) {
  const [displayed, setDisplayed] = useState("");
  const [index, setIndex] = useState(0);
  const [pausing, setPausing] = useState(false);
  const timeoutRef = useRef(null);

  useEffect(() => {
    if (pausing) {
      timeoutRef.current = setTimeout(() => {
        setDisplayed("");
        setIndex(0);
        setPausing(false);
      }, pauseTime);
      return () => clearTimeout(timeoutRef.current);
    }
    if (index < fullText.length) {
      timeoutRef.current = setTimeout(() => {
        setDisplayed((prev) => prev + fullText[index]);
        setIndex((prev) => prev + 1);
      }, speed);
      return () => clearTimeout(timeoutRef.current);
    } else {
      setPausing(true);
    }
  }, [index, pausing, fullText, speed, pauseTime]);

  const isTyping = index < fullText.length && !pausing;
  return [displayed, isTyping];
}
const HARTSY_VALUE_CARDS = [
  {
    image: storyImg1,
    eyebrow: "Clarity First",
    title: "Profiles That Actually Say Something",
    description: "No empty bios. Better prompts, better context, better first impressions.",
  },
  {
    image: storyImg2,
    eyebrow: "Real Vibes",
    title: "Conversations With Intent",
    description: "Less random hey. More meaningful starts that naturally move to dates.",
  },
  {
    image: storyImg3,
    eyebrow: "Safe By Design",
    title: "Privacy You Can Feel",
    description: "Controls, checks, and moderation built in so the experience stays respectful.",
  },
  {
    image: storyImg4,
    eyebrow: "Forward Motion",
    title: "From Match To Meet Faster",
    description: "Hartsy is tuned to reduce dead ends and increase real-world connection.",
  },
];

const HARTSY_SHOWCASE_ROWS = [
  {
    eyebrow: "Smart Flow",
    title: "Dynamic Virtual Dating Features",
    description:
      "Discover smooth chat flow with voice notes, reactions, and cleaner prompts that move conversations naturally forward.",
    imagePrimary: storyImg2,
    imageSecondary: storyImg1,
    reverseOnDesktop: false,
  },
  {
    eyebrow: "Global Reach",
    title: "Explore Diverse Dating Profiles",
    description:
      "Connect across cities and cultures, find shared interests faster, and build momentum with people who match your vibe.",
    imagePrimary: storyImg4,
    imageSecondary: storyImg3,
    reverseOnDesktop: true,
  },
];

const getCookieValue = (name) => {
  const cookieString = document.cookie || "";
  const parts = cookieString.split(";").map((part) => part.trim());
  const match = parts.find((part) => part.startsWith(`${name}=`));
  if (!match) return "";
  return decodeURIComponent(match.slice(name.length + 1));
};

const VIBE_THEMES = {
  neon: {
    name: "Citrus",
    primary: "#2f855a",
    secondary: "#ff7a3d",
    glow: "rgba(47,133,90,0.30)",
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

const buildAutoUsernameFromEmail = (emailValue) => {
  const localPart = String(emailValue || "").split("@")[0] || "";
  let base = sanitizeUsernameInput(localPart).replace(/\.+/g, ".").replace(/^\.+|\.+$/g, "");
  if (base.length < 3) {
    base = "hartsy";
  }
  const suffix = String(Date.now()).slice(-4);
  const trimmedBase = base.slice(0, Math.max(3, 20 - suffix.length));
  return `${trimmedBase}${suffix}`.slice(0, 20);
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

const resolveInitialMode = (incomingMode, uid, token) => {
  if (incomingMode === "reset" && String(uid || "").trim() && String(token || "").trim()) {
    return "reset";
  }
  return "login";
};

export default function AuthPage({ onAuthSuccess, onOpenSupport, initialMode = "login", resetUid = "", resetToken = "" }) {
  const [mode, setMode] = useState(() => resolveInitialMode(initialMode, resetUid, resetToken));
  const [form, setForm] = useState(() => {
    const shouldRemember = localStorage.getItem("vibe_save_login_info") === "1";
    const savedUsername = shouldRemember ? (localStorage.getItem("vibe_saved_username") || "") : "";
    return { ...EMPTY_FORM, username: savedUsername };
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [infoMessage, setInfoMessage] = useState("");
  const [blockedUntil, setBlockedUntil] = useState(null);
  const [blockedNowTs, setBlockedNowTs] = useState(() => Date.now());
  const [showPassword, setShowPassword] = useState(false);
  const [saveLoginInfo, setSaveLoginInfo] = useState(() => localStorage.getItem("vibe_save_login_info") === "1");
  const [failedLoginAttempts, setFailedLoginAttempts] = useState(0);
  const [showForgotPopup, setShowForgotPopup] = useState(false);
  const [usernameCheck, setUsernameCheck] = useState({ status: "idle", message: "" });
  const [isTopLoginBarOpen, setIsTopLoginBarOpen] = useState(false);
  const [heroIntro, setHeroIntro] = useState({
    dating_experience: "",
    relationship_intent: "",
    gender: "",
    looking_for: "",
    date_of_birth: "",
    city: "",
    email: "",
    password: "",
  });
  const [heroQuestionStep, setHeroQuestionStep] = useState(1);
  const [isHeroCredentialsOpen, setIsHeroCredentialsOpen] = useState(false);
  const [heroScrollOffset, setHeroScrollOffset] = useState(0);
  const [registerStep, setRegisterStep] = useState(0);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const usernameCheckTimerRef = useRef(null);
  const topLoginBarRef = useRef(null);
  const topLoginButtonRef = useRef(null);
  const [typed, isTyping] = useTypingText("Find Someone Who Gets You", 120, 4000);

  const openSupportContact = () => {
    if (typeof onOpenSupport === "function") {
      onOpenSupport();
      return;
    }

    window.history.pushState({}, "", "/contact-us");
    window.dispatchEvent(new PopStateEvent("popstate"));
  };

  const usernameCheckRequestRef = useRef(0);
  const normalizedResetUid = String(resetUid || "").trim();
  const normalizedResetToken = String(resetToken || "").trim();

  const isRegister = mode === "register";
  const isForgot = mode === "forgot";
  const isReset = mode === "reset";
  const isRegisterIntroStep = mode === "login";
  const isRegisterAccountStep = isRegister && registerStep === REGISTER_SETUP_STEP_COUNT;
  const shouldShowAuthCard = mode !== "login";
  const shouldZoomHero = mode === "login" && isHeroCredentialsOpen;
  const blockedUntilMs = blockedUntil ? new Date(blockedUntil).getTime() : 0;
  const isBanPopupActive = Boolean(Number.isFinite(blockedUntilMs) && blockedUntilMs > blockedNowTs);

  const modeTitle = isForgot ? "Forgot Password" : isReset ? "Set New Password" : isRegister ? "Create Account" : "Welcome Back";
  const modeSubtitle = isForgot
    ? "Enter your email and we will send password reset instructions."
    : isReset
      ? "Create a new secure password for your account."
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
    setUsernameCheck({ status: "idle", message: "" });
    setRegisterStep(0);
    setAcceptTerms(false);
    setFailedLoginAttempts(0);
    setShowForgotPopup(false);
    if (nextMode !== "login") {
      setIsTopLoginBarOpen(false);
    } else {
      setHeroQuestionStep(1);
      setIsHeroCredentialsOpen(false);
      setHeroIntro({
        dating_experience: "",
        relationship_intent: "",
        gender: "",
        looking_for: "",
        date_of_birth: "",
        city: "",
        email: "",
        password: "",
      });
    }
    setMode(nextMode);
  };

  useEffect(() => {
    const nextMode = resolveInitialMode(initialMode, normalizedResetUid, normalizedResetToken);
    setMode(nextMode);
    setError("");
    setInfoMessage("");
    setForm((prev) => ({ ...EMPTY_FORM, username: prev.username }));
  }, [initialMode, normalizedResetUid, normalizedResetToken]);

  const validateRegisterSetupStep = (step = registerStep) => {
    if (step === 0) {
      if (!form.gender) return "Select your gender.";
      if (!form.looking_for) return "Select who you are looking for.";
    }

    return "";
  };

  const goRegisterStepNext = () => {
    const validationError = validateRegisterSetupStep(registerStep);
    if (validationError) {
      setError(validationError);
      return;
    }

    setError("");
    setRegisterStep((prev) => Math.min(prev + 1, REGISTER_SETUP_STEP_COUNT));
  };

  const goRegisterStepBack = () => {
    setError("");
    setRegisterStep((prev) => Math.max(prev - 1, 0));
  };

  const startRegisterFromHero = () => {
    if (!heroIntro.gender || !heroIntro.looking_for) {
      setError("Please complete both selections first.");
      return;
    }

    if (!heroIntro.email.trim()) {
      setError("Email is required.");
      return;
    }

    if (!GMAIL_EMAIL_REGEX.test(heroIntro.email.trim())) {
      setError("Please enter a valid Gmail address (example@gmail.com).");
      return;
    }

    if (!heroIntro.password.trim()) {
      setError("Create your password to continue.");
      return;
    }

    setError("");
    const normalizedEmail = heroIntro.email.trim().toLowerCase();
    const generatedUsername = buildAutoUsernameFromEmail(normalizedEmail);
    setForm((prev) => ({
      ...prev,
      gender: heroIntro.gender,
      looking_for: heroIntro.looking_for,
      email: normalizedEmail,
      username: generatedUsername,
      password: heroIntro.password,
      confirm_password: heroIntro.password,
    }));
    setIsTopLoginBarOpen(false);
    setShowPassword(false);
    setAcceptTerms(true);
    setMode("register");
    setRegisterStep(REGISTER_SETUP_STEP_COUNT);

    // Bring the register card into focus immediately after Join now.
    window.requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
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
    if (!blockedUntil) return;

    const expiresAtTs = new Date(blockedUntil).getTime();
    if (!Number.isFinite(expiresAtTs) || expiresAtTs <= blockedNowTs) {
      setBlockedUntil(null);
    }
  }, [blockedUntil, blockedNowTs]);

  useEffect(() => {
    if (saveLoginInfo) {
      localStorage.setItem("vibe_save_login_info", "1");
      return;
    }

    localStorage.removeItem("vibe_save_login_info");
    localStorage.removeItem("vibe_saved_username");
  }, [saveLoginInfo]);

  useEffect(() => {
    const syncScrollOffset = () => {
      const currentScroll = window.scrollY || window.pageYOffset || 0;
      setHeroScrollOffset(Math.max(0, Math.min(currentScroll, 560)));
      if (currentScroll > 8) {
        setIsTopLoginBarOpen(false);
      }
    };

    syncScrollOffset();
    window.addEventListener("scroll", syncScrollOffset, { passive: true });

    return () => {
      window.removeEventListener("scroll", syncScrollOffset);
    };
  }, []);

  useEffect(() => {
    if (!isTopLoginBarOpen) return;

    const handlePointerDown = (event) => {
      const target = event.target;
      if (topLoginBarRef.current?.contains(target) || topLoginButtonRef.current?.contains(target)) {
        return;
      }
      setIsTopLoginBarOpen(false);
    };

    document.addEventListener("pointerdown", handlePointerDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [isTopLoginBarOpen]);

  useEffect(() => {
    if (!shouldZoomHero) return;

    const timerId = window.setTimeout(() => {
      const currentScroll = window.scrollY || window.pageYOffset || 0;
      window.scrollTo({ top: currentScroll + HERO_EXPAND_SCROLL_PX, behavior: "smooth" });
    }, 70);

    return () => {
      window.clearTimeout(timerId);
    };
  }, [shouldZoomHero]);

  useEffect(() => {
    if (heroQuestionStep !== 5) {
      setIsHeroCredentialsOpen(false);
      return;
    }

    setIsHeroCredentialsOpen(Boolean(heroIntro.gender && heroIntro.looking_for));
  }, [heroQuestionStep, heroIntro.gender, heroIntro.looking_for]);

  useEffect(() => {
    if (!isBanPopupActive) {
      return undefined;
    }

    const timerId = window.setInterval(() => {
      setBlockedNowTs(Date.now());
    }, 1000);

    return () => {
      window.clearInterval(timerId);
    };
  }, [isBanPopupActive]);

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

    if (isBanPopupActive) {
      setError("You are currently banned. Please wait until the timer finishes.");
      return;
    }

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

    if (isReset) {
      if (!normalizedResetUid || !normalizedResetToken) {
        setError("Invalid or expired reset link. Please request a new one.");
        return;
      }

      if (!form.password) {
        setError("New password is required");
        return;
      }

      if (form.password.length < 8) {
        setError("Password must be at least 8 characters long.");
        return;
      }

      if (!form.confirm_password) {
        setError("Please confirm your new password");
        return;
      }

      if (form.password !== form.confirm_password) {
        setError("Passwords do not match");
        return;
      }

      setLoading(true);
      try {
        const resetRes = await fetch(`${API_BASE}/accounts/password/reset/confirm/`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...csrfHeaders },
          credentials: "include",
          body: JSON.stringify({
            uid: normalizedResetUid,
            token: normalizedResetToken,
            new_password: form.password,
          }),
        });

        const data = await resetRes.json().catch(() => ({}));
        if (!resetRes.ok) {
          throw new Error(extractApiErrorMessage(data, "Unable to reset password."));
        }

        switchMode("login");
        setInfoMessage(
          typeof data.detail === "string" && data.detail.trim()
            ? data.detail
            : "Password reset successful. Please login with your new password."
        );
      } catch (err) {
        setError(err.message || "Something went wrong");
      } finally {
        setLoading(false);
      }
      return;
    }

    if (isRegister && registerStep < REGISTER_SETUP_STEP_COUNT) {
      setError("Complete the setup steps first.");
      return;
    }

    if (isRegister) {
      for (let step = 0; step < REGISTER_SETUP_STEP_COUNT; step += 1) {
        const setupError = validateRegisterSetupStep(step);
        if (setupError) {
          setError(setupError);
          return;
        }
      }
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
            display_name: form.username.trim().slice(0, 30),
          }),
        });

        if (!registerRes.ok) {
          const data = await registerRes.json().catch(() => ({}));
          throw new Error(extractApiErrorMessage(data, "Registration failed", true));
        }

        const setupRes = await fetch(`${API_BASE}/accounts/profile/setup/`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...csrfHeaders },
          credentials: "include",
          body: JSON.stringify({
            username: form.username.trim().toLowerCase(),
            password: form.password,
            gender: form.gender,
            looking_for: form.looking_for,
            date_of_birth: form.date_of_birth,
            city: form.city.trim(),
            interests: ["music"],
          }),
        });

        const profileSetupCompleted = setupRes.ok;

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
          profileSetupCompleted
            ? null
            : {
                username: registeredUsername,
                password: form.password,
                prefill: {
                  gender: form.gender,
                  looking_for: form.looking_for,
                },
              }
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
          remember_me: saveLoginInfo,
        }),
      });

      if (!loginRes.ok) {
        const data = await loginRes.json().catch(() => ({}));

        if (data?.code === "account_banned" && data?.banned_until) {
          setBlockedUntil(String(data.banned_until));
          setBlockedNowTs(Date.now());
          setError(
            typeof data?.detail === "string" && data.detail.trim()
              ? data.detail
              : "You are banned from Hartsy for being violating the environment of Hartsy."
          );
          return;
        }

        const detailText = String(data?.detail || "").trim().toLowerCase();
        const hasCredentialError =
          Number(loginRes.status) === 401 ||
          Number(loginRes.status) === 400 ||
          detailText.includes("invalid") ||
          detailText.includes("incorrect") ||
          detailText.includes("credentials") ||
          detailText.includes("password");

        if (hasCredentialError) {
          setError("Wrong username/email or password.");
          setFailedLoginAttempts((prev) => {
            const next = prev + 1;
            if (next >= 4) {
              setShowForgotPopup(true);
            }
            return next;
          });
          return;
        }

        throw new Error(extractApiErrorMessage(data, "Login failed"));
      }

      const normalizedUsername = form.username.trim().toLowerCase();
      if (saveLoginInfo) {
        localStorage.setItem("vibe_saved_username", normalizedUsername);
      }
      setFailedLoginAttempts(0);
      setShowForgotPopup(false);
      onAuthSuccess({ username: normalizedUsername });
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
      <section className="relative min-h-screen w-full overflow-hidden">
        <motion.img
          src={loginImg}
          alt="Dating app welcome visual"
          className="absolute inset-0 h-full w-full object-cover object-[42%_center]"
          initial={false}
          animate={{
            scale: shouldZoomHero ? 1.08 : 1,
            x: shouldZoomHero ? 26 : 0,
            y: shouldZoomHero
              ? Math.min(56 + heroScrollOffset * HERO_BG_SCROLL_FACTOR, 220)
              : Math.min(heroScrollOffset * HERO_BG_SCROLL_FACTOR, 110),
          }}
          transition={{
            scale: { duration: 0.65, ease: "easeOut" },
            x: { duration: 0.65, ease: "easeOut" },
            y: { duration: 0.08, ease: "linear" },
          }}
        />
        <div className="absolute inset-0 bg-[linear-gradient(112deg,rgba(3,3,5,0.82),rgba(11,8,18,0.58)_46%,rgba(30,11,25,0.5)_100%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_18%_18%,rgba(167,139,250,0.2),transparent_36%),radial-gradient(circle_at_82%_22%,rgba(255,111,174,0.18),transparent_34%),radial-gradient(circle_at_56%_82%,rgba(247,213,139,0.11),transparent_38%)]" />
        <div className="absolute inset-0 bg-black/38" />

        <header className="relative z-20 mx-auto flex w-full max-w-[1240px] items-center justify-between px-5 py-5 md:px-8 md:py-6">
          <a href="/" aria-label="Go to home page" className="select-none">
            <h1 className="font-display text-4xl leading-none text-white drop-shadow-[0_12px_34px_rgba(0,0,0,0.45)] md:text-6xl">Hartsy</h1>
          </a>
          <div className="flex items-center gap-4 md:gap-8 text-lg font-semibold text-white/85">
            <nav className="hidden items-center gap-8 md:flex">
              <a href="#" className="transition hover:text-white">Tour</a>
              <a href="#" className="transition hover:text-white">Dating Advice</a>
              <a href="#" className="transition hover:text-white">Singles Near Me</a>
            </nav>
            <motion.button
              ref={topLoginButtonRef}
              type="button"
              onClick={() => {
                switchMode("login");
                setIsTopLoginBarOpen((prev) => !prev);
              }}
              className="group relative inline-flex items-center gap-2 overflow-hidden rounded-full border border-white/18 bg-white/8 px-5 py-2 text-sm font-semibold text-white shadow-[0_16px_34px_rgba(0,0,0,0.3)] backdrop-blur-xl transition hover:border-[#d8c8ff]/45 hover:bg-white/12"
              animate={{
                boxShadow: isTopLoginBarOpen
                  ? ["0 0 0 rgba(255,255,255,0)", "0 0 18px rgba(255,255,255,0.2)", "0 0 0 rgba(255,255,255,0)"]
                  : ["0 0 0 rgba(255,255,255,0)", "0 0 14px rgba(255,138,79,0.26)", "0 0 0 rgba(255,255,255,0)"],
              }}
              transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
            >
              <motion.span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 -left-24 w-14 bg-gradient-to-r from-transparent via-white/55 to-transparent"
                animate={{ x: [0, 250, 250] }}
                transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut", times: [0, 0.45, 1] }}
              />
              <span className="relative">Log in</span>
              <motion.svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                initial={false}
                animate={{ rotate: isTopLoginBarOpen ? 180 : 0 }}
                transition={{ duration: 0.2, ease: "easeOut" }}
                aria-hidden="true"
              >
                <path
                  d="M6 9l6 6 6-6"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </motion.svg>
            </motion.button>
          </div>
        </header>

        <AnimatePresence>
          {isTopLoginBarOpen && (
            <motion.div
              initial={{ opacity: 0, y: -90 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -90 }}
              transition={{ duration: 0.26, ease: "easeOut" }}
              className="pointer-events-none fixed right-3 top-[74px] z-[80] w-[min(94vw,720px)] md:right-8 md:top-[86px]"
            >
              <div ref={topLoginBarRef} className="pointer-events-auto hartsy-premium-surface w-full rounded-2xl p-3 text-white md:p-3.5">
                <form
                  className="flex flex-col gap-2 lg:flex-row lg:items-center"
                  onSubmit={submit}
                >
                  <input
                    type="text"
                    value={form.username}
                    onChange={(e) => update("username", e.target.value)}
                    placeholder="Username"
                    className="min-w-[120px] flex-1 rounded-lg border border-[#d1d5db] bg-white px-3 py-2 text-sm text-[#0f172a] outline-none"
                  />
                  <div className="relative min-w-[120px] flex-1">
                    <input
                      type={showPassword ? "text" : "password"}
                      value={form.password}
                      onChange={(e) => update("password", e.target.value)}
                      placeholder="Password"
                      className="hide-password-native-toggle w-full rounded-lg border border-[#d1d5db] bg-white px-3 py-2 pr-10 text-sm text-[#0f172a] outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#4b5563] transition hover:text-[#111827]"
                      aria-label={showPassword ? "Hide password" : "Show password"}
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
                    </button>
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="hartsy-premium-button rounded-xl px-5 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {loading ? "Please wait..." : "Log in"}
                  </button>
                </form>

                 <div className="mt-2 flex items-center justify-between text-sm text-white/90">
                   <label className="inline-flex cursor-pointer items-center gap-2">
                     <input
                       type="checkbox"
                       checked={saveLoginInfo}
                       onChange={(e) => setSaveLoginInfo(e.target.checked)}
                       className="h-4 w-4 rounded border-[#9ca3af]"
                     />
                     Stay logged in
                   </label>
                   <button
                     type="button"
                     onClick={() => switchMode("forgot")}
                     className="underline decoration-white/50 underline-offset-2 hover:text-white"
                   >
                     Forgot your login details?
                   </button>
                 </div>

                {error ? (
                  <p className="mt-2 rounded-lg border border-[#ef4444]/45 bg-[#ef4444]/12 px-3 py-2 text-sm font-medium text-[#b91c1c]">
                    {error}
                  </p>
                ) : null}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {showForgotPopup ? (
          <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0b0b12]/95 p-5 text-white shadow-[0_0_32px_rgba(0,0,0,0.4)]">
              <p className="text-lg font-semibold">Forgotten your username or password?</p>
              <div className="mt-4 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowForgotPopup(false)}
                  className="rounded-lg border border-white/20 bg-white/5 px-3 py-2 text-sm font-semibold text-white/80 transition hover:bg-white/10"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowForgotPopup(false);
                    switchMode("forgot");
                  }}
                  className="rounded-lg border border-[#9fdcff]/40 bg-[#0ab0ff]/20 px-3 py-2 text-sm font-semibold text-[#d8f1ff] transition hover:bg-[#0ab0ff]/30"
                >
                  Try changing the password -&gt;
                </button>
              </div>
            </div>
          </div>
        ) : null}

        <div className="relative z-10 mx-auto flex min-h-[calc(100vh-88px)] w-full max-w-[1240px] flex-col justify-center gap-6 px-4 pb-6 pt-1 sm:gap-7 sm:px-5 sm:pb-8 sm:pt-2 md:flex-row md:items-center md:justify-between md:gap-12 md:px-8 md:pb-10 md:pt-6">
          <div className="w-full max-w-[520px] md:order-2">
            <p className="inline-flex w-fit rounded-full border border-white/14 bg-white/8 px-4 py-2 text-xs uppercase tracking-[0.18em] text-[#d8c8ff] backdrop-blur-xl">Real connections start here</p>
            {isRegisterIntroStep ? (
              <div
                className="mt-4 min-h-[120px] font-display leading-[1.05] drop-shadow-[0_20px_50px_rgba(0,0,0,0.45)] sm:mt-5 sm:min-h-[140px] md:min-h-[180px]"
                style={{ fontSize: "clamp(42px, 9vw, 64px)" }}
              >
                <span style={{ color: "#F3E8FF", textShadow: "0 0 30px rgba(243, 232, 255, 0.3)" }}>
                  {typed.length > 0 ? typed.substring(0, Math.min(17, typed.length)) : "Find Someone Who "}
                </span>
                <span style={{
                  fontSize: "clamp(50px, 11vw, 76px)",
                  background: "linear-gradient(90deg, #E9C6FF 0%, #FFD6A5 50%, #FFF1E6 100%)",
                  WebkitBackgroundClip: "text",
                  WebkitTextFillColor: "transparent",
                  textShadow: "0 10px 40px rgba(255, 214, 165, 0.25)",
                  filter: "drop-shadow(0 0 20px rgba(233, 198, 255, 0.4))",
                  marginLeft: "8px",
                }}>
                  {typed.length > 17 ? typed.substring(17) : ""}
                </span>
                {(isTyping || typed.length > 0) && (
                  <span style={{
                    background: "linear-gradient(90deg, #E9C6FF 0%, #FFD6A5 50%, #FFF1E6 100%)",
                    WebkitBackgroundClip: "text",
                    WebkitTextFillColor: "transparent",
                    animation: "blink 1s step-end infinite",
                    marginLeft: "2px",
                  }}>
                    |
                  </span>
                )}
              </div>
            ) : (
              <motion.h2
                className="mt-5 font-display leading-[1.05] text-5xl md:text-7xl drop-shadow-[0_20px_50px_rgba(0,0,0,0.45)]"
                initial={{ opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.8, ease: "easeOut" }}
              >
                Get Who Gets You
              </motion.h2>
            )}
            {isRegisterIntroStep ? (
              <p className="mt-2 max-w-[320px] text-lg font-medium leading-snug text-white/90 sm:max-w-md sm:text-xl md:text-2xl">
                Start <span className="text-[#d8c8ff] font-semibold">free</span> and build your perfect match profile in under a minute.
              </p>
            ) : (
              <p className="mt-2 max-w-[320px] text-2xl font-semibold leading-none text-white sm:max-w-md sm:text-3xl md:text-5xl">
                Start <span className="text-[#d8c8ff]">free</span> today
              </p>
            )}

            {mode === "login" && (
              <div className="mt-3 max-w-[340px] space-y-2">
                <p className="font-display text-5xl leading-none text-[#d8c8ff]">Let&apos;s Get Started.</p>
                <AnimatePresence mode="wait">
                  {heroQuestionStep === 1 ? (
                    <motion.div
                      key="hero-question-step-1"
                      initial="hidden"
                      animate="visible"
                      exit="exit"
                      variants={HERO_QUESTION_SLIDE_VARIANTS}
                      transition={HERO_QUESTION_SLIDE_TRANSITION}
                      className="space-y-2.5"
                    >
                      <p className="text-sm font-semibold text-white/95">Have you tried online dating before?</p>
                      <div className="space-y-1">
                        {HERO_DATING_EXPERIENCE_OPTIONS.map((option) => {
                          const active = heroIntro.dating_experience === option.value;
                          return (
                            <button
                              key={option.value}
                              type="button"
                              onClick={() => {
                                setError("");
                                setHeroIntro((prev) => ({ ...prev, dating_experience: option.value }));
                                setHeroQuestionStep(2);
                                setIsHeroCredentialsOpen(false);
                              }}
                              className="flex min-h-[46px] w-full items-center gap-2 rounded-xl bg-white/90 px-3 py-2 text-left text-base font-semibold leading-none text-[#1f2937] transition hover:bg-white"
                            >
                              <span
                                className="inline-flex h-5 w-5 items-center justify-center rounded-full border-2"
                                style={{
                                  borderColor: "#2f855a",
                                  background: active ? "#2f855a" : "transparent",
                                }}
                              />
                              <span>{option.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </motion.div>
                  ) : null}

                  {heroQuestionStep === 2 ? (
                    <motion.div
                      key="hero-question-step-2"
                      initial="hidden"
                      animate="visible"
                      exit="exit"
                      variants={HERO_QUESTION_SLIDE_VARIANTS}
                      transition={HERO_QUESTION_SLIDE_TRANSITION}
                      className="space-y-2.5"
                    >
                      <p className="text-sm font-semibold text-white/95">What kind of relationship are you looking for?</p>
                      <div className="space-y-1.5">
                        {HERO_RELATIONSHIP_INTENT_OPTIONS.map((option) => {
                          const active = heroIntro.relationship_intent === option.value;
                          return (
                            <button
                              key={option.value}
                              type="button"
                              onClick={() => {
                                setError("");
                                setHeroIntro((prev) => ({ ...prev, relationship_intent: option.value }));
                                setHeroQuestionStep(5);
                                setIsHeroCredentialsOpen(false);
                              }}
                              className="flex min-h-[46px] w-full items-center gap-2 rounded-xl bg-white/90 px-3 py-2 text-left text-base font-semibold leading-none text-[#1f2937] transition hover:bg-white"
                            >
                              <span
                                className="inline-flex h-5 w-5 items-center justify-center rounded-full border-2"
                                style={{
                                  borderColor: "#2f855a",
                                  background: active ? "#2f855a" : "transparent",
                                }}
                              />
                              <span>{option.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </motion.div>
                  ) : null}

                  {heroQuestionStep === 3 ? (
                    <motion.div
                      key="hero-question-step-3"
                      initial="hidden"
                      animate="visible"
                      exit="exit"
                      variants={HERO_QUESTION_SLIDE_VARIANTS}
                      transition={HERO_QUESTION_SLIDE_TRANSITION}
                      className="space-y-2.5"
                    >
                      <p className="text-sm font-semibold text-white/95">What is your date of birth?</p>
                      <div className="space-y-1.5">
                        {HERO_DOB_OPTIONS.map((option) => {
                          const active = heroIntro.date_of_birth === option.value;
                          return (
                            <button
                              key={option.value}
                              type="button"
                              onClick={() => {
                                setError("");
                                setIsCustomDobOpen(false);
                                setHeroIntro((prev) => ({ ...prev, date_of_birth: option.value }));
                              }}
                              className="flex min-h-[46px] w-full items-center gap-2 rounded-xl bg-white/90 px-3 py-2 text-left text-base font-semibold leading-none text-[#1f2937] transition hover:bg-white"
                            >
                              <span
                                className="inline-flex h-5 w-5 items-center justify-center rounded-full border-2"
                                style={{
                                  borderColor: "#2f855a",
                                  background: active ? "#2f855a" : "transparent",
                                }}
                              />
                              <span>{option.label}</span>
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() => {
                            setError("");
                            setIsCustomDobOpen(true);
                            setHeroIntro((prev) => ({ ...prev, date_of_birth: "" }));
                          }}
                          className="flex min-h-[46px] w-full items-center gap-2 rounded-xl bg-white/90 px-3 py-2 text-left text-base font-semibold leading-none text-[#1f2937] transition hover:bg-white"
                        >
                          <span
                            className="inline-flex h-5 w-5 items-center justify-center rounded-full border-2"
                            style={{
                              borderColor: "#2f855a",
                              background: isCustomDobOpen ? "#2f855a" : "transparent",
                            }}
                          />
                          <span>Pick exact date</span>
                        </button>
                      </div>

                      {isCustomDobOpen ? (
                        <label className="block">
                          <input
                            type="date"
                            value={heroIntro.date_of_birth}
                            onChange={(event) => {
                              setError("");
                              setHeroIntro((prev) => ({ ...prev, date_of_birth: event.target.value }));
                            }}
                            className="w-full rounded-xl border border-white/70 bg-white/90 px-3 py-2 text-sm font-semibold text-[#1f2937] outline-none"
                          />
                        </label>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => {
                          if (!heroIntro.date_of_birth) {
                            setError("Date of birth is required.");
                            return;
                          }

                          const dob = new Date(heroIntro.date_of_birth);
                          if (Number.isNaN(dob.getTime())) {
                            setError("Enter a valid date of birth.");
                            return;
                          }

                          const today = new Date();
                          let age = today.getFullYear() - dob.getFullYear();
                          const monthDiff = today.getMonth() - dob.getMonth();
                          if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < dob.getDate())) {
                            age -= 1;
                          }

                          if (age < 18) {
                            setError("You must be at least 18 years old to use Hartsy.");
                            return;
                          }

                          setError("");
                          setHeroQuestionStep(4);
                          setIsHeroCredentialsOpen(false);
                        }}
                        className="w-full rounded-xl border border-white/70 bg-white/15 px-3 py-2 text-sm font-semibold text-white transition hover:bg-white/20"
                      >
                        Next
                      </button>
                    </motion.div>
                  ) : null}

                  {heroQuestionStep === 4 ? (
                    <motion.div
                      key="hero-question-step-4"
                      initial="hidden"
                      animate="visible"
                      exit="exit"
                      variants={HERO_QUESTION_SLIDE_VARIANTS}
                      transition={HERO_QUESTION_SLIDE_TRANSITION}
                      className="space-y-2.5"
                    >
                      <p className="text-sm font-semibold text-white/95">Which city do you live in?</p>
                      <div className="space-y-1.5">
                        {HERO_CITY_OPTIONS.map((cityOption) => {
                          const isOtherOption = cityOption === "Other city";
                          const active = isOtherOption ? isCustomCityOpen : heroIntro.city === cityOption;
                          return (
                            <button
                              key={cityOption}
                              type="button"
                              onClick={() => {
                                setError("");
                                if (isOtherOption) {
                                  setIsCustomCityOpen(true);
                                  setHeroIntro((prev) => ({ ...prev, city: "" }));
                                } else {
                                  setIsCustomCityOpen(false);
                                  setHeroIntro((prev) => ({ ...prev, city: cityOption }));
                                }
                              }}
                              className="flex min-h-[46px] w-full items-center gap-2 rounded-xl bg-white/90 px-3 py-2 text-left text-base font-semibold leading-none text-[#1f2937] transition hover:bg-white"
                            >
                              <span
                                className="inline-flex h-5 w-5 items-center justify-center rounded-full border-2"
                                style={{
                                  borderColor: "#2f855a",
                                  background: active ? "#2f855a" : "transparent",
                                }}
                              />
                              <span>{cityOption}</span>
                            </button>
                          );
                        })}
                      </div>

                      {isCustomCityOpen ? (
                        <label className="block">
                          <input
                            type="text"
                            value={heroIntro.city}
                            onChange={(event) => {
                              setError("");
                              setHeroIntro((prev) => ({ ...prev, city: event.target.value }));
                            }}
                            className="w-full rounded-xl border border-white/70 bg-white/90 px-3 py-2 text-sm font-semibold text-[#1f2937] outline-none"
                            placeholder="Type your city"
                          />
                        </label>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => {
                          if (!heroIntro.city.trim()) {
                            setError("City is required.");
                            return;
                          }

                          setError("");
                          setHeroQuestionStep(5);
                          setIsHeroCredentialsOpen(false);
                        }}
                        className="w-full rounded-xl border border-white/70 bg-white/15 px-3 py-2 text-sm font-semibold text-white transition hover:bg-white/20"
                      >
                        Next
                      </button>
                    </motion.div>
                  ) : null}

                  {heroQuestionStep === 5 ? (
                    <motion.div
                      key="hero-question-step-5"
                      initial="hidden"
                      animate="visible"
                      exit="exit"
                      variants={HERO_QUESTION_SLIDE_VARIANTS}
                      transition={HERO_QUESTION_SLIDE_TRANSITION}
                      className="space-y-2.5"
                    >
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <p className="mb-1 text-sm font-semibold text-white/95">I am</p>
                          <div className="space-y-1.5">
                            {HERO_GENDER_OPTIONS.map((option) => {
                              const active = heroIntro.gender === option.value;
                              return (
                                <button
                                  key={option.value}
                                  type="button"
                                  onClick={() => {
                                    setError("");
                                    setHeroIntro((prev) => ({ ...prev, gender: option.value }));
                                  }}
                                  className="flex min-h-[46px] w-full items-center gap-2 rounded-xl bg-white/90 px-3 py-2 text-left text-base font-semibold leading-none text-[#1f2937] transition hover:bg-white"
                                >
                                  <span
                                    className="inline-flex h-5 w-5 items-center justify-center rounded-full border-2"
                                    style={{
                                      borderColor: "#2f855a",
                                      background: active ? "#2f855a" : "transparent",
                                    }}
                                  />
                                  <span>{option.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div>
                          <p className="mb-1 text-sm font-semibold text-white/95">I am looking for</p>
                          <div className="space-y-1.5">
                            {HERO_LOOKING_FOR_OPTIONS.map((option) => {
                              const active = heroIntro.looking_for === option.value;
                              return (
                                <button
                                  key={option.value}
                                  type="button"
                                  onClick={() => {
                                    setError("");
                                    setHeroIntro((prev) => ({ ...prev, looking_for: option.value }));
                                  }}
                                  className="flex min-h-[46px] w-full items-center gap-2 rounded-xl bg-white/90 px-3 py-2 text-left text-base font-semibold leading-none text-[#1f2937] transition hover:bg-white"
                                >
                                  <span
                                    className="inline-flex h-5 w-5 items-center justify-center rounded-full border-2"
                                    style={{
                                      borderColor: "#2f855a",
                                      background: active ? "#2f855a" : "transparent",
                                    }}
                                  />
                                  <span>{option.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>

                    </motion.div>
                  ) : null}
                </AnimatePresence>

                <AnimatePresence>
                  {shouldZoomHero && (
                    <motion.div
                      initial={{ opacity: 0, y: -6, height: 0 }}
                      animate={{ opacity: 1, y: 0, height: "auto" }}
                      exit={{ opacity: 0, y: -6, height: 0 }}
                      transition={{ duration: 0.28, ease: "easeOut" }}
                      className="overflow-hidden"
                    >
                      <form
                        onSubmit={(event) => {
                          event.preventDefault();
                          startRegisterFromHero();
                        }}
                      >
                        <p className="mt-1 text-xs text-white/85">You can add more details in your profile later.</p>

                        <div className="mt-2 space-y-2">
                          <input
                            type="email"
                            value={heroIntro.email}
                            onChange={(event) => {
                              setError("");
                              setHeroIntro((prev) => ({ ...prev, email: event.target.value }));
                            }}
                            className="w-full rounded-xl border border-white/75 bg-white/90 px-3 py-2 text-base text-[#1f2937] outline-none"
                            placeholder="Your Email"
                          />
                          <input
                            type="password"
                            value={heroIntro.password}
                            onChange={(event) => {
                              setError("");
                              setHeroIntro((prev) => ({ ...prev, password: event.target.value }));
                            }}
                            className="w-full rounded-xl border border-white/75 bg-white/90 px-3 py-2 text-base text-[#1f2937] outline-none"
                            placeholder="Create your password"
                          />
                        </div>

                        <motion.button
                          type="submit"
                        whileHover={{ y: -1, scale: 1.01 }}
                        whileTap={{ scale: 0.99 }}
                        animate={{
                          boxShadow: [
                            "0 0 0 rgba(255,122,61,0.0), 0 10px 20px rgba(255,122,61,0.28)",
                            "0 0 24px rgba(255,165,102,0.4), 0 16px 34px rgba(255,122,61,0.34)",
                            "0 0 0 rgba(255,122,61,0.0), 0 10px 20px rgba(255,122,61,0.28)",
                          ],
                        }}
                        transition={{ duration: 1.9, repeat: Infinity, ease: "easeInOut" }}
                        className="group relative mt-2 w-full overflow-hidden rounded-xl border border-[#ffd4a8]/55 bg-[linear-gradient(98deg,#ff6f48_0%,#ff8a3d_40%,#ffb049_100%)] px-4 py-2.5 text-4xl font-bold leading-none text-white transition"
                      >
                        <motion.span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-y-0 -left-24 w-16 bg-gradient-to-r from-transparent via-white/70 to-transparent opacity-80"
                          animate={{ x: [0, 320, 320] }}
                          transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut", times: [0, 0.5, 1] }}
                        />
                        <span className="relative drop-shadow-[0_1px_1px_rgba(0,0,0,0.25)]">Join now</span>
                        </motion.button>

                        {error ? (
                          <p className="mt-2 rounded-lg border border-[#ef4444]/45 bg-[#ef4444]/14 px-3 py-2 text-sm font-medium text-[#fecaca]">
                            {error}
                          </p>
                        ) : null}
                      </form>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}
          </div>

          {shouldShowAuthCard && (
          <div className="w-full max-w-xl rounded-2xl border border-white/28 bg-[linear-gradient(155deg,rgba(20,30,52,0.78),rgba(28,20,52,0.72))] p-5 shadow-[0_18px_50px_rgba(3,8,20,0.42),0_0_22px_rgba(93,196,255,0.18)] backdrop-blur-md md:order-1 md:p-7">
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

            {!isForgot && !isReset ? (
              mode === "login" ? (
                <div className="mb-5 rounded-2xl border border-white/10 bg-black/25 p-2">
                  <button
                    type="button"
                    onClick={() => switchMode("register")}
                    className="font-accent w-full rounded-xl border px-3 py-2 text-sm font-semibold transition"
                    style={{
                      borderColor: "color-mix(in srgb, var(--vibe-secondary) 65%, transparent)",
                      background: "color-mix(in srgb, var(--vibe-secondary) 20%, transparent)",
                      color: "var(--vibe-secondary)",
                    }}
                  >
                    Create Account
                  </button>
                </div>
              ) : null
            ) : (
              <button
                type="button"
                onClick={() => switchMode("login")}
                className="font-accent mb-5 text-sm text-white/70 transition-colors hover:text-white"
              >
                {"< Back to Login"}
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
            {isRegister && !isRegisterAccountStep && (
              <div className="rounded-2xl border border-white/10 bg-black/25 p-4">
                <p className="text-xs uppercase tracking-[0.16em] text-white/60">Profile Setup</p>
                <p className="mt-1 text-sm text-white/75">Step {registerStep + 1} of {REGISTER_SETUP_STEP_COUNT}</p>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10">
                  <motion.div
                    className="h-full rounded-full bg-gradient-to-r from-neonBlue to-[#ff3d8b]"
                    initial={false}
                    animate={{ width: `${((registerStep + 1) / REGISTER_SETUP_STEP_COUNT) * 100}%` }}
                    transition={{ duration: 0.35, ease: "easeInOut" }}
                  />
                </div>

                {registerStep === 0 && (
                  <div className="mt-4 space-y-4">
                    <p className="text-2xl font-semibold text-[#d8c8ff]">Let&apos;s Get Started.</p>
                    <div>
                      <p className="mb-2 text-xs uppercase tracking-[0.18em] text-white/65">I am a</p>
                      <div className="grid grid-cols-3 gap-2">
                        {["male", "female", "other"].map((option) => (
                          <button
                            key={option}
                            type="button"
                            onClick={() => {
                              setError("");
                              update("gender", option);
                            }}
                            className="rounded-xl border px-3 py-2 text-sm capitalize transition"
                            style={{
                              borderColor: form.gender === option ? "var(--vibe-primary)" : "rgba(255,255,255,0.15)",
                              background: form.gender === option ? "color-mix(in srgb, var(--vibe-primary) 20%, transparent)" : "rgba(0,0,0,0.22)",
                            }}
                          >
                            {option}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <p className="mb-2 text-xs uppercase tracking-[0.18em] text-white/65">Looking for</p>
                      <div className="grid grid-cols-3 gap-2">
                        {["male", "female", "everyone"].map((option) => (
                          <button
                            key={option}
                            type="button"
                            onClick={() => {
                              setError("");
                              update("looking_for", option);
                            }}
                            className="rounded-xl border px-3 py-2 text-sm capitalize transition"
                            style={{
                              borderColor: form.looking_for === option ? "var(--vibe-primary)" : "rgba(255,255,255,0.15)",
                              background: form.looking_for === option ? "color-mix(in srgb, var(--vibe-primary) 20%, transparent)" : "rgba(0,0,0,0.22)",
                            }}
                          >
                            {option}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {registerStep === 1 && (
                  <label className="mt-4 block">
                    <span className="mb-1 block text-xs uppercase tracking-[0.18em] text-white/65">Date of Birth</span>
                    <input
                      type="date"
                      value={form.date_of_birth}
                      onChange={(event) => update("date_of_birth", event.target.value)}
                      className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-sm text-white outline-none"
                    />
                    <p className="mt-2 text-xs text-white/60">Only users 18+ can join Hartsy.</p>
                  </label>
                )}

                {registerStep === 2 && (
                  <label className="mt-4 block">
                    <span className="mb-1 block text-xs uppercase tracking-[0.18em] text-white/65">City</span>
                    <input
                      type="text"
                      name="register-city"
                      autoComplete="off"
                      value={form.city}
                      onChange={(event) => update("city", event.target.value)}
                      className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-sm text-white outline-none transition placeholder:font-accent placeholder:tracking-[0.02em] placeholder:text-white/45"
                      placeholder="Enter your city"
                    />
                  </label>
                )}

                {registerStep === 3 && (
                  <div className="mt-4 rounded-xl border border-white/10 bg-black/25 px-3 py-3 text-sm text-white/75">
                    Great progress. One quick final step left to activate your profile.
                  </div>
                )}

                <div className="mt-4 flex items-center gap-3">
                  {registerStep > 0 && (
                    <button
                      type="button"
                      onClick={goRegisterStepBack}
                      className="font-accent rounded-xl border border-white/20 bg-white/5 px-4 py-2 text-sm font-semibold text-white/85 transition hover:border-white/30"
                    >
                      Back
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={goRegisterStepNext}
                    className="font-accent ml-auto rounded-xl border px-4 py-2 text-sm font-semibold transition"
                    style={{
                      borderColor: "color-mix(in srgb, var(--vibe-primary) 65%, transparent)",
                      background: "color-mix(in srgb, var(--vibe-primary) 16%, transparent)",
                      color: "var(--vibe-primary)",
                    }}
                  >
                    Next Step
                  </button>
                </div>
              </div>
            )}

            <AnimatePresence>
              {isForgot && (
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

            <AnimatePresence>
              {isReset && (
                <>
                  <motion.label
                    className="block"
                    initial={{ opacity: 0, y: -8, height: 0 }}
                    animate={{ opacity: 1, y: 0, height: "auto" }}
                    exit={{ opacity: 0, y: -8, height: 0 }}
                    transition={{ duration: 0.2, ease: "easeOut" }}
                  >
                    <span className="mb-1 block text-xs uppercase tracking-[0.18em] text-white/65">New Password</span>
                    <input
                      type="password"
                      name="auth-reset-password"
                      autoComplete="new-password"
                      value={form.password}
                      onChange={(e) => update("password", e.target.value)}
                      className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-sm text-white outline-none transition placeholder:font-accent placeholder:tracking-[0.02em] placeholder:text-white/45"
                      placeholder="Enter new password"
                    />
                  </motion.label>

                  <motion.label
                    className="block"
                    initial={{ opacity: 0, y: -8, height: 0 }}
                    animate={{ opacity: 1, y: 0, height: "auto" }}
                    exit={{ opacity: 0, y: -8, height: 0 }}
                    transition={{ duration: 0.2, ease: "easeOut" }}
                  >
                    <span className="mb-1 block text-xs uppercase tracking-[0.18em] text-white/65">Confirm Password</span>
                    <input
                      type="password"
                      name="auth-reset-confirm-password"
                      autoComplete="new-password"
                      value={form.confirm_password}
                      onChange={(e) => update("confirm_password", e.target.value)}
                      className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-sm text-white outline-none transition placeholder:font-accent placeholder:tracking-[0.02em] placeholder:text-white/45"
                      placeholder="Confirm new password"
                    />
                  </motion.label>
                </>
              )}
            </AnimatePresence>

            {!isForgot && !isReset && (!isRegister || isRegisterAccountStep) && (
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
              {isRegister && form.username.length > 0 && (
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

            {!isForgot && !isRegister && !isReset && (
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
                    placeholder="********"
                    initial={{ opacity: 0.5, y: 4, filter: "blur(2px)" }}
                    animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                    exit={{ opacity: 0.5, y: -4, filter: "blur(2px)" }}
                    transition={{ duration: 0.18, ease: "easeOut" }}
                  />
                </AnimatePresence>

                <button
                  type="button"
                  disabled={form.password.length === 0}
                  onClick={() => setShowPassword((prev) => !prev)}
                  className={`absolute right-3 top-1/2 -translate-y-1/2 transition ${form.password.length === 0 ? "cursor-not-allowed text-white/30" : "text-white/60 hover:text-white"}`}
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
              </div>
            </label>
            )}

            {!isRegister && !isForgot && !isReset && (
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

            {infoMessage && (
              <p className="rounded-lg border border-neonBlue/35 bg-neonBlue/10 px-3 py-2 text-sm text-neonBlue">{infoMessage}</p>
            )}

            {error && (
              <p className="rounded-lg border border-neonRed/40 bg-neonRed/10 px-3 py-2 text-sm text-neonRed">{error}</p>
            )}

            {(!isRegister || isRegisterAccountStep) && (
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
                  {loading ? "Please wait..." : isForgot ? "Send reset link" : isReset ? "Update Password" : isRegister ? "Register" : "Login"}
                </button>
              </div>
            )}

            {!isRegister && !isForgot && !isReset && (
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
          )}
        </div>
      </section>

      <section className="relative overflow-hidden bg-[linear-gradient(180deg,#030305_0%,#08080d_48%,#050508_100%)] px-5 py-14 md:px-8 md:py-20">
        <div className="pointer-events-none absolute -left-24 top-6 h-52 w-52 rounded-full bg-[#59cfff]/18 blur-3xl" />
        <div className="pointer-events-none absolute -right-28 bottom-6 h-56 w-56 rounded-full bg-[#ff7ab6]/16 blur-3xl" />

        <div className="relative z-[2] mx-auto w-full max-w-[1120px]">
          <div className="text-center">
            <p className="font-accent text-xs uppercase tracking-[0.2em] text-[#d8c8ff]">Why People Pick Hartsy</p>
            <h3 className="mt-3 font-display text-4xl text-white md:text-5xl">Modern Dating, Minus The Chaos</h3>
            <p className="mx-auto mt-4 max-w-3xl text-base leading-relaxed text-[#dce9ff]/90 md:text-xl">
              Hartsy is crafted for people who want intention, attraction, and momentum in one flow, not endless looped scrolling.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-5">
            {HARTSY_VALUE_CARDS.map((card, index) => (
              <motion.article
                key={card.title}
                initial={{ opacity: 0, x: index % 2 === 0 ? -56 : 56, y: 10 }}
                whileInView={{ opacity: 1, x: 0, y: 0 }}
                whileHover={{ scale: 1.018, y: -2 }}
                viewport={{ once: false, amount: 0.72 }}
                transition={{ duration: 0.46, delay: index * 0.14, ease: [0.22, 1, 0.36, 1] }}
                className="group relative overflow-hidden rounded-3xl border border-white/12 bg-[linear-gradient(160deg,rgba(255,255,255,0.08),rgba(255,255,255,0.035))] backdrop-blur-2xl shadow-[0_10px_28px_rgba(0,0,0,0.28)] backdrop-blur-[1px]"
              >
                <img loading="lazy" decoding="async" src={card.image} alt={card.title} className="h-56 w-full object-cover md:h-64" />
                <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(6,16,34,0.12)_0%,rgba(7,11,26,0.78)_72%,rgba(7,8,22,0.95)_100%)]" />
                <div className="absolute inset-0 border border-white/20 bg-white/[0.03] opacity-85" />

                <div className="absolute inset-x-0 bottom-0 z-[2] p-4 md:p-5">
                  <p className="font-accent text-[11px] uppercase tracking-[0.18em] text-[#d8c8ff]">{card.eyebrow}</p>
                  <h4 className="mt-2 font-display text-2xl leading-tight text-white">{card.title}</h4>
                  <p className="mt-2 text-sm leading-relaxed text-[#ebf2ff]/90 md:text-base">{card.description}</p>
                </div>

                <div className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100" style={{ boxShadow: "inset 0 0 0 1px rgba(138,224,255,0.35), inset 0 0 56px rgba(96,158,255,0.16), 0 0 36px rgba(126,185,255,0.24)" }} />
              </motion.article>
            ))}
          </div>

          <div className="mt-9 flex justify-center">
            <a
              href="#"
              className="inline-flex items-center justify-center rounded-full border border-[#d8c8ff]/35 bg-white/7 backdrop-blur-xl px-7 py-3 font-accent text-sm font-semibold uppercase tracking-[0.12em] text-[#d8edff] transition hover:bg-[#8fd2ff]/16"
            >
              Explore Hartsy Features
            </a>
          </div>

          <div className="mt-16 space-y-10 md:space-y-14">
            {HARTSY_SHOWCASE_ROWS.map((row, index) => {
              const isReversed = row.reverseOnDesktop;
              return (
                <motion.article
                  key={row.title}
                  initial={{ opacity: 0, y: 28 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: false, amount: 0.72 }}
                  transition={{ duration: 0.48, delay: index * 0.05, ease: [0.22, 1, 0.36, 1] }}
                  className="rounded-3xl border border-white/12 bg-[linear-gradient(160deg,rgba(255,255,255,0.08),rgba(255,255,255,0.035))] backdrop-blur-2xl p-4 shadow-[0_18px_42px_rgba(0,0,0,0.25)] md:p-6"
                >
                  <div className={`grid items-center gap-6 md:grid-cols-2 ${isReversed ? "md:[&>*:first-child]:order-2 md:[&>*:last-child]:order-1" : ""}`}>
                    <div className="space-y-3 md:space-y-4">
                      <p className="font-accent text-xs uppercase tracking-[0.2em] text-[#d8c8ff]">{row.eyebrow}</p>
                      <h4 className="font-display text-3xl leading-tight text-white md:text-4xl">{row.title}</h4>
                      <p className="max-w-xl text-base leading-relaxed text-[#dce9ff]/85 md:text-[1.12rem]">{row.description}</p>
                    </div>

                    <div className="relative mx-auto h-[230px] w-full max-w-[450px] md:h-[270px]">
                      <motion.img
                        src={row.imagePrimary}
                        alt={row.title}
                        className={`absolute ${isReversed ? "left-0" : "right-0"} top-0 h-[80%] w-[72%] rounded-3xl border border-white/20 object-cover shadow-[0_12px_30px_rgba(0,0,0,0.36)]`}
                        initial={{ opacity: 0, x: isReversed ? -40 : 40 }}
                        whileInView={{ opacity: 1, x: 0 }}
                        viewport={{ once: false, amount: 0.72 }}
                        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                      />
                      <motion.img
                        src={row.imageSecondary}
                        alt={`${row.title} secondary`}
                        className={`absolute ${isReversed ? "right-0" : "left-0"} bottom-0 h-[66%] w-[58%] rounded-3xl border border-white/20 object-cover shadow-[0_12px_30px_rgba(0,0,0,0.36)]`}
                        initial={{ opacity: 0, x: isReversed ? 34 : -34 }}
                        whileInView={{ opacity: 1, x: 0 }}
                        viewport={{ once: false, amount: 0.72 }}
                        transition={{ duration: 0.45, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
                      />
                    </div>
                  </div>
                </motion.article>
              );
            })}
          </div>
        </div>
      </section>

      {isBanPopupActive ? (
        <div className="fixed inset-0 z-[260] flex items-center justify-center bg-[rgba(2,4,10,0.88)] px-4 py-6 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-[#ff6b6b]/45 bg-[linear-gradient(160deg,rgba(30,8,16,0.98),rgba(15,10,24,0.98))] p-5 shadow-[0_0_48px_rgba(255,107,107,0.25)]">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#ffb9c9]">Account Restricted</p>
            <p className="mt-2 font-display text-2xl text-white">Login Temporarily Blocked</p>
            <button
              type="button"
              onClick={openSupportContact}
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
              Time remaining: {formatBanRemainingLabel(blockedUntil, blockedNowTs)}
            </p>
          </div>
        </div>
      ) : null}
    </main>
  );
}

