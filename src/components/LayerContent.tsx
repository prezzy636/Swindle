import { memo, useEffect, useRef, useState } from 'react';
import { Image as ImageIcon } from 'lucide-react';
import type { Layer, TextSpan } from '../core/model';
import {
  buildStyledSegments,
  getNextListPrefix,
  isDefaultPlaceholderText,
  shiftSpansForTextEdit,
} from '../core/richText';
import { buildDrawingInnerSvg, buildShapeInnerSvg } from '../core/shapes';

export interface TextSelectionRange {
  start: number;
  end: number;
}

interface LayerContentProps {
  layer: Layer;
  scale?: number;
  interactive?: boolean;
  isEditingText?: boolean;
  selectionRange?: TextSelectionRange | null;
  pendingCaretPos?: number | null;
  onTextChange?: (nextText: string, nextSpans: TextSpan[]) => void;
  onSelectionChange?: (range: TextSelectionRange) => void;
  onOverflowCheck?: (info: { scrollHeight: number; clientHeight: number; text: string }) => void;
  onFinishEdit?: () => void;
}

function escapeHtml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Extract plain text from a contentEditable element preserving newlines from <br>/<div>/<p>. */
function readEditablePlainText(root: HTMLElement): string {
  const parts: string[] = [];
  const walk = (node: Node, isRoot = false) => {
    if (node.nodeType === Node.TEXT_NODE) {
      parts.push(node.nodeValue ?? '');
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    if (tag === 'br') {
      parts.push('\n');
      return;
    }
    const isBlock = !isRoot && (tag === 'div' || tag === 'p');
    if (isBlock && parts.length > 0 && !parts[parts.length - 1].endsWith('\n')) {
      parts.push('\n');
    }
    for (let i = 0; i < el.childNodes.length; i++) {
      walk(el.childNodes[i], false);
    }
  };
  walk(root, true);
  return parts.join('').replace(/\u00a0/g, ' ');
}

/** Read current native Selection offsets relative to plain text inside `root`. */
function getSelectionOffsets(root: HTMLElement): TextSelectionRange | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return null;

  const measureOffset = (container: Node, offset: number): number => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let total = 0;
    let node: Node | null = walker.nextNode();
    while (node) {
      if (node === container) {
        if (node.nodeType === Node.TEXT_NODE) {
          return total + offset;
        }
        return total;
      }
      if (node.nodeType === Node.TEXT_NODE) {
        const len = (node.nodeValue ?? '').length;
        if (range.startContainer === container || range.endContainer === container) {
          // handled above if exact match
        }
        total += len;
      } else if (node.nodeName.toLowerCase() === 'br') {
        total += 1;
      }
      node = walker.nextNode();
    }
    return total;
  };

  try {
    const rStart = range.cloneRange();
    rStart.selectNodeContents(root);
    rStart.setEnd(range.startContainer, range.startOffset);
    const start = rStart.toString().length;
    const rEnd = range.cloneRange();
    rEnd.selectNodeContents(root);
    rEnd.setEnd(range.endContainer, range.endOffset);
    const end = rEnd.toString().length;
    if (Number.isFinite(start) && Number.isFinite(end)) {
      return { start: Math.min(start, end), end: Math.max(start, end) };
    }
  } catch {
    // Fallback walker measurement
  }

  const start = measureOffset(range.startContainer, range.startOffset);
  const end = measureOffset(range.endContainer, range.endOffset);
  return { start: Math.min(start, end), end: Math.max(start, end) };
}

/** Restore a character-offset Selection inside a contentEditable element. */
function setSelectionOffsets(root: HTMLElement, targetStart: number, targetEnd: number): void {
  const sel = window.getSelection();
  if (!sel) return;

  const findPoint = (charOffset: number): { node: Node; offset: number } => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let remaining = Math.max(0, charOffset);
    let lastText: Text | null = null;
    let node: Node | null = walker.nextNode();
    while (node) {
      if (node.nodeType === Node.TEXT_NODE) {
        const t = node as Text;
        const len = t.nodeValue?.length ?? 0;
        if (remaining <= len) {
          return { node: t, offset: remaining };
        }
        remaining -= len;
        lastText = t;
      } else if (node.nodeName.toLowerCase() === 'br') {
        if (remaining === 0) {
          const parent = node.parentNode || root;
          const idx = Array.prototype.indexOf.call(parent.childNodes, node);
          return { node: parent, offset: idx };
        }
        remaining -= 1;
      }
      node = walker.nextNode();
    }
    if (lastText) {
      return { node: lastText, offset: lastText.nodeValue?.length ?? 0 };
    }
    return { node: root, offset: root.childNodes.length };
  };

  try {
    const pStart = findPoint(targetStart);
    const pEnd = findPoint(targetEnd);
    const range = document.createRange();
    range.setStart(pStart.node, pStart.offset);
    range.setEnd(pEnd.node, pEnd.offset);
    sel.removeAllRanges();
    sel.addRange(range);
  } catch {
    // Ignore selection errors when node detaches
  }
}

