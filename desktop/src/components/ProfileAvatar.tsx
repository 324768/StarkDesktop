import React, { useId } from "react";
import type { AvatarShape, LogoSeries } from "../types";

interface ProfileAvatarProps {
  shape: AvatarShape;
  avatarDataUrl?: string | null;
  logoSeries?: LogoSeries;
  size?: number;
  className?: string;
}

const CLOUD_ANGLES = [-102, -42, 18, 78, 138, 198];
const SCALLOP_ANGLES = Array.from({ length: 12 }, (_, i) => i * 30);

function renderClipGeometry(shape: AvatarShape) {
  switch (shape) {
    case "circle":
      return <circle cx="50" cy="50" r="48" />;
    case "squircle":
      return <rect x="4" y="4" width="92" height="92" rx="24" ry="24" />;
    case "oval":
      return <ellipse cx="50" cy="50" rx="39" ry="48" />;
    case "scallop":
      return (
        <>
          <circle cx="50" cy="50" r="40.5" />
          {SCALLOP_ANGLES.map((deg) => {
            const rad = (deg * Math.PI) / 180;
            const cx = 50 + 36.5 * Math.cos(rad);
            const cy = 50 + 36.5 * Math.sin(rad);
            return <circle key={deg} cx={cx.toFixed(2)} cy={cy.toFixed(2)} r="11.8" />;
          })}
        </>
      );
    case "cloud":
    default:
      return (
        <>
          <circle cx="50" cy="50" r="35" />
          {CLOUD_ANGLES.map((deg) => {
            const rad = (deg * Math.PI) / 180;
            const cx = 50 + 23.5 * Math.cos(rad);
            const cy = 50 + 23.5 * Math.sin(rad);
            return <circle key={deg} cx={cx.toFixed(2)} cy={cy.toFixed(2)} r="24.5" />;
          })}
        </>
      );
  }
}

export const ProfileAvatar: React.FC<ProfileAvatarProps> = ({
  shape,
  avatarDataUrl,
  logoSeries = "si",
  size = 96,
  className,
}) => {
  const reactId = useId();
  const clipId = `stark-avatar-clip-${reactId.replace(/[^a-zA-Z0-9_-]/g, "")}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={className}
      aria-label="个人资料头像"
      style={{ display: "block", flexShrink: 0 }}
    >
      <defs>
        <clipPath id={clipId}>{renderClipGeometry(shape)}</clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        {avatarDataUrl ? (
          <>
            <rect width="100" height="100" fill="#141416" />
            <image
              href={avatarDataUrl}
              x="0"
              y="0"
              width="100"
              height="100"
              preserveAspectRatio="xMidYMid slice"
            />
          </>
        ) : (
          <>
            <rect width="100" height="100" fill="#0b0b0c" />
            {logoSeries === "crest" ? (
              <g transform="translate(14.5, 25.5) scale(0.49)">
                <path
                  d="M 68.5 22.5 C 66.5 12.2 56.8 7.5 39.2 7.5 C 21.8 7.5 10.5 14.0 10.5 26.2 C 10.5 37.8 19.5 43.2 37.0 46.2 L 44.5 47.5 C 62.0 50.5 70.5 57.5 70.5 71.5 C 70.5 85.8 58.2 92.5 38.2 92.5 C 19.2 92.5 9.2 86.2 7.0 75.5"
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth="15.5"
                  strokeLinecap="butt"
                />
                <g transform="translate(99, 0)">
                  <g transform="translate(8, 50) skewX(14.5) translate(-8, -50)">
                    <rect x="0" y="0" width="16" height="100" fill="#FFFFFF" />
                  </g>
                </g>
                <g transform="translate(130, 12) scale(0.92)">
                  <path
                    d="M 0 -16.5 C 0.9 -3.8, 3.6 -0.9, 14.8 0 C 3.6 0.9, 0.9 3.8, 0 16.5 C -0.9 3.8, -3.6 0.9, -14.8 0 C -3.6 -0.9, -0.9 -3.8, 0 -16.5 Z"
                    fill="#FFFFFF"
                  />
                </g>
              </g>
            ) : logoSeries === "s-star" ? (
              <g transform="translate(19.5, 21.5) scale(0.55)">
                <path
                  d="M 68.5 22.5 C 66.5 12.2 56.8 7.5 39.2 7.5 C 21.8 7.5 10.5 14.0 10.5 26.2 C 10.5 37.8 19.5 43.2 37.0 46.2 L 44.5 47.5 C 62.0 50.5 70.5 57.5 70.5 71.5 C 70.5 85.8 58.2 92.5 38.2 92.5 C 19.2 92.5 9.2 86.2 7.0 75.5"
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth="15.5"
                  strokeLinecap="butt"
                />
                <g transform="translate(96, 86) scale(1.04)">
                  <path
                    d="M 0 -16.5 C 0.9 -3.8, 3.6 -0.9, 14.8 0 C 3.6 0.9, 0.9 3.8, 0 16.5 C -0.9 3.8, -3.6 0.9, -14.8 0 C -3.6 -0.9, -0.9 -3.8, 0 -16.5 Z"
                    fill="#FFFFFF"
                  />
                </g>
              </g>
            ) : (
              /* Official S.T.A.R.K. Si✦ Mark scaled to fit inside all 5 shape masks */
              <g transform="translate(15.2, 23.5) scale(0.545)">
                <path
                  d="M 68.5 22.5 C 66.5 12.2 56.8 7.5 39.2 7.5 C 21.8 7.5 10.5 14.0 10.5 26.2 C 10.5 37.8 19.5 43.2 37.0 46.2 L 44.5 47.5 C 62.0 50.5 70.5 57.5 70.5 71.5 C 70.5 85.8 58.2 92.5 38.2 92.5 C 19.2 92.5 9.2 86.2 7.0 75.5"
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth="15.5"
                  strokeLinecap="butt"
                />
                <g transform="translate(105, 0)">
                  <g transform="translate(8, 100) skewX(12) translate(-8, -100)">
                    <rect x="0" y="34" width="16" height="66" fill="#FFFFFF" />
                  </g>
                </g>
                <g transform="translate(94.08, 11)">
                  <path
                    d="M 0 -16.5 C 0.9 -3.8, 3.6 -0.9, 14.8 0 C 3.6 0.9, 0.9 3.8, 0 16.5 C -0.9 3.8, -3.6 0.9, -14.8 0 C -3.6 -0.9, -0.9 -3.8, 0 -16.5 Z"
                    fill="#FFFFFF"
                  />
                </g>
              </g>
            )}
          </>
        )}
      </g>
    </svg>
  );
};
