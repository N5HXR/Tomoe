<script lang="ts">
  import { onMount, tick } from 'svelte';
  import {
    duplicateSelectedNotes,
    moveSelectedNotes,
  } from '../editing/note-selection';
  import {
    INITIAL_VISIBLE_BARS,
    createNote,
    replaceNote,
    resizeNoteLeft,
    resizeNoteRight,
    setNoteEnd,
    visibleBarCount,
    type Note,
  } from '../model/note';
  import { findNoteCollision, notesOverlap, type Part } from '../model/part';
  import { harmonyFitForBar } from '../music/harmony';

  export let notes: Note[];
  export let timelineNotes: Note[];
  export let backgroundParts: Part[];
  export let activeColor: string;
  export let selectedIds: string[];
  export let newNoteVelocity: number;
  export let barTickSize: number;
  export let beatTickSize: number;
  export let gridTickSize: number;
  export let duplicateRequest = 0;
  export let lastPlacedTick: number | null = null;
  export let playbackStartBar = 0;
  export let isPlaying = false;
  export let playheadTick = 0;
  export let disabled = false;
  export let onNotesChange: (notes: Note[]) => void;
  export let onCommit: (before: Note[], after: Note[]) => void;
  export let onSelect: (ids: string[]) => void;
  export let onAudition: (pitch: number) => void;
  export let onDuplicateModeChange: (active: boolean) => void;
  export let onHarmonyModeChange: (active: boolean, barIndex: number) => void;
  export let onPlaybackStartChange: (barIndex: number) => void;

  const MIN_PITCH = 21; // A0
  const MAX_PITCH = 108; // C8
  const MIN_ROW_HEIGHT = 24;
  const CELL_WIDTH = 18;
  const KEY_WIDTH = 84;
  const RULER_HEIGHT = 38;
  const PITCH_ROWS = MAX_PITCH - MIN_PITCH + 1;
  const EDGE_HIT_INSET = 7;
  const EDGE_HIT_OUTSET = 8;
  const CREATE_DRAG_THRESHOLD = 4;

  type DragMode = 'move' | 'resize-left' | 'resize-right';
  interface DragState {
    mode: DragMode;
    pointerId: number;
    startX: number;
    startY: number;
    original: Note;
    selectedIds: string[];
    beforeNotes: Note[];
    previewNotes: Note[];
    lastAuditionedPitch: number;
  }

  interface SelectionDragState {
    pointerId: number;
    startX: number;
    startY: number;
    currentX: number;
    currentY: number;
    baseSelectedIds: string[];
  }

  interface CreationDragState {
    pointerId: number;
    startX: number;
    defaultNote: Note;
    beforeNotes: Note[];
    previewNotes: Note[];
    hasDragged: boolean;
  }

  interface KeyPagePanState {
    pointerId: number;
    clientY: number;
  }

  interface DuplicateState {
    beforeNotes: Note[];
    sourceIds: string[];
    duplicateIds: string[];
    initialNotes: Note[];
    previewNotes: Note[];
    anchorX: number;
    anchorY: number;
    validPlacement: boolean;
  }

  let canvas: HTMLCanvasElement;
  let keyCanvas: HTMLCanvasElement;
  let rulerCanvas: HTMLCanvasElement;
  let scroller: HTMLDivElement;
  let drag: DragState | null = null;
  let selectionDrag: SelectionDragState | null = null;
  let creationDrag: CreationDragState | null = null;
  let keyPagePan: KeyPagePanState | null = null;
  let duplicateState: DuplicateState | null = null;
  let handledDuplicateRequest = 0;
  let lastPointerX: number | null = null;
  let lastPointerY: number | null = null;
  let pointerOverTimeline = false;
  let harmonyActive = false;
  let harmonyBarIndex = 0;
  let rowHeight = MIN_ROW_HEIGHT;
  let height = PITCH_ROWS * rowHeight;
  let wasPlaying = false;
  let timelineBars = INITIAL_VISIBLE_BARS;
  let gridColumns = timelineBars * (barTickSize / gridTickSize);
  let timelineWidth = gridColumns * CELL_WIDTH;
  let width = KEY_WIDTH + timelineWidth;

  $: timelineBars = visibleBarCount(timelineNotes, isPlaying ? playheadTick : 0, barTickSize);
  $: gridColumns = timelineBars * (barTickSize / gridTickSize);
  $: timelineWidth = gridColumns * CELL_WIDTH;
  $: width = KEY_WIDTH + timelineWidth;
  $: height = PITCH_ROWS * rowHeight;
  $: if (duplicateRequest !== handledDuplicateRequest) {
    handledDuplicateRequest = duplicateRequest;
    if (duplicateRequest > 0) beginDuplicate();
  }

  const pitchNames = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
  const blackPitchClasses = new Set([1, 3, 6, 8, 10]);

  const pitchName = (pitch: number) =>
    `${pitchNames[pitch % 12]}${Math.floor(pitch / 12) - 1}`;

  const isBlackPitch = (pitch: number) => blackPitchClasses.has(pitch % 12);

  const harmonyStops = [
    { score: 0, color: [151, 75, 65] },
    { score: 40, color: [174, 112, 65] },
    { score: 60, color: [154, 137, 67] },
    { score: 80, color: [99, 139, 91] },
    { score: 100, color: [70, 132, 88] },
  ] as const;

  function harmonyColor(score: number) {
    const upperIndex = harmonyStops.findIndex((stop) => score <= stop.score);
    const upper = harmonyStops[Math.max(1, upperIndex)];
    const lower = harmonyStops[Math.max(0, upperIndex - 1)];
    const span = upper.score - lower.score;
    const amount = span === 0 ? 0 : (score - lower.score) / span;
    const color = lower.color.map((channel, index) =>
      Math.round(channel + (upper.color[index] - channel) * amount),
    );
    return `rgb(${color.join(', ')})`;
  }

  const noteRect = (note: Note) => ({
    x: (note.start / gridTickSize) * CELL_WIDTH,
    y: (MAX_PITCH - note.pitch) * rowHeight + 2,
    width: (note.duration / gridTickSize) * CELL_WIDTH - 2,
    height: rowHeight - 4,
  });

  function draw() {
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;

    context.clearRect(0, 0, timelineWidth, height);
    context.fillStyle = '#1b201c';
    context.fillRect(0, 0, timelineWidth, height);

    const harmonyFit = harmonyActive
      ? harmonyFitForBar(timelineNotes, harmonyBarIndex, barTickSize)
      : null;
    const harmonyX = harmonyBarIndex * (barTickSize / gridTickSize) * CELL_WIDTH;
    const harmonyWidth = (barTickSize / gridTickSize) * CELL_WIDTH;

    for (let pitch = MAX_PITCH; pitch >= MIN_PITCH; pitch -= 1) {
      const row = MAX_PITCH - pitch;
      const y = row * rowHeight;

      context.fillStyle = isBlackPitch(pitch) ? '#1c211d' : '#232823';
      context.fillRect(0, y, timelineWidth, rowHeight);

      if (harmonyFit) {
        context.save();
        context.globalAlpha = 0.52;
        context.fillStyle = harmonyColor(harmonyFit[pitch % 12]);
        context.fillRect(harmonyX, y, harmonyWidth, rowHeight);
        context.restore();
      }

      context.strokeStyle = '#303630';
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(0, y + rowHeight - 0.5);
      context.lineTo(timelineWidth, y + rowHeight - 0.5);
      context.stroke();
    }

    for (let column = 0; column <= gridColumns; column += 1) {
      const x = column * CELL_WIDTH + 0.5;
      const tick = column * gridTickSize;
      const isBar = tick % barTickSize === 0;
      const isBeat = tick % beatTickSize === 0;
      context.strokeStyle = isBar ? '#6c6657' : isBeat ? '#454b43' : '#30352f';
      context.lineWidth = isBar ? 1.5 : 1;
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x, height);
      context.stroke();
    }

    if (playbackStartBar > 0) {
      const cueX = playbackStartBar * (barTickSize / gridTickSize) * CELL_WIDTH + 0.5;
      context.save();
      context.strokeStyle = 'rgba(224, 176, 105, 0.78)';
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(cueX, 0);
      context.lineTo(cueX, height);
      context.stroke();
      context.restore();
    }

    if (harmonyFit) {
      context.save();
      context.strokeStyle = '#e2c896';
      context.lineWidth = 2;
      context.strokeRect(harmonyX + 1, 1, harmonyWidth - 2, height - 2);
      context.restore();
    }

    const offsets = [
      { x: -4, y: -2 },
      { x: 4, y: 2 },
      { x: -3, y: 1 },
      { x: 3, y: -1 },
      { x: -2, y: 2 },
      { x: 2, y: -2 },
      { x: -1, y: 1 },
      { x: 1, y: -1 },
    ];
    backgroundParts.forEach((part, partIndex) => {
      const offset = offsets[partIndex % offsets.length];
      for (const note of part.notes) {
        if (note.pitch < MIN_PITCH || note.pitch > MAX_PITCH) continue;
        const rect = noteRect(note);
        context.globalAlpha = 0.58;
        context.fillStyle = part.color;
        context.beginPath();
        context.roundRect(
          rect.x + offset.x,
          rect.y + offset.y,
          Math.max(3, rect.width),
          rect.height,
          4,
        );
        context.fill();
      }
    });
    context.globalAlpha = 1;

    for (const note of notes) {
      if (note.pitch < MIN_PITCH || note.pitch > MAX_PITCH) continue;
      const rect = noteRect(note);
      const selected = selectedIds.includes(note.id);
      const duplicatePreview = duplicateState?.duplicateIds.includes(note.id) ?? false;

      context.globalAlpha = duplicatePreview ? 0.72 : 1;
      context.fillStyle = activeColor;
      context.beginPath();
      context.roundRect(rect.x, rect.y, Math.max(3, rect.width), rect.height, 5);
      context.fill();
      context.globalAlpha = 1;

      if (selected) {
        context.strokeStyle = duplicatePreview && !duplicateState?.validPlacement
          ? '#e28f7c'
          : '#f4d7a6';
        context.lineWidth = 2;
        context.setLineDash(duplicatePreview ? [5, 3] : []);
        context.stroke();
        context.setLineDash([]);

        if (selectedIds.length === 1 && !duplicatePreview) {
          context.fillStyle = '#6f4e31';
          context.fillRect(rect.x + 4, rect.y + 5, 2, rect.height - 10);
          context.fillRect(rect.x + rect.width - 6, rect.y + 5, 2, rect.height - 10);
        }
      }

      const overlapColors = backgroundParts
        .filter((part) => part.notes.some((other) => notesOverlap(note, other)))
        .map((part) => part.color);
      overlapColors.forEach((color, index) => {
        context.fillStyle = color;
        context.fillRect(rect.x + 5 + index * 5, rect.y + 2, 3, 4);
      });

      const velocityLabel = String(note.velocity);
      context.save();
      context.beginPath();
      context.rect(rect.x + 2, rect.y, Math.max(0, rect.width - 4), rect.height);
      context.clip();
      context.font = '700 10px system-ui, sans-serif';
      context.textBaseline = 'middle';
      context.fillStyle = '#172019';
      context.textAlign = 'right';
      context.fillText(
        velocityLabel,
        rect.x + rect.width - 5,
        rect.y + rect.height / 2,
      );
      const velocityWidth = context.measureText(velocityLabel).width;
      if (rect.width >= velocityWidth + 33) {
        context.textAlign = 'left';
        context.fillStyle = 'rgba(23, 32, 25, 0.78)';
        context.fillText(
          pitchName(note.pitch),
          rect.x + 7,
          rect.y + rect.height / 2,
          Math.max(0, rect.width - velocityWidth - 17),
        );
      }
      context.restore();
    }

    if (isPlaying) drawPlayhead(context, height);
    if (selectionDrag) drawSelectionBox(context, selectionDrag);
  }

  function drawKeys() {
    if (!keyCanvas) return;
    const context = keyCanvas.getContext('2d');
    if (!context) return;

    context.clearRect(0, 0, KEY_WIDTH, height);
    for (let pitch = MAX_PITCH; pitch >= MIN_PITCH; pitch -= 1) {
      const row = MAX_PITCH - pitch;
      const y = row * rowHeight;
      const black = isBlackPitch(pitch);
      context.fillStyle = black ? '#242723' : '#e5dfd2';
      context.fillRect(0, y, KEY_WIDTH, rowHeight);
      context.strokeStyle = black ? '#111411' : '#8f8d85';
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(0, y + rowHeight - 0.5);
      context.lineTo(KEY_WIDTH, y + rowHeight - 0.5);
      context.stroke();

      context.fillStyle = black ? '#f0ece2' : '#292c29';
      context.font = `${black ? 650 : 700} 11px system-ui, sans-serif`;
      context.textAlign = 'right';
      context.textBaseline = 'middle';
      context.fillText(pitchName(pitch), KEY_WIDTH - 11, y + rowHeight / 2);
    }

    context.strokeStyle = '#6a665d';
    context.beginPath();
    context.moveTo(KEY_WIDTH - 0.5, 0);
    context.lineTo(KEY_WIDTH - 0.5, height);
    context.stroke();
  }

  function selectionBounds(selection: SelectionDragState) {
    const x = Math.min(selection.startX, selection.currentX);
    const y = Math.min(selection.startY, selection.currentY);
    return {
      x,
      y,
      width: Math.abs(selection.currentX - selection.startX),
      height: Math.abs(selection.currentY - selection.startY),
    };
  }

  function drawSelectionBox(
    context: CanvasRenderingContext2D,
    selection: SelectionDragState,
  ) {
    const bounds = selectionBounds(selection);
    context.save();
    context.fillStyle = 'rgba(214, 161, 95, 0.12)';
    context.strokeStyle = '#e0bd8d';
    context.lineWidth = 1.5;
    context.setLineDash([6, 4]);
    context.fillRect(bounds.x, bounds.y, bounds.width, bounds.height);
    context.strokeRect(bounds.x + 0.5, bounds.y + 0.5, bounds.width, bounds.height);
    context.restore();
  }

  function drawPlayhead(
    context: CanvasRenderingContext2D,
    height: number,
    offset = 0,
  ) {
    const x = offset + (playheadTick / gridTickSize) * CELL_WIDTH + 0.5;
    context.strokeStyle = '#f0bd73';
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(x, 0);
    context.lineTo(x, height);
    context.stroke();
  }

  function drawRuler() {
    if (!rulerCanvas) return;
    const context = rulerCanvas.getContext('2d');
    if (!context) return;

    context.fillStyle = '#202620';
    context.fillRect(0, 0, width, RULER_HEIGHT);
    context.fillStyle = '#171b18';
    context.fillRect(0, 0, KEY_WIDTH, RULER_HEIGHT);

    for (let bar = 0; bar <= timelineBars; bar += 1) {
      const x = KEY_WIDTH + bar * (barTickSize / gridTickSize) * CELL_WIDTH + 0.5;
      context.strokeStyle = '#6c6657';
      context.lineWidth = 1.5;
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x, RULER_HEIGHT);
      context.stroke();

      if (bar < timelineBars) {
        context.fillStyle = '#c0b9a8';
        context.font = '700 11px system-ui, sans-serif';
        context.textAlign = 'left';
        context.textBaseline = 'middle';
        context.fillText(String(bar + 1), x + 9, RULER_HEIGHT / 2);
      }
    }

    if (playbackStartBar > 0) {
      const cueX = KEY_WIDTH + playbackStartBar * (barTickSize / gridTickSize) * CELL_WIDTH;
      context.save();
      context.fillStyle = '#e0b069';
      context.beginPath();
      context.moveTo(cueX - 7, 1);
      context.lineTo(cueX + 7, 1);
      context.lineTo(cueX, 11);
      context.closePath();
      context.fill();
      context.restore();
    }

    if (isPlaying) drawPlayhead(context, RULER_HEIGHT, KEY_WIDTH);
  }

  async function redrawAfterResize() {
    await tick();
    draw();
    drawKeys();
    drawRuler();
  }

  $: {
    notes;
    timelineNotes;
    backgroundParts;
    activeColor;
    selectedIds;
    isPlaying;
    playheadTick;
    harmonyActive;
    harmonyBarIndex;
    lastPlacedTick;
    playbackStartBar;
    width;
    height;
    void redrawAfterResize();
    if (scroller) {
      if (isPlaying) {
        const playheadX = KEY_WIDTH + (playheadTick / gridTickSize) * CELL_WIDTH;
        const rightEdge = scroller.scrollLeft + scroller.clientWidth - 120;
        if (playheadX > rightEdge) {
          scroller.scrollLeft = Math.min(
            width - scroller.clientWidth,
            playheadX - scroller.clientWidth + 120,
          );
        } else if (playheadX < scroller.scrollLeft + KEY_WIDTH) {
          scroller.scrollLeft = Math.max(0, playheadX - KEY_WIDTH - 24);
        }
      } else if (wasPlaying) {
        const cueX = KEY_WIDTH + playbackStartBar * (barTickSize / gridTickSize) * CELL_WIDTH;
        scroller.scrollLeft = Math.max(0, cueX - KEY_WIDTH - 24);
      }
      wasPlaying = isPlaying;
    }
  }

  function hitTest(x: number, y: number): { note: Note; mode: DragMode } | null {
    let nearestEdge: {
      note: Note;
      mode: 'resize-left' | 'resize-right';
      distance: number;
      selected: boolean;
    } | null = null;

    // Check handles first. Their invisible hit area extends into the blank
    // space beside a note so a slightly imprecise resize does not create a
    // new note. Prefer the selected note if nearby handles overlap.
    for (let index = notes.length - 1; index >= 0; index -= 1) {
      const note = notes[index];
      if (note.pitch < MIN_PITCH || note.pitch > MAX_PITCH) continue;
      const rect = noteRect(note);
      if (y < rect.y || y > rect.y + rect.height) continue;

      const inset = Math.min(EDGE_HIT_INSET, rect.width / 3);
      const edges = [
        {
          mode: 'resize-left' as const,
          edge: rect.x,
          inside: x <= rect.x + inset,
          outside: x >= rect.x - EDGE_HIT_OUTSET,
        },
        {
          mode: 'resize-right' as const,
          edge: rect.x + rect.width,
          inside: x >= rect.x + rect.width - inset,
          outside: x <= rect.x + rect.width + EDGE_HIT_OUTSET,
        },
      ];

      for (const edge of edges) {
        if (!edge.inside || !edge.outside) continue;
        const candidate = {
          note,
          mode: edge.mode,
          distance: Math.abs(x - edge.edge),
          selected: selectedIds.includes(note.id),
        };
        if (
          !nearestEdge ||
          (candidate.selected && !nearestEdge.selected) ||
          (candidate.selected === nearestEdge.selected &&
            candidate.distance < nearestEdge.distance)
        ) {
          nearestEdge = candidate;
        }
      }
    }

    if (nearestEdge) {
      return { note: nearestEdge.note, mode: nearestEdge.mode };
    }

    for (let index = notes.length - 1; index >= 0; index -= 1) {
      const note = notes[index];
      if (note.pitch < MIN_PITCH || note.pitch > MAX_PITCH) continue;
      const rect = noteRect(note);
      if (
        x >= rect.x &&
        x <= rect.x + rect.width &&
        y >= rect.y &&
        y <= rect.y + rect.height
      ) return { note, mode: 'move' };
    }
    return null;
  }

  function pointerToPitch(y: number) {
    return Math.min(
      MAX_PITCH,
      Math.max(MIN_PITCH, MAX_PITCH - Math.floor(y / rowHeight)),
    );
  }

  function fallbackHarmonyBar() {
    return lastPlacedTick === null ? 0 : Math.max(0, Math.floor(lastPlacedTick / barTickSize));
  }

  function pointerHarmonyBar(x: number) {
    const barWidth = (barTickSize / gridTickSize) * CELL_WIDTH;
    return Math.max(0, Math.min(timelineBars - 1, Math.floor(x / barWidth)));
  }

  function setHarmonyBar(barIndex: number) {
    if (harmonyBarIndex === barIndex) return;
    harmonyBarIndex = barIndex;
    onHarmonyModeChange(harmonyActive, harmonyBarIndex);
  }

  function setHarmonyActive(active: boolean) {
    if (harmonyActive === active) return;
    harmonyActive = active;
    if (active) {
      harmonyBarIndex = pointerOverTimeline && lastPointerX !== null
        ? pointerHarmonyBar(lastPointerX)
        : fallbackHarmonyBar();
    }
    onHarmonyModeChange(harmonyActive, harmonyBarIndex);
  }

  function handleHarmonyKeydown(event: KeyboardEvent) {
    const target = event.target;
    if (
      target instanceof HTMLElement &&
      (target.isContentEditable || Boolean(target.closest('input, textarea, select')))
    ) return;
    if (
      event.repeat || event.ctrlKey || event.metaKey || event.altKey ||
      event.key.toLowerCase() !== 'h' || isPlaying || disabled || duplicateState
    ) return;
    event.preventDefault();
    setHarmonyActive(true);
  }

  function handleHarmonyKeyup(event: KeyboardEvent) {
    if (event.key.toLowerCase() !== 'h') return;
    setHarmonyActive(false);
  }

  function handlePointerEnter(event: PointerEvent) {
    pointerOverTimeline = true;
    lastPointerX = event.offsetX;
    lastPointerY = event.offsetY;
    if (harmonyActive) setHarmonyBar(pointerHarmonyBar(event.offsetX));
  }

  function handlePointerLeave() {
    pointerOverTimeline = false;
    if (harmonyActive) setHarmonyBar(fallbackHarmonyBar());
  }

  function handleRulerPointerDown(event: PointerEvent) {
    if (
      event.button !== 0 || disabled || isPlaying || duplicateState ||
      event.offsetX < KEY_WIDTH
    ) return;
    const barWidth = (barTickSize / gridTickSize) * CELL_WIDTH;
    onPlaybackStartChange(
      Math.max(0, Math.min(timelineBars - 1, Math.floor((event.offsetX - KEY_WIDTH) / barWidth))),
    );
  }

  function beginKeyPagePan(event: PointerEvent) {
    if (event.pointerType !== 'touch' || !event.isPrimary) return;
    event.preventDefault();
    keyPagePan = {
      pointerId: event.pointerId,
      clientY: event.clientY,
    };
    keyCanvas.setPointerCapture(event.pointerId);
  }

  function updateKeyPagePan(event: PointerEvent) {
    if (!keyPagePan || keyPagePan.pointerId !== event.pointerId) return;
    event.preventDefault();
    const verticalDelta = keyPagePan.clientY - event.clientY;
    keyPagePan.clientY = event.clientY;
    window.scrollBy(0, verticalDelta);
  }

  function finishKeyPagePan(event: PointerEvent) {
    if (!keyPagePan || keyPagePan.pointerId !== event.pointerId) return;
    if (keyCanvas.hasPointerCapture(event.pointerId)) {
      keyCanvas.releasePointerCapture(event.pointerId);
    }
    keyPagePan = null;
  }

  function selectedByMarquee(selection: SelectionDragState) {
    const bounds = selectionBounds(selection);
    const marqueeIds = notes
      .filter((note) => {
        if (note.pitch < MIN_PITCH || note.pitch > MAX_PITCH) return false;
        const rect = noteRect(note);
        return (
          rect.x <= bounds.x + bounds.width &&
          rect.x + rect.width >= bounds.x &&
          rect.y <= bounds.y + bounds.height &&
          rect.y + rect.height >= bounds.y
        );
      })
      .map((note) => note.id);
    return [...new Set([...selection.baseSelectedIds, ...marqueeIds])];
  }

  function beginDuplicate() {
    if (duplicateState || selectedIds.length === 0) return;
    const source = notes.find((note) => selectedIds.includes(note.id));
    if (!source) return;

    const { duplicates, duplicateIds } = duplicateSelectedNotes(
      notes,
      selectedIds,
      () => crypto.randomUUID(),
    );
    if (duplicates.length === 0) return;

    const sourceRect = noteRect(source);
    const initialNotes = [...notes, ...duplicates];
    duplicateState = {
      beforeNotes: notes,
      sourceIds: [...selectedIds],
      duplicateIds,
      initialNotes,
      previewNotes: initialNotes,
      anchorX: lastPointerX ?? sourceRect.x + sourceRect.width / 2,
      anchorY: lastPointerY ?? sourceRect.y + sourceRect.height / 2,
      validPlacement: false,
    };
    onSelect(duplicateIds);
    onNotesChange(initialNotes);
    onDuplicateModeChange(true);
    canvas?.focus();
  }

  function cancelDuplicate() {
    if (!duplicateState) return;
    const state = duplicateState;
    duplicateState = null;
    onNotesChange(state.beforeNotes);
    onSelect(state.sourceIds);
    onDuplicateModeChange(false);
    canvas.style.cursor = 'default';
  }

  function placeDuplicate() {
    if (!duplicateState?.validPlacement) return;
    const state = duplicateState;
    duplicateState = null;
    onCommit(state.beforeNotes, state.previewNotes);
    onSelect(state.duplicateIds);
    onDuplicateModeChange(false);
    canvas.style.cursor = 'default';
  }

  function handleDuplicateKeydown(event: KeyboardEvent) {
    if (!duplicateState || event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    cancelDuplicate();
  }

  function handleContextMenu(event: MouseEvent) {
    if (!duplicateState) return;
    event.preventDefault();
  }

  function handlePointerDown(event: PointerEvent) {
    if (disabled) return;
    if (duplicateState) {
      event.preventDefault();
      if (event.button === 2) cancelDuplicate();
      else if (event.button === 0) placeDuplicate();
      return;
    }
    if (event.button !== 0) return;
    canvas.focus();

    if (event.shiftKey) {
      selectionDrag = {
        pointerId: event.pointerId,
        startX: event.offsetX,
        startY: event.offsetY,
        currentX: event.offsetX,
        currentY: event.offsetY,
        baseSelectedIds: event.ctrlKey || event.metaKey ? selectedIds : [],
      };
      onSelect(selectionDrag.baseSelectedIds);
      canvas.setPointerCapture(event.pointerId);
      draw();
      return;
    }

    const hit = hitTest(event.offsetX, event.offsetY);
    if (hit) {
      if (event.ctrlKey || event.metaKey) {
        onSelect(
          selectedIds.includes(hit.note.id)
            ? selectedIds.filter((id) => id !== hit.note.id)
            : [...selectedIds, hit.note.id],
        );
        return;
      }

      const dragIds = selectedIds.includes(hit.note.id)
        ? selectedIds
        : [hit.note.id];
      onSelect(dragIds);
      drag = {
        mode: dragIds.length > 1 ? 'move' : hit.mode,
        pointerId: event.pointerId,
        startX: event.offsetX,
        startY: event.offsetY,
        original: hit.note,
        selectedIds: dragIds,
        beforeNotes: notes,
        previewNotes: notes,
        lastAuditionedPitch: hit.note.pitch,
      };
      canvas.setPointerCapture(event.pointerId);
      return;
    }

    const pitch = pointerToPitch(event.offsetY);
    const rawTick = (event.offsetX / CELL_WIDTH) * gridTickSize;
    const defaultNote = {
      ...createNote(crypto.randomUUID(), pitch, rawTick, gridTickSize),
      velocity: newNoteVelocity,
    };
    const minimumNote = setNoteEnd(defaultNote, defaultNote.start + gridTickSize, gridTickSize);
    const minimumCollision = findNoteCollision(notes, minimumNote);
    if (minimumCollision) {
      onSelect([minimumCollision.id]);
      return;
    }

    const previewNote = findNoteCollision(notes, defaultNote)
      ? minimumNote
      : defaultNote;
    const previewNotes = [...notes, previewNote];
    creationDrag = {
      pointerId: event.pointerId,
      startX: event.offsetX,
      defaultNote,
      beforeNotes: notes,
      previewNotes,
      hasDragged: false,
    };
    onSelect([defaultNote.id]);
    onNotesChange(previewNotes);
    onAudition(defaultNote.pitch);
    canvas.setPointerCapture(event.pointerId);
  }

  function handlePointerMove(event: PointerEvent) {
    lastPointerX = event.offsetX;
    lastPointerY = event.offsetY;
    if (harmonyActive) setHarmonyBar(pointerHarmonyBar(event.offsetX));
    if (duplicateState) {
      const tickDelta =
        ((event.offsetX - duplicateState.anchorX) / CELL_WIDTH) * gridTickSize;
      const pitchDelta = Math.round(
        (duplicateState.anchorY - event.offsetY) / rowHeight,
      );
      const moved = moveSelectedNotes(
        duplicateState.initialNotes,
        duplicateState.duplicateIds,
        tickDelta,
        pitchDelta,
        MIN_PITCH,
        MAX_PITCH,
        gridTickSize,
      );
      duplicateState.validPlacement = moved !== null;
      canvas.style.cursor = moved ? 'copy' : 'not-allowed';
      if (moved) {
        duplicateState.previewNotes = moved;
        onNotesChange(moved);
      } else {
        draw();
      }
      return;
    }
    if (disabled) {
      canvas.style.cursor = 'default';
      return;
    }
    if (creationDrag?.pointerId === event.pointerId) {
      if (Math.abs(event.offsetX - creationDrag.startX) >= CREATE_DRAG_THRESHOLD) {
        creationDrag.hasDragged = true;
      }
      if (!creationDrag.hasDragged) return;

      const pointerTick =
        (event.offsetX / CELL_WIDTH) * gridTickSize;
      const changed = setNoteEnd(creationDrag.defaultNote, pointerTick, gridTickSize);
      if (findNoteCollision(creationDrag.beforeNotes, changed)) return;
      creationDrag.previewNotes = [...creationDrag.beforeNotes, changed];
      onNotesChange(creationDrag.previewNotes);
      canvas.style.cursor = 'ew-resize';
      return;
    }
    if (selectionDrag?.pointerId === event.pointerId) {
      selectionDrag.currentX = event.offsetX;
      selectionDrag.currentY = event.offsetY;
      onSelect(selectedByMarquee(selectionDrag));
      canvas.style.cursor = 'crosshair';
      draw();
      return;
    }
    if (!drag || drag.pointerId !== event.pointerId) {
      const hit = hitTest(event.offsetX, event.offsetY);
      canvas.title = hit
        ? `${pitchName(hit.note.pitch)} · velocity ${hit.note.velocity}`
        : 'Click or drag to place a note';
      const mode = hit && selectedIds.length > 1 && selectedIds.includes(hit.note.id)
        ? 'move'
        : hit?.mode;
      canvas.style.cursor = hit
        ? mode === 'move'
          ? 'grab'
          : 'ew-resize'
        : 'crosshair';
      return;
    }

    const tickDelta = ((event.offsetX - drag.startX) / CELL_WIDTH) * gridTickSize;
    const pitchDelta = Math.round((drag.startY - event.offsetY) / rowHeight);
    let changed: Note;

    if (drag.mode === 'resize-left') {
      changed = resizeNoteLeft(drag.original, tickDelta, gridTickSize);
    } else if (drag.mode === 'resize-right') {
      changed = resizeNoteRight(drag.original, tickDelta, gridTickSize);
    } else {
      const moved = moveSelectedNotes(
        drag.beforeNotes,
        drag.selectedIds,
        tickDelta,
        pitchDelta,
        MIN_PITCH,
        MAX_PITCH,
        gridTickSize,
      );
      if (!moved) return;
      drag.previewNotes = moved;
      const draggedNoteId = drag.original.id;
      changed = moved.find((note) => note.id === draggedNoteId) ?? drag.original;
      onNotesChange(moved);
      if (changed.pitch !== drag.lastAuditionedPitch) {
        drag.lastAuditionedPitch = changed.pitch;
        onAudition(changed.pitch);
      }
      return;
    }

    if (findNoteCollision(drag.beforeNotes, changed)) return;

    drag.previewNotes = replaceNote(drag.beforeNotes, changed);
    onNotesChange(drag.previewNotes);

    if (changed.pitch !== drag.lastAuditionedPitch) {
      drag.lastAuditionedPitch = changed.pitch;
      onAudition(changed.pitch);
    }
  }

  function finishDrag(event: PointerEvent) {
    if (creationDrag?.pointerId === event.pointerId) {
      let finalNotes = creationDrag.previewNotes;
      if (!creationDrag.hasDragged) {
        const collision = findNoteCollision(
          creationDrag.beforeNotes,
          creationDrag.defaultNote,
        );
        if (collision) {
          finalNotes = creationDrag.beforeNotes;
          onSelect([collision.id]);
        } else {
          finalNotes = [...creationDrag.beforeNotes, creationDrag.defaultNote];
        }
      }
      onCommit(creationDrag.beforeNotes, finalNotes);
      canvas.releasePointerCapture(event.pointerId);
      creationDrag = null;
      return;
    }
    if (selectionDrag?.pointerId === event.pointerId) {
      canvas.releasePointerCapture(event.pointerId);
      selectionDrag = null;
      draw();
      return;
    }
    if (!drag || drag.pointerId !== event.pointerId) return;
    onCommit(drag.beforeNotes, drag.previewNotes);
    canvas.releasePointerCapture(event.pointerId);
    drag = null;
  }

  onMount(() => {
    const fitRowsToViewport = () => {
      const availableHeight = Math.max(0, scroller.clientHeight - RULER_HEIGHT);
      rowHeight = Math.max(MIN_ROW_HEIGHT, Math.floor(availableHeight / PITCH_ROWS));
    };
    const resizeObserver = new ResizeObserver(fitRowsToViewport);
    resizeObserver.observe(scroller);
    fitRowsToViewport();
    draw();
    drawKeys();
    drawRuler();
    scroller.scrollLeft = 0;
    scroller.scrollTop = (MAX_PITCH - 76) * rowHeight + RULER_HEIGHT;
    return () => resizeObserver.disconnect();
  });

  $: if ((isPlaying || disabled) && harmonyActive) setHarmonyActive(false);
  $: if (harmonyActive && !pointerOverTimeline) setHarmonyBar(fallbackHarmonyBar());
</script>

<svelte:window
  onkeydown={(event) => {
    handleDuplicateKeydown(event);
    handleHarmonyKeydown(event);
  }}
  onkeyup={handleHarmonyKeyup}
  onblur={() => setHarmonyActive(false)}
/>

<div class="roll-shell" bind:this={scroller}>
  <canvas
    class="ruler"
    bind:this={rulerCanvas}
    {width}
    height={RULER_HEIGHT}
    aria-label={`Measure ruler; playback starts at measure ${playbackStartBar + 1}`}
    onpointerdown={handleRulerPointerDown}
  ></canvas>
  <div class="grid-row" style={`width: ${width}px`}>
    <canvas
      class="keys"
      bind:this={keyCanvas}
      width={KEY_WIDTH}
      {height}
      aria-label={`Piano keys from ${pitchName(MIN_PITCH)} to ${pitchName(MAX_PITCH)}; drag vertically to scroll the page on touch screens`}
      onpointerdown={beginKeyPagePan}
      onpointermove={updateKeyPagePan}
      onpointerup={finishKeyPagePan}
      onpointercancel={finishKeyPagePan}
    ></canvas>
    <canvas
      class="grid"
      bind:this={canvas}
      width={timelineWidth}
      {height}
      tabindex="0"
      aria-label={`Expanding ${timelineBars}-bar piano roll with ${timelineNotes.length} notes; ${notes.length} in the active instrument`}
      aria-disabled={disabled}
      onpointerenter={handlePointerEnter}
      onpointerleave={handlePointerLeave}
      onpointerdown={handlePointerDown}
      onpointermove={handlePointerMove}
      onpointerup={finishDrag}
      onpointercancel={finishDrag}
      oncontextmenu={handleContextMenu}
    ></canvas>
  </div>
</div>

<style>
  .roll-shell {
    flex: 1;
    width: 100%;
    height: 100%;
    min-height: 0;
    overflow: auto;
    border: 1px solid #3a413a;
    border-radius: 16px;
    background: #1b201c;
    scrollbar-color: #62685e #242924;
    scrollbar-width: thin;
  }

  canvas {
    display: block;
    flex: none;
    touch-action: none;
  }

  .grid-row {
    display: flex;
    align-items: flex-start;
  }

  .ruler {
    position: sticky;
    top: 0;
    z-index: 2;
    cursor: pointer;
  }

  .keys {
    position: sticky;
    left: 0;
    z-index: 3;
    box-shadow: 5px 0 12px rgba(0, 0, 0, 0.24);
  }

  canvas:focus-visible {
    outline: 2px solid #d7a86e;
    outline-offset: -3px;
  }
</style>
