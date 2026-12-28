/** Core document types shared by the art editor, templates, Story Bible, and book exporter. */

export type LayerKind = 'text' | 'image' | 'shape' | 'drawing' | 'panel' | '3d';

export type ShapeKind =
  | 'rect'
  | 'ellipse'
  | 'semicircle'
  | 'triangle'
  | 'star'
  | 'diamond'
  | 'heart'
  | 'bubble'
  | 'cube'
  | 'sphere'
  | 'cylinder';

export type TextBadgeStyle = 'none' | 'pill' | 'ribbon' | 'callout' | 'banner';
export type TextShadowMode = 'none' | 'soft' | 'hard' | 'glow';

export type BrushStyle =
  | 'ink'
  | 'paint'
  | 'bold'
  | 'dust'
  | 'airbrush'
  | 'marker'
  | 'dashed';

export interface DrawingNode {
  x: number;
  y: number;
  mode?: 'smooth' | 'spike';
}

export interface LayerSafeBounds {
  x: number;
  y: number;
  w: number;
  h: number;
  fontSize?: number;
}

export type BlendMode = 'normal' | 'multiply' | 'screen' | 'overlay' | 'darken' | 'lighten';

export interface TextSpan {
  start: number;
  end: number;
  fill?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  fontFamily?: string;
}

export interface EraseStroke {
  d: string;
  width: number;
}

export type TextListMode = 'none' | 'bullet' | 'number' | 'alpha';

export interface Vec3Offset {
  x: number;
  y: number;
  z: number;
}

export interface LayerGroupMeta {
  name: string;
  collapsed?: boolean;
}

export interface Layer {
  id: string;
  type: LayerKind | (string & {});
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotate?: number;
  skewX?: number;
  skewY?: number;
  radius?: number;
  opacity?: number;
  blur?: number;
  shadow?: boolean;
  blend?: BlendMode;
  flipX?: boolean;
  flipY?: boolean;
  locked?: boolean;
  visible?: boolean;
  groupId?: string;
  allowOutOfBounds?: boolean;
  lastSafeBounds?: LayerSafeBounds;
  // Text properties
  text?: string;
  isPlaceholder?: boolean;
  isSymbol?: boolean;
  listMode?: TextListMode;
  fontFamily?: string;
  fontSize?: number;
  lineHeight?: number;
  letterSpacing?: number;
  wordSpacing?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  align?: 'left' | 'center' | 'right';
  textSpans?: TextSpan[];
  textStroke?: string;
  textStrokeWidth?: number;
  textBorder?: string;
  textBorderWidth?: number;
  textBadgeStyle?: TextBadgeStyle;
  textBg?: string;
  textBgOffsetX?: number;
  textBgOffsetY?: number;
  textBgPadX?: number;
  textBgPadY?: number;
  textBgRadius?: number;
  textShadowMode?: TextShadowMode;
  textShadowColor?: string;
  linkedChainId?: string;
  // Image properties
  src?: string;
  fit?: 'cover' | 'contain' | 'fill';
  alt?: string;
  decorative?: boolean;
  // Shape & drawing properties
  shape?: ShapeKind;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  path?: string;
  nodes?: DrawingNode[];
  erasePaths?: EraseStroke[];
  brushStyle?: BrushStyle;
  // 3D shape mesh properties
  rotX?: number;
  rotY?: number;
  rotZ?: number;
  faceColors?: Record<string, string>;
  hiddenFaces?: string[];
  selectedFaces?: string[];
  selectedEdges?: string[];
  selectedVertices?: string[];
  vertexOffsets?: Record<string, Vec3Offset>;
  showVertices?: boolean;
  [property: string]: unknown;
}

export type StoryBibleCategory =
  | 'characters'
  | 'locations'
  | 'props'
  | 'extras'
  | 'events'
  | 'themes';

export interface StoryBibleEntry {
  id: string;
  category: StoryBibleCategory;
  name: string;
  synopsis: string;
}

export type StoryBible = Record<StoryBibleCategory, StoryBibleEntry[]>;

export interface PageSize {
  width: number;
  height: number;
  unit: 'px' | 'in' | 'mm';
}

export interface BookMetadata {
  author?: string;
  language?: string;
  description?: string;
  rights?: string;
  [property: string]: unknown;
}

export interface BookPage {
  id: string;
  name: string;
  background: string;
  layers: Layer[];
  layerGroups?: Record<string, LayerGroupMeta>;
  [property: string]: unknown;
}

export interface BookDocument {
  title: string;
  pageSize: PageSize;
  pages: BookPage[];
  meta: BookMetadata;
  storyBible?: StoryBible;
  linkedFileName?: string;
  linkedFolderLabel?: string;
  linkedDirectory?: 'documents' | 'external' | 'data';
  updatedAt?: number;
  [property: string]: unknown;
}

export interface ProjectBackup {
  format?: string;
  version: number;
  exportedAt: string;
  book: BookDocument;
}

export interface CustomTemplate {
  id: string;
  name: string;
  category: string;
  savedAt: string;
  book: BookDocument;
}

export interface UploadedFont {
  name: string;
  family: string;
  dataUrl: string;
}

export interface StarterAsset {
  id: string;
  title: string;
  category: string;
  src: string;
  alt: string;
}

export function createId(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function cloneValue<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
