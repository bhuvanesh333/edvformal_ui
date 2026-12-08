import { WAVE_HIGH_Y, WAVE_LOW_Y, WAVE_MID_Y, WAVE_ROW_HEIGHT, WAVE_RULER_HEIGHT } from './waveformLayout';

/**
 * GPU waveform renderer.
 *
 * Ported unchanged in substance from Edva_ui: it was already framework-free.
 * Geometry is uploaded once per track set and re-projected in the vertex shader
 * from three uniforms, so panning and zooming cost one draw call rather than a
 * CPU re-walk of millions of transitions.
 *
 * Times are uploaded relative to an `origin` because a float32 attribute cannot
 * hold a femtosecond timestamp; subtracting the first transition keeps the
 * values inside float precision for any realistic trace length.
 */

export interface WebGlWaveformTrack {
  readonly row: number;
  readonly width: number;
  /** True for a single bit of an expanded bus — drawn as a scalar. */
  readonly bitTrack: boolean;
  readonly changes: ReadonlyArray<readonly [string, string]>;
}

export interface WebGlRenderFrame {
  readonly tracks: readonly WebGlWaveformTrack[];
  readonly viewStart: bigint;
  readonly viewEnd: bigint;
  readonly scrollTop: number;
  readonly width: number;
  readonly height: number;
  readonly signal: string;
  readonly muted: string;
  readonly danger: string;
  readonly surface: string;
}

export interface WebGlRendererLifecycle {
  contextLost?(): void;
  contextRestored?(): void;
}

/** Parsed transition times, cached per change array. */
const timeCache = new WeakMap<ReadonlyArray<readonly [string, string]>, bigint[]>();

export function transitionTimes(changes: ReadonlyArray<readonly [string, string]>): bigint[] {
  let parsed = timeCache.get(changes);
  if (!parsed) {
    parsed = changes.map((change) => BigInt(change[0]));
    timeCache.set(changes, parsed);
  }
  return parsed;
}

export class WebGlWaveformRenderer {
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram | null = null;
  private lineBuffer: WebGLBuffer | null = null;
  private fillBuffer: WebGLBuffer | null = null;
  private lineVao: WebGLVertexArrayObject | null = null;
  private fillVao: WebGLVertexArrayObject | null = null;
  private readonly uniforms = new Map<string, WebGLUniformLocation>();
  private lineVertices = 0;
  private fillVertices = 0;
  private origin = 0n;
  private lastTracks: readonly WebGlWaveformTrack[] | null = null;
  private lastPaletteKey = '';
  private lost = false;

  private readonly onContextLost = (event: Event) => {
    event.preventDefault();
    this.lost = true;
    this.lifecycle.contextLost?.();
  };

  private readonly onContextRestored = () => {
    try {
      this.lost = false;
      this.initialize();
      this.lastTracks = null;
      this.lastPaletteKey = '';
      this.lifecycle.contextRestored?.();
    } catch {
      this.lost = true;
      this.lifecycle.contextLost?.();
    }
  };

  static create(
    canvas: HTMLCanvasElement,
    lifecycle: WebGlRendererLifecycle = {},
  ): WebGlWaveformRenderer | null {
    const gl = canvas.getContext('webgl2', {
      // Transparent so the waveform screen's own watermark shows through
      // behind the trace geometry, instead of this canvas painting its own
      // opaque backdrop over it.
      alpha: true,
      antialias: true,
      depth: false,
      desynchronized: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
      stencil: false,
    });
    if (!gl) return null;

    try {
      return new WebGlWaveformRenderer(canvas, gl, lifecycle);
    } catch {
      // A context can exist and still fail to compile shaders on some drivers;
      // the caller falls back to Canvas2D rather than showing nothing.
      return null;
    }
  }

  private constructor(
    private readonly canvas: HTMLCanvasElement,
    gl: WebGL2RenderingContext,
    private readonly lifecycle: WebGlRendererLifecycle,
  ) {
    this.gl = gl;
    this.canvas.addEventListener('webglcontextlost', this.onContextLost);
    this.canvas.addEventListener('webglcontextrestored', this.onContextRestored);
    this.initialize();
  }

