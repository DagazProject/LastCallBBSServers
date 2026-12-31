"use strict";

var K_UP = 17, K_DOWN = 18, K_LEFT = 19, K_RIGHT = 20;
var K_ENTER = 10, K_BKSP = 8;

var board;
var turn;
var cursor_r, cursor_c;
var selected;
var legal_moves;
var last_move;
var ep_target;
var castling;
var message;
var game_over;
var coord_buf;

function getName() { return 'Chess'; }

// ==================== Helpers ====================

function in_bounds(r, c) { return r >= 0 && r < 8 && c >= 0 && c < 8; }
function piece_color(p) { if (!p) return ''; return p === p.toUpperCase() ? 'w' : 'b'; }
function piece_type(p) { if (!p) return ''; return p.toUpperCase(); }

function init_board() {
    board = [];
    var back = ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'];
    for (var r = 0; r < 8; r++) board.push(['', '', '', '', '', '', '', '']);
    for (var c = 0; c < 8; c++) {
        board[0][c] = back[c].toLowerCase();
        board[1][c] = 'p';
        board[6][c] = 'P';
        board[7][c] = back[c];
    }
}

function copy_board(b) {
    var b2 = [];
    for (var r = 0; r < 8; r++) b2.push(b[r].slice());
    return b2;
}

function find_king(b, side) {
    var k = side === 'w' ? 'K' : 'k';
    for (var r = 0; r < 8; r++)
        for (var c = 0; c < 8; c++)
            if (b[r][c] === k) return { r: r, c: c };
    return null;
}

function path_clear(b, fr, fc, tr, tc) {
    var dr = tr - fr, dc = tc - fc;
    var steps = Math.max(Math.abs(dr), Math.abs(dc));
    if (steps === 0) return true;
    var sr = dr === 0 ? 0 : (dr > 0 ? 1 : -1);
    var sc = dc === 0 ? 0 : (dc > 0 ? 1 : -1);
    for (var i = 1; i < steps; i++) {
        if (b[fr + sr * i][fc + sc * i] !== '') return false;
    }
    return true;
}

function is_square_attacked(b, r, c, by_side) {
    for (var rr = 0; rr < 8; rr++) {
        for (var cc = 0; cc < 8; cc++) {
            var p = b[rr][cc];
            if (!p || piece_color(p) !== by_side) continue;
            var type = piece_type(p);
            var dr = r - rr, dc = c - cc;
            var adr = Math.abs(dr), adc = Math.abs(dc);
            if (type === 'P') {
                var dir = by_side === 'w' ? -1 : 1;
                if (dr === dir && adc === 1) return true;
            } else if (type === 'N') {
                if ((adr === 2 && adc === 1) || (adr === 1 && adc === 2)) return true;
            } else if (type === 'B') {
                if (adr === adc && adr > 0 && path_clear(b, rr, cc, r, c)) return true;
            } else if (type === 'R') {
                if ((adr === 0 || adc === 0) && (adr + adc > 0) && path_clear(b, rr, cc, r, c)) return true;
            } else if (type === 'Q') {
                if ((adr === adc || adr === 0 || adc === 0) && (adr + adc > 0) && path_clear(b, rr, cc, r, c)) return true;
            } else if (type === 'K') {
                if (adr <= 1 && adc <= 1 && (adr + adc > 0)) return true;
            }
        }
    }
    return false;
}

// ==================== Rules ====================

