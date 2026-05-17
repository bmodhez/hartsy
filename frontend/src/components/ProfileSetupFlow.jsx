import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { City, Country, State } from "country-state-city";
import Cropper from "react-easy-crop";
import "react-easy-crop/react-easy-crop.css";

const STEP_COUNT = 4;
const PROFILE_SETUP_DRAFT_KEY = "vibe_profile_setup_draft";
const MAX_PHOTO_UPLOAD_BYTES = 1 * 1024 * 1024;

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

const REQUIRED_DETAIL_FIELDS = [
  "height",
  "hair_color",
  "weight",
  "smoke",
  "body_type",
  "drugs",
  "marital_status",
  "drink",
  "children",
  "relation_type",
  "religion",
  "ethnicity",
];

const INTEREST_OPTIONS = [
  "Music",
  "Travel",
  "Fitness",
  "Food",
  "Movies",
  "Books",
  "Gaming",
  "Art",
  "Photography",
  "Nature",
  "Business",
  "Spirituality",
];
const DEFAULT_INTEREST_OPTIONS = new Set(["music", "movies", "coding", "travel", "fitness", "books"]);
const MAX_PRIMARY_INTEREST_SELECTION = 3;
const MAX_CUSTOM_INTEREST_SELECTION = 2;
const MAX_INTEREST_SELECTION = 5;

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

const parseCoordinate = (value) => {
  const numeric = Number.parseFloat(String(value ?? ""));
  return Number.isFinite(numeric) ? numeric : null;
};

const formatFieldLabel = (fieldKey) =>
  String(fieldKey || "")
    .split("_")
    .filter(Boolean)
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(" ");

const getCookieValue = (name) => {
  if (typeof document === "undefined") return "";
  const cookie = document.cookie
    .split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith(`${name}=`));
  if (!cookie) return "";
  return decodeURIComponent(cookie.slice(name.length + 1));
};

const createImage = (url) =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = (error) => reject(error);
    image.src = url;
  });

const createImageFromBlob = (blob) =>
  new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(image);
    };
    image.onerror = (error) => {
      URL.revokeObjectURL(objectUrl);
      reject(error);
    };
    image.src = objectUrl;
  });

const getCroppedFile = async (imageUrl, pixelCrop, originalFileName) => {
  const image = await createImage(imageUrl);
  const canvas = document.createElement("canvas");
  canvas.width = pixelCrop.width;
  canvas.height = pixelCrop.height;
  const context = canvas.getContext("2d");

  if (!context) {
    throw new Error("Unable to crop image right now.");
  }

  context.drawImage(
    image,
    pixelCrop.x,
    pixelCrop.y,
    pixelCrop.width,
    pixelCrop.height,
    0,
    0,
    pixelCrop.width,
    pixelCrop.height
  );

  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((outputBlob) => {
      if (!outputBlob) {
        reject(new Error("Unable to crop image right now."));
        return;
      }
      resolve(outputBlob);
    }, "image/jpeg", 0.92);
  });

  const name = String(originalFileName || "profile-photo.jpg").replace(/\.[^/.]+$/, "") || "profile-photo";
  return new File([blob], `${name}-cropped.jpg`, { type: "image/jpeg" });
};

const compressImageFile = async (file, { maxBytes, maxDimension = 1024 } = {}) => {
  if (!file || !maxBytes) return file;

  const image = await createImageFromBlob(file);
  let width = image.naturalWidth || image.width;
  let height = image.naturalHeight || image.height;
  const scale = Math.min(1, maxDimension / Math.max(width, height));
  width = Math.max(1, Math.round(width * scale));
  height = Math.max(1, Math.round(height * scale));

  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("Unable to process image right now.");
  }

  let quality = 0.82;
  let attempts = 0;
  let outputBlob = null;

  while (attempts < 10) {
    canvas.width = width;
    canvas.height = height;
    context.clearRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);

    outputBlob = await new Promise((resolve) =>
      canvas.toBlob((blob) => resolve(blob), "image/jpeg", quality)
    );

    if (outputBlob && outputBlob.size <= maxBytes) {
      break;
    }

    if (quality > 0.4) {
      quality -= 0.12;
    } else {
      width = Math.max(240, Math.round(width * 0.85));
      height = Math.max(240, Math.round(height * 0.85));
    }
    attempts += 1;
  }

  if (!outputBlob || outputBlob.size > maxBytes) {
    throw new Error("Image too large. Please choose a smaller photo.");
  }

  const baseName = String(file.name || "profile-photo.jpg").replace(/\.[^/.]+$/, "") || "profile-photo";
  return new File([outputBlob], `${baseName}-compressed.jpg`, { type: "image/jpeg" });
};

