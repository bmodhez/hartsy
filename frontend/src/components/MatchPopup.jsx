import { AnimatePresence, motion } from "framer-motion";

export default function MatchPopup({ open, name, onClose }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <motion.div
            initial={{ scale: 0.8, y: 24 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.9, y: 18, opacity: 0 }}
            className="w-full max-w-sm rounded-3xl border border-neonBlue/60 bg-white/10 p-6 text-center shadow-neonBlue backdrop-blur-xl"
          >
            <p className="font-display text-3xl text-neonBlue">It's a Match!</p>
            <p className="mt-2 text-white/85">You and {name} liked each other.</p>
            <button
              type="button"
              onClick={onClose}
              className="mt-5 rounded-full border border-white/20 bg-white/10 px-5 py-2 text-sm font-semibold text-white transition hover:bg-white/20"
            >
              Start Chat
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