function buildInlineRichHtml(layer: Layer): string {
  const rawText = String(layer.text ?? '');
  if (!rawText) return '';
  const baseFill = layer.fill || '#1e2028';
  const baseBold = Boolean(layer.bold);
  const baseItalic = Boolean(layer.italic);
  const baseUnderline = Boolean(layer.underline);
  const baseFontFamily = layer.fontFamily || '"Fraunces", Georgia, serif';

  const segments = buildStyledSegments(rawText, layer.textSpans, {
    fill: baseFill,
    bold: baseBold,
    italic: baseItalic,
    underline: baseUnderline,
    fontFamily: baseFontFamily,
  });

  return segments
    .map((seg) => {
      const hasDiff =
        seg.fill !== baseFill ||
        seg.bold !== baseBold ||
        seg.italic !== baseItalic ||
        seg.underline !== baseUnderline ||
        seg.fontFamily !== baseFontFamily;
      const safe = escapeHtml(seg.text).replace(/\n/g, '<br>');
      if (!hasDiff) return safe;
      const style = `color:${escapeHtml(seg.fill)};font-weight:${seg.bold ? 700 : 400};font-style:${seg.italic ? 'italic' : 'normal'};text-decoration:${seg.underline ? 'underline' : 'none'};font-family:${escapeHtml(seg.fontFamily)};`;
      return `<span style="${style}">${safe}</span>`;
    })
    .join('');
}

interface InlineCanvasEditorProps {
  layer: Layer;
  style: React.CSSProperties;
  selectionRange?: TextSelectionRange | null;
  pendingCaretPos?: number | null;
  onTextChange: (nextText: string, nextSpans: TextSpan[]) => void;
  onSelectionChange?: (range: TextSelectionRange) => void;
  onOverflowCheck?: (info: { scrollHeight: number; clientHeight: number; text: string }) => void;
  onFinishEdit?: () => void;
}

