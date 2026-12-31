"use strict";

var KEY_UP    = 17;
var KEY_DOWN  = 18;
var KEY_LEFT  = 19;
var KEY_RIGHT = 20;
var KEY_ENTER = 10;

var GRID_W = 30;
var GRID_H = 20;
var GRID_X = 12;
var GRID_Y = 0;

var PENGUIN_CHAR  = 'O';
var PENGUIN_COLOR = 10;
var FLOE_CHAR     = '.';
var FLOE_COLOR    = 11;
var RIDGE_CHAR    = '*';
var RIDGE_COLOR   = 15;

var VY            = 0.02;
var MAX_VX        = 0.04;
var ROW_SPACING   = 9;
var JUMP_MAX      = 5;
var SLOTS_PER_ROW = 4;
var FLOE_COUNT    = 20;

var EVEN_SLOTS = [0, 7, 14, 21];
var ODD_SLOTS  = [3, 10, 17, 24];

var floes = [];
var penguin = null;
var frame_count = 0;
var running = 1;
var game_msg = '';
var next_row_parity = 0;
var spawn_safety = 0;

function getName() { return 'Ice Drift'; }
function in_bounds(x, y) { return x >= 0 && x < GRID_W && y >= 0 && y < GRID_H; }
function rand_int(lo, hi) { return lo + Math.floor(Math.random() * (hi - lo + 1)); }

// ---------- Geometry ----------

function convex_hull(points) {
    var pts = points.slice();
    pts.sort(function(a, b) { return a[0] - b[0] || a[1] - b[1]; });
    if (pts.length <= 2) return pts;
    function cross(o, a, b) {
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    }
    var lower = [];
    for (var i = 0; i < pts.length; i++) {
        while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], pts[i]) <= 0) lower.pop();
        lower.push(pts[i]);
    }
    var upper = [];
    for (var i = pts.length - 1; i >= 0; i--) {
        while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], pts[i]) <= 0) upper.pop();
        upper.push(pts[i]);
    }
    lower.pop();
    upper.pop();
    return lower.concat(upper);
}

function generate_poly_verts() {
    var sides = 5 + rand_int(0, 2);
    var pts = [];
    var base_angle = Math.random() * 6.28;
    for (var i = 0; i < sides; i++) {
        var angle = base_angle + (2 * Math.PI * i) / sides + (Math.random() - 0.5) * 0.35;
        var rx = 2.3 + Math.random() * 1.2;
        var ry = 2.8 + Math.random() * 1.9;
        pts.push([
            4 + rx * Math.cos(angle),
            4.5 + ry * Math.sin(angle)
        ]);
    }
    return convex_hull(pts);
}

function point_in_poly(px, py, verts) {
    var n = verts.length;
    var sign = 0;
    for (var i = 0; i < n; i++) {
        var v1 = verts[i];
        var v2 = verts[(i + 1) % n];
        var cross = (v2[0] - v1[0]) * (py - v1[1]) - (v2[1] - v1[1]) * (px - v1[0]);
        if (cross !== 0) {
            var s = cross > 0 ? 1 : -1;
            if (sign === 0) sign = s;
            else if (s !== sign) return false;
        }
    }
    return true;
}

// ---------- Ridge (torosy) generation ----------

function generate_ridge(verts, poly_w, poly_h) {
    if (poly_w < 4 || poly_h < 4) return [];

    var ridge = [];
    var mid_y = Math.floor(poly_h / 2);
    mid_y = Math.max(1, Math.min(poly_h - 2, mid_y));

    // 50% chance: leave a pass (gap) in the ridge
    var gap_x = -1;
    if (Math.random() < 0.5 && poly_w >= 5) {
        gap_x = 1 + rand_int(0, poly_w - 3);
    }

    for (var x = 0; x < poly_w; x++) {
        if (x === gap_x) continue;
        if (point_in_poly(x + 0.5, mid_y + 0.5, verts)) {
            ridge.push([x, mid_y]);
        }
    }

    // Optional thicker ridge (second row)
    if (Math.random() < 0.4 && mid_y + 1 < poly_h - 1) {
        for (var x = 0; x < poly_w; x++) {
            if (x === gap_x) continue;
            if (point_in_poly(x + 0.5, mid_y + 1.5, verts)) {
                ridge.push([x, mid_y + 1]);
            }
        }
    }

    // Optional peak above the main ridge
    if (Math.random() < 0.5 && mid_y > 1) {
        var peak_x = Math.floor(poly_w / 2);
        if (peak_x !== gap_x && peak_x >= 0 && peak_x < poly_w) {
            if (point_in_poly(peak_x + 0.5, mid_y - 0.5, verts)) {
                ridge.push([peak_x, mid_y - 1]);
            }
        }
    }

    return ridge;
}

// ---------- Floe helpers ----------