function pseudo_legal(b, fr, fc, tr, tc, side, ep, cast) {
    if (!in_bounds(fr, fc) || !in_bounds(tr, tc)) return false;
    if (fr === tr && fc === tc) return false;
    var p = b[fr][fc];
    if (!p || piece_color(p) !== side) return false;
    var t = b[tr][tc];
    if (t && piece_color(t) === side) return false;

    var type = piece_type(p);
    var dr = tr - fr, dc = tc - fc;
    var adr = Math.abs(dr), adc = Math.abs(dc);

    if (type === 'P') {
        var dir = side === 'w' ? -1 : 1;
        var start_row = side === 'w' ? 6 : 1;
        if (dc === 0 && dr === dir && !t) return true;
        if (dc === 0 && dr === dir * 2 && fr === start_row && !t && !b[fr + dir][fc]) return true;
        if (adc === 1 && dr === dir && t && piece_color(t) !== side) return true;
        if (adc === 1 && dr === dir && !t && ep && ep.r === tr && ep.c === tc) return true;
        return false;
    }
    if (type === 'N') {
        return (adr === 2 && adc === 1) || (adr === 1 && adc === 2);
    }
    if (type === 'B') {
        if (adr !== adc || adr === 0) return false;
        return path_clear(b, fr, fc, tr, tc);
    }
    if (type === 'R') {
        if ((adr !== 0 && adc !== 0) || (adr + adc === 0)) return false;
        return path_clear(b, fr, fc, tr, tc);
    }
    if (type === 'Q') {
        var diag = (adr === adc && adr > 0);
        var straight = ((adr === 0 || adc === 0) && (adr + adc > 0));
        if (!diag && !straight) return false;
        return path_clear(b, fr, fc, tr, tc);
    }
    if (type === 'K') {
        if (adr <= 1 && adc <= 1 && (adr + adc > 0)) return true;
        if (adr === 0 && adc === 2) {
            var home_row = side === 'w' ? 7 : 0;
            if (fr !== home_row || fc !== 4 || tr !== home_row) return false;
            var kingside = (tc === 6);
            var queenside = (tc === 2);
            if (!kingside && !queenside) return false;
            if (side === 'w') {
                if (kingside && !cast.wK) return false;
                if (queenside && !cast.wQ) return false;
            } else {
                if (kingside && !cast.bK) return false;
                if (queenside && !cast.bQ) return false;
            }
            var rook_col = kingside ? 7 : 0;
            var rook = b[home_row][rook_col];
            if (!rook || piece_type(rook) !== 'R' || piece_color(rook) !== side) return false;
            if (kingside) {
                if (b[home_row][5] || b[home_row][6]) return false;
            } else {
                if (b[home_row][1] || b[home_row][2] || b[home_row][3]) return false;
            }
            var enemy = side === 'w' ? 'b' : 'w';
            if (is_square_attacked(b, home_row, 4, enemy)) return false;
            if (kingside) {
                if (is_square_attacked(b, home_row, 5, enemy)) return false;
            } else {
                if (is_square_attacked(b, home_row, 3, enemy)) return false;
            }
            return true;
        }
        return false;
    }
    return false;
}

function apply_move_to_board(b, fr, fc, tr, tc, ep) {
    var p = b[fr][fc];
    var type = piece_type(p);
    var side = piece_color(p);
    if (type === 'P' && fc !== tc && !b[tr][tc] && ep && ep.r === tr && ep.c === tc) {
        b[fr][tc] = '';
    }
    b[tr][tc] = p;
    b[fr][fc] = '';
    if (type === 'P' && (tr === 0 || tr === 7)) {
        b[tr][tc] = side === 'w' ? 'Q' : 'q';
    }
    if (type === 'K' && Math.abs(tc - fc) === 2) {
        if (tc === 6) { b[fr][5] = b[fr][7]; b[fr][7] = ''; }
        else if (tc === 2) { b[fr][3] = b[fr][0]; b[fr][0] = ''; }
    }
}

function is_legal(b, fr, fc, tr, tc, side, ep, cast) {
    if (!pseudo_legal(b, fr, fc, tr, tc, side, ep, cast)) return false;
    var b2 = copy_board(b);
    apply_move_to_board(b2, fr, fc, tr, tc, ep);
    var king = find_king(b2, side);
    if (!king) return false;
    var enemy = side === 'w' ? 'b' : 'w';
    if (is_square_attacked(b2, king.r, king.c, enemy)) return false;
    return true;
}

function has_any_legal_move(b, side, ep, cast) {
    for (var fr = 0; fr < 8; fr++) {
        for (var fc = 0; fc < 8; fc++) {
            var p = b[fr][fc];
            if (!p || piece_color(p) !== side) continue;
            for (var tr = 0; tr < 8; tr++) {
                for (var tc = 0; tc < 8; tc++) {
                    if (is_legal(b, fr, fc, tr, tc, side, ep, cast)) return true;
                }
            }
        }
    }
    return false;
}

function is_in_check(b, side) {
    var king = find_king(b, side);
    if (!king) return false;
    var enemy = side === 'w' ? 'b' : 'w';
    return is_square_attacked(b, king.r, king.c, enemy);
}

// ==================== Move execution ====================

