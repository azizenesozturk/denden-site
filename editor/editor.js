// Piksel editör, site sürümü: oyundaki editor.js'ten uyarlandı (canvas + DOM).
// Çıkarılanlar: gövde kalıbı, etiketler, kutu dışı işareti, vurgu rengi,
// kayıtlı karakterler, şablonlar, düzenlenebilir renk listeleri.
// Eklenenler: e-postayla gönderme, taslak kaydı, dokunmatik yakınlaştırma/kaydırma,
// PNG indirme, salt okunur hazır renk listeleri.
import { PALETTE_GROUPS, READY_LISTS } from './presets.js';
import History from './history.js';
import {
  WIDTH, HEIGHT, createEmptyGrid, render, paintStamp, strokeLine, bucketFill
} from './painter.js';

(() => {
  'use strict';

  const ZOOMS = [4, 6, 8, 10, 12, 14, 16, 20, 24, 32, 40, 48];
  const MIN_ZOOM = ZOOMS[0];
  const MAX_ZOOM = ZOOMS[ZOOMS.length - 1];
  const SEND_URL = '/api/cizim-gonder';
  const RECENT_KEY = 'dendenCizimSonRenkler';
  const CUSTOM_KEY = 'dendenCizimOzelRenkler';
  const DRAFT_KEY = 'dendenCizimTaslak';
  const MAX_SAVED_COLORS = 12;
  const HEX_PATTERN = /^#[0-9A-F]{6}$/;

  const $ = (id) => document.getElementById(id);
  const canvas = $('pixelCanvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = false;
  const stage = $('canvasStage');
  const canvasWrap = $('canvasWrap');
  const colorPicker = $('colorPicker');
  const hexInput = $('hexInput');
  const nameInput = $('nameInput');
  const noteInput = $('noteInput');

  // Oyundaki ikonlar: 24x24 kutu, 2px çizgi, yuvarlak uç/birleşim, currentColor.
  const ICONS = {
    brush: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M15.5 3.5l5 5-8.5 8.5H7v-5L15.5 3.5Z"/><path d="M4 20c0-1.7 1.3-3 3-3s3 1.3 3 3"/></svg>',
    eraser: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M16 3l5 5-8.5 8.5H7l-3-3L16 3Z"/><path d="M8.5 21h12"/></svg>',
    bucket: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 13l7-7 7 7-7 7-7-7Z"/><path d="M9 6l7 7"/><path d="M19 14c0 1.4-1 2.4-1 3.4a1.5 1.5 0 0 0 3 0c0-1-1-2-2-3.4Z"/></svg>',
    eyedropper: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M19 3a2.1 2.1 0 0 1 3 3l-2.3 2.3 1.2 1.2-2 2-1.2-1.2-7.5 7.5-4 1 1-4 7.5-7.5-1.2-1.2 2-2 1.2 1.2L19 3Z"/><path d="m6.5 15.5 2 2"/></svg>',
    undo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-2"/></svg>',
    redo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h2"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 14h10l1-14"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>',
    'zoom-in': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/><path d="M10.5 7.5v6"/><path d="M7.5 10.5h6"/></svg>',
    'zoom-out': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/><path d="M7.5 10.5h6"/></svg>',
    grid: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="4" y="4" width="16" height="16" rx="1"/><path d="M4 9.33h16"/><path d="M4 14.67h16"/><path d="M9.33 4v16"/><path d="M14.67 4v16"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 5v14"/><path d="M5 12h14"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m4 12 5 5L20 6"/></svg>',
    sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.9 4.9 1.4 1.4"/><path d="m17.7 17.7 1.4 1.4"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m4.9 19.1 1.4-1.4"/><path d="m17.7 6.3 1.4-1.4"/></svg>',
    send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M21 3 10 14"/><path d="M21 3l-7 18-4-7-7-4 18-7Z"/></svg>',
    download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/></svg>'
  };

  function icon(name) {
    return '<span class="icon" aria-hidden="true">' + (ICONS[name] || '') + '</span>';
  }

  const state = {
    grid: createEmptyGrid(),
    color: '#111318',
    tool: 'brush',
    prevTool: 'brush',
    // Fırça ve silgi boyutu ayrı tutulur (n = n×n kare).
    brushSize: 1,
    eraserSize: 1,
    cell: 16,
    autoFit: true,
    gridOn: true,
    board: 'light',
    colorTab: 'palette',
    drawing: false,
    drawPointer: null,
    last: null,
    strokeBefore: null,
    sending: false,
    // Kaydırma / yakınlaştırma
    panX: 0,
    panY: 0,
    isPanning: false,
    panPointer: null,
    panStartX: 0,
    panStartY: 0,
    panStartPanX: 0,
    panStartPanY: 0,
    spaceHeld: false,
    overStage: false,
    // Dokunmatikte kova/damlalık parmak kalkınca uygulanır (iki parmak hareketiyle karışmasın).
    pendingTap: null,
    wheelAcc: 0,
    wheelTimer: null
  };
  const touches = new Map();
  let gesture = null;
  let gestureLock = false; // iki parmak hareketinden sonra tüm parmaklar kalkana kadar çizim yok
  const history = new History(state.grid);
  let recentColors = readColorList(RECENT_KEY);
  let customColors = readColorList(CUSTOM_KEY);

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function normalizeHex(value) {
    let hex = String(value || '').trim().toUpperCase();
    if (hex && hex[0] !== '#') hex = '#' + hex;
    return HEX_PATTERN.test(hex) ? hex : null;
  }

  function readColorList(key) {
    try {
      const data = JSON.parse(localStorage.getItem(key) || '[]');
      if (!Array.isArray(data)) return [];
      const seen = new Set();
      const colors = [];
      for (const value of data) {
        const hex = normalizeHex(value);
        if (!hex || seen.has(hex)) continue;
        seen.add(hex);
        colors.push(hex);
        if (colors.length >= MAX_SAVED_COLORS) break;
      }
      return colors;
    } catch (error) {
      return [];
    }
  }

  function writeColorList(key, colors) {
    try {
      localStorage.setItem(key, JSON.stringify(colors));
    } catch (error) {
      // Depolama kapalıysa renkler yalnızca bu oturumda kalır.
    }
  }

  function snapshot() {
    return state.grid.slice();
  }

  function isTyping(target) {
    if (!target) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
  }

  // ---- Bildirimler ----
  function showToast(message, isError = false) {
    const toast = $('toast');
    toast.textContent = message;
    toast.classList.toggle('error', isError);
    toast.classList.add('show');
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(() => toast.classList.remove('show'), 2400);
  }

  let undoToastAction = null;
  let undoToastTimer = null;
  function hideUndoToast() {
    const toast = $('undoToast');
    toast.classList.remove('show');
    undoToastAction = null;
    clearTimeout(undoToastTimer);
    undoToastTimer = setTimeout(() => { toast.hidden = true; }, 180);
  }
  function showUndoToast(message, onUndo) {
    const toast = $('undoToast');
    $('undoToastText').textContent = message;
    undoToastAction = onUndo;
    toast.hidden = false;
    requestAnimationFrame(() => toast.classList.add('show'));
    clearTimeout(undoToastTimer);
    undoToastTimer = setTimeout(hideUndoToast, 5000);
  }
  function runUndoToast() {
    const action = undoToastAction;
    hideUndoToast();
    if (action) action();
  }

  // ---- Taslak: çizim, ad ve not bu tarayıcıda saklanır ----
  let draftTimer = null;
  function saveDraft() {
    clearTimeout(draftTimer);
    draftTimer = null;
    try {
      const hasPixels = state.grid.some(Boolean);
      if (!hasPixels && !nameInput.value && !noteInput.value) {
        localStorage.removeItem(DRAFT_KEY);
        return;
      }
      localStorage.setItem(DRAFT_KEY, JSON.stringify({
        v: 1,
        pikseller: state.grid,
        ad: nameInput.value,
        not: noteInput.value
      }));
    } catch (error) {
      // Depolama kapalı ya da dolu: taslak yalnızca bu oturumda kalır.
    }
  }
  function saveDraftSoon() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(saveDraft, 300);
  }
  function loadDraft() {
    try {
      const data = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
      if (!data || data.v !== 1 || !Array.isArray(data.pikseller) ||
        data.pikseller.length !== WIDTH * HEIGHT) return false;
      state.grid = data.pikseller.map((color) => normalizeHex(color));
      history.reset(state.grid);
      if (typeof data.ad === 'string') nameInput.value = data.ad.slice(0, 40);
      if (typeof data.not === 'string') noteInput.value = data.not.slice(0, 300);
      return state.grid.some(Boolean);
    } catch (error) {
      return false;
    }
  }

  // ---- Geçmiş ----
  function updateHistoryButtons() {
    $('undoBtn').disabled = !history.canUndo;
    $('redoBtn').disabled = !history.canRedo;
  }
  function pushHistory(before) {
    if (!history.push(before, state.grid)) return;
    updateHistoryButtons();
    saveDraftSoon();
  }
  function activeColor() {
    return state.tool === 'eraser' ? null : state.color;
  }
  // Seçili aracın damga boyutu; fırça/silgi dışında 1.
  function activeSize() {
    if (state.tool === 'eraser') return state.eraserSize;
    if (state.tool === 'brush') return state.brushSize;
    return 1;
  }

  function endStroke() {
    if (!state.drawing) return;
    state.drawing = false;
    state.drawPointer = null;
    state.last = null;
    if (state.strokeBefore) pushHistory(state.strokeBefore);
    state.strokeBefore = null;
  }

  // Yarım kalan çizgiyi geri alır (ör. ikinci parmak gelince).
  function cancelStroke() {
    if (!state.drawing) return;
    state.drawing = false;
    state.drawPointer = null;
    state.last = null;
    if (state.strokeBefore) {
      state.grid = state.strokeBefore;
      render(ctx, state.grid);
    }
    state.strokeBefore = null;
  }

  function undo() {
    cancelStroke();
    const grid = history.undo();
    if (!grid) return;
    state.grid = grid;
    render(ctx, state.grid);
    updateHistoryButtons();
    saveDraftSoon();
  }

  function redo() {
    cancelStroke();
    const grid = history.redo();
    if (!grid) return;
    state.grid = grid;
    render(ctx, state.grid);
    updateHistoryButtons();
    saveDraftSoon();
  }

  function clearAll() {
    cancelStroke();
    if (!state.grid.some(Boolean)) {
      showToast('Tuval zaten boş.');
      return;
    }
    const before = snapshot();
    state.grid = createEmptyGrid();
    render(ctx, state.grid);
    pushHistory(before);
    showUndoToast('Tuval temizlendi', () => {
      const current = snapshot();
      state.grid = before.slice();
      render(ctx, state.grid);
      pushHistory(current);
      showToast('Çizim geri geldi');
    });
  }

  // ---- Yakınlaştırma / kaydırma ----
  function stageSize() {
    return { w: stage.clientWidth, h: stage.clientHeight };
  }

  function stagePoint(clientX, clientY) {
    const rect = stage.getBoundingClientRect();
    return { x: clientX - rect.left, y: clientY - rect.top };
  }

  // Tuval sahneden küçükse sahnenin içinde kalır, büyükse sahneyi tamamen kaplar.
  function clampPan() {
    const { w, h } = stageSize();
    const boardW = state.cell * WIDTH;
    const boardH = state.cell * HEIGHT;
    state.panX = boardW <= w ? clamp(state.panX, 0, w - boardW) : clamp(state.panX, w - boardW, 0);
    state.panY = boardH <= h ? clamp(state.panY, 0, h - boardH) : clamp(state.panY, h - boardH, 0);
  }

  function applyCanvasTransform() {
    canvasWrap.style.width = state.cell * WIDTH + 'px';
    canvasWrap.style.height = state.cell * HEIGHT + 'px';
    canvasWrap.style.transform = 'translate(' + Math.round(state.panX) + 'px, ' + Math.round(state.panY) + 'px)';
    canvasWrap.classList.toggle('tiny', state.cell < 6);
  }

  function updateZoomUi() {
    $('zoomLabel').textContent = state.cell + 'x';
    $('zoomOutBtn').disabled = state.cell <= MIN_ZOOM;
    $('zoomInBtn').disabled = state.cell >= MAX_ZOOM;
  }

  // anchorX/anchorY: sahne içindeki nokta; altındaki piksel yerinde kalır.
  function setZoom(cell, anchorX, anchorY) {
    const next = clamp(Math.round(cell), MIN_ZOOM, MAX_ZOOM);
    const boardX = (anchorX - state.panX) / state.cell;
    const boardY = (anchorY - state.panY) / state.cell;
    state.cell = next;
    state.autoFit = false;
    state.panX = anchorX - boardX * next;
    state.panY = anchorY - boardY * next;
    clampPan();
    applyCanvasTransform();
    updateZoomUi();
  }

  function zoomStep(direction, anchorX, anchorY) {
    const next = direction > 0
      ? ZOOMS.find((zoom) => zoom > state.cell)
      : ZOOMS.slice().reverse().find((zoom) => zoom < state.cell);
    if (!next) return;
    const { w, h } = stageSize();
    setZoom(next, anchorX === undefined ? w / 2 : anchorX, anchorY === undefined ? h / 2 : anchorY);
  }

  // 32x32 tuvali kaydırma gerekmeden görünür alana sığdırır.
  function fitCanvas() {
    const { w, h } = stageSize();
    if (!(w > 0) || !(h > 0)) return;
    const cell = clamp(Math.floor(Math.min(w / WIDTH, h / HEIGHT)), 2, MAX_ZOOM);
    state.cell = cell;
    state.autoFit = true;
    state.panX = Math.round((w - cell * WIDTH) / 2);
    state.panY = Math.round((h - cell * HEIGHT) / 2);
    applyCanvasTransform();
    updateZoomUi();
  }

  function setGrabCursor(grabbing) {
    stage.classList.toggle('grabbing', grabbing);
    stage.classList.toggle('grab', !grabbing && state.spaceHeld);
  }

  // Hücre, tuvalin ekranda görünen dikdörtgeninden hesaplanır (kaydırma dahil).
  function screenToCanvas(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (!(rect.width > 0) || !(rect.height > 0)) return { x: -1, y: -1 };
    const x = ((clientX - rect.left) / rect.width) * WIDTH;
    const y = ((clientY - rect.top) / rect.height) * HEIGHT;
    return { x: Math.floor(x), y: Math.floor(y) };
  }

  function insideCanvas(cell) {
    return cell.x >= 0 && cell.x < WIDTH && cell.y >= 0 && cell.y < HEIGHT;
  }

  // ---- İki parmak: yakınlaştır + kaydır ----
  function touchPair() {
    const points = Array.from(touches.values());
    return [points[0], points[1]];
  }

  function startGesture() {
    cancelStroke();
    state.pendingTap = null;
    gestureLock = true;
    const [a, b] = touchPair();
    gesture = {
      dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      cell: state.cell,
      mid: stagePoint((a.x + b.x) / 2, (a.y + b.y) / 2),
      panX: state.panX,
      panY: state.panY
    };
  }

  function updateGesture() {
    const [a, b] = touchPair();
    if (!a || !b || !gesture) return;
    const dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
    const mid = stagePoint((a.x + b.x) / 2, (a.y + b.y) / 2);
    const next = clamp(Math.round(gesture.cell * (dist / gesture.dist)), MIN_ZOOM, MAX_ZOOM);
    // Hareket başında parmakların ortasında kalan piksel, parmakları izler.
    const boardX = (gesture.mid.x - gesture.panX) / gesture.cell;
    const boardY = (gesture.mid.y - gesture.panY) / gesture.cell;
    state.cell = next;
    state.autoFit = false;
    state.panX = mid.x - boardX * next;
    state.panY = mid.y - boardY * next;
    clampPan();
    applyCanvasTransform();
    updateZoomUi();
  }

  // ---- Tuval olayları ----
  function applyTapTool(cell) {
    if (state.tool === 'eyedropper') {
      const color = state.grid[cell.y * WIDTH + cell.x];
      if (color) {
        selectColor(color);
        // Renk alınınca önceki araca dön; önceki araç silgiyse fırçaya geç.
        setTool(state.prevTool && state.prevTool !== 'eraser' ? state.prevTool : 'brush');
        showToast('Renk alındı: ' + state.color);
      } else {
        showToast('Bu piksel boş: renk yok.', true);
      }
      return;
    }
    if (state.tool === 'bucket') {
      const before = snapshot();
      bucketFill(ctx, state.grid, cell.x, cell.y, state.color);
      pushHistory(before);
    }
  }

  stage.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'touch') {
      touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      try { stage.setPointerCapture(event.pointerId); } catch (error) { /* yoksay */ }
      if (touches.size >= 2) {
        event.preventDefault();
        if (!gesture) startGesture();
        return;
      }
      if (gestureLock) return;
    }

    // Kaydırma: orta tuş, sağ tuş ya da Space + sol tuş
    const isPan = event.pointerType !== 'touch' &&
      (event.button === 1 || event.button === 2 || (event.button === 0 && state.spaceHeld));
    if (isPan) {
      event.preventDefault();
      state.isPanning = true;
      state.panPointer = event.pointerId;
      state.panStartX = event.clientX;
      state.panStartY = event.clientY;
      state.panStartPanX = state.panX;
      state.panStartPanY = state.panY;
      setGrabCursor(true);
      try { stage.setPointerCapture(event.pointerId); } catch (error) { /* yoksay */ }
      return;
    }

    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (state.drawing) return;
    const cell = screenToCanvas(event.clientX, event.clientY);
    if (!insideCanvas(cell)) return;
    event.preventDefault();

    if (state.tool === 'eyedropper' || state.tool === 'bucket') {
      if (event.pointerType === 'touch') {
        state.pendingTap = { id: event.pointerId, cell, x: event.clientX, y: event.clientY };
      } else {
        applyTapTool(cell);
      }
      return;
    }

    state.drawing = true;
    state.drawPointer = event.pointerId;
    state.strokeBefore = snapshot();
    state.last = cell;
    paintStamp(ctx, state.grid, cell.x, cell.y, activeColor(), activeSize());
    try { stage.setPointerCapture(event.pointerId); } catch (error) { /* yoksay */ }
  });

  stage.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch' && touches.has(event.pointerId)) {
      touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (gesture) {
        updateGesture();
        return;
      }
      const tap = state.pendingTap;
      if (tap && tap.id === event.pointerId &&
        Math.hypot(event.clientX - tap.x, event.clientY - tap.y) > 12) {
        state.pendingTap = null;
      }
    }

    if (state.isPanning && event.pointerId === state.panPointer) {
      state.panX = state.panStartPanX + (event.clientX - state.panStartX);
      state.panY = state.panStartPanY + (event.clientY - state.panStartY);
      state.autoFit = false;
      clampPan();
      applyCanvasTransform();
      return;
    }

    if (!state.drawing || event.pointerId !== state.drawPointer) return;
    const cell = screenToCanvas(event.clientX, event.clientY);
    if (!insideCanvas(cell)) {
      // Dışarıdan geri girince kenarlar arasında çizgi çekilmesin.
      state.last = null;
      return;
    }
    event.preventDefault();
    if (state.last) strokeLine(ctx, state.grid, state.last, cell, activeColor(), activeSize());
    else paintStamp(ctx, state.grid, cell.x, cell.y, activeColor(), activeSize());
    state.last = cell;
  });

  function onPointerEnd(event) {
    if (event.pointerType === 'touch') {
      touches.delete(event.pointerId);
      if (gesture && touches.size < 2) gesture = null;
      const tap = state.pendingTap;
      if (tap && tap.id === event.pointerId) {
        state.pendingTap = null;
        if (event.type === 'pointerup' && !gestureLock) applyTapTool(tap.cell);
      }
      if (touches.size === 0) gestureLock = false;
    }
    if (state.isPanning && event.pointerId === state.panPointer) {
      state.isPanning = false;
      state.panPointer = null;
      setGrabCursor(false);
      return;
    }
    if (state.drawing && event.pointerId === state.drawPointer) endStroke();
  }
  stage.addEventListener('pointerup', onPointerEnd);
  stage.addEventListener('pointercancel', onPointerEnd);
  window.addEventListener('pointerup', (event) => {
    if (state.drawing && event.pointerId === state.drawPointer) endStroke();
  });

  stage.addEventListener('pointerenter', () => { state.overStage = true; });
  stage.addEventListener('pointerleave', () => { state.overStage = false; });

  // Ctrl/⌘ + tekerlek (ya da dokunmatik yüzeyde iki parmak sıkıştırma) yakınlaştırır.
  // Düz tekerlek sayfayı kaydırmaya devam eder.
  stage.addEventListener('wheel', (event) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    state.wheelAcc += event.deltaY;
    clearTimeout(state.wheelTimer);
    state.wheelTimer = setTimeout(() => { state.wheelAcc = 0; }, 250);
    if (Math.abs(state.wheelAcc) < 40) return;
    const point = stagePoint(event.clientX, event.clientY);
    zoomStep(state.wheelAcc < 0 ? 1 : -1, point.x, point.y);
    state.wheelAcc = 0;
  }, { passive: false });

  // Sağ tık menüsünü engelle (kaydırma için sağ tuş kullanılıyor)
  stage.addEventListener('contextmenu', (event) => event.preventDefault());

  // Space + sürükle: kaydır. Fare tuvalin üstündeyken sayfa kaymasın.
  window.addEventListener('keydown', (event) => {
    if (event.code !== 'Space' || isTyping(event.target)) return;
    if (!state.overStage && !state.isPanning) return;
    event.preventDefault();
    if (!state.spaceHeld) {
      state.spaceHeld = true;
      if (!state.isPanning && !state.drawing) setGrabCursor(false);
    }
  });
  window.addEventListener('keyup', (event) => {
    if (event.code === 'Space' && state.spaceHeld) {
      state.spaceHeld = false;
      if (!state.isPanning) setGrabCursor(false);
    }
  });

  // ---- Araçlar ----
  function setTool(tool) {
    if (tool === 'eyedropper' && state.tool !== 'eyedropper') state.prevTool = state.tool;
    state.tool = tool;
    document.querySelectorAll('.tool-btn[data-tool]').forEach((btn) => {
      const active = btn.dataset.tool === tool;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    $('quickEyedropperBtn').classList.toggle('active', tool === 'eyedropper');
    canvas.classList.toggle('eyedropper', tool === 'eyedropper');
    updateSizeRow();
  }

  // Boyut satırı seçili aracı izler: fırça/silgi kendi boyutunu gösterir, diğerlerinde pasif.
  function updateSizeRow() {
    const row = $('sizeRow');
    const sized = state.tool === 'brush' || state.tool === 'eraser';
    const current = activeSize();
    row.classList.toggle('disabled', !sized);
    row.title = sized
      ? (state.tool === 'eraser' ? 'Silgi boyutu' : 'Fırça boyutu')
      : 'Boyut yalnız Fırça ve Silgi için';
    row.querySelectorAll('.size-btn').forEach((btn) => {
      const active = sized && Number(btn.dataset.size) === current;
      btn.disabled = !sized;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  function setToolSize(size) {
    if (state.tool === 'eraser') state.eraserSize = size;
    else if (state.tool === 'brush') state.brushSize = size;
    else return;
    updateSizeRow();
  }

  // ---- Renkler ----
  function markColorChips() {
    document.querySelectorAll('.editor .swatch, .editor .color-chip').forEach((btn) => {
      btn.classList.toggle('selected', !!btn.dataset.color && btn.dataset.color === state.color);
    });
  }

  function updateColorInputs(color) {
    colorPicker.value = color.toLowerCase();
    if (document.activeElement !== hexInput) hexInput.value = color;
    $('selectedSwatch').style.background = color;
  }

  function selectColor(color, options = {}) {
    const hex = normalizeHex(color);
    if (!hex) return false;
    state.color = hex;
    updateColorInputs(state.color);
    markColorChips();
    if (options.remember !== false) rememberColor(state.color);
    if (state.tool === 'eraser') setTool('brush');
    return true;
  }

  function rememberColor(color) {
    const hex = normalizeHex(color);
    if (!hex) return;
    recentColors = [hex, ...recentColors.filter((item) => item !== hex)].slice(0, MAX_SAVED_COLORS);
    writeColorList(RECENT_KEY, recentColors);
    renderRecentColors();
  }

  function colorChip(color, title, label) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'color-chip';
    btn.style.background = color;
    btn.dataset.color = color;
    btn.title = title;
    btn.setAttribute('aria-label', label);
    return btn;
  }

  function renderRecentColors() {
    const grid = $('recentGrid');
    grid.innerHTML = '';
    if (!recentColors.length) {
      const empty = document.createElement('p');
      empty.className = 'color-empty';
      empty.textContent = 'Henüz renk kullanılmadı.';
      grid.appendChild(empty);
      return;
    }
    recentColors.forEach((color) => {
      const btn = colorChip(color, color + ' - Son kullanılan', 'Son kullanılan renk ' + color);
      btn.addEventListener('click', () => selectColor(color));
      grid.appendChild(btn);
    });
    markColorChips();
  }

  function bindLongPress(button, action) {
    let timer = null;
    const clear = () => {
      if (!timer) return;
      clearTimeout(timer);
      timer = null;
    };
    button.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      clear();
      timer = setTimeout(() => {
        timer = null;
        action();
      }, 550);
    });
    button.addEventListener('pointerup', clear);
    button.addEventListener('pointerleave', clear);
    button.addEventListener('pointercancel', clear);
  }

  function removeCustomColor(color) {
    const hex = normalizeHex(color);
    if (!hex) return;
    const index = customColors.indexOf(hex);
    if (index < 0) return;
    customColors = customColors.filter((item) => item !== hex);
    writeColorList(CUSTOM_KEY, customColors);
    renderCustomColors();
    showUndoToast('Özel renk kaldırıldı: ' + hex, () => {
      if (customColors.includes(hex) || customColors.length >= MAX_SAVED_COLORS) return;
      customColors.splice(Math.min(index, customColors.length), 0, hex);
      writeColorList(CUSTOM_KEY, customColors);
      renderCustomColors();
    });
  }

  function renderCustomColors() {
    const grid = $('customGrid');
    grid.innerHTML = '';
    for (let slot = 0; slot < MAX_SAVED_COLORS; slot++) {
      const color = customColors[slot] || null;
      if (!color) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'color-chip empty';
        btn.disabled = true;
        btn.setAttribute('aria-label', 'Boş özel renk yuvası');
        grid.appendChild(btn);
        continue;
      }
      const btn = colorChip(color, color + ' - Sağ tık veya uzun bas: kaldır', 'Özel renk ' + color);
      let longPressed = false;
      btn.addEventListener('click', () => {
        if (longPressed) {
          longPressed = false;
          return;
        }
        selectColor(color);
      });
      btn.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        removeCustomColor(color);
      });
      bindLongPress(btn, () => {
        longPressed = true;
        removeCustomColor(color);
      });
      grid.appendChild(btn);
    }
    markColorChips();
  }

  function addCustomColor() {
    const hex = normalizeHex(state.color);
    if (!hex) return;
    if (customColors.includes(hex)) {
      showToast('Bu renk zaten özel renklerinde.');
      return;
    }
    if (customColors.length >= MAX_SAVED_COLORS) {
      showToast('Özel renkler dolu (12). Önce bir renk kaldır.', true);
      return;
    }
    customColors = [hex, ...customColors];
    writeColorList(CUSTOM_KEY, customColors);
    renderCustomColors();
    showToast('Özel renklere eklendi: ' + hex);
  }

  function commitHexInput() {
    const hex = normalizeHex(hexInput.value);
    if (!hex) {
      hexInput.value = state.color;
      showToast('Geçersiz renk. #RRGGBB biçiminde gir.', true);
      return;
    }
    selectColor(hex);
    hexInput.value = state.color;
  }

  function buildColorTools() {
    colorPicker.addEventListener('input', () => {
      selectColor(colorPicker.value, { remember: false });
    });
    colorPicker.addEventListener('change', () => {
      selectColor(colorPicker.value, { remember: true });
    });
    hexInput.addEventListener('input', () => {
      const hex = normalizeHex(hexInput.value);
      if (hex) selectColor(hex, { remember: false });
    });
    hexInput.addEventListener('change', commitHexInput);
    hexInput.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      hexInput.blur();
    });
  }

  function buildPalette() {
    const palette = $('palette');
    PALETTE_GROUPS.forEach((group) => {
      const row = document.createElement('div');
      row.className = 'palette-group';
      row.setAttribute('aria-label', group.name);
      group.colors.forEach((color) => {
        const hex = normalizeHex(color);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'swatch';
        btn.style.background = hex;
        btn.dataset.color = hex;
        btn.title = group.name + ' - ' + hex;
        btn.setAttribute('aria-label', group.name + ' ' + hex);
        btn.addEventListener('click', () => selectColor(hex));
        row.appendChild(btn);
      });
      palette.appendChild(row);
    });
  }

  function buildReadyLists() {
    const panel = $('readyPanel');
    READY_LISTS.forEach((list) => {
      const wrap = document.createElement('div');
      wrap.className = 'ready-list';
      const title = document.createElement('p');
      title.className = 'ready-name';
      title.textContent = list.name;
      const grid = document.createElement('div');
      grid.className = 'ready-colors';
      list.colors.forEach((color) => {
        const hex = normalizeHex(color);
        if (!hex) return;
        const btn = colorChip(hex, list.name + ' - ' + hex, list.name + ' ' + hex);
        btn.addEventListener('click', () => selectColor(hex));
        grid.appendChild(btn);
      });
      wrap.appendChild(title);
      wrap.appendChild(grid);
      panel.appendChild(wrap);
    });
  }

  function setColorTab(tab) {
    state.colorTab = tab === 'ready' ? 'ready' : 'palette';
    const onPalette = state.colorTab === 'palette';
    $('paletteTab').classList.toggle('active', onPalette);
    $('paletteTab').setAttribute('aria-selected', String(onPalette));
    $('readyTab').classList.toggle('active', !onPalette);
    $('readyTab').setAttribute('aria-selected', String(!onPalette));
    $('palettePanel').hidden = !onPalette;
    $('readyPanel').hidden = onPalette;
    markColorChips();
  }

  // ---- Görünüm ----
  function toggleGrid() {
    state.gridOn = !state.gridOn;
    canvasWrap.classList.toggle('grid-on', state.gridOn);
    const btn = $('gridBtn');
    btn.classList.toggle('active', state.gridOn);
    btn.setAttribute('aria-pressed', String(state.gridOn));
  }

  function toggleBoard() {
    state.board = state.board === 'light' ? 'dark' : 'light';
    const dark = state.board === 'dark';
    canvasWrap.classList.toggle('board-dark', dark);
    const btn = $('boardBtn');
    const text = dark ? 'Zemin: koyu' : 'Zemin: açık';
    btn.querySelector('.board-label').textContent = text;
    btn.title = text;
    btn.setAttribute('aria-label', text);
    btn.setAttribute('aria-pressed', String(dark));
  }

  // ---- Gönder / indir ----
  function setStatus(message, type) {
    const el = $('formStatus');
    el.textContent = message || '';
    el.className = 'form-status' + (type ? ' ' + type : '');
  }

  function setSendButton(busy) {
    const btn = $('sendBtn');
    btn.disabled = busy;
    btn.innerHTML = icon('send') + (busy ? 'Gönderiliyor…' : 'Gönder');
  }

  async function sendDrawing(event) {
    event.preventDefault();
    if (state.sending) return;
    cancelStroke();
    const ad = nameInput.value.trim();
    if (!state.grid.some(Boolean)) {
      setStatus('Tuval boş. Önce bir şeyler çiz.', 'error');
      return;
    }
    if (!ad) {
      setStatus('Adını yazmayı unutma.', 'error');
      nameInput.focus();
      return;
    }

    state.sending = true;
    setSendButton(true);
    setStatus('', '');
    try {
      const response = await fetch(SEND_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ad,
          not: noteInput.value.trim(),
          pikseller: state.grid,
          web: $('webInput').value
        })
      });
      let data = null;
      try {
        data = await response.json();
      } catch (error) {
        data = null;
      }
      if (!response.ok || !data || !data.ok) {
        throw new Error((data && data.hata) || 'Çizim gönderilemedi. Biraz sonra tekrar dene.');
      }
      showSent(data);
    } catch (error) {
      const message = error instanceof TypeError
        ? 'Bağlantı kurulamadı. İnternetini kontrol edip tekrar dene.'
        : error.message;
      setStatus(message, 'error');
      showToast(message, true);
    } finally {
      state.sending = false;
      setSendButton(false);
    }
  }

  function showSent(data) {
    $('sendForm').hidden = true;
    $('sentBox').hidden = false;
    setStatus('', '');
    $('sentText').textContent = data && data.kaydedildi
      ? 'Teşekkürler! Onayladıktan sonra aşağıdaki galeride görünecek.'
      : 'Teşekkürler. İstersen yeni bir çizime başla.';
    showToast('Çizimin gönderildi, teşekkürler!');
    // Gönderilen çizim taslaktan silinir; ad bir sonraki çizim için kalır.
    clearTimeout(draftTimer);
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({
        v: 1, pikseller: createEmptyGrid(), ad: nameInput.value, not: ''
      }));
    } catch (error) {
      // yoksay
    }
    $('newDrawingBtn').focus({ preventScroll: true });
  }

  function closeSent() {
    $('sentBox').hidden = true;
    $('sendForm').hidden = false;
  }

  function newDrawing() {
    cancelStroke();
    state.grid = createEmptyGrid();
    history.reset(state.grid);
    render(ctx, state.grid);
    updateHistoryButtons();
    noteInput.value = '';
    closeSent();
    saveDraft();
    showToast('Yeni tuval hazır');
  }

  function downloadPng() {
    if (!state.grid.some(Boolean)) {
      showToast('Tuval boş. Önce bir şeyler çiz.', true);
      return;
    }
    const scale = 16;
    const out = document.createElement('canvas');
    out.width = WIDTH * scale;
    out.height = HEIGHT * scale;
    const g = out.getContext('2d');
    state.grid.forEach((color, i) => {
      if (!color) return;
      g.fillStyle = color;
      g.fillRect((i % WIDTH) * scale, Math.floor(i / WIDTH) * scale, scale, scale);
    });
    out.toBlob((blob) => {
      if (!blob) {
        showToast('PNG oluşturulamadı.', true);
        return;
      }
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = 'denden-cizim.png';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 2000);
    }, 'image/png');
  }

  // ---- Kurulum ----
  const TOOLS = [
    { tool: 'brush', icon: 'brush', label: 'Fırça', key: 'B' },
    { tool: 'eraser', icon: 'eraser', label: 'Silgi', key: 'E' },
    { tool: 'bucket', icon: 'bucket', label: 'Kova', key: 'G' },
    { tool: 'eyedropper', icon: 'eyedropper', label: 'Damlalık', key: 'I' }
  ];
  const TOOL_SIZES = [1, 2, 3, 4, 5, 6, 7, 8];

  function buildIcons() {
    const buttons = {
      undoBtn: 'undo',
      redoBtn: 'redo',
      clearBtn: 'trash',
      addCustomBtn: 'plus',
      zoomInBtn: 'zoom-in',
      zoomOutBtn: 'zoom-out',
      gridBtn: 'grid',
      boardBtn: 'sun',
      quickEyedropperBtn: 'eyedropper',
      downloadBtn: 'download',
      jumpSendBtn: 'send',
      newDrawingBtn: 'plus'
    };
    Object.keys(buttons).forEach((id) => {
      const btn = $(id);
      if (btn) btn.insertAdjacentHTML('afterbegin', icon(buttons[id]));
    });
    $('sentTitle').insertAdjacentHTML('afterbegin', icon('check'));
    setSendButton(false);
  }

  function buildTools() {
    const grid = $('toolGrid');
    TOOLS.forEach((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tool-btn';
      btn.dataset.tool = item.tool;
      btn.title = item.label + ' (' + item.key + ')';
      btn.setAttribute('aria-pressed', 'false');
      btn.innerHTML = icon(item.icon) + '<span>' + item.label + '</span>';
      btn.addEventListener('click', () => setTool(item.tool));
      grid.appendChild(btn);
    });

    const sizeGrid = $('sizeGrid');
    TOOL_SIZES.forEach((size) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'size-btn';
      btn.dataset.size = String(size);
      btn.textContent = String(size);
      btn.title = size + '×' + size + ' piksel';
      btn.setAttribute('aria-label', 'Boyut ' + size + '×' + size);
      btn.addEventListener('click', () => setToolSize(size));
      sizeGrid.appendChild(btn);
    });
  }

  function bindControls() {
    $('undoBtn').addEventListener('click', undo);
    $('redoBtn').addEventListener('click', redo);
    $('clearBtn').addEventListener('click', clearAll);
    $('zoomOutBtn').addEventListener('click', () => zoomStep(-1));
    $('zoomInBtn').addEventListener('click', () => zoomStep(1));
    $('fitBtn').addEventListener('click', fitCanvas);
    $('gridBtn').addEventListener('click', toggleGrid);
    $('boardBtn').addEventListener('click', toggleBoard);
    $('quickEyedropperBtn').addEventListener('click', () => setTool('eyedropper'));
    $('undoToastBtn').addEventListener('click', runUndoToast);
    $('sendForm').addEventListener('submit', sendDrawing);
    $('downloadBtn').addEventListener('click', downloadPng);
    $('newDrawingBtn').addEventListener('click', newDrawing);
    $('sentCloseBtn').addEventListener('click', closeSent);
    $('jumpSendBtn').addEventListener('click', () => {
      $('sendPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    nameInput.addEventListener('input', () => {
      setStatus('', '');
      saveDraftSoon();
    });
    noteInput.addEventListener('input', saveDraftSoon);
    window.addEventListener('pagehide', saveDraft);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') saveDraft();
    });

    window.addEventListener('keydown', (event) => {
      if (isTyping(event.target)) return;
      const key = event.key.toLowerCase();
      const mod = event.ctrlKey || event.metaKey;
      if (mod && key === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && key === 'y') {
        event.preventDefault();
        redo();
        return;
      }
      if (mod || event.altKey) return;
      if (key === 'b') setTool('brush');
      else if (key === 'e') setTool('eraser');
      else if (key === 'g') setTool('bucket');
      else if (key === 'i') setTool('eyedropper');
      else if (key === '+' || key === '=') zoomStep(1);
      else if (key === '-') zoomStep(-1);
      else if (key === '0') fitCanvas();
    });

    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => {
        if (state.autoFit) fitCanvas();
        else {
          clampPan();
          applyCanvasTransform();
        }
      }).observe(stage);
    } else {
      window.addEventListener('resize', () => {
        if (state.autoFit) fitCanvas();
      });
    }
  }

  buildIcons();
  buildTools();
  buildPalette();
  buildColorTools();
  renderRecentColors();
  bindControls();
  const restored = loadDraft();
  selectColor(state.color, { remember: false });
  setTool('brush');
  render(ctx, state.grid);
  updateHistoryButtons();
  fitCanvas();
  requestAnimationFrame(fitCanvas);
  if (restored) showToast('Önceki çizimin geri yüklendi');
})();
