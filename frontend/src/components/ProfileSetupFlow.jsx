import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { City, Country, State } from "country-state-city";

const STEP_COUNT = 4;
const PROFILE_SETUP_DRAFT_KEY = "vibe_profile_setup_draft";

const HEIGHT_SELECT_OPTIONS = [
  "Under 5'0\"",
  ...Array.from({ length: 19 }, (_, index) => {
    const totalInches = 60 + index;
    const feet = Math.floor(totalInches / 12);
    const inches = totalInches % 12;
    return `${feet}'${inches}\"`;
  }),
  "Above 6'6\"",
];

const WEIGHT_SELECT_OPTIONS = [
  "Under 40 kg",
  ...Array.from({ length: 40 }, (_, index) => `${index + 41} kg`),
  "Above 80 kg",
];

const DETAIL_SELECT_OPTIONS = {
  height: HEIGHT_SELECT_OPTIONS,
  hair_color: ["Black", "Brown", "Blonde", "Red", "Salt and pepper", "Other"],
  weight: WEIGHT_SELECT_OPTIONS,
  smoke: ["Never", "Occasionally", "Regularly"],
  body_type: ["Slim", "Athletic", "Average", "Curvy", "Heavy"],
  drugs: ["Never", "Sometimes", "Prefer not to say"],
  marital_status: ["Single", "Divorced", "Widowed", "Separated"],
  drink: ["Never", "Socially", "Regularly"],
  children: ["No", "Yes", "Prefer not to say"],
  relation_type: ["Friendship", "Dating", "Long-term", "Marriage"],
  religion: ["Hindu", "Muslim", "Christian", "Sikh", "Buddhist", "Other", "Prefer not to say"],
  ethnicity: ["Asian", "Black", "Hispanic", "Middle Eastern", "White", "Mixed", "Other"],
};

const DEFAULT_FORM = {
  gender: "",
  looking_for: "",
  date_of_birth: "",
  country_code: "",
  state_code: "",
  city: "",
  latitude: null,
  longitude: null,
  interests: ["music"],
  height: "",
  hair_color: "",
  weight: "",
  smoke: "",
  body_type: "",
  drugs: "",
  marital_status: "",
  drink: "",
  children: "",
  relation_type: "",
  religion: "",
  ethnicity: "",
  self_description: "",
};

const calculateAge = (dob) => {
  const birthDate = new Date(dob);
  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  const monthDiff = today.getMonth() - birthDate.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
    age -= 1;
  }
  return age;
};