  get diagnostics(): string {
    const extension = this.gl.getExtension('WEBGL_debug_renderer_info');
    if (!extension) return 'WebGL2';
    return String(this.gl.getParameter(extension.UNMASKED_RENDERER_WEBGL) || 'WebGL2');
  }

  resize(): void {
    if (this.lost) return;
    this.gl.viewport(0, 0, Math.max(1, this.canvas.width), Math.max(1, this.canvas.height));
  }

  render(frame: WebGlRenderFrame): boolean {
    if (this.lost || !this.program || !this.lineBuffer || !this.fillBuffer) return false;

    const gl = this.gl;
    // Cleared fully transparent (not to `frame.background`) so the
    // watermark behind the canvas shows through — the CSS-level container
    // still supplies the theme background wherever no trace is drawn.
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    const paletteKey = `${frame.signal}|${frame.muted}|${frame.danger}|${frame.surface}`;
    if (this.lastTracks !== frame.tracks || this.lastPaletteKey !== paletteKey) {
      this.uploadGeometry(frame.tracks, frame.viewStart, frame.viewEnd, frame);
      this.lastTracks = frame.tracks;
      this.lastPaletteKey = paletteKey;
    }

    gl.useProgram(this.program);
    this.uniform('uViewStart', Number(frame.viewStart - this.origin));
    this.uniform('uViewDuration', Math.max(1, Number(frame.viewEnd - frame.viewStart)));
    this.uniform('uWidth', Math.max(1, frame.width));
    this.uniform('uHeight', Math.max(1, frame.height));
    this.uniform('uScrollTop', frame.scrollTop);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    const lineWidthRange = gl.getParameter(gl.ALIASED_LINE_WIDTH_RANGE) as Float32Array | number[] | null;
    gl.lineWidth(Math.min(2.25, Math.max(1, lineWidthRange?.[1] ?? 1)));

    if (this.fillVertices) {
      gl.bindVertexArray(this.fillVao);
      gl.drawArrays(gl.TRIANGLES, 0, this.fillVertices);
    }
    if (this.lineVertices) {
      gl.bindVertexArray(this.lineVao);
      gl.drawArrays(gl.LINES, 0, this.lineVertices);
    }
    gl.bindVertexArray(null);
    return true;
  }

  dispose(): void {
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored);

    if (this.lineBuffer) this.gl.deleteBuffer(this.lineBuffer);
    if (this.fillBuffer) this.gl.deleteBuffer(this.fillBuffer);
    if (this.lineVao) this.gl.deleteVertexArray(this.lineVao);
    if (this.fillVao) this.gl.deleteVertexArray(this.fillVao);
    if (this.program) this.gl.deleteProgram(this.program);