function InlineCanvasEditor({
  layer,
  style,
  selectionRange,
  pendingCaretPos,
  onTextChange,
  onSelectionChange,
  onOverflowCheck,
  onFinishEdit,
}: InlineCanvasEditorProps) {
  const editRef = useRef<HTMLDivElement | null>(null);
  const lastTextRef = useRef<string>(layer.text ?? '');
  const lastSpansJsonRef = useRef<string>(JSON.stringify(layer.textSpans || []));
  const lastLayerIdRef = useRef<string>(layer.id);
  const selectionRangeRef = useRef<TextSelectionRange | null>(selectionRange ?? null);
  selectionRangeRef.current = selectionRange ?? null;

  const isPlaceholderInitial =
    Boolean(layer.isPlaceholder) || isDefaultPlaceholderText(layer.text);

  // Populate initial content and focus directly inside the book page canvas
  useEffect(() => {
    const el = editRef.current;
    if (!el) return;
    if (isPlaceholderInitial) {
      el.innerHTML = '';
      lastTextRef.current = '';
      lastSpansJsonRef.current = '[]';
      lastLayerIdRef.current = layer.id;
      el.focus();
      onSelectionChange?.({ start: 0, end: 0 });
    } else {
      el.innerHTML = buildInlineRichHtml(layer);
      lastTextRef.current = layer.text ?? '';
      lastSpansJsonRef.current = JSON.stringify(layer.textSpans || []);
      lastLayerIdRef.current = layer.id;

      el.focus();
      const len = (layer.text ?? '').length;
      setSelectionOffsets(el, len, len);
      onSelectionChange?.({ start: len, end: len });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layer.id]);

  // Sync external changes (toolbar formatting spans, Story Bible mention insert, undo/redo, or overflow split)
  useEffect(() => {
    const el = editRef.current;
    if (!el) return;
    const incomingText = layer.text ?? '';
    const incomingSpansJson = JSON.stringify(layer.textSpans || []);
    const sameId = lastLayerIdRef.current === layer.id;
    if (!sameId) return;

    const textChangedExternally = incomingText !== lastTextRef.current;
    const spansChangedExternally = incomingSpansJson !== lastSpansJsonRef.current;
    if (!textChangedExternally && !spansChangedExternally) return;

    const savedSel = getSelectionOffsets(el) || selectionRangeRef.current;
    el.innerHTML = buildInlineRichHtml(layer);
    lastTextRef.current = incomingText;
    lastSpansJsonRef.current = incomingSpansJson;

    const maxLen = incomingText.length;
    if (typeof pendingCaretPos === 'number' && Number.isFinite(pendingCaretPos)) {
      const clamped = Math.max(0, Math.min(maxLen, pendingCaretPos));
      el.focus();
      setSelectionOffsets(el, clamped, clamped);
      onSelectionChange?.({ start: clamped, end: clamped });
    } else if (savedSel) {
      setSelectionOffsets(el, Math.min(savedSel.start, maxLen), Math.min(savedSel.end, maxLen));
    }
  }, [layer, layer.text, layer.textSpans, layer.fill, layer.bold, layer.italic, layer.underline, layer.fontFamily, pendingCaretPos, onSelectionChange]);

  // Listen to native selectionchange while editing inside the canvas page
  useEffect(() => {
    const handleSelection = () => {
      const el = editRef.current;
      if (!el) return;
      const offsets = getSelectionOffsets(el);
      if (offsets) {
        onSelectionChange?.(offsets);
      }
    };
    document.addEventListener('selectionchange', handleSelection);
    return () => document.removeEventListener('selectionchange', handleSelection);
  }, [onSelectionChange]);

  const emitOverflowCheck = (el: HTMLDivElement, currentText: string) => {
    if (!onOverflowCheck) return;
    window.requestAnimationFrame(() => {
      if (!el.isConnected) return;
      onOverflowCheck({
        scrollHeight: el.scrollHeight,
        clientHeight: el.clientHeight,
        text: currentText,
      });
    });
  };

  return (
    <div
      ref={editRef}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-multiline="true"
      aria-label={`Edit ${layer.name}`}
      data-inline-editor=""
      spellCheck
      onPointerDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      onMouseUp={() => {
        const el = editRef.current;
        if (!el) return;
        const offsets = getSelectionOffsets(el);
        if (offsets) onSelectionChange?.(offsets);
      }}
      onTouchEnd={() => {
        const el = editRef.current;
        if (!el) return;
        const offsets = getSelectionOffsets(el);
        if (offsets) onSelectionChange?.(offsets);
      }}
      onKeyUp={() => {
        const el = editRef.current;
        if (!el) return;
        const offsets = getSelectionOffsets(el);
        if (offsets) onSelectionChange?.(offsets);
      }}
      onInput={(e) => {
        const el = e.currentTarget;
        const nextText = readEditablePlainText(el);
        const shiftedSpans = shiftSpansForTextEdit(lastTextRef.current, nextText, layer.textSpans);
        lastTextRef.current = nextText;
        lastSpansJsonRef.current = JSON.stringify(shiftedSpans);
        onTextChange(nextText, shiftedSpans);
        const offsets = getSelectionOffsets(el);
        if (offsets) onSelectionChange?.(offsets);
        emitOverflowCheck(el, nextText);
      }}
      onPaste={(e) => {
        // Insert clean plain text so pasting articles/docs never injects foreign dark/huge HTML styles
        e.preventDefault();
        const plain = e.clipboardData.getData('text/plain');
        if (!plain) return;
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          const range = sel.getRangeAt(0);
          range.deleteContents();
          const frag = document.createDocumentFragment();
          const lines = plain.replace(/\r\n/g, '\n').split('\n');
          lines.forEach((line, idx) => {
            if (idx > 0) frag.appendChild(document.createElement('br'));
            frag.appendChild(document.createTextNode(line));
          });
          range.insertNode(frag);
          range.collapse(false);
          sel.removeAllRanges();
          sel.addRange(range);
        }
        const el = e.currentTarget;
        const nextText = readEditablePlainText(el);
        const shiftedSpans = shiftSpansForTextEdit(lastTextRef.current, nextText, layer.textSpans);
        lastTextRef.current = nextText;
        lastSpansJsonRef.current = JSON.stringify(shiftedSpans);
        onTextChange(nextText, shiftedSpans);
        emitOverflowCheck(el, nextText);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onFinishEdit?.();
          return;
        }
        if (e.key === 'Enter' && !e.shiftKey && layer.listMode && layer.listMode !== 'none') {
          const el = editRef.current;
          if (!el) return;
          const offsets = getSelectionOffsets(el) || { start: lastTextRef.current.length, end: lastTextRef.current.length };
          const curText = readEditablePlainText(el);
          const prefix = getNextListPrefix(layer.listMode, curText, offsets.start);
          if (prefix) {
            e.preventDefault();
            e.stopPropagation();
            const before = curText.slice(0, offsets.start);
            const after = curText.slice(offsets.end);
            const nextText = `${before}\n${prefix}${after}`;
            const nextCaret = before.length + 1 + prefix.length;
            const shiftedSpans = shiftSpansForTextEdit(lastTextRef.current, nextText, layer.textSpans);
            lastTextRef.current = nextText;
            lastSpansJsonRef.current = JSON.stringify(shiftedSpans);
            el.innerHTML = escapeHtml(nextText).replace(/\n/g, '<br>');
            setSelectionOffsets(el, nextCaret, nextCaret);
            onTextChange(nextText, shiftedSpans);
            onSelectionChange?.({ start: nextCaret, end: nextCaret });
            emitOverflowCheck(el, nextText);
          }
        }
      }}
      data-placeholder={
        isPlaceholderInitial
          ? layer.text || 'Type your text here…'
          : undefined
      }
      style={{
        ...style,
        lineHeight: Math.max(layer.lineHeight ?? 1.35, 1.35),
        padding: '4px 6px',
        caretColor: '#d9a45b',
        userSelect: 'text',
        WebkitUserSelect: 'text',
      }}
      className="h-full w-full overflow-y-auto whitespace-pre-wrap break-words bg-transparent outline-none ring-2 ring-[#d9a45b] ring-offset-2 ring-offset-white/60 rounded-[2px] empty:before:content-[attr(data-placeholder)] empty:before:opacity-40 empty:before:pointer-events-none"
    />
  );
}

