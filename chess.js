/* chess.js — compact legal chess core for the ChessAssist demo site.
   Pure JS, no dependencies. Not Stockfish: the real device library embeds
   Stockfish 18; this browser demo uses a small negamax search (depth 2-3)
   so the page stays self-contained and works offline. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CAChess = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var FILE_LETTERS = 'abcdefgh';
  var START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  var KNIGHT = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
  var BISHOP = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  var ROOK = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  var KING = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  var PROMO = ['q', 'r', 'b', 'n'];
  var MATE = 100000;

  function onBoard(r, f) { return r >= 0 && r < 8 && f >= 0 && f < 8; }
  function colorOf(pc) { return pc === pc.toUpperCase() ? 'w' : 'b'; }
  function other(c) { return c === 'w' ? 'b' : 'w'; }
  function squareName(sq) { return FILE_LETTERS[sq & 7] + (8 - (sq >> 3)); }
  function parseSquare(name) {
    if (!name || name.length < 2) return -1;
    var f = FILE_LETTERS.indexOf(name[0]);
    var rank = parseInt(name[1], 10);
    if (f < 0 || !(rank >= 1 && rank <= 8)) return -1;
    return (8 - rank) * 8 + f;
  }

  function parseFen(fen) {
    var parts = String(fen || START_FEN).trim().split(/\s+/);
    var board = new Array(64).fill('');
    var r = 0;
    var rows = parts[0].split('/');
    for (var i = 0; i < rows.length && r < 8; i++, r++) {
      var f = 0;
      for (var j = 0; j < rows[i].length; j++) {
        var ch = rows[i][j];
        if (ch >= '1' && ch <= '8') f += parseInt(ch, 10);
        else if (f < 8) { board[r * 8 + f] = ch; f++; }
      }
    }
    var cast = { K: false, Q: false, k: false, q: false };
    if (parts[2] && parts[2] !== '-') {
      for (var c = 0; c < parts[2].length; c++) {
        if (Object.prototype.hasOwnProperty.call(cast, parts[2][c])) cast[parts[2][c]] = true;
      }
    }
    var ep = (parts[3] && parts[3] !== '-') ? parseSquare(parts[3]) : -1;
    return {
      board: board,
      turn: parts[1] === 'b' ? 'b' : 'w',
      cast: cast,
      ep: ep,
      halfmove: parseInt(parts[4] || '0', 10) || 0,
      fullmove: parseInt(parts[5] || '1', 10) || 1
    };
  }

  function toFen(st) {
    var rows = [];
    for (var r = 0; r < 8; r++) {
      var s = '', empty = 0;
      for (var f = 0; f < 8; f++) {
        var p = st.board[r * 8 + f];
        if (!p) empty++;
        else { if (empty) { s += empty; empty = 0; } s += p; }
      }
      if (empty) s += empty;
      rows.push(s);
    }
    var cast = (st.cast.K ? 'K' : '') + (st.cast.Q ? 'Q' : '') + (st.cast.k ? 'k' : '') + (st.cast.q ? 'q' : '');
    if (!cast) cast = '-';
    var ep = st.ep >= 0 ? squareName(st.ep) : '-';
    return rows.join('/') + ' ' + st.turn + ' ' + cast + ' ' + ep + ' ' + st.halfmove + ' ' + st.fullmove;
  }

  function findKing(st, color) {
    var k = color === 'w' ? 'K' : 'k';
    for (var sq = 0; sq < 64; sq++) if (st.board[sq] === k) return sq;
    return -1;
  }

  function isAttacked(st, sq, by) {
    var b = st.board;
    var r = sq >> 3, f = sq & 7;
    // pawns: a white pawn on (r+1, f±1) attacks upward into (r,f)
    var pr = by === 'w' ? r + 1 : r - 1;
    var pawn = by === 'w' ? 'P' : 'p';
    for (var df = -1; df <= 1; df += 2) {
      var ff = f + df;
      if (ff >= 0 && ff < 8 && pr >= 0 && pr < 8 && b[pr * 8 + ff] === pawn) return true;
    }
    var kn = by === 'w' ? 'N' : 'n';
    for (var i = 0; i < KNIGHT.length; i++) {
      var rr = r + KNIGHT[i][0], fk = f + KNIGHT[i][1];
      if (onBoard(rr, fk) && b[rr * 8 + fk] === kn) return true;
    }
    var kg = by === 'w' ? 'K' : 'k';
    for (var j = 0; j < KING.length; j++) {
      var rk = r + KING[j][0], fg = f + KING[j][1];
      if (onBoard(rk, fg) && b[rk * 8 + fg] === kg) return true;
    }
    var rookQ = by === 'w' ? ['R', 'Q'] : ['r', 'q'];
    for (var a = 0; a < ROOK.length; a++) {
      var dr = ROOK[a][0], dc = ROOK[a][1];
      var sr = r + dr, sf = f + dc;
      while (onBoard(sr, sf)) {
        var pc = b[sr * 8 + sf];
        if (pc) { if (rookQ.indexOf(pc) >= 0) return true; break; }
        sr += dr; sf += dc;
      }
    }
    var bishopQ = by === 'w' ? ['B', 'Q'] : ['b', 'q'];
    for (var d = 0; d < BISHOP.length; d++) {
      var br = BISHOP[d][0], bc = BISHOP[d][1];
      var tr = r + br, tf = f + bc;
      while (onBoard(tr, tf)) {
        var bp = b[tr * 8 + tf];
        if (bp) { if (bishopQ.indexOf(bp) >= 0) return true; break; }
        tr += br; tf += bc;
      }
    }
    return false;
  }

  function pseudoMoves(st) {
    var color = st.turn;
    var enemy = other(color);
    var b = st.board;
    var moves = [];
    for (var sq = 0; sq < 64; sq++) {
      var pc = b[sq];
      if (!pc || colorOf(pc) !== color) continue;
      var r = sq >> 3, f = sq & 7, t = pc.toLowerCase();
      if (t === 'p') {
        var dir = color === 'w' ? -1 : 1;
        var startRow = color === 'w' ? 6 : 1;
        var promoRow = color === 'w' ? 0 : 7;
        var r1 = r + dir;
        if (onBoard(r1, f) && !b[r1 * 8 + f]) {
          var to1 = r1 * 8 + f;
          if (r1 === promoRow) {
            for (var pi = 0; pi < PROMO.length; pi++) moves.push({ from: sq, to: to1, captured: '', promotion: PROMO[pi] });
          } else {
            moves.push({ from: sq, to: to1, captured: '', promotion: null });
            var r2 = r + 2 * dir;
            if (r === startRow && onBoard(r2, f) && !b[r2 * 8 + f]) {
              moves.push({ from: sq, to: r2 * 8 + f, captured: '', promotion: null, double: true });
            }
          }
        }
        for (var df = -1; df <= 1; df += 2) {
          var fc = f + df;
          if (!onBoard(r1, fc)) continue;
          var tcap = r1 * 8 + fc;
          var tp = b[tcap];
          if (tp && colorOf(tp) === enemy) {
            if (r1 === promoRow) {
              for (var pj = 0; pj < PROMO.length; pj++) moves.push({ from: sq, to: tcap, captured: tp, promotion: PROMO[pj] });
            } else {
              moves.push({ from: sq, to: tcap, captured: tp, promotion: null });
            }
          } else if (!tp && st.ep === tcap) {
            moves.push({ from: sq, to: tcap, captured: color === 'w' ? 'p' : 'P', promotion: null, ep: true });
          }
        }
      } else if (t === 'n' || t === 'k') {
        var offs = t === 'n' ? KNIGHT : KING;
        for (var oi = 0; oi < offs.length; oi++) {
          var nr = r + offs[oi][0], nf = f + offs[oi][1];
          if (!onBoard(nr, nf)) continue;
          var nto = nr * 8 + nf, np = b[nto];
          if (!np || colorOf(np) === enemy) moves.push({ from: sq, to: nto, captured: np || '', promotion: null });
        }
      } else {
        var dirs = t === 'b' ? BISHOP : (t === 'r' ? ROOK : KING);
        for (var di = 0; di < dirs.length; di++) {
          var wr = r + dirs[di][0], wf = f + dirs[di][1];
          while (onBoard(wr, wf)) {
            var wto = wr * 8 + wf, wp = b[wto];
            if (!wp) moves.push({ from: sq, to: wto, captured: '', promotion: null });
            else { if (colorOf(wp) === enemy) moves.push({ from: sq, to: wto, captured: wp, promotion: null }); break; }
            wr += dirs[di][0]; wf += dirs[di][1];
          }
        }
      }
    }
    // castling
    var home = color === 'w' ? 7 : 0;
    var ksq = home * 8 + 4;
    var kpc = color === 'w' ? 'K' : 'k';
    var rpc = color === 'w' ? 'R' : 'r';
    if (b[ksq] === kpc) {
      var kRight = color === 'w' ? st.cast.K : st.cast.k;
      var qRight = color === 'w' ? st.cast.Q : st.cast.q;
      if (kRight && b[home * 8 + 7] === rpc && !b[home * 8 + 5] && !b[home * 8 + 6] &&
          !isAttacked(st, ksq, enemy) && !isAttacked(st, home * 8 + 5, enemy) && !isAttacked(st, home * 8 + 6, enemy)) {
        moves.push({ from: ksq, to: home * 8 + 6, captured: '', promotion: null, castle: 'K' });
      }
      if (qRight && b[home * 8 + 0] === rpc && !b[home * 8 + 3] && !b[home * 8 + 2] && !b[home * 8 + 1] &&
          !isAttacked(st, ksq, enemy) && !isAttacked(st, home * 8 + 3, enemy) && !isAttacked(st, home * 8 + 2, enemy)) {
        moves.push({ from: ksq, to: home * 8 + 2, captured: '', promotion: null, castle: 'Q' });
      }
    }
    return moves;
  }

  function makeMove(st, mv) {
    var b = st.board.slice();
    var n = {
      board: b,
      turn: other(st.turn),
      cast: { K: st.cast.K, Q: st.cast.Q, k: st.cast.k, q: st.cast.q },
      ep: -1,
      halfmove: st.halfmove + 1,
      fullmove: st.fullmove + (st.turn === 'b' ? 1 : 0)
    };
    var pc = b[mv.from];
    var color = colorOf(pc);
    var t = pc.toLowerCase();
    b[mv.from] = '';
    if (mv.ep) b[mv.to + (color === 'w' ? 8 : -8)] = '';
    b[mv.to] = mv.promotion ? (color === 'w' ? mv.promotion.toUpperCase() : mv.promotion) : pc;
    if (mv.castle) {
      var row = mv.from >> 3;
      if (mv.castle === 'K') { b[row * 8 + 5] = b[row * 8 + 7]; b[row * 8 + 7] = ''; }
      else { b[row * 8 + 3] = b[row * 8 + 0]; b[row * 8 + 0] = ''; }
    }
    if (t === 'k') { if (color === 'w') { n.cast.K = false; n.cast.Q = false; } else { n.cast.k = false; n.cast.q = false; } }
    if (mv.from === 63 || mv.to === 63) n.cast.K = false;
    if (mv.from === 56 || mv.to === 56) n.cast.Q = false;
    if (mv.from === 7 || mv.to === 7) n.cast.k = false;
    if (mv.from === 0 || mv.to === 0) n.cast.q = false;
    if (mv.double) n.ep = mv.to + (color === 'w' ? 8 : -8);
    if (t === 'p' || mv.captured) n.halfmove = 0;
    return n;
  }

  function legalMoves(st) {
    var color = st.turn, enemy = other(color);
    var pseudo = pseudoMoves(st), out = [];
    for (var i = 0; i < pseudo.length; i++) {
      var mv = pseudo[i];
      var n = makeMove(st, mv);
      var kp = findKing(n, color);
      if (kp < 0 || !isAttacked(n, kp, enemy)) out.push(mv);
    }
    return out;
  }

  function checkSuffix(st, mv) {
    var n = makeMove(st, mv);
    var kp = findKing(n, n.turn);
    if (kp < 0) return '';
    var mover = other(n.turn);
    if (!isAttacked(n, kp, mover)) return '';
    return legalMoves(n).length ? '+' : '#';
  }

  function sanForMove(st, mv) {
    if (mv.castle) return (mv.castle === 'K' ? 'O-O' : 'O-O-O') + checkSuffix(st, mv);
    var pc = st.board[mv.from], t = pc.toLowerCase(), s = '';
    if (t !== 'p') {
      s += t.toUpperCase();
      var legal = legalMoves(st);
      var rivals = [];
      for (var i = 0; i < legal.length; i++) {
        var m = legal[i];
        if (m.to === mv.to && m.from !== mv.from && st.board[m.from].toLowerCase() === t &&
            (m.promotion || null) === (mv.promotion || null)) rivals.push(m);
      }
      if (rivals.length) {
        var sameFile = false, sameRank = false;
        for (var j = 0; j < rivals.length; j++) {
          if ((rivals[j].from & 7) === (mv.from & 7)) sameFile = true;
          if ((rivals[j].from >> 3) === (mv.from >> 3)) sameRank = true;
        }
        if (!sameFile) s += FILE_LETTERS[mv.from & 7];
        else if (!sameRank) s += String(8 - (mv.from >> 3));
        else s += squareName(mv.from);
      }
    } else if (mv.captured) {
      s += FILE_LETTERS[mv.from & 7];
    }
    if (mv.captured) s += 'x';
    s += squareName(mv.to);
    if (mv.promotion) s += '=' + mv.promotion.toUpperCase();
    return s + checkSuffix(st, mv);
  }

  function moveToUci(mv) {
    return squareName(mv.from) + squareName(mv.to) + (mv.promotion || '');
  }

  var VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
  // pawn advancement by board row (white POV; row 0 = rank 8). Mirrored for black.
  var PAWN_RANK = [0, 70, 45, 25, 12, 4, 0, 0];

  // White-POV static evaluation in centipawns: material + light placement
  // bonuses (advanced/central pawns, centralised minors, rook/queen activity).
  function evaluate(st) {
    var score = 0;
    for (var sq = 0; sq < 64; sq++) {
      var pc = st.board[sq];
      if (!pc) continue;
      var t = pc.toLowerCase(), white = colorOf(pc) === 'w';
      var r = sq >> 3, f = sq & 7;
      var v = VAL[t];
      if (t === 'p') {
        v += white ? PAWN_RANK[r] : PAWN_RANK[7 - r];
        v += (3.5 - Math.abs(f - 3.5)) * 4;
      } else if (t === 'n' || t === 'b') {
        var cd = Math.abs(r - 3.5) + Math.abs(f - 3.5);
        v += (7 - cd) * 5;
      } else if (t === 'r') {
        if (f === 3 || f === 4) v += 6;
      } else if (t === 'q') {
        v += (Math.abs(r - 3.5) + Math.abs(f - 3.5) < 3) ? 4 : -4;
      }
      score += white ? v : -v;
    }
    return score;
  }

  function orderMoves(st, moves) {
    var arr = [];
    for (var i = 0; i < moves.length; i++) {
      var m = moves[i], s = 0;
      if (m.captured) s += 10 * VAL[m.captured.toLowerCase()] - VAL[st.board[m.from].toLowerCase()];
      if (m.promotion) s += 800;
      if (m.castle) s += 40;
      arr.push({ m: m, s: s });
    }
    arr.sort(function (a, b) { return b.s - a.s; });
    var out = [];
    for (var j = 0; j < arr.length; j++) out.push(arr[j].m);
    return out;
  }

  function search(st, depth, alpha, beta, ply) {
    if (depth <= 0) return evaluate(st) * (st.turn === 'w' ? 1 : -1);
    var moves = orderMoves(st, legalMoves(st));
    if (!moves.length) {
      var kp = findKing(st, st.turn);
      var inCheck = kp >= 0 && isAttacked(st, kp, other(st.turn));
      return inCheck ? -(MATE - ply) : 0;
    }
    var best = -Infinity;
    for (var i = 0; i < moves.length; i++) {
      var n = makeMove(st, moves[i]);
      var sc = -search(n, depth - 1, -beta, -alpha, ply + 1);
      if (sc > best) best = sc;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best;
  }

  // Root search: scores every legal move (side-to-move POV), detects mates,
  // returns the best one plus the sorted list for display.
  function bestMove(st, depth) {
    var moves = orderMoves(st, legalMoves(st));
    if (!moves.length) return null;
    var d = Math.max(1, depth || 2);
    var scored = [];
    for (var i = 0; i < moves.length; i++) {
      var mv = moves[i];
      var n = makeMove(st, mv);
      var reply = legalMoves(n);
      var sc;
      if (!reply.length) {
        var kp = findKing(n, n.turn);
        var inCheck = kp >= 0 && isAttacked(n, kp, other(n.turn));
        sc = inCheck ? (MATE - 1) : 0;
      } else {
        sc = -search(n, d - 1, -Infinity, Infinity, 1);
      }
      scored.push({ move: mv, score: sc });
    }
    scored.sort(function (a, b) { return b.score - a.score; });
    return { move: scored[0].move, score: scored[0].score, sorted: scored };
  }

  // cp (side-to-move POV) -> white win probability % using the same logistic
  // curve as the device library (ca_eval_to_winpct in ca_core.c).
  function winPctWhite(score, turn) {
    if (Math.abs(score) > MATE - 1000) {
      var side = score > 0 ? turn : other(turn);
      return side === 'w' ? 100 : 0;
    }
    var whiteCp = turn === 'w' ? score : -score;
    var w = 100 / (1 + Math.exp(-0.00368208 * whiteCp));
    return Math.max(0, Math.min(100, w));
  }

  return {
    START_FEN: START_FEN,
    parseFen: parseFen,
    toFen: toFen,
    legalMoves: legalMoves,
    makeMove: makeMove,
    sanForMove: sanForMove,
    moveToUci: moveToUci,
    evaluate: evaluate,
    bestMove: bestMove,
    isAttacked: isAttacked,
    findKing: findKing,
    colorOf: colorOf,
    squareName: squareName,
    parseSquare: parseSquare,
    winPctWhite: winPctWhite,
    MATE: MATE
  };
});
