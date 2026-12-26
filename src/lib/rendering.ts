import type { CSSProperties } from 'react';
import type { UiControl } from '../types';

export interface RenderContext {
  width: number;
  height: number;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function valueAsString(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  return '';
}

export function parseColor(value: unknown, alphaValue?: unknown): string | undefined {
  let color: string | undefined;
  if (Array.isArray(value)) {
    const channels = value.slice(0, 4).map((channel) => Number(channel));
    if (channels.length >= 3 && channels.every((channel) => Number.isFinite(channel))) {
      const scale = channels.slice(0, 3).some((channel) => channel > 1) ? 255 : 1;
      const r = Math.round(Math.max(0, Math.min(255, channels[0] * (scale === 1 ? 255 : 1))));
      const g = Math.round(Math.max(0, Math.min(255, channels[1] * (scale === 1 ? 255 : 1))));
      const b = Math.round(Math.max(0, Math.min(255, channels[2] * (scale === 1 ? 255 : 1))));
      const embeddedAlpha = channels.length > 3 ? channels[3] : 1;
      const rawAlpha = typeof alphaValue === 'number' ? alphaValue : embeddedAlpha;
      const alpha = rawAlpha > 1 ? rawAlpha / 255 : rawAlpha;
      return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
    }
  } else if (typeof value === 'string') {
    const text = value.trim();
    if (/^#[0-9a-f]{3,8}$/i.test(text) || /^rgba?\(/i.test(text) || /^hsla?\(/i.test(text)) color = text;
    else if (/^[0-9.]+\s+[0-9.]+\s+[0-9.]+(?:\s+[0-9.]+)?$/.test(text)) {
      const parts = text.split(/\s+/).map(Number);
      return parseColor(parts, alphaValue);
    } else if (/^[a-z]+$/i.test(text)) color = text;
  }
  if (!color) return undefined;
  if (typeof alphaValue === 'number') {
    const alpha = Math.max(0, Math.min(1, alphaValue));
    if (color.startsWith('#')) {
      const hex = color.slice(1);
      const full = hex.length === 3 ? hex.split('').map((char) => char + char).join('') : hex.slice(0, 6);
      if (full.length === 6) {
        const r = parseInt(full.slice(0, 2), 16);
        const g = parseInt(full.slice(2, 4), 16);
        const b = parseInt(full.slice(4, 6), 16);
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
      }
    }
    if (/^rgb\(/i.test(color)) return color.replace(/^rgb\((.*)\)$/i, `rgba($1, ${alpha})`);
  }
  return color;
}

function numeric(value: unknown, fallback: number): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function offsetValue(value: unknown, parentSize: number): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const text = value.trim();
    if (/^-?\d+(?:\.\d+)?%$/.test(text)) return (Number.parseFloat(text) / 100) * parentSize;
    const parsed = Number(text);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function anchorFractions(anchor: unknown): { x: number; y: number } {
  const key = typeof anchor === 'string' ? anchor.toLowerCase() : 'top_left';
  const x = key.includes('right') ? 1 : key.includes('left') ? 0 : key.includes('middle') || key === 'center' ? 0.5 : 0;
  const y = key.startsWith('bottom') ? 1 : key.startsWith('top') ? 0 : key.includes('middle') || key === 'center' ? 0.5 : 0;
  return { x, y };
}

function anchorPoint(anchor: unknown, width: number, height: number): { x: number; y: number } {
  const fraction = anchorFractions(anchor);
  return { x: width * fraction.x, y: height * fraction.y };
}

function cssDimension(value: unknown, fallback: string): string {
  if (typeof value === 'number' && Number.isFinite(value)) return `${Math.max(0, value)}px`;
  if (typeof value === 'string') {
    const text = value.trim();
    if (/^-?\d+(?:\.\d+)?(?:px|%|vw|vh|em|rem)$/.test(text) || text === 'auto' || text === '100%' || text === '0') return text === '0' ? '0px' : text;
    if (/^\d+(?:\.\d+)?$/.test(text)) return `${text}px`;
    if (/^calc\(.+\)$/.test(text)) return text;
  }
  return fallback;
}

export function getControlDimensions(control: UiControl): { width: string; height: string } {
  const size = control.props.size;
  const pair = Array.isArray(size) ? size : [];
  const isPanel = ['panel', 'stack_panel'].includes(control.type);
  const defaultWidth = isPanel ? '100%' : control.type === 'label' ? 'auto' : '160px';
  const defaultHeight = isPanel ? '100%' : control.type === 'label' ? 'auto' : '42px';
  return { width: cssDimension(pair[0], defaultWidth), height: cssDimension(pair[1], defaultHeight) };
}

export function getControlLayoutStyle(control: UiControl, context: RenderContext, stackChild = false): CSSProperties {
  const dimensions = getControlDimensions(control);
  const offset = Array.isArray(control.props.offset) ? control.props.offset : [0, 0];
  const target = anchorPoint(control.props.anchor_to ?? 'top_left', context.width, context.height);
  const own = anchorFractions(control.props.anchor_from ?? 'top_left');
  const x = target.x + offsetValue(offset[0], context.width);
  const y = target.y + offsetValue(offset[1], context.height);
  const alpha = typeof control.props.alpha === 'number' ? control.props.alpha : undefined;
  const color = parseColor(control.props.color, alpha);
  const layer = numeric(control.props.layer, 1);
  const style: CSSProperties = {
    boxSizing: 'border-box',
    width: dimensions.width,
    height: dimensions.height,
    minWidth: 0,
    minHeight: 0,
    position: stackChild ? 'relative' : 'absolute',
    left: stackChild ? undefined : `${x}px`,
    top: stackChild ? undefined : `${y}px`,
    transform: `translate(${-own.x * 100}%, ${-own.y * 100}%)`,
    zIndex: layer,
    opacity: typeof alpha === 'number' && control.type === 'image' ? Math.max(0, Math.min(1, alpha)) : undefined,
    overflow: control.props.clips_children === true ? 'hidden' : 'visible',
    backgroundColor: ['panel', 'stack_panel', 'button', 'progress_bar', 'bar', 'slider'].includes(control.type) ? color : undefined,
    borderColor: valueAsString(control.props.border_color) || undefined,
    borderWidth: control.props.border_width !== undefined ? `${numeric(control.props.border_width, 1)}px` : undefined,
    borderStyle: control.props.border_width !== undefined || control.props.border_color !== undefined ? 'solid' : undefined,
    borderRadius: control.props.border_radius !== undefined ? `${numeric(control.props.border_radius, 0)}px` : undefined,
  };
  return style;
}

export function getFontSize(value: unknown): number {
  if (typeof value === 'number') return Math.max(8, Math.min(96, value));
  const key = valueAsString(value).toLowerCase();
  const values: Record<string, number> = { small: 12, normal: 16, medium: 16, large: 20, extra_large: 26, xlarge: 26 };
  return values[key] ?? 16;
}

export function getTextValue(control: UiControl): string {
  const value = control.props.text ?? control.props.default_text ?? control.props.label ?? control.name;
  if (Array.isArray(value)) return value.map(valueAsString).join('');
  return valueAsString(value);
}

export function shouldRenderControl(control: UiControl): boolean {
  if (control.props.visible === false || control.props.visible === 0) return false;
  return true;
}
