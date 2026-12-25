import { MoreVertical, Share2 } from 'lucide-react';
import { resolveEffectiveColors } from '../engine/particles';
import { ArtConfig, PALETTES, WEEKLY_BARS } from '../engine/types';

interface ScreenTimeOverlayProps {
  config: Pick<ArtConfig, 'palette' | 'background' | 'dotPrimary' | 'dotSecondary' | 'invert' | 'contrast'>;
}

/**
 * Reusable screen-time mockup overlay shared by ProceduralCanvas and BrailleDotCanvas.
 * Adapts text, icon, and weekly bar contrast cleanly in both normal and inverted modes.
 */
export function ScreenTimeOverlay({ config }: ScreenTimeOverlayProps) {
  const activePalette = PALETTES.find((pal) => pal.id === config.palette) ?? PALETTES[0];
  const effectiveColors = resolveEffectiveColors(config);
  const primaryText = config.invert ? effectiveColors.dotPrimary : activePalette.inkText;
  const actionColor = config.invert ? effectiveColors.dotPrimary : activePalette.accentBarActive;
  const activeBarColor = config.invert ? effectiveColors.dotPrimary : activePalette.accentBarActive;
  const inactiveBarColor = config.invert ? effectiveColors.dotSecondary : activePalette.accentBar;

  return (
    <div
      className="pointer-events-none absolute inset-0 flex flex-col justify-between p-6 sm:p-7"
      style={{ color: primaryText }}
    >
      <div className="pt-[18%] flex items-start justify-between">
        <div
          className="rounded-xl px-2 py-1 -ml-2"
          style={{
            background: `radial-gradient(ellipse at 40% 50%, ${effectiveColors.background}E6 42%, transparent 82%)`,
          }}
        >
          <p className="text-[11px] tracking-[0.08em] uppercase font-semibold opacity-85">
            Total · Dec 23
          </p>
          <p className="mt-1 text-[44px] sm:text-[52px] leading-none font-medium tracking-[-0.03em] tabular-nums">
            5h 28m
          </p>
        </div>
        <div
          className="flex items-center gap-2.5 p-1.5 rounded-full"
          style={{
            color: actionColor,
            backgroundColor: `${effectiveColors.background}CC`,
          }}
        >
          <Share2 className="w-4 h-4" strokeWidth={2.2} />
          <MoreVertical className="w-4 h-4" strokeWidth={2.2} />
        </div>
      </div>

      <div className="pb-[10%] px-2 grid grid-cols-7 gap-2 items-end h-[42%]">
        {WEEKLY_BARS.map((bar, idx) => (
          <div key={idx} className="flex flex-col items-center justify-end h-full gap-2.5">
            <div className="flex-1 w-full flex items-end justify-center">
              {bar.ratio > 0 && (
                <div
                  className="w-[14px] sm:w-[16px] rounded-full transition-opacity duration-200"
                  style={{
                    height: `${Math.round(bar.ratio * 100)}%`,
                    backgroundColor: bar.active ? activeBarColor : inactiveBarColor,
                    opacity: bar.active ? 0.96 : 0.84,
                  }}
                />
              )}
            </div>
            <span
              className="text-[11px] font-medium"
              style={{
                color: bar.active ? activeBarColor : primaryText,
                opacity: bar.active ? 1 : 0.72,
              }}
            >
              {bar.day}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
