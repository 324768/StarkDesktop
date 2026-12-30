import React from "react";
import type { EffectiveTheme, LogoSeries, LogoVariant } from "../types";
import { StarkAnimatedLogo } from "./StarkLogo";
import { useI18n } from "../i18n";

interface WelcomeViewProps {
  theme: EffectiveTheme;
  logoSeries?: LogoSeries;
  logoVariant: LogoVariant;
  customLogoDataUrl?: string | null;
  logoScale?: number;
  companyName?: string;
}

export const WelcomeView: React.FC<WelcomeViewProps> = ({
  theme,
  logoSeries = "si",
  logoVariant,
  customLogoDataUrl,
  logoScale = 100,
}) => {
  const { t } = useI18n();
  const clampedScale = Math.max(35, Math.min(100, Number(logoScale) || 100)) / 100;
  return (
    <div className="welcome-container">
      {customLogoDataUrl ? (
        <div className="welcome-logo-stage custom">
          <img
            src={customLogoDataUrl}
            alt="S.T.A.R.K."
            className="welcome-custom-logo-img"
            style={{
              maxWidth: Math.round(280 * clampedScale),
              maxHeight: Math.round(96 * clampedScale),
              borderRadius: Math.max(6, Math.round(14 * clampedScale)),
            }}
            draggable={false}
          />
        </div>
      ) : (
        <div
          className="welcome-logo-stage"
          style={{ maxWidth: Math.round(420 * clampedScale) }}
        >
          <StarkAnimatedLogo theme={theme} series={logoSeries} variant={logoVariant} />
        </div>
      )}

      <h1 className="welcome-heading">{t("我们要构建什么？")}</h1>
    </div>
  );
};