function execute_move(fr, fc, tr, tc) {
    var p = board[fr][fc];
    if (!p) { message = 'Empty square'; return false; }
    if (piece_color(p) !== turn) { message = 'Not your piece'; return false; }

    if (!is_legal(board, fr, fc, tr, tc, turn, ep_target, castling)) {
        message = 'Illegal move';
        return false;
    }

    var type = piece_type(p);
    var side = piece_color(p);
    var cap = board[tr][tc];

    var new_ep = null;
    if (type === 'P' && Math.abs(tr - fr) === 2) {
        new_ep = { r: (tr + fr) / 2, c: fc };
    }

    if (type === 'K') {
        if (side === 'w') { castling.wK = false; castling.wQ = false; }
        else { castling.bK = false; castling.bQ = false; }
    }
    if (type === 'R') {
        if (side === 'w') {
            if (fr === 7 && fc === 0) castling.wQ = false;
            if (fr === 7 && fc === 7) castling.wK = false;
        } else {
            if (fr === 0 && fc === 0) castling.bQ = false;
            if (fr === 0 && fc === 7) castling.bK = false;
        }
    }
    if (cap && piece_type(cap) === 'R') {
        var cc = piece_color(cap);
        if (cc === 'w') {
            if (tr === 7 && tc === 0) castling.wQ = false;
            if (tr === 7 && tc === 7) castling.wK = false;
        } else {
            if (tr === 0 && tc === 0) castling.bQ = false;
            if (tr === 0 && tc === 7) castling.bK = false;
        }
    }

    apply_move_to_board(board, fr, fc, tr, tc, ep_target);
    ep_target = new_ep;
    last_move = { fr: fr, fc: fc, tr: tr, tc: tc };

    turn = turn === 'w' ? 'b' : 'w';
    selected = null;
    legal_moves = [];

    var in_check = is_in_check(board, turn);
    var any_move = has_any_legal_move(board, turn, ep_target, castling);
    if (!any_move) {
        game_over = true;
        if (in_check) message = (turn === 'w' ? 'Black' : 'White') + ' wins by checkmate';
        else message = 'Stalemate - draw';
    } else {
        message = '';
    }
    return true;
}

// ==================== Notation ====================

function parse_coord(s) {
    s = s.toLowerCase().replace(/[-x]/g, '');
    if (s.length !== 4) return null;
    var fc = s.charCodeAt(0) - 97;
    var tc = s.charCodeAt(2) - 97;
    var fr_ch = s.charAt(1);
    var tr_ch = s.charAt(3);
    if (fc < 0 || fc > 7 || tc < 0 || tc > 7) return null;
    if (fr_ch < '1' || fr_ch > '8' || tr_ch < '1' || tr_ch > '8') return null;
    return { fr: 8 - parseInt(fr_ch, 10), fc: fc, tr: 8 - parseInt(tr_ch, 10), tc: tc };
}

function try_coord_move(s) {
    var m = parse_coord(s);
    if (!m) { message = 'Use e2e4 format'; return; }
    execute_move(m.fr, m.fc, m.tr, m.tc);
}

// ==================== Selection ====================

function update_legal_moves() {
    legal_moves = [];
    if (!selected) return;
    var p = board[selected.r][selected.c];
    if (!p || piece_color(p) !== turn) { selected = null; return; }
    var side = piece_color(p);
    for (var r = 0; r < 8; r++) {
        for (var c = 0; c < 8; c++) {
            if (is_legal(board, selected.r, selected.c, r, c, side, ep_target, castling)) {
                legal_moves.push({ r: r, c: c });
            }
        }
    }
}

function cursor_action() {
    if (selected) {
        if (selected.r === cursor_r && selected.c === cursor_c) {
            selected = null; legal_moves = []; return;
        }
        if (execute_move(selected.r, selected.c, cursor_r, cursor_c)) return;
        var p = board[cursor_r][cursor_c];
        if (p && piece_color(p) === turn) {
            selected = { r: cursor_r, c: cursor_c };
            update_legal_moves();
            message = '';
        }
    } else {
        var p2 = board[cursor_r][cursor_c];
        if (p2 && piece_color(p2) === turn) {
            selected = { r: cursor_r, c: cursor_c };
            update_legal_moves();
            message = '';
        } else if (p2) {
            message = 'Not your piece';
        } else {
            message = 'Empty square';
        }
    }
}

// ==================== Lifecycle ====================

function reset_game() {
    init_board();
    turn = 'w';
    cursor_r = 6; cursor_c = 4;
    selected = null;
    legal_moves = [];
    last_move = null;
    ep_target = null;
    castling = { wK: true, wQ: true, bK: true, bQ: true };
    message = '';
    game_over = false;
    coord_buf = '';
}

function onConnect() { reset_game(); }

function onUpdate() {
    clearScreen();
    render_board();
    render_sidebar();
    render_status();
}

// ==================== Rendering ====================

function render_board() {
    for (var r = 0; r <= 8; r++) {
        drawText('  +---+---+---+---+---+---+---+---+', 8, 0, r * 2);
    }
    for (var r = 0; r < 8; r++) {
        var y = 1 + r * 2;
        drawText('' + (8 - r), 8, 0, y);
        for (var c = 0; c < 8; c++) {
            var x = 2 + c * 4;
            drawText('|', 8, x, y);
            render_cell(r, c, x + 1, y);
        }
        drawText('|', 8, 34, y);
    }
    drawText('    a   b   c   d   e   f   g   h', 8, 0, 17);
}

