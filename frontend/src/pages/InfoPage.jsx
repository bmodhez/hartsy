import { useEffect, useMemo, useRef, useState } from "react";
import { City, Country, State } from "country-state-city";
import { AnimatePresence, motion } from "framer-motion";
import { Camera } from "@mediapipe/camera_utils";
import { FaceMesh } from "@mediapipe/face_mesh";
import premiumQrMonthly from "../assets/129.jpg";
import premiumQrAnnual from "../assets/899.jpg";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api";
const API_ORIGIN = API_BASE.replace(/\/api\/?$/, "");
const INTEREST_OPTIONS = ["music", "movies", "coding", "travel", "fitness", "books"];
const CROP_PREVIEW_SIZE = 320;
const CROP_OUTPUT_SIZE = 600;
const PREMIUM_HISTORY_PAGE_SIZE = 3;
const VERIFICATION_HOLD_FRAMES = 5;
const NOSE_LEFT_THRESHOLD = 0.3;
const NOSE_RIGHT_THRESHOLD = 0.7;
const NOSE_CENTER_MIN = 0.46;
const NOSE_CENTER_MAX = 0.54;
const EAR_CLOSED_THRESHOLD = 0.17;
const EAR_OPEN_THRESHOLD = 0.23;
const MAX_PHOTO_UPLOAD_BYTES = 1 * 1024 * 1024;

const clampValue = (value, min, max) => Math.min(Math.max(value, min), max);
const parseCoordinate = (value) => {
  const numeric = Number.parseFloat(String(value ?? ""));
  return Number.isFinite(numeric) ? numeric : null;
};
const VERIFICATION_STEPS = [
  { key: "center", label: "Look straight at the camera" },
  { key: "left", label: "Turn your head LEFT" },
  { key: "right", label: "Turn your head RIGHT" },
  { key: "blink", label: "Blink your eyes" },
  { key: "done", label: "Verification complete" },
];

const calculateDistance = (pointA, pointB) => {
  const dx = pointA.x - pointB.x;
  const dy = pointA.y - pointB.y;
  return Math.hypot(dx, dy);
};

const getEyeAspectRatio = (landmarks, indices) => {
  const [p1, p2, p3, p4, p5, p6] = indices.map((index) => landmarks[index]);
  const verticalA = calculateDistance(p2, p6);
  const verticalB = calculateDistance(p3, p5);
  const horizontal = calculateDistance(p1, p4);
  if (!horizontal) return 0;
  return (verticalA + verticalB) / (2 * horizontal);
};

const getNosePositionRatio = (landmarks) => {
  const noseTip = landmarks[1];
  const leftCheek = landmarks[234];
  const rightCheek = landmarks[454];
  if (!noseTip || !leftCheek || !rightCheek) return null;
  const span = rightCheek.x - leftCheek.x;
  if (!span) return null;
  return (noseTip.x - leftCheek.x) / span;
};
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

const getCookieValue = (name) => {
  if (typeof document === "undefined") return "";
  const cookie = document.cookie
    .split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith(`${name}=`));
  if (!cookie) return "";
  return decodeURIComponent(cookie.slice(name.length + 1));
};

const ensureCsrfToken = async () => {
  let csrfToken = getCookieValue("csrftoken");
  if (csrfToken) return csrfToken;

  await fetch(`${API_BASE}/accounts/csrf/`, {
    method: "GET",
    credentials: "include",
  });

  csrfToken = getCookieValue("csrftoken");
  return csrfToken;
};

const dataUrlToFile = async (dataUrl, fileName) => {
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  return new File([blob], fileName, { type: blob.type || "image/jpeg" });
};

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

const resolveMediaUrl = (value) => {
  const raw = String(value || "").trim();
  if (!raw) return "";
  if (raw.startsWith("http://") || raw.startsWith("https://") || raw.startsWith("data:")) {
    return raw;
  }
  return `${API_ORIGIN}${raw}`;
};

const formatSubscriptionDate = (value) => {
  if (!value) return "-";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "-";
  return parsed.toLocaleDateString();
};

const PAGE_CONTENT = {
  "safety-tips": {
    title: "Safety Tips",
    subtitle: "Stay safe while meeting new people. Chemistry matters, but your safety comes first every time.",
    items: [
      "Meet in a public place for the first few dates.",
      "Tell a trusted friend where you are going.",
      "Avoid sharing financial details or OTPs.",
      "Use in-app communication before sharing personal contact info.",
      "Trust your gut. If something feels off, step away.",
    ],
  },
  "community-guidelines": {
    title: "Community Guidelines",
    subtitle: "Hartsy is for respectful connections. Keep the space safe, welcoming, and authentic.",
    items: [
      "No hate speech, bullying, harassment, or threats.",
      "No impersonation or fake identity profiles.",
      "No explicit or non-consensual content.",
      "No scams, spam, or promotional abuse.",
      "Report users who violate these rules.",
    ],
  },
  "cookie-policy": {
    title: "Cookie Policy",
    subtitle: "This page explains how Hartsy uses cookies and similar technologies.",
    items: [
      "Essential cookies keep login and core app features working.",
      "Preference cookies remember your settings and experience choices.",
      "Analytics cookies help us improve performance and usability.",
      "You can clear or block cookies from your browser settings.",
    ],
  },
  "privacy-policy": {
    title: "Privacy Policy",
    subtitle: "We value your privacy and protect your personal information with care and transparency.",
    items: [],
  },
  "terms-of-service": {
    title: "Terms of Service",
    subtitle: "These terms cover your use of Hartsy, payments, subscriptions, and community rules.",
    items: [],
  },
  "refund-cancellation-policy": {
    title: "Refund & Cancellation Policy",
    subtitle: "This policy explains how cancellations, returns, and refunds are handled on Hartsy.",
    items: [
      "Premium and Boost perks are approved during working hours only (9:00 AM - 10:00 PM).",
      "Verification happens after payment submission; approvals are not instant outside working hours.",
      "If you submit outside working hours, your request will be reviewed on the next working window.",
    ],
  },
  "contact-us": {
    title: "Contact Us",
    subtitle: "Need help, want to report something, or have feedback? Reach out through Instagram.",
    items: [],
  },
  "account-verification": {
    title: "Member Verification",
    subtitle: "Verify your profile to improve trust, visibility, and safer conversations on Hartsy.",
    items: [
      "Verified badges improve profile credibility in searches.",
      "Members are more likely to respond to verified profiles.",
      "Verification reduces fake or misleading identity risks.",
    ],
  },
  "premium-membership": {
    title: "Premium Profile + Free Verification",
    subtitle: "Upgrade your account to increase profile reach, priority placement, and trust with a verified status.",
    items: [
      "Verified status included with premium activation.",
      "Top placement in search results for your city and country.",
      "Priority recommendations in match discovery areas.",
      "Dedicated premium support.",
    ],
  },
  "edit-info": {
    title: "Edit Personal Information",
    subtitle: "Update your core profile details to keep your matches accurate.",
    items: [],
  },
  "upload-pics": {
    title: "My Photos",
    subtitle: "Upload recent, clear photos to improve trust and profile performance.",
    items: [],
  },
  "my-subscriptions": {
    title: "My Subscriptions",
    subtitle: "Track your active and past premium plans.",
    items: [],
  },
};

const PREMIUM_FEATURE_LINES = [
  "Free verification badge included",
  "Boosted profile reach in match discovery",
  "Unlimited messaging access",
  "Faster support for premium members",
];

const PREMIUM_STAGGER_VARIANTS = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.08,
      delayChildren: 0.05,
    },
  },
};

const PREMIUM_LINE_VARIANTS = {
  hidden: {
    opacity: 0,
    y: 12,
    filter: "blur(2.5px)",
  },
  visible: {
    opacity: 1,
    y: 0,
    filter: "blur(0px)",
    transition: {
      duration: 0.34,
      ease: [0.22, 1, 0.36, 1],
    },
  },
};

const NO_REFUND_BADGE_CLASS =
  "inline-flex items-center rounded-full border border-[#ff6b6b]/65 bg-[#ff6b6b]/16 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#ffd1d1]";

const LEGAL_CONTENT = {
  "privacy-policy": {
    updated: "May 2026",
    sections: [
      {
        title: "A. Introduction",
        body:
          "At Hartsy, we are committed to protecting your personal information. This Privacy Policy explains how we collect, use, and safeguard your data when you use our platform.",
      },
      {
        title: "B. Data We Collect",
        items: [
          { label: "Profile Information", text: "We collect your name, age, gender, and date of birth to create your profile." },
          { label: "Media & Photos", text: "Photos uploaded by you are stored securely using third-party services like Cloudinary." },
          { label: "Communication", text: "Chat history is stored in our secure database to enable real-time messaging." },
          { label: "Location Data", text: "We access your location to show you relevant matches in your vicinity." },
        ],
      },
      {
        title: "C. How We Use Your Data",
        items: [
          { text: "To facilitate connections and matches between users." },
          { text: "To process payments through secure gateways like Razorpay/Cashfree." },
          { text: "To maintain platform safety by monitoring for fake profiles or abuse." },
        ],
      },
      {
        title: "D. Data Sharing & Security",
        items: [
          { text: "We do not sell your personal data to third-party marketers." },
          { text: "Data is only shared with service providers (Payment Gateways/Hosting) necessary for platform operations." },
          { text: "We use industry-standard encryption to protect your sensitive information." },
        ],
      },
    ],
  },
  "terms-of-service": {
    updated: "May 2026",
    sections: [
      {
        title: "A. Eligibility",
        items: [
          { text: "You must be at least 18 years of age to use Hartsy." },
          { text: "By creating an account, you represent that all information provided is accurate." },
        ],
      },
      {
        title: "B. Premium Services & Payments",
        items: [
          { text: "Boosts & Subscriptions: These are digital services activated immediately upon purchase or admin approval." },
          { text: "Transaction Fees: Prices shown are inclusive of all applicable taxes unless stated otherwise." },
          { text: "Usage: Once a Boost (Starter, Popular, Power, or Elite) is activated, it is considered consumed." },
        ],
      },
      {
        title: "C. Refund & Cancellation Policy",
        items: [
          { text: "Non-Refundable: All purchases of Boost packs and Premium subscriptions are strictly non-refundable." },
          { text: "Cancellation: Users can stop using the service at any time; however, no pro-rata refunds will be provided for unused portions of a subscription." },
        ],
      },
      {
        title: "D. User Conduct & Safety",
        items: [
          { text: "Users are prohibited from uploading nudity, hate speech, or illegal content." },
          { text: "Hartsy reserves the right to terminate accounts that violate community standards without prior notice." },
          { text: "We are a platform for discovery; we do not guarantee match outcomes or the authenticity of every user." },
        ],
      },
      {
        title: "E. General Terms",
        body:
          "By accessing this webpage, you agree to be bound by these Terms and Conditions (\"Terms\") in a legally binding agreement between the Merchant (\"us\", \"we\", \"our\") and the User (\"you\", \"your\"). Please read these Terms carefully before using the Website. If you do not agree, you may not access the Platform. We may update these Terms by posting changes on the Platform; you should review them periodically. If changes are not acceptable, you should stop using the Platform.",
      },
      {
        title: "F. Eligibility",
        body:
          "You represent and warrant that you have the right, power, and authority to agree to these Terms, to enter into a legally binding agreement, and to perform your obligations hereunder.",
      },
      {
        title: "G. Definitions",
        items: [
          {
            label: "Payment Instrument",
            text:
              "Includes credit card, debit card, bank account, prepaid payment instrument, Unified Payment Interface (UPI), Immediate Payment Service (IMPS), or any other payment methods developed or deployed by banks and financial institutions from time to time.",
          },
          {
            label: "Platform",
            text:
              "Refers to the website or platform where the Merchant offers products or services and where a Transaction may be initiated.",
          },
          {
            label: "Transaction",
            text:
              "Refers to the order or request placed by the User to purchase products and/or services by paying the Transaction Amount.",
          },
          {
            label: "Transaction Amount",
            text: "The amount paid by the User in connection with a Transaction.",
          },
          {
            label: "User/Users",
            text: "Any person availing the products and/or services offered on the Platform.",
          },
          {
            label: "Website",
            text: "www.instamojo.com or the mobile application.",
          },
        ],
      },
      {
        title: "H. Merchant's Rights",
        body:
          "You agree that we may collect, store, and share information provided by you to deliver the products and/or services you use on our Platform and/or to contact you in relation to the same.",
      },
      {
        title: "I. Your Responsibilities",
        body:
          "You agree to provide true, complete, and up-to-date information about yourself as required to complete Transactions. This includes personal details such as name, email address, phone number, delivery address, age, gender, and accurate payment information required for the transaction.",
      },
      {
        title: "J. Prohibited Actions",
        items: [
          {
            text:
              "Systematically retrieve data or other content from the Platform to create or compile a collection, compilation, database, or directory without written permission.",
          },
          {
            text:
              "Make any unauthorized use of the Platform, including collecting usernames and/or email addresses for sending unsolicited email, or creating user accounts by automated means or under false pretenses.",
          },
          {
            text:
              "Circumvent, disable, or interfere with security-related features of the Platform or enforce limitations on the use of the Platform and/or its content.",
          },
          {
            text:
              "Trick, defraud, or mislead us and other users, including attempts to learn sensitive account information such as user passwords.",
          },
          {
            text:
              "Make improper use of support services or submit false reports of abuse or misconduct.",
          },
          {
            text:
              "Engage in automated use of the system, such as scripts to send comments or messages, or data mining, robots, or similar data gathering tools.",
          },
          {
            text:
              "Interfere with, disrupt, or create an undue burden on the Platform or networks connected to the Platform.",
          },
          {
            text:
              "Impersonate another user or person or use the username of another user.",
          },
          {
            text:
              "Use any information obtained from the Platform to harass, abuse, or harm another person.",
          },
          {
            text:
              "Use the Platform as part of any effort to compete with us or otherwise use the Platform and/or content for any revenue-generating endeavor or commercial enterprise.",
          },
          {
            text:
              "Decipher, decompile, disassemble, or reverse engineer any software comprising or making up any part of the Platform.",
          },
          {
            text:
              "Attempt to bypass any measures designed to prevent or restrict access to the Platform or any portion of it.",
          },
          {
            text:
              "Harass, annoy, intimidate, or threaten employees or agents providing any portion of the Platform.",
          },
          {
            text:
              "Copy or adapt the Platform's software, including but not limited to Flash, PHP, HTML, JavaScript, or other code.",
          },
          {
            text:
              "Upload or transmit (or attempt to upload or transmit) viruses, Trojan horses, or other material, including excessive use of capital letters and spamming, that interferes with any party's uninterrupted use of the Platform.",
          },
          {
            text:
              "Disparage, tarnish, or otherwise harm us and/or the Platform.",
          },
          {
            text: "Use the Platform in a manner inconsistent with applicable laws or regulations.",
          },
        ],
      },
      {
        title: "K. Limitation of Liability",
        body:
          "If a defective product or deficient service is received, the only recourse is to initiate the refund process subject to these Terms. We disclaim liability for losses. The User shall indemnify and hold harmless the Merchant and its affiliates, agents, and representatives from claims, liabilities, losses, damages, injuries, costs, and expenses arising out of any breach or alleged breach of these Terms by the User.",
      },
      {
        title: "L. Guidelines for Reviews",
        body:
          "We may provide areas to leave reviews or ratings. When posting a review, you must comply with the following criteria:",
        items: [
          { text: "You should have firsthand experience with the person or entity being reviewed." },
          { text: "Reviews should not contain offensive profanity, abusive, racist, offensive, or hate language." },
          { text: "Reviews should not contain discriminatory references based on religion, race, gender, national origin, age, marital status, sexual orientation, or disability." },
          { text: "Reviews should not contain references to illegal activity." },
          { text: "You should not be affiliated with competitors if posting negative reviews." },
          { text: "You should not make conclusions about the legality of conduct." },
          { text: "You may not post false or misleading statements." },
          { text: "You may not organize campaigns encouraging others to post reviews, whether positive or negative." },
          { text: "We may accept, reject, or remove reviews at our sole discretion." },
          { text: "Reviews are not endorsed by us and do not necessarily represent our views or those of our partners." },
          { text: "We assume no liability for any review or claims, liabilities, or losses resulting from any review." },
          {
            text:
              "By posting a review, you grant us a perpetual, non-exclusive, worldwide, royalty-free, fully paid, assignable, and sublicensable right to reproduce, modify, translate, transmit, display, perform, and distribute review content.",
          },
        ],
      },
      {
        title: "M. Governing Laws & Dispute Resolution",
        body:
          "These Terms and their subject matter are governed by the laws of India. Courts of India have exclusive jurisdiction. Any dispute or claim (\"Dispute\") shall be referred to and finally resolved by arbitration in Bengaluru in accordance with the Arbitration and Conciliation Act, 1996. Within 30 days of a notice of Dispute, the parties shall mutually agree on a sole arbitrator; failing which, the sole arbitrator shall be appointed in accordance with the Act. The seat of arbitration shall be India and proceedings shall be in English. The parties shall keep arbitration confidential except as required by law. The decision of the arbitrator shall be final and binding. This does not prevent either party from seeking injunctive relief from courts in Bengaluru. Arbitration costs shall be borne as determined by the arbitrator, with each party bearing its own costs until reimbursed as directed in the award.",
      },
      {
        title: "N. Grievance Redressal",
        body:
          "If you have any question or complaint about any product or service, or a Transaction (including double debit, fraudulent or unauthorized transaction, refund requests, etc.), you may reach out here.",
      },
      {
        title: "O. Disclaimer",
        items: [
          {
            text:
              "By initiating a Transaction, you enter a legally binding contract to purchase products and/or services and shall pay the price through legitimate sources and accepted Payment Instruments.",
          },
          { text: "Provide accurate payment details to the secure payment system." },
          {
            text:
              "Information may be utilized or shared with third parties if required for fraud verifications or by law, regulation, or court order.",
          },
          {
            text:
              "We disclaim liabilities arising from unauthorized use of a User's Payment Instrument.",
          },
          { text: "All payments are undertaken at your own risk and volition." },
          {
            text:
              "We are not liable for loss or damage arising due to decline of authorization, malfunctions, errors, or unscrupulous activities.",
          },
          {
            text:
              "If you receive a user identification code, order ID, password, or other security information, you must treat it as confidential and not disclose it.",
          },
          { text: "Content on our Platform is for general information only and does not amount to advice." },
          {
            text:
              "Links to third-party websites are provided for information and should not be interpreted as approval by us.",
          },
          {
            text:
              "Information and materials uploaded by other users have not been verified or approved by us; their views do not represent our views or values.",
          },
          {
            text:
              "We do not guarantee that the Platform will be secure or free from bugs or viruses; you are responsible for your own security configuration and virus protection.",
          },
        ],
      },
    ],
  },
  "refund-cancellation-policy": {
    updated: "May 2026",
    sections: [
      {
        title: "Refund & Cancellation Policy",
        body:
          "Upon completing a Transaction, you enter into a legally binding and enforceable agreement with us to purchase the product and/or service. After this point, the User may cancel the Transaction unless it has been specifically provided for on the Platform. In such cases, cancellation will be subject to the terms mentioned on the Platform. We retain discretion in approving any cancellation requests and may ask for additional details before approving any requests.",
      },
      {
        title: "Returns & Refunds",
        body:
          "Once you have received the product and/or service, the only event where you can request a replacement, return, or refund is if the product and/or service does not match the description mentioned on the Platform. Any request for refund must be submitted within three days from the date of the Transaction or such number of days prescribed on the Platform, which shall in no event be less than three days.",
      },
      {
        title: "How to Request a Refund",
        body:
          "A User may submit a claim for a refund by raising a ticket here or contacting us at seller+837151a03c714f0bb0089908351a3da4@instamojo.com and providing a clear and specific reason for the refund request, including the exact terms that have been violated, along with any proof, if required. Whether a refund will be provided will be determined by us, and we may ask for additional details before approving any requests.",
      },
    ],
  },
};

