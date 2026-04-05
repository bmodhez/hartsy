import { motion, useMotionValue, useTransform } from "framer-motion";

const SWIPE_THRESHOLD = 120;

export default function SwipeCard({ profile, onSwipe }) {
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-200, 0, 200], [-16, 0, 16]);
  const likeOpacity = useTransform(x, [0, 80, 180], [0, 0.5, 1]);
  const nopeOpacity = useTransform(x, [-180, -80, 0], [1, 0.5, 0]);

  const handleDragEnd = (_, info) => {
    const delta = info.offset.x;
    if (delta > SWIPE_THRESHOLD) {
      onSwipe("RIGHT", profile);
      return;
    }
    if (delta < -SWIPE_THRESHOLD) {
      onSwipe("LEFT", profile);
      return;
    }
  };

  return (
    <motion.article
      drag="x"
      style={{ x, rotate }}
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.2}
      whileTap={{ scale: 0.98 }}
      onDragEnd={handleDragEnd}
      className="relative h-[470px] w-[min(92vw,390px)] overflow-hidden rounded-[2rem] border border-white/20 bg-glass backdrop-blur-xl"
      initial={{ opacity: 0, scale: 0.96, y: 28 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ duration: 0.28, ease: "easeOut" }}
    >
      <img src={profile.avatar_url} alt={profile.display_name} className="absolute inset-0 h-full w-full object-cover" />
      <div className="absolute inset-0 bg-gradient-to-t from-black via-black/30 to-transparent" />

      <motion.div
        style={{ opacity: likeOpacity }}
        className="absolute left-4 top-4 rounded-xl border border-neonBlue bg-neonBlue/20 px-3 py-1 font-display text-lg text-neonBlue shadow-neonBlue"
      >
        LIKE
      </motion.div>

      <motion.div
        style={{ opacity: nopeOpacity }}
        className="absolute right-4 top-4 rounded-xl border border-neonRed bg-neonRed/20 px-3 py-1 font-display text-lg text-neonRed shadow-neonRed"
      >
        NOPE
      </motion.div>

      <div className="absolute bottom-0 left-0 right-0 p-6">
        <h3 className="font-display text-3xl text-white">{profile.display_name}</h3>
        <p className="text-sm text-white/75">{profile.city}</p>
        <p className="mt-2 text-sm text-white/80">{profile.bio}</p>
        <p className="mt-3 text-xs uppercase tracking-[0.22em] text-neonBlue/90">Vibe score {profile.vibe_score}</p>
      </div>
    </motion.article>
  );
}