    this.lineBuffer = null;
    this.fillBuffer = null;
    this.lineVao = null;
    this.fillVao = null;
    this.program = null;
    this.uniforms.clear();
  }

  private initialize(): void {
    const gl = this.gl;

    const vertex = compileShader(
      gl,
      gl.VERTEX_SHADER,
      `#version 300 es
      precision highp float;
      in float aTime;
      in float aY;
      in float aXOffset;
      in vec4 aColor;
      uniform float uViewStart;
      uniform float uViewDuration;
      uniform float uWidth;
      uniform float uHeight;
      uniform float uScrollTop;
      out vec4 vColor;
      void main() {
        float x = ((aTime - uViewStart) / uViewDuration) * uWidth + aXOffset;
        float y = aY - uScrollTop;
        gl_Position = vec4((x / uWidth) * 2.0 - 1.0, 1.0 - (y / uHeight) * 2.0, 0.0, 1.0);
        vColor = aColor;
      }`,
    );

    const fragment = compileShader(
      gl,
      gl.FRAGMENT_SHADER,
      `#version 300 es
      precision mediump float;
      in vec4 vColor;
      out vec4 outColor;
      void main() { outColor = vColor; }`,
    );

    const program = gl.createProgram();
    if (!program) throw new Error('Unable to create WebGL waveform program.');

    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const message = gl.getProgramInfoLog(program) || 'Unable to link WebGL waveform program.';
      gl.deleteProgram(program);
      throw new Error(message);
    }

    if (this.program) gl.deleteProgram(this.program);
    this.program = program;

    this.lineBuffer = gl.createBuffer();
    this.fillBuffer = gl.createBuffer();
    if (!this.lineBuffer || !this.fillBuffer) throw new Error('Unable to allocate WebGL buffers.');

    this.lineVao = this.createVertexArray(this.lineBuffer);
    this.fillVao = this.createVertexArray(this.fillBuffer);
    this.uniforms.clear();
  }

  private uploadGeometry(
    tracks: readonly WebGlWaveformTrack[],
    viewStart: bigint,
    viewEnd: bigint,
    palette: Pick<WebGlRenderFrame, 'signal' | 'muted' | 'danger' | 'surface'>,
  ): void {
    const firstTrack = tracks.find((track) => track.changes.length);
    this.origin = firstTrack ? transitionTimes(firstTrack.changes)[0] : viewStart;

    // Extend one viewport past the right edge so a pan does not reveal a gap
    // before the next geometry upload lands.
    const coverageEnd = viewEnd + (viewEnd - viewStart);
    const lines: number[] = [];
    const fills: number[] = [];

    for (const track of tracks) {
      if (!track.changes.length) continue;

      const top = WAVE_RULER_HEIGHT + track.row * WAVE_ROW_HEIGHT;
      if (track.width <= 1 || track.bitTrack) {
        this.buildScalar(
          track.changes,
          top,
          coverageEnd,
          lines,
          cssColor(palette.signal, [0.333, 0.902, 0.541, 1]),
        );
      } else {
        this.buildBus(track.changes, top, coverageEnd, lines, fills, palette);
      }
    }

    this.lineVertices = lines.length / 7;
    this.fillVertices = fills.length / 7;

    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.lineBuffer);
    this.gl.bufferData(this.gl.ARRAY_BUFFER, new Float32Array(lines), this.gl.DYNAMIC_DRAW);
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.fillBuffer);
    this.gl.bufferData(this.gl.ARRAY_BUFFER, new Float32Array(fills), this.gl.DYNAMIC_DRAW);
  }

  private buildScalar(
    changes: ReadonlyArray<readonly [string, string]>,
    top: number,
    coverageEnd: bigint,
    lines: number[],
    signalColor: readonly [number, number, number, number],
  ): void {
    const yFor = (value: string) =>
      top + (value === '1' ? WAVE_HIGH_Y : value === '0' ? WAVE_LOW_Y : WAVE_MID_Y);
    const stamps = transitionTimes(changes);

    for (let index = 0; index < changes.length; index += 1) {
      const time = stamps[index];
      const nextTime = index + 1 < changes.length ? stamps[index + 1] : coverageEnd;
      const y = yFor(changes[index][1]);

      vertex(lines, Number(time - this.origin), y, signalColor);
      vertex(lines, Number(nextTime - this.origin), y, signalColor);

      if (index + 1 < changes.length) {
        vertex(lines, Number(nextTime - this.origin), y, signalColor);
        vertex(lines, Number(nextTime - this.origin), yFor(changes[index + 1][1]), signalColor);
      }
    }
  }

  private buildBus(
    changes: ReadonlyArray<readonly [string, string]>,
    top: number,
    coverageEnd: bigint,
    lines: number[],
    fills: number[],
    palette: Pick<WebGlRenderFrame, 'signal' | 'muted' | 'danger' | 'surface'>,
  ): void {
    const high = top + WAVE_HIGH_Y;
    const low = top + WAVE_LOW_Y;
    const middle = top + WAVE_MID_Y;
    const stamps = transitionTimes(changes);

    for (let index = 0; index < changes.length; index += 1) {
      const start = Number(stamps[index] - this.origin);
      const end = Number((index + 1 < changes.length ? stamps[index + 1] : coverageEnd) - this.origin);

      const unknown = /[^01]/i.test(changes[index][1]);
      const stroke = unknown
        ? cssColor(palette.danger, [0.984, 0.443, 0.522, 1])
        : cssColor(palette.signal, [0.404, 1, 0.561, 1]);
      const fill = withAlpha(stroke, unknown ? 0.18 : 0.14);

      const points: BusPoint[] = [
        [start, middle, 0],
        [start, high, 5],
        [end, high, -5],
        [end, middle, 0],
        [end, low, -5],
        [start, low, 5],
      ];

      busTriangle(fills, points[0], points[1], points[2], fill);
      busTriangle(fills, points[0], points[2], points[3], fill);
      busTriangle(fills, points[0], points[3], points[4], fill);
      busTriangle(fills, points[0], points[4], points[5], fill);

      for (let point = 0; point < points.length; point += 1) {
        busVertex(lines, points[point], stroke);
        busVertex(lines, points[(point + 1) % points.length], stroke);
      }
    }
  }

  private createVertexArray(buffer: WebGLBuffer): WebGLVertexArrayObject {
    const gl = this.gl;
    if (!this.program) throw new Error('WebGL program is unavailable.');

    const vao = gl.createVertexArray();
    if (!vao) throw new Error('Unable to allocate WebGL vertex array.');

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);

    const stride = 7 * Float32Array.BYTES_PER_ELEMENT;
    const time = gl.getAttribLocation(this.program, 'aTime');
    const y = gl.getAttribLocation(this.program, 'aY');
    const xOffset = gl.getAttribLocation(this.program, 'aXOffset');
    const color = gl.getAttribLocation(this.program, 'aColor');

    gl.enableVertexAttribArray(time);
    gl.vertexAttribPointer(time, 1, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(y);
    gl.vertexAttribPointer(y, 1, gl.FLOAT, false, stride, Float32Array.BYTES_PER_ELEMENT);
    gl.enableVertexAttribArray(xOffset);
    gl.vertexAttribPointer(xOffset, 1, gl.FLOAT, false, stride, 2 * Float32Array.BYTES_PER_ELEMENT);
    gl.enableVertexAttribArray(color);
    gl.vertexAttribPointer(color, 4, gl.FLOAT, false, stride, 3 * Float32Array.BYTES_PER_ELEMENT);

    gl.bindVertexArray(null);
    return vao;
  }

  private uniform(name: string, value: number): void {
    if (!this.program) return;

    let location = this.uniforms.get(name);
    if (!location) {
      location = this.gl.getUniformLocation(this.program, name) ?? undefined;
      if (!location) return;
      this.uniforms.set(name, location);
    }
    this.gl.uniform1f(location, value);
  }
}

function compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Unable to create WebGL shader.');

  gl.shaderSource(shader, source);
  gl.compileShader(shader);

  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(shader) || 'Unable to compile WebGL waveform shader.';
    gl.deleteShader(shader);
    throw new Error(message);
  }
  return shader;
}

type BusPoint = readonly [time: number, y: number, xOffset: number];

function vertex(
  output: number[],
  time: number,
  y: number,
  color: readonly [number, number, number, number],
): void {
  output.push(time, y, 0, color[0], color[1], color[2], color[3]);
}

function busVertex(
  output: number[],
  point: BusPoint,
  color: readonly [number, number, number, number],
): void {
  output.push(point[0], point[1], point[2], color[0], color[1], color[2], color[3]);
}

function busTriangle(
  output: number[],
  first: BusPoint,
  second: BusPoint,
  third: BusPoint,
  color: readonly [number, number, number, number],
): void {
  busVertex(output, first, color);
  busVertex(output, second, color);
  busVertex(output, third, color);
}

function cssColor(
  value: string,
  fallback: readonly [number, number, number, number],
): readonly [number, number, number, number] {
  const match = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(value.trim());
  if (!match) return fallback;

  return [
    Number.parseInt(match[1], 16) / 255,
    Number.parseInt(match[2], 16) / 255,
    Number.parseInt(match[3], 16) / 255,
    1,
  ];
}

function withAlpha(
  color: readonly [number, number, number, number],
  alpha: number,
): readonly [number, number, number, number] {
  return [color[0], color[1], color[2], alpha];
}
