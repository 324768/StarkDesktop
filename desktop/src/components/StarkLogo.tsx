import React, { useId } from "react";
import type { LogoSeries, LogoVariant, ThemeMode } from "../types";

export interface LogoSeriesMeta {
  id: LogoSeries;
  code: string;
  folder: string;
  name: string;
  subtitle: string;
  animated: boolean;
}

export const LOGO_SERIES_CATALOG: LogoSeriesMeta[] = [
  {
    id: "si",
    code: "02",
    folder: "02-si-silicon-star",
    name: "Si✦ 硅星",
    subtitle: "Si✦ ↔ S.T.A.R.K. 硅晶星标动效",
    animated: true,
  },
  {
    id: "crest",
    code: "01",
    folder: "01-crest-S-slash-star",
    name: "S\\✦ 锐棱徽章",
    subtitle: "S\\✦ ↔ S.T.A.R.K. 锋锐斜杠徽章动效",
    animated: true,
  },
  {
    id: "s-star",
    code: "03",
    folder: "03-s-star-minimal",
    name: "S✦ 极简星标",
    subtitle: "S✦ ↔ S.T.A.R.K. 极简逐字浮现动效",
    animated: true,
  },
  {
    id: "wordmark",
    code: "00",
    folder: "00-full-wordmark",
    name: "S.T.A.R.K. 完整字标",
    subtitle: "品牌全称静态标准字标",
    animated: false,
  },
];

/**
 * Official S.T.A.R.K. Square Emblem Icons across all 4 official series:
 *  - 02-si-silicon-star (Si✦)
 *  - 01-crest-S-slash-star (S\✦)
 *  - 03-s-star-minimal (S✦)
 *  - 00-full-wordmark (S.T.A.R.K.)
 */
export const StarkIcon: React.FC<{
  size?: number;
  withTile?: boolean;
  theme?: ThemeMode;
  series?: LogoSeries;
  variant?: LogoVariant;
  className?: string;
}> = ({
  size = 22,
  withTile = false,
  theme = "dark",
  series = "si",
  variant = "auto",
  className,
}) => {
  const isHighlight = variant === "highlight";
  const fg = withTile
    ? isHighlight
      ? "#FFFFFF"
      : theme === "dark"
        ? "#FFFFFF"
        : "#141413"
    : "currentColor";
  const starFg = withTile && isHighlight ? "#38BDF8" : fg;
  const tileBg = isHighlight ? "#06080F" : theme === "dark" ? "#0A0A0B" : "#F5F3EE";

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      width={size}
      height={size}
      className={className}
      aria-label="S.T.A.R.K."
    >
      {withTile && <rect width="512" height="512" rx="108" fill={tileBg} />}

      {series === "crest" ? (
        <g transform="translate(83.86, 145.42) scale(2.2800)">
          <path
            d="M 68.5 22.5 C 66.5 12.2 56.8 7.5 39.2 7.5 C 21.8 7.5 10.5 14.0 10.5 26.2 C 10.5 37.8 19.5 43.2 37.0 46.2 L 44.5 47.5 C 62.0 50.5 70.5 57.5 70.5 71.5 C 70.5 85.8 58.2 92.5 38.2 92.5 C 19.2 92.5 9.2 86.2 7.0 75.5"
            fill="none"
            stroke={fg}
            strokeWidth="15.5"
            strokeLinecap="butt"
          />
          <g transform="translate(99, 0)">
            <g transform="translate(8, 50) skewX(14.5) translate(-8, -50)">
              <rect x="0" y="0" width="16" height="100" fill={fg} />
            </g>
          </g>
          <g transform="translate(130, 12) scale(0.92)">
            <path
              d="M 0 -16.5 C 0.9 -3.8, 3.6 -0.9, 14.8 0 C 3.6 0.9, 0.9 3.8, 0 16.5 C -0.9 3.8, -3.6 0.9, -14.8 0 C -3.6 -0.9, -0.9 -3.8, 0 -16.5 Z"
              fill={starFg}
            />
          </g>
        </g>
      ) : series === "s-star" ? (
        <g transform="translate(98.53, 120.34) scale(2.6600)">
          <path
            d="M 68.5 22.5 C 66.5 12.2 56.8 7.5 39.2 7.5 C 21.8 7.5 10.5 14.0 10.5 26.2 C 10.5 37.8 19.5 43.2 37.0 46.2 L 44.5 47.5 C 62.0 50.5 70.5 57.5 70.5 71.5 C 70.5 85.8 58.2 92.5 38.2 92.5 C 19.2 92.5 9.2 86.2 7.0 75.5"
            fill="none"
            stroke={fg}
            strokeWidth="15.5"
            strokeLinecap="butt"
          />
          <g transform="translate(96, 86) scale(1.04)">
            <path
              d="M 0 -16.5 C 0.9 -3.8, 3.6 -0.9, 14.8 0 C 3.6 0.9, 0.9 3.8, 0 16.5 C -0.9 3.8, -3.6 0.9, -14.8 0 C -3.6 -0.9, -0.9 -3.8, 0 -16.5 Z"
              fill={starFg}
            />
          </g>
        </g>
      ) : series === "wordmark" ? (
        <g transform="translate(46, 224) scale(0.65)">
          <path
            d="M 68.5 22.5 C 66.5 12.2 56.8 7.5 39.2 7.5 C 21.8 7.5 10.5 14.0 10.5 26.2 C 10.5 37.8 19.5 43.2 37.0 46.2 L 44.5 47.5 C 62.0 50.5 70.5 57.5 70.5 71.5 C 70.5 85.8 58.2 92.5 38.2 92.5 C 19.2 92.5 9.2 86.2 7.0 75.5"
            fill="none"
            stroke={fg}
            strokeWidth="16"
            strokeLinecap="butt"
          />
          <circle cx="95" cy="92" r="8.2" fill={starFg} />
          <g transform="translate(130, 0)">
            <rect x="0" y="0" width="74" height="16" fill={fg} />
            <rect x="29" y="0" width="16" height="100" fill={fg} />
          </g>
          <circle cx="219" cy="92" r="8.2" fill={starFg} />
          <g transform="translate(254, 0)">
            <path d="M 35.5 0 L 52.5 0 L 88 100 L 70.8 100 L 44 21.5 L 17.2 100 L 0 100 Z" fill={fg} />
            <path d="M 20.5 66.5 L 67.5 66.5 L 72.0 80.5 L 16.0 80.5 Z" fill={fg} />
          </g>
          <circle cx="359" cy="92" r="8.2" fill={starFg} />
          <g transform="translate(394, 0)">
            <path
              d="M 0 0 L 47.5 0 C 66.5 0 77.5 11.5 77.5 30.2 C 77.5 49.0 66.5 60.5 47.5 60.5 L 15.5 60.5 L 15.5 100 L 0 100 Z M 15.5 14.8 L 15.5 45.7 L 45.8 45.7 C 56.2 45.7 61.8 39.8 61.8 30.2 C 61.8 20.6 56.2 14.8 45.8 14.8 Z"
              fill={fg}
              fillRule="evenodd"
            />
            <path d="M 41.5 56.5 L 58.0 56.5 L 80 100 L 62.2 100 Z" fill={fg} />
          </g>
          <circle cx="493" cy="92" r="8.2" fill={starFg} />
          <g transform="translate(528, 0)">
            <rect x="0" y="0" width="16" height="100" fill={fg} />
            <path d="M 61.5 0 L 82 0 L 40.0 50 L 82 100 L 61.5 100 L 19.5 50 Z" fill={fg} />
          </g>
          {variant === "keepstar" ? (
            <g transform="translate(627, 92) scale(0.76)">
              <path
                d="M 0 -16.5 C 0.9 -3.8, 3.6 -0.9, 14.8 0 C 3.6 0.9, 0.9 3.8, 0 16.5 C -0.9 3.8, -3.6 0.9, -14.8 0 C -3.6 -0.9, -0.9 -3.8, 0 -16.5 Z"
                fill={starFg}
              />
            </g>
          ) : (
            <circle cx="627" cy="92" r="8.2" fill={starFg} />
          )}
        </g>
      ) : (
        <g transform="translate(98.56, 137.92) scale(2.4600)">
          <path
            d="M 68.5 22.5 C 66.5 12.2 56.8 7.5 39.2 7.5 C 21.8 7.5 10.5 14.0 10.5 26.2 C 10.5 37.8 19.5 43.2 37.0 46.2 L 44.5 47.5 C 62.0 50.5 70.5 57.5 70.5 71.5 C 70.5 85.8 58.2 92.5 38.2 92.5 C 19.2 92.5 9.2 86.2 7.0 75.5"
            fill="none"
            stroke={fg}
            strokeWidth="15.5"
            strokeLinecap="butt"
          />
          <g transform="translate(105, 0)">
            <g transform="translate(8, 100) skewX(12) translate(-8, -100)">
              <rect x="0" y="34" width="16" height="66" fill={fg} />
            </g>
          </g>
          <g transform="translate(94.08, 11)">
            <path
              d="M 0 -16.5 C 0.9 -3.8, 3.6 -0.9, 14.8 0 C 3.6 0.9, 0.9 3.8, 0 16.5 C -0.9 3.8, -3.6 0.9, -14.8 0 C -3.6 -0.9, -0.9 -3.8, 0 -16.5 Z"
              fill={starFg}
            />
          </g>
        </g>
      )}
    </svg>
  );
};