export default function ProfileSetupFlow({
  registerUsername,
  initialPrefill = null,
  loading,
  onComplete,
  apiBase,
  initialHasPhoto = false,
  onPhotoUploaded,
}) {
  const draftStorageKey = useMemo(
    () => `${PROFILE_SETUP_DRAFT_KEY}:${String(registerUsername || "guest").toLowerCase()}`,
    [registerUsername]
  );
  const initialDraft = useMemo(() => {
    const prefillForm = initialPrefill && typeof initialPrefill === "object" ? initialPrefill : {};

    if (typeof window === "undefined") return null;

    const raw = sessionStorage.getItem(draftStorageKey);
    if (!raw) return null;

    try {
      const parsed = JSON.parse(raw);
      const savedStep = Number.isInteger(parsed?.step) ? parsed.step : 0;
      const safeStep = Math.min(Math.max(savedStep, 0), STEP_COUNT - 1);
      const savedForm = parsed?.form && typeof parsed.form === "object" ? parsed.form : {};
      const mergedForm = { ...DEFAULT_FORM, ...prefillForm, ...savedForm };
      return {
        step: safeStep,
        form: mergedForm,
      };
    } catch {
      return {
        step: 0,
        form: { ...DEFAULT_FORM, ...prefillForm },
      };
    }
  }, [draftStorageKey, initialPrefill]);

  const [step, setStep] = useState(initialDraft?.step ?? 0);
  const [direction, setDirection] = useState(1);
  const [error, setError] = useState("");
  const [form, setForm] = useState(initialDraft?.form ?? DEFAULT_FORM);
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState("");
  const [croppedPhotoFile, setCroppedPhotoFile] = useState(null);
  const [croppedPreviewUrl, setCroppedPreviewUrl] = useState("");
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState(null);
  const [cropLoading, setCropLoading] = useState(false);
  const [photoUploadLoading, setPhotoUploadLoading] = useState(false);
  const [hasUploadedPhoto, setHasUploadedPhoto] = useState(Boolean(initialHasPhoto));
  const [slotOnePreviewUrl, setSlotOnePreviewUrl] = useState("");
  const [slotTwoPreviewUrl, setSlotTwoPreviewUrl] = useState("");
  const [slotOneFile, setSlotOneFile] = useState(null);
  const [slotTwoFile, setSlotTwoFile] = useState(null);
  const uploadedFileSignaturesRef = useRef(new Set());
  const photoInputRef = useRef(null);
  const slotOnePreviewRef = useRef("");
  const slotTwoPreviewRef = useRef("");

  useEffect(() => {
    setHasUploadedPhoto(Boolean(initialHasPhoto));
  }, [initialHasPhoto]);

  useEffect(() => {
    return () => {
      if (photoPreviewUrl) {
        URL.revokeObjectURL(photoPreviewUrl);
      }
    };
  }, [photoPreviewUrl]);

  useEffect(() => {
    return () => {
      if (croppedPreviewUrl && croppedPreviewUrl !== slotOnePreviewUrl && croppedPreviewUrl !== slotTwoPreviewUrl) {
        URL.revokeObjectURL(croppedPreviewUrl);
      }
    };
  }, [croppedPreviewUrl]);

  useEffect(() => {
    slotOnePreviewRef.current = slotOnePreviewUrl;
  }, [slotOnePreviewUrl]);

  useEffect(() => {
    slotTwoPreviewRef.current = slotTwoPreviewUrl;
  }, [slotTwoPreviewUrl]);

  useEffect(() => {
    return () => {
      if (slotOnePreviewRef.current) {
        URL.revokeObjectURL(slotOnePreviewRef.current);
      }
      if (slotTwoPreviewRef.current && slotTwoPreviewRef.current !== slotOnePreviewRef.current) {
        URL.revokeObjectURL(slotTwoPreviewRef.current);
      }
    };
  }, []);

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
      if (!form.date_of_birth) return "Date of birth is required.";
      if (calculateAge(form.date_of_birth) < 18) {
        return "You must be at least 18 years old to use Hartsy.";
      }
    }

    if (step === 1) {
      if (!form.country_code) return "Select your country.";
      if (!form.state_code) return "Select your state.";
      if (!form.city.trim()) return "Select your city.";
    }

    if (step === 3) {
      const missingField = REQUIRED_DETAIL_FIELDS.find((fieldKey) => !String(form[fieldKey] || "").trim());
      if (missingField) {
        return `Please select ${formatFieldLabel(missingField)}.`;
      }
    }

    return "";
  };

  const isFinalStepComplete = REQUIRED_DETAIL_FIELDS.every((fieldKey) => String(form[fieldKey] || "").trim());

  const isSameSelectedFile = (firstFile, secondFile) => {
    if (!firstFile || !secondFile) return false;
    return (
      firstFile.name === secondFile.name &&
      firstFile.size === secondFile.size &&
      firstFile.lastModified === secondFile.lastModified &&
      firstFile.type === secondFile.type
    );
  };

  const getFileSignature = (file) => {
    if (!file) return "";
    return [file.name, file.size, file.lastModified, file.type].join("|");
  };

  const uploadPhoto = async (fileOverride = null, options = {}) => {
    const { shouldMarkPrimaryUploaded = true } = options;
    const normalizedOverride =
      fileOverride && typeof fileOverride === "object" && "target" in fileOverride ? null : fileOverride;
    const uploadFile = normalizedOverride || croppedPhotoFile || photoFile;
    const uploadSignature = getFileSignature(uploadFile);

    if (!uploadFile) {
      setError("Please choose a profile image first.");
      return false;
    }

    let compressedUploadFile = uploadFile;
    try {
      compressedUploadFile = await compressImageFile(uploadFile, { maxBytes: MAX_PHOTO_UPLOAD_BYTES });
    } catch (error) {
      setError(error?.message || "Unable to process image right now.");
      return false;
    }

    if (!apiBase) {
      setError("Photo upload endpoint is unavailable right now.");
      return false;
    }

    const uploadPayload = new FormData();
    uploadPayload.append("photo", compressedUploadFile);

    try {
      setPhotoUploadLoading(true);

      await fetch(`${apiBase}/accounts/csrf/`, {
        method: "GET",
        credentials: "include",
      });

      const csrfToken = getCookieValue("csrftoken");
      const response = await fetch(`${apiBase}/accounts/me/photos/upload/`, {
        method: "POST",
        credentials: "include",
        headers: {
          ...(csrfToken ? { "X-CSRFToken": csrfToken } : {}),
        },
        body: uploadPayload,
      });
      const responseText = await response.text().catch(() => "");
      let data = {};
      if (responseText) {
        try {
          data = JSON.parse(responseText);
        } catch {
          data = { detail: responseText };
        }
      }
      if (!response.ok) {
        let detail = String(data?.detail || responseText || "Unable to upload photo right now.");
        if (response.status === 403 && /csrf/i.test(detail)) {
          detail = "Session expired. Please refresh and try again.";
        }
        setError(detail);
        return false;
      }

      setPhotoFile(null);
      setCroppedPhotoFile(null);
      setError("");
      setSlotOneFile((prev) => (isSameSelectedFile(prev, uploadFile) ? null : prev));
      setSlotTwoFile((prev) => (isSameSelectedFile(prev, uploadFile) ? null : prev));
      if (uploadSignature) {
        uploadedFileSignaturesRef.current.add(uploadSignature);
      }

      if (shouldMarkPrimaryUploaded) {
        setHasUploadedPhoto(true);
      }

      if (shouldMarkPrimaryUploaded && typeof onPhotoUploaded === "function") {
        onPhotoUploaded(true);
      }
      return true;
    } catch {
      setError("Unable to upload photo right now.");
      return false;
    } finally {
      setPhotoUploadLoading(false);
    }
  };

  const handleCropComplete = useCallback((_, croppedPixels) => {
    setCroppedAreaPixels(croppedPixels);
  }, []);

  const applyCrop = async () => {
    if (!photoPreviewUrl || !croppedAreaPixels || !photoFile) {
      setError("Please choose an image and adjust crop first.");
      return;
    }

    try {
      setCropLoading(true);
      const nextCroppedFile = await getCroppedFile(photoPreviewUrl, croppedAreaPixels, photoFile.name);
      const nextPreview = URL.createObjectURL(nextCroppedFile);

      if (croppedPreviewUrl) {
        URL.revokeObjectURL(croppedPreviewUrl);
      }

      setCroppedPhotoFile(nextCroppedFile);
      setCroppedPreviewUrl(nextPreview);

      const shouldFillSecondSlot = Boolean(slotOnePreviewUrl || hasUploadedPhoto);
      if (shouldFillSecondSlot) {
        if (slotTwoPreviewUrl) {
          URL.revokeObjectURL(slotTwoPreviewUrl);
        }
        setSlotTwoPreviewUrl(nextPreview);
        setSlotTwoFile(nextCroppedFile);
      } else {
        if (slotOnePreviewUrl) {
          URL.revokeObjectURL(slotOnePreviewUrl);
        }
        setSlotOnePreviewUrl(nextPreview);
        setSlotOneFile(nextCroppedFile);
      }

      setPhotoFile(null);
      setPhotoPreviewUrl("");
      if (photoInputRef.current) {
        photoInputRef.current.value = "";
      }
      setError("");
    } catch {
      setError("Unable to crop image right now.");
    } finally {
      setCropLoading(false);
    }
  };

  const goNext = async () => {
    if (step === 2 && photoUploadLoading) {
      setError("Photo upload is still in progress. Please wait a moment.");
      return;
    }

    if (step === 2 && cropLoading) {
      setError("Crop is still being applied. Please wait a moment.");
      return;
    }

    const message = validateStep();
    if (message) {
      setError(message);
      return;
    }

    const hasAtLeastOneSlotImage = Boolean(slotOnePreviewUrl || hasUploadedPhoto || slotOneFile || croppedPhotoFile || photoFile);

    if (step === 2 && !hasAtLeastOneSlotImage) {
      setError("Profile image is compulsory. Please choose and upload one image.");
      return;
    }

    if (step === 2) {
      const slotOneCandidateFile = slotOneFile || (!hasUploadedPhoto ? (croppedPhotoFile || photoFile) : null);

      if (!hasUploadedPhoto && !slotOneCandidateFile) {
        setError("Profile image is compulsory. Please choose and upload one image.");
        return;
      }

      const slotOneSignature = getFileSignature(slotOneCandidateFile);
      if (slotOneCandidateFile && !uploadedFileSignaturesRef.current.has(slotOneSignature)) {
        const uploadedSlotOne = await uploadPhoto(slotOneCandidateFile, {
          shouldMarkPrimaryUploaded: !hasUploadedPhoto,
        });
        if (!uploadedSlotOne) {
          return;
        }
      }

      const slotTwoCandidateFile = slotTwoFile;
      const slotTwoSignature = getFileSignature(slotTwoCandidateFile);
      if (
        slotTwoCandidateFile &&
        !isSameSelectedFile(slotTwoCandidateFile, slotOneCandidateFile) &&
        !uploadedFileSignaturesRef.current.has(slotTwoSignature)
      ) {
        const uploadedSlotTwo = await uploadPhoto(slotTwoCandidateFile, { shouldMarkPrimaryUploaded: false });
        if (!uploadedSlotTwo) {
          return;
        }
      }
    }

    setError("");
    setDirection(1);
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
    const selectedCity = cityOptions.find((city) => city.name === form.city.trim());
    const formattedCity = selectedCountry && selectedState
      ? `${form.city.trim()}, ${selectedState.name}, ${selectedCountry.name}`
      : form.city.trim();
    const resolvedLatitude = form.latitude ?? parseCoordinate(selectedCity?.latitude);
    const resolvedLongitude = form.longitude ?? parseCoordinate(selectedCity?.longitude);

    await onComplete({
      username: registerUsername,
      gender: form.gender,
      looking_for: form.looking_for,
      date_of_birth: form.date_of_birth,
      city: formattedCity,
      latitude: resolvedLatitude,
      longitude: resolvedLongitude,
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

  const selectedInterests = Array.isArray(form.interests) ? form.interests : [];
  const uploadedPhotoCount =
    Number(Boolean(slotOnePreviewUrl || hasUploadedPhoto)) + Number(Boolean(slotTwoPreviewUrl));
  const isStepTwoBusy = step === 2 && (photoUploadLoading || cropLoading);

  const handleRemoveSlotImage = (slotNumber) => {
    if (slotNumber === 1) {
      if (slotOnePreviewUrl) {
        if (slotTwoPreviewUrl) {
          if (slotOnePreviewUrl !== slotTwoPreviewUrl && slotOnePreviewUrl !== croppedPreviewUrl) {
            URL.revokeObjectURL(slotOnePreviewUrl);
          }
          setSlotOnePreviewUrl(slotTwoPreviewUrl);
          setSlotTwoPreviewUrl("");
          setSlotOneFile(slotTwoFile);
          setSlotTwoFile(null);

          if (croppedPreviewUrl === slotOnePreviewUrl) {
            setCroppedPreviewUrl(slotTwoPreviewUrl);
          }
        } else {
          if (slotOnePreviewUrl !== croppedPreviewUrl) {
            URL.revokeObjectURL(slotOnePreviewUrl);
          }
          setSlotOnePreviewUrl("");
          setSlotOneFile(null);

          if (croppedPreviewUrl === slotOnePreviewUrl) {
            setCroppedPreviewUrl("");
            setCroppedPhotoFile(null);
          }
        }
      } else if (hasUploadedPhoto) {
        setHasUploadedPhoto(false);
      }

      return;
    }

    if (!slotTwoPreviewUrl) return;

    if (slotTwoPreviewUrl !== slotOnePreviewUrl && slotTwoPreviewUrl !== croppedPreviewUrl) {
      URL.revokeObjectURL(slotTwoPreviewUrl);
    }
    if (croppedPreviewUrl === slotTwoPreviewUrl) {
      setCroppedPreviewUrl("");
      setCroppedPhotoFile(null);
    }
    setSlotTwoPreviewUrl("");
    setSlotTwoFile(null);
  };

  const toggleInterest = (interest) => {
    setForm((prev) => {
      const current = Array.isArray(prev.interests) ? prev.interests : [];
      const exists = current.includes(interest);

      const nextInterests = exists ? current.filter((item) => item !== interest) : [...current, interest];
      const primaryCount = nextInterests.filter((item) => DEFAULT_INTEREST_OPTIONS.has(item)).length;
      const customCount = nextInterests.filter((item) => !DEFAULT_INTEREST_OPTIONS.has(item)).length;

      if (primaryCount > MAX_PRIMARY_INTEREST_SELECTION) {
        setError(`Only ${MAX_PRIMARY_INTEREST_SELECTION} interests are allowed from the top section.`);
        return prev;
      }

      if (customCount > MAX_CUSTOM_INTEREST_SELECTION) {
        setError(`Only ${MAX_CUSTOM_INTEREST_SELECTION} custom interests are allowed.`);
        return prev;
      }

      if (!exists && current.length >= MAX_INTEREST_SELECTION) {
        setError(`You can select up to ${MAX_INTEREST_SELECTION} interests only.`);
        return prev;
      }

      setError("");
      return {
        ...prev,
        interests: nextInterests,
      };
    });
  };

  const stepMeta = [
    {
      title: "Age Verification",
      description: "We only allow members who are 18 or older.",
    },
    {
      title: "Your Location",
      description: "City helps us show better nearby matches.",
    },
    {
      title: "Profile Image",
      description: "Minimum 1 picture is required",
    },
    {
      title: "Profile Details",
      description: "Complete all required details to finish your profile setup.",
    },
  ][step];

  const stepVariants = {
    enter: (moveDir) => ({ opacity: 0, x: moveDir > 0 ? 28 : -28, scale: 0.985 }),
    center: { opacity: 1, x: 0, scale: 1 },
    exit: (moveDir) => ({ opacity: 0, x: moveDir > 0 ? -22 : 22, scale: 0.985 }),
  };

  return (
    <div className="max-h-[86vh] max-w-xl overflow-y-auto rounded-2xl border border-white/16 bg-[linear-gradient(160deg,rgba(9,14,26,0.96),rgba(15,10,28,0.94))] p-4 shadow-[0_16px_48px_rgba(0,0,0,0.45)] backdrop-blur-sm md:p-5">
      <div className="sticky top-0 z-20 -mx-4 mb-4 bg-[rgba(8,12,24,0.92)] px-4 pb-3 pt-1 backdrop-blur-sm md:-mx-5 md:px-5">
        <p className="font-accent text-xs uppercase tracking-[0.2em] text-white/60">Profile Setup</p>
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

      <div className="mb-3 rounded-xl border border-white/10 bg-black/25 px-3 py-2.5">
        <p className="text-xs uppercase tracking-[0.18em] text-white/65">{stepMeta.title}</p>
        <p className="mt-1 text-xs text-white/65">{stepMeta.description}</p>
      </div>

      <AnimatePresence mode="wait" initial={false} custom={direction}>
        <motion.div
          key={step}
          custom={direction}
          variants={stepVariants}
          initial="enter"
          animate="center"
          exit="exit"
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
        >
          {step === 0 && (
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

          {step === 1 && (
            <div className="space-y-3">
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
                      latitude: null,
                      longitude: null,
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
                        latitude: null,
                        longitude: null,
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
                      const selectedCityName = event.target.value;
                      const selectedCity = cityOptions.find((city) => city.name === selectedCityName);
                      setForm((prev) => ({
                        ...prev,
                        city: selectedCityName,
                        latitude: parseCoordinate(selectedCity?.latitude),
                        longitude: parseCoordinate(selectedCity?.longitude),
                      }));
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

          {step === 2 && (
            <div className="space-y-3">
              <div className="rounded-xl border border-white/14 bg-black/25 p-3">
                <div>
                  <div>
                    <p className="text-sm font-semibold uppercase tracking-[0.12em] text-white/82">Upload your photos</p>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-dashed border-white/28 bg-black/35 p-2">
                    <div className="relative mx-auto flex h-24 w-24 items-center justify-center overflow-hidden rounded-lg border border-white/18 bg-[#070d1c] sm:h-28 sm:w-28">
                      <AnimatePresence mode="popLayout" initial={false}>
                        {slotOnePreviewUrl ? (
                          <motion.img
                            key={slotOnePreviewUrl}
                            src={slotOnePreviewUrl}
                            alt="Selected photo slot 1"
                            className="h-full w-full object-cover"
                            initial={{ opacity: 0, x: 24, scale: 0.98 }}
                            animate={{ opacity: 1, x: 0, scale: 1 }}
                            exit={{ opacity: 0, x: -24, scale: 0.96 }}
                            transition={{ duration: 0.24, ease: "easeOut" }}
                          />
                        ) : hasUploadedPhoto ? (
                          <motion.span
                            key="slot-one-uploaded"
                            className="text-xs font-semibold text-emerald-200"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                          >
                            Uploaded
                          </motion.span>
                        ) : (
                          <motion.span
                            key="slot-one-empty"
                            className="text-3xl text-white/45"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                          >
                            +
                          </motion.span>
                        )}
                      </AnimatePresence>

                      {(slotOnePreviewUrl || hasUploadedPhoto) && (
                        <motion.button
                          type="button"
                          onClick={() => handleRemoveSlotImage(1)}
                          whileTap={{ scale: 0.92 }}
                          className="absolute right-1.5 top-1.5 h-5 w-5 rounded-full border border-[#ff6b8a]/70 bg-[#3a0a17]/85 text-[12px] font-bold text-[#ff8fa7] transition hover:border-[#ff8fa7] hover:bg-[#4a0d1d] hover:text-[#ffd0da]"
                          aria-label="Remove slot 1 image"
                        >
                          x
                        </motion.button>
                      )}
                    </div>
                    <p className="mt-1 text-center text-[11px] font-semibold text-emerald-200">Required: Slot 1</p>
                  </div>

                  <div className="rounded-xl border border-dashed border-white/18 bg-black/25 p-2 opacity-80">
                    <div className="relative mx-auto flex h-24 w-24 items-center justify-center overflow-hidden rounded-lg border border-white/12 bg-[#070d1c] sm:h-28 sm:w-28">
                      <AnimatePresence mode="popLayout" initial={false}>
                        {slotTwoPreviewUrl ? (
                          <motion.img
                            key={slotTwoPreviewUrl}
                            src={slotTwoPreviewUrl}
                            alt="Selected photo slot 2"
                            className="h-full w-full object-cover"
                            initial={{ opacity: 0, x: 20, scale: 0.98 }}
                            animate={{ opacity: 1, x: 0, scale: 1 }}
                            exit={{ opacity: 0, x: -20, scale: 0.96 }}
                            transition={{ duration: 0.24, ease: "easeOut" }}
                          />
                        ) : (
                          <motion.span
                            key="slot-two-empty"
                            className="text-3xl text-white/30"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                          >
                            +
                          </motion.span>
                        )}
                      </AnimatePresence>

                      {slotTwoPreviewUrl && (
                        <motion.button
                          type="button"
                          onClick={() => handleRemoveSlotImage(2)}
                          whileTap={{ scale: 0.92 }}
                          className="absolute right-1.5 top-1.5 h-5 w-5 rounded-full border border-[#ff6b8a]/70 bg-[#3a0a17]/85 text-[12px] font-bold text-[#ff8fa7] transition hover:border-[#ff8fa7] hover:bg-[#4a0d1d] hover:text-[#ffd0da]"
                          aria-label="Remove slot 2 image"
                        >
                          x
                        </motion.button>
                      )}
                    </div>
                    <p className="mt-1 text-center text-[11px] text-white/55">Slot 2 (Optional)</p>
                  </div>
                </div>
              </div>

              <label className="block">
                <span className="mb-1 block text-xs text-white/75">Add image</span>
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(event) => {
                    const nextFile = event.target.files?.[0] || null;
                    if (!nextFile) {
                      setPhotoFile(null);
                      setPhotoPreviewUrl("");
                      setCroppedPhotoFile(null);
                      setCroppedPreviewUrl("");
                      return;
                    }

                    if (!String(nextFile.type || "").toLowerCase().startsWith("image/")) {
                      setError("Only image files are allowed.");
                      return;
                    }

                    const nextPreview = URL.createObjectURL(nextFile);
                    if (photoPreviewUrl) {
                      URL.revokeObjectURL(photoPreviewUrl);
                    }
                    if (croppedPreviewUrl && croppedPreviewUrl !== slotOnePreviewUrl && croppedPreviewUrl !== slotTwoPreviewUrl) {
                      URL.revokeObjectURL(croppedPreviewUrl);
                    }

                    setError("");
                    setPhotoFile(nextFile);
                    setPhotoPreviewUrl(nextPreview);
                    setCroppedPhotoFile(null);
                    setCroppedPreviewUrl("");
                    setCrop({ x: 0, y: 0 });
                    setZoom(1);
                    setHasUploadedPhoto(false);
                  }}
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-sm text-white file:mr-3 file:rounded-lg file:border-0 file:bg-neonBlue/25 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-neonBlue"
                />
              </label>

              {photoPreviewUrl && (
                <div className="space-y-3 rounded-xl border border-white/12 bg-black/25 p-3">
                  <p className="text-xs text-white/70">Crop your image</p>

                  <div className="relative h-56 overflow-hidden rounded-lg border border-white/15 bg-black/40">
                    <Cropper
                      image={photoPreviewUrl}
                      crop={crop}
                      zoom={zoom}
                      aspect={1}
                      onCropChange={setCrop}
                      onZoomChange={setZoom}
                      onCropComplete={handleCropComplete}
                      objectFit="contain"
                      showGrid={false}
                    />
                  </div>

                  <label className="block">
                    <span className="mb-1 block text-[11px] text-white/65">Zoom</span>
                    <input
                      type="range"
                      min={1}
                      max={3}
                      step={0.05}
                      value={zoom}
                      onChange={(event) => setZoom(Number(event.target.value))}
                      className="w-full"
                    />
                  </label>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={applyCrop}
                      disabled={cropLoading || !photoFile}
                      className="rounded-lg border border-white/20 px-3 py-1.5 text-xs text-white/85 transition hover:border-white/35 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {cropLoading ? "Applying..." : "Apply Crop"}
                    </button>

                    {croppedPhotoFile && (
                      <span className="rounded-full border border-neonBlue/40 bg-neonBlue/18 px-2.5 py-1 text-[11px] font-medium text-neonBlue">
                        Crop applied
                      </span>
                    )}
                  </div>
                </div>
              )}

              {croppedPreviewUrl && (
                <div className="rounded-xl border border-white/12 bg-black/25 p-3">
                  <p className="mb-2 text-xs text-white/70">Cropped preview</p>
                  <img loading="lazy" decoding="async"
                    src={croppedPreviewUrl}
                    alt="Cropped profile preview"
                    className="h-28 w-28 rounded-lg border border-white/20 object-cover"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => uploadPhoto()}
                  disabled={photoUploadLoading || (!photoFile && !croppedPhotoFile)}
                  className="rounded-lg border border-white/20 px-3 py-1.5 text-xs text-white/85 transition hover:border-white/35 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {photoUploadLoading ? "Uploading..." : "Upload Image"}
                </button>

                {hasUploadedPhoto && (
                  <span className="rounded-full border border-emerald-300/35 bg-emerald-400/15 px-2.5 py-1 text-[11px] font-medium text-emerald-200">
                    Image uploaded
                  </span>
                )}
              </div>
            </div>
          )}

          {step === 3 && (
            <div>
              <div className="rounded-xl border border-white/10 bg-black/20 p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="block text-xs text-white/75">Your interests</span>
                  <span className="text-[11px] font-medium text-white/60">
                    {selectedInterests.length}/{MAX_INTEREST_SELECTION}
                  </span>
                </div>
                <p className="mb-2 text-[11px] text-white/55">
                  Max {MAX_PRIMARY_INTEREST_SELECTION} from top section, max {MAX_CUSTOM_INTEREST_SELECTION} custom, total {MAX_INTEREST_SELECTION}.
                </p>
                <div className="flex flex-wrap gap-2">
                  {INTEREST_OPTIONS.map((interest) => {
                    const active = selectedInterests.includes(interest.toLowerCase());
                    const blocked = !active && selectedInterests.length >= MAX_INTEREST_SELECTION;
                    return (
                      <button
                        key={interest}
                        type="button"
                        disabled={blocked}
                        onClick={() => toggleInterest(interest.toLowerCase())}
                        className={`rounded-full border px-3 py-1 text-xs transition ${
                          active
                            ? "border-neonBlue/70 bg-neonBlue/20 text-neonBlue"
                            : blocked
                            ? "cursor-not-allowed border-white/10 bg-black/20 text-white/35"
                            : "border-white/20 bg-black/35 text-white/75 hover:border-white/35 hover:text-white"
                        }`}
                      >
                        {interest}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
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
                  maxLength={250}
                  value={form.self_description}
                  onChange={(event) => {
                    setError("");
                    setForm((prev) => ({ ...prev, self_description: event.target.value.slice(0, 250) }));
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
        </motion.div>
      </AnimatePresence>

      {error && (
        <p className="mt-4 rounded-lg border border-neonRed/40 bg-neonRed/10 px-3 py-2 text-sm text-neonRed">{error}</p>
      )}

      <div className="mt-5 flex flex-col-reverse items-stretch justify-end gap-3 sm:flex-row sm:items-center">
        {step === STEP_COUNT - 1 && !isFinalStepComplete && (
          <p className="mr-auto text-xs text-white/60">Select all profile detail options to complete setup.</p>
        )}
        {step < STEP_COUNT - 1 ? (
          <button
            type="button"
            onClick={goNext}
            disabled={isStepTwoBusy}
            className="font-accent w-full rounded-xl border px-4 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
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
            disabled={loading || !isFinalStepComplete}
            className="font-accent w-full rounded-xl border px-4 py-2 text-sm font-semibold disabled:opacity-60 sm:w-auto"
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

