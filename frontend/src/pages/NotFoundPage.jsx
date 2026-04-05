import { motion } from "framer-motion";

export default function NotFoundPage({ onGoHome }) {
  const reloadPage = () => {
    window.location.reload();
  };

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#040814] px-4 py-10 text-white">
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(920px 520px at 50% -12%, rgba(124,233,255,0.38), rgba(8,14,30,0) 56%), radial-gradient(860px 500px at 82% 12%, rgba(255,143,200,0.3), rgba(10,8,20,0) 64%), linear-gradient(180deg, rgba(8,12,24,1) 0%, rgba(4,8,20,1) 100%)",
        }}
      />

      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 h-[640px] w-[640px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#ff8fc8]/20 blur-[120px]"
        animate={{ opacity: [0.45, 0.7, 0.45], scale: [0.95, 1.03, 0.95] }}
        transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }}
      />

      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 h-[520px] w-[880px] -translate-x-1/2 -translate-y-1/2 rounded-[48px] border border-[#7ce9ff]/24"
        style={{ boxShadow: "0 0 45px rgba(124,233,255,0.2)" }}
      />

      <motion.section
        initial={{ opacity: 0, y: 24, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.45, ease: "easeOut" }}
        className="relative z-10 w-full max-w-3xl rounded-[28px] border border-[#7ce9ff]/28 bg-[linear-gradient(145deg,rgba(9,20,40,0.86),rgba(22,11,35,0.9))] p-6 text-center shadow-[0_0_40px_rgba(124,233,255,0.24)] backdrop-blur-xl sm:p-10"
      >
        <div className="pointer-events-none absolute inset-[14px] rounded-[22px] border border-white/10" />

        <div className="relative flex items-center justify-center pt-4">
          <p className="font-display text-7xl font-bold leading-none text-white sm:text-8xl">404</p>

          <motion.div
            aria-hidden="true"
            className="absolute h-20 w-20 rounded-[22px]"
            style={{
              background:
                "conic-gradient(from 0deg, rgba(124,233,255,0.95), rgba(27,121,255,0.92), rgba(255,143,200,0.92), rgba(31,29,91,0.95), rgba(124,233,255,0.95))",
              clipPath: "polygon(50% 0%, 77% 12%, 100% 42%, 86% 100%, 42% 90%, 0% 56%, 18% 14%)",
              boxShadow: "0 0 30px rgba(124,233,255,0.36)",
            }}
            animate={{ rotate: [0, 360], scale: [0.92, 1.04, 0.92] }}
            transition={{ rotate: { duration: 9, repeat: Infinity, ease: "linear" }, scale: { duration: 2.6, repeat: Infinity, ease: "easeInOut" } }}
          />
        </div>

        <motion.p
          className="mt-7 font-accent text-2xl font-semibold text-white sm:text-3xl"
          animate={{ opacity: [0.75, 1, 0.75] }}
          transition={{ duration: 2.3, repeat: Infinity, ease: "easeInOut" }}
        >
          Page not found
        </motion.p>

        <p className="mx-auto mt-3 max-w-lg text-sm text-white/75 sm:text-base">
          The link you entered drifted out of orbit. It might be removed, moved, or typed incorrectly.
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <motion.button
            type="button"
            whileHover={{ y: -2, scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={onGoHome}
            className="min-w-36 rounded-md border border-[#7ce9ff]/50 bg-[linear-gradient(180deg,#0ab0ff,#ff69b3)] px-6 py-2.5 text-sm font-semibold text-white shadow-[0_0_20px_rgba(124,233,255,0.35)] transition hover:brightness-110"
          >
            My account
          </motion.button>

          <motion.button
            type="button"
            whileHover={{ y: -2, scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={reloadPage}
            className="min-w-36 rounded-md border border-white/28 bg-transparent px-6 py-2.5 text-sm font-semibold text-white/90 transition hover:border-white/55 hover:text-white"
          >
            Reload
          </motion.button>
        </div>
      </motion.section>
    </main>
  );
}
