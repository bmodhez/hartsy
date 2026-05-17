import { motion } from "framer-motion";
import siteLogo from "../assets/sitelogo.jpeg";

export default function SiteFooter({ onOpenPage, flat = false }) {
  const openPage = (key) => {
    if (typeof onOpenPage === "function") {
      onOpenPage(key);
    }
  };

  return (
    <motion.footer
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.25 }}
      transition={{ duration: 0.44, ease: [0.22, 1, 0.36, 1] }}
      className={`w-full border-t px-4 py-7 text-[rgba(255,255,255,0.6)] md:px-8 md:py-7 ${
        flat
          ? "border-transparent bg-[#060912]"
          : "border-white/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.04),rgba(5,5,8,0.98))] backdrop-blur-2xl"
      }`}
    >
      <div className="mx-auto grid w-full max-w-[1460px] place-items-center gap-7 text-center md:grid-cols-3 md:gap-10">
        <motion.div
          className="flex flex-col items-center text-center"
          initial={{ opacity: 0, y: 10 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.36, delay: 0.04 }}
        >
          <img loading="lazy" decoding="async"
            src={siteLogo}
            alt="Hartsy logo"
            className="h-20 w-20 rounded-2xl border border-white/12 object-cover shadow-[0_18px_42px_rgba(0,0,0,0.36)]"
          />
          <p className="mt-3 text-sm leading-relaxed text-[rgba(255,255,255,0.6)]">Curated dating for people who want chemistry with intention.</p>
          <p className="mt-2 font-accent text-xs uppercase tracking-[0.12em] text-[rgba(255,255,255,0.45)]">Copyright 2026 Hartsy Inc. - Bhavin Modh</p>
        </motion.div>

        <motion.div
          className="flex flex-col items-center text-center"
          initial={{ opacity: 0, y: 10 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.36, delay: 0.1 }}
        >
          <p className="font-accent text-xs uppercase tracking-[0.12em] text-[rgba(255,255,255,0.5)]">Quick Links</p>
          <div className="mt-3 flex flex-col items-center gap-2 text-[13px] leading-5 text-[rgba(255,255,255,0.6)] sm:text-sm">
            <button type="button" onClick={() => openPage("safety-tips")} className="whitespace-normal transition-colors duration-200 hover:text-[#d8c8ff]">Safety Tips</button>
            <button type="button" onClick={() => openPage("community-guidelines")} className="whitespace-normal transition-colors duration-200 hover:text-[#d8c8ff]">Community Guidelines</button>
            <button type="button" onClick={() => openPage("cookie-policy")} className="whitespace-normal transition-colors duration-200 hover:text-[#d8c8ff]">Cookie Policy</button>
          </div>
        </motion.div>

        <motion.div
          className="flex flex-col items-center text-center"
          initial={{ opacity: 0, y: 10 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.36, delay: 0.16 }}
        >
          <p className="font-accent text-xs uppercase tracking-[0.12em] text-[rgba(255,255,255,0.5)]">Legal & Support</p>
          <div className="mt-3 flex flex-col items-center gap-2 text-[13px] leading-5 text-[rgba(255,255,255,0.6)] sm:text-sm">
            <button type="button" onClick={() => openPage("privacy-policy")} className="whitespace-normal transition-colors duration-200 hover:text-white">Privacy Policy</button>
            <button type="button" onClick={() => openPage("terms-of-service")} className="whitespace-normal transition-colors duration-200 hover:text-white">Terms of Service</button>
            <button type="button" onClick={() => openPage("refund-cancellation-policy")} className="whitespace-normal transition-colors duration-200 hover:text-white">Refund & Cancellation Policy</button>
            <button type="button" onClick={() => openPage("contact-us")} className="whitespace-normal transition-colors duration-200 hover:text-white">Contact Us</button>
          </div>
        </motion.div>
      </div>
    </motion.footer>
  );
}

