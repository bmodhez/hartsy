import { motion } from "framer-motion";

export default function SiteFooter({ onOpenPage }) {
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
      className="w-full border-t border-white/10 bg-[linear-gradient(120deg,rgba(4,10,20,0.94),rgba(11,19,34,0.93),rgba(20,11,31,0.92))] px-4 py-6 text-[rgba(255,255,255,0.6)] backdrop-blur-md md:px-8 md:py-7"
    >
      <div className="mx-auto grid w-full max-w-[1460px] place-items-center gap-8 text-center md:grid-cols-3 md:gap-10">
        <motion.div
          className="flex flex-col items-center text-center"
          initial={{ opacity: 0, y: 10 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.36, delay: 0.04 }}
        >
          <img
            src="/sitelogo.jpeg"
            alt="Hartsy logo"
            className="h-24 w-24 rounded-2xl object-cover"
          />
          <p className="mt-3 text-sm text-[rgba(255,255,255,0.6)]">Find your spark in the dark.</p>
          <p className="mt-2 font-accent text-[11px] uppercase tracking-[0.14em] text-[rgba(255,255,255,0.45)]">© 2026 Hartsy Inc.</p>
        </motion.div>

        <motion.div
          className="flex flex-col items-center text-center"
          initial={{ opacity: 0, y: 10 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.36, delay: 0.1 }}
        >
          <p className="font-accent text-[11px] uppercase tracking-[0.16em] text-[rgba(255,255,255,0.5)]">Quick Links</p>
          <div className="mt-3 flex flex-col items-center gap-2.5 text-sm text-[rgba(255,255,255,0.6)]">
            <button type="button" onClick={() => openPage("safety-tips")} className="transition-colors duration-200 hover:text-[#ff0066]">Safety Tips</button>
            <button type="button" onClick={() => openPage("community-guidelines")} className="transition-colors duration-200 hover:text-[#ff0066]">Community Guidelines</button>
            <button type="button" onClick={() => openPage("cookie-policy")} className="transition-colors duration-200 hover:text-[#ff0066]">Cookie Policy</button>
          </div>
        </motion.div>

        <motion.div
          className="flex flex-col items-center text-center"
          initial={{ opacity: 0, y: 10 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.36, delay: 0.16 }}
        >
          <p className="font-accent text-[11px] uppercase tracking-[0.16em] text-[rgba(255,255,255,0.5)]">Legal & Support</p>
          <div className="mt-3 flex flex-col items-center gap-2.5 text-sm text-[rgba(255,255,255,0.6)]">
            <button type="button" onClick={() => openPage("privacy-policy")} className="transition-colors duration-200 hover:text-white">Privacy Policy</button>
            <button type="button" onClick={() => openPage("terms-of-service")} className="transition-colors duration-200 hover:text-white">Terms of Service</button>
            <button type="button" onClick={() => openPage("contact-us")} className="transition-colors duration-200 hover:text-white">Contact Us</button>
          </div>
        </motion.div>
      </div>
    </motion.footer>
  );
}