/**
 * Official S.T.A.R.K. Multi-Series Animated & Wordmark Logo Renderer
 * Supports all 4 official packs from desktop/assets/logos/:
 *  - 00-full-wordmark
 *  - 01-crest-S-slash-star
 *  - 02-si-silicon-star
 *  - 03-s-star-minimal
 */
export const StarkAnimatedLogo: React.FC<{
  theme: ThemeMode;
  series?: LogoSeries;
  variant?: LogoVariant;
  showCardBackground?: boolean;
}> = ({ theme, series = "si", variant = "auto", showCardBackground = false }) => {
  const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const isHighlight = variant === "highlight";
  const isKeepStar = variant === "keepstar";
  const uid = `${series}-${isHighlight ? "hl" : isKeepStar ? "ks" : theme}-${reactId}`;

  const bgFill = isHighlight
    ? "#06080F"
    : theme === "dark"
      ? "#0A0A0B"
      : "#F5F3EE";
  const primaryFg = isHighlight
    ? "#FFFFFF"
    : theme === "dark"
      ? "#FFFFFF"
      : "#141413";
  const secondaryFg = isHighlight ? "#64748B" : primaryFg;
  const starDotFg = isHighlight ? "#38BDF8" : primaryFg;

  // 00-full-wordmark: Static Brand Wordmark
  if (series === "wordmark") {
    return (
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="170 65 860 220" aria-label="S.T.A.R.K. Full Wordmark">
        {(showCardBackground || isHighlight) && (
          <rect x="170" y="65" width="860" height="220" rx="22" fill={bgFill} />
        )}
        <g transform="translate(230.60, 122.00) scale(1.16)">
          <path
            d="M 68.5 22.5 C 66.5 12.2 56.8 7.5 39.2 7.5 C 21.8 7.5 10.5 14.0 10.5 26.2 C 10.5 37.8 19.5 43.2 37.0 46.2 L 44.5 47.5 C 62.0 50.5 70.5 57.5 70.5 71.5 C 70.5 85.8 58.2 92.5 38.2 92.5 C 19.2 92.5 9.2 86.2 7.0 75.5"
            fill="none"
            stroke={primaryFg}
            strokeWidth="15.5"
            strokeLinecap="butt"
          />
          <circle cx="95" cy="92" r="7.8" fill={starDotFg} />
          <g transform="translate(130, 0)">
            <rect x="0" y="0" width="74" height="15.5" fill={secondaryFg} />
            <rect x="29.25" y="0" width="15.5" height="100" fill={secondaryFg} />
          </g>
          <circle cx="219" cy="92" r="7.8" fill={starDotFg} />
          <g transform="translate(254, 0)">
            <path d="M 35.5 0 L 52.5 0 L 88 100 L 70.8 100 L 44 21.5 L 17.2 100 L 0 100 Z" fill={secondaryFg} />
            <path d="M 20.5 66.5 L 67.5 66.5 L 72.0 80.5 L 16.0 80.5 Z" fill={secondaryFg} />
          </g>
          <circle cx="359" cy="92" r="7.8" fill={starDotFg} />
          <g transform="translate(394, 0)">
            <path
              d="M 0 0 L 47.5 0 C 66.5 0 77.5 11.5 77.5 30.2 C 77.5 49.0 66.5 60.5 47.5 60.5 L 15.5 60.5 L 15.5 100 L 0 100 Z M 15.5 14.8 L 15.5 45.7 L 45.8 45.7 C 56.2 45.7 61.8 39.8 61.8 30.2 C 61.8 20.6 56.2 14.8 45.8 14.8 Z"
              fill={secondaryFg}
              fillRule="evenodd"
            />
            <path d="M 41.5 56.5 L 58.0 56.5 L 80 100 L 62.2 100 Z" fill={secondaryFg} />
          </g>
          <circle cx="493" cy="92" r="7.8" fill={starDotFg} />
          <g transform="translate(528, 0)">
            <rect x="0" y="0" width="16" height="100" fill={primaryFg} />
            <path d="M 61.5 0 L 82 0 L 40.0 50 L 82 100 L 61.5 100 L 19.5 50 Z" fill={secondaryFg} />
          </g>
          {isKeepStar ? (
            <g transform="translate(627, 92) scale(0.72)">
              <path
                d="M 0 -16.5 C 0.9 -3.8, 3.6 -0.9, 14.8 0 C 3.6 0.9, 0.9 3.8, 0 16.5 C -0.9 3.8, -3.6 0.9, -14.8 0 C -3.6 -0.9, -0.9 -3.8, 0 -16.5 Z"
                fill={starDotFg}
              />
            </g>
          ) : (
            <circle cx="627" cy="92" r="7.8" fill={starDotFg} />
          )}
        </g>
      </svg>
    );
  }

  // 03-s-star-minimal: Staggered S✦ ↔ S.T.A.R.K. Morph
  if (series === "s-star") {
    const sStarKf = isKeepStar
      ? `
        0.00%, 22.00% { transform: translate(355.00px, 86.00px) rotate(0.0deg) scale(1.040); opacity: 1.000; }
        24.00% { transform: translate(355.63px, 85.07px) rotate(0.4deg) scale(1.039); opacity: 1.000; }
        26.00% { transform: translate(360.04px, 78.70px) rotate(3.3deg) scale(1.034); opacity: 1.000; }
        28.00% { transform: translate(372.00px, 62.47px) rotate(11.2deg) scale(1.020); opacity: 1.000; }
        30.00% { transform: translate(395.30px, 35.40px) rotate(26.7deg) scale(0.993); opacity: 1.000; }
        32.00% { transform: translate(433.70px, 3.84px) rotate(52.1deg) scale(0.947); opacity: 1.000; }
        34.00% { transform: translate(491.00px, -13.00px) rotate(90.0deg) scale(0.880); opacity: 1.000; }
        36.00% { transform: translate(548.30px, 6.37px) rotate(127.9deg) scale(0.813); opacity: 1.000; }
        38.00% { transform: translate(586.70px, 39.62px) rotate(153.3deg) scale(0.767); opacity: 1.000; }
        40.00% { transform: translate(610.00px, 67.72px) rotate(168.8deg) scale(0.740); opacity: 1.000; }
        42.00% { transform: translate(621.96px, 84.47px) rotate(176.7deg) scale(0.726); opacity: 1.000; }
        44.00% { transform: translate(626.37px, 91.04px) rotate(179.6deg) scale(0.721); opacity: 1.000; }
        46.00%, 72.00% { transform: translate(627.00px, 92.00px) rotate(180.0deg) scale(0.720); opacity: 1.000; }
        73.67% { transform: translate(626.37px, 91.04px) rotate(179.6deg) scale(0.721); opacity: 1.000; }
        75.33% { transform: translate(621.96px, 84.47px) rotate(176.7deg) scale(0.726); opacity: 1.000; }
        77.00% { transform: translate(610.00px, 67.72px) rotate(168.8deg) scale(0.740); opacity: 1.000; }
        78.67% { transform: translate(586.70px, 39.62px) rotate(153.3deg) scale(0.767); opacity: 1.000; }
        80.33% { transform: translate(548.30px, 6.37px) rotate(127.9deg) scale(0.813); opacity: 1.000; }
        82.00% { transform: translate(491.00px, -13.00px) rotate(90.0deg) scale(0.880); opacity: 1.000; }
        83.67% { transform: translate(433.70px, 3.84px) rotate(52.1deg) scale(0.947); opacity: 1.000; }
        85.33% { transform: translate(395.30px, 35.40px) rotate(26.7deg) scale(0.993); opacity: 1.000; }
        87.00% { transform: translate(372.00px, 62.47px) rotate(11.2deg) scale(1.020); opacity: 1.000; }
        88.67% { transform: translate(360.04px, 78.70px) rotate(3.3deg) scale(1.034); opacity: 1.000; }
        90.33% { transform: translate(355.63px, 85.07px) rotate(0.4deg) scale(1.039); opacity: 1.000; }
        92.00%, 100.00% { transform: translate(355.00px, 86.00px) rotate(0.0deg) scale(1.040); opacity: 1.000; }
      `
      : `
        0.00%, 22.00% { transform: translate(355.00px, 86.00px) rotate(0.0deg) scale(1.040); opacity: 1.000; }
        24.00% { transform: translate(355.63px, 85.07px) rotate(0.4deg) scale(1.040); opacity: 1.000; }
        26.00% { transform: translate(360.04px, 78.70px) rotate(3.3deg) scale(1.040); opacity: 1.000; }
        28.00% { transform: translate(372.00px, 62.47px) rotate(11.2deg) scale(1.040); opacity: 1.000; }
        30.00% { transform: translate(395.30px, 35.40px) rotate(26.7deg) scale(1.040); opacity: 1.000; }
        32.00% { transform: translate(433.70px, 3.84px) rotate(52.1deg) scale(1.040); opacity: 1.000; }
        34.00% { transform: translate(491.00px, -13.00px) rotate(90.0deg) scale(1.040); opacity: 1.000; }
        36.00% { transform: translate(548.30px, 6.37px) rotate(127.9deg) scale(1.040); opacity: 1.000; }
        38.00% { transform: translate(586.70px, 39.62px) rotate(153.3deg) scale(1.040); opacity: 1.000; }
        40.00% { transform: translate(610.00px, 67.72px) rotate(168.8deg) scale(1.040); opacity: 1.000; }
        42.00% { transform: translate(621.96px, 84.47px) rotate(176.7deg) scale(1.000); opacity: 0.934; }
        44.00% { transform: translate(626.37px, 91.04px) rotate(179.6deg) scale(0.492); opacity: 0.100; }
        46.00%, 72.00% { transform: translate(627.00px, 92.00px) rotate(180.0deg) scale(0.340); opacity: 0.000; }
        73.67% { transform: translate(626.37px, 91.04px) rotate(179.6deg) scale(0.492); opacity: 0.100; }
        75.33% { transform: translate(621.96px, 84.47px) rotate(176.7deg) scale(1.000); opacity: 0.934; }
        77.00% { transform: translate(610.00px, 67.72px) rotate(168.8deg) scale(1.040); opacity: 1.000; }
        78.67% { transform: translate(586.70px, 39.62px) rotate(153.3deg) scale(1.040); opacity: 1.000; }
        80.33% { transform: translate(548.30px, 6.37px) rotate(127.9deg) scale(1.040); opacity: 1.000; }
        82.00% { transform: translate(491.00px, -13.00px) rotate(90.0deg) scale(1.040); opacity: 1.000; }
        83.67% { transform: translate(433.70px, 3.84px) rotate(52.1deg) scale(1.040); opacity: 1.000; }
        85.33% { transform: translate(395.30px, 35.40px) rotate(26.7deg) scale(1.040); opacity: 1.000; }
        87.00% { transform: translate(372.00px, 62.47px) rotate(11.2deg) scale(1.040); opacity: 1.000; }
        88.67% { transform: translate(360.04px, 78.70px) rotate(3.3deg) scale(1.040); opacity: 1.000; }
        90.33% { transform: translate(355.63px, 85.07px) rotate(0.4deg) scale(1.040); opacity: 1.000; }
        92.00%, 100.00% { transform: translate(355.00px, 86.00px) rotate(0.0deg) scale(1.040); opacity: 1.000; }
      `;
    const d5Kf = isKeepStar
      ? `0%, 100% { opacity: 0; }`
      : `0%, 42% { opacity: 0; } 47%, 69% { opacity: 1; } 74%, 100% { opacity: 0; }`;

    const css = `
      .s3-S-${uid}    { animation: a3-S-${uid} 7.2s cubic-bezier(0.42, 0, 0.58, 1) infinite; }
      .s3-D1-${uid}   { animation: a3-D1-${uid} 7.2s cubic-bezier(0.42, 0, 0.58, 1) infinite; }
      .s3-T-${uid}    { animation: a3-T-${uid} 7.2s cubic-bezier(0.42, 0, 0.58, 1) infinite; }
      .s3-D2-${uid}   { animation: a3-D2-${uid} 7.2s cubic-bezier(0.42, 0, 0.58, 1) infinite; }
      .s3-A-${uid}    { animation: a3-A-${uid} 7.2s cubic-bezier(0.42, 0, 0.58, 1) infinite; }
      .s3-D3-${uid}   { animation: a3-D3-${uid} 7.2s cubic-bezier(0.42, 0, 0.58, 1) infinite; }
      .s3-R-${uid}    { animation: a3-R-${uid} 7.2s cubic-bezier(0.42, 0, 0.58, 1) infinite; }
      .s3-D4-${uid}   { animation: a3-D4-${uid} 7.2s cubic-bezier(0.42, 0, 0.58, 1) infinite; }
      .s3-K-${uid}    { animation: a3-K-${uid} 7.2s cubic-bezier(0.42, 0, 0.58, 1) infinite; }
      .s3-KA-${uid}   { animation: a3-KA-${uid} 7.2s cubic-bezier(0.22, 1, 0.36, 1) infinite; }
      .s3-D5-${uid}   { animation: a3-D5-${uid} 7.2s linear infinite; }
      .s3-star-${uid} { animation: a3-star-${uid} 7.2s linear infinite; }

      @keyframes a3-S-${uid}    { 0%, 22% { transform: translateX(259.00px); } 38%, 74% { transform: translateX(0px); } 90%, 100% { transform: translateX(259.00px); } }
      @keyframes a3-D1-${uid}   { 0%, 34% { transform: translateY(6px); opacity: 0; } 41%, 72% { transform: translateY(0px); opacity: 1; } 79%, 100% { transform: translateY(6px); opacity: 0; } }
      @keyframes a3-T-${uid}    { 0%, 33% { transform: translateY(14px); opacity: 0; } 41%, 71% { transform: translateY(0px); opacity: 1; } 79%, 100% { transform: translateY(14px); opacity: 0; } }
      @keyframes a3-D2-${uid}   { 0%, 36% { transform: translateY(6px); opacity: 0; } 43%, 70% { transform: translateY(0px); opacity: 1; } 77%, 100% { transform: translateY(6px); opacity: 0; } }
      @keyframes a3-A-${uid}    { 0%, 36% { transform: translateY(14px); opacity: 0; } 44%, 69% { transform: translateY(0px); opacity: 1; } 77%, 100% { transform: translateY(14px); opacity: 0; } }
      @keyframes a3-D3-${uid}   { 0%, 38% { transform: translateY(6px); opacity: 0; } 45%, 68% { transform: translateY(0px); opacity: 1; } 75%, 100% { transform: translateY(6px); opacity: 0; } }
      @keyframes a3-R-${uid}    { 0%, 38% { transform: translateY(14px); opacity: 0; } 46%, 68% { transform: translateY(0px); opacity: 1; } 75%, 100% { transform: translateY(14px); opacity: 0; } }
      @keyframes a3-D4-${uid}   { 0%, 40% { transform: translateY(6px); opacity: 0; } 47%, 67% { transform: translateY(0px); opacity: 1; } 74%, 100% { transform: translateY(6px); opacity: 0; } }
      @keyframes a3-K-${uid}    { 0%, 39% { transform: translate(528.00px, 14px); opacity: 0; } 46%, 67% { transform: translate(528.00px, 0px); opacity: 1; } 74%, 100% { transform: translate(528.00px, 14px); opacity: 0; } }
      @keyframes a3-KA-${uid}   { 0%, 41% { transform: translateX(-72px); opacity: 0; } 43% { opacity: 1; } 49%, 66% { transform: translateX(0px); opacity: 1; } 71% { opacity: 1; } 74%, 100% { transform: translateX(-72px); opacity: 0; } }
      @keyframes a3-D5-${uid}   { ${d5Kf} }
      @keyframes a3-star-${uid} { ${sStarKf} }
    `;

    return (
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="170 65 860 220" aria-label="S.T.A.R.K. Minimal Star Animated Logo">
        <defs>
          <clipPath id={`stark-k-clip-${uid}`}>
            <rect x="16" y="-8" width="90" height="116" />
          </clipPath>
        </defs>
        <style>{css}</style>
        {(showCardBackground || isHighlight) && (
          <rect x="170" y="65" width="860" height="220" rx="22" fill={bgFill} />
        )}
        <g transform="translate(230.60, 122.00) scale(1.16)">
          <g className={`s3-D1-${uid}`}><circle cx="95" cy="92" r="7.8" fill={starDotFg} /></g>
          <g className={`s3-T-${uid}`}>
            <g transform="translate(130, 0)">
              <rect x="0" y="0" width="74" height="15.5" fill={secondaryFg} />
              <rect x="29.25" y="0" width="15.5" height="100" fill={secondaryFg} />
            </g>
          </g>
          <g className={`s3-D2-${uid}`}><circle cx="219" cy="92" r="7.8" fill={starDotFg} /></g>
          <g className={`s3-A-${uid}`}>
            <g transform="translate(254, 0)">
              <path d="M 35.5 0 L 52.5 0 L 88 100 L 70.8 100 L 44 21.5 L 17.2 100 L 0 100 Z" fill={secondaryFg} />
              <path d="M 20.5 66.5 L 67.5 66.5 L 72.0 80.5 L 16.0 80.5 Z" fill={secondaryFg} />
            </g>
          </g>
          <g className={`s3-D3-${uid}`}><circle cx="359" cy="92" r="7.8" fill={starDotFg} /></g>
          <g className={`s3-R-${uid}`}>
            <g transform="translate(394, 0)">
              <path
                d="M 0 0 L 47.5 0 C 66.5 0 77.5 11.5 77.5 30.2 C 77.5 49.0 66.5 60.5 47.5 60.5 L 15.5 60.5 L 15.5 100 L 0 100 Z M 15.5 14.8 L 15.5 45.7 L 45.8 45.7 C 56.2 45.7 61.8 39.8 61.8 30.2 C 61.8 20.6 56.2 14.8 45.8 14.8 Z"
                fill={secondaryFg}
                fillRule="evenodd"
              />
              <path d="M 41.5 56.5 L 58.0 56.5 L 80 100 L 62.2 100 Z" fill={secondaryFg} />
            </g>
          </g>
          <g className={`s3-D4-${uid}`}><circle cx="493" cy="92" r="7.8" fill={starDotFg} /></g>
          <g className={`s3-K-${uid}`}>
            <g clipPath={`url(#stark-k-clip-${uid})`}>
              <g className={`s3-KA-${uid}`}>
                <path d="M 61.5 0 L 82 0 L 40.0 50 L 82 100 L 61.5 100 L 19.5 50 Z" fill={secondaryFg} />
              </g>
            </g>
            <rect x="0" y="0" width="16" height="100" fill={secondaryFg} />
          </g>
          <g className={`s3-D5-${uid}`}><circle cx="627" cy="92" r="7.8" fill={starDotFg} /></g>
          <g className={`s3-S-${uid}`}>
            <path
              d="M 68.5 22.5 C 66.5 12.2 56.8 7.5 39.2 7.5 C 21.8 7.5 10.5 14.0 10.5 26.2 C 10.5 37.8 19.5 43.2 37.0 46.2 L 44.5 47.5 C 62.0 50.5 70.5 57.5 70.5 71.5 C 70.5 85.8 58.2 92.5 38.2 92.5 C 19.2 92.5 9.2 86.2 7.0 75.5"
              fill="none"
              stroke={primaryFg}
              strokeWidth="15.5"
              strokeLinecap="butt"
            />
          </g>
          <g className={`s3-star-${uid}`}>
            <path
              d="M 0 -16.5 C 0.9 -3.8, 3.6 -0.9, 14.8 0 C 3.6 0.9, 0.9 3.8, 0 16.5 C -0.9 3.8, -3.6 0.9, -14.8 0 C -3.6 -0.9, -0.9 -3.8, 0 -16.5 Z"
              fill={starDotFg}
            />
          </g>
        </g>
      </svg>
    );
  }

  // 01-crest-S-slash-star: S\✦ Apex Crest Morph
  if (series === "crest") {
    const crestStarKf = isKeepStar
      ? `
        0.00%, 22.00% { transform: translate(376.50px, 12.00px) rotate(0.0deg) scale(0.920); opacity: 1.000; }
        23.83% { transform: translate(377.30px, 12.05px) rotate(0.4deg) scale(0.920); opacity: 1.000; }
        25.67% { transform: translate(382.88px, 12.39px) rotate(3.3deg) scale(0.916); opacity: 1.000; }
        27.50% { transform: translate(397.78px, 13.48px) rotate(11.2deg) scale(0.908); opacity: 1.000; }
        29.33% { transform: translate(425.73px, 16.28px) rotate(26.7deg) scale(0.890); opacity: 1.000; }
        31.17% { transform: translate(468.72px, 22.81px) rotate(52.1deg) scale(0.862); opacity: 1.000; }
        33.00% { transform: translate(525.75px, 37.00px) rotate(90.0deg) scale(0.820); opacity: 1.000; }
        34.83% { transform: translate(574.26px, 56.51px) rotate(127.9deg) scale(0.778); opacity: 1.000; }
        36.67% { transform: translate(602.00px, 72.58px) rotate(153.3deg) scale(0.750); opacity: 1.000; }
        38.50% { transform: translate(616.97px, 83.48px) rotate(168.8deg) scale(0.732); opacity: 1.000; }
        40.33% { transform: translate(624.11px, 89.43px) rotate(176.7deg) scale(0.724); opacity: 1.000; }
        42.17% { transform: translate(626.64px, 91.68px) rotate(179.6deg) scale(0.720); opacity: 1.000; }
        44.00%, 72.00% { transform: translate(627.00px, 92.00px) rotate(180.0deg) scale(0.720); opacity: 1.000; }
        73.67% { transform: translate(626.64px, 91.68px) rotate(179.6deg) scale(0.720); opacity: 1.000; }
        75.33% { transform: translate(624.11px, 89.43px) rotate(176.7deg) scale(0.724); opacity: 1.000; }
        77.00% { transform: translate(616.97px, 83.48px) rotate(168.8deg) scale(0.732); opacity: 1.000; }
        78.67% { transform: translate(602.00px, 72.58px) rotate(153.3deg) scale(0.750); opacity: 1.000; }
        80.33% { transform: translate(574.26px, 56.51px) rotate(127.9deg) scale(0.778); opacity: 1.000; }
        82.00% { transform: translate(525.75px, 37.00px) rotate(90.0deg) scale(0.820); opacity: 1.000; }
        83.67% { transform: translate(468.72px, 22.81px) rotate(52.1deg) scale(0.862); opacity: 1.000; }
        85.33% { transform: translate(425.73px, 16.28px) rotate(26.7deg) scale(0.890); opacity: 1.000; }
        87.00% { transform: translate(397.78px, 13.48px) rotate(11.2deg) scale(0.908); opacity: 1.000; }
        88.67% { transform: translate(382.88px, 12.39px) rotate(3.3deg) scale(0.916); opacity: 1.000; }
        90.33% { transform: translate(377.30px, 12.05px) rotate(0.4deg) scale(0.920); opacity: 1.000; }
        92.00%, 100.00% { transform: translate(376.50px, 12.00px) rotate(0.0deg) scale(0.920); opacity: 1.000; }
      `
      : `
        0.00%, 22.00% { transform: translate(376.50px, 12.00px) rotate(0.0deg) scale(0.920); opacity: 1.000; }
        23.83% { transform: translate(377.30px, 12.05px) rotate(0.4deg) scale(0.920); opacity: 1.000; }
        25.67% { transform: translate(382.88px, 12.39px) rotate(3.3deg) scale(0.920); opacity: 1.000; }
        27.50% { transform: translate(397.78px, 13.48px) rotate(11.2deg) scale(0.920); opacity: 1.000; }
        29.33% { transform: translate(425.73px, 16.28px) rotate(26.7deg) scale(0.920); opacity: 1.000; }
        31.17% { transform: translate(468.72px, 22.81px) rotate(52.1deg) scale(0.920); opacity: 1.000; }
        33.00% { transform: translate(525.75px, 37.00px) rotate(90.0deg) scale(0.920); opacity: 1.000; }
        34.83% { transform: translate(574.26px, 56.51px) rotate(127.9deg) scale(0.920); opacity: 1.000; }
        36.67% { transform: translate(602.00px, 72.58px) rotate(153.3deg) scale(0.920); opacity: 1.000; }
        38.50% { transform: translate(616.97px, 83.48px) rotate(168.8deg) scale(0.920); opacity: 1.000; }
        40.33% { transform: translate(624.11px, 89.43px) rotate(176.7deg) scale(0.887); opacity: 0.934; }
        42.17% { transform: translate(626.64px, 91.68px) rotate(179.6deg) scale(0.466); opacity: 0.100; }
        44.00%, 72.00% { transform: translate(627.00px, 92.00px) rotate(180.0deg) scale(0.340); opacity: 0.000; }
        73.67% { transform: translate(626.64px, 91.68px) rotate(179.6deg) scale(0.466); opacity: 0.100; }
        75.33% { transform: translate(624.11px, 89.43px) rotate(176.7deg) scale(0.887); opacity: 0.934; }
        77.00% { transform: translate(616.97px, 83.48px) rotate(168.8deg) scale(0.920); opacity: 1.000; }
        78.67% { transform: translate(602.00px, 72.58px) rotate(153.3deg) scale(0.920); opacity: 1.000; }
        80.33% { transform: translate(574.26px, 56.51px) rotate(127.9deg) scale(0.920); opacity: 1.000; }
        82.00% { transform: translate(525.75px, 37.00px) rotate(90.0deg) scale(0.920); opacity: 1.000; }
        83.67% { transform: translate(468.72px, 22.81px) rotate(52.1deg) scale(0.920); opacity: 1.000; }
        85.33% { transform: translate(425.73px, 16.28px) rotate(26.7deg) scale(0.920); opacity: 1.000; }
        87.00% { transform: translate(397.78px, 13.48px) rotate(11.2deg) scale(0.920); opacity: 1.000; }
        88.67% { transform: translate(382.88px, 12.39px) rotate(3.3deg) scale(0.920); opacity: 1.000; }
        90.33% { transform: translate(377.30px, 12.05px) rotate(0.4deg) scale(0.920); opacity: 1.000; }
        92.00%, 100.00% { transform: translate(376.50px, 12.00px) rotate(0.0deg) scale(0.920); opacity: 1.000; }
      `;
    const d5Kf = isKeepStar
      ? `0%, 100% { opacity: 0; }`
      : `0%, 40% { opacity: 0; } 45%, 70% { opacity: 1; } 75%, 100% { opacity: 0; }`;

    const css = `
      .c1-S-${uid}    { animation: ac1-S-${uid} 7.2s cubic-bezier(0.42, 0, 0.58, 1) infinite; }
      .c1-K-${uid}    { animation: ac1-K-${uid} 7.2s cubic-bezier(0.42, 0, 0.58, 1) infinite; }
      .c1-I-${uid}    { transform-origin: 8px 50px; animation: ac1-I-${uid} 7.2s cubic-bezier(0.42, 0, 0.58, 1) infinite; }
      .c1-KA-${uid}   { animation: ac1-KA-${uid} 7.2s cubic-bezier(0.22, 1, 0.36, 1) infinite; }
      .c1-TAR-${uid}  { animation: ac1-TAR-${uid} 7.2s cubic-bezier(0.22, 1, 0.36, 1) infinite; }
      .c1-D14-${uid}  { animation: ac1-D14-${uid} 7.2s cubic-bezier(0.22, 1, 0.36, 1) infinite; }
      .c1-D5-${uid}   { animation: ac1-D5-${uid} 7.2s linear infinite; }
      .c1-star-${uid} { animation: ac1-star-${uid} 7.2s linear infinite; }

      @keyframes ac1-S-${uid}    { 0%, 22% { transform: translateX(246.50px); } 38%, 74% { transform: translateX(0px); } 90%, 100% { transform: translateX(246.50px); } }
      @keyframes ac1-K-${uid}    { 0%, 22% { transform: translateX(345.50px); } 38%, 74% { transform: translateX(528.00px); } 90%, 100% { transform: translateX(345.50px); } }
      @keyframes ac1-I-${uid}    { 0%, 22% { transform: skewX(14.5deg); } 38%, 74% { transform: skewX(0deg); } 90%, 100% { transform: skewX(14.5deg); } }
      @keyframes ac1-KA-${uid}   { 0%, 34% { transform: translateX(-72px); opacity: 0; } 37% { opacity: 1; } 46%, 70% { transform: translateX(0px); opacity: 1; } 76% { opacity: 1; } 80%, 100% { transform: translateX(-72px); opacity: 0; } }
      @keyframes ac1-TAR-${uid}  { 0%, 35% { transform: translateY(14px); opacity: 0; } 45%, 69% { transform: translateY(0px); opacity: 1; } 77%, 100% { transform: translateY(14px); opacity: 0; } }
      @keyframes ac1-D14-${uid}  { 0%, 39% { transform: translateY(8px); opacity: 0; } 47%, 68% { transform: translateY(0px); opacity: 1; } 75%, 100% { transform: translateY(8px); opacity: 0; } }
      @keyframes ac1-D5-${uid}   { ${d5Kf} }
      @keyframes ac1-star-${uid} { ${crestStarKf} }
    `;

    return (
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="170 65 860 220" aria-label="S.T.A.R.K. Apex Crest Animated Logo">
        <defs>
          <clipPath id={`stark-k-clip-${uid}`}>
            <rect x="16" y="-8" width="90" height="116" />
          </clipPath>
        </defs>
        <style>{css}</style>
        {(showCardBackground || isHighlight) && (
          <rect x="170" y="65" width="860" height="220" rx="22" fill={bgFill} />
        )}
        <g transform="translate(230.60, 122.00) scale(1.16)">
          <g className={`c1-TAR-${uid}`}>
            <g transform="translate(130, 0)">
              <rect x="0" y="0" width="74" height="15.5" fill={secondaryFg} />
              <rect x="29.25" y="0" width="15.5" height="100" fill={secondaryFg} />
            </g>
            <g transform="translate(254, 0)">
              <path d="M 35.5 0 L 52.5 0 L 88 100 L 70.8 100 L 44 21.5 L 17.2 100 L 0 100 Z" fill={secondaryFg} />
              <path d="M 20.5 66.5 L 67.5 66.5 L 72.0 80.5 L 16.0 80.5 Z" fill={secondaryFg} />
            </g>
            <g transform="translate(394, 0)">
              <path
                d="M 0 0 L 47.5 0 C 66.5 0 77.5 11.5 77.5 30.2 C 77.5 49.0 66.5 60.5 47.5 60.5 L 15.5 60.5 L 15.5 100 L 0 100 Z M 15.5 14.8 L 15.5 45.7 L 45.8 45.7 C 56.2 45.7 61.8 39.8 61.8 30.2 C 61.8 20.6 56.2 14.8 45.8 14.8 Z"
                fill={secondaryFg}
                fillRule="evenodd"
              />
              <path d="M 41.5 56.5 L 58.0 56.5 L 80 100 L 62.2 100 Z" fill={secondaryFg} />
            </g>
          </g>
          <g className={`c1-D14-${uid}`}>
            <circle cx="95" cy="92" r="7.8" fill={starDotFg} />
            <circle cx="219" cy="92" r="7.8" fill={starDotFg} />
            <circle cx="359" cy="92" r="7.8" fill={starDotFg} />
            <circle cx="493" cy="92" r="7.8" fill={starDotFg} />
          </g>
          <g className={`c1-D5-${uid}`}>
            <circle cx="627" cy="92" r="7.8" fill={starDotFg} />
          </g>
          <g className={`c1-S-${uid}`}>
            <path
              d="M 68.5 22.5 C 66.5 12.2 56.8 7.5 39.2 7.5 C 21.8 7.5 10.5 14.0 10.5 26.2 C 10.5 37.8 19.5 43.2 37.0 46.2 L 44.5 47.5 C 62.0 50.5 70.5 57.5 70.5 71.5 C 70.5 85.8 58.2 92.5 38.2 92.5 C 19.2 92.5 9.2 86.2 7.0 75.5"
              fill="none"
              stroke={primaryFg}
              strokeWidth="15.5"
              strokeLinecap="butt"
            />
          </g>
          <g className={`c1-K-${uid}`}>
            <g clipPath={`url(#stark-k-clip-${uid})`}>
              <g className={`c1-KA-${uid}`}>
                <path d="M 61.5 0 L 82 0 L 40.0 50 L 82 100 L 61.5 100 L 19.5 50 Z" fill={secondaryFg} />
              </g>
            </g>
            <g className={`c1-I-${uid}`}>
              <rect x="0" y="0" width="16" height="100" fill={primaryFg} />
            </g>
          </g>
          <g className={`c1-star-${uid}`}>
            <path
              d="M 0 -16.5 C 0.9 -3.8, 3.6 -0.9, 14.8 0 C 3.6 0.9, 0.9 3.8, 0 16.5 C -0.9 3.8, -3.6 0.9, -14.8 0 C -3.6 -0.9, -0.9 -3.8, 0 -16.5 Z"
              fill={starDotFg}
            />
          </g>
        </g>
      </svg>
    );
  }

  // Default: 02-si-silicon-star (Si✦ ↔ S.T.A.R.K. Morph)
  const starKeyframes = isKeepStar
    ? `
      0.00%, 22.00% { transform: translate(348.08px, 11.00px) rotate(0.0deg) scale(1.000); opacity: 1.000; }
      23.92% { transform: translate(349.06px, 10.75px) rotate(0.4deg) scale(0.999); opacity: 1.000; }
      25.83% { transform: translate(355.86px, 9.03px) rotate(3.3deg) scale(0.995); opacity: 1.000; }
      27.75% { transform: translate(373.95px, 4.87px) rotate(11.2deg) scale(0.983); opacity: 1.000; }
      29.67% { transform: translate(407.58px, -1.10px) rotate(26.7deg) scale(0.959); opacity: 1.000; }
      31.58% { transform: translate(458.40px, -4.84px) rotate(52.1deg) scale(0.919); opacity: 1.000; }
      33.50% { transform: translate(523.54px, 3.75px) rotate(90.0deg) scale(0.860); opacity: 1.000; }
      35.42% { transform: translate(575.91px, 29.29px) rotate(127.9deg) scale(0.801); opacity: 1.000; }
      37.33% { transform: translate(603.85px, 55.90px) rotate(153.3deg) scale(0.761); opacity: 1.000; }
      39.25% { transform: translate(618.01px, 75.75px) rotate(168.8deg) scale(0.738); opacity: 1.000; }
      41.17% { transform: translate(624.45px, 87.03px) rotate(176.7deg) scale(0.725); opacity: 1.000; }
      43.08% { transform: translate(626.69px, 91.37px) rotate(179.6deg) scale(0.721); opacity: 1.000; }
      45.00%, 72.00% { transform: translate(627.00px, 92.00px) rotate(180.0deg) scale(0.720); opacity: 1.000; }
      73.67% { transform: translate(626.69px, 91.37px) rotate(179.6deg) scale(0.721); opacity: 1.000; }
      75.33% { transform: translate(624.45px, 87.03px) rotate(176.7deg) scale(0.725); opacity: 1.000; }
      77.00% { transform: translate(618.01px, 75.75px) rotate(168.8deg) scale(0.738); opacity: 1.000; }
      78.67% { transform: translate(603.85px, 55.90px) rotate(153.3deg) scale(0.761); opacity: 1.000; }
      80.33% { transform: translate(575.91px, 29.29px) rotate(127.9deg) scale(0.801); opacity: 1.000; }
      82.00% { transform: translate(523.54px, 3.75px) rotate(90.0deg) scale(0.860); opacity: 1.000; }
      83.67% { transform: translate(458.40px, -4.84px) rotate(52.1deg) scale(0.919); opacity: 1.000; }
      85.33% { transform: translate(407.58px, -1.10px) rotate(26.7deg) scale(0.959); opacity: 1.000; }
      87.00% { transform: translate(373.95px, 4.87px) rotate(11.2deg) scale(0.983); opacity: 1.000; }
      88.67% { transform: translate(355.86px, 9.03px) rotate(3.3deg) scale(0.995); opacity: 1.000; }
      90.33% { transform: translate(349.06px, 10.75px) rotate(0.4deg) scale(0.999); opacity: 1.000; }
      92.00%, 100.00% { transform: translate(348.08px, 11.00px) rotate(0.0deg) scale(1.000); opacity: 1.000; }
    `
    : `
      0.00%, 22.00% { transform: translate(348.08px, 11.00px) rotate(0.0deg) scale(1.000); opacity: 1.000; }
      23.92% { transform: translate(349.06px, 10.75px) rotate(0.4deg) scale(1.000); opacity: 1.000; }
      25.83% { transform: translate(355.86px, 9.03px) rotate(3.3deg) scale(1.000); opacity: 1.000; }
      27.75% { transform: translate(373.95px, 4.87px) rotate(11.2deg) scale(1.000); opacity: 1.000; }
      29.67% { transform: translate(407.58px, -1.10px) rotate(26.7deg) scale(1.000); opacity: 1.000; }
      31.58% { transform: translate(458.40px, -4.84px) rotate(52.1deg) scale(1.000); opacity: 1.000; }
      33.50% { transform: translate(523.54px, 3.75px) rotate(90.0deg) scale(1.000); opacity: 1.000; }
      35.42% { transform: translate(575.91px, 29.29px) rotate(127.9deg) scale(1.000); opacity: 1.000; }
      37.33% { transform: translate(603.85px, 55.90px) rotate(153.3deg) scale(1.000); opacity: 1.000; }
      39.25% { transform: translate(618.01px, 75.75px) rotate(168.8deg) scale(1.000); opacity: 1.000; }
      41.17% { transform: translate(624.45px, 87.03px) rotate(176.7deg) scale(0.962); opacity: 0.934; }
      43.08% { transform: translate(626.69px, 91.37px) rotate(179.6deg) scale(0.483); opacity: 0.100; }
      45.00%, 72.00% { transform: translate(627.00px, 92.00px) rotate(180.0deg) scale(0.340); opacity: 0.000; }
      73.67% { transform: translate(626.69px, 91.37px) rotate(179.6deg) scale(0.483); opacity: 0.100; }
      75.33% { transform: translate(624.45px, 87.03px) rotate(176.7deg) scale(0.962); opacity: 0.934; }
      77.00% { transform: translate(618.01px, 75.75px) rotate(168.8deg) scale(1.000); opacity: 1.000; }
      78.67% { transform: translate(603.85px, 55.90px) rotate(153.3deg) scale(1.000); opacity: 1.000; }
      80.33% { transform: translate(575.91px, 29.29px) rotate(127.9deg) scale(1.000); opacity: 1.000; }
      82.00% { transform: translate(523.54px, 3.75px) rotate(90.0deg) scale(1.000); opacity: 1.000; }
      83.67% { transform: translate(458.40px, -4.84px) rotate(52.1deg) scale(1.000); opacity: 1.000; }
      85.33% { transform: translate(407.58px, -1.10px) rotate(26.7deg) scale(1.000); opacity: 1.000; }
      87.00% { transform: translate(373.95px, 4.87px) rotate(11.2deg) scale(1.000); opacity: 1.000; }
      88.67% { transform: translate(355.86px, 9.03px) rotate(3.3deg) scale(1.000); opacity: 1.000; }
      90.33% { transform: translate(349.06px, 10.75px) rotate(0.4deg) scale(1.000); opacity: 1.000; }
      92.00%, 100.00% { transform: translate(348.08px, 11.00px) rotate(0.0deg) scale(1.000); opacity: 1.000; }
    `;

  const d5Keyframes = isKeepStar
    ? `0%, 100% { opacity: 0; }`
    : `0%, 41% { opacity: 0; } 46%, 70% { opacity: 1; } 75%, 100% { opacity: 0; }`;

  const css = `
    .stark-S-${uid}    { animation: stark-aS-${uid} 7.2s cubic-bezier(0.42, 0, 0.58, 1) infinite; }
    .stark-K-${uid}    { animation: stark-aK-${uid} 7.2s cubic-bezier(0.42, 0, 0.58, 1) infinite; }
    .stark-I-${uid}    { transform-origin: 8px 100px; animation: stark-aI-${uid} 7.2s cubic-bezier(0.42, 0, 0.58, 1) infinite; }
    .stark-KA-${uid}   { animation: stark-aKA-${uid} 7.2s cubic-bezier(0.22, 1, 0.36, 1) infinite; }
    .stark-TAR-${uid}  { animation: stark-aTAR-${uid} 7.2s cubic-bezier(0.22, 1, 0.36, 1) infinite; }
    .stark-D14-${uid}  { animation: stark-aD14-${uid} 7.2s cubic-bezier(0.22, 1, 0.36, 1) infinite; }
    .stark-D5-${uid}   { animation: stark-aD5-${uid} 7.2s linear infinite; }
    .stark-star-${uid} { animation: stark-aStar-${uid} 7.2s linear infinite; }

    @keyframes stark-aS-${uid}   { 0%, 22% { transform: translateX(254.00px); } 38%, 74% { transform: translateX(0px); } 90%, 100% { transform: translateX(254.00px); } }
    @keyframes stark-aK-${uid}   { 0%, 22% { transform: translateX(359.00px); } 38%, 74% { transform: translateX(528.00px); } 90%, 100% { transform: translateX(359.00px); } }
    @keyframes stark-aI-${uid}   { 0%, 22% { transform: skewX(12deg) scaleY(0.66); } 38%, 74% { transform: skewX(0deg) scaleY(1); } 90%, 100% { transform: skewX(12deg) scaleY(0.66); } }
    @keyframes stark-aKA-${uid}  { 0%, 34% { transform: translateX(-72px); opacity: 0; } 37% { opacity: 1; } 46%, 70% { transform: translateX(0px); opacity: 1; } 76% { opacity: 1; } 80%, 100% { transform: translateX(-72px); opacity: 0; } }
    @keyframes stark-aTAR-${uid} { 0%, 35% { transform: translateY(14px); opacity: 0; } 45%, 69% { transform: translateY(0px); opacity: 1; } 77%, 100% { transform: translateY(14px); opacity: 0; } }
    @keyframes stark-aD14-${uid} { 0%, 39% { transform: translateY(8px); opacity: 0; } 47%, 68% { transform: translateY(0px); opacity: 1; } 75%, 100% { transform: translateY(8px); opacity: 0; } }
    @keyframes stark-aD5-${uid}  { ${d5Keyframes} }
    @keyframes stark-aStar-${uid} { ${starKeyframes} }
  `;

  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="170 65 860 220" aria-label="S.T.A.R.K. Silicon Star Animated Logo">
      <defs>
        <clipPath id={`stark-k-clip-${uid}`}>
          <rect x="16" y="-8" width="90" height="116" />
        </clipPath>
      </defs>
      <style>{css}</style>
      {(showCardBackground || isHighlight) && (
        <rect x="170" y="65" width="860" height="220" rx="22" fill={bgFill} />
      )}
      <g transform="translate(230.60, 122.00) scale(1.16)">
        <g className={`stark-TAR-${uid}`}>
          <g transform="translate(130, 0)">
            <rect x="0" y="0" width="74" height="15.5" fill={secondaryFg} />
            <rect x="29.25" y="0" width="15.5" height="100" fill={secondaryFg} />
          </g>
          <g transform="translate(254, 0)">
            <path d="M 35.5 0 L 52.5 0 L 88 100 L 70.8 100 L 44 21.5 L 17.2 100 L 0 100 Z" fill={secondaryFg} />
            <path d="M 20.5 66.5 L 67.5 66.5 L 72.0 80.5 L 16.0 80.5 Z" fill={secondaryFg} />
          </g>
          <g transform="translate(394, 0)">
            <path
              d="M 0 0 L 47.5 0 C 66.5 0 77.5 11.5 77.5 30.2 C 77.5 49.0 66.5 60.5 47.5 60.5 L 15.5 60.5 L 15.5 100 L 0 100 Z M 15.5 14.8 L 15.5 45.7 L 45.8 45.7 C 56.2 45.7 61.8 39.8 61.8 30.2 C 61.8 20.6 56.2 14.8 45.8 14.8 Z"
              fill={secondaryFg}
              fillRule="evenodd"
            />
            <path d="M 41.5 56.5 L 58.0 56.5 L 80 100 L 62.2 100 Z" fill={secondaryFg} />
          </g>
        </g>
        <g className={`stark-D14-${uid}`}>
          <circle cx="95" cy="92" r="7.8" fill={starDotFg} />
          <circle cx="219" cy="92" r="7.8" fill={starDotFg} />
          <circle cx="359" cy="92" r="7.8" fill={starDotFg} />
          <circle cx="493" cy="92" r="7.8" fill={starDotFg} />
        </g>
        <g className={`stark-D5-${uid}`}>
          <circle cx="627" cy="92" r="7.8" fill={starDotFg} />
        </g>
        <g className={`stark-S-${uid}`}>
          <path
            d="M 68.5 22.5 C 66.5 12.2 56.8 7.5 39.2 7.5 C 21.8 7.5 10.5 14.0 10.5 26.2 C 10.5 37.8 19.5 43.2 37.0 46.2 L 44.5 47.5 C 62.0 50.5 70.5 57.5 70.5 71.5 C 70.5 85.8 58.2 92.5 38.2 92.5 C 19.2 92.5 9.2 86.2 7.0 75.5"
            fill="none"
            stroke={primaryFg}
            strokeWidth="15.5"
            strokeLinecap="butt"
          />
        </g>
        <g className={`stark-K-${uid}`}>
          <g clipPath={`url(#stark-k-clip-${uid})`}>
            <g className={`stark-KA-${uid}`}>
              <path d="M 61.5 0 L 82 0 L 40.0 50 L 82 100 L 61.5 100 L 19.5 50 Z" fill={secondaryFg} />
            </g>
          </g>
          <g className={`stark-I-${uid}`}>
            <rect x="0" y="0" width="16" height="100" fill={primaryFg} />
          </g>
        </g>
        <g className={`stark-star-${uid}`}>
          <path
            d="M 0 -16.5 C 0.9 -3.8, 3.6 -0.9, 14.8 0 C 3.6 0.9, 0.9 3.8, 0 16.5 C -0.9 3.8, -3.6 0.9, -14.8 0 C -3.6 -0.9, -0.9 -3.8, 0 -16.5 Z"
            fill={starDotFg}
          />
        </g>
      </g>
    </svg>
  );
};