function floe_bbox(f) {
    var fx = f.x + f.x_accum;
    var fy = f.y;
    var minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
    for (var i = 0; i < f.verts.length; i++) {
        var wx = fx + f.verts[i][0];
        var wy = fy + f.verts[i][1];
        if (wx < minx) minx = wx;
        if (wy < miny) miny = wy;
        if (wx > maxx) maxx = wx;
        if (wy > maxy) maxy = wy;
    }
    return {
        x: Math.floor(minx),
        y: Math.floor(miny),
        w: Math.ceil(maxx) - Math.floor(minx),
        h: Math.ceil(maxy) - Math.floor(miny)
    };
}

function floe_contains(f, tx, ty) {
    var px = tx + 0.5 - (f.x + f.x_accum);
    var py = ty + 0.5 - f.y;
    return point_in_poly(px, py, f.verts);
}

function floe_is_ridge(f, tx, ty) {
    if (!f.ridge || f.ridge.length === 0) return false;
    var px = tx + 0.5 - (f.x + f.x_accum);
    var py = ty + 0.5 - f.y;
    var lx = Math.floor(px);
    var ly = Math.floor(py);
    for (var i = 0; i < f.ridge.length; i++) {
        if (f.ridge[i][0] === lx && f.ridge[i][1] === ly) return true;
    }
    return false;
}

function floe_cell_top(f) {
    var bbox = floe_bbox(f);
    for (var ty = bbox.y; ty < bbox.y + bbox.h; ty++) {
        for (var tx = bbox.x; tx < bbox.x + bbox.w; tx++) {
            if (floe_contains(f, tx, ty) && !floe_is_ridge(f, tx, ty)) {
                return { x: tx, y: ty };
            }
        }
    }
    return { x: bbox.x, y: bbox.y };
}

function floe_offscreen(f) {
    var fb = floe_bbox(f);
    return fb.y >= GRID_H || fb.x + fb.w <= 0 || fb.x >= GRID_W;
}

// ---------- Floe generation ----------

function make_floe_at_exact_x(y, x_target) {
    for (var tries = 0; tries < 15; tries++) {
        var verts = generate_poly_verts();
        var minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
        for (var i = 0; i < verts.length; i++) {
            if (verts[i][0] < minx) minx = verts[i][0];
            if (verts[i][0] > maxx) maxx = verts[i][0];
            if (verts[i][1] < miny) miny = verts[i][1];
            if (verts[i][1] > maxy) maxy = verts[i][1];
        }
        var poly_w = Math.ceil(maxx - minx);
        var poly_h = Math.ceil(maxy - miny);
        if (poly_w < 5 || poly_w > 8) continue;
        if (poly_h < 5 || poly_h > 9) continue;

        var shifted = [];
        for (var i = 0; i < verts.length; i++) {
            shifted.push([verts[i][0] - minx, verts[i][1] - miny]);
        }

        return {
            x: x_target,
            y: y,
            base_y: y,
            verts: shifted,
            ridge: generate_ridge(shifted, poly_w, poly_h),
            vx: (Math.random() - 0.5) * 2 * MAX_VX,
            x_accum: 0,
            osc_amp: 0.15 + Math.random() * 0.15,
            osc_phase: Math.random() * 6.28,
            osc_freq: 0.03 + Math.random() * 0.02
        };
    }
    return null;
}

function spawn_next_row() {
    var top_y = GRID_H;
    for (var i = 0; i < floes.length; i++) {
        var fb = floe_bbox(floes[i]);
        if (fb.y < top_y) top_y = fb.y;
    }
    var new_y = top_y - ROW_SPACING;
    var slots = (next_row_parity == 0) ? EVEN_SLOTS : ODD_SLOTS;
    next_row_parity = 1 - next_row_parity;
    for (var i = 0; i < slots.length; i++) {
        var f = make_floe_at_exact_x(new_y, slots[i]);
        if (f) floes.push(f);
    }
}

function init_floes() {
    floes = [];
    next_row_parity = 0;
    var rows = [11, 2, -7, -16, -25];
    for (var r = 0; r < rows.length; r++) {
        var slots = (next_row_parity == 0) ? EVEN_SLOTS : ODD_SLOTS;
        next_row_parity = 1 - next_row_parity;
        for (var i = 0; i < slots.length; i++) {
            var f = make_floe_at_exact_x(rows[r], slots[i]);
            if (f) floes.push(f);
        }
    }
}

function remove_old_floes() {
    var kept = [];
    for (var i = 0; i < floes.length; i++) {
        if (!floe_offscreen(floes[i])) kept.push(floes[i]);
    }
    floes = kept;
}

// ---------- Penguin ----------