function render_cell(r, c, x, y) {
    var p = board[r][c];
    var is_cursor = (r === cursor_r && c === cursor_c);
    var is_selected = selected && selected.r === r && selected.c === c;
    var is_dest = false;
    for (var i = 0; i < legal_moves.length; i++) {
        if (legal_moves[i].r === r && legal_moves[i].c === c) { is_dest = true; break; }
    }
    var ch = p || ' ';
    var color = 14;
    if (p) color = piece_color(p) === 'w' ? 14 : 12;

    if (is_cursor) {
        drawText('[' + ch + ']', 15, x, y);
    } else if (is_selected) {
        drawText('{' + ch + '}', 15, x, y);
    } else if (is_dest) {
        var dch = p ? p : '.';
        drawText(' ' + dch + ' ', 10, x, y);
    } else {
        drawText(' ' + ch + ' ', color, x, y);
    }
}

function render_sidebar() {
    var sx = 37;
    drawText('CHESS', 15, sx + 2, 0);
    drawText('Turn:', 14, sx, 2);
    drawText(turn === 'w' ? ' White' : ' Black', turn === 'w' ? 14 : 12, sx, 3);

    if (selected) {
        var p = board[selected.r][selected.c];
        var sq = String.fromCharCode(97 + selected.c) + (8 - selected.r);
        drawText('Sel:', 14, sx, 5);
        drawText(' ' + sq + ' ' + (piece_color(p) === 'w' ? 'W' : 'B') + piece_type(p), 15, sx, 6);
        drawText('Moves: ' + legal_moves.length, 14, sx, 7);
    }
    if (last_move) {
        var f = String.fromCharCode(97 + last_move.fc) + (8 - last_move.fr);
        var t = String.fromCharCode(97 + last_move.tc) + (8 - last_move.tr);
        drawText('Last:', 14, sx, 9);
        drawText(' ' + f + '->' + t, 14, sx, 10);
    }
}

function render_status() {
    if (game_over) {
        drawText(message, 15, 0, 18);
        drawText('Enter: new game', 14, 0, 19);
        return;
    }
    var in_check = is_in_check(board, turn);
    var line = '';
    if (message) line = message;
    else {
        if (in_check) line += 'CHECK! ';
        line += (turn === 'w' ? 'White' : 'Black') + ' to move';
    }
    drawText(line, (message || in_check) ? 12 : 14, 0, 18);

    if (coord_buf.length > 0) {
        drawText('Move: ' + coord_buf + '_', 15, 0, 19);
    } else {
        drawText('Arrows+Enter or type e2e4 then Enter', 8, 0, 19);
    }
}

// ==================== Input ====================

function onInput(key) {
    if (typeof key === 'string') {
        if (key.length === 0) return;
        key = key.charCodeAt(0);
    }

    if (game_over) {
        if (key == K_ENTER) reset_game();
        return;
    }

    if (key == K_LEFT || key == K_RIGHT || key == K_UP || key == K_DOWN) {
        coord_buf = '';
        if (key == K_LEFT) { cursor_c--; if (cursor_c < 0) cursor_c = 0; }
        else if (key == K_RIGHT) { cursor_c++; if (cursor_c > 7) cursor_c = 7; }
        else if (key == K_UP) { cursor_r--; if (cursor_r < 0) cursor_r = 0; }
        else if (key == K_DOWN) { cursor_r++; if (cursor_r > 7) cursor_r = 7; }
        return;
    }

    if (key == K_BKSP) {
        if (coord_buf.length > 0) {
            coord_buf = coord_buf.substring(0, coord_buf.length - 1);
        } else if (selected) {
            selected = null; legal_moves = [];
        }
        return;
    }

    if (key == K_ENTER) {
        if (coord_buf.length > 0) {
            try_coord_move(coord_buf);
            coord_buf = '';
        } else {
            cursor_action();
        }
        return;
    }

    if (key >= 97 && key <= 104) { // a-h
        if (selected) { selected = null; legal_moves = []; }
        message = '';
        if (coord_buf.length < 5) coord_buf += String.fromCharCode(key);
        return;
    }
    if (key >= 49 && key <= 56) { // 1-8
        if (selected) { selected = null; legal_moves = []; }
        message = '';
        if (coord_buf.length < 5) coord_buf += String.fromCharCode(key);
        return;
    }
    if (key == 45 || key == 120) { // - or x
        if (coord_buf.length > 0) coord_buf += String.fromCharCode(key);
        return;
    }
}
