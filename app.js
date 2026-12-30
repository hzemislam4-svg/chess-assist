/* app.js — ChessAssist demo site: interactive board, eval bar, arrows,
   move list, presets, a browser engine opponent (see chess.js), the
   scroll-driven live game, and the AR/EN toggle (see i18n.js). */
(function () {
  'use strict';
  var C = window.CAChess;
  if (!C) return;
  var I18N = window.CAI18n;
  function t(key, vars) { return I18N ? I18N.t(key, vars) : key; }
  function sideName(c) { return c === 'w' ? t('side.white') : t('side.black'); }
  function reducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  var GLYPH = { k: '\u265A', q: '\u265B', r: '\u265C', b: '\u265D', n: '\u265E', p: '\u265F' };
  var FILES = 'abcdefgh';

  var PRESETS = {
    start: C.START_FEN,
    italian: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 6 5',
    scholar: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
    endgame: '8/8/8/4k3/8/8/4Q3/4K3 w - - 0 1'
  };

  var state = {
    st: C.parseFen(C.START_FEN),
    startFen: C.START_FEN,
    history: [],
    flipped: false,
    selected: null,
    legalForSelected: [],
    best: null,
    bestMs: 0,
    showHints: true,
    engineBlack: true,
    deep: false,
    over: null,
    thinking: false,
    token: 0
  };

  function $(sel) { return document.querySelector(sel); }
  var boardEl, arrowsEl, promoEl, evalWhiteEl, evalTextEl, bestTextEl, bestMetaEl,
      coordChipEl, statusTextEl, fenTextEl, moveListEl, engineToggle, hintsToggle,
      deepToggle, presetSelect, toastEl;

  // ------------------------------------------------------------ geometry

  function visualXY(sq) {
    var f = sq & 7, r = sq >> 3;
    return state.flipped ? { x: 7 - f, y: 7 - r } : { x: f, y: r };
  }
  function realSquare(vx, vy) {
    var f = state.flipped ? 7 - vx : vx;
    var r = state.flipped ? 7 - vy : vy;
    return r * 8 + f;
  }
  function centerXY(sq, flipped) {
    var f = sq & 7, r = sq >> 3;
    var x = flipped ? 7 - f : f;
    var y = flipped ? 7 - r : r;
    return { x: x + 0.5, y: y + 0.5 };
  }

  function arrowMarkup(fromSq, toSq, color, opacity, flipped) {
    var a = centerXY(fromSq, flipped);
    var b = centerXY(toSq, flipped);
    var dx = b.x - a.x, dy = b.y - a.y;
    var len = Math.sqrt(dx * dx + dy * dy);
    if (len < 0.01) return '';
    var ux = dx / len, uy = dy / len;
    var head = 0.34, halfW = 0.17, shaft = 0.105;
    var base = { x: b.x - ux * head, y: b.y - uy * head };
    var sEnd = { x: b.x - ux * head * 0.8, y: b.y - uy * head * 0.8 };
    var p1 = { x: base.x - uy * halfW, y: base.y + ux * halfW };
    var p2 = { x: base.x + uy * halfW, y: base.y - ux * halfW };
    return '<g opacity="' + opacity + '" stroke-linecap="round">' +
      '<line x1="' + a.x + '" y1="' + a.y + '" x2="' + sEnd.x + '" y2="' + sEnd.y +
      '" stroke="' + color + '" stroke-width="' + shaft + '"/>' +
      '<polygon points="' + b.x + ',' + b.y + ' ' + p1.x + ',' + p1.y + ' ' + p2.x + ',' + p2.y +
      '" fill="' + color + '"/></g>';
  }

  function checkedKingSq(st) {
    var kp = C.findKing(st, st.turn);
    if (kp < 0) return -1;
    return C.isAttacked(st, kp, st.turn === 'w' ? 'b' : 'w') ? kp : -1;
  }

  function bestArrowHtml() {
    if (!state.showHints || !state.best || state.over) return '';
    var html = '';
    var sorted = state.best.sorted || [];
    if (sorted.length > 1 && Math.abs(state.best.score) < C.MATE - 1000) {
      html += arrowMarkup(sorted[1].move.from, sorted[1].move.to, '#6ea8ff', 0.45, state.flipped);
    }
    html += arrowMarkup(state.best.move.from, state.best.move.to, '#3ddc97', 0.88, state.flipped);
    return html;
  }

  // ------------------------------------------------------------ board render

  function renderBoard() {
    var st = state.st;
    var last = state.history.length ? state.history[state.history.length - 1].mv : null;
    var checkSq = checkedKingSq(st);
    var targetMap = {};
    if (state.selected != null) {
      for (var i = 0; i < state.legalForSelected.length; i++) {
        var m = state.legalForSelected[i];
        targetMap[m.to] = !!m.captured;
      }
    }
    var html = '';
    for (var vy = 0; vy < 8; vy++) {
      for (var vx = 0; vx < 8; vx++) {
        var sq = realSquare(vx, vy);
        var r = sq >> 3, f = sq & 7;
        var light = ((r + f) & 1) === 0;
        var pc = st.board[sq];
        var cls = 'sq ' + (light ? 'light' : 'dark');
        if (state.selected === sq) cls += ' sel';
        if (last && last.from === sq) cls += ' last-from';
        if (last && last.to === sq) cls += ' last-to';
        if (Object.prototype.hasOwnProperty.call(targetMap, sq)) cls += targetMap[sq] ? ' cap' : ' move';
        if (checkSq === sq) cls += ' check';
        var mark = '';
        if (state.showHints && pc && !state.over) {
          var enemy = st.turn === 'w' ? 'b' : 'w';
          if (C.colorOf(pc) === st.turn) {
            if (C.isAttacked(st, sq, enemy)) mark = '<span class="mark threat"></span>';
          } else if (C.isAttacked(st, sq, st.turn)) {
            mark = '<span class="mark capturable"></span>';
          }
        }
        var inner = '';
        if (vx === 0) inner += '<span class="coord rank">' + (8 - r) + '</span>';
        if (vy === 7) inner += '<span class="coord file">' + FILES[f] + '</span>';
        if (mark) inner += mark;
        if (pc) {
          inner += '<span class="piece ' + (C.colorOf(pc) === 'w' ? 'w' : 'b') + '">' + GLYPH[pc.toLowerCase()] + '</span>';
        }
        html += '<div class="' + cls + '" data-sq="' + sq + '">' + inner + '</div>';
      }
    }
    boardEl.innerHTML = html;
    arrowsEl.innerHTML = bestArrowHtml();
  }

  // ------------------------------------------------------------ analysis / UI

  function analyze() {
    if (state.over) { state.best = null; renderBoard(); updateUI(); return; }
    var depth = state.deep ? 3 : 2;
    var t0 = (window.performance && performance.now) ? performance.now() : Date.now();
    var res = C.bestMove(state.st, depth);
    var t1 = (window.performance && performance.now) ? performance.now() : Date.now();
    state.best = res;
    state.bestMs = Math.round(t1 - t0);
    renderBoard();
    updateUI();
  }

  function evalSummary() {
    var st = state.st;
    if (!state.best) return { text: '—', pct: 50, cls: '' };
    var sc = state.best.score;
    var turn = st.turn;
    var pct = C.winPctWhite(sc, turn);
    var text, cls = '';
    if (Math.abs(sc) > C.MATE - 1000) {
      var plies = C.MATE - Math.abs(sc);
      var moves = Math.ceil(plies / 2);
      var side = sc > 0 ? turn : (turn === 'w' ? 'b' : 'w');
      text = t('sim.eval.mateIn', { n: moves, side: sideName(side) });
      cls = side === 'w' ? 'white' : 'black';
    } else {
      var whiteCp = turn === 'w' ? sc : -sc;
      var pawns = whiteCp / 100;
      var side2 = pawns >= 0 ? 'w' : 'b';
      var num = '\u2066' + (pawns >= 0 ? '+' : '−') + Math.abs(pawns).toFixed(2) + '\u2069';
      text = Math.abs(pawns) < 0.02
        ? t('sim.eval.equal')
        : t('sim.eval.adv', { score: num, side: sideName(side2) });
      cls = pawns >= 0 ? 'white' : 'black';
    }
    return { text: text, pct: pct, cls: cls };
  }

  function renderMoveList() {
    if (!state.history.length) {
      moveListEl.innerHTML = '<div class="ml-empty">' + t('sim.ml.empty') + '</div>';
      return;
    }
    var html = '';
    var openRow = false;
    for (var i = 0; i < state.history.length; i++) {
      var h = state.history[i];
      if (h.color === 'w') {
        if (openRow) html += '</div>';
        html += '<div class="ml-row"><span class="ml-num">' + h.num + '.</span><span class="ml-white">' + h.san + '</span>';
        openRow = true;
      } else {
        if (!openRow) {
          html += '<div class="ml-row"><span class="ml-num">' + h.num + '…</span><span class="ml-white ml-empty-cell">…</span>';
          openRow = true;
        }
        html += '<span class="ml-black">' + h.san + '</span>';
      }
    }
    if (openRow) html += '</div>';
    moveListEl.innerHTML = html;
    moveListEl.scrollTop = moveListEl.scrollHeight;
  }

  function updateUI() {
    var st = state.st;
    // status
    var status;
    if (state.over) {
      status = state.over.kind === 'mate'
        ? t('sim.status.mate', { side: sideName(state.over.winner) })
        : t('sim.status.stalemate');
    } else if (state.thinking) {
      status = t('sim.status.thinking');
    } else if (state.engineBlack) {
      status = st.turn === 'w' ? t('sim.status.yourTurn') : t('sim.status.blackToMove');
    } else {
      status = t('sim.status.turn', { side: sideName(st.turn) });
    }
    statusTextEl.textContent = status;
    statusTextEl.className = 'status-text' + (state.over ? ' over' : '');

    // eval
    var ev = evalSummary();
    evalWhiteEl.style.height = ev.pct.toFixed(1) + '%';
    evalTextEl.textContent = ev.text;
    evalTextEl.className = 'eval-text ' + ev.cls;

    // best move + coord
    if (state.best && !state.over) {
      var san = C.sanForMove(st, state.best.move);
      bestTextEl.textContent = san;
      var uci = C.moveToUci(state.best.move);
      var dir = uci.length >= 4 ? (uci.slice(0, 2) + '→' + uci.slice(2, 4) + uci.slice(4).toUpperCase()) : '—';
      coordChipEl.textContent = '⌖ ' + dir;
      bestMetaEl.textContent = t('sim.meta.search', { d: state.deep ? 3 : 2, ms: state.bestMs });
    } else if (state.over) {
      bestTextEl.textContent = '—';
      coordChipEl.textContent = '⌖ —';
      bestMetaEl.textContent = state.over.kind === 'mate' ? t('sim.meta.over') : t('sim.meta.stalemate');
    } else {
      bestTextEl.textContent = state.thinking ? '…' : '—';
      coordChipEl.textContent = '⌖ …';
      bestMetaEl.textContent = state.thinking ? t('sim.meta.thinking') : '';
    }

    fenTextEl.textContent = C.toFen(st);
    renderMoveList();
  }

  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(function () { toastEl.classList.remove('show'); }, 1800);
  }

  // ------------------------------------------------------------ moves & flow

  function applyMove(mv) {
    var st = state.st;
    var item = {
      mv: mv,
      san: C.sanForMove(st, mv),
      fenBefore: C.toFen(st),
      color: st.turn,
      num: st.fullmove
    };
    state.history.push(item);
    state.st = C.makeMove(st, mv);
    state.selected = null;
    state.legalForSelected = [];
    afterMove();
  }

  function afterMove() {
    state.best = null;
    state.over = null;
    var st = state.st;
    var legal = C.legalMoves(st);
    if (!legal.length) {
      var kp = C.findKing(st, st.turn);
      var inCheck = kp >= 0 && C.isAttacked(st, kp, st.turn === 'w' ? 'b' : 'w');
      state.over = inCheck
        ? { kind: 'mate', winner: st.turn === 'w' ? 'b' : 'w' }
        : { kind: 'stalemate' };
      state.thinking = false;
      renderBoard();
      updateUI();
      return;
    }
    renderBoard();
    if (state.engineBlack && st.turn === 'b') {
      state.thinking = true;
      updateUI();
      var tok = ++state.token;
      setTimeout(function () {
        if (tok !== state.token || state.over) return;
        var res = C.bestMove(state.st, state.deep ? 3 : 2);
        state.thinking = false;
        if (res) applyMove(res.move);
        else { renderBoard(); updateUI(); }
      }, 300);
      return;
    }
    analyze();
  }

  function selectSquare(sq) {
    var st = state.st;
    var pc = st.board[sq];
    if (pc && C.colorOf(pc) === st.turn) {
      state.selected = sq;
      state.legalForSelected = C.legalMoves(st).filter(function (m) { return m.from === sq; });
    } else {
      state.selected = null;
      state.legalForSelected = [];
    }
    renderBoard();
  }

  function openPromo(cands) {
    var color = state.st.turn;
    promoEl.hidden = false;
    var html = '<div class="promo-inner"><div class="promo-title">' + t('sim.promo.title') + '</div><div class="promo-row">';
    ['q', 'r', 'b', 'n'].forEach(function (p) {
      html += '<button type="button" class="promo-btn ' + color + '" data-promo="' + p + '">' + GLYPH[p] + '</button>';
    });
    html += '</div><button type="button" class="promo-cancel">' + t('sim.promo.cancel') + '</button></div>';
    promoEl.innerHTML = html;
    promoEl.onclick = function (e) {
      var b = e.target.closest ? e.target.closest('[data-promo]') : null;
      if (b) {
        var p = b.getAttribute('data-promo');
        var mv = cands.filter(function (m) { return m.promotion === p; })[0];
        promoEl.hidden = true;
        promoEl.innerHTML = '';
        if (mv) applyMove(mv);
      } else if ((e.target.closest && e.target.closest('.promo-cancel')) || e.target === promoEl) {
        promoEl.hidden = true;
        promoEl.innerHTML = '';
      }
    };
  }

  function onSquareClick(sq) {
    if (state.over || state.thinking) return;
    if (state.engineBlack && state.st.turn === 'b') return;
    if (state.selected != null) {
      var cands = state.legalForSelected.filter(function (m) { return m.to === sq; });
      if (cands.length) {
        if (cands.length > 1 && cands[0].promotion) { openPromo(cands); return; }
        applyMove(cands[0]);
        return;
      }
    }
    selectSquare(sq);
  }

  function newGame(fen) {
    state.token++;
    state.startFen = fen;
    state.st = C.parseFen(fen);
    state.history = [];
    state.selected = null;
    state.legalForSelected = [];
    state.over = null;
    state.thinking = false;
    state.best = null;
    promoEl.hidden = true;
    promoEl.innerHTML = '';
    renderBoard();
    updateUI();
    if (state.engineBlack && state.st.turn === 'b') {
      afterMove();
    } else {
      setTimeout(analyze, 20);
    }
  }

  function undo() {
    if (!state.history.length) return;
    state.token++;
    state.thinking = false;
    function popOne() {
      var h = state.history.pop();
      state.st = C.parseFen(h.fenBefore);
    }
    popOne();
    if (state.engineBlack && state.st.turn === 'b' && state.history.length) popOne();
    state.over = null;
    state.selected = null;
    state.legalForSelected = [];
    state.best = null;
    renderBoard();
    updateUI();
    if (state.engineBlack && state.st.turn === 'b') afterMove();
    else setTimeout(analyze, 10);
  }

  function copyFen() {
    var fen = C.toFen(state.st);
    function done() { showToast(t('sim.toast.copied')); }
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = fen;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); done(); } catch (e2) { showToast(t('sim.toast.copyManual')); }
      document.body.removeChild(ta);
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(fen).then(done, fallback);
      } else fallback();
    } catch (e) { fallback(); }
  }

  // ------------------------------------------------------------ decorative

  function renderDecorative(el, fen) {
    if (!el) return;
    var st = C.parseFen(fen);
    var html = '';
    for (var r = 0; r < 8; r++) {
      for (var f = 0; f < 8; f++) {
        var pc = st.board[r * 8 + f];
        var light = ((r + f) & 1) === 0;
        html += '<div class="sq ' + (light ? 'light' : 'dark') + '">' +
          (pc ? '<span class="piece ' + (C.colorOf(pc) === 'w' ? 'w' : 'b') + '">' + GLYPH[pc.toLowerCase()] + '</span>' : '') +
          '</div>';
      }
    }
    el.innerHTML = html;
  }

  // ------------------------------------------------------------ story (scroll-driven live game)

  var STORY_MOVES = [
    { uci: 'e2e4', score: { type: 'cp', white: 32 } },
    { uci: 'e7e5', score: { type: 'cp', white: 28 } },
    { uci: 'g1f3', score: { type: 'cp', white: 41 } },
    { uci: 'd7d6', score: { type: 'cp', white: 63 } },
    { uci: 'f1c4', score: { type: 'cp', white: 79 } },
    { uci: 'c8g4', score: { type: 'cp', white: 88 } },
    { uci: 'b1c3', score: { type: 'cp', white: 112 } },
    { uci: 'g7g6', score: { type: 'cp', white: 340 } },
    { uci: 'f3e5', score: { type: 'mate', moves: 2 } },
    { uci: 'g4d1', score: { type: 'mate', moves: 2 } },
    { uci: 'c4f7', score: { type: 'mate', moves: 1 }, phase: 'check' },
    { uci: 'e8e7', score: { type: 'mate', moves: 1 } },
    { uci: 'c3d5', score: { type: 'mateover' }, phase: 'mate' }
  ];

  var story = {
    enabled: false,
    steps: [],
    positions: [],
    active: -1,
    els: {},
    ghostTimer: null
  };

  function scoreText(sc) {
    if (!sc) return '0.00';
    if (sc.type === 'cp') {
      var p = sc.white / 100;
      return (p > 0 ? '+' : (p < 0 ? '−' : '')) + Math.abs(p).toFixed(2);
    }
    if (sc.type === 'mate') return '+M' + sc.moves;
    return '1\u20130';
  }

  function scoreClass(sc) {
    if (!sc) return '';
    if (sc.type === 'mate' || sc.type === 'mateover') return 'mate';
    if (sc.white > 15) return 'white';
    if (sc.white < -15) return 'black';
    return '';
  }

  function storyPct(sc) {
    if (!sc) return 50;
    if (sc.type === 'mate') return 100;
    if (sc.type === 'mateover') return 100;
    var cp = Math.max(-2000, Math.min(2000, sc.white));
    return C.winPctWhite(cp, 'w');
  }

  function prepareStory() {
    var st = C.parseFen(C.START_FEN);
    story.positions = [st];
    story.steps = [{
      index: 0, uci: 'e2e4', san: '', from: -1, to: -1,
      score: { type: 'cp', white: 0 }, phase: 'analyse', fen: C.toFen(st)
    }];
    for (var i = 0; i < STORY_MOVES.length; i++) {
      var cfg = STORY_MOVES[i];
      var legal = C.legalMoves(st);
      var mv = null;
      for (var j = 0; j < legal.length; j++) {
        if (C.moveToUci(legal[j]) === cfg.uci) { mv = legal[j]; break; }
      }
      if (!mv) break;
      var san = C.sanForMove(st, mv);
      st = C.makeMove(st, mv);
      story.positions.push(st);
      story.steps.push({
        index: i + 1, uci: cfg.uci, san: san, from: mv.from, to: mv.to,
        score: cfg.score, phase: cfg.phase || 'analyse', fen: C.toFen(st)
      });
    }
  }

  function buildStorySteps() {
    if (!story.enabled || !story.els.steps) return;
    var total = story.steps.length - 1;
    var html = '';
    for (var i = 0; i < story.steps.length; i++) {
      var s = story.steps[i];
      var cls = scoreClass(s.score);
      var no = ('0' + i).slice(-2) + ' / ' + ('0' + total).slice(-2);
      html += '<article class="story-step' + (i === story.active ? ' active' : '') + '" data-step="' + i + '">' +
        '<div class="ss-no">' + no + '</div>' +
        (i === 0
          ? '<div class="ss-move plain">' + t('story.s0.move') + '</div>'
          : '<div class="ss-move">' + s.san + '</div>') +
        '<h3>' + t('story.s' + i + '.t') + '</h3>' +
        '<p>' + t('story.s' + i + '.d') + '</p>' +
        '<span class="ss-score ' + cls + '">' + scoreText(s.score) + '</span>' +
        '</article>';
    }
    story.els.steps.innerHTML = html;
  }

  function clearStoryGhost() {
    if (story.ghostTimer) { clearTimeout(story.ghostTimer); story.ghostTimer = null; }
    if (story.els.wrap) {
      var ghosts = story.els.wrap.querySelectorAll('.story-ghost');
      for (var i = 0; i < ghosts.length; i++) ghosts[i].parentNode.removeChild(ghosts[i]);
    }
    if (story.els.board) {
      var entering = story.els.board.querySelectorAll('.piece.enter');
      for (var j = 0; j < entering.length; j++) entering[j].classList.remove('enter');
    }
  }

  function renderStoryBoard(index, animate) {
    if (!story.enabled) return;
    clearStoryGhost();
    var st = story.positions[index];
    if (!st) return;
    var step = story.steps[index];
    var checkSq = checkedKingSq(st);
    var html = '';
    for (var r = 0; r < 8; r++) {
      for (var f = 0; f < 8; f++) {
        var sq = r * 8 + f;
        var light = ((r + f) & 1) === 0;
        var pc = st.board[sq];
        var cls = 'sq ' + (light ? 'light' : 'dark');
        if (index > 0 && step.from === sq) cls += ' last-from';
        if (index > 0 && step.to === sq) cls += ' last-to';
        if (checkSq === sq) cls += ' check';
        var inner = '';
        if (pc) {
          var enter = animate && index > 0 && sq === step.to ? ' enter' : '';
          inner = '<span class="piece ' + (C.colorOf(pc) === 'w' ? 'w' : 'b') + enter + '">' + GLYPH[pc.toLowerCase()] + '</span>';
        }
        html += '<div class="' + cls + '" data-sq="' + sq + '">' + inner + '</div>';
      }
    }
    story.els.board.innerHTML = html;

    // arrow: step 0 shows the suggested e2→e4, later steps show the move played
    var arrowHtml;
    if (index === 0) {
      arrowHtml = arrowMarkup(C.parseSquare('e2'), C.parseSquare('e4'), '#3ddc97', 0.85, false);
    } else {
      var col = step.phase === 'mate' ? '#f6c453' : (step.phase === 'check' ? '#f6c453' : '#3ddc97');
      arrowHtml = arrowMarkup(step.from, step.to, col, 0.88, false);
    }
    story.els.arrows.innerHTML = arrowHtml;

    if (story.els.mate) {
      var isMate = step.phase === 'mate';
      story.els.mate.classList.toggle('show', isMate);
    }

    // sliding ghost piece for forward steps
    if (animate && index > 0 && step.from >= 0 && step.to >= 0 && story.els.wrap && !reducedMotion()) {
      var pcAfter = st.board[step.to];
      if (pcAfter) {
        var ff = step.from & 7, fr = step.from >> 3, tf = step.to & 7, tr = step.to >> 3;
        var ghost = document.createElement('span');
        ghost.className = 'story-ghost ' + (C.colorOf(pcAfter) === 'w' ? 'w' : 'b');
        ghost.textContent = GLYPH[pcAfter.toLowerCase()];
        ghost.style.left = (tf * 12.5) + '%';
        ghost.style.top = (tr * 12.5) + '%';
        ghost.style.transform = 'translate(' + ((ff - tf) * 100) + '%,' + ((fr - tr) * 100) + '%)';
        story.els.wrap.appendChild(ghost);
        void ghost.offsetWidth; // commit the start position before transitioning
        ghost.style.transform = 'translate(0,0)';
        story.ghostTimer = setTimeout(clearStoryGhost, 320);
      }
    }
  }

  function updateStoryHud(index) {
    if (!story.enabled) return;
    var step = story.steps[index];
    if (!step) return;
    var els = story.els;
    var phaseKey = 'story.phase.' + step.phase;
    if (els.phase) {
      els.phase.textContent = t(phaseKey);
      els.phase.className = 'story-phase' + (step.phase === 'check' ? ' check' : (step.phase === 'mate' ? ' mate' : ''));
    }
    if (els.score) {
      els.score.textContent = scoreText(step.score);
      els.score.className = 'story-score-num ' + scoreClass(step.score);
    }
    if (els.evalFill) els.evalFill.style.width = storyPct(step.score).toFixed(1) + '%';
    if (els.move) {
      els.move.textContent = index === 0
        ? '⌖ e2→e4'
        : '⌖ ' + C.squareName(step.from) + '→' + C.squareName(step.to);
    }
    if (els.best) els.best.textContent = index === 0 ? 'e4' : step.san;
    if (els.ply) els.ply.textContent = index + ' / ' + (story.steps.length - 1);
  }

  function setStoryActive(index, instant) {
    if (!story.enabled) return;
    index = Math.max(0, Math.min(story.steps.length - 1, index));
    if (index === story.active && !instant) return;
    var prev = story.active;
    story.active = index;
    var nodes = story.els.steps ? story.els.steps.querySelectorAll('.story-step') : [];
    for (var i = 0; i < nodes.length; i++) {
      nodes[i].classList.toggle('active', i === index);
    }
    updateStoryHud(index);
    renderStoryBoard(index, !instant && prev >= 0 && index === prev + 1);
  }

  function storyIndexAtScroll() {
    if (!story.enabled || !story.els.steps) return 0;
    var nodes = story.els.steps.querySelectorAll('.story-step');
    var mid = window.innerHeight * 0.52;
    var idx = 0;
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].getBoundingClientRect().top <= mid) idx = i; else break;
    }
    return idx;
  }

  function initStory() {
    story.els.board = $('#storyBoard');
    story.els.arrows = $('#storyArrows');
    story.els.wrap = $('#storyBoardWrap');
    story.els.mate = $('#storyMate');
    story.els.steps = $('#storySteps');
    story.els.phase = $('#storyPhase');
    story.els.score = $('#storyScore');
    story.els.evalFill = $('#storyEvalFill');
    story.els.move = $('#storyMove');
    story.els.best = $('#storyBest');
    story.els.ply = $('#storyPly');
    if (!story.els.board || !story.els.steps) return;
    prepareStory();
    story.enabled = true;
    buildStorySteps();
    setStoryActive(0, true);
  }

  function refreshLanguage() {
    if (promoEl && !promoEl.hidden) {
      promoEl.hidden = true;
      promoEl.innerHTML = '';
    }
    if (story.enabled) {
      buildStorySteps();
      setStoryActive(story.active < 0 ? 0 : story.active, true);
    }
    if (boardEl) {
      renderBoard();
      updateUI();
    }
  }

  // ------------------------------------------------------------ wiring

  function init() {
    boardEl = $('#board');
    arrowsEl = $('#arrows');
    promoEl = $('#promo');
    evalWhiteEl = $('#evalWhite');
    evalTextEl = $('#evalText');
    bestTextEl = $('#bestText');
    bestMetaEl = $('#bestMeta');
    coordChipEl = $('#coordChip');
    statusTextEl = $('#statusText');
    fenTextEl = $('#fenText');
    moveListEl = $('#moveList');
    engineToggle = $('#engineToggle');
    hintsToggle = $('#hintsToggle');
    deepToggle = $('#deepToggle');
    presetSelect = $('#presetSelect');
    toastEl = $('#toast');
    if (!boardEl) return;

    boardEl.addEventListener('click', function (e) {
      var el = e.target.closest ? e.target.closest('.sq') : null;
      if (!el) return;
      var sq = parseInt(el.getAttribute('data-sq'), 10);
      if (!isNaN(sq)) onSquareClick(sq);
    });

    $('#btnNew').addEventListener('click', function () { newGame(state.startFen); });
    $('#btnUndo').addEventListener('click', undo);
    $('#btnFlip').addEventListener('click', function () {
      state.flipped = !state.flipped;
      renderBoard();
    });
    $('#btnCopy').addEventListener('click', copyFen);

    var langBtn = $('#langBtn');
    if (langBtn && I18N) {
      langBtn.addEventListener('click', function () {
        I18N.apply(I18N.getLang() === 'ar' ? 'en' : 'ar');
      });
    }

    engineToggle.checked = state.engineBlack;
    hintsToggle.checked = state.showHints;
    deepToggle.checked = state.deep;

    engineToggle.addEventListener('change', function () {
      state.engineBlack = !!engineToggle.checked;
      if (!state.engineBlack) {
        state.token++;
        state.thinking = false;
        renderBoard();
        if (state.over) updateUI(); else analyze();
      } else if (!state.over && state.st.turn === 'b' && !state.thinking) {
        afterMove();
      }
    });
    hintsToggle.addEventListener('change', function () {
      state.showHints = !!hintsToggle.checked;
      renderBoard();
    });
    deepToggle.addEventListener('change', function () {
      state.deep = !!deepToggle.checked;
      if (!state.over && !state.thinking && !(state.engineBlack && state.st.turn === 'b')) analyze();
    });
    presetSelect.addEventListener('change', function () {
      var fen = PRESETS[presetSelect.value] || C.START_FEN;
      newGame(fen);
    });

    // hero decorative board
    renderDecorative($('#heroBoard'), 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    var heroSvg = $('#heroArrows');
    if (heroSvg) {
      var e2 = C.parseSquare('e2'), e4 = C.parseSquare('e4');
      heroSvg.innerHTML = arrowMarkup(e2, e4, '#3ddc97', 0.9, false);
    }

    initStory();
    newGame(C.START_FEN);

    if (I18N) {
      I18N.onChange(refreshLanguage);
      I18N.apply();
    }

    // scroll reveal
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting) {
            en.target.classList.add('in');
            io.unobserve(en.target);
          }
        });
      }, { threshold: 0.1, rootMargin: '0px 0px -40px 0px' });
      document.querySelectorAll('.reveal').forEach(function (el) { io.observe(el); });
    } else {
      document.querySelectorAll('.reveal').forEach(function (el) { el.classList.add('in'); });
    }

    // header shadow + scroll-driven story
    var header = $('.site-header');
    var ticking = false;
    function applyScroll() {
      if (header) header.classList.toggle('scrolled', window.scrollY > 12);
      if (story.enabled) setStoryActive(storyIndexAtScroll(), false);
    }
    function onScroll() {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(function () {
        ticking = false;
        applyScroll();
      });
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', function () {
      if (story.enabled) setStoryActive(storyIndexAtScroll(), true);
    });
    applyScroll();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
