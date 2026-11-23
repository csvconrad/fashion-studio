import paper from 'paper/dist/paper-core';
import { getStroke } from 'perfect-freehand';
import { zoneIdFromLabel } from '../../core/colorway.ts';

export const ARTBOARD = { width: 800, height: 900 };
export const TOOLS = ['select', 'node', 'pen', 'line', 'rect', 'ellipse', 'freehand', 'note'] as const;
export const LAYERS = ['garment', 'sketch', 'notes'] as const;

export type ToolId = (typeof TOOLS)[number];
export type LayerId = (typeof LAYERS)[number];

export type SelectionInfo = {
  count: number;
  /** Stroke width of the first selected path, or null when nothing with a stroke is selected. */
  strokeWidth: number | null;
  dashed: boolean;
  /** Hex fill of the first selected path, '' for no fill, null when no path is selected. */
  fill: string | null;
  /** Whether the selection is a single closed shape, which can be a colour zone. */
  canBeZone: boolean;
  zoneId: string | null;
  zoneLabel: string;
  /** Text of the selected annotation, or null. */
  noteText: string | null;
  /** Whether the selection is a single open path, which symmetry can close. */
  openPath: boolean;
};

export type EngineState = {
  tool: ToolId;
  selection: SelectionInfo;
  canUndo: boolean;
  canRedo: boolean;
  zoom: number;
  visible: Record<LayerId, boolean>;
  /** Whether the grid is shown; points then snap to it. */
  grid: boolean;
  /** Names of the zones and template pieces in the drawing. */
  parts: string[];
  /** Number of guides on the artboard. */
  guides: number;
};

export type SketchExport = { doc: string; svg: string; zones: { id: string; label: string }[] };

type Guides = { x: number[]; y: number[] };
type StoredDoc = Record<LayerId, { visible: boolean; children: unknown[] }> & { guides?: Guides };

const INK = '#1c1917';
const PAPER = '#ffffff';
const ACCENT = '#2563eb';
const HISTORY_LIMIT = 80;
const AXIS_X = ARTBOARD.width / 2;
const GRID_STEP = 10;
/** Distance of the rotation handle above the selection, in screen pixels. */
const ROTATE_HANDLE_OFFSET = 26;

type Drag =
  | { kind: 'move'; moved: boolean }
  | { kind: 'scale'; pivot: paper.Point; last: paper.Point; moved: boolean }
  | { kind: 'rotate'; center: paper.Point; start: number; applied: number; moved: boolean }
  | { kind: 'marquee'; from: paper.Point }
  | { kind: 'segment' | 'handle-in' | 'handle-out'; segment: paper.Segment; moved: boolean }
  | { kind: 'shape'; from: paper.Point; item: paper.Path | null }
  | { kind: 'pen-handle' }
  | { kind: 'note'; from: paper.Point }
  | { kind: 'guide'; axis: 'x' | 'y'; index: number }
  | { kind: 'pan'; lastX: number; lastY: number };

/**
 * The drawing surface of a sketch: a Paper.js project with three content layers
 * (garment, sketch, notes), tools, selection and undo history. It knows nothing of
 * React; the owner passes callbacks for state changes and for document changes.
 */
export class SketchEngine {
  private readonly scope: paper.PaperScope;
  private readonly canvas: HTMLCanvasElement;
  private readonly layers: Record<LayerId, paper.Layer>;
  private readonly ui: paper.Layer;
  private readonly gridLayer: paper.Layer;
  private readonly guideLayer: paper.Layer;
  /** Positions of the guides: vertical ones by x, horizontal ones by y. Saved with the document, never exported. */
  private guides: Guides = { x: [], y: [] };
  private readonly cleanup: (() => void)[] = [];

  private tool: ToolId = 'select';
  private selection: paper.Item[] = [];
  private activeSegment: paper.Segment | null = null;
  private drag: Drag | null = null;
  private drawing: paper.Path | null = null;
  private stroke: { points: number[][]; pen: boolean; preview: paper.Path | null } | null = null;
  private history: string[] = [];
  private cursor = -1;
  private spaceDown = false;

  private readonly onState: (state: EngineState) => void;
  private readonly onChange: () => void;
  private readonly noteText: string;

