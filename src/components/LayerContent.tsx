import { memo, useState } from 'react';
import { Image as ImageIcon } from 'lucide-react';
import type { Layer } from '../core/model';
import { buildStyledSegments } from '../core/richText';
import { buildShapeInnerSvg } from '../core/shapes';

interface LayerContentProps {
  layer: Layer;
  scale?: number;
  interactive?: boolean;
  isEditingText?: boolean;
  onTextChange?: (nextText: string) => void;
  onFinishEdit?: () => void;
}

export const LayerContent = memo(function LayerContent({
  layer,
  scale = 1,
  interactive = false,
  isEditingText = false,
  onTextChange,
  onFinishEdit,
}: LayerContentProps) {
  const [imgFailed, setImgFailed] = useState(false);

  if (layer.type === 'text') {
    const fontSize = Math.max(2, (layer.fontSize ?? 24) * scale);
    const letterSpacing = (layer.letterSpacing ?? 0) * scale;
    const baseFill = layer.fill || '#1e2028';
    const baseBold = Boolean(layer.bold);
    const baseItalic = Boolean(layer.italic);
    const baseUnderline = Boolean(layer.underline);
    const baseFontFamily = layer.fontFamily || '"Fraunces", Georgia, serif';
    const textStyle: React.CSSProperties = {
      color: baseFill,
      fontFamily: baseFontFamily,
      fontSize: `${fontSize}px`,
      lineHeight: layer.lineHeight ?? 1.25,
      letterSpacing: `${letterSpacing}px`,
      fontWeight: baseBold ? 700 : 400,
      fontStyle: baseItalic ? 'italic' : 'normal',
      textDecoration: baseUnderline ? 'underline' : undefined,
      textAlign: layer.align || 'left',
      textShadow: layer.shadow ? '0 2px 12px rgba(0, 0, 0, 0.45)' : 'none',
    };

    if (interactive && isEditingText && onTextChange) {
      return (
        <textarea
          autoFocus
          value={layer.text ?? ''}
          onChange={(e) => onTextChange(e.target.value)}
          onBlur={() => onFinishEdit?.()}
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              onFinishEdit?.();
            }
          }}
          aria-label={`Edit ${layer.name}`}
          style={textStyle}
          className="h-full w-full resize-none bg-transparent outline-none whitespace-pre-wrap break-words"
        />
      );
    }

    const rawText = layer.text ?? '';
    const hasSpans = Array.isArray(layer.textSpans) && layer.textSpans.length > 0;
    const segments = hasSpans
      ? buildStyledSegments(rawText, layer.textSpans, {
          fill: baseFill,
          bold: baseBold,
          italic: baseItalic,
          underline: baseUnderline,
          fontFamily: baseFontFamily,
        })
      : null;

    return (
      <div
        data-layer-text=""
        style={textStyle}
        className="h-full w-full overflow-hidden whitespace-pre-wrap break-words select-none"
      >
        {segments
          ? segments.map((seg) => (
              <span
                key={`${seg.start}-${seg.end}`}
                style={{
                  color: seg.fill,
                  fontWeight: seg.bold ? 700 : 400,
                  fontStyle: seg.italic ? 'italic' : 'normal',
                  textDecoration: seg.underline ? 'underline' : 'none',
                  fontFamily: seg.fontFamily,
                }}
              >
                {seg.text}
              </span>
            ))
          : rawText}
      </div>
    );
  }

  if (layer.type === 'image') {
    if (!layer.src || imgFailed) {
      return (
        <div
          style={{ borderRadius: `${layer.radius ?? 0}%` }}
          className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-neutral-200 to-neutral-300 dark:from-neutral-800 dark:to-neutral-900 text-neutral-500 p-2"
        >
          <ImageIcon className="h-1/4 w-1/4 max-h-8 max-w-8 opacity-70" />
          {scale > 0.4 && (
            <span className="truncate max-w-full text-[11px] font-medium">{layer.name}</span>
          )}
        </div>
      );
    }
    return (
      <img
        src={layer.src}
        alt={layer.decorative ? '' : layer.alt || layer.name}
        referrerPolicy="no-referrer"
        draggable={false}
        onError={() => setImgFailed(true)}
        style={{
          objectFit: layer.fit || 'cover',
          borderRadius: `${layer.radius ?? 0}%`,
        }}
        className="block h-full w-full pointer-events-none select-none"
      />
    );
  }

  if (layer.type === 'shape' || layer.type === '3d') {
    return (
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="block h-full w-full pointer-events-none overflow-visible"
        dangerouslySetInnerHTML={{ __html: buildShapeInnerSvg(layer) }}
      />
    );
  }

  if (layer.type === 'panel') {
    return (
      <div
        style={{
          background: layer.fill || '#e9e1d5',
          borderRadius: `${layer.radius ?? 0}%`,
          border:
            layer.stroke && layer.stroke !== 'none' && (layer.strokeWidth ?? 0) > 0
              ? `${layer.strokeWidth}px solid ${layer.stroke}`
              : undefined,
        }}
        className="h-full w-full pointer-events-none"
      />
    );
  }

  if (layer.type === 'drawing') {
    return (
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="block h-full w-full pointer-events-none overflow-visible"
      >
        <path
          d={layer.path || ''}
          fill="none"
          stroke={layer.fill || '#20232a'}
          strokeWidth={layer.strokeWidth ?? 3}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    );
  }

  return null;
});