export default function InfoPage({ pageKey, onBack, onAuthRefresh }) {
  const [contactForm, setContactForm] = useState({ title: "", description: "" });
  const [contactSubmitting, setContactSubmitting] = useState(false);
  const [contactError, setContactError] = useState("");
  const [contactSuccess, setContactSuccess] = useState("");
  const [profileForm, setProfileForm] = useState({
    username: "",
    displayName: "",
    gender: "",
    lookingFor: "",
    dateOfBirth: "",
    countryCode: "",
    stateCode: "",
    cityName: "",
    latitude: null,
    longitude: null,
    interests: [],
    height: "",
    hairColor: "",
    weight: "",
    smoke: "",
    bodyType: "",
    drugs: "",
    maritalStatus: "",
    drink: "",
    children: "",
    relationType: "",
    religion: "",
    ethnicity: "",
    selfDescription: "",
  });
  const [profileSavedMessage, setProfileSavedMessage] = useState("");
  const [profileError, setProfileError] = useState("");
  const [profileFieldErrors, setProfileFieldErrors] = useState({});
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [photoLoading, setPhotoLoading] = useState(false);
  const [initialProfileSnapshot, setInitialProfileSnapshot] = useState(null);
  const [showUnsavedChangesPopup, setShowUnsavedChangesPopup] = useState(false);
  const [customInterestInput, setCustomInterestInput] = useState("");
  const [showSaveConfirm, setShowSaveConfirm] = useState(false);
  const [showSaveSuccessPopup, setShowSaveSuccessPopup] = useState(false);
  const [usernamePolicyInfo, setUsernamePolicyInfo] = useState("");
  const [usernameChangeCount, setUsernameChangeCount] = useState(0);
  const [initialUsername, setInitialUsername] = useState("");
  const [usernameCheckStatus, setUsernameCheckStatus] = useState("idle");
  const [usernameCheckMessage, setUsernameCheckMessage] = useState("");
  const photoFileInputRef = useRef(null);
  const photoActionsMenuRef = useRef(null);
  const addInterestButtonRef = useRef(null);
  const [selectedPhotoName, setSelectedPhotoName] = useState("");
  const [photoUploadMessage, setPhotoUploadMessage] = useState("");
  const [photoUploadLevel, setPhotoUploadLevel] = useState("info");
  const [photoUploading, setPhotoUploading] = useState(false);
  const [latestPhotoSubmission, setLatestPhotoSubmission] = useState(null);
  const [recentPhotoSubmissions, setRecentPhotoSubmissions] = useState([]);
  const [primaryPhotoSubmissionId, setPrimaryPhotoSubmissionId] = useState(0);
  const [isPhotoActionsMenuOpen, setIsPhotoActionsMenuOpen] = useState(false);
  const [deletingSubmissionId, setDeletingSubmissionId] = useState(null);
  const [isSwappingPhotoSlots, setIsSwappingPhotoSlots] = useState(false);
  const [showUploadQueuedPopup, setShowUploadQueuedPopup] = useState(false);
  const [rawPhotoPreview, setRawPhotoPreview] = useState("");
  const [croppedPhotoPreview, setCroppedPhotoPreview] = useState("");
  const [cropZoom, setCropZoom] = useState(1);
  const [cropOffsetX, setCropOffsetX] = useState(0);
  const [cropOffsetY, setCropOffsetY] = useState(0);
  const [isCropModalOpen, setIsCropModalOpen] = useState(false);
  const [cropMeta, setCropMeta] = useState({ width: 0, height: 0 });
  const uploadQueuedTimerRef = useRef(null);
  const saveSuccessTimerRef = useRef(null);
  const [verificationStatus, setVerificationStatus] = useState("unverified");
  const [isVerificationStarted, setIsVerificationStarted] = useState(false);
  const [isCameraLoading, setIsCameraLoading] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [isVerificationComplete, setIsVerificationComplete] = useState(false);
  const [isVerificationSaving, setIsVerificationSaving] = useState(false);
  const [verificationSaveError, setVerificationSaveError] = useState("");
  const [verificationSaveInfo, setVerificationSaveInfo] = useState("");
  const [verificationStep, setVerificationStep] = useState(0);
  const [faceStatus, setFaceStatus] = useState("");
  const videoRef = useRef(null);
  const faceMeshRef = useRef(null);
  const cameraRef = useRef(null);
  const fallbackStreamRef = useRef(null);
  const fallbackRafRef = useRef(0);
  const stepHoldRef = useRef(0);
  const stepIndexRef = useRef(0);
  const blinkClosedRef = useRef(false);
  const verificationSavedRef = useRef(false);
  const [premiumBillingCycle, setPremiumBillingCycle] = useState("monthly");
  const [isPremiumCheckoutOpen, setIsPremiumCheckoutOpen] = useState(false);
  const [selectedPremiumPayment, setSelectedPremiumPayment] = useState("");
  const [paypalCopied, setPaypalCopied] = useState(false);
  const [gpayCopied, setGpayCopied] = useState(false);
  const [premiumTransactionId, setPremiumTransactionId] = useState("");
  const [premiumSubmissionError, setPremiumSubmissionError] = useState("");
  const [premiumSubmissionInfo, setPremiumSubmissionInfo] = useState("");
  const [isPremiumSubmitting, setIsPremiumSubmitting] = useState(false);
  const [latestPremiumSubmission, setLatestPremiumSubmission] = useState(null);
  const [premiumSubscriptions, setPremiumSubscriptions] = useState([]);
  const [isPremiumMember, setIsPremiumMember] = useState(false);
  const [premiumHistoryPage, setPremiumHistoryPage] = useState(1);
  const [showPremiumSubmitSuccessPopup, setShowPremiumSubmitSuccessPopup] = useState(false);
  const [showPremiumSubmitFailurePopup, setShowPremiumSubmitFailurePopup] = useState(false);
  const [showPremiumTimingNotice, setShowPremiumTimingNotice] = useState(false);
  const [premiumSubmitSuccessMessage, setPremiumSubmitSuccessMessage] = useState(
    "Submitted for verification successfully. Please wait, you will be notified shortly."
  );
  const [premiumSubmitFailureMessage, setPremiumSubmitFailureMessage] = useState(
    "Please check details and try again. 😞💔"
  );
  const premiumSubmitSuccessTimerRef = useRef(null);
  const premiumSubmitFailureTimerRef = useRef(null);
  const premiumTimingNoticeTimerRef = useRef(null);
  const gpayUpiId = "mailbhavin12@oksbi";

  const normalizeProfileSnapshot = (form) => {
    const interests = Array.isArray(form?.interests) ? form.interests.map((item) => String(item || "")).sort() : [];
    return {
      username: String(form?.username || "").trim(),
      displayName: String(form?.displayName || "").trim(),
      gender: String(form?.gender || ""),
      lookingFor: String(form?.lookingFor || ""),
      dateOfBirth: String(form?.dateOfBirth || ""),
      countryCode: String(form?.countryCode || ""),
      stateCode: String(form?.stateCode || ""),
      cityName: String(form?.cityName || "").trim(),
      latitude: form?.latitude ?? null,
      longitude: form?.longitude ?? null,
      interests,
      height: String(form?.height || ""),
      hairColor: String(form?.hairColor || ""),
      weight: String(form?.weight || ""),
      smoke: String(form?.smoke || ""),
      bodyType: String(form?.bodyType || ""),
      drugs: String(form?.drugs || ""),
      maritalStatus: String(form?.maritalStatus || ""),
      drink: String(form?.drink || ""),
      children: String(form?.children || ""),
      relationType: String(form?.relationType || ""),
      religion: String(form?.religion || ""),
      ethnicity: String(form?.ethnicity || ""),
      selfDescription: String(form?.selfDescription || "").trim(),
    };
  };

  const content = PAGE_CONTENT[pageKey] || PAGE_CONTENT["privacy-policy"];
  const isVerificationPage = pageKey === "account-verification";
  const isPremiumPage = pageKey === "premium-membership";
  const isMySubscriptionsPage = pageKey === "my-subscriptions";
  const isEditInfoPage = pageKey === "edit-info";
  const isUploadPicsPage = pageKey === "upload-pics";
  const isLegalPage =
    pageKey === "privacy-policy" || pageKey === "terms-of-service" || pageKey === "refund-cancellation-policy";
  const descriptionWordCount = useMemo(() => {
    return (contactForm.description.trim().match(/\S+/g) || []).length;
  }, [contactForm.description]);
  const countryOptions = useMemo(
    () =>
      Country.getAllCountries()
        .filter((country) => State.getStatesOfCountry(country.isoCode).length > 0)
        .sort((a, b) => a.name.localeCompare(b.name)),
    []
  );
  const stateOptions = useMemo(() => {
    if (!profileForm.countryCode) return [];
    return State.getStatesOfCountry(profileForm.countryCode).sort((a, b) => a.name.localeCompare(b.name));
  }, [profileForm.countryCode]);
  const cityOptions = useMemo(() => {
    if (!profileForm.countryCode || !profileForm.stateCode) return [];
    return City.getCitiesOfState(profileForm.countryCode, profileForm.stateCode).sort((a, b) => a.name.localeCompare(b.name));
  }, [profileForm.countryCode, profileForm.stateCode]);
  const cropBaseScale = useMemo(() => {
    if (!cropMeta.width || !cropMeta.height) return 1;
    return Math.max(CROP_PREVIEW_SIZE / cropMeta.width, CROP_PREVIEW_SIZE / cropMeta.height);
  }, [cropMeta.width, cropMeta.height]);
  const cropRenderScale = cropBaseScale * cropZoom;
  const maxInterestCountReached = profileForm.interests.length >= 5;
  const interestChipOptions = useMemo(() => {
    const customSavedInterests = profileForm.interests.filter((item) => !INTEREST_OPTIONS.includes(item));
    return [...INTEREST_OPTIONS, ...customSavedInterests];
  }, [profileForm.interests]);
  const cropRenderWidth = cropMeta.width * cropRenderScale;
  const cropRenderHeight = cropMeta.height * cropRenderScale;
  const cropOffsetLimitX = Math.max(0, (cropRenderWidth - CROP_PREVIEW_SIZE) / 2);
  const cropOffsetLimitY = Math.max(0, (cropRenderHeight - CROP_PREVIEW_SIZE) / 2);
  const shouldShowUsernameFirstChangeWarning =
    String(profileForm.username || "").trim().toLowerCase() !== String(initialUsername || "").trim().toLowerCase() &&
    Number(usernameChangeCount) < 1;
  const premiumAmountNumeric = premiumBillingCycle === "monthly" ? 129 : 899;
  const premiumAmountLabel = `INR ${premiumAmountNumeric}/-`;
  const paypalAmountLabel = premiumBillingCycle === "monthly" ? "1.49$" : "9.99$";
  const gpayAmountLabel = premiumAmountLabel;
  const premiumQrImage = premiumBillingCycle === "monthly" ? premiumQrMonthly : premiumQrAnnual;
  const checkoutAmountLabel = selectedPremiumPayment === "paypal" ? paypalAmountLabel : gpayAmountLabel;
  const hasPendingPremiumSubmission = latestPremiumSubmission?.status === "pending";
  const premiumSubmissionStatusLabel =
    latestPremiumSubmission?.status === "approved"
      ? "Approved"
      : latestPremiumSubmission?.status === "rejected"
        ? "Rejected"
        : latestPremiumSubmission?.status === "pending"
          ? "Waiting / Pending"
          : "";
  const premiumSubscriptionHistory = Array.isArray(premiumSubscriptions) ? premiumSubscriptions : [];
  const premiumHistoryTotalPages = Math.max(
    1,
    Math.ceil(premiumSubscriptionHistory.length / PREMIUM_HISTORY_PAGE_SIZE)
  );
  const paginatedPremiumSubscriptionHistory = useMemo(() => {
    const startIndex = (premiumHistoryPage - 1) * PREMIUM_HISTORY_PAGE_SIZE;
    return premiumSubscriptionHistory.slice(startIndex, startIndex + PREMIUM_HISTORY_PAGE_SIZE);
  }, [premiumSubscriptionHistory, premiumHistoryPage]);

  const hasUnsavedProfileChanges = useMemo(() => {
    if (!isEditInfoPage || !initialProfileSnapshot) return false;
    return JSON.stringify(normalizeProfileSnapshot(profileForm)) !== initialProfileSnapshot;
  }, [isEditInfoPage, initialProfileSnapshot, profileForm]);

  const normalizedPhotoSubmissions = useMemo(() => {
    const list = Array.isArray(recentPhotoSubmissions) ? recentPhotoSubmissions : [];
    const unique = [];
    const seenIds = new Set();

    for (const item of list) {
      if (!item || typeof item !== "object") continue;
      const id = Number(item.id || 0);
      if (id > 0 && seenIds.has(id)) continue;
      if (id > 0) seenIds.add(id);
      unique.push(item);
      if (unique.length >= 4) break;
    }

    return unique;
  }, [recentPhotoSubmissions]);

  const visiblePhotoSubmissions = useMemo(
    () => normalizedPhotoSubmissions.filter((item) => String(item?.status || "").toLowerCase() !== "rejected"),
    [normalizedPhotoSubmissions]
  );

  const getSubmissionTimestamp = (item) => {
    const parsed = Date.parse(String(item?.created_at || ""));
    return Number.isFinite(parsed) ? parsed : 0;
  };

  const approvedSubmissionsOldestFirst = useMemo(
    () =>
      [...visiblePhotoSubmissions]
        .filter((item) => String(item?.status || "").toLowerCase() === "approved")
        .sort((a, b) => {
          const aIsPrimary = Number(a?.id || 0) === Number(primaryPhotoSubmissionId || 0);
          const bIsPrimary = Number(b?.id || 0) === Number(primaryPhotoSubmissionId || 0);
          if (aIsPrimary !== bIsPrimary) {
            return aIsPrimary ? -1 : 1;
          }

          const timeDiff = getSubmissionTimestamp(a) - getSubmissionTimestamp(b);
          if (timeDiff !== 0) return timeDiff;
          return Number(a?.id || 0) - Number(b?.id || 0);
        }),
    [visiblePhotoSubmissions, primaryPhotoSubmissionId]
  );

  const visibleSubmissionsNewestFirst = useMemo(
    () =>
      [...visiblePhotoSubmissions].sort((a, b) => {
        const timeDiff = getSubmissionTimestamp(b) - getSubmissionTimestamp(a);
        if (timeDiff !== 0) return timeDiff;
        return Number(b?.id || 0) - Number(a?.id || 0);
      }),
    [visiblePhotoSubmissions]
  );

  const photoSlotOneSubmission = useMemo(() => {
    return approvedSubmissionsOldestFirst[0] || visibleSubmissionsNewestFirst[0] || null;
  }, [approvedSubmissionsOldestFirst, visibleSubmissionsNewestFirst]);

  const photoSlotTwoSubmission = useMemo(() => {
    if (!photoSlotOneSubmission) return null;
    if (approvedSubmissionsOldestFirst.length > 1) {
      return approvedSubmissionsOldestFirst[1];
    }
    return (
      visibleSubmissionsNewestFirst.find((item) => Number(item?.id || 0) !== Number(photoSlotOneSubmission?.id || 0)) || null
    );
  }, [approvedSubmissionsOldestFirst, visibleSubmissionsNewestFirst, photoSlotOneSubmission]);

  const photoSlotItems = [photoSlotOneSubmission, photoSlotTwoSubmission];
  const canSwapApprovedSlots = approvedSubmissionsOldestFirst.length >= 2;

  const populatedPhotoSlots = photoSlotItems.filter((item) => Boolean(item?.photo));
  const photoDeleteMenuItems = useMemo(() => {
    const slotOne = photoSlotItems[0];
    const slotTwo = photoSlotItems[1];
    const hasSlotOne = Boolean(slotOne?.photo);
    const hasSlotTwo = Boolean(slotTwo?.photo);

    if (hasSlotOne && hasSlotTwo) {
      return [
        { key: "slot-1", label: "Delete Slot 1 image", submissionId: Number(slotOne.id || 0) },
        { key: "slot-2", label: "Delete Slot 2 image", submissionId: Number(slotTwo.id || 0) },
      ];
    }

    const single = hasSlotOne ? slotOne : hasSlotTwo ? slotTwo : null;
    if (!single) return [];

    return [{ key: "single", label: "Delete Image", submissionId: Number(single.id || 0) }];
  }, [photoSlotItems]);

  useEffect(() => {
    setPremiumHistoryPage((prevPage) => Math.min(prevPage, premiumHistoryTotalPages));
  }, [premiumHistoryTotalPages]);

  useEffect(() => {
    setPremiumHistoryPage(1);
  }, [pageKey]);

  const openPremiumCheckout = () => {
    setIsPremiumCheckoutOpen(true);
    setPaypalCopied(false);
    setGpayCopied(false);
    setPremiumSubmissionError("");
    setPremiumSubmissionInfo("");
    setSelectedPremiumPayment("");
    setShowPremiumTimingNotice(true);
    if (premiumTimingNoticeTimerRef.current) {
      window.clearTimeout(premiumTimingNoticeTimerRef.current);
    }
    premiumTimingNoticeTimerRef.current = window.setTimeout(() => {
      setShowPremiumTimingNotice(false);
    }, 4000);
    setPremiumSubmitSuccessMessage("Submitted for verification successfully. Please wait, you will be notified shortly.");
    setShowPremiumSubmitFailurePopup(false);
  };

  const closePremiumCheckout = () => {
    setIsPremiumCheckoutOpen(false);
    setPaypalCopied(false);
    setGpayCopied(false);
    setPremiumTransactionId("");
    setPremiumSubmissionError("");
    setPremiumSubmissionInfo("");
    setShowPremiumSubmitFailurePopup(false);
  };

  const selectPremiumPayment = (method) => {
    const normalizedMethod = String(method || "").trim().toLowerCase();
    setSelectedPremiumPayment(normalizedMethod);
    setPaypalCopied(false);
    setGpayCopied(false);
    setPremiumTransactionId("");
    setPremiumSubmissionError("");
    setPremiumSubmissionInfo(
      normalizedMethod === "paypal"
        ? "After sending payment on PayPal, enter transaction ID below and submit for verification."
        : normalizedMethod === "gpay"
          ? "After sending payment on GPay, enter transaction ID below and submit for verification."
          : ""
    );
  };

  const copyPaypalAddress = async () => {
    const paypalHandle = "@BhaviinModh";
    try {
      await navigator.clipboard.writeText(paypalHandle);
      setPaypalCopied(true);
    } catch {
      setPaypalCopied(false);
    }
  };

  const copyGpayAddress = async () => {
    try {
      await navigator.clipboard.writeText(gpayUpiId);
      setGpayCopied(true);
    } catch {
      setGpayCopied(false);
    }
  };

  const submitPremiumTransaction = async (event) => {
    event.preventDefault();
    setPremiumSubmissionError("");
    setPremiumSubmissionInfo("");

    const transactionId = premiumTransactionId.trim();
    if (!transactionId) {
      setPremiumSubmissionError("Enter Transaction ID.");
      return;
    }

    setIsPremiumSubmitting(true);
    try {
      const selectedMethod = selectedPremiumPayment === "gpay" ? "payu" : "paypal";
      const csrfToken = getCookieValue("csrftoken");
      const response = await fetch(`${API_BASE}/accounts/me/premium/submissions/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(csrfToken ? { "X-CSRFToken": csrfToken } : {}),
        },
        credentials: "include",
        body: JSON.stringify({
          payment_method: selectedMethod,
          billing_cycle: premiumBillingCycle,
          transaction_id: transactionId,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof data?.detail === "string" ? data.detail : "Unable to submit payment verification right now.");
      }

      setLatestPremiumSubmission(data?.submission || null);
      setPremiumTransactionId("");
      setPremiumSubmissionInfo("");
      setPremiumSubmitSuccessMessage("Submitted for verification successfully. Please wait, you will be notified shortly.");
      setShowPremiumSubmitSuccessPopup(true);

      if (premiumSubmitSuccessTimerRef.current) {
        window.clearTimeout(premiumSubmitSuccessTimerRef.current);
      }

      premiumSubmitSuccessTimerRef.current = window.setTimeout(() => {
        setShowPremiumSubmitSuccessPopup(false);
        closePremiumCheckout();
        if (typeof onBack === "function") {
          onBack();
        }
      }, 2200);
    } catch (err) {
      const errorMessage = String(err?.message || "").trim();
      if (/already\s+a\s+premium\s+member/i.test(errorMessage)) {
        setPremiumSubmissionError("Already a premium member.");
      } else {
        setPremiumSubmissionError(errorMessage || "Unable to submit payment verification right now.");
      }
      setPremiumSubmitFailureMessage(
        errorMessage ? `${errorMessage} 😞💔` : "Please check details and try again. 😞💔"
      );
      setShowPremiumSubmitFailurePopup(true);
      if (premiumSubmitFailureTimerRef.current) {
        window.clearTimeout(premiumSubmitFailureTimerRef.current);
      }
      premiumSubmitFailureTimerRef.current = window.setTimeout(() => {
        setShowPremiumSubmitFailurePopup(false);
      }, 2400);
    } finally {
      setIsPremiumSubmitting(false);
    }
  };

  useEffect(() => {
    if (!(isPremiumPage || isMySubscriptionsPage)) return;

    let isMounted = true;

    const loadLatestPremiumSubmission = async () => {
      try {
        const response = await fetch(`${API_BASE}/accounts/me/premium/submissions/`, {
          method: "GET",
          credentials: "include",
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !isMounted) return;
        setIsPremiumMember(Boolean(data?.is_premium_member));
        setLatestPremiumSubmission(data?.submission || null);
        setPremiumSubscriptions(Array.isArray(data?.subscriptions) ? data.subscriptions : []);
      } catch {
        if (!isMounted) return;
      }
    };

    loadLatestPremiumSubmission();

    return () => {
      isMounted = false;
    };
  }, [isPremiumPage, isMySubscriptionsPage]);

  useEffect(() => {
    setCropOffsetX((prev) => clampValue(prev, -cropOffsetLimitX, cropOffsetLimitX));
    setCropOffsetY((prev) => clampValue(prev, -cropOffsetLimitY, cropOffsetLimitY));
  }, [cropOffsetLimitX, cropOffsetLimitY]);

  useEffect(() => {
    stepIndexRef.current = verificationStep;
  }, [verificationStep]);

  const stopVerificationCamera = () => {
    if (cameraRef.current) {
      cameraRef.current.stop();
      cameraRef.current = null;
    }

    if (fallbackRafRef.current) {
      cancelAnimationFrame(fallbackRafRef.current);
      fallbackRafRef.current = 0;
    }

    if (fallbackStreamRef.current) {
      fallbackStreamRef.current.getTracks().forEach((track) => track.stop());
      fallbackStreamRef.current = null;
    }

    if (faceMeshRef.current) {
      if (typeof faceMeshRef.current.close === "function") {
        faceMeshRef.current.close();
      }
      faceMeshRef.current = null;
    }

    if (videoRef.current?.srcObject) {
      const tracks = videoRef.current.srcObject.getTracks?.() || [];
      tracks.forEach((track) => track.stop());
      videoRef.current.srcObject = null;
    }
  };

  const resetVerificationFlow = () => {
    stopVerificationCamera();
    setIsVerificationStarted(false);
    setIsCameraLoading(false);
    setCameraError("");
    setIsVerificationComplete(false);
    setIsVerificationSaving(false);
    setVerificationSaveError("");
    setVerificationSaveInfo("");
    setVerificationStatus("unverified");
    setVerificationStep(0);
    setFaceStatus("");
    stepHoldRef.current = 0;
    blinkClosedRef.current = false;
    verificationSavedRef.current = false;
  };

  const startVerificationFlow = () => {
    stopVerificationCamera();
    stepHoldRef.current = 0;
    blinkClosedRef.current = false;
    setVerificationStep(0);
    setFaceStatus("");
    setCameraError("");
    setIsVerificationComplete(false);
    setIsVerificationSaving(false);
    setVerificationSaveError("");
    setVerificationSaveInfo("");
    setVerificationStatus("unverified");
    setIsVerificationStarted(false);
    verificationSavedRef.current = false;
    window.setTimeout(() => {
      setIsVerificationStarted(true);
    }, 0);
  };

  const saveVerificationStatus = async () => {
    if (verificationSavedRef.current || isVerificationSaving) return;
    verificationSavedRef.current = true;
    setIsVerificationSaving(true);
    setVerificationSaveError("");
    setVerificationSaveInfo("");

    try {
      const csrfToken = await ensureCsrfToken();
      const response = await fetch(`${API_BASE}/accounts/me/profile/`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(csrfToken ? { "X-CSRFToken": csrfToken } : {}),
        },
        credentials: "include",
        body: JSON.stringify({ is_email_verified: true }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof data?.detail === "string" ? data.detail : "Unable to save verification right now.");
      }

      setVerificationStatus("submitted");
      setVerificationSaveInfo("Verification saved successfully.");
      if (typeof onAuthRefresh === "function") {
        await onAuthRefresh();
      }
    } catch (err) {
      setVerificationSaveError(err.message || "Unable to save verification right now.");
      verificationSavedRef.current = false;
    } finally {
      setIsVerificationSaving(false);
    }
  };

  const handleLivenessStep = (landmarks) => {
    if (!Array.isArray(landmarks) || landmarks.length === 0) return;
    if (isVerificationComplete) return;

    const noseRatio = getNosePositionRatio(landmarks);
    const noseTip = landmarks[1];
    const noseX = noseRatio ?? noseTip?.x;
    if (noseX == null) return;
    const stepKey = VERIFICATION_STEPS[stepIndexRef.current]?.key;

    const holdIfReady = (condition) => {
      if (condition) {
        stepHoldRef.current += 1;
        if (stepHoldRef.current >= VERIFICATION_HOLD_FRAMES) {
          stepHoldRef.current = 0;
          blinkClosedRef.current = false;
          setVerificationStep((prev) => {
            const next = Math.min(prev + 1, VERIFICATION_STEPS.length - 1);
            if (next === VERIFICATION_STEPS.length - 1) {
              setIsVerificationComplete(true);
              stopVerificationCamera();
              saveVerificationStatus();
            }
            return next;
          });
        }
      } else {
        stepHoldRef.current = 0;
      }
    };

    if (stepKey === "center") {
      holdIfReady(noseX >= NOSE_CENTER_MIN && noseX <= NOSE_CENTER_MAX);
      return;
    }

    if (stepKey === "left") {
      holdIfReady(noseX <= NOSE_LEFT_THRESHOLD);
      return;
    }

    if (stepKey === "right") {
      holdIfReady(noseX >= NOSE_RIGHT_THRESHOLD);
      return;
    }

    if (stepKey === "blink") {
      const leftEar = getEyeAspectRatio(landmarks, [33, 160, 158, 133, 153, 144]);
      const rightEar = getEyeAspectRatio(landmarks, [362, 385, 387, 263, 373, 380]);
      const ear = (leftEar + rightEar) / 2;

      if (ear > 0 && ear < EAR_CLOSED_THRESHOLD) {
        blinkClosedRef.current = true;
      }

      if (blinkClosedRef.current && ear > EAR_OPEN_THRESHOLD) {
        holdIfReady(true);
      }
    }
  };

  useEffect(() => {
    if (!isVerificationStarted) return;
    let cancelled = false;

    setIsCameraLoading(true);
    setCameraError("");
    setFaceStatus("");
    const requestCameraAccess = async () => {
      if (!navigator?.mediaDevices?.getUserMedia) {
        throw new Error("Camera API not supported");
      }
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      stream.getTracks().forEach((track) => track.stop());
    };

    const startCamera = async () => {
      const videoElement = videoRef.current;
      if (!videoElement) {
        setCameraError("Camera not available.");
        setIsCameraLoading(false);
        return;
      }

      const isMobileDevice = /android|iphone|ipad|ipod|mobile/i.test(
        typeof navigator !== "undefined" ? navigator.userAgent : ""
      );
      const cameraSize = isMobileDevice ? { width: 640, height: 480 } : { width: 720, height: 540 };
      const fallbackConstraints = {
        width: { ideal: cameraSize.width },
        height: { ideal: cameraSize.height },
        facingMode: "user",
      };

      const startFallbackCamera = async () => {
        if (!navigator?.mediaDevices?.getUserMedia) return false;
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ video: fallbackConstraints });
          fallbackStreamRef.current = stream;
          videoElement.srcObject = stream;
          await videoElement.play().catch(() => {});

          const sendFrame = async () => {
            if (cancelled) return;
            if (faceMeshRef.current) {
              await faceMeshRef.current.send({ image: videoElement });
            }
            fallbackRafRef.current = requestAnimationFrame(sendFrame);
          };
          fallbackRafRef.current = requestAnimationFrame(sendFrame);
          return true;
        } catch {
          return false;
        }
      };

      try {
        const camera = new Camera(videoElement, {
          onFrame: async () => {
            if (!faceMeshRef.current) return;
            await faceMeshRef.current.send({ image: videoElement });
          },
          ...cameraSize,
        });
        cameraRef.current = camera;
        await camera.start();
        if (!cancelled) {
          setIsCameraLoading(false);
        }
      } catch (error) {
        if (!cancelled) {
          const errorName = error?.name || "";
          const liveTrack = videoElement?.srcObject?.getVideoTracks?.()[0];
          if (liveTrack?.readyState === "live") {
            setCameraError("");
            setIsCameraLoading(false);
            return;
          }
          const fallbackStarted = await startFallbackCamera();
          if (fallbackStarted) {
            setCameraError("");
            setIsCameraLoading(false);
            return;
          }
          if (errorName === "NotReadableError") {
            setCameraError("Camera is already in use. Close other apps and retry.");
          } else if (errorName === "NotFoundError") {
            setCameraError("No camera found on this device.");
          } else if (errorName === "NotAllowedError" || errorName === "SecurityError") {
            setCameraError("Camera permission denied. Please allow camera access.");
          } else if (errorName === "OverconstrainedError") {
            setCameraError("Camera resolution not supported. Try another device.");
          } else if (errorName === "AbortError") {
            setCameraError("Camera start was interrupted. Please retry.");
          } else {
            setCameraError("Unable to start camera. Please try again.");
          }
          setIsCameraLoading(false);
        }
      }
    };

    const loadFaceMeshScript = () => {
      if (typeof window !== "undefined" && window.FaceMesh) {
        return Promise.resolve();
      }

      return new Promise((resolve, reject) => {
        if (typeof document === "undefined") {
          reject(new Error("Document not available"));
          return;
        }

        const existing = document.querySelector('script[data-mediapipe="face-mesh"]');
        if (existing) {
          existing.addEventListener("load", resolve, { once: true });
          existing.addEventListener("error", reject, { once: true });
          return;
        }

        const script = document.createElement("script");
        script.src = "https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/face_mesh.js";
        script.async = true;
        script.defer = true;
        script.dataset.mediapipe = "face-mesh";
        script.onload = () => resolve();
        script.onerror = () => reject(new Error("Failed to load FaceMesh script"));
        document.head.appendChild(script);
      });
    };

    const initVerification = async () => {
      try {
        await requestCameraAccess();
      } catch (error) {
        if (cancelled) return;
        const errorName = error?.name || "";
        if (errorName === "NotAllowedError") {
          setCameraError("Camera permission denied. Please allow camera access.");
        } else if (errorName === "NotFoundError") {
          setCameraError("No camera found on this device.");
        } else {
          setCameraError("Unable to access camera. Please try again.");
        }
        setIsCameraLoading(false);
        return;
      }

      let faceMesh;
      try {
        if (typeof FaceMesh !== "function") {
          await loadFaceMeshScript();
        }

        const FaceMeshConstructor =
          typeof FaceMesh === "function" ? FaceMesh : typeof window !== "undefined" ? window.FaceMesh : null;
        if (typeof FaceMeshConstructor !== "function") {
          throw new Error("FaceMesh not available");
        }

        faceMesh = new FaceMeshConstructor({
          locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`,
        });
        faceMesh.setOptions({
          maxNumFaces: 1,
          refineLandmarks: true,
          minDetectionConfidence: 0.6,
          minTrackingConfidence: 0.6,
        });
        faceMesh.onResults((results) => {
          if (cancelled) return;
          const landmarks = results?.multiFaceLandmarks?.[0];
          if (!landmarks) {
            setFaceStatus("No face detected");
            stepHoldRef.current = 0;
            return;
          }
          setFaceStatus("Face detected");
          handleLivenessStep(landmarks);
        });
        faceMeshRef.current = faceMesh;
      } catch (error) {
        if (!cancelled) {
          setCameraError("Face verification not supported on this device.");
          setIsCameraLoading(false);
        }
        return;
      }

      await startCamera();
    };

    initVerification();

    return () => {
      cancelled = true;
      stopVerificationCamera();
    };
  }, [isVerificationStarted]);

  useEffect(() => {
    if (!isVerificationPage) return;
    let isMounted = true;

    const loadVerificationStatus = async () => {
      try {
        const response = await fetch(`${API_BASE}/accounts/me/profile/`, {
          method: "GET",
          credentials: "include",
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !isMounted) return;
        setVerificationStatus(data?.is_email_verified ? "submitted" : "unverified");
      } catch {
        if (!isMounted) return;
      }
    };

    loadVerificationStatus();

    return () => {
      isMounted = false;
    };
  }, [isVerificationPage]);

  useEffect(() => {
    if (verificationStatus !== "submitted") return;
    setIsVerificationStarted(false);
    setIsVerificationComplete(true);
    stopVerificationCamera();
  }, [verificationStatus]);

  const onContactChange = (key, value) => {
    if (contactError) setContactError("");
    if (contactSuccess) setContactSuccess("");
    setContactForm((prev) => ({ ...prev, [key]: value }));
  };

  const submitContactForm = async (event) => {
    event.preventDefault();
    setContactError("");
    setContactSuccess("");

    const title = contactForm.title.trim();
    const description = contactForm.description.trim();
    const words = (description.match(/\S+/g) || []).length;

    if (!title) {
      setContactError("Title is required.");
      return;
    }
    if (title.length > 45) {
      setContactError("Title cannot be more than 45 characters.");
      return;
    }
    if (!description) {
      setContactError("Description is required.");
      return;
    }
    if (description.length > 250) {
      setContactError("Description length cannot be more than 250 characters.");
      return;
    }
    if (words < 25) {
      setContactError("Description must contain at least 25 words.");
      return;
    }

    setContactSubmitting(true);
    try {
      const response = await fetch(`${API_BASE}/accounts/contact/submit/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, description }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const detail =
          typeof data.detail === "string" && data.detail.trim()
            ? data.detail
            : "Unable to submit form right now.";
        throw new Error(detail);
      }

      setContactSuccess("Submitted successfully. Your message has been sent to email.");
      setContactForm({ title: "", description: "" });
    } catch (err) {
      setContactError(err.message || "Something went wrong while submitting the form.");
    } finally {
      setContactSubmitting(false);
    }
  };

  useEffect(() => {
    if (!isEditInfoPage) return;

    let isMounted = true;

    const loadProfile = async () => {
      setProfileLoading(true);
      setProfileError("");

      try {
        const response = await fetch(`${API_BASE}/accounts/me/profile/`, {
          method: "GET",
          credentials: "include",
        });

        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(typeof data?.detail === "string" ? data.detail : "Unable to load profile details.");
        }

        if (!isMounted) return;
        const cityParts = String(data.city || "")
          .split(",")
          .map((part) => part.trim())
          .filter(Boolean);
        const parsedCityName = cityParts[0] || "";
        const parsedStateName = cityParts[1] || "";
        const parsedCountryName = cityParts[2] || "";
        const matchedCountry = parsedCountryName
          ? Country.getAllCountries().find((country) => country.name.toLowerCase() === parsedCountryName.toLowerCase())
          : null;
        const matchedState = matchedCountry && parsedStateName
          ? State.getStatesOfCountry(matchedCountry.isoCode).find(
              (state) => state.name.toLowerCase() === parsedStateName.toLowerCase()
            )
          : null;

        setProfileForm({
          username: String(data.username || ""),
          displayName: String(data.display_name || ""),
          gender: String(data.gender || ""),
          lookingFor: String(data.looking_for || ""),
          dateOfBirth: String(data.date_of_birth || ""),
          countryCode: matchedCountry?.isoCode || "",
          stateCode: matchedState?.isoCode || "",
          cityName: parsedCityName,
          latitude: parseCoordinate(data.latitude),
          longitude: parseCoordinate(data.longitude),
          interests: Array.isArray(data.interests) ? data.interests : [],
          height: String(data.height || ""),
          hairColor: String(data.hair_color || ""),
          weight: String(data.weight || ""),
          smoke: String(data.smoke || ""),
          bodyType: String(data.body_type || ""),
          drugs: String(data.drugs || ""),
          maritalStatus: String(data.marital_status || ""),
          drink: String(data.drink || ""),
          children: String(data.children || ""),
          relationType: String(data.relation_type || ""),
          religion: String(data.religion || ""),
          ethnicity: String(data.ethnicity || ""),
          selfDescription: String(data.self_description || data.bio || ""),
        });
        const nextProfileSnapshot = JSON.stringify(
          normalizeProfileSnapshot({
            username: String(data.username || ""),
            displayName: String(data.display_name || ""),
            gender: String(data.gender || ""),
            lookingFor: String(data.looking_for || ""),
            dateOfBirth: String(data.date_of_birth || ""),
            countryCode: matchedCountry?.isoCode || "",
            stateCode: matchedState?.isoCode || "",
            cityName: parsedCityName,
            latitude: parseCoordinate(data.latitude),
            longitude: parseCoordinate(data.longitude),
            interests: Array.isArray(data.interests) ? data.interests : [],
            height: String(data.height || ""),
            hairColor: String(data.hair_color || ""),
            weight: String(data.weight || ""),
            smoke: String(data.smoke || ""),
            bodyType: String(data.body_type || ""),
            drugs: String(data.drugs || ""),
            maritalStatus: String(data.marital_status || ""),
            drink: String(data.drink || ""),
            children: String(data.children || ""),
            relationType: String(data.relation_type || ""),
            religion: String(data.religion || ""),
            ethnicity: String(data.ethnicity || ""),
            selfDescription: String(data.self_description || data.bio || ""),
          })
        );
        setInitialProfileSnapshot(nextProfileSnapshot);
        setInitialUsername(String(data.username || ""));
        setUsernameChangeCount(Number(data.username_change_count || 0));

        const nextChangeDate = data.username_next_change_at
          ? new Date(data.username_next_change_at)
          : null;
        if (nextChangeDate && !Number.isNaN(nextChangeDate.getTime())) {
          setUsernamePolicyInfo(
            `Username can be changed once for free. Next change after: ${nextChangeDate.toLocaleDateString()}`
          );
        } else {
          setUsernamePolicyInfo("Username can be changed once for free. Next change available after 2 weeks.");
        }
      } catch (err) {
        if (!isMounted) return;
        setProfileError(err.message || "Unable to load profile details.");
      } finally {
        if (isMounted) {
          setProfileLoading(false);
        }
      }
    };

    loadProfile();

    return () => {
      isMounted = false;
    };
  }, [isEditInfoPage]);

  useEffect(() => {
    if (!isEditInfoPage) return;

    const candidate = String(profileForm.username || "").trim().toLowerCase();
    const current = String(initialUsername || "").trim().toLowerCase();

    if (!candidate) {
      setUsernameCheckStatus("invalid");
      setUsernameCheckMessage("Username is required.");
      return;
    }

    if (candidate === current) {
      setUsernameCheckStatus("available");
      setUsernameCheckMessage("This is your current username.");
      return;
    }

    if (candidate.length < 3) {
      setUsernameCheckStatus("invalid");
      setUsernameCheckMessage("Username must be at least 3 characters.");
      return;
    }

    if (candidate.length > 20) {
      setUsernameCheckStatus("invalid");
      setUsernameCheckMessage("Username cannot be longer than 20 characters.");
      return;
    }

    if (!/^[a-z0-9._]+$/.test(candidate) || candidate.includes("..") || candidate.endsWith(".")) {
      setUsernameCheckStatus("invalid");
      setUsernameCheckMessage("Use lowercase letters, numbers, underscore, and period only.");
      return;
    }

    let isActive = true;
    const timer = window.setTimeout(async () => {
      setUsernameCheckStatus("checking");
      setUsernameCheckMessage("Checking username availability...");

      try {
        const response = await fetch(
          `${API_BASE}/accounts/username/check/?username=${encodeURIComponent(candidate)}`,
          { method: "GET" }
        );
        const data = await response.json().catch(() => ({}));

        if (!isActive) return;

        if (!response.ok) {
          setUsernameCheckStatus("invalid");
          setUsernameCheckMessage(typeof data?.detail === "string" ? data.detail : "Unable to validate username.");
          return;
        }

        if (data.available) {
          setUsernameCheckStatus("available");
          setUsernameCheckMessage("Username is available.");
        } else {
          setUsernameCheckStatus("taken");
          setUsernameCheckMessage("Username already taken.");
        }
      } catch {
        if (!isActive) return;
        setUsernameCheckStatus("invalid");
        setUsernameCheckMessage("Unable to validate username right now.");
      }
    }, 450);

    return () => {
      isActive = false;
      window.clearTimeout(timer);
    };
  }, [isEditInfoPage, profileForm.username, initialUsername]);

  const handleProfileFieldChange = (field, value) => {
    setProfileSavedMessage("");
    if (profileError) setProfileError("");
    if (profileFieldErrors[field]) {
      setProfileFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
    setProfileForm((prev) => ({ ...prev, [field]: value }));
  };

  useEffect(() => {
    return () => {
      if (uploadQueuedTimerRef.current) {
        window.clearTimeout(uploadQueuedTimerRef.current);
        uploadQueuedTimerRef.current = null;
      }

      if (saveSuccessTimerRef.current) {
        window.clearTimeout(saveSuccessTimerRef.current);
        saveSuccessTimerRef.current = null;
      }

      if (premiumSubmitSuccessTimerRef.current) {
        window.clearTimeout(premiumSubmitSuccessTimerRef.current);
        premiumSubmitSuccessTimerRef.current = null;
      }
      if (premiumSubmitFailureTimerRef.current) {
        window.clearTimeout(premiumSubmitFailureTimerRef.current);
        premiumSubmitFailureTimerRef.current = null;
      }
      if (premiumTimingNoticeTimerRef.current) {
        window.clearTimeout(premiumTimingNoticeTimerRef.current);
        premiumTimingNoticeTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!isUploadPicsPage) return;

    let isMounted = true;

    const loadLatestSubmission = async () => {
      setPhotoLoading(true);
      try {
        const response = await fetch(`${API_BASE}/accounts/me/photos/upload/`, {
          method: "GET",
          credentials: "include",
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !isMounted) return;
        setLatestPhotoSubmission(data?.submission || null);
        setRecentPhotoSubmissions(Array.isArray(data?.submissions) ? data.submissions : data?.submission ? [data.submission] : []);
        setPrimaryPhotoSubmissionId(Number(data?.primary_submission_id || 0));
      } catch {
        if (!isMounted) return;
      } finally {
        if (isMounted) {
          setPhotoLoading(false);
        }
      }
    };

    loadLatestSubmission();

    return () => {
      isMounted = false;
    };
  }, [isUploadPicsPage]);

  useEffect(() => {
    if (!isPhotoActionsMenuOpen) return;

    const handlePointerDown = (event) => {
      if (!photoActionsMenuRef.current) return;
      if (photoActionsMenuRef.current.contains(event.target)) return;
      setIsPhotoActionsMenuOpen(false);
    };

    document.addEventListener("mousedown", handlePointerDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
    };
  }, [isPhotoActionsMenuOpen]);

  useEffect(() => {
    if (!isUploadPicsPage) {
      setIsPhotoActionsMenuOpen(false);
    }
  }, [isUploadPicsPage]);

  const toggleInterest = (interest) => {
    setProfileSavedMessage("");
    if (profileError) setProfileError("");
    if (profileFieldErrors.interests) {
      setProfileFieldErrors((prev) => {
        const next = { ...prev };
        delete next.interests;
        return next;
      });
    }
    setProfileForm((prev) => {
      const exists = prev.interests.includes(interest);
      if (exists) {
        return { ...prev, interests: prev.interests.filter((item) => item !== interest) };
      }

      if (prev.interests.length >= 5) {
        setProfileError("You can select up to 5 interests.");
        setProfileFieldErrors((prevErrors) => ({ ...prevErrors, interests: "You can select up to 5 interests." }));
        return prev;
      }

      return { ...prev, interests: [...prev.interests, interest] };
    });
  };

  const addCustomInterest = () => {
    setProfileSavedMessage("");
    if (profileError) setProfileError("");
    if (profileFieldErrors.interests) {
      setProfileFieldErrors((prev) => {
        const next = { ...prev };
        delete next.interests;
        return next;
      });
    }

    const cleanedInterest = customInterestInput.trim().toLowerCase();
    if (!cleanedInterest) {
      setProfileError("Please enter an interest before adding.");
      addInterestButtonRef.current?.animate(
        [
          { transform: "translateX(0)" },
          { transform: "translateX(-5px)" },
          { transform: "translateX(5px)" },
          { transform: "translateX(-4px)" },
          { transform: "translateX(4px)" },
          { transform: "translateX(-2px)" },
          { transform: "translateX(2px)" },
          { transform: "translateX(0)" },
        ],
        { duration: 320, easing: "ease-in-out" }
      );
      return;
    }

    setProfileForm((prev) => {
      const alreadySelected = prev.interests.some(
        (item) => String(item || "").trim().toLowerCase() === cleanedInterest
      );
      if (alreadySelected) {
        setProfileError("This interest is already selected.");
        return prev;
      }

      if (prev.interests.length >= 5) {
        setProfileError("You can select up to 5 interests.");
        setProfileFieldErrors((prevErrors) => ({ ...prevErrors, interests: "You can select up to 5 interests." }));
        return prev;
      }

      return { ...prev, interests: [...prev.interests, cleanedInterest] };
    });

    setCustomInterestInput("");
  };

  const saveProfileInfo = async () => {
    setProfileSavedMessage("");
    setProfileError("");
    setProfileFieldErrors({});
    setProfileSaving(true);

    try {
      await fetch(`${API_BASE}/accounts/csrf/`, {
        method: "GET",
        credentials: "include",
      });

      const csrfToken = getCookieValue("csrftoken");
      const selectedCountry = countryOptions.find((country) => country.isoCode === profileForm.countryCode);
      const selectedState = stateOptions.find((state) => state.isoCode === profileForm.stateCode);
      const selectedCity = cityOptions.find((city) => city.name === profileForm.cityName.trim());
      const formattedCity = selectedCountry && selectedState
        ? `${profileForm.cityName.trim()}, ${selectedState.name}, ${selectedCountry.name}`
        : profileForm.cityName.trim();
      const resolvedLatitude = profileForm.latitude ?? parseCoordinate(selectedCity?.latitude);
      const resolvedLongitude = profileForm.longitude ?? parseCoordinate(selectedCity?.longitude);
      const trimmedSelfDescription = profileForm.selfDescription.trim().slice(0, 250);

      const response = await fetch(`${API_BASE}/accounts/me/profile/`, {
        method: "PATCH",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(csrfToken ? { "X-CSRFToken": csrfToken } : {}),
        },
        body: JSON.stringify({
          username: profileForm.username.trim(),
          display_name: profileForm.displayName.trim(),
          gender: profileForm.gender,
          looking_for: profileForm.lookingFor,
          date_of_birth: profileForm.dateOfBirth || null,
          city: formattedCity,
          latitude: resolvedLatitude,
          longitude: resolvedLongitude,
          interests: profileForm.interests,
          height: profileForm.height,
          hair_color: profileForm.hairColor,
          weight: profileForm.weight,
          smoke: profileForm.smoke,
          body_type: profileForm.bodyType,
          drugs: profileForm.drugs,
          marital_status: profileForm.maritalStatus,
          drink: profileForm.drink,
          children: profileForm.children,
          relation_type: profileForm.relationType,
          religion: profileForm.religion,
          ethnicity: profileForm.ethnicity,
          self_description: trimmedSelfDescription,
          bio: trimmedSelfDescription,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const backendToFrontendField = {
          display_name: "displayName",
          gender: "gender",
          looking_for: "lookingFor",
          date_of_birth: "dateOfBirth",
          city: "cityName",
          interests: "interests",
          height: "height",
          hair_color: "hairColor",
          weight: "weight",
          smoke: "smoke",
          body_type: "bodyType",
          drugs: "drugs",
          marital_status: "maritalStatus",
          drink: "drink",
          children: "children",
          relation_type: "relationType",
          religion: "religion",
          ethnicity: "ethnicity",
          self_description: "selfDescription",
          username: "username",
        };

        const mappedErrors = {};
        Object.entries(backendToFrontendField).forEach(([backendField, frontendField]) => {
          const fieldError = data?.[backendField];
          if (Array.isArray(fieldError) && fieldError.length) {
            mappedErrors[frontendField] = String(fieldError[0]);
          } else if (typeof fieldError === "string" && fieldError.trim()) {
            mappedErrors[frontendField] = fieldError;
          }
        });

        if (Object.keys(mappedErrors).length > 0) {
          setProfileFieldErrors(mappedErrors);
        }

        throw new Error(typeof data?.detail === "string" ? data.detail : "Please fix the highlighted fields.");
      }

      if (typeof data?.username === "string") {
        setProfileForm((prev) => ({ ...prev, username: data.username }));
      }
      if (typeof data?.username_change_count !== "undefined") {
        setUsernameChangeCount(Number(data.username_change_count || 0));
      }
      if (data?.username_next_change_at) {
        const nextChangeDate = new Date(data.username_next_change_at);
        if (!Number.isNaN(nextChangeDate.getTime())) {
          setUsernamePolicyInfo(
            `Username can be changed once for free. Next change after: ${nextChangeDate.toLocaleDateString()}`
          );
        }
      }

      setProfileSavedMessage("Profile information updated successfully.");
      setShowSaveSuccessPopup(true);

      setInitialProfileSnapshot(
        JSON.stringify(
          normalizeProfileSnapshot({
            ...profileForm,
            username: typeof data?.username === "string" ? data.username : profileForm.username,
          })
        )
      );

      if (saveSuccessTimerRef.current) {
        window.clearTimeout(saveSuccessTimerRef.current);
      }
      saveSuccessTimerRef.current = window.setTimeout(() => {
        setShowSaveSuccessPopup(false);
        setProfileSavedMessage("");
        saveSuccessTimerRef.current = null;
        if (typeof onBack === "function") {
          onBack();
        }
      }, 1400);
    } catch (err) {
      setProfileError(err.message || "Unable to save profile details.");
    } finally {
      setProfileSaving(false);
    }
  };

  const requestSaveProfileInfo = () => {
    if (profileSaving || profileLoading) return;

    if (usernameCheckStatus === "checking") {
      setProfileError("Please wait until username check is complete.");
      setProfileFieldErrors((prev) => ({ ...prev, username: "Please wait until username check is complete." }));
      return;
    }

    if (usernameCheckStatus === "taken" || usernameCheckStatus === "invalid") {
      setProfileError(usernameCheckMessage || "Please use a valid and available username.");
      setProfileFieldErrors((prev) => ({ ...prev, username: usernameCheckMessage || "Please use a valid and available username." }));
      return;
    }

    const localErrors = {};
    if (!String(profileForm.username || "").trim()) {
      localErrors.username = "Username is required.";
    }
    if (!String(profileForm.displayName || "").trim()) {
      localErrors.displayName = "Display name is required.";
    }
    if (!String(profileForm.gender || "").trim()) {
      localErrors.gender = "Please select gender.";
    }
    if (!String(profileForm.lookingFor || "").trim()) {
      localErrors.lookingFor = "Please select looking for.";
    }
    if (!String(profileForm.dateOfBirth || "").trim()) {
      localErrors.dateOfBirth = "Date of birth is required.";
    }
    if (!Array.isArray(profileForm.interests) || profileForm.interests.length === 0) {
      localErrors.interests = "Select at least one interest.";
    }

    if (Object.keys(localErrors).length > 0) {
      setProfileFieldErrors(localErrors);
      setProfileError("Please fix the highlighted fields.");
      return;
    }

    setShowSaveConfirm(true);
  };

  const getProfileFieldStyle = (field) => {
    if (!profileFieldErrors[field]) return undefined;
    return {
      borderColor: "#ff6b7b",
      boxShadow: "0 0 0 1px rgba(255, 107, 123, 0.45)",
    };
  };

  const renderProfileFieldError = (field) => {
    if (!profileFieldErrors[field]) return null;
    return <p className="mt-1 text-xs text-[#ff8fa3]">{profileFieldErrors[field]}</p>;
  };

  const confirmSaveProfileInfo = async () => {
    setShowSaveConfirm(false);
    await saveProfileInfo();
  };

  const handleBackAction = () => {
    if (isEditInfoPage && hasUnsavedProfileChanges) {
      setShowUnsavedChangesPopup(true);
      return;
    }

    if (typeof onBack === "function") {
      onBack();
    }
  };

  const handlePhotoSelection = (event) => {
    const selectedFile = event.target.files?.[0];
    if (!selectedFile) {
      setSelectedPhotoName("");
      setPhotoUploadMessage("");
      setPhotoUploadLevel("info");
      setRawPhotoPreview("");
      setCroppedPhotoPreview("");
      setIsCropModalOpen(false);
      return;
    }

    setSelectedPhotoName(selectedFile.name);
    setPhotoUploadMessage("");
    setPhotoUploadLevel("info");
    setCroppedPhotoPreview("");

    const reader = new FileReader();
    reader.onload = () => {
      const source = String(reader.result || "");
      if (!source) return;

      setRawPhotoPreview(source);
      setCropZoom(1);
      setCropOffsetX(0);
      setCropOffsetY(0);

      const image = new Image();
      image.onload = () => {
        setCropMeta({ width: image.naturalWidth, height: image.naturalHeight });
        setIsCropModalOpen(true);
      };
      image.src = source;
    };
    reader.readAsDataURL(selectedFile);
  };

  const openPhotoFilePicker = () => {
    photoFileInputRef.current?.click();
  };

  const applyPhotoCrop = () => {
    if (!rawPhotoPreview || !cropMeta.width || !cropMeta.height) {
      setPhotoUploadMessage("Unable to crop image. Please choose again.");
      setPhotoUploadLevel("error");
      return;
    }

    const imageLeft = (CROP_PREVIEW_SIZE - cropRenderWidth) / 2 + cropOffsetX;
    const imageTop = (CROP_PREVIEW_SIZE - cropRenderHeight) / 2 + cropOffsetY;

    const sourceX = clampValue((-imageLeft) / cropRenderScale, 0, cropMeta.width);
    const sourceY = clampValue((-imageTop) / cropRenderScale, 0, cropMeta.height);
    const sourceWidth = Math.min(CROP_PREVIEW_SIZE / cropRenderScale, cropMeta.width - sourceX);
    const sourceHeight = Math.min(CROP_PREVIEW_SIZE / cropRenderScale, cropMeta.height - sourceY);

    const canvas = document.createElement("canvas");
    canvas.width = CROP_OUTPUT_SIZE;
    canvas.height = CROP_OUTPUT_SIZE;
    const context = canvas.getContext("2d");
    if (!context) {
      setPhotoUploadMessage("Unable to crop image right now.");
      setPhotoUploadLevel("error");
      return;
    }

    const image = new Image();
    image.onload = () => {
      context.drawImage(
        image,
        sourceX,
        sourceY,
        sourceWidth,
        sourceHeight,
        0,
        0,
        CROP_OUTPUT_SIZE,
        CROP_OUTPUT_SIZE
      );

      const preview = canvas.toDataURL("image/jpeg", 0.92);
      setCroppedPhotoPreview(preview);
      setPhotoUploadMessage("Crop applied successfully. You can upload now.");
      setPhotoUploadLevel("success");
      setIsCropModalOpen(false);
    };
    image.src = rawPhotoPreview;
  };

  const uploadPhoto = async () => {
    if (!selectedPhotoName) {
      setPhotoUploadMessage("Please choose a photo first.");
      setPhotoUploadLevel("error");
      return;
    }
    if (!croppedPhotoPreview) {
      setPhotoUploadMessage("Please crop the photo before upload.");
      setPhotoUploadLevel("error");
      return;
    }

    setPhotoUploading(true);
    setPhotoUploadMessage("");

    try {
      await fetch(`${API_BASE}/accounts/csrf/`, {
        method: "GET",
        credentials: "include",
      });

      const csrfToken = getCookieValue("csrftoken");
      const safeFileName = selectedPhotoName.replace(/\s+/g, "-") || "profile-photo.jpg";
      const photoFile = await dataUrlToFile(croppedPhotoPreview, safeFileName);
      const compressedFile = await compressImageFile(photoFile, { maxBytes: MAX_PHOTO_UPLOAD_BYTES });
      const formData = new FormData();
      formData.append("photo", compressedFile);

      const response = await fetch(`${API_BASE}/accounts/me/photos/upload/`, {
        method: "POST",
        credentials: "include",
        headers: {
          ...(csrfToken ? { "X-CSRFToken": csrfToken } : {}),
        },
        body: formData,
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
        throw new Error(detail);
      }

      setLatestPhotoSubmission(data?.submission || null);
      setRecentPhotoSubmissions((prev) => {
        const next = [data?.submission, ...(Array.isArray(prev) ? prev : [])]
          .filter(Boolean)
          .filter((item, index, arr) => {
            const id = Number(item?.id || 0);
            if (!id) return index === arr.findIndex((other) => String(other?.photo || "") === String(item?.photo || ""));
            return index === arr.findIndex((other) => Number(other?.id || 0) === id);
          });
        return next.slice(0, 4);
      });
      if (typeof data?.primary_submission_id !== "undefined") {
        setPrimaryPhotoSubmissionId(Number(data?.primary_submission_id || 0));
      }
      setPhotoUploadMessage("Photo queued for team review. You will get a message. Please wait!");
      setPhotoUploadLevel("success");
      setShowUploadQueuedPopup(true);

      if (uploadQueuedTimerRef.current) {
        window.clearTimeout(uploadQueuedTimerRef.current);
      }
      uploadQueuedTimerRef.current = window.setTimeout(() => {
        setShowUploadQueuedPopup(false);
        uploadQueuedTimerRef.current = null;
        if (typeof onBack === "function") {
          onBack();
        }
      }, 1400);
    } catch (err) {
      setPhotoUploadMessage(err.message || "Unable to upload photo right now.");
      setPhotoUploadLevel("error");
    } finally {
      setPhotoUploading(false);
    }
  };

  const deletePhotoSubmission = async (submissionId) => {
    const normalizedId = Number(submissionId || 0);
    if (!normalizedId || deletingSubmissionId) return;

    setDeletingSubmissionId(normalizedId);
    setIsPhotoActionsMenuOpen(false);
    setPhotoUploadMessage("");

    try {
      await fetch(`${API_BASE}/accounts/csrf/`, {
        method: "GET",
        credentials: "include",
      });

      const csrfToken = getCookieValue("csrftoken");
      const response = await fetch(`${API_BASE}/accounts/me/photos/upload/`, {
        method: "DELETE",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(csrfToken ? { "X-CSRFToken": csrfToken } : {}),
        },
        body: JSON.stringify({ submission_id: normalizedId }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof data?.detail === "string" ? data.detail : "Unable to delete image right now.");
      }

      setLatestPhotoSubmission(data?.submission || null);
      setRecentPhotoSubmissions(Array.isArray(data?.submissions) ? data.submissions : data?.submission ? [data.submission] : []);
      setPrimaryPhotoSubmissionId(Number(data?.primary_submission_id || 0));
      setPhotoUploadMessage("Image deleted successfully.");
      setPhotoUploadLevel("success");
    } catch (err) {
      setPhotoUploadMessage(err.message || "Unable to delete image right now.");
      setPhotoUploadLevel("error");
    } finally {
      setDeletingSubmissionId(null);
    }
  };

  const swapApprovedPhotoSlots = async () => {
    if (!canSwapApprovedSlots || isSwappingPhotoSlots) return;

    const targetPrimary = approvedSubmissionsOldestFirst[1];
    const targetSubmissionId = Number(targetPrimary?.id || 0);
    if (!targetSubmissionId) return;

    setIsSwappingPhotoSlots(true);
    setPhotoUploadMessage("");
    setIsPhotoActionsMenuOpen(false);

    try {
      await fetch(`${API_BASE}/accounts/csrf/`, {
        method: "GET",
        credentials: "include",
      });

      const csrfToken = getCookieValue("csrftoken");
      const response = await fetch(`${API_BASE}/accounts/me/photos/upload/`, {
        method: "PATCH",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(csrfToken ? { "X-CSRFToken": csrfToken } : {}),
        },
        body: JSON.stringify({ submission_id: targetSubmissionId }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof data?.detail === "string" ? data.detail : "Unable to swap photo slots right now.");
      }

      setLatestPhotoSubmission(data?.submission || null);
      setRecentPhotoSubmissions(Array.isArray(data?.submissions) ? data.submissions : data?.submission ? [data.submission] : []);
      setPrimaryPhotoSubmissionId(Number(data?.primary_submission_id || 0));
      setPhotoUploadMessage("Primary photo updated successfully.");
      setPhotoUploadLevel("success");
    } catch (err) {
      setPhotoUploadMessage(err.message || "Unable to swap photo slots right now.");
      setPhotoUploadLevel("error");
    } finally {
      setIsSwappingPhotoSlots(false);
    }
  };

  return (
    <motion.main
      initial={{ opacity: 0, y: 18, scale: 0.995 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
      className="min-h-screen bg-matte bg-grain px-3 pb-8 pt-6 text-white sm:px-4 md:px-8 md:pt-12"
    >
      <motion.section
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.42, delay: 0.04, ease: [0.22, 1, 0.36, 1] }}
        className="mx-auto mt-0 w-full max-w-4xl rounded-xl border border-white/12 bg-black/25 p-4 backdrop-blur-md sm:mt-1 sm:rounded-2xl sm:p-5 md:mt-2 md:p-8"
      >
        <div className="mb-5 flex items-center justify-between gap-3 border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <img loading="lazy" decoding="async" src="/sitelogo.jpeg" alt="Hartsy logo" className="h-10 w-10 rounded-lg object-cover" />
            <p className="font-display text-2xl">Hartsy</p>
          </div>
          <button
            type="button"
            onClick={handleBackAction}
            className="font-accent rounded-lg border border-white/20 px-3 py-1.5 text-sm text-white/75 transition hover:text-white"
          >
            Back
          </button>
        </div>

        {isVerificationPage ? (
          <>
            <h1 className="font-display text-3xl leading-tight sm:text-4xl">
              Hartsy Member Status:{" "}
              <span className={verificationStatus === "submitted" ? "text-emerald-400" : "text-[#ff6b7b]"}>
                {verificationStatus === "submitted" ? "Verified" : "Unverified"}
              </span>
            </h1>
            <p className="mt-3 text-white/70">Become verified to increase trust and improve your match quality.</p>

            <div className="mt-6 rounded-2xl border border-white/12 bg-white/[0.02] p-5">
              <p className="font-accent text-center text-xs uppercase tracking-[0.2em] text-[#9fdcff]">AI Face Verification</p>
              <p className="mx-auto mt-4 max-w-3xl text-center text-white/80">
                Complete a quick liveness check. We will ask you to look straight, turn your head, and blink.
              </p>

              {!isVerificationStarted ? (
                <div className="mt-5 flex flex-col items-center gap-3">
                  <div className="rounded-xl border border-white/10 bg-black/40 px-4 py-3 text-center text-sm text-white/70">
                    Make sure you are in a well-lit area. Keep your face inside the frame.
                  </div>
                  {verificationStatus === "submitted" ? (
                    <div className="rounded-lg border border-emerald-400/40 bg-emerald-400/10 px-4 py-2 text-sm font-semibold text-emerald-200">
                      Verification already completed.
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={startVerificationFlow}
                      className="rounded-lg border border-[#0ab0ff]/45 bg-[#0ab0ff]/15 px-5 py-2 text-sm font-semibold text-[#c9efff] transition hover:bg-[#0ab0ff]/25"
                    >
                      Start Verification
                    </button>
                  )}
                </div>
              ) : (
                <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
                  <div className="relative">
                    <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-black/40 shadow-[0_0_25px_rgba(10,176,255,0.18)]">
                      <video
                        ref={videoRef}
                        autoPlay
                        muted
                        playsInline
                        className="h-[340px] w-full object-cover sm:h-[380px]"
                      />
                      <div className="pointer-events-none absolute inset-0 border border-[#0ab0ff]/40" />

                      {isCameraLoading ? (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/60">
                          <div className="rounded-full border border-[#0ab0ff]/50 bg-[#0ab0ff]/10 px-4 py-2 text-xs uppercase tracking-[0.2em] text-[#bfeaff]">
                            Starting camera...
                          </div>
                        </div>
                      ) : null}

                      {cameraError ? (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/70">
                          <div className="rounded-xl border border-[#ff6b7b]/40 bg-[#3b0c14]/70 px-4 py-3 text-center text-sm text-[#ffb8c3]">
                            {cameraError}
                          </div>
                        </div>
                      ) : null}
                    </div>

                    <div className="mt-3 flex items-center justify-between text-xs text-white/60">
                      <span>{faceStatus || "Waiting for face..."}</span>
                      <span>
                        Step {Math.min(verificationStep + 1, VERIFICATION_STEPS.length)}/{VERIFICATION_STEPS.length}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-white/12 bg-black/30 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-xs uppercase tracking-[0.2em] text-[#9fdcff]">Live Steps</p>
                      <span className="text-xs text-white/60">
                        {Math.round((verificationStep / (VERIFICATION_STEPS.length - 1)) * 100)}% complete
                      </span>
                    </div>

                    <div className="mt-3 h-2 rounded-full bg-white/10">
                      <div
                        className="h-2 rounded-full bg-[#0ab0ff] transition-all duration-300"
                        style={{ width: `${(verificationStep / (VERIFICATION_STEPS.length - 1)) * 100}%` }}
                      />
                    </div>

                    <AnimatePresence mode="wait">
                      <motion.p
                        key={VERIFICATION_STEPS[verificationStep]?.key}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.25 }}
                        className="mt-4 text-lg font-semibold text-white"
                      >
                        {VERIFICATION_STEPS[verificationStep]?.label}
                      </motion.p>
                    </AnimatePresence>

                    {isVerificationComplete ? (
                      <div className="mt-4 rounded-xl border border-emerald-400/40 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-200">
                        Verification successful. Your badge is now active.
                      </div>
                    ) : (
                      <div className="mt-4 space-y-2 text-sm text-white/70">
                        {VERIFICATION_STEPS.slice(0, -1).map((step, index) => (
                          <div key={step.key} className="flex items-center justify-between">
                            <span>{step.label}</span>
                            <span
                              className={
                                index < verificationStep
                                  ? "rounded-full bg-emerald-400/20 px-2 py-0.5 text-[11px] text-emerald-200"
                                  : "rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-white/50"
                              }
                            >
                              {index < verificationStep ? "Done" : "Pending"}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {isVerificationSaving ? (
                      <p className="mt-3 text-xs text-white/60">Saving verification...</p>
                    ) : null}
                    {verificationSaveInfo ? <p className="mt-3 text-xs text-emerald-300">{verificationSaveInfo}</p> : null}
                    {verificationSaveError ? <p className="mt-3 text-xs text-neonRed">{verificationSaveError}</p> : null}

                    <div className="mt-5 flex flex-wrap gap-2">
                      {!isVerificationComplete ? (
                        <button
                          type="button"
                          onClick={resetVerificationFlow}
                          className="rounded-lg border border-white/15 bg-white/5 px-4 py-2 text-sm font-semibold text-white/70 transition hover:bg-white/10"
                        >
                          Stop
                        </button>
                      ) : null}
                      {verificationSaveError ? (
                        <button
                          type="button"
                          onClick={saveVerificationStatus}
                          className="rounded-lg border border-[#0ab0ff]/45 bg-[#0ab0ff]/15 px-4 py-2 text-sm font-semibold text-[#c9efff] transition hover:bg-[#0ab0ff]/25"
                        >
                          Retry Save
                        </button>
                      ) : null}
                      {cameraError ? (
                        <button
                          type="button"
                          onClick={startVerificationFlow}
                          className="rounded-lg border border-[#0ab0ff]/45 bg-[#0ab0ff]/15 px-4 py-2 text-sm font-semibold text-[#c9efff] transition hover:bg-[#0ab0ff]/25"
                        >
                          Retry
                        </button>
                      ) : null}
                      {isVerificationComplete ? (
                        <button
                          type="button"
                          onClick={() => {
                            if (typeof onBack === "function") {
                              onBack();
                            }
                          }}
                          className="rounded-lg border border-emerald-400/50 bg-emerald-400/15 px-4 py-2 text-sm font-semibold text-emerald-200 transition hover:bg-emerald-400/25"
                        >
                          Continue
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="mt-6 grid gap-4 md:grid-cols-2">
              <section className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
                <h2 className="text-xl font-semibold text-white">What does Verified mean?</h2>
                <p className="mt-3 text-white/75">
                  Verified members have successfully completed Hartsy verification checks to establish profile authenticity.
                  It helps others trust that your account belongs to a real person.
                </p>
              </section>

              <section className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
                <h2 className="text-xl font-semibold text-white">Why become Verified?</h2>
                <p className="mt-3 text-white/75">
                  Verification improves safety and reduces fake profiles. It increases confidence when members decide to chat,
                  connect, and meet through the platform.
                </p>
              </section>
            </div>

            <p className="mt-5 text-sm text-white/55">
              Disclaimer: Verified status confirms identity consistency checks but cannot guarantee every personal claim made
              by a user.
            </p>
          </>
        ) : isPremiumPage ? (
          <motion.div
            initial="hidden"
            animate="visible"
            variants={PREMIUM_STAGGER_VARIANTS}
          >
            <style>{`
              @keyframes premiumPriceReveal {
                0% { opacity: 0; transform: translateY(10px) scale(0.94); filter: blur(3px); }
                55% { opacity: 1; transform: translateY(-2px) scale(1.04); filter: blur(0); }
                100% { opacity: 1; transform: translateY(0) scale(1); filter: blur(0); }
              }
              @keyframes premiumPriceAura {
                0% { opacity: 0; transform: scale(0.75); }
                45% { opacity: 0.75; transform: scale(1.04); }
                100% { opacity: 0; transform: scale(1.2); }
              }
              @keyframes premiumContainerPulse {
                0%, 100% { opacity: 0.25; box-shadow: 0 0 18px rgba(232,183,92,0.14) inset; }
                50% { opacity: 0.7; box-shadow: 0 0 28px rgba(232,183,92,0.28) inset; }
              }
              @keyframes premiumSheenSweep {
                0% { transform: translateX(-40%) skewX(-18deg); opacity: 0; }
                16% { opacity: 0.32; }
                100% { transform: translateX(370%) skewX(-18deg); opacity: 0; }
              }
              @keyframes premiumHeadingGlow {
                0%, 100% { text-shadow: 0 0 8px rgba(246,215,155,0.18); }
                50% { text-shadow: 0 0 16px rgba(246,215,155,0.32); }
              }
              @keyframes premiumHintPulse {
                0%, 100% { opacity: 0.62; }
                50% { opacity: 0.95; }
              }
            `}</style>
            <motion.h1
              variants={PREMIUM_LINE_VARIANTS}
              className="font-display text-3xl leading-tight text-[#f6d79b] sm:text-4xl"
              style={{ animation: "premiumHeadingGlow 3.2s ease-in-out infinite" }}
            >
              Hartsy Premium
            </motion.h1>
            <motion.p variants={PREMIUM_LINE_VARIANTS} className="mt-3 text-[#ddc593]">
              Unlock premium visibility and priority conversations.
            </motion.p>

            <motion.div variants={PREMIUM_LINE_VARIANTS} className="relative mt-4 overflow-hidden rounded-[1.75rem] border border-[#8f6a25]/55 bg-[linear-gradient(155deg,rgba(7,7,9,0.97),rgba(22,16,9,0.96))] p-5 shadow-[0_0_28px_rgba(176,128,42,0.2)] sm:p-6">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-[1.75rem] border border-[#f2cc83]/25"
                style={{ animation: "premiumContainerPulse 3.4s ease-in-out infinite" }}
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -left-1/3 top-0 h-full w-1/3 bg-gradient-to-r from-transparent via-[#f6d79b]/25 to-transparent"
                style={{ animation: "premiumSheenSweep 4.2s ease-in-out 0.4s infinite" }}
              />

              <motion.div variants={PREMIUM_LINE_VARIANTS} className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative grid w-[220px] grid-cols-2 rounded-full border border-[#6d5220]/75 bg-black/55 p-1">
                  <span
                    className="pointer-events-none absolute bottom-1 left-1 top-1 w-[calc(50%-4px)] rounded-full border border-[#ab7b2f]/75 bg-[linear-gradient(120deg,#f7d98f,#c89437)] shadow-[0_0_16px_rgba(245,197,104,0.32)] transition-transform duration-300"
                    style={{
                      transform: premiumBillingCycle === "monthly" ? "translateX(0%)" : "translateX(100%)",
                      transitionDuration: "520ms",
                      transitionTimingFunction: "cubic-bezier(0.18,0.92,0.2,1)",
                    }}
                  />
                  {[
                    { key: "monthly", label: "Monthly" },
                    { key: "annual", label: "Annually" },
                  ].map((cycle) => {
                    const isActive = premiumBillingCycle === cycle.key;
                    return (
                      <button
                        key={cycle.key}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => setPremiumBillingCycle(cycle.key)}
                        className="relative z-10 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors duration-300"
                        style={{
                          color: isActive ? "#2f2209" : "#d1b06f",
                        }}
                      >
                        {cycle.label}
                      </button>
                    );
                  })}
                </div>
                <motion.p
                  variants={PREMIUM_LINE_VARIANTS}
                  className="text-xs uppercase tracking-[0.12em] text-[#d1b06f]/80"
                  style={{ animation: "premiumHintPulse 2.2s ease-in-out infinite" }}
                >
                  No hidden fees
                </motion.p>
              </motion.div>

              <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(240px,300px)_1fr]">
                <motion.div
                  variants={PREMIUM_LINE_VARIANTS}
                  whileHover={{ y: -3, boxShadow: "0 0 24px rgba(244,198,108,0.18)" }}
                  transition={{ type: "spring", stiffness: 260, damping: 22 }}
                  className="rounded-2xl border border-[#7f5e27]/70 bg-black/35 p-4 sm:p-5"
                >
                  <motion.p variants={PREMIUM_LINE_VARIANTS} className="text-xs uppercase tracking-[0.1em] text-[#b89249]">
                    {premiumBillingCycle === "monthly" ? "Billed Monthly" : "Billed Annually"}
                  </motion.p>
                  {premiumBillingCycle === "annual" ? (
                    <motion.p
                      variants={PREMIUM_LINE_VARIANTS}
                      className="mt-2 inline-flex w-fit items-center rounded-full border border-[#ff768f]/60 bg-[linear-gradient(120deg,rgba(255,118,143,0.18),rgba(180,28,62,0.14))] px-3 py-1 text-[11px] font-semibold tracking-[0.04em] text-[#ffc5d2] shadow-[0_0_16px_rgba(255,118,143,0.2)]"
                    >
                      Save 25%
                    </motion.p>
                  ) : null}
                  <div className="relative mt-2">
                    <span
                      key={`premium-price-aura-${premiumBillingCycle}`}
                      className="pointer-events-none absolute -inset-x-3 -inset-y-2 rounded-xl"
                      style={{
                        background: "radial-gradient(ellipse at center, rgba(247,217,143,0.42) 0%, rgba(247,217,143,0) 70%)",
                        filter: "blur(10px)",
                        animation: "premiumPriceAura 620ms ease-out",
                      }}
                    />
                    <p
                      key={`premium-price-${premiumBillingCycle}`}
                      className="relative text-4xl font-black leading-none text-[#f7d98f] sm:text-5xl"
                      style={{
                        textShadow: "0 0 18px rgba(245,205,120,0.3)",
                        animation: "premiumPriceReveal 560ms cubic-bezier(0.22,1,0.36,1)",
                      }}
                    >
                      {premiumBillingCycle === "annual" ? (
                        <span className="inline-flex items-end gap-2 sm:gap-3">
                          <span className="text-xl font-bold text-[#ff839e] line-through sm:text-2xl">INR 999/-</span>
                          <span>INR 899/-</span>
                        </span>
                      ) : (
                        <span>INR 129/-</span>
                      )}
                    </p>
                  </div>
                  <motion.p variants={PREMIUM_LINE_VARIANTS} className="mt-2 text-sm text-[#d7bd89]">
                    {premiumBillingCycle === "monthly"
                      ? "Great for trying premium boost this month."
                      : "Best value plan with long-term visibility."}
                  </motion.p>
                  <p className="mt-2">
                    <span className={NO_REFUND_BADGE_CLASS}>No refund</span>
                  </p>
                  <motion.button
                    variants={PREMIUM_LINE_VARIANTS}
                    whileHover={{ y: -1.5, scale: 1.02, boxShadow: "0 0 22px rgba(246,215,155,0.3)" }}
                    whileTap={{ scale: 0.985 }}
                    type="button"
                    onClick={openPremiumCheckout}
                    className="mt-5 w-full rounded-xl border border-[#9e7530] bg-[linear-gradient(120deg,#201305,#0f0b07)] px-4 py-2.5 text-sm font-bold text-[#f6d79b] transition hover:brightness-110"
                  >
                    {isPremiumMember ? "Extend Premium" : "Get Hartsy Premium"}
                  </motion.button>
                </motion.div>

                <motion.div
                  variants={PREMIUM_LINE_VARIANTS}
                  whileHover={{ y: -3, boxShadow: "0 0 24px rgba(244,198,108,0.14)" }}
                  transition={{ type: "spring", stiffness: 260, damping: 22 }}
                  className="rounded-2xl border border-[#6f5325]/55 bg-black/30 p-4 sm:p-5"
                >
                  <motion.p variants={PREMIUM_LINE_VARIANTS} className="text-sm font-semibold uppercase tracking-[0.1em] text-[#e7c782]">
                    Features
                  </motion.p>
                  <motion.ul variants={PREMIUM_STAGGER_VARIANTS} className="mt-3 space-y-2 text-sm text-[#f1e1bb]">
                    {PREMIUM_FEATURE_LINES.map((featureLine) => (
                      <motion.li
                        key={featureLine}
                        variants={PREMIUM_LINE_VARIANTS}
                        whileHover={{ x: 4, color: "#ffe8b8" }}
                        transition={{ type: "spring", stiffness: 300, damping: 24 }}
                      >
                        - {featureLine}
                      </motion.li>
                    ))}
                  </motion.ul>
                </motion.div>
              </div>

              {latestPremiumSubmission && latestPremiumSubmission.status !== "approved" ? (
                <div className="mt-4 rounded-xl border border-[#7b5a27]/65 bg-[#120d08]/85 px-3 py-2.5">
                  <p className="text-xs uppercase tracking-[0.11em] text-[#d3b374]">My Subscription Request</p>
                  <p className="mt-1 text-sm font-semibold text-[#f6d79b]">Status: {premiumSubmissionStatusLabel || "Waiting / Pending"}</p>
                  <p className="mt-1 text-xs text-[#dfc79a]">
                    Transaction ID: {latestPremiumSubmission.transaction_id || "-"} | Amount: INR {latestPremiumSubmission.amount_inr || 0}/-
                  </p>
                  {latestPremiumSubmission.status === "pending" ? (
                    <p className="mt-1 text-xs text-[#e8d4ac]">Wait for short time, we are verifying your payment.</p>
                  ) : null}
                  {latestPremiumSubmission.status === "rejected" && latestPremiumSubmission.admin_note ? (
                    <p className="mt-1 text-xs text-[#ffcfcf]">Reason: {latestPremiumSubmission.admin_note}</p>
                  ) : null}
                </div>
              ) : null}

              <div className="mt-4 rounded-xl border border-[#7b5a27]/65 bg-[#120d08]/85 px-3 py-3">
                <p className="text-xs uppercase tracking-[0.11em] text-[#d3b374]">My Subscriptions</p>
                {premiumSubscriptionHistory.length === 0 ? (
                  <p className="mt-2 text-xs text-[#dfc79a]">No subscription history yet.</p>
                ) : (
                  <div className="mt-2 space-y-2">
                    {paginatedPremiumSubscriptionHistory.map((item) => {
                      const lifecycleStatus = String(item?.lifecycle_status || "ended").toLowerCase() === "active" ? "active" : "ended";
                      return (
                        <article
                          key={`premium-history-${item.id}`}
                          className="rounded-lg border px-2.5 py-2"
                          style={
                            lifecycleStatus === "active"
                              ? {
                                  borderColor: "rgba(109,242,190,0.42)",
                                  background: "rgba(18,50,38,0.38)",
                                }
                              : {
                                  borderColor: "rgba(255,179,120,0.35)",
                                  background: "rgba(60,34,15,0.32)",
                                }
                          }
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-[#f6d79b]">
                              {String(item?.billing_cycle || "monthly").toLowerCase() === "annual" ? "Annual" : "Monthly"} Plan
                            </p>
                            <span
                              className="inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em]"
                              style={
                                lifecycleStatus === "active"
                                  ? {
                                      borderColor: "rgba(109,242,190,0.55)",
                                      color: "#b7ffe3",
                                      background: "rgba(109,242,190,0.14)",
                                    }
                                  : {
                                      borderColor: "rgba(255,179,120,0.5)",
                                      color: "#ffd9bc",
                                      background: "rgba(255,179,120,0.14)",
                                    }
                              }
                            >
                              {lifecycleStatus}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-[#dfc79a]">Amount: INR {Number(item?.amount_inr || 0)}/-</p>
                          <p className="mt-1 text-xs text-[#dfc79a]">
                            Active from {formatSubscriptionDate(item?.activated_at)} till {formatSubscriptionDate(item?.expires_at)}
                          </p>
                        </article>
                      );
                    })}

                    {premiumHistoryTotalPages > 1 ? (
                      <div className="mt-2 flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPremiumHistoryPage((prevPage) => Math.max(1, prevPage - 1))}
                          disabled={premiumHistoryPage === 1}
                          className="rounded border border-[#9f7730]/45 bg-[#1a1209] px-1.5 py-0.5 text-[10px] text-[#f6d79b] disabled:opacity-40"
                        >
                          Prev
                        </button>
                        {Array.from({ length: premiumHistoryTotalPages }, (_, index) => index + 1).map((pageNumber) => {
                          const isActive = pageNumber === premiumHistoryPage;
                          return (
                            <button
                              key={`premium-history-page-${pageNumber}`}
                              type="button"
                              onClick={() => setPremiumHistoryPage(pageNumber)}
                              className="h-5 min-w-5 rounded-full border text-[10px]"
                              style={{
                                borderColor: isActive ? "rgba(245,210,138,0.65)" : "rgba(255,255,255,0.2)",
                                color: isActive ? "#f6d79b" : "rgba(255,255,255,0.75)",
                                background: isActive ? "rgba(245,210,138,0.12)" : "rgba(255,255,255,0.03)",
                              }}
                            >
                              {pageNumber}
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() =>
                            setPremiumHistoryPage((prevPage) => Math.min(premiumHistoryTotalPages, prevPage + 1))
                          }
                          disabled={premiumHistoryPage === premiumHistoryTotalPages}
                          className="rounded border border-[#9f7730]/45 bg-[#1a1209] px-1.5 py-0.5 text-[10px] text-[#f6d79b] disabled:opacity-40"
                        >
                          Next
                        </button>
                      </div>
                    ) : null}
                  </div>
                )}
              </div>

              <AnimatePresence>
                {isPremiumCheckoutOpen ? (
                  <motion.div
                    className="absolute inset-0 z-[180] flex items-start justify-center overflow-y-auto bg-black/70 px-3 py-4 backdrop-blur-sm sm:px-4 sm:py-5"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    onClick={closePremiumCheckout}
                  >
                    <motion.section
                      initial={{ opacity: 0, y: 28, scale: 0.96, filter: "blur(2.5px)" }}
                      animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
                      exit={{ opacity: 0, y: 14, scale: 0.98, filter: "blur(2px)" }}
                      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                      onClick={(event) => event.stopPropagation()}
                      className="my-1 w-full max-w-3xl rounded-2xl border border-[#7a5b2a]/70 bg-[linear-gradient(145deg,rgba(10,9,7,0.97),rgba(25,17,10,0.97))] p-5 shadow-[0_0_35px_rgba(176,128,42,0.28)] sm:p-6"
                    >
                      <motion.div
                        variants={PREMIUM_STAGGER_VARIANTS}
                        initial="hidden"
                        animate="visible"
                        className="flex flex-wrap items-center justify-between gap-2"
                      >
                        <motion.p variants={PREMIUM_LINE_VARIANTS} className="text-xs uppercase tracking-[0.12em] text-[#d3b374]">
                          Select Payment Method
                        </motion.p>
                        <div className="flex items-center gap-2">
                          <motion.p variants={PREMIUM_LINE_VARIANTS} className="rounded-full border border-[#87642d]/65 bg-[#1b140b] px-2.5 py-1 text-[11px] font-semibold text-[#f3d48f]">
                            Amount: {checkoutAmountLabel}
                          </motion.p>
                          <span className={NO_REFUND_BADGE_CLASS}>No refund</span>
                          <button
                            type="button"
                            onClick={closePremiumCheckout}
                            aria-label="Close checkout"
                            className="rounded-lg border border-[#8a6530]/65 bg-[#1a1209] px-2.5 py-1 text-sm font-semibold text-[#f3d48f] transition hover:brightness-110"
                          >
                            x
                          </button>
                        </div>
                      </motion.div>

                      {showPremiumTimingNotice ? (
                        <motion.div
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -4 }}
                          transition={{ duration: 0.22 }}
                          className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/55 backdrop-blur-sm"
                        >
                          <div className="max-w-md rounded-xl border border-[#f5d28a]/70 bg-[#2a200d]/95 px-4 py-3 text-center text-xs text-[#f5d28a] shadow-[0_0_18px_rgba(245,210,138,0.25)]">
                            Your premium perks will get approved on working times i.e 9:00 AM - 10 PM*
                          </div>
                        </motion.div>
                      ) : null}

                      <motion.div
                        variants={PREMIUM_STAGGER_VARIANTS}
                        initial="hidden"
                        animate="visible"
                        className="mt-4 grid gap-4 sm:grid-cols-2"
                      >
                        <motion.button
                          type="button"
                          variants={PREMIUM_LINE_VARIANTS}
                          onClick={() => selectPremiumPayment("gpay")}
                          className={`rounded-xl border px-4 py-4 text-left transition hover:brightness-110 ${
                            selectedPremiumPayment === "gpay"
                              ? "border-[#0ab0ff]/70 bg-[linear-gradient(135deg,rgba(10,176,255,0.18),rgba(10,176,255,0.08))]"
                              : "border-white/15 bg-black/30"
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <p className="text-sm font-semibold text-white">GPay</p>
                            <span className="rounded-full border border-[#0ab0ff]/60 bg-[#0ab0ff]/12 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#bfeaff]">
                              Recommended
                            </span>
                          </div>
                          <p className="mt-2 text-xs text-white/70">
                            Pay via GPay UPI and submit transaction ID for verification.
                          </p>
                        </motion.button>
                        <motion.button
                          type="button"
                          variants={PREMIUM_LINE_VARIANTS}
                          onClick={() => selectPremiumPayment("paypal")}
                          className={`rounded-xl border px-4 py-4 text-left transition hover:brightness-110 ${
                            selectedPremiumPayment === "paypal"
                              ? "border-[#f5d28a]/70 bg-[linear-gradient(135deg,rgba(245,210,138,0.18),rgba(245,210,138,0.08))]"
                              : "border-white/15 bg-black/30"
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <p className="text-sm font-semibold text-white">PayPal</p>
                            <span className="rounded-full border border-[#f5d28a]/60 bg-[#f5d28a]/12 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#f6d79b]">
                              Global
                            </span>
                          </div>
                          <p className="mt-2 text-xs text-white/70">
                            Send payment to the handle and submit transaction ID.
                          </p>
                        </motion.button>
                      </motion.div>

                      {selectedPremiumPayment ? (
                        <div className="mt-5 rounded-xl border border-[#6b4f23]/60 bg-black/35 p-5">
                          <AnimatePresence mode="wait" initial={false}>
                            {selectedPremiumPayment === "gpay" ? (
                              <motion.div
                                key="premium-checkout-gpay"
                                initial={{ opacity: 0, y: 12, filter: "blur(2px)" }}
                                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                                exit={{ opacity: 0, y: -8, filter: "blur(2px)" }}
                                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                                className="flex flex-col items-center gap-4 text-center pt-1"
                              >
                              <p className="text-sm font-semibold text-[#f6d79b]">GPay</p>
                              <p className="text-xs text-[#d6bd90]">Scan the QR or send to UPI ID. Amount shown below.</p>
                              <p className="mt-1 inline-flex rounded-full border border-[#87642d]/60 bg-[#1b140b] px-2 py-0.5 text-[11px] font-semibold text-[#f2cf88]">
                                Amount to Pay: {gpayAmountLabel}
                              </p>
                              <img
                                src={premiumQrImage}
                                alt="GPay QR"
                                className="mt-2 h-40 w-40 rounded-xl border border-[#87642d]/60 object-contain shadow-[0_0_18px_rgba(245,210,138,0.25)]"
                              />
                              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#86642b]/60 bg-[#150f08] px-3 py-2">
                                <span className="text-sm font-semibold text-[#ffe4ab]">{gpayUpiId}</span>
                                <button
                                  type="button"
                                  onClick={copyGpayAddress}
                                  className="ml-auto rounded-md border border-[#9d7230] bg-[#241809] px-2.5 py-1 text-xs font-semibold text-[#f0cd87] transition hover:brightness-110"
                                >
                                  {gpayCopied ? "Copied" : "Copy"}
                                </button>
                              </div>
                              <form onSubmit={submitPremiumTransaction} className="mt-2 w-full space-y-2.5 rounded-lg border border-[#87642d]/55 bg-[#140e08]/90 p-3">
                                <label htmlFor="premium-gpay-transaction-id" className="block text-xs font-semibold uppercase tracking-[0.08em] text-[#e6c985]">
                                  Enter Transaction ID:
                                </label>
                                <p>
                                  <span className={NO_REFUND_BADGE_CLASS}>No refund after payment submission</span>
                                </p>
                                <input
                                  id="premium-gpay-transaction-id"
                                  type="text"
                                  value={premiumTransactionId}
                                  onChange={(event) => {
                                    setPremiumTransactionId(event.target.value);
                                    if (premiumSubmissionError) setPremiumSubmissionError("");
                                  }}
                                  placeholder="e.g. GPay-4DF667A"
                                  autoComplete="off"
                                  className="w-full rounded-md border border-[#8d6830]/70 bg-black/30 px-3 py-2 text-sm text-[#f6d79b] outline-none transition placeholder:text-[#aa9469]/75 focus:border-[#d5ad5f]"
                                />
                                <button
                                  type="submit"
                                  disabled={isPremiumSubmitting || hasPendingPremiumSubmission}
                                  className="rounded-lg border border-[#a77c33] bg-[linear-gradient(120deg,#2a1a08,#120c06)] px-4 py-2 text-sm font-semibold text-[#f5d593] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-65"
                                >
                                  {hasPendingPremiumSubmission ? "Already Pending" : isPremiumSubmitting ? "Submitting..." : "Submit"}
                                </button>
                                {premiumSubmissionError ? (
                                  <p className="text-xs text-[#ffc9c9]">{premiumSubmissionError}</p>
                                ) : null}
                                {premiumSubmissionInfo ? (
                                  <p className="text-xs text-[#e6c985]">{premiumSubmissionInfo}</p>
                                ) : null}
                              </form>
                            </motion.div>
                            ) : selectedPremiumPayment === "paypal" ? (
                              <motion.div
                                key="premium-checkout-paypal"
                                initial={{ opacity: 0, y: 12, filter: "blur(2px)" }}
                                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                                exit={{ opacity: 0, y: -8, filter: "blur(2px)" }}
                                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                              >
                              <p className="text-sm font-semibold text-[#f6d79b]">PayPal Address</p>
                              <p className="mt-1 inline-flex rounded-full border border-[#87642d]/60 bg-[#1b140b] px-2 py-0.5 text-[11px] font-semibold text-[#f2cf88]">
                                Amount to Pay: {paypalAmountLabel}
                              </p>
                              <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-[#86642b]/60 bg-[#150f08] px-3 py-2">
                                <span className="text-base font-semibold text-[#ffe4ab]">@BhaviinModh</span>
                                <button
                                  type="button"
                                  onClick={copyPaypalAddress}
                                  className="ml-auto rounded-md border border-[#9d7230] bg-[#241809] px-2.5 py-1 text-xs font-semibold text-[#f0cd87] transition hover:brightness-110"
                                >
                                  {paypalCopied ? "Copied" : "Copy"}
                                </button>
                              </div>
                              <p className="mt-2 text-xs text-[#d6bd90]">
                                Send payment to this PayPal handle and keep transaction proof for verification.
                              </p>

                              <form onSubmit={submitPremiumTransaction} className="mt-4 space-y-2.5 rounded-lg border border-[#87642d]/55 bg-[#140e08]/90 p-3">
                                <label htmlFor="premium-paypal-transaction-id" className="block text-xs font-semibold uppercase tracking-[0.08em] text-[#e6c985]">
                                  Enter Transaction ID:
                                </label>
                                <p>
                                  <span className={NO_REFUND_BADGE_CLASS}>No refund after payment submission</span>
                                </p>
                                <input
                                  id="premium-paypal-transaction-id"
                                  type="text"
                                  value={premiumTransactionId}
                                  onChange={(event) => {
                                    setPremiumTransactionId(event.target.value);
                                    if (premiumSubmissionError) setPremiumSubmissionError("");
                                  }}
                                  placeholder="e.g. PP-4DF667A"
                                  autoComplete="off"
                                  className="w-full rounded-md border border-[#8d6830]/70 bg-black/30 px-3 py-2 text-sm text-[#f6d79b] outline-none transition placeholder:text-[#aa9469]/75 focus:border-[#d5ad5f]"
                                />
                                <button
                                  type="submit"
                                  disabled={isPremiumSubmitting || hasPendingPremiumSubmission}
                                  className="rounded-lg border border-[#a77c33] bg-[linear-gradient(120deg,#2a1a08,#120c06)] px-4 py-2 text-sm font-semibold text-[#f5d593] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-65"
                                >
                                  {hasPendingPremiumSubmission ? "Already Pending" : isPremiumSubmitting ? "Submitting..." : "Submit"}
                                </button>
                                {premiumSubmissionError ? (
                                  <p className="text-xs text-[#ffc9c9]">{premiumSubmissionError}</p>
                                ) : null}
                                {premiumSubmissionInfo ? (
                                  <p className="text-xs text-[#e6c985]">{premiumSubmissionInfo}</p>
                                ) : null}
                              </form>
                            </motion.div>
                            ) : null}
                          </AnimatePresence>
                        </div>
                      ) : null}
                    </motion.section>
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </motion.div>
          </motion.div>
        ) : isMySubscriptionsPage ? (
          <>
            <h1 className="font-display text-3xl leading-tight sm:text-4xl text-[#f6d79b]">My Subscriptions</h1>
            <p className="mt-3 text-[#ddc593]">Your premium plan history and current status.</p>

            {latestPremiumSubmission && latestPremiumSubmission.status !== "approved" ? (
              <div className="mt-4 rounded-xl border border-[#7b5a27]/65 bg-[#120d08]/85 px-3 py-2.5">
                <p className="text-xs uppercase tracking-[0.11em] text-[#d3b374]">Pending Verification</p>
                <p className="mt-1 text-sm font-semibold text-[#f6d79b]">Status: {premiumSubmissionStatusLabel || "Waiting / Pending"}</p>
                <p className="mt-1 text-xs text-[#dfc79a]">
                  Transaction ID: {latestPremiumSubmission.transaction_id || "-"} | Amount: INR {latestPremiumSubmission.amount_inr || 0}/-
                </p>
                <p className="mt-1 text-xs text-[#e8d4ac]">Wait for short time, we are verifying your payment.</p>
              </div>
            ) : null}

            <div className="mt-4 rounded-xl border border-[#7b5a27]/65 bg-[#120d08]/85 px-3 py-3">
              <p className="text-xs uppercase tracking-[0.11em] text-[#d3b374]">Subscription History</p>
              {premiumSubscriptionHistory.length === 0 ? (
                <p className="mt-2 text-xs text-[#dfc79a]">No active or past subscription found.</p>
              ) : (
                <div className="mt-2 space-y-2">
                  {paginatedPremiumSubscriptionHistory.map((item) => {
                    const lifecycleStatus = String(item?.lifecycle_status || "ended").toLowerCase() === "active" ? "active" : "ended";
                    return (
                      <article
                        key={`my-subscription-${item.id}`}
                        className="rounded-lg border px-2.5 py-2"
                        style={
                          lifecycleStatus === "active"
                            ? {
                                borderColor: "rgba(109,242,190,0.42)",
                                background: "rgba(18,50,38,0.38)",
                              }
                            : {
                                borderColor: "rgba(255,179,120,0.35)",
                                background: "rgba(60,34,15,0.32)",
                              }
                        }
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-[#f6d79b]">
                            {String(item?.billing_cycle || "monthly").toLowerCase() === "annual" ? "Annual" : "Monthly"} Plan
                          </p>
                          <span
                            className="inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em]"
                            style={
                              lifecycleStatus === "active"
                                ? {
                                    borderColor: "rgba(109,242,190,0.55)",
                                    color: "#b7ffe3",
                                    background: "rgba(109,242,190,0.14)",
                                  }
                                : {
                                    borderColor: "rgba(255,179,120,0.5)",
                                    color: "#ffd9bc",
                                    background: "rgba(255,179,120,0.14)",
                                  }
                            }
                          >
                            {lifecycleStatus}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-[#dfc79a]">Amount: INR {Number(item?.amount_inr || 0)}/-</p>
                        <p className="mt-1 text-xs text-[#dfc79a]">
                          Active from {formatSubscriptionDate(item?.activated_at)} till {formatSubscriptionDate(item?.expires_at)}
                        </p>
                      </article>
                    );
                  })}

                  {premiumHistoryTotalPages > 1 ? (
                    <div className="mt-2 flex items-center justify-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPremiumHistoryPage((prevPage) => Math.max(1, prevPage - 1))}
                        disabled={premiumHistoryPage === 1}
                        className="rounded border border-[#9f7730]/45 bg-[#1a1209] px-1.5 py-0.5 text-[10px] text-[#f6d79b] disabled:opacity-40"
                      >
                        Prev
                      </button>
                      {Array.from({ length: premiumHistoryTotalPages }, (_, index) => index + 1).map((pageNumber) => {
                        const isActive = pageNumber === premiumHistoryPage;
                        return (
                          <button
                            key={`my-subscription-history-page-${pageNumber}`}
                            type="button"
                            onClick={() => setPremiumHistoryPage(pageNumber)}
                            className="h-5 min-w-5 rounded-full border text-[10px]"
                            style={{
                              borderColor: isActive ? "rgba(245,210,138,0.65)" : "rgba(255,255,255,0.2)",
                              color: isActive ? "#f6d79b" : "rgba(255,255,255,0.75)",
                              background: isActive ? "rgba(245,210,138,0.12)" : "rgba(255,255,255,0.03)",
                            }}
                          >
                            {pageNumber}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() =>
                          setPremiumHistoryPage((prevPage) => Math.min(premiumHistoryTotalPages, prevPage + 1))
                        }
                        disabled={premiumHistoryPage === premiumHistoryTotalPages}
                        className="rounded border border-[#9f7730]/45 bg-[#1a1209] px-1.5 py-0.5 text-[10px] text-[#f6d79b] disabled:opacity-40"
                      >
                        Next
                      </button>
                    </div>
                  ) : null}
                </div>
              )}
            </div>
          </>
        ) : isEditInfoPage ? (
          <>
            <h1 className="font-display text-3xl leading-tight sm:text-4xl">Edit Personal Information</h1>
            <p className="mt-3 text-white/70">Keep your profile updated so matches can find the real you.</p>

            {showUnsavedChangesPopup ? (
              <div className="fixed inset-0 z-[220] flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm">
                <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0b0b12]/95 p-5 shadow-[0_0_36px_rgba(0,0,0,0.45)]">
                  <p className="font-display text-2xl text-white">You haven't saved the changes!</p>
                  <div className="mt-4 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowUnsavedChangesPopup(false);
                        requestSaveProfileInfo();
                      }}
                      className="rounded-lg border border-[#9fdcff]/40 bg-[#0ab0ff]/20 px-4 py-2 text-sm font-semibold text-[#d8f1ff] transition hover:bg-[#0ab0ff]/30"
                    >
                      Save Changes
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowUnsavedChangesPopup(false)}
                      className="rounded-lg border border-white/20 bg-white/5 px-4 py-2 text-sm font-semibold text-white/80 transition hover:bg-white/10"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              </div>
            ) : null}

            {profileLoading ? (
              <div className="fixed inset-0 z-[210] flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm">
                <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#0b0b12]/95 p-6 text-center shadow-[0_0_36px_rgba(0,0,0,0.45)]">
                  <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-[#f5d28a]/45 bg-[#1a1209]">
                    <div className="h-10 w-10 animate-spin rounded-full border-2 border-[#f5d28a]/70 border-t-transparent" />
                  </div>
                  <p className="mt-4 font-display text-2xl text-[#f6d79b]">Hartsy</p>
                  <p className="mt-1 text-sm text-white/70">Loading your profile details...</p>
                </div>
              </div>
            ) : null}

            <div className="mt-6 grid gap-4 rounded-2xl border border-white/12 bg-white/[0.02] p-4 sm:p-5">
              {profileError ? <p className="text-sm text-[#ff6b7b]">{profileError}</p> : null}

              <label className="text-sm text-white/80">
                Username
                <input
                  type="text"
                  value={profileForm.username}
                  onChange={(event) => handleProfileFieldChange("username", event.target.value.toLowerCase())}
                  className="mt-1 w-full rounded-lg border border-white/15 bg-black/25 px-3 py-2 text-sm text-white outline-none transition focus:border-neonBlue"
                  style={getProfileFieldStyle("username")}
                  placeholder="Your unique username"
                />
                <p className="mt-1 text-xs text-[#ffd5e8]">{usernamePolicyInfo || "Username can be changed once for free. Next change available after 2 weeks."}</p>
                {renderProfileFieldError("username")}
                {usernameCheckMessage ? (
                  <p
                    className="mt-1 text-xs"
                    style={{
                      color:
                        usernameCheckStatus === "available"
                          ? "#6df2be"
                          : usernameCheckStatus === "checking"
                            ? "#9fdcff"
                            : "#ff8fa3",
                    }}
                  >
                    {usernameCheckMessage}
                  </p>
                ) : null}
              </label>

              <label className="text-sm text-white/80">
                Display Name
                <input
                  type="text"
                  value={profileForm.displayName}
                  onChange={(event) => handleProfileFieldChange("displayName", event.target.value)}
                  className="mt-1 w-full rounded-lg border border-white/15 bg-black/25 px-3 py-2 text-sm text-white outline-none transition focus:border-neonBlue"
                  style={getProfileFieldStyle("displayName")}
                  placeholder="Your public profile name"
                />
                {renderProfileFieldError("displayName")}
              </label>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="text-sm text-white/80">
                  Gender
                  <select
                    value={profileForm.gender}
                    onChange={(event) => handleProfileFieldChange("gender", event.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-black/25 px-3 py-2 text-sm text-white outline-none transition focus:border-neonBlue"
                    style={getProfileFieldStyle("gender")}
                  >
                    <option value="">Select</option>
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                    <option value="other">Other</option>
                  </select>
                  {renderProfileFieldError("gender")}
                </label>

                <label className="text-sm text-white/80">
                  Looking For
                  <select
                    value={profileForm.lookingFor}
                    onChange={(event) => handleProfileFieldChange("lookingFor", event.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-black/25 px-3 py-2 text-sm text-white outline-none transition focus:border-neonBlue"
                    style={getProfileFieldStyle("lookingFor")}
                  >
                    <option value="">Select</option>
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                    <option value="everyone">Everyone</option>
                  </select>
                  {renderProfileFieldError("lookingFor")}
                </label>
              </div>

              <label className="text-sm text-white/80">
                Date of Birth
                <input
                  type="date"
                  value={profileForm.dateOfBirth}
                  onChange={(event) => handleProfileFieldChange("dateOfBirth", event.target.value)}
                  className="mt-1 w-full rounded-lg border border-white/15 bg-black/25 px-3 py-2 text-sm text-white outline-none transition focus:border-neonBlue"
                  style={getProfileFieldStyle("dateOfBirth")}
                />
                {renderProfileFieldError("dateOfBirth")}
              </label>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <label className="text-sm text-white/80">
                  Country
                  <select
                    value={profileForm.countryCode}
                    onChange={(event) => {
                      handleProfileFieldChange("countryCode", event.target.value);
                      handleProfileFieldChange("stateCode", "");
                      handleProfileFieldChange("cityName", "");
                      handleProfileFieldChange("latitude", null);
                      handleProfileFieldChange("longitude", null);
                    }}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-black/25 px-3 py-2 text-sm text-white outline-none transition focus:border-neonBlue"
                    style={getProfileFieldStyle("countryCode")}
                  >
                    <option value="">Select country</option>
                    {countryOptions.map((country) => (
                      <option key={country.isoCode} value={country.isoCode}>{country.name}</option>
                    ))}
                  </select>
                  {renderProfileFieldError("countryCode")}
                </label>

                <label className="text-sm text-white/80">
                  State
                  <select
                    value={profileForm.stateCode}
                    disabled={!profileForm.countryCode}
                    onChange={(event) => {
                      handleProfileFieldChange("stateCode", event.target.value);
                      handleProfileFieldChange("cityName", "");
                      handleProfileFieldChange("latitude", null);
                      handleProfileFieldChange("longitude", null);
                    }}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-black/25 px-3 py-2 text-sm text-white outline-none transition focus:border-neonBlue disabled:cursor-not-allowed disabled:opacity-60"
                    style={getProfileFieldStyle("stateCode")}
                  >
                    <option value="">Select state</option>
                    {stateOptions.map((state) => (
                      <option key={state.isoCode} value={state.isoCode}>{state.name}</option>
                    ))}
                  </select>
                  {renderProfileFieldError("stateCode")}
                </label>

                <label className="text-sm text-white/80">
                  City
                  <select
                    value={profileForm.cityName}
                    disabled={!profileForm.stateCode}
                    onChange={(event) => {
                      const nextCityName = event.target.value;
                      const selectedCity = cityOptions.find((city) => city.name === nextCityName);
                      handleProfileFieldChange("cityName", nextCityName);
                      handleProfileFieldChange("latitude", parseCoordinate(selectedCity?.latitude));
                      handleProfileFieldChange("longitude", parseCoordinate(selectedCity?.longitude));
                    }}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-black/25 px-3 py-2 text-sm text-white outline-none transition focus:border-neonBlue disabled:cursor-not-allowed disabled:opacity-60"
                    style={getProfileFieldStyle("cityName")}
                  >
                    <option value="">Select city</option>
                    {cityOptions.map((city) => {
                      const cityKey = `${city.name}-${city.stateCode}-${city.countryCode}`;
                      return (
                        <option key={cityKey} value={city.name}>{city.name}</option>
                      );
                    })}
                  </select>
                  {renderProfileFieldError("cityName")}
                </label>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="text-sm text-white/80">
                  Height
                  <select
                    value={profileForm.height}
                    onChange={(event) => handleProfileFieldChange("height", event.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-black/25 px-3 py-2 text-sm text-white outline-none transition focus:border-neonBlue"
                    style={getProfileFieldStyle("height")}
                  >
                    <option value="">Select</option>
                    {DETAIL_SELECT_OPTIONS.height.map((option) => (
                      <option key={option} value={option}>{option}</option>
                    ))}
                  </select>
                  {renderProfileFieldError("height")}
                </label>

                <label className="text-sm text-white/80">
                  Hair Color
                  <select
                    value={profileForm.hairColor}
                    onChange={(event) => handleProfileFieldChange("hairColor", event.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-black/25 px-3 py-2 text-sm text-white outline-none transition focus:border-neonBlue"
                    style={getProfileFieldStyle("hairColor")}
                  >
                    <option value="">Select</option>
                    {DETAIL_SELECT_OPTIONS.hair_color.map((option) => (
                      <option key={option} value={option}>{option}</option>
                    ))}
                  </select>
                  {renderProfileFieldError("hairColor")}
                </label>

                <label className="text-sm text-white/80">
                  Weight
                  <select
                    value={profileForm.weight}
                    onChange={(event) => handleProfileFieldChange("weight", event.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-black/25 px-3 py-2 text-sm text-white outline-none transition focus:border-neonBlue"
                    style={getProfileFieldStyle("weight")}
                  >
                    <option value="">Select</option>
                    {DETAIL_SELECT_OPTIONS.weight.map((option) => (
                      <option key={option} value={option}>{option}</option>
                    ))}
                  </select>
                  {renderProfileFieldError("weight")}
                </label>

                <label className="text-sm text-white/80">
                  Smoke
                  <select
                    value={profileForm.smoke}
                    onChange={(event) => handleProfileFieldChange("smoke", event.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-black/25 px-3 py-2 text-sm text-white outline-none transition focus:border-neonBlue"
                    style={getProfileFieldStyle("smoke")}
                  >
                    <option value="">Select</option>
                    {DETAIL_SELECT_OPTIONS.smoke.map((option) => (
                      <option key={option} value={option}>{option}</option>
                    ))}
                  </select>
                  {renderProfileFieldError("smoke")}
                </label>

                <label className="text-sm text-white/80">
                  Body Type
                  <select
                    value={profileForm.bodyType}
                    onChange={(event) => handleProfileFieldChange("bodyType", event.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-black/25 px-3 py-2 text-sm text-white outline-none transition focus:border-neonBlue"
                    style={getProfileFieldStyle("bodyType")}
                  >
                    <option value="">Select</option>
                    {DETAIL_SELECT_OPTIONS.body_type.map((option) => (
                      <option key={option} value={option}>{option}</option>
                    ))}
                  </select>
                  {renderProfileFieldError("bodyType")}
                </label>

                <label className="text-sm text-white/80">
                  Drugs
                  <select
                    value={profileForm.drugs}
                    onChange={(event) => handleProfileFieldChange("drugs", event.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-black/25 px-3 py-2 text-sm text-white outline-none transition focus:border-neonBlue"
                    style={getProfileFieldStyle("drugs")}
                  >
                    <option value="">Select</option>
                    {DETAIL_SELECT_OPTIONS.drugs.map((option) => (
                      <option key={option} value={option}>{option}</option>
                    ))}
                  </select>
                  {renderProfileFieldError("drugs")}
                </label>

                <label className="text-sm text-white/80">
                  Marital Status
                  <select
                    value={profileForm.maritalStatus}
                    onChange={(event) => handleProfileFieldChange("maritalStatus", event.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-black/25 px-3 py-2 text-sm text-white outline-none transition focus:border-neonBlue"
                    style={getProfileFieldStyle("maritalStatus")}
                  >
                    <option value="">Select</option>
                    {DETAIL_SELECT_OPTIONS.marital_status.map((option) => (
                      <option key={option} value={option}>{option}</option>
                    ))}
                  </select>
                  {renderProfileFieldError("maritalStatus")}
                </label>

                <label className="text-sm text-white/80">
                  Drink
                  <select
                    value={profileForm.drink}
                    onChange={(event) => handleProfileFieldChange("drink", event.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-black/25 px-3 py-2 text-sm text-white outline-none transition focus:border-neonBlue"
                    style={getProfileFieldStyle("drink")}
                  >
                    <option value="">Select</option>
                    {DETAIL_SELECT_OPTIONS.drink.map((option) => (
                      <option key={option} value={option}>{option}</option>
                    ))}
                  </select>
                  {renderProfileFieldError("drink")}
                </label>

                <label className="text-sm text-white/80">
                  Children
                  <select
                    value={profileForm.children}
                    onChange={(event) => handleProfileFieldChange("children", event.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-black/25 px-3 py-2 text-sm text-white outline-none transition focus:border-neonBlue"
                    style={getProfileFieldStyle("children")}
                  >
                    <option value="">Select</option>
                    {DETAIL_SELECT_OPTIONS.children.map((option) => (
                      <option key={option} value={option}>{option}</option>
                    ))}
                  </select>
                  {renderProfileFieldError("children")}
                </label>

                <label className="text-sm text-white/80">
                  Relation Type
                  <select
                    value={profileForm.relationType}
                    onChange={(event) => handleProfileFieldChange("relationType", event.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-black/25 px-3 py-2 text-sm text-white outline-none transition focus:border-neonBlue"
                    style={getProfileFieldStyle("relationType")}
                  >
                    <option value="">Select</option>
                    {DETAIL_SELECT_OPTIONS.relation_type.map((option) => (
                      <option key={option} value={option}>{option}</option>
                    ))}
                  </select>
                  {renderProfileFieldError("relationType")}
                </label>

                <label className="text-sm text-white/80">
                  Religion
                  <select
                    value={profileForm.religion}
                    onChange={(event) => handleProfileFieldChange("religion", event.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-black/25 px-3 py-2 text-sm text-white outline-none transition focus:border-neonBlue"
                    style={getProfileFieldStyle("religion")}
                  >
                    <option value="">Select</option>
                    {DETAIL_SELECT_OPTIONS.religion.map((option) => (
                      <option key={option} value={option}>{option}</option>
                    ))}
                  </select>
                  {renderProfileFieldError("religion")}
                </label>

                <label className="text-sm text-white/80">
                  Ethnicity
                  <select
                    value={profileForm.ethnicity}
                    onChange={(event) => handleProfileFieldChange("ethnicity", event.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-black/25 px-3 py-2 text-sm text-white outline-none transition focus:border-neonBlue"
                    style={getProfileFieldStyle("ethnicity")}
                  >
                    <option value="">Select</option>
                    {DETAIL_SELECT_OPTIONS.ethnicity.map((option) => (
                      <option key={option} value={option}>{option}</option>
                    ))}
                  </select>
                  {renderProfileFieldError("ethnicity")}
                </label>
              </div>

              <div>
                <p className="text-sm text-white/80">Interests</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {interestChipOptions.map((interest) => {
                    const isSelected = profileForm.interests.includes(interest);
                    return (
                      <button
                        key={interest}
                        type="button"
                        onClick={() => toggleInterest(interest)}
                        className="rounded-full border px-3 py-1 text-xs uppercase tracking-[0.08em] transition"
                        style={{
                          borderColor: isSelected ? "rgba(10,176,255,0.7)" : "rgba(255,255,255,0.2)",
                          color: isSelected ? "#d6f2ff" : "rgba(255,255,255,0.75)",
                          background: isSelected ? "rgba(10,176,255,0.2)" : "rgba(255,255,255,0.04)",
                        }}
                      >
                        {interest}
                      </button>
                    );
                  })}

                  <div
                    className="flex items-center gap-2 overflow-hidden transition-all duration-300"
                    style={{
                      maxWidth: maxInterestCountReached ? 0 : 260,
                      opacity: maxInterestCountReached ? 0 : 1,
                      transform: maxInterestCountReached ? "translateX(8px)" : "translateX(0)",
                      pointerEvents: maxInterestCountReached ? "none" : "auto",
                    }}
                  >
                    <input
                      type="text"
                      value={customInterestInput}
                      onChange={(event) => setCustomInterestInput(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          addCustomInterest();
                        }
                      }}
                      placeholder="Add"
                      className="w-[88px] rounded-full border border-white/20 bg-white/[0.03] px-3 py-1 text-xs text-white outline-none transition focus:border-[#0ab0ff]/60"
                    />
                    <button
                      ref={addInterestButtonRef}
                      type="button"
                      onClick={addCustomInterest}
                      className="rounded-full border border-[#0ab0ff]/45 bg-[#0ab0ff]/15 px-3 py-1 text-xs font-semibold uppercase tracking-[0.08em] text-[#c9efff] transition hover:bg-[#0ab0ff]/25"
                    >
                      Add
                    </button>
                  </div>
                </div>
                <p className="mt-2 text-xs text-white/55">Selected {profileForm.interests.length}/5</p>
                {renderProfileFieldError("interests")}
              </div>

              <label className="text-sm text-white/80">
                Self Description
                <textarea
                  rows={5}
                  maxLength={250}
                  value={profileForm.selfDescription}
                  onChange={(event) => handleProfileFieldChange("selfDescription", event.target.value.slice(0, 250))}
                  className="mt-1 w-full rounded-lg border border-white/15 bg-black/25 px-3 py-2 text-sm text-white outline-none transition focus:border-neonBlue"
                  style={getProfileFieldStyle("selfDescription")}
                  placeholder="Share your vibe in a few lines"
                />
                {renderProfileFieldError("selfDescription")}
              </label>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={requestSaveProfileInfo}
                  disabled={profileSaving || profileLoading}
                  className="rounded-lg border border-[#0ab0ff]/45 bg-[#0ab0ff]/15 px-5 py-2 text-sm font-semibold text-[#c9efff] transition hover:bg-[#0ab0ff]/25"
                >
                  {profileSaving ? "Saving..." : "Save Changes"}
                </button>
                {profileSavedMessage ? <p className="text-sm text-[#6df2be]">{profileSavedMessage}</p> : null}
              </div>
            </div>
          </>
        ) : isUploadPicsPage ? (
          <>
            <h1 className="font-display text-3xl leading-tight sm:text-4xl">My Photos</h1>
            <p className="mt-3 text-white/70">Add a clear and recent photo to get more responses from genuine matches.</p>

            {photoLoading ? (
              <div className="fixed inset-0 z-[210] flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm">
                <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#0b0b12]/95 p-6 text-center shadow-[0_0_36px_rgba(0,0,0,0.45)]">
                  <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-[#f5d28a]/45 bg-[#1a1209]">
                    <div className="h-10 w-10 animate-spin rounded-full border-2 border-[#f5d28a]/70 border-t-transparent" />
                  </div>
                  <p className="mt-4 font-display text-2xl text-[#f6d79b]">Hartsy</p>
                  <p className="mt-1 text-sm text-white/70">Loading your photos...</p>
                </div>
              </div>
            ) : null}

            <div className="mt-6 rounded-2xl border border-white/12 bg-white/[0.02] p-4 sm:p-5">
              <p className="text-lg font-semibold text-white">Add Photo</p>
              <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center">
                <input
                  ref={photoFileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoSelection}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={openPhotoFilePicker}
                  className="rounded-lg border border-[#0ab0ff]/45 bg-[#0ab0ff]/15 px-4 py-2 text-sm font-semibold text-[#c9efff] transition hover:bg-[#0ab0ff]/25"
                >
                  {selectedPhotoName ? "Change File" : "Choose File"}
                </button>

                {croppedPhotoPreview ? (
                  <img loading="lazy" decoding="async"
                    src={croppedPhotoPreview}
                    alt="Cropped preview"
                    className="h-12 w-12 rounded-lg border border-white/20 object-cover"
                  />
                ) : (
                  <p className="text-sm text-white/75">{selectedPhotoName || "No file chosen"}</p>
                )}

                {rawPhotoPreview ? (
                  <button
                    type="button"
                    onClick={() => setIsCropModalOpen(true)}
                    className="rounded-lg border border-white/20 bg-white/5 px-4 py-2 text-sm font-semibold text-white/85 transition hover:border-[#0ab0ff]/45 hover:text-[#c9efff]"
                  >
                    Crop Photo
                  </button>
                ) : null}

                <button
                  type="button"
                  onClick={uploadPhoto}
                  disabled={photoUploading}
                  className="rounded-lg border border-[#0ab0ff]/45 bg-[#0ab0ff]/15 px-5 py-2 text-sm font-semibold text-[#c9efff] transition hover:bg-[#0ab0ff]/25"
                >
                  {photoUploading ? "Uploading..." : "Upload File"}
                </button>
              </div>

              {selectedPhotoName ? <p className="mt-3 text-sm text-white/75">Selected: {selectedPhotoName}</p> : null}

              <div className="mt-4 rounded-xl border border-white/12 bg-black/25 p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs uppercase tracking-[0.16em] text-white/60">Approved Photos</p>
                  <div ref={photoActionsMenuRef} className="relative flex items-center gap-2">
                    <p className="text-[11px] text-white/55">2 slots</p>
                    <button
                      type="button"
                      onClick={() => setIsPhotoActionsMenuOpen((prev) => !prev)}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-white/20 bg-white/5 text-white/75 transition hover:border-[#0ab0ff]/45 hover:text-[#d1efff]"
                      aria-label="Photo actions"
                      title="Photo actions"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                        <circle cx="5" cy="12" r="1.7" fill="currentColor" />
                        <circle cx="12" cy="12" r="1.7" fill="currentColor" />
                        <circle cx="19" cy="12" r="1.7" fill="currentColor" />
                      </svg>
                    </button>

                    <AnimatePresence>
                      {isPhotoActionsMenuOpen ? (
                        <motion.div
                          initial={{ opacity: 0, y: -6, scale: 0.98 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: -6, scale: 0.98 }}
                          transition={{ duration: 0.16, ease: "easeOut" }}
                          className="absolute right-0 top-[calc(100%+8px)] z-20 min-w-[190px] rounded-lg border border-white/20 bg-[#0a1222]/95 p-1.5 shadow-[0_10px_30px_rgba(0,0,0,0.35)]"
                        >
                          {photoDeleteMenuItems.length === 0 ? (
                            <p className="px-2 py-1 text-xs text-white/55">No image to delete</p>
                          ) : (
                            photoDeleteMenuItems.map((item) => (
                              <button
                                key={item.key}
                                type="button"
                                onClick={() => deletePhotoSubmission(item.submissionId)}
                                disabled={deletingSubmissionId === item.submissionId}
                                className="flex w-full items-center justify-between rounded-md border border-transparent px-2 py-1.5 text-left text-xs text-[#ffb5c4] transition hover:border-[#ff8aa3]/45 hover:bg-[#4a0f1f]/30 disabled:opacity-60"
                              >
                                <span>{item.label}</span>
                                {deletingSubmissionId === item.submissionId ? <span>...</span> : null}
                              </button>
                            ))
                          )}
                        </motion.div>
                      ) : null}
                    </AnimatePresence>
                  </div>
                </div>

                <div className="relative mt-3 grid grid-cols-2 gap-3">
                  {canSwapApprovedSlots ? (
                    <button
                      type="button"
                      onClick={swapApprovedPhotoSlots}
                      disabled={isSwappingPhotoSlots}
                      aria-label="Swap approved photo slots"
                      title="Swap Slot 1 and Slot 2"
                      className="absolute left-1/2 top-1/2 z-10 inline-flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-[#0ab0ff]/45 bg-[#08172a]/92 text-[#cdeeff] shadow-[0_0_20px_rgba(10,176,255,0.24)] transition hover:border-[#0ab0ff]/70 hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {isSwappingPhotoSlots ? (
                        <span className="text-[10px] font-semibold">...</span>
                      ) : (
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                          <path d="M7 7h11m0 0-2.6-2.6M18 7l-2.6 2.6M17 17H6m0 0 2.6-2.6M6 17l2.6 2.6" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      )}
                    </button>
                  ) : null}
                  {photoSlotItems.map((submission, index) => {
                    const slotUrl = resolveMediaUrl(submission?.photo);
                    const status = String(submission?.status || "").toLowerCase();
                    const isApproved = status === "approved" && Boolean(slotUrl);
                    const isPending = status === "pending";
                    const hasImage = Boolean(slotUrl);
                    const isNotApproved = hasImage && !isApproved;

                    return (
                      <div key={`approved-slot-${index + 1}`} className="rounded-xl border border-dashed border-white/18 bg-black/20 p-2">
                        <div className="relative mx-auto h-24 w-24 overflow-hidden rounded-lg border border-white/15 bg-[#070d1c] sm:h-28 sm:w-28">
                          <AnimatePresence mode="wait" initial={false}>
                            {hasImage ? (
                              <motion.img
                                key={`slot-${index + 1}-${submission?.id || slotUrl}`}
                                src={slotUrl}
                                alt={`Approved photo slot ${index + 1}`}
                                className="h-full w-full object-cover"
                                initial={{ opacity: 0.15, x: index === 0 ? 22 : -22, scale: 0.97 }}
                                animate={{ opacity: 1, x: 0, scale: 1 }}
                                exit={{ opacity: 0, x: index === 0 ? -22 : 22, scale: 0.97 }}
                                transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                                onError={(event) => {
                                  event.currentTarget.onerror = null;
                                  event.currentTarget.src = "";
                                }}
                              />
                            ) : (
                              <motion.span
                                key={`slot-empty-${index + 1}`}
                                className="absolute inset-0 flex items-center justify-center text-3xl text-white/30"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                              >
                                +
                              </motion.span>
                            )}
                          </AnimatePresence>

                          {isApproved ? (
                            <span className="absolute right-1.5 top-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full border border-emerald-300/65 bg-emerald-500/30 text-emerald-100 shadow-[0_0_12px_rgba(16,185,129,0.35)]">
                              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                                <path d="m5 12 4.2 4.2L19 6.8" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                              </svg>
                            </span>
                          ) : isNotApproved ? (
                            <span className="absolute right-1.5 top-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full border border-[#ff8aa3]/70 bg-[#4a0f1f]/85 px-1 text-[10px] font-bold text-[#ffbccb] shadow-[0_0_10px_rgba(255,122,143,0.3)]">
                              !
                            </span>
                          ) : null}
                        </div>

                        <p className={`mt-1 text-center text-[11px] ${isApproved ? "text-emerald-200" : isNotApproved ? "text-[#ff9fb1]" : "text-white/62"}`}>
                          Slot {index + 1} {isApproved ? "(Approved)" : isPending && hasImage ? "(Pending Approval)" : hasImage ? "(Uploaded)" : "(Empty)"}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>

              {photoUploadMessage ? (
                <p
                  className="mt-2 text-sm"
                  style={{
                    color:
                      photoUploadLevel === "error"
                        ? "#ff8fa3"
                        : photoUploadLevel === "success"
                          ? "#6df2be"
                          : "rgba(255,255,255,0.82)",
                  }}
                >
                  {photoUploadMessage}
                </p>
              ) : null}

              {latestPhotoSubmission ? (
                <div className="mt-4 rounded-lg border border-white/12 bg-black/25 p-3">
                  <p className="text-xs uppercase tracking-[0.16em] text-white/55">Latest Review Status</p>
                  <p
                    className="mt-1 text-sm font-semibold"
                    style={{
                      color:
                        latestPhotoSubmission.status === "approved"
                          ? "#6df2be"
                          : latestPhotoSubmission.status === "rejected"
                            ? "#ff8fa3"
                            : "#9fdcff",
                    }}
                  >
                    {latestPhotoSubmission.status === "approved"
                      ? "Approved"
                      : latestPhotoSubmission.status === "rejected"
                        ? "Rejected"
                        : "Pending Review"}
                  </p>
                  <p className="mt-1 text-xs text-white/65">
                    Submitted at: {new Date(latestPhotoSubmission.created_at).toLocaleString()}
                  </p>
                  {latestPhotoSubmission.status === "rejected" ? (
                    <p className="mt-2 text-xs text-[#ffb3c1]">
                      {latestPhotoSubmission.admin_note || "Please re-upload a clear profile picture to continue."}
                    </p>
                  ) : null}
                </div>
              ) : null}

              <div className="mt-5 rounded-xl border border-white/10 bg-black/20 p-4">
                <p className="font-semibold text-white">Guidelines for profile photos</p>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-white/70">
                  <li>Use recent photos with a clear face and good lighting.</li>
                  <li>No nudity, offensive visuals, or explicit content.</li>
                  <li>No contact details, phone numbers, or social handles on images.</li>
                  <li>Profiles with at least one real photo get better visibility.</li>
                </ul>
              </div>
            </div>
          </>
        ) : isLegalPage ? (
          <>
            <h1 className="font-display text-3xl leading-tight sm:text-4xl">{content.title}</h1>
            <p className="mt-2 text-xs uppercase tracking-[0.22em] text-white/50">Last Updated: {LEGAL_CONTENT[pageKey].updated}</p>
            <p className="mt-3 text-white/70">{content.subtitle}</p>

            <div className="mt-6 grid gap-4">
              {LEGAL_CONTENT[pageKey].sections.map((section) => (
                <section
                  key={section.title}
                  className="rounded-2xl border border-white/12 bg-[linear-gradient(145deg,rgba(10,16,28,0.95),rgba(12,18,32,0.9))] p-4 shadow-[0_18px_40px_rgba(0,0,0,0.35)]"
                >
                  <p className="text-xs uppercase tracking-[0.18em] text-[#9fdcff]">{section.title}</p>
                  {section.body ? <p className="mt-2 text-sm text-white/75">{section.body}</p> : null}
                  {section.items ? (
                    <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-white/75">
                      {section.items.map((item, index) => (
                        <li key={`${section.title}-${index}`}>
                          {item.label ? (
                            <>
                              <span className="text-white/90">{item.label}:</span> {item.text}
                            </>
                          ) : (
                            item.text
                          )}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </section>
              ))}
            </div>
          </>
        ) : (
          <>
            <h1 className="font-display text-3xl leading-tight sm:text-4xl">{content.title}</h1>
            <p className="mt-3 text-white/70">{content.subtitle}</p>
          </>
        )}

        {pageKey !== "contact-us" && !isVerificationPage && !isPremiumPage && !isMySubscriptionsPage && !isEditInfoPage && !isUploadPicsPage && !isLegalPage ? (
          <div className="mt-6 rounded-xl border border-white/10 bg-white/[0.02] p-4">
            <ul className="list-disc space-y-2 pl-5 text-white/75">
              {content.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        ) : pageKey === "contact-us" ? (
          <>
            <div className="mt-6 rounded-xl border border-white/10 bg-white/[0.02] p-4">
              <a
                href="https://www.instagram.com/bhavinmodhh/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 text-neonBlue transition hover:text-[#ff0066]"
              >
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <rect x="3" y="3" width="18" height="18" rx="5" stroke="currentColor" strokeWidth="1.8" />
                  <circle cx="12" cy="12" r="4.5" stroke="currentColor" strokeWidth="1.8" />
                  <circle cx="17.5" cy="6.5" r="1" fill="currentColor" />
                </svg>
                <span>@bhavinmodhh</span>
              </a>
              <p className="mt-3 text-white/70">Tap the Instagram icon or ID to open profile directly.</p>
            </div>

            <div className="my-5 flex items-center gap-3 text-white/45">
              <div className="h-px flex-1 bg-white/15" />
              <span className="font-accent text-xs uppercase tracking-[0.2em]">OR</span>
              <div className="h-px flex-1 bg-white/15" />
            </div>

            <form onSubmit={submitContactForm} className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
              <label className="mb-2 block text-sm text-white/80" htmlFor="contact-title">
                Title
              </label>
              <input
                id="contact-title"
                type="text"
                maxLength={45}
                value={contactForm.title}
                onChange={(event) => onContactChange("title", event.target.value)}
                className="w-full rounded-lg border border-white/15 bg-black/25 px-3 py-2 text-sm text-white outline-none transition focus:border-neonBlue"
                placeholder="Issue title"
              />
              <p className="mt-1 text-right text-xs text-white/50">{contactForm.title.length}/45</p>

              <label className="mb-2 mt-4 block text-sm text-white/80" htmlFor="contact-description">
                Description
              </label>
              <textarea
                id="contact-description"
                maxLength={250}
                rows={6}
                value={contactForm.description}
                onChange={(event) => onContactChange("description", event.target.value)}
                className="w-full rounded-lg border border-white/15 bg-black/25 px-3 py-2 text-sm text-white outline-none transition focus:border-neonBlue"
                placeholder="Describe your issue in detail"
              />
              <div className="mt-1 flex items-center justify-between text-xs text-white/50">
                <span>{descriptionWordCount} words (minimum 25)</span>
                <span>{contactForm.description.length}/250</span>
              </div>

              {contactError ? <p className="mt-3 text-sm text-[#ff6b7b]">{contactError}</p> : null}
              {contactSuccess ? <p className="mt-3 text-sm text-[#6df2be]">{contactSuccess}</p> : null}

              <button
                type="submit"
                disabled={contactSubmitting}
                className="mt-4 inline-flex items-center justify-center rounded-lg bg-neonBlue px-5 py-2 text-sm font-semibold text-black transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {contactSubmitting ? "Submitting..." : "Submit"}
              </button>
            </form>
          </>
        ) : null}
      </motion.section>

      {showSaveConfirm ? (
        <div className="fixed inset-0 z-[140] flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0a1222]/95 p-5 shadow-[0_0_35px_rgba(10,176,255,0.2)]">
            <p className="font-display text-2xl text-white">Confirm Save</p>
            <p className="mt-3 text-sm text-white/80">Are you sure you want to save this?</p>
            {shouldShowUsernameFirstChangeWarning ? (
              <p className="mt-1 text-sm text-[#ffb6cf]">Username can be changed once for free, then next change after 2 weeks.</p>
            ) : null}

            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSaveConfirm(false)}
                className="rounded-lg border border-white/20 bg-white/5 px-4 py-2 text-sm font-semibold text-white/80 transition hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmSaveProfileInfo}
                className="rounded-lg border border-[#0ab0ff]/45 bg-[#0ab0ff]/15 px-4 py-2 text-sm font-semibold text-[#c9efff] transition hover:bg-[#0ab0ff]/25"
              >
                Yes, Save
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {isCropModalOpen ? (
        <div className="fixed inset-0 z-[145] flex items-center justify-center bg-black/75 px-4 backdrop-blur-sm">
          <div className="w-full max-w-xl rounded-2xl border border-white/15 bg-[#0a1222]/95 p-5 shadow-[0_0_35px_rgba(10,176,255,0.2)]">
            <p className="font-display text-2xl text-white">Crop Photo</p>
            <p className="mt-2 text-sm text-white/75">Adjust zoom and apply crop.</p>

            <div className="mx-auto mt-4 h-[320px] w-[320px] overflow-hidden rounded-xl border border-white/20 bg-black/35">
              {rawPhotoPreview ? (
                <img loading="lazy" decoding="async"
                  src={rawPhotoPreview}
                  alt="Crop preview"
                  className="pointer-events-none relative max-w-none"
                  style={{
                    width: `${cropRenderWidth}px`,
                    height: `${cropRenderHeight}px`,
                    left: `${(CROP_PREVIEW_SIZE - cropRenderWidth) / 2 + cropOffsetX}px`,
                    top: `${(CROP_PREVIEW_SIZE - cropRenderHeight) / 2 + cropOffsetY}px`,
                  }}
                />
              ) : null}
            </div>

            <label className="mt-4 block text-sm text-white/80">
              Zoom
              <input
                type="range"
                min="1"
                max="3"
                step="0.05"
                value={cropZoom}
                onChange={(event) => setCropZoom(Number(event.target.value))}
                className="mt-1 w-full"
              />
            </label>

            <label className="mt-3 block text-sm text-white/80">
              Move Left / Right
              <input
                type="range"
                min={-Math.ceil(cropOffsetLimitX)}
                max={Math.ceil(cropOffsetLimitX)}
                step="1"
                value={cropOffsetX}
                onChange={(event) => setCropOffsetX(Number(event.target.value))}
                disabled={cropOffsetLimitX === 0}
                className="mt-1 w-full disabled:opacity-40"
              />
            </label>

            <label className="mt-3 block text-sm text-white/80">
              Move Up / Down
              <input
                type="range"
                min={-Math.ceil(cropOffsetLimitY)}
                max={Math.ceil(cropOffsetLimitY)}
                step="1"
                value={cropOffsetY}
                onChange={(event) => setCropOffsetY(Number(event.target.value))}
                disabled={cropOffsetLimitY === 0}
                className="mt-1 w-full disabled:opacity-40"
              />
            </label>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsCropModalOpen(false)}
                className="rounded-lg border border-white/20 bg-white/5 px-4 py-2 text-sm font-semibold text-white/80 transition hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={applyPhotoCrop}
                className="rounded-lg border border-[#0ab0ff]/45 bg-[#0ab0ff]/15 px-4 py-2 text-sm font-semibold text-[#c9efff] transition hover:bg-[#0ab0ff]/25"
              >
                Apply Crop
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {showUploadQueuedPopup ? (
        <div className="fixed inset-0 z-[160] flex items-center justify-center bg-black/65 px-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-[#6df2be]/45 bg-[#0b1f1a]/95 p-5 shadow-[0_0_35px_rgba(109,242,190,0.2)]">
            <p className="font-display text-2xl text-white">Upload Success</p>
            <p className="mt-3 text-sm text-[#b7ffe3]">
              Photo queued for team review. You will get a message. Please wait!
            </p>
          </div>
        </div>
      ) : null}

      {showSaveSuccessPopup ? (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-[#6df2be]/45 bg-[#0b1f1a]/95 p-5 shadow-[0_0_35px_rgba(109,242,190,0.22)]">
            <p className="font-display text-2xl text-white">Saved Successfully</p>
            <p className="mt-2 text-sm text-[#b7ffe3]">Your profile details have been updated.</p>
          </div>
        </div>
      ) : null}

      {showPremiumSubmitSuccessPopup ? (
        <div className="fixed inset-0 z-[190] flex items-center justify-center bg-black/75 px-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-[#f5d28a]/55 bg-[#140f09]/95 p-5 shadow-[0_0_35px_rgba(245,210,138,0.24)]">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[#f5d28a]/65 bg-[#2a1b0a] text-[#f5d28a]">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <circle cx="12" cy="13" r="8" stroke="currentColor" strokeWidth="1.7" />
                  <path d="M12 9v4l2.6 1.7" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M9.3 3.8h5.4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                  <path d="M12 3.8V5.6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                </svg>
              </span>
              <div>
                <p className="font-display text-2xl text-white">Success</p>
                <p className="mt-1 text-sm text-[#f8deb0]">{premiumSubmitSuccessMessage}</p>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {showPremiumSubmitFailurePopup ? (
        <div className="fixed inset-0 z-[190] flex items-center justify-center bg-black/75 px-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-[#ff8a8a]/55 bg-[#190b0b]/95 p-5 shadow-[0_0_35px_rgba(255,138,138,0.24)]">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[#ff8a8a]/65 bg-[#2b0f0f] text-[#ffb3b3]">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.7" />
                  <path d="M9 9l6 6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                  <path d="M15 9l-6 6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                </svg>
              </span>
              <div>
                <p className="font-display text-2xl text-white">Payment Failed</p>
                <p className="mt-1 text-sm text-[#ffc2c2]">{premiumSubmitFailureMessage}</p>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </motion.main>
  );
}

