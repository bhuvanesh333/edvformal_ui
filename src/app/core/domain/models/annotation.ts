/**
 * Screenshot annotation shapes.
 *
 * Every coordinate is in the captured image's **own pixel space**, never in
 * screen pixels. The annotator scales the image to fit its dialog, so storing
 * screen coordinates would move the annotations whenever the window resized —
 * and the export, which draws at natural size, would not match what was on
 * screen.
 */

export type AnnotationTool = 'select' | 'freehand' | 'text' | 'rect' | 'ellipse' | 'arrow';

interface AnnotationBase {
  readonly id: string;
  readonly color: string;
  readonly strokeWidth: number;
}

export interface TextAnnotation extends AnnotationBase {
  readonly kind: 'text';
  readonly x: number;
  readonly y: number;
  readonly text: string;
  readonly fontSize: number;
}

/** Rectangles and ellipses share a box so move and resize stay one code path. */
export interface BoxAnnotation extends AnnotationBase {
  readonly kind: 'rect' | 'ellipse';
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface ArrowAnnotation extends AnnotationBase {
  readonly kind: 'arrow';
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

export interface AnnotationPoint {
  readonly x: number;
  readonly y: number;
}

export interface FreehandAnnotation extends AnnotationBase {
  readonly kind: 'freehand';
  readonly points: readonly AnnotationPoint[];
}

export type Annotation = TextAnnotation | BoxAnnotation | ArrowAnnotation | FreehandAnnotation;

/** What the annotator hands back when the user saves. */
export interface AnnotationExport {
  /** Data URL of the screenshot with every annotation drawn into it. */
  readonly dataUrl: string;
  /** Caption also rendered beneath the waveform in the image. */
  readonly description: string;
  readonly imageWidth: number;
  readonly imageHeight: number;
  /** Height of the waveform portion, excluding the description panel. */
  readonly contentImageHeight: number;
}

export const ANNOTATION_COLORS: readonly string[] = [
  '#e5484d',
  '#f5a524',
  '#30a46c',
  '#0091ff',
  '#8e4ec6',
  '#111111',
  '#ffffff',
];

/** A drag shorter than this leaves no shape behind. */
export const MIN_ANNOTATION_SIZE = 4;
/** Arrow head length, as a multiple of the stroke width. */
export const ARROW_HEAD_SCALE = 4;

/** A snapshot of the viewer, restorable and annotatable. */
export interface WaveformSnapshot {
  readonly id: string;
  readonly name: string;
  readonly createdAt: string;
  readonly viewport: { readonly start: string; readonly end: string };
  readonly cursorTime: string | null;
  readonly markerPairs: readonly {
    readonly index: number;
    readonly a: string;
    readonly b: string | null;
  }[];
  /** PNG data URL of the signal names and their traces. */
  readonly imageDataUrl: string;
  readonly imageWidth: number;
  readonly imageHeight: number;
  /** Height above the description panel, so a re-annotation replaces it. */
  readonly contentImageHeight: number;
  readonly description: string;
}
