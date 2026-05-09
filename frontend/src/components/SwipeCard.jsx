import { motion, useMotionValue, useTransform } from "framer-motion";

const SWIPE_THRESHOLD = 120;

export default function SwipeCard({ profile, onSwipe }) {
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-200, 0, 200], [-10, 0, 10]);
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
      className="relative h-[500px] w-[min(92vw,405px)] overflow-hidden rounded-[2rem] border border-white/14 bg-glass shadow-[0_30px_90px_rgba(0,0,0,0.48)] backdrop-blur-2xl"
      initial={{ opacity: 0, scale: 0.96, y: 28 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ duration: 0.28, ease: "easeOut" }}
    >
      <img loading="lazy" decoding="async" src={profile.avatar_url} alt={profile.display_name} className="absolute inset-0 h-full w-full object-cover" />
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0.04)_0%,rgba(0,0,0,0.24)_42%,rgba(0,0,0,0.88)_100%)]" />

      <motion.div
        style={{ opacity: likeOpacity }}
        className="absolute left-4 top-4 rounded-full border border-[#d8c8ff]/55 bg-[#a78bfa]/18 px-4 py-1.5 font-accent text-sm uppercase tracking-[0.14em] text-[#eee7ff] shadow-[0_0_24px_rgba(167,139,250,0.35)] backdrop-blur-xl"
      >
        LIKE
      </motion.div>

      <motion.div
        style={{ opacity: nopeOpacity }}
        className="absolute right-4 top-4 rounded-full border border-[#ff9ec8]/55 bg-[#ff6fae]/18 px-4 py-1.5 font-accent text-sm uppercase tracking-[0.14em] text-[#ffd9ea] shadow-[0_0_24px_rgba(255,111,174,0.32)] backdrop-blur-xl"
      >
        NOPE
      </motion.div>

      <div className="absolute bottom-0 left-0 right-0 p-6">
        <h3 className="font-display text-4xl leading-none text-white drop-shadow-[0_10px_28px_rgba(0,0,0,0.46)]">{profile.display_name}</h3>
        <p className="text-sm text-white/75">{profile.city}</p>
        <p className="mt-2 text-sm text-white/80">{profile.bio}</p>
        <p className="mt-4 inline-flex rounded-full border border-white/14 bg-white/10 px-3 py-1 text-xs uppercase tracking-[0.16em] text-[#d8c8ff] backdrop-blur-xl">Vibe score {profile.vibe_score}</p>
      </div>
    </motion.article>
  );
}

