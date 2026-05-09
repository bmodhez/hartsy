import React from "react";

const BOOST_BOX_HEIGHT = 780;
const DEFAULT_SIDEBAR_WIDTH = 200;
const DEFAULT_VIEWS_BOX_HEIGHT = 780;

const MESSAGE_SLOT_HEIGHT = 600;
const MESSAGE_SIDEBAR_WIDTH = 160;
const MESSAGE_SIDEBAR_GAP = 16;
const MESSAGE_BOOST_BOX_HEIGHT = 230;
const MESSAGE_VIEWS_BOX_HEIGHT = 600;

export default function ConversionSidebar({
  onBoostNow,
  onUnlockViews,
  viewedCount = 23,
  className = "",
  variant = "default",
  showBoostCard = true,
  compact = false,
}) {
  const isMessagesVariant = variant === "messages";
  const railMinHeight = compact
    ? "auto"
    : isMessagesVariant
    ? MESSAGE_SLOT_HEIGHT
    : showBoostCard
      ? BOOST_BOX_HEIGHT + DEFAULT_VIEWS_BOX_HEIGHT + 80
      : DEFAULT_VIEWS_BOX_HEIGHT;
  const railWidth = compact ? "100%" : isMessagesVariant ? MESSAGE_SIDEBAR_WIDTH : DEFAULT_SIDEBAR_WIDTH;
  const boostHeight = compact ? "auto" : isMessagesVariant ? MESSAGE_BOOST_BOX_HEIGHT : BOOST_BOX_HEIGHT;
  const viewsHeight = compact ? "auto" : isMessagesVariant ? MESSAGE_VIEWS_BOX_HEIGHT : DEFAULT_VIEWS_BOX_HEIGHT;
  const railGapClass = compact ? "gap-3" : isMessagesVariant ? "gap-4" : "gap-8";
  const viewsEyebrowClass = isMessagesVariant
    ? "text-[10px] font-semibold uppercase tracking-[0.14em] text-[#d8c8ff]"
    : "text-[11px] font-semibold uppercase tracking-[0.14em] text-[#d8c8ff]";
  const viewsCountClass = isMessagesVariant
    ? "mt-2 text-[2.1rem] font-bold leading-[0.9] text-white"
    : "mt-2 text-[2.6rem] font-bold leading-[0.9] text-white";
  const viewsBodyClass = isMessagesVariant
    ? "mt-2 text-[1.05rem] font-semibold leading-tight text-white"
    : "mt-2 text-[1.35rem] font-semibold leading-tight text-white";

  return (
    <div
      className={`flex flex-col ${railGapClass} ${className}`.trim()}
      style={{
        minHeight: typeof railMinHeight === "number" ? `${railMinHeight}px` : railMinHeight,
        width: typeof railWidth === "number" ? `${railWidth}px` : railWidth,
      }}
    >
      {showBoostCard ? (
      <section
        className={`flex shrink-0 flex-col rounded-2xl border border-[#f7d58b]/38 bg-[linear-gradient(165deg,rgba(255,255,255,0.08),rgba(255,255,255,0.035))] p-3 shadow-[0_24px_60px_rgba(0,0,0,0.36)] backdrop-blur-2xl ${compact ? "min-h-[170px]" : ""}`.trim()}
        style={{ height: typeof boostHeight === "number" ? `${boostHeight}px` : boostHeight }}
      >
        <div className="flex flex-1 flex-col items-center justify-center text-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#ffd0a8]">Most Important</p>
          <h3 className={`mt-2 font-bold leading-[0.95] text-white ${compact ? "text-[1.45rem]" : "text-[1.9rem]"}`.trim()}>Get More Matches</h3>
          <p className={`mt-3 leading-relaxed text-white/82 ${compact ? "text-xs" : "text-sm"}`.trim()}>
            Boost your profile now. Be seen by 10x more people.
          </p>
        </div>
        <button
          type="button"
          onClick={onBoostNow}
          className="mt-auto w-full rounded-lg border border-[#ff9a4a]/70 bg-[linear-gradient(140deg,rgba(255,138,61,0.28),rgba(255,112,36,0.2))] px-3 py-2 text-sm font-semibold text-[#ffe7d2] transition hover:brightness-110"
        >
          Boost Now
        </button>
        <p className="mt-2 text-[10px] uppercase tracking-[0.1em] text-white/60">Plans: Rs 39 to Rs 399</p>
      </section>
      ) : null}

      <section
        className={`flex shrink-0 flex-col rounded-2xl border border-[#d8c8ff]/30 bg-[linear-gradient(165deg,rgba(255,255,255,0.075),rgba(255,255,255,0.03))] p-3 shadow-[0_24px_60px_rgba(0,0,0,0.32)] backdrop-blur-2xl ${compact ? "min-h-[170px]" : ""}`.trim()}
        style={{ height: typeof viewsHeight === "number" ? `${viewsHeight}px` : viewsHeight }}
      >
        <div className="flex flex-1 flex-col items-center justify-center text-center">
          <p className={viewsEyebrowClass}>Today</p>
          <h3 className={viewsCountClass}>{viewedCount}</h3>
          <p className={viewsBodyClass}>people viewed your profile</p>
          <div className="mt-3 rounded-lg border border-white/10 bg-black/30 px-2 py-2 text-xs text-white/65 blur-[2px]">
            <p>Rahul, A***, S****, N****, and more</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onUnlockViews}
          className="mt-auto w-full rounded-lg border border-[#a78bfa]/60 bg-[linear-gradient(135deg,rgba(167,139,250,0.26),rgba(255,111,174,0.14))] px-3 py-2 text-sm font-semibold text-[#ddf5ff] transition hover:brightness-110"
        >
          Unlock to see
        </button>
      </section>
    </div>
  );
}
