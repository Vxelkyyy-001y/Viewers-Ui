import type { CSSProperties, MouseEvent } from 'react';
import type { UiControl, TextureAsset } from '../types';
import { findTexture } from '../lib/textures';
import {
  getControlLayoutStyle,
  getFontSize,
  getTextValue,
  isRecord,
  parseColor,
  shouldRenderControl,
  valueAsString,
  type RenderContext,
} from '../lib/rendering';

interface Props {
  control: UiControl;
  context: RenderContext;
  selectedId: string | null;
  onSelect: (control: UiControl) => void;
  textures: Map<string, TextureAsset>;
  aliases: Map<string, string>;
  stackChild?: boolean;
}

function getChildContext(control: UiControl, parent: RenderContext): RenderContext {
  const size = Array.isArray(control.props.size) ? control.props.size : [];
  const dimension = (value: unknown, fallback: number) => {
    if (typeof value === 'number') return Math.max(1, value);
    if (typeof value === 'string') {
      if (value.endsWith('%')) return Math.max(1, (Number.parseFloat(value) / 100) * fallback);
      const parsed = Number(value.replace(/px$/, ''));
      if (Number.isFinite(parsed)) return Math.max(1, parsed);
    }
    return fallback;
  };
  return { width: dimension(size[0], parent.width), height: dimension(size[1], parent.height) };
}

function getTextColor(control: UiControl): string {
  return parseColor(control.props.color, typeof control.props.alpha === 'number' ? control.props.alpha : undefined) ?? '#f4f4f8';
}

function getContent(control: UiControl, textures: Map<string, TextureAsset>, aliases: Map<string, string>) {
  const rawPath = control.props.texture ?? control.props.image ?? control.props.texture_path;
  const texture = findTexture(rawPath, textures, aliases);
  const path = valueAsString(rawPath);
  return { texture, path };
}

function InspectorMarker({ count }: { count: number }) {
  if (!count) return null;
  return <span className="render-warning-marker" title="Ada properti dinamis yang belum dievaluasi">!</span>;
}

export function ControlRenderer({ control, context, selectedId, onSelect, textures, aliases, stackChild = false }: Props) {
  if (!shouldRenderControl(control)) return null;
  const selected = selectedId === control.id;
  const style = getControlLayoutStyle(control, context, stackChild);
  const nextContext = getChildContext(control, context);
  const isStack = control.type === 'stack_panel';
  const orientation = valueAsString(control.props.orientation).toLowerCase();
  const stackStyle: CSSProperties = isStack ? {
    display: 'flex',
    flexDirection: orientation === 'horizontal' ? 'row' : 'column',
    alignItems: valueAsString(control.props.alignment).toLowerCase() === 'center' ? 'center' : 'stretch',
    justifyContent: valueAsString(control.props.distribution).toLowerCase() === 'center' ? 'center' : 'flex-start',
    gap: typeof control.props.spacing === 'number' ? `${control.props.spacing}px` : undefined,
  } : {};

  const text = getTextValue(control);
  const textAlignRaw = valueAsString(control.props.text_alignment ?? control.props.alignment).toLowerCase();
  const textAlign: CSSProperties['textAlign'] = textAlignRaw === 'center' ? 'center' : textAlignRaw === 'right' ? 'right' : 'left';
  const fontStyle = valueAsString(control.props.font_style).toLowerCase();
  const fontType = valueAsString(control.props.font_type).toLowerCase();
  const labelStyle: CSSProperties = {
    color: getTextColor(control),
    fontSize: getFontSize(control.props.font_size),
    fontWeight: fontStyle.includes('bold') || fontType.includes('bold') ? 700 : 400,
    fontStyle: fontStyle.includes('italic') ? 'italic' : 'normal',
    textAlign,
    textShadow: control.props.shadow === true ? '1px 1px 1px #000' : undefined,
    whiteSpace: control.props.text_wrapping === false ? 'nowrap' : 'pre-wrap',
    justifyContent: textAlign === 'center' ? 'center' : textAlign === 'right' ? 'flex-end' : 'flex-start',
    alignItems: valueAsString(control.props.text_alignment).toLowerCase() === 'center' ? 'center' : 'flex-start',
  };
  const { texture, path } = getContent(control, textures, aliases);
  const type = control.type;
  const isImage = type === 'image';
  const isLabel = type === 'label';
  const isProgress = ['progress_bar', 'bar', 'slider'].includes(type);
  const progressValue = typeof control.props.progress === 'number'
    ? Math.max(0, Math.min(1, control.props.progress))
    : typeof control.props.value === 'number'
      ? Math.max(0, Math.min(1, control.props.value))
      : 0.5;
  const dynamicProgress = control.dynamicProperties.includes('progress') || control.props.progress_binding_name !== undefined;
  const isKnownContainer = ['panel', 'stack_panel', 'button', 'progress_bar', 'bar', 'slider'].includes(type);
  const baseClass = [
    'mc-control',
    `mc-${type.replace(/[^a-z0-9_-]/gi, 'unknown')}`,
    selected ? 'is-selected' : '',
    control.warnings.some((warning) => warning.includes('fallback')) ? 'is-fallback' : '',
  ].filter(Boolean).join(' ');

  const handleSelect = (event: MouseEvent<HTMLDivElement>) => {
    event.stopPropagation();
    onSelect(control);
  };

  return (
    <div
      className={baseClass}
      style={{ ...style, ...stackStyle }}
      onClick={handleSelect}
      title={`${control.name} · ${control.type}`}
      aria-label={`${control.name}, ${control.type}`}
    >
      {isLabel && (
        <div className="mc-label-content" style={labelStyle}>
          {text || <span className="mc-empty-text">(teks kosong)</span>}
          {typeof control.props.text === 'string' && control.props.text.startsWith('#') && (
            <span className="mc-dynamic-caption">key localization</span>
          )}
        </div>
      )}

      {isImage && (
        texture ? (
          <img className="mc-texture" src={texture.url} alt={path || texture.displayName} draggable={false} />
        ) : (
          <div className="mc-missing-texture">
            <span className="missing-texture-icon">▧</span>
            <span>TEXTURE MISSING</span>
            <small>{path || '(texture tidak ditentukan)'}</small>
          </div>
        )
      )}

      {isProgress && (
        <div className="mc-progress-track">
          <div className="mc-progress-fill" style={{ width: `${progressValue * 100}%`, backgroundColor: parseColor(control.props.progress_color ?? control.props.color) ?? '#8b78ff' }} />
          {dynamicProgress && <span className="mc-progress-dynamic">nilai dinamis</span>}
        </div>
      )}

      {type === 'button' && !control.children.length && (
        <div className="mc-button-label" style={labelStyle}>{text || control.name}</div>
      )}

      {!isKnownContainer && !isImage && !isLabel && !isProgress && (
        <div className="mc-fallback-content">
          <strong>{type}</strong>
          <span>{control.name}</span>
        </div>
      )}

      <InspectorMarker count={control.dynamicProperties.length} />

      {control.children.map((child) => (
        <ControlRenderer
          key={child.id}
          control={child}
          context={nextContext}
          selectedId={selectedId}
          onSelect={onSelect}
          textures={textures}
          aliases={aliases}
          stackChild={isStack}
        />
      ))}

      {isRecord(control.props.border) && control.props.border.enabled === true && (
        <div className="mc-border-overlay" />
      )}
    </div>
  );
}