  constructor(
    canvas: HTMLCanvasElement,
    options: { onState: (state: EngineState) => void; onChange: () => void; defaultNoteText: string },
  ) {
    this.canvas = canvas;
    this.onState = options.onState;
    this.onChange = options.onChange;
    this.noteText = options.defaultNoteText;

    this.scope = new paper.PaperScope();
    this.scope.setup(canvas);
    const { Layer, Path, Point, Rectangle } = this.scope;

    const backdrop = new Layer({ name: 'backdrop', locked: true });
    new Path.Rectangle({
      rectangle: new Rectangle(0, 0, ARTBOARD.width, ARTBOARD.height),
      fillColor: PAPER,
      strokeColor: '#d6d3d1',
      parent: backdrop,
    });
    // Centre line: the axis used by symmetry.
    new Path.Line({
      from: new Point(AXIS_X, 0),
      to: new Point(AXIS_X, ARTBOARD.height),
      strokeColor: '#bfdbfe',
      dashArray: [4, 6],
      parent: backdrop,
    });
    // Grid lines every 10 units, heavier every 50; hidden until switched on.
    this.gridLayer = new Layer({ name: 'grid', locked: true, visible: false });
    for (let x = 0; x <= ARTBOARD.width; x += GRID_STEP) {
      new Path.Line({ from: new Point(x, 0), to: new Point(x, ARTBOARD.height), strokeColor: x % 50 === 0 ? '#d6d3d1' : '#f0efed', strokeWidth: 0.5, parent: this.gridLayer });
    }
    for (let y = 0; y <= ARTBOARD.height; y += GRID_STEP) {
      new Path.Line({ from: new Point(0, y), to: new Point(ARTBOARD.width, y), strokeColor: y % 50 === 0 ? '#d6d3d1' : '#f0efed', strokeWidth: 0.5, parent: this.gridLayer });
    }
    this.layers = {
      garment: new Layer({ name: 'garment' }),
      sketch: new Layer({ name: 'sketch' }),
      notes: new Layer({ name: 'notes' }),
    };
    this.guideLayer = new Layer({ name: 'guides', locked: true });
    this.ui = new Layer({ name: 'ui', locked: true });

    this.bindTool();
    this.bindPointer();
    this.bindKeyboard();
    this.resize();
    this.fit();
  }

  // ───────────────────────── document ─────────────────────────

  /** Loads a stored document, or starts from a template drawing, or from a blank page. */
  load(doc: string, templateSvg: string | null): void {
    this.scope.activate();
    if (doc) {
      this.restore(doc);
    } else if (templateSvg) {
      const imported = this.layers.garment.importSVG(templateSvg, { expandShapes: true, insert: true });
      // Flatten the wrapper group so that every piece is directly editable.
      const pieces = imported.removeChildren().filter((piece) => !piece.clipMask);
      this.layers.garment.addChildren(pieces);
      imported.remove();
    }
    this.history = [this.serialize()];
    this.cursor = 0;
    this.select([]);
  }

