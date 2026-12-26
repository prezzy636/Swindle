import { useMemo } from 'react';
import { APP_ICON_PRESETS, buildAppIconSvgDataUrl, type AppIconPreset } from '../core/branding';

interface SwindleForgeLogoProps {
  presetId?: AppIconPreset['id'];
  size?: number;
  className?: string;
}

export function SwindleForgeLogo({
  presetId = 'spark-yellow',
  size = 28,
  className = '',
}: SwindleForgeLogoProps) {
  const src = useMemo(() => {
    const preset = APP_ICON_PRESETS.find((p) => p.id === presetId) || APP_ICON_PRESETS[0];
    return buildAppIconSvgDataUrl(preset);
  }, [presetId]);

  return (
    <img
      src={src}
      width={size}
      height={size}
      alt="SwindleForge logo"
      draggable={false}
      style={{ width: size, height: size }}
      className={`shrink-0 rounded-[7px] select-none object-contain ${className}`}
    />
  );
}
