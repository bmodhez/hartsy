import { useEffect, useMemo, useState } from "react";

export default function PaymentStatusPage({ onBackToHome, onBackToPremium }) {
  const searchParams = useMemo(() => new URLSearchParams(window.location.search || ""), []);
  const status = String(searchParams.get("status") || "").toLowerCase();
  const txnid = String(searchParams.get("txnid") || "");
  const amount = String(searchParams.get("amount") || "");
  const error = String(searchParams.get("error") || "");

  const isSuccess = status === "success";
  const title = isSuccess ? "Payment Successful" : "Payment Failed";
  const subtitle = isSuccess
    ? "Your PayU transaction was completed. If needed, our team will verify shortly."
    : "We could not complete the payment. Please try again or use another method.";

  const [showSuccessPopup, setShowSuccessPopup] = useState(isSuccess);

  useEffect(() => {
    if (!isSuccess) return undefined;
    const timerId = window.setTimeout(() => {
      setShowSuccessPopup(false);
    }, 2200);
    return () => window.clearTimeout(timerId);
  }, [isSuccess]);

  return (
    <main className="min-h-screen bg-matte bg-grain px-3 pb-10 pt-6 text-white sm:px-4 md:px-8 md:pt-12">
      {showSuccessPopup ? (
        <div className="fixed inset-0 z-[220] flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-[#6df2be]/45 bg-[#0b1f1a]/95 p-5 text-center shadow-[0_0_35px_rgba(109,242,190,0.22)]">
            <p className="font-display text-2xl text-white">Success</p>
            <p className="mt-2 text-sm text-[#b7ffe3]">
              Premium perks are now active on your account.
            </p>
          </div>
        </div>
      ) : null}
      <section className="mx-auto w-full max-w-3xl rounded-2xl border border-white/12 bg-black/25 p-5 text-center backdrop-blur-md sm:p-6">
        <p className="text-xs uppercase tracking-[0.2em] text-white/60">Hartsy PayU</p>
        <h1
          className="mt-3 font-display text-3xl sm:text-4xl"
          style={{ color: isSuccess ? "#b9f6df" : "#ffb3c1" }}
        >
          {title}
        </h1>
        <p className="mt-2 text-sm text-white/70">{subtitle}</p>

        <div
          className="mt-5 rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-left text-sm text-white/80"
          style={{ borderColor: isSuccess ? "rgba(109,242,190,0.25)" : "rgba(255,179,193,0.25)" }}
        >
          <p>Transaction ID: {txnid || "-"}</p>
          <p className="mt-1">Amount: {amount ? `INR ${amount}` : "-"}</p>
          {error ? <p className="mt-1 text-[#ff9fb1]">Error: {error}</p> : null}
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onBackToHome}
            className="rounded-lg border border-white/20 bg-white/5 px-4 py-2 text-sm font-semibold text-white/80 transition hover:bg-white/10"
          >
            Back to Home
          </button>
          <button
            type="button"
            onClick={onBackToPremium}
            className="rounded-lg border border-[#f5d28a]/45 bg-[#f5d28a]/16 px-4 py-2 text-sm font-semibold text-[#f6d79b] transition hover:bg-[#f5d28a]/24"
          >
            Go to Premium
          </button>
        </div>
      </section>
    </main>
  );
}