  export(): SketchExport {
    this.scope.activate();
    const doc = this.serialize();
    this.scope.project.deselectAll();
    const body = LAYERS.map((id) => this.layers[id].exportSVG({ asString: true, precision: 2 }) as string).join('');
    this.showSelection();
    const zones = new Map<string, string>();
    for (const item of this.zoneItems()) zones.set(item.name, String(item.data?.label ?? ''));
    return {
      doc,
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ARTBOARD.width} ${ARTBOARD.height}">${body}</svg>`,
      zones: [...zones].map(([id, label]) => ({ id, label })),
    };
  }

  private zoneItems(): paper.Item[] {
    return LAYERS.flatMap((id) => this.layers[id].getItems({ name: /^zone-/ }));
  }

  private serialize(): string {
    this.scope.project.deselectAll();
    const stored = Object.fromEntries(
      LAYERS.map((id) => [
        id,
        {
          visible: this.layers[id].visible,
          children: this.layers[id].children.map((child) => child.exportJSON({ asString: false })),
        },
      ]),
    );
    this.showSelection();
    return JSON.stringify({ ...stored, guides: this.guides });
  }

  private restore(doc: string): void {
    const stored = JSON.parse(doc) as StoredDoc;
    for (const id of LAYERS) {
      this.layers[id].removeChildren();
      this.layers[id].visible = stored[id]?.visible ?? true;
      for (const child of stored[id]?.children ?? []) this.layers[id].importJSON(JSON.stringify(child));
    }
    this.guides = { x: [...(stored.guides?.x ?? [])], y: [...(stored.guides?.y ?? [])] };
    this.drawGuides();
    this.scope.project.deselectAll();
  }

  /** Records the current document as an undo step and reports the change. */
  private commit(): void {
    const snapshot = this.serialize();
    if (snapshot === this.history[this.cursor]) return this.emit();
    this.history = [...this.history.slice(Math.max(0, this.cursor + 2 - HISTORY_LIMIT), this.cursor + 1), snapshot];
    this.cursor = this.history.length - 1;
    this.onChange();
    this.emit();
  }

  undo(): void {
    this.step(-1);
  }

  redo(): void {
    this.step(1);
  }

  private step(direction: 1 | -1): void {
    const target = this.cursor + direction;
    if (target < 0 || target >= this.history.length) return;
    this.scope.activate();
    this.cancelDrawing();
    this.cursor = target;
    this.restore(this.history[target]);
    this.select([]);
    this.onChange();
  }

  // ───────────────────────── selection ─────────────────────────

  private select(items: paper.Item[]): void {
    this.selection = items;
    this.activeSegment = null;
    this.showSelection();
    this.emit();
  }

  /** Draws the selection: anchors in node mode, a box with corner handles otherwise. */
  private showSelection(): void {
    this.scope.project.deselectAll();
    this.ui.removeChildren();
    if (this.selection.length === 0) return;
    if (this.tool === 'node') {
      for (const item of this.selection) item.fullySelected = true;
      if (this.activeSegment) this.activeSegment.selected = true;
      return;
    }
    const bounds = this.selectionBounds();
    if (!bounds) return;
    const { Path, Rectangle, Size } = this.scope;
    const px = 1 / this.scope.view.zoom;
    new Path.Rectangle({ rectangle: bounds, strokeColor: ACCENT, strokeWidth: px, parent: this.ui });
    const handle = this.rotateHandle(bounds);
    new Path.Line({ from: bounds.topCenter, to: handle, strokeColor: ACCENT, strokeWidth: px, parent: this.ui });
    new Path.Circle({ center: handle, radius: 4.5 * px, fillColor: PAPER, strokeColor: ACCENT, strokeWidth: px, parent: this.ui });
    for (const corner of this.corners(bounds)) {
      new Path.Rectangle({
        rectangle: new Rectangle(corner.subtract(4 * px), new Size(8 * px, 8 * px)),
        fillColor: PAPER,
        strokeColor: ACCENT,
        strokeWidth: px,
        parent: this.ui,
      });
    }
  }

  private selectionBounds(): paper.Rectangle | null {
    return this.selection.reduce<paper.Rectangle | null>(
      (all, item) => (all ? all.unite(item.bounds) : item.bounds.clone()),
      null,
    );
  }

  private rotateHandle(bounds: paper.Rectangle): paper.Point {
    return bounds.topCenter.subtract(new this.scope.Point(0, ROTATE_HANDLE_OFFSET / this.scope.view.zoom));
  }

  private corners(bounds: paper.Rectangle): paper.Point[] {
    return [bounds.topLeft, bounds.topRight, bounds.bottomRight, bounds.bottomLeft];
  }

  /** The paths of the selection, looking inside groups. */
  private selectedPaths(): (paper.Path | paper.CompoundPath)[] {
    const { Path, CompoundPath } = this.scope;
    return this.selection.flatMap((item) => {
      if (item instanceof Path || item instanceof CompoundPath) return [item];
      return item.getItems({ class: Path }) as paper.Path[];
    });
  }

  private info(): SelectionInfo {
    const { Path, CompoundPath, PointText } = this.scope;
    const single = this.selection.length === 1 ? this.selection[0] : null;
    const paths = this.selectedPaths();
    const first = paths[0];
    const shape = single instanceof Path || single instanceof CompoundPath ? single : null;
    const isZone = Boolean(shape?.name?.startsWith('zone-'));
    const text = single?.data?.note ? (single.getItem({ class: PointText }) as paper.PointText | null) : null;
    return {
      count: this.selection.length,
      strokeWidth: first?.strokeColor ? first.strokeWidth : null,
      dashed: Boolean(first?.dashArray?.length),
      fill: first ? (first.fillColor ? first.fillColor.toCSS(true) : '') : null,
      canBeZone: Boolean(shape && (shape instanceof CompoundPath || shape.closed) && !single?.data?.note),
      zoneId: isZone ? shape!.name : null,
      zoneLabel: isZone ? String(shape!.data?.label ?? '') : '',
      noteText: text ? text.content : null,
      openPath: single instanceof Path && !single.closed && !single.data?.stroke,
    };
  }

  private emit(): void {
    this.onState({
      tool: this.tool,
      selection: this.info(),
      canUndo: this.cursor > 0,
      canRedo: this.cursor < this.history.length - 1,
      zoom: this.scope.view.zoom,
      visible: Object.fromEntries(LAYERS.map((id) => [id, this.layers[id].visible])) as Record<LayerId, boolean>,
      grid: this.gridLayer.visible,
      parts: this.partNames(),
      guides: this.guides.x.length + this.guides.y.length,
    });
  }

  // ───────────────────────── commands ─────────────────────────

  setTool(tool: ToolId): void {
    this.scope.activate();
    this.cancelDrawing();
    this.tool = tool;
    this.canvas.style.cursor = tool === 'select' || tool === 'node' ? 'default' : 'crosshair';
    // Node editing works on single paths: a group is opened to its first path only on click.
    if (tool !== 'select' && tool !== 'node') this.selection = [];
    this.select(this.selection);
  }

  deleteSelection(): void {
    this.scope.activate();
    if (this.tool === 'node' && this.activeSegment) {
      const path = this.activeSegment.path;
      this.activeSegment.remove();
      this.activeSegment = null;
      if (path.segments.length < 2) {
        path.remove();
        this.selection = [];
      }
    } else {
      for (const item of this.selection) item.remove();
      this.selection = [];
    }
    this.showSelection();
    this.commit();
  }

  duplicate(): void {
    this.scope.activate();
    const copies = this.selection.map((item) => {
      const copy = item.clone();
      copy.translate(new this.scope.Point(16, 16));
      this.unzone(copy);
      return copy;
    });
    if (copies.length === 0) return;
    this.select(copies);
    this.commit();
  }

  /** Flips the selection left to right, in place. */
  flip(): void {
    this.scope.activate();
    const bounds = this.selectionBounds();
    if (!bounds) return;
    for (const item of this.selection) item.scale(-1, 1, bounds.center);
    this.showSelection();
    this.commit();
  }

  /**
   * Mirrors the selection across the centre line. An open path that starts or ends
   * on the line is joined with its mirror image into one closed shape; anything else
   * gets a mirrored copy.
   */
  mirror(): void {
    this.scope.activate();
    const { Path, Point } = this.scope;
    const result: paper.Item[] = [];
    for (const item of this.selection) {
      const pivot = new Point(AXIS_X, item.bounds.center.y);
      if (item instanceof Path && !item.closed && item.segments.length > 1) {
        const onAxis = (segment: paper.Segment) => Math.abs(segment.point.x - AXIS_X) < 2;
        if (onAxis(item.firstSegment) || onAxis(item.lastSegment)) {
          if (!onAxis(item.lastSegment)) item.reverse();
          const other = item.clone();
          other.scale(-1, 1, pivot);
          other.reverse();
          item.join(other, 2);
          item.closed = true;
          if (!item.fillColor) item.fillColor = new this.scope.Color(PAPER);
          result.push(item);
          continue;
        }
      }
      const copy = item.clone();
      copy.scale(-1, 1, pivot);
      this.unzone(copy);
      result.push(item, copy);
    }
    if (result.length === 0) return;
    this.select(result);
    this.commit();
  }

  /**
   * Swaps a piece of the garment: removes the items named in `removes`, then adds the
   * given SVG elements where the first removed item was (or under everything with `below`).
   */
  applyComponent(component: { removes: string[]; svg: string | null; below: boolean }): void {
    this.scope.activate();
    const layer = this.layers.garment;
    const removed = component.removes.flatMap((name) => layer.getItems({ name }));
    const index = removed.length > 0 ? Math.min(...removed.map((item) => this.topLevel(item).index)) : layer.children.length;
    for (const item of removed) item.remove();

    let added: paper.Item[] = [];
    if (component.svg) {
      const wrapper = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ARTBOARD.width} ${ARTBOARD.height}">${component.svg}</svg>`;
      const imported = layer.importSVG(wrapper, { expandShapes: true, insert: false });
      added = imported.removeChildren().filter((piece) => !piece.clipMask);
      layer.insertChildren(component.below ? 0 : Math.min(index, layer.children.length), added);
    }
    this.tool = 'select';
    this.canvas.style.cursor = 'default';
    this.select(added);
    this.commit();
  }

  /** Names of the template pieces and zones present in the drawing, to show which components are in place. */
  private partNames(): string[] {
    return this.layers.garment.getItems({ name: /^(zone|part)-/ }).map((item) => item.name);
  }

  arrange(where: 'front' | 'back'): void {
    this.scope.activate();
    for (const item of this.selection) {
      if (where === 'front') item.bringToFront();
      else item.sendToBack();
    }
    this.commit();
  }

  setStroke(style: { width?: number; dashed?: boolean }): void {
    this.scope.activate();
    for (const path of this.selectedPaths()) {
      if (path.data?.stroke) continue; // freehand strokes are filled outlines
      if (style.width !== undefined) path.strokeWidth = style.width;
      if (style.dashed !== undefined) path.dashArray = style.dashed ? [6, 4] : [];
    }
    this.commit();
  }

  /** Sets the fill of the selected shapes; null removes it. */
  setFill(hex: string | null): void {
    this.scope.activate();
    for (const path of this.selectedPaths()) {
      if (path.data?.stroke) continue;
      path.fillColor = hex ? new this.scope.Color(hex) : null;
    }
    this.commit();
  }

  /** Makes the selected closed shape a colour zone with this label; null makes it an ordinary shape again. */
  setZone(label: string | null): void {
    this.scope.activate();
    const item = this.selection[0];
    if (!item || !this.info().canBeZone) return;
    if (label === null) {
      this.unzone(item);
    } else {
      if (!item.name?.startsWith('zone-')) {
        item.name = zoneIdFromLabel(label, this.zoneItems().map((zone) => zone.name));
      }
      item.data = { ...item.data, label };
      if (!item.fillColor) item.fillColor = new this.scope.Color(PAPER);
    }
    this.commit();
  }

  private unzone(item: paper.Item): void {
    for (const zone of [item, ...item.getItems({ name: /^zone-/ })]) {
      if (!zone.name?.startsWith('zone-')) continue;
      zone.name = null as unknown as string;
      const rest = { ...zone.data };
      delete rest.label;
      zone.data = rest;
    }
  }

  setNoteText(text: string): void {
    this.scope.activate();
    const label = this.selection[0]?.getItem({ class: this.scope.PointText }) as paper.PointText | null;
    if (!label || !this.selection[0].data?.note) return;
    label.content = text;
    this.showSelection();
    this.commit();
  }

  toggleLayer(id: LayerId): void {
    this.scope.activate();
    this.layers[id].visible = !this.layers[id].visible;
    this.selection = this.selection.filter((item) => item.layer?.visible);
    this.showSelection();
    this.commit();
  }

  /** Adds a guide: a line across the artboard that drawn points snap to. It is moved with the selection tool. */
  addGuide(axis: 'x' | 'y'): void {
    this.scope.activate();
    const start = axis === 'x' ? 260 : 300;
    let position = start;
    while (this.guides[axis].includes(position)) position += 20;
    this.guides[axis].push(position);
    this.drawGuides();
    this.setTool('select');
    this.commit();
  }

  clearGuides(): void {
    this.scope.activate();
    this.guides = { x: [], y: [] };
    this.drawGuides();
    this.commit();
  }

  private drawGuides(): void {
    const { Path, Point } = this.scope;
    this.guideLayer.removeChildren();
    const style = { strokeColor: '#f97316', strokeWidth: 1, parent: this.guideLayer };
    // Guides run past the artboard so that they can be grabbed in the margin.
    for (const x of this.guides.x) new Path.Line({ from: new Point(x, -2000), to: new Point(x, ARTBOARD.height + 2000), ...style });
    for (const y of this.guides.y) new Path.Line({ from: new Point(-2000, y), to: new Point(ARTBOARD.width + 2000, y), ...style });
  }

  /** The guide under a point, if any. */
  private guideAt(point: paper.Point): { axis: 'x' | 'y'; index: number } | null {
    const reach = this.tolerance();
    for (const axis of ['x', 'y'] as const) {
      const index = this.guides[axis].findIndex((position) => Math.abs(position - point[axis]) < reach);
      if (index >= 0) return { axis, index };
    }
    return null;
  }

  /** Shows or hides the grid. While it is shown, drawn points snap to it. */
  toggleGrid(): void {
    this.gridLayer.visible = !this.gridLayer.visible;
    this.emit();
  }

  zoomBy(factor: number, around?: paper.Point): void {
    const view = this.scope.view;
    const zoom = Math.min(16, Math.max(0.1, view.zoom * factor));
    const anchor = around ?? view.center;
    view.center = anchor.add(view.center.subtract(anchor).multiply(view.zoom / zoom));
    view.zoom = zoom;
    this.showSelection();
    this.emit();
  }

  fit(): void {
    const view = this.scope.view;
    const size = view.viewSize;
    if (size.width === 0 || size.height === 0) return;
    view.zoom = Math.min(size.width / ARTBOARD.width, size.height / ARTBOARD.height) * 0.94;
    view.center = new this.scope.Point(ARTBOARD.width / 2, ARTBOARD.height / 2);
    this.showSelection();
    this.emit();
  }

  /** Call when the canvas element changes size. */
  resize(): void {
    const { clientWidth, clientHeight } = this.canvas;
    if (clientWidth === 0 || clientHeight === 0) return;
    this.scope.view.viewSize = new this.scope.Size(clientWidth, clientHeight);
  }

  destroy(): void {
    for (const undo of this.cleanup) undo();
    this.scope.project.remove();
  }

  // ───────────────────────── tools ─────────────────────────

  private tolerance(): number {
    return 6 / this.scope.view.zoom;
  }

  /** The item to select for a hit: the direct child of its layer, so that groups move as one. */
  private topLevel(item: paper.Item): paper.Item {
    let current = item;
    while (current.parent && !(current.parent instanceof this.scope.Layer)) current = current.parent;
    return current;
  }

  private hit(point: paper.Point, options: object = {}): paper.HitResult | null {
    return this.scope.project.hitTest(point, {
      fill: true,
      stroke: true,
      segments: true,
      tolerance: this.tolerance(),
      ...options,
    });
  }

  /** Snaps to a nearby anchor of the garment drawing, so that pieces meet exactly. */
  private snap(point: paper.Point, ignore?: paper.Path | null): paper.Point {
    let best = point;
    let distance = this.tolerance() * 1.5;
    for (const path of this.layers.garment.getItems({ class: this.scope.Path }) as paper.Path[]) {
      if (path === ignore) continue;
      for (const segment of path.segments) {
        const d = segment.point.getDistance(point);
        if (d < distance) [best, distance] = [segment.point.clone(), d];
      }
    }
    if (best !== point) return best;
    // Then guides: each axis snaps on its own, so a point can sit where two guides cross.
    const nearX = this.guides.x.find((x) => Math.abs(x - point.x) < distance);
    const nearY = this.guides.y.find((y) => Math.abs(y - point.y) < distance);
    if (nearX !== undefined || nearY !== undefined) return new this.scope.Point(nearX ?? point.x, nearY ?? point.y);
    if (this.gridLayer.visible) {
      return new this.scope.Point(Math.round(point.x / GRID_STEP) * GRID_STEP, Math.round(point.y / GRID_STEP) * GRID_STEP);
    }
    if (Math.abs(point.x - AXIS_X) < distance) return new this.scope.Point(AXIS_X, point.y);
    return point;
  }

  /** With Shift held, keeps the segment from `origin` on a multiple of 45°. */
  private constrain(point: paper.Point, origin: paper.Point | undefined, shift: boolean): paper.Point {
    if (!shift || !origin) return point;
    const vector = point.subtract(origin);
    vector.angle = Math.round(vector.angle / 45) * 45;
    return origin.add(vector);
  }

  private cancelDrawing(): void {
    if (this.drawing) {
      this.finishPen(false);
    }
    this.stroke?.preview?.remove();
    this.stroke = null;
    this.drag = null;
  }

  private finishPen(close: boolean): void {
    const path = this.drawing;
    this.drawing = null;
    this.ui.removeChildren();
    if (!path) return;
    if (path.segments.length < 2) {
      path.remove();
      return this.emit();
    }
    if (close) {
      path.closed = true;
      path.fillColor = new this.scope.Color(PAPER);
    }
    path.selected = false;
    this.commit();
  }

  private bindTool(): void {
    const { Tool, Path, Point, Rectangle, Group, PointText, Color } = this.scope;
    const tool = new Tool();
    const modifiers = (event: paper.ToolEvent) => (event as unknown as { event: MouseEvent }).event;

    tool.onMouseDown = (event: paper.ToolEvent) => {
      this.scope.activate();
      const native = modifiers(event);
      if (this.spaceDown || native.button === 1) {
        this.drag = { kind: 'pan', lastX: native.clientX, lastY: native.clientY };
        return;
      }
      const point = event.point;

      if (this.tool === 'select') {
        const guide = this.guideAt(point);
        if (guide && !this.hit(point)) {
          this.drag = { kind: 'guide', ...guide };
          return;
        }
        const bounds = this.selectionBounds();
        if (bounds && this.rotateHandle(bounds).getDistance(point) < this.tolerance() * 1.5) {
          this.drag = { kind: 'rotate', center: bounds.center, start: point.subtract(bounds.center).angle, applied: 0, moved: false };
          return;
        }
        const corner = bounds && this.corners(bounds).findIndex((c) => c.getDistance(point) < this.tolerance() * 1.5);
        if (bounds && corner !== null && corner >= 0) {
          this.drag = { kind: 'scale', pivot: this.corners(bounds)[(corner + 2) % 4], last: point, moved: false };
          return;
        }
        const hit = this.hit(point);
        if (!hit) {
          if (!native.shiftKey) this.select([]);
          this.drag = { kind: 'marquee', from: point };
          return;
        }
        const item = this.topLevel(hit.item);
        if (native.shiftKey) {
          this.select(this.selection.includes(item) ? this.selection.filter((i) => i !== item) : [...this.selection, item]);
        } else if (!this.selection.includes(item)) {
          this.select([item]);
        }
        this.drag = { kind: 'move', moved: false };
        return;
      }

      if (this.tool === 'node') {
        const active = this.selection[0];
        const own = active ? active.hitTest(point, { segments: true, handles: true, tolerance: this.tolerance() }) : null;
        const hit = own ?? this.hit(point);
        if (!hit) return this.select([]);
        const path = hit.item as paper.Path;
        if (!this.selection.includes(path)) this.selection = [path];
        if (hit.type === 'segment') {
          this.activeSegment = hit.segment;
          if (native.altKey) {
            // Alt-click switches a point between corner and smooth.
            if (hit.segment.hasHandles()) hit.segment.clearHandles();
            else hit.segment.smooth();
            this.showSelection();
            return this.commit();
          }
          this.drag = { kind: 'segment', segment: hit.segment, moved: false };
        } else if (hit.type === 'handle-in' || hit.type === 'handle-out') {
          this.activeSegment = hit.segment;
          this.drag = { kind: hit.type, segment: hit.segment, moved: false };
        } else if (hit.type === 'stroke' && native.detail === 2 && hit.location) {
          // Double-click on the outline adds a point there.
          this.activeSegment = path.divideAt(hit.location) as unknown as paper.Segment;
          this.showSelection();
          return this.commit();
        } else {
          this.activeSegment = null;
        }
        this.showSelection();
        this.emit();
        return;
      }

      if (this.tool === 'pen') {
        const first = this.drawing?.firstSegment.point;
        if (this.drawing && this.drawing.segments.length > 1 && first!.getDistance(point) < this.tolerance() * 1.5) {
          return this.finishPen(true);
        }
        if (native.detail === 2 && this.drawing) return this.finishPen(false);
        const target = this.constrain(this.snap(point, this.drawing), this.drawing?.lastSegment.point, native.shiftKey);
        if (!this.drawing) {
          this.drawing = new Path({ strokeColor: INK, strokeWidth: 2, strokeJoin: 'round', parent: this.layers.garment });
        }
        this.drawing.add(target);
        this.drawing.selected = true;
        this.drag = { kind: 'pen-handle' };
        return;
      }

      if (this.tool === 'line' || this.tool === 'rect' || this.tool === 'ellipse') {
        this.drag = { kind: 'shape', from: this.tool === 'line' || this.gridLayer.visible ? this.snap(point) : point, item: null };
        return;
      }

      if (this.tool === 'note') this.drag = { kind: 'note', from: point };
    };

    tool.onMouseMove = (event: paper.ToolEvent) => {
      // Rubber band from the last pen point to the pointer.
      if (this.tool !== 'pen' || !this.drawing || this.drag) return;
      this.ui.removeChildren();
      new Path.Line({
        from: this.drawing.lastSegment.point,
        to: this.constrain(this.snap(event.point, this.drawing), this.drawing.lastSegment.point, modifiers(event).shiftKey),
        strokeColor: ACCENT,
        strokeWidth: 1 / this.scope.view.zoom,
        parent: this.ui,
      });
    };

    tool.onMouseDrag = (event: paper.ToolEvent) => {
      const drag = this.drag;
      if (!drag) return;
      const native = modifiers(event);
      const point = event.point;

      switch (drag.kind) {
        case 'pan': {
          const view = this.scope.view;
          view.center = view.center.subtract(
            new Point(native.clientX - drag.lastX, native.clientY - drag.lastY).divide(view.zoom),
          );
          drag.lastX = native.clientX;
          drag.lastY = native.clientY;
          break;
        }
        case 'guide': {
          const raw = point[drag.axis];
          this.guides[drag.axis][drag.index] = this.gridLayer.visible ? Math.round(raw / GRID_STEP) * GRID_STEP : Math.round(raw);
          this.drawGuides();
          break;
        }
        case 'move':
          for (const item of this.selection) item.translate(event.delta);
          drag.moved = true;
          this.showSelection();
          break;
        case 'scale': {
          const before = drag.last.subtract(drag.pivot);
          const after = point.subtract(drag.pivot);
          if (Math.abs(before.x) < 1 || Math.abs(before.y) < 1 || Math.abs(after.x) < 1 || Math.abs(after.y) < 1) break;
          let sx = after.x / before.x;
          let sy = after.y / before.y;
          if (native.shiftKey) sx = sy = Math.max(sx, sy);
          for (const item of this.selection) item.scale(sx, sy, drag.pivot);
          drag.last = point;
          drag.moved = true;
          this.showSelection();
          break;
        }
        case 'rotate': {
          let angle = point.subtract(drag.center).angle - drag.start;
          // Shift turns in steps of 15°.
          if (native.shiftKey) angle = Math.round(angle / 15) * 15;
          for (const item of this.selection) item.rotate(angle - drag.applied, drag.center);
          drag.applied = angle;
          drag.moved = true;
          this.showSelection();
          break;
        }
        case 'marquee':
          this.ui.removeChildren();
          new Path.Rectangle({
            rectangle: new Rectangle(drag.from, point),
            strokeColor: ACCENT,
            strokeWidth: 1 / this.scope.view.zoom,
            dashArray: [4 / this.scope.view.zoom, 4 / this.scope.view.zoom],
            parent: this.ui,
          });
          break;
        case 'segment':
          drag.segment.point = this.snap(drag.segment.point.add(event.delta), drag.segment.path);
          drag.moved = true;
          break;
        case 'handle-in':
        case 'handle-out': {
          const key = drag.kind === 'handle-in' ? 'handleIn' : 'handleOut';
          const other = drag.kind === 'handle-in' ? 'handleOut' : 'handleIn';
          drag.segment[key] = drag.segment[key].add(event.delta);
          // Shift keeps the curve smooth by moving the opposite handle too.
          if (native.shiftKey) drag.segment[other] = drag.segment[key].multiply(-1);
          drag.moved = true;
          break;
        }
        case 'pen-handle': {
          const segment = this.drawing!.lastSegment;
          segment.handleOut = point.subtract(segment.point);
          segment.handleIn = segment.handleOut.multiply(-1);
          break;
        }
        case 'shape': {
          drag.item?.remove();
          const style = { strokeColor: INK, strokeWidth: 2, strokeJoin: 'round', parent: this.layers.garment };
          if (this.tool === 'line') {
            drag.item = new Path.Line({ from: drag.from, to: this.constrain(this.snap(point), drag.from, native.shiftKey), ...style });
          } else {
            const size = (this.gridLayer.visible ? this.snap(point) : point).subtract(drag.from);
            if (native.shiftKey) {
              const side = Math.max(Math.abs(size.x), Math.abs(size.y));
              size.x = Math.sign(size.x) * side;
              size.y = Math.sign(size.y) * side;
            }
            const rectangle = new Rectangle(drag.from, drag.from.add(size));
            const Shape = this.tool === 'rect' ? Path.Rectangle : Path.Ellipse;
            drag.item = new Shape({ rectangle, fillColor: PAPER, ...style });
          }
          break;
        }
        case 'note':
          this.ui.removeChildren();
          new Path.Line({ from: drag.from, to: point, strokeColor: ACCENT, strokeWidth: 1 / this.scope.view.zoom, parent: this.ui });
          break;
      }
    };

    tool.onMouseUp = (event: paper.ToolEvent) => {
      const drag = this.drag;
      this.drag = null;
      if (!drag) return;
      const point = event.point;

      switch (drag.kind) {
        case 'guide': {
          // A guide dropped outside the artboard is removed.
          const position = this.guides[drag.axis][drag.index];
          const limit = drag.axis === 'x' ? ARTBOARD.width : ARTBOARD.height;
          if (position < 0 || position > limit) this.guides[drag.axis].splice(drag.index, 1);
          this.drawGuides();
          this.commit();
          break;
        }
        case 'move':
        case 'scale':
        case 'rotate':
          if (drag.moved) this.commit();
          break;
        case 'marquee': {
          this.ui.removeChildren();
          const area = new Rectangle(drag.from, point);
          if (area.width < 2 && area.height < 2) break;
          const inside = LAYERS.filter((id) => this.layers[id].visible).flatMap((id) =>
            this.layers[id].children.filter((child) => child.bounds.intersects(area)),
          );
          this.select(modifiers(event).shiftKey ? [...new Set([...this.selection, ...inside])] : inside);
          break;
        }
        case 'segment':
        case 'handle-in':
        case 'handle-out':
          if (drag.moved) this.commit();
          break;
        case 'shape':
          if (drag.item && drag.item.bounds.width + drag.item.bounds.height > 3) {
            const item = drag.item;
            this.tool = 'select';
            this.canvas.style.cursor = 'default';
            this.select([item]);
            this.commit();
          } else {
            drag.item?.remove();
          }
          break;
        case 'note': {
          this.ui.removeChildren();
          const note = new Group({ parent: this.layers.notes, data: { note: true } });
          if (drag.from.getDistance(point) > 8) {
            // The arrow points at where the drag started; the text sits where it ended.
            const direction = drag.from.subtract(point).normalize(9);
            const origin = new Point(0, 0);
            new Path.Line({ from: point, to: drag.from, strokeColor: INK, strokeWidth: 1, parent: note });
            new Path({
              segments: [drag.from.subtract(direction.rotate(25, origin)), drag.from, drag.from.subtract(direction.rotate(-25, origin))],
              strokeColor: INK,
              strokeWidth: 1,
              parent: note,
            });
          }
          const toLeft = point.x < drag.from.x;
          new PointText({
            point: point.add(new Point(toLeft ? -6 : 6, 4)),
            content: this.noteText,
            justification: toLeft ? 'right' : 'left',
            fillColor: new Color(INK),
            fontFamily: 'Inter, Arial, sans-serif',
            fontSize: 13,
            parent: note,
          });
          this.tool = 'select';
          this.canvas.style.cursor = 'default';
          this.select([note]);
          this.commit();
          break;
        }
      }
    };

    tool.activate();
    this.cleanup.push(() => tool.remove());
  }

  /** Freehand drawing reads native pointer events: they carry the pen pressure, which Paper.js does not expose. */
  private bindPointer(): void {
    const canvas = this.canvas;
    const toProject = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      return this.scope.view.viewToProject(new this.scope.Point(event.clientX - rect.left, event.clientY - rect.top));
    };
    const outline = () => {
      const stroke = this.stroke!;
      const points = getStroke(stroke.points, {
        size: 5,
        thinning: 0.65,
        smoothing: 0.5,
        streamline: 0.4,
        simulatePressure: !stroke.pen,
      });
      return new this.scope.Path({
        segments: points,
        closed: true,
        fillColor: INK,
        data: { stroke: true },
        parent: this.layers.sketch,
      });
    };

    const down = (event: PointerEvent) => {
      if (this.tool !== 'freehand' || event.button !== 0 || this.spaceDown) return;
      this.scope.activate();
      canvas.setPointerCapture(event.pointerId);
      const p = toProject(event);
      this.stroke = { points: [[p.x, p.y, event.pressure || 0.5]], pen: event.pointerType === 'pen', preview: null };
    };
    const move = (event: PointerEvent) => {
      if (!this.stroke) return;
      const events = event.getCoalescedEvents?.() ?? [];
      for (const e of events.length > 0 ? events : [event]) {
        const p = toProject(e);
        this.stroke.points.push([p.x, p.y, e.pressure || 0.5]);
      }
      this.stroke.preview?.remove();
      this.stroke.preview = outline();
    };
    const up = () => {
      if (!this.stroke) return;
      this.stroke.preview?.remove();
      if (this.stroke.points.length > 1) outline();
      this.stroke = null;
      this.commit();
    };
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const view = this.scope.view;
      if (event.ctrlKey || event.metaKey) {
        const rect = canvas.getBoundingClientRect();
        const around = view.viewToProject(new this.scope.Point(event.clientX - rect.left, event.clientY - rect.top));
        this.zoomBy(Math.exp(-event.deltaY * 0.01), around);
      } else {
        view.center = view.center.add(new this.scope.Point(event.deltaX, event.deltaY).divide(view.zoom));
      }
    };

    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', wheel, { passive: false });
    this.cleanup.push(() => {
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
      canvas.removeEventListener('wheel', wheel);
    });
  }

  private bindKeyboard(): void {
    const shortcuts: Record<string, ToolId> = { v: 'select', a: 'node', p: 'pen', l: 'line', r: 'rect', e: 'ellipse', b: 'freehand', n: 'note' };

    const down = (event: KeyboardEvent) => {
      if ((event.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) return;
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      const command = event.ctrlKey || event.metaKey;

      if (key === ' ') {
        this.spaceDown = true;
        event.preventDefault();
      } else if (command && key === 'z') {
        event.preventDefault();
        if (event.shiftKey) this.redo();
        else this.undo();
      } else if (command && key === 'y') {
        event.preventDefault();
        this.redo();
      } else if (command && key === 'd') {
        event.preventDefault();
        this.duplicate();
      } else if (command || event.altKey) {
        return;
      } else if (key === 'Enter' || key === 'Escape') {
        if (this.drawing) this.finishPen(false);
        else if (key === 'Escape') this.select([]);
      } else if (key === 'Delete' || key === 'Backspace') {
        event.preventDefault();
        if (this.selection.length > 0) this.deleteSelection();
      } else if (key.startsWith('Arrow') && this.selection.length > 0 && this.tool === 'select') {
        event.preventDefault();
        const step = event.shiftKey ? 10 : 1;
        const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[key]!;
        for (const item of this.selection) item.translate(new this.scope.Point(delta[0], delta[1]));
        this.showSelection();
        this.commit();
      } else if (shortcuts[key]) {
        this.setTool(shortcuts[key]);
      }
    };
    const up = (event: KeyboardEvent) => {
      if (event.key === ' ') this.spaceDown = false;
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    this.cleanup.push(() => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    });
  }
}