export default function ProfileSetupFlow({ registerUsername, loading, onBack, onComplete }) {
  const draftStorageKey = useMemo(
    () => `${PROFILE_SETUP_DRAFT_KEY}:${String(registerUsername || "guest").toLowerCase()}`,
    [registerUsername]
  );
  const initialDraft = useMemo(() => {
    if (typeof window === "undefined") return null;

    const raw = sessionStorage.getItem(draftStorageKey);
    if (!raw) return null;

    try {
      const parsed = JSON.parse(raw);
      const savedStep = Number.isInteger(parsed?.step) ? parsed.step : 0;
      const safeStep = Math.min(Math.max(savedStep, 0), STEP_COUNT - 1);
      const savedForm = parsed?.form && typeof parsed.form === "object" ? parsed.form : {};
      return {
        step: safeStep,
        form: { ...DEFAULT_FORM, ...savedForm },
      };
    } catch {
      return null;
    }
  }, [draftStorageKey]);

  const [step, setStep] = useState(initialDraft?.step ?? 0);
  const [error, setError] = useState("");
  const [form, setForm] = useState(initialDraft?.form ?? DEFAULT_FORM);

  useEffect(() => {
    if (typeof window === "undefined") return;
    sessionStorage.setItem(
      draftStorageKey,
      JSON.stringify({
        step,
        form,
      })
    );
  }, [step, form, draftStorageKey]);

  const progress = useMemo(() => ((step + 1) / STEP_COUNT) * 100, [step]);
  const countryOptions = useMemo(
    () =>
      Country.getAllCountries()
        .filter((country) => State.getStatesOfCountry(country.isoCode).length > 0)
        .sort((a, b) => a.name.localeCompare(b.name)),
    []
  );
  const stateOptions = useMemo(() => {
    if (!form.country_code) return [];
    return State.getStatesOfCountry(form.country_code).sort((a, b) => a.name.localeCompare(b.name));
  }, [form.country_code]);
  const cityOptions = useMemo(() => {
    if (!form.country_code || !form.state_code) return [];
    return City.getCitiesOfState(form.country_code, form.state_code).sort((a, b) => a.name.localeCompare(b.name));
  }, [form.country_code, form.state_code]);

  const validateStep = () => {
    if (step === 0) {
      if (!form.gender) return "Select your gender.";
      if (!form.looking_for) return "Select who you are looking for.";
    }

    if (step === 1) {
      if (!form.date_of_birth) return "Date of birth is required.";
      if (calculateAge(form.date_of_birth) < 18) {
        return "You must be at least 18 years old to use Hartsy.";
      }
    }

    if (step === 2) {
      if (!form.country_code) return "Select your country.";
      if (!form.state_code) return "Select your state.";
      if (!form.city.trim()) return "Select your city.";
    }

    return "";
  };

  const goNext = () => {
    const message = validateStep();
    if (message) {
      setError(message);
      return;
    }
    setError("");
    setStep((prev) => Math.min(prev + 1, STEP_COUNT - 1));
  };

  const submit = async () => {
    const message = validateStep();
    if (message) {
      setError(message);
      return;
    }
    setError("");

    const selectedCountry = countryOptions.find((country) => country.isoCode === form.country_code);
    const selectedState = stateOptions.find((state) => state.isoCode === form.state_code);
    const formattedCity = selectedCountry && selectedState
      ? `${form.city.trim()}, ${selectedState.name}, ${selectedCountry.name}`
      : form.city.trim();

    await onComplete({
      username: registerUsername,
      gender: form.gender,
      looking_for: form.looking_for,
      date_of_birth: form.date_of_birth,
      city: formattedCity,
      latitude: form.latitude,
      longitude: form.longitude,
      interests: form.interests,
      height: form.height,
      hair_color: form.hair_color,
      weight: form.weight,
      smoke: form.smoke,
      body_type: form.body_type,
      drugs: form.drugs,
      marital_status: form.marital_status,
      drink: form.drink,
      children: form.children,
      relation_type: form.relation_type,
      religion: form.religion,
      ethnicity: form.ethnicity,
      self_description: form.self_description,
    });
  };

  return (
    <div className="max-h-[86vh] max-w-xl overflow-y-auto rounded-2xl border border-white/10 bg-black/25 p-4 md:p-5">
      <div className="sticky top-0 z-20 -mx-4 mb-4 bg-black/80 px-4 pb-3 pt-1 backdrop-blur-sm md:-mx-5 md:px-5">
        <p className="font-accent text-xs uppercase tracking-[0.2em] text-white/60">Profile Setup</p>
        <h3 className="mt-1 font-display text-3xl text-white">Join Hartsy</h3>
        <p className="mt-1 text-sm text-white/70">Step {step + 1} of {STEP_COUNT}</p>
        <div className="mb-1 mt-3 h-2 overflow-hidden rounded-full bg-white/10">
          <motion.div
            className="h-full rounded-full bg-gradient-to-r from-neonBlue to-[#ff3d8b]"
            initial={false}
            animate={{ width: `${progress}%` }}
            transition={{ duration: 0.45, ease: "easeInOut" }}
          />
        </div>
      </div>

      {step === 0 && (
        <div className="space-y-4">
          <div>
            <p className="mb-2 text-xs uppercase tracking-[0.18em] text-white/65">I am a</p>
            <div className="grid grid-cols-3 gap-2">
              {["male", "female", "other"].map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => {
                    setError("");
                    setForm((prev) => ({ ...prev, gender: option }));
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
                    setForm((prev) => ({ ...prev, looking_for: option }));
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

      {step === 1 && (
        <label className="block">
          <span className="mb-1 block text-xs uppercase tracking-[0.18em] text-white/65">Date of Birth</span>
          <input
            type="date"
            value={form.date_of_birth}
            onChange={(event) => {
              setError("");
              setForm((prev) => ({ ...prev, date_of_birth: event.target.value }));
            }}
            className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-sm text-white outline-none"
          />
          <p className="mt-2 text-xs text-white/60">Age verification is mandatory. Only 18+ allowed.</p>
        </label>
      )}

      {step === 2 && (
        <div className="space-y-3">
          <div className="rounded-xl border border-white/10 bg-black/25 p-3 text-sm text-white/70">
            <p>Select your country.</p>
          </div>

          <label className="block">
            <span className="mb-1 block text-xs uppercase tracking-[0.18em] text-white/65">Country</span>
            <select
              value={form.country_code}
              onChange={(event) => {
                setError("");
                const nextCountry = event.target.value;
                setForm((prev) => ({
                  ...prev,
                  country_code: nextCountry,
                  state_code: "",
                  city: "",
                }));
              }}
              className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-sm text-white outline-none"
            >
              <option value="">Select country</option>
              {countryOptions.map((country) => (
                <option key={country.isoCode} value={country.isoCode}>
                  {country.name}
                </option>
              ))}
            </select>
          </label>

          {form.country_code && (
            <label className="block">
              <span className="mb-1 block text-xs uppercase tracking-[0.18em] text-white/65">State</span>
              <select
                value={form.state_code}
                disabled={stateOptions.length === 0}
                onChange={(event) => {
                  setError("");
                  const nextState = event.target.value;
                  setForm((prev) => ({
                    ...prev,
                    state_code: nextState,
                    city: "",
                  }));
                }}
                className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-sm text-white outline-none disabled:cursor-not-allowed disabled:opacity-55"
              >
                <option value="">Select state</option>
                {stateOptions.map((state) => (
                  <option key={state.isoCode} value={state.isoCode}>
                    {state.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          {form.state_code && (
            <label className="block">
              <span className="mb-1 block text-xs uppercase tracking-[0.18em] text-white/65">City</span>
              <select
                value={form.city}
                disabled={cityOptions.length === 0}
                onChange={(event) => {
                  setError("");
                  setForm((prev) => ({ ...prev, city: event.target.value }));
                }}
                className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-sm text-white outline-none disabled:cursor-not-allowed disabled:opacity-55"
              >
                <option value="">Select city</option>
                {cityOptions.map((city) => {
                  const key = `${city.name}-${city.stateCode}-${city.countryCode}`;
                  return (
                    <option key={key} value={city.name}>
                      {city.name}
                    </option>
                  );
                })}
              </select>
            </label>
          )}
        </div>
      )}

      {step === 3 && (
        <div>
          <p className="mb-2 text-xs uppercase tracking-[0.18em] text-white/65">Second Step</p>
          <p className="mb-3 text-xs text-white/55">
            You may skip this and add more details later.
          </p>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {[
              ["Height", "height"],
              ["Hair color", "hair_color"],
              ["Weight", "weight"],
              ["Smoke", "smoke"],
              ["Body type", "body_type"],
              ["Drugs", "drugs"],
              ["Marital status", "marital_status"],
              ["Drink", "drink"],
              ["Children", "children"],
              ["Relations type", "relation_type"],
              ["Religion", "religion"],
              ["Ethnicity", "ethnicity"],
            ].map(([label, key]) => (
              <label key={key} className="block">
                <span className="mb-1 block text-xs text-white/75">{label}</span>
                <select
                  value={form[key]}
                  onChange={(event) => {
                    setError("");
                    setForm((prev) => ({ ...prev, [key]: event.target.value }));
                  }}
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-sm text-white outline-none"
                >
                  <option value="">Make your choice</option>
                  {DETAIL_SELECT_OPTIONS[key].map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>

          <label className="mt-3 block">
            <span className="mb-1 block text-xs text-white/75">Self description</span>
            <p className="mb-2 text-xs leading-relaxed text-white/55">
              Share a short intro that feels real and personal. Mention your lifestyle, values, and what kind of connection
              you are looking for. Avoid negative stories from past relationships and try not to use only generic adjectives.
              A better approach is to give simple examples from your daily life so people can understand your personality.
            </p>
            <textarea
              rows={4}
              maxLength={260}
              value={form.self_description}
              onChange={(event) => {
                setError("");
                setForm((prev) => ({ ...prev, self_description: event.target.value }));
              }}
              placeholder="Write something about yourself"
              className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-sm text-white outline-none"
            />
            <p className="mt-2 text-xs text-white/70">
              <span className="font-semibold text-neonRed">Notice:</span> Do not copy bio text from other users. If duplicate
              content is detected, your profile may be restricted or removed from the platform.
            </p>
          </label>
        </div>
      )}

      {error && (
        <p className="mt-4 rounded-lg border border-neonRed/40 bg-neonRed/10 px-3 py-2 text-sm text-neonRed">{error}</p>
      )}

      <div className="mt-5 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={step === 0 ? onBack : () => setStep((prev) => prev - 1)}
          className="rounded-xl border border-white/20 px-4 py-2 text-sm text-white/80 transition hover:text-white"
        >
          {step === 0 ? "Back" : "Previous"}
        </button>

        {step < STEP_COUNT - 1 ? (
          <button
            type="button"
            onClick={goNext}
            className="font-accent rounded-xl border px-4 py-2 text-sm font-semibold"
            style={{
              borderColor: "color-mix(in srgb, var(--vibe-primary) 65%, transparent)",
              background: "color-mix(in srgb, var(--vibe-primary) 18%, transparent)",
              color: "var(--vibe-primary)",
            }}
          >
            Next Step
          </button>
        ) : (
          <button
            type="button"
            onClick={submit}
            disabled={loading}
            className="font-accent rounded-xl border px-4 py-2 text-sm font-semibold disabled:opacity-60"
            style={{
              borderColor: "color-mix(in srgb, var(--vibe-primary) 65%, transparent)",
              background: "color-mix(in srgb, var(--vibe-primary) 18%, transparent)",
              color: "var(--vibe-primary)",
            }}
          >
            {loading ? "Saving profile..." : "Complete Setup"}
          </button>
        )}
      </div>

    </div>
  );
}