export const LayerContent = memo(function LayerContent({
  layer,
  scale = 1,
  interactive = false,
  isEditingText = false,
  selectionRange = null,
  pendingCaretPos = null,
  onTextChange,
  onSelectionChange,
  onOverflowCheck,
  onFinishEdit,
}: LayerContentProps) {
  const [imgFailed, setImgFailed] = useState(false);

  if (layer.type === 'text') {
    const fontSize = Math.max(2, (layer.fontSize ?? 24) * scale);
    const letterSpacing = (layer.letterSpacing ?? 0) * scale;
    const wordSpacing = (layer.wordSpacing ?? 0) * scale;
    const baseFill = layer.fill || '#1e2028';
    const baseBold = Boolean(layer.bold);
    const baseItalic = Boolean(layer.italic);
    const baseUnderline = Boolean(layer.underline);
    const baseFontFamily = layer.fontFamily || '"Fraunces", Georgia, serif';

    const shadowColor = layer.textShadowColor || 'rgba(0,0,0,0.45)';
    const textShadow =
      layer.textShadowMode === 'glow'
        ? `0 0 ${Math.max(4, 14 * scale)}px ${shadowColor}, 0 0 ${Math.max(2, 6 * scale)}px ${shadowColor}`
        : layer.textShadowMode === 'hard'
          ? `${Math.max(1, 3 * scale)}px ${Math.max(1, 3 * scale)}px 0 ${shadowColor}`
          : layer.textShadowMode === 'soft' || layer.shadow
            ? `0 ${Math.max(1, 2 * scale)}px ${Math.max(3, 12 * scale)}px ${shadowColor}`
            : 'none';

    const badge = layer.textBadgeStyle || 'none';
    const hasBadge = badge !== 'none';
    const badgeBg = hasBadge ? layer.textBg || 'rgba(255,252,0,0.92)' : undefined;
    const borderW = layer.textBorderWidth ? layer.textBorderWidth * Math.max(0.35, scale) : 0;
    const borderStyle =
      layer.textBorder && layer.textBorder !== 'none' && borderW > 0
        ? `${borderW}px solid ${layer.textBorder}`
        : undefined;
    const strokeW = layer.textStrokeWidth ? layer.textStrokeWidth * Math.max(0.25, scale) : 0;

    const labelOffsetX = layer.textBgOffsetX ?? 0;
    const labelOffsetY = layer.textBgOffsetY ?? 0;
    const labelPadX = (layer.textBgPadX ?? 0) * scale;
    const labelPadY = (layer.textBgPadY ?? 0) * scale;
    const defaultBadgeRadius =
      badge === 'pill'
        ? 9999
        : badge === 'callout'
          ? Math.max(4, 14 * scale)
          : badge === 'ribbon'
            ? Math.max(2, 4 * scale)
            : layer.radius
              ? `${layer.radius}%`
              : 0;
    const badgeRadius =
      layer.textBgRadius !== undefined
        ? Math.max(0, layer.textBgRadius * Math.max(0.35, scale))
        : defaultBadgeRadius;

    const badgeBackdropStyle: React.CSSProperties | null = hasBadge
      ? {
          position: 'absolute',
          left: `${-labelPadX}px`,
          right: `${-labelPadX}px`,
          top: `${-labelPadY}px`,
          bottom: `${-labelPadY}px`,
          backgroundColor: badgeBg,
          borderRadius: badgeRadius,
          borderTop: badge === 'banner' ? '2px solid rgba(0,0,0,0.22)' : borderStyle,
          borderBottom: badge === 'banner' ? '2px solid rgba(0,0,0,0.22)' : borderStyle,
          borderLeft: badge === 'banner' ? undefined : borderStyle,
          borderRight: badge === 'banner' ? undefined : borderStyle,
          transform:
            labelOffsetX !== 0 || labelOffsetY !== 0
              ? `translate(${labelOffsetX}%, ${labelOffsetY}%)`
              : undefined,
          pointerEvents: 'none',
          zIndex: 0,
        }
      : null;

    const textStyle: React.CSSProperties = {
      color: baseFill,
      fontFamily: baseFontFamily,
      fontSize: `${fontSize}px`,
      lineHeight: layer.lineHeight ?? 1.25,
      letterSpacing: `${letterSpacing}px`,
      wordSpacing: wordSpacing ? `${wordSpacing}px` : undefined,
      fontWeight: baseBold ? 700 : 400,
      fontStyle: baseItalic ? 'italic' : 'normal',
      textDecoration: baseUnderline ? 'underline' : undefined,
      textAlign: layer.align || 'left',
      textShadow,
      border: hasBadge ? undefined : borderStyle,
      borderRadius: !hasBadge && layer.radius ? `${layer.radius}%` : undefined,
      WebkitTextStroke:
        layer.textStroke && layer.textStroke !== 'none' && strokeW > 0
          ? `${strokeW}px ${layer.textStroke}`
          : undefined,
      paintOrder: strokeW > 0 ? 'stroke fill' : undefined,
    };

    if (interactive && isEditingText && onTextChange) {
      return (
        <div className="relative h-full w-full">
          {badgeBackdropStyle && <div data-label-backdrop="" style={badgeBackdropStyle} />}
          <div className="relative z-[1] h-full w-full">
            <InlineCanvasEditor
              layer={layer}
              style={textStyle}
              selectionRange={selectionRange}
              pendingCaretPos={pendingCaretPos}
              onTextChange={onTextChange}
              onSelectionChange={onSelectionChange}
              onOverflowCheck={onOverflowCheck}
              onFinishEdit={onFinishEdit}
            />
          </div>
        </div>
      );
    }

    const rawText = layer.text ?? '';
    const isPlaceholderDisplay =
      Boolean(layer.isPlaceholder) || isDefaultPlaceholderText(rawText);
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
      <div className="relative h-full w-full overflow-visible">
        {badgeBackdropStyle && <div data-label-backdrop="" style={badgeBackdropStyle} />}
        <div
          data-layer-text=""
          style={{
            ...textStyle,
            ...(isPlaceholderDisplay ? { opacity: 0.55 } : {}),
          }}
          className="relative z-[1] h-full w-full overflow-visible whitespace-pre-wrap break-words select-none"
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
          background: layer.fill === 'none' ? 'transparent' : layer.fill || '#e9e1d5',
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
    const strokeMarkup = buildDrawingInnerSvg(layer, scale);
    const hitStrokeWidth = Math.max(18, (layer.strokeWidth ?? 4) * 2.6) * Math.max(0.25, scale);
    return (
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="block h-full w-full pointer-events-none overflow-visible"
      >
        <g dangerouslySetInnerHTML={{ __html: strokeMarkup }} />
        {scale >= 0.25 && layer.path && (
          <path
            d={layer.path}
            fill="none"
            stroke="transparent"
            strokeWidth={hitStrokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            style={{ pointerEvents: 'stroke' }}
          />
        )}
      </svg>
    );
  }

  return null;
});