function init_penguin() {
    var best = null;
    var best_y = -Infinity;
    for (var i = 0; i < floes.length; i++) {
        var fb = floe_bbox(floes[i]);
        if (fb.y >= 9 && fb.y <= 13 && fb.y > best_y) {
            best = floes[i]; best_y = fb.y;
        }
    }
    if (!best) {
        for (var i = 0; i < floes.length; i++) {
            var fb = floe_bbox(floes[i]);
            if (fb.y >= 0 && fb.y + fb.h <= GRID_H && fb.y > best_y) {
                best = floes[i]; best_y = fb.y;
            }
        }
    }
    if (!best) best = floes[0];
    var cell = floe_cell_top(best);
    penguin = {
        floe: best,
        local_x: cell.x + 0.5 - best.x,
        local_y: cell.y + 0.5 - best.y
    };
}

function penguin_pos() {
    var f = penguin.floe;
    return {
        x: f.x + f.x_accum + penguin.local_x,
        y: f.y + penguin.local_y
    };
}

function try_move(dx, dy) {
    var pos = penguin_pos();
    var px = Math.floor(pos.x);
    var py = Math.floor(pos.y);
    for (var dist = 1; dist <= JUMP_MAX; dist++) {
        var tx = px + dx * dist;
        var ty = py + dy * dist;
        if (!in_bounds(tx, ty)) continue;
        for (var i = 0; i < floes.length; i++) {
            var f = floes[i];
            if (floe_contains(f, tx, ty) && !floe_is_ridge(f, tx, ty)) {
                penguin.floe = f;
                penguin.local_x = tx + 0.5 - f.x;
                penguin.local_y = ty + 0.5 - f.y;
                return;
            }
        }
    }
}

// ---------- Lifecycle ----------

function reset_game() {
    floes = [];
    frame_count = 0;
    running = 1;
    game_msg = '';
    init_floes();
    init_penguin();
}

function onConnect() { reset_game(); }

function move_floes() {
    frame_count++;
    for (var i = 0; i < floes.length; i++) {
        var f = floes[i];
        f.base_y += VY;
        f.y = f.base_y + f.osc_amp * Math.sin(f.osc_phase + frame_count * f.osc_freq);
        f.x_accum += f.vx;
        while (f.x_accum >= 1) { f.x += 1; f.x_accum -= 1; }
        while (f.x_accum <= -1) { f.x -= 1; f.x_accum += 1; }
    }
}

function check_state() {
    var pos = penguin_pos();
    if (pos.y < 1) { running = 0; game_msg = 'YOU WIN!'; return; }
    if (pos.x < 0 || pos.x >= GRID_W || pos.y >= GRID_H) {
        running = 0; game_msg = 'GAME OVER'; return;
    }
}

function onUpdate() {
    if (running) {
        move_floes();
        check_state();
        if (running) {
            remove_old_floes();
            spawn_safety = 0;
            while (floes.length < FLOE_COUNT && spawn_safety < 5) {
                spawn_next_row();
                spawn_safety++;
            }
        }
    }
    render();
}

function render() {
    clearScreen();
    drawBox(16, GRID_X - 1, GRID_Y - 1, GRID_W + 2, GRID_H + 2);

    for (var i = 0; i < floes.length; i++) {
        var f = floes[i];
        var fb = floe_bbox(f);
        for (var ty = fb.y; ty < fb.y + fb.h; ty++) {
            for (var tx = fb.x; tx < fb.x + fb.w; tx++) {
                if (!in_bounds(tx, ty)) continue;
                if (floe_contains(f, tx, ty)) {
                    if (floe_is_ridge(f, tx, ty)) {
                        drawText(RIDGE_CHAR, RIDGE_COLOR, GRID_X + tx, GRID_Y + ty);
                    } else {
                        drawText(FLOE_CHAR, FLOE_COLOR, GRID_X + tx, GRID_Y + ty);
                    }
                }
            }
        }
    }

    if (penguin && penguin.floe) {
        var pos = penguin_pos();
        var ppx = Math.floor(pos.x);
        var ppy = Math.floor(pos.y);
        if (in_bounds(ppx, ppy)) {
            drawText(PENGUIN_CHAR, PENGUIN_COLOR, GRID_X + ppx, GRID_Y + ppy);
        }
    }

    drawText(' ICE DRIFT ', 14, 44, 0);
    drawText('-----------', 14, 44, 1);
    drawText('Arrows: Jump', 14, 44, 3);
    drawText('Reach top', 14, 44, 5);
    drawText(' to win!   ', 14, 44, 6);
    drawText('Floes: ' + floes.length, 14, 44, 8);

    if (!running) {
        drawText(game_msg, 12, 44, 11);
        drawText('Enter: New', 14, 44, 13);
        drawText(' Game      ', 14, 44, 14);
    }
}

function onInput(key) {
    if (!running) {
        if (key == KEY_ENTER) reset_game();
        return;
    }
    if (key == KEY_LEFT)       try_move(-1, 0);
    else if (key == KEY_RIGHT) try_move(1, 0);
    else if (key == KEY_UP)    try_move(0, -1);
    else if (key == KEY_DOWN)  try_move(0, 1);
}
