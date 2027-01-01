"use strict";

// ==================== Constants ====================
var VIEW_W = 22, VIEW_H = 14;
var VIEW_CX = 11, VIEW_CY = 7;
var SIDE_X = 24;
var VIEW_RANGE = 120;
var WORLD_SIZE = 600;
var WORLD_HALF = 300;

var STATE_BRIEFING = 0;
var STATE_SHOP = 1;
var STATE_SHOP_INSTALL = 2;
var STATE_SHOP_AMMO = 3;
var STATE_SHOP_REMOVE = 4;
var STATE_COMBAT = 5;
var STATE_RESULT = 6;

var K_ESC = 27;
var K_UP = 17, K_DOWN = 18, K_LEFT = 19, K_RIGHT = 20;
var K_SPACE = 32, K_ENTER = 10, K_TAB = 9;

// Weapon indices
var W_LASER = 0;
var W_CANNON = 1;
var W_BLADE = 2;
var W_MISSILE = 3;
var WEAPON_NAMES = ['LASER', 'CANNON', 'BLADE', 'MISSILE'];

// ==================== State ====================
var state = STATE_BRIEFING;
var frame = 0;

var ship_x = 0, ship_y = 0, ship_z = 0;
var ship_vx = 0, ship_vy = 0;
var ship_max_speed = 2.5;
var afterburner_frames = 0;
var afterburner_cooldown = 0;
var fire_cooldown = 0;
var fire_flash = 0;
var action_msg = '';

var hull = 120, max_hull = 120;
var credits = 1000;

var w_laser_count = 0;
var w_cannon_count = 0;
var w_blade_count = 0;
var w_missile_count = 0;

var laser_dmg_per = 4;
var cannon_dmg_per = 3;
var blade_dmg_per = 4;
var missile_dmg_per = 8;

var laser_range = 100;
var cannon_range = 100;
var blade_range = 50;
var missile_range = 200;

var laser_weight = 1;
var cannon_weight = 2;
var blade_weight = 2;
var missile_weight = 3;
var MAX_SPACE = 32;

var laser_heat = 0, blade_heat = 0;
var LASER_HEAT_MAX = 10, BLADE_HEAT_MAX = 5;

var ammo_shells = 20, ammo_rockets = 5;

var enemies = [];
var missiles = [];
var current_target = -1;
var selected_weapon = W_LASER;
var cursor = 0;
var result_message = '';
var missile_lock = 0;
var MISSILE_LOCK_TIME = 90;  // 3 seconds at 30 fps

function getName() { return 'Rangers'; }
function rep(s, n) { var r = ''; for (var i = 0; i < n; i++) r += s; return r; }

// ==================== Torus helpers ====================
function wrap_coord(p) {
    p = p % WORLD_SIZE;
    if (p < 0) p += WORLD_SIZE;
    return p;
}

function torus_delta(a, b) {
    var d = a - b;
    if (d > WORLD_HALF) d -= WORLD_SIZE;
    else if (d < -WORLD_HALF) d += WORLD_SIZE;
    return d;
}

function free_space() {
    return MAX_SPACE - (w_laser_count * laser_weight +
                        w_cannon_count * cannon_weight +
                        w_blade_count * blade_weight +
                        w_missile_count * missile_weight);
}
function laser_dmg() { return w_laser_count * laser_dmg_per; }
function cannon_dmg() { return w_cannon_count * cannon_dmg_per; }
function blade_dmg() { return w_blade_count * blade_dmg_per; }
function missile_dmg() { return w_missile_count * missile_dmg_per; }

function weapon_installed(w) {
    if (w == W_LASER)   return w_laser_count > 0;
    if (w == W_CANNON)  return w_cannon_count > 0;
    if (w == W_BLADE)   return w_blade_count > 0;
    if (w == W_MISSILE) return w_missile_count > 0 && ammo_rockets > 0;
    return false;
}

function cycle_weapon() {
    for (var step = 1; step <= 4; step++) {
        var nw = (selected_weapon + step) % 4;
        if (weapon_installed(nw)) {
            selected_weapon = nw;
            action_msg = 'WEAPON: ' + WEAPON_NAMES[nw];
            return;
        }
    }
}

// Diamond (Manhattan) area test around screen center
function point_in_reticle(px, py, cx, cy, radius) {
    return (Math.abs(px - cx) + Math.abs(py - cy)) <= radius;
}

// Reticle radius per selected weapon (fixed at screen center)
function current_reticle_radius() {
    if (selected_weapon == W_LASER && w_laser_count > 0) return 2;
    if (selected_weapon == W_CANNON && w_cannon_count > 0) return 2;
    if (selected_weapon == W_BLADE && w_blade_count > 0) return 3;
    return 0;
}

function current_reticle_color() {
    if (selected_weapon == W_BLADE) return 10;
    return 11;
}

// ==================== Lifecycle ====================

function onConnect() {
    state = STATE_BRIEFING;
    frame = 0;
    hull = 120; credits = 1000;
    w_laser_count = 0; w_cannon_count = 0;
    w_blade_count = 0; w_missile_count = 0;
    ammo_shells = 20; ammo_rockets = 5;
    cursor = 0; laser_heat = 0; blade_heat = 0;
    enemies = []; missiles = []; current_target = -1;
    selected_weapon = W_LASER;
    afterburner_frames = 0; afterburner_cooldown = 0;
    fire_cooldown = 0; fire_flash = 0; action_msg = '';
    missile_lock = 0;
}

function make_enemy(kind, x, y, z) {
    var e = {
        kind: kind, x: wrap_coord(x), y: wrap_coord(y), z: wrap_coord(z),
        vx: (Math.random() - 0.5) * 0.8,
        vy: (Math.random() - 0.5) * 0.8,
        vz: (Math.random() - 0.5) * 0.8,
        ai_timer: 60 + Math.floor(Math.random() * 90)
    };
    if (kind == 0) {
        e.name = 'Warrior Maraboraga';
        e.hp = 160; e.maxhp = 160;
        e.dmg_close = 18; e.dmg_far = 8;
    } else if (kind == 1) {
        e.name = 'Lakusha Zalepants';
        e.hp = 60; e.maxhp = 60;
        e.dmg_close = 12; e.dmg_far = 6;
    } else {
        e.name = 'Corsair Elentaunok';
        e.hp = 100; e.maxhp = 100;
        e.dmg_close = 15; e.dmg_far = 7;
    }
    return e;
}

function start_combat() {
    enemies = [];
    missiles = [];
    missile_lock = 0;
    var kinds = [0, 1, 2];
    ship_x = WORLD_HALF; ship_y = WORLD_HALF; ship_z = WORLD_HALF;

    for (var i = 0; i < 3; i++) {
        var angle = (i * (Math.PI * 2 / 3)) + (Math.random() - 0.5) * 0.6;
        var dist = 35 + Math.random() * 50;
        var ex = ship_x + Math.cos(angle) * dist;
        var ey = ship_y + Math.sin(angle) * dist;
        var ez = ship_z + (Math.random() - 0.5) * 40;
        enemies.push(make_enemy(kinds[i], ex, ey, ez));
    }

    ship_vx = 0; ship_vy = 0;
    ship_max_speed = 2.5;
    afterburner_frames = 0; afterburner_cooldown = 0;
    fire_cooldown = 0; fire_flash = 0; action_msg = '';
    current_target = 0;

    selected_weapon = W_LASER;
    for (var w = 0; w < 4; w++) {
        if (weapon_installed(w)) { selected_weapon = w; break; }
    }

    laser_heat = 0; blade_heat = 0;
    frame = 0;
    state = STATE_COMBAT;
}

function end_combat(win) {
    state = STATE_RESULT;
    if (win) {
        result_message = 'VICTORY';
        credits += 500;
    } else {
        result_message = 'DEFEAT';
    }
}

function switch_target(delta) {
    if (enemies.length == 0) return;
    var start = (current_target < 0) ? 0 : current_target;
    for (var step = 1; step <= enemies.length; step++) {
        var next = (start + delta * step + enemies.length * 2) % enemies.length;
        if (enemies[next].hp > 0) {
            current_target = next;
            missile_lock = 0;
            action_msg = 'TARGET: ' + enemies[next].name;
            return;
        }
    }
}

// ==================== Update ====================

function onUpdate() {
    frame++;
    if (state == STATE_COMBAT) update_combat();
    render();
}

function effective_max_speed() {
    return afterburner_frames > 0 ? ship_max_speed * 2 : ship_max_speed;
}

function update_combat() {
    if (afterburner_frames > 0) afterburner_frames--;
    if (afterburner_cooldown > 0) afterburner_cooldown--;
    if (fire_cooldown > 0) fire_cooldown--;
    if (fire_flash > 0) fire_flash--;

    ship_x = wrap_coord(ship_x + ship_vx);
    ship_y = wrap_coord(ship_y + ship_vy);

    ship_vx *= 0.97;
    ship_vy *= 0.97;
    if (Math.abs(ship_vx) < 0.02) ship_vx = 0;
    if (Math.abs(ship_vy) < 0.02) ship_vy = 0;

    if (laser_heat > 0 && frame % 2 == 0) laser_heat--;
    if (blade_heat > 0 && frame % 2 == 0) blade_heat--;

    for (var i = 0; i < enemies.length; i++) {
        var e = enemies[i];
        if (e.hp <= 0) continue;

        e.ai_timer--;
        if (e.ai_timer <= 0) {
            e.vx = (Math.random() - 0.5) * 0.8;
            e.vy = (Math.random() - 0.5) * 0.8;
            e.vz = (Math.random() - 0.5) * 0.8;

            var ddx = torus_delta(ship_x, e.x);
            var ddy = torus_delta(ship_y, e.y);
            var ddz = torus_delta(ship_z, e.z);
            var dd = Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz);

            if (dd > 60) {
                e.vx += (ddx / dd) * 0.6;
                e.vy += (ddy / dd) * 0.6;
                e.vz += (ddz / dd) * 0.6;
            } else if (dd < 20) {
                e.vx -= (ddx / dd) * 0.35;
                e.vy -= (ddy / dd) * 0.35;
                e.vz -= (ddz / dd) * 0.35;
            }
            e.ai_timer = 60 + Math.floor(Math.random() * 90);
        }

        e.x = wrap_coord(e.x + e.vx);
        e.y = wrap_coord(e.y + e.vy);
        e.z = wrap_coord(e.z + e.vz);

        var dx = torus_delta(e.x, ship_x);
        var dy = torus_delta(e.y, ship_y);
        var dz = torus_delta(e.z, ship_z);
        var dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

        if (dist < 80 && frame % 90 == 0) {
            hull -= (dist < 40) ? e.dmg_close : e.dmg_far;
            action_msg = 'HIT BY ' + e.name;
        }
    }

    // Missile lock timer: 3 seconds while current target is on screen
    if (current_target >= 0 && current_target < enemies.length &&
        enemies[current_target].hp > 0) {
        var te = enemies[current_target];
        var trx = torus_delta(te.x, ship_x);
        var try_ = torus_delta(te.y, ship_y);
        var tsx = Math.round(11 + (trx / VIEW_RANGE) * 10);
        var tsy = Math.round(7 - (try_ / VIEW_RANGE) * 6);
        var on_screen = (tsx >= 1 && tsx <= 20 && tsy >= 1 && tsy <= 12);

        if (on_screen && w_missile_count > 0 && ammo_rockets > 0) {
            if (missile_lock < MISSILE_LOCK_TIME) missile_lock++;
        } else if (!on_screen) {
            missile_lock = 0;
        }
    } else {
        missile_lock = 0;
    }

    update_missiles();

    if (current_target >= 0 && current_target < enemies.length &&
        enemies[current_target].hp <= 0) {
        current_target = -1;
        missile_lock = 0;
        for (var i = 0; i < enemies.length; i++) {
            if (enemies[i].hp > 0) { current_target = i; break; }
        }
    }

    var alive = 0;
    for (var i = 0; i < enemies.length; i++) if (enemies[i].hp > 0) alive++;
    if (alive == 0) { end_combat(true); return; }
    if (hull <= 0) { hull = 0; end_combat(false); return; }
}

function update_missiles() {
    for (var i = missiles.length - 1; i >= 0; i--) {
        var m = missiles[i];
        m.life--;
        if (m.life <= 0) { missiles.splice(i, 1); continue; }

        var e = enemies[m.target];
        if (!e || e.hp <= 0) { missiles.splice(i, 1); continue; }

        var dx = torus_delta(e.x, m.x);
        var dy = torus_delta(e.y, m.y);
        var dz = torus_delta(e.z, m.z);
        var dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

        if (dist < 8) {
            e.hp -= missile_dmg();
            action_msg = 'MISSILE HIT';
            missiles.splice(i, 1);
            continue;
        }

        var step = Math.min(m.speed, dist);
        m.x = wrap_coord(m.x + (dx / dist) * step);
        m.y = wrap_coord(m.y + (dy / dist) * step);
        m.z = wrap_coord(m.z + (dz / dist) * step);
    }
}

// ==================== Rendering ====================

function render() {
    clearScreen();
    if (state == STATE_BRIEFING) render_briefing();
    else if (state >= STATE_SHOP && state <= STATE_SHOP_REMOVE) render_shop();
    else if (state == STATE_COMBAT) render_combat();
    else if (state == STATE_RESULT) render_result();
}

function render_briefing() {
    drawText('BRIEFING', 15, 23, 4);
    drawText('(no briefing text yet)', 14, 16, 7);
    drawText('Shop: weapons, ammo, sell', 14, 13, 10);
    drawText('Combat: 3 enemies in space', 14, 13, 11);
    drawText('Press Enter to continue', 15, 15, 15);
}

function render_shop() {
    drawText('ARMORY', 15, 24, 0);

    // --- Summary table: labels at fixed x, numbers left-aligned at fixed x ---
    drawText('Hull:',     14, 2,  2);
    drawText('' + hull,   14, 14, 2);

    drawText('Lasers:',   14, 2,  3);
    drawText('' + w_laser_count, 14, 14, 3);

    drawText('Cannons:',  14, 2,  4);
    drawText('' + w_cannon_count, 14, 14, 4);

    drawText('Blades:',   14, 2,  5);
    drawText('' + w_blade_count, 14, 14, 5);

    drawText('Missiles:', 14, 2,  6);
    drawText('' + w_missile_count, 14, 14, 6);

    drawText('Credits:',  14, 2,  7);
    drawText('' + credits, 14, 14, 7);

    // Second column
    drawText('Free:',     14, 22, 2);
    drawText('' + free_space(), 14, 31, 2);

    drawText('Dmg:',      14, 22, 3);
    drawText('' + laser_dmg(), 14, 31, 3);

    drawText('Dmg:',      14, 22, 4);
    drawText('' + cannon_dmg(), 14, 31, 4);

    drawText('Dmg:',      14, 22, 5);
    drawText('' + blade_dmg(), 14, 31, 5);

    drawText('Dmg:',      14, 22, 6);
    drawText('' + missile_dmg(), 14, 31, 6);

    // Third column
    drawText('Shells:',   14, 37, 4);
    drawText('' + ammo_shells, 14, 47, 4);

    drawText('Rockets:',  14, 37, 6);
    drawText('' + ammo_rockets, 14, 47, 6);

    if (state == STATE_SHOP) {
        var items = ['Install weapons', 'Buy ammo', 'Sell weapons', 'To battle!'];
        for (var i = 0; i < items.length; i++) {
            var prefix = (cursor == i) ? '> ' : '  ';
            var color = (cursor == i) ? 15 : 14;
            drawText(prefix + items[i], color, 2, 10 + i);
        }
        drawText('Up/Down: select  Enter: open', 8, 2, 16);
    } else if (state == STATE_SHOP_INSTALL) {
        drawText('Install weapons:', 14, 2, 10);

        drawText('1) Laser',   14, 2,  11);
        drawText('(20 cr)',    14, 15, 11);
        drawText('1 slot',     14, 25, 11);
        drawText('+' + laser_dmg_per + ' dmg', 14, 34, 11);

        drawText('2) Cannon',  14, 2,  12);
        drawText('(20 cr)',    14, 15, 12);
        drawText('2 slot',     14, 25, 12);
        drawText('+' + cannon_dmg_per + ' dmg', 14, 34, 12);

        drawText('3) Blade',   14, 2,  13);
        drawText('(60 cr)',    14, 15, 13);
        drawText('2 slot',     14, 25, 13);
        drawText('+' + blade_dmg_per + ' dmg', 14, 34, 13);

        drawText('4) Missile', 14, 2,  14);
        drawText('(60 cr)',    14, 15, 14);
        drawText('3 slot',     14, 25, 14);
        drawText('+' + missile_dmg_per + ' dmg', 14, 34, 14);

        drawText('1-4: buy   Esc: back', 8, 2, 16);
    } else if (state == STATE_SHOP_AMMO) {
        drawText('Buy ammo:', 14, 2, 10);

        drawText('1) +10 Shells', 14, 2,  11);
        drawText('(10 cr)',       14, 22, 11);

        drawText('2) +1 Rocket',  14, 2,  12);
        drawText('(20 cr)',       14, 22, 12);

        drawText('1-2: buy   Esc: back', 8, 2, 16);
    } else if (state == STATE_SHOP_REMOVE) {
        drawText('Sell weapons:', 14, 2, 10);

        drawText('1) Sell Laser',   14, 2,  11);
        drawText('(+8 cr)',         14, 22, 11);

        drawText('2) Sell Cannon',  14, 2,  12);
        drawText('(+8 cr)',         14, 22, 12);

        drawText('3) Sell Blade',   14, 2,  13);
        drawText('(+24 cr)',        14, 22, 13);

        drawText('4) Sell Missile', 14, 2,  14);
        drawText('(+24 cr)',        14, 22, 14);

        drawText('1-4: sell  Esc: back', 8, 2, 16);
    }
}

function safe_draw(ch, color, x, y) {
    if (x >= 1 && x <= 20 && y >= 1 && y <= 12) {
        drawText(ch, color, x, y);
    }
}

// Draw ONLY the outer diamond contour (interior remains empty)
function draw_diamond_contour(cx, cy, r, color) {
    for (var dx = -r; dx <= r; dx++) {
        var dy = r - Math.abs(dx);
        safe_draw('-', color, cx + dx, cy + dy);
        if (dy != 0) {
            safe_draw('-', color, cx + dx, cy - dy);
        }
    }
}

function render_combat() {
    drawText('+' + rep('-', 20) + '+', 8, 0, 0);
    drawText('+' + rep('-', 20) + '+', 8, 0, 13);
    for (var y = 1; y < 13; y++) {
        drawText('|', 8, 0, y);
        drawText('|', 8, 21, y);
    }

    var has_target = (current_target >= 0 && current_target < enemies.length &&
                      enemies[current_target].hp > 0);
    var tsx = 11, tsy = 7;
    var target_on_screen = false;

    if (has_target) {
        var te = enemies[current_target];
        var trx = torus_delta(te.x, ship_x);
        var try_ = torus_delta(te.y, ship_y);
        tsx = Math.round(11 + (trx / VIEW_RANGE) * 10);
        tsy = Math.round(7 - (try_ / VIEW_RANGE) * 6);
        target_on_screen = (tsx >= 1 && tsx <= 20 && tsy >= 1 && tsy <= 12);
    }

    // --- Pass 1: Missiles (dots) ---
    for (var i = 0; i < missiles.length; i++) {
        var m = missiles[i];
        var mrx = torus_delta(m.x, ship_x);
        var mry = torus_delta(m.y, ship_y);
        var msx = Math.round(11 + (mrx / VIEW_RANGE) * 10);
        var msy = Math.round(7 - (mry / VIEW_RANGE) * 6);
        if (msx >= 1 && msx <= 20 && msy >= 1 && msy <= 12) {
            drawText('.', 10, msx, msy);
        }
    }

    // --- Pass 2: Fixed reticle at screen center (only selected weapon's contour) ---
    var rr = current_reticle_radius();
    if (rr > 0) {
        draw_diamond_contour(VIEW_CX, VIEW_CY, rr, current_reticle_color());
    }

    // --- Pass 3: Missile lock indicator around target (- o -) ---
    if (w_missile_count > 0 && ammo_rockets > 0 &&
        missile_lock >= MISSILE_LOCK_TIME && target_on_screen) {
        safe_draw('-', 13, tsx - 2, tsy);
        safe_draw('-', 13, tsx + 2, tsy);
    }

    // --- Pass 4: Enemies + target '>' marker + lead markers ---
    for (var i = 0; i < enemies.length; i++) {
        var e = enemies[i];
        if (e.hp <= 0) continue;

        var rx = torus_delta(e.x, ship_x);
        var ry = torus_delta(e.y, ship_y);
        var rz = torus_delta(e.z, ship_z);
        var dist = Math.sqrt(rx * rx + ry * ry + rz * rz);

        var sx = Math.round(11 + (rx / VIEW_RANGE) * 10);
        var sy = Math.round(7 - (ry / VIEW_RANGE) * 6);

        if (sx < 1 || sx > 20 || sy < 1 || sy > 12) {
            var bx = sx, by = sy;
            if (bx < 1) bx = 1;
            if (bx > 20) bx = 20;
            if (by < 1) by = 1;
            if (by > 12) by = 12;
            drawText('+', 12, bx, by);
        } else {
            var ch = 'o';
            var color = 12;
            if (dist < blade_range) { ch = 'O'; color = 10; }
            else if (dist > VIEW_RANGE * 0.6) { ch = '.'; color = 8; }

            if (current_target == i) {
                color = 15;
                safe_draw('>', 15, sx - 1, sy);
            }

            drawText(ch, color, sx, sy);

            // Lead marker 'x' for kinetic weapons
            if ((w_cannon_count > 0 || w_blade_count > 0) && dist < missile_range) {
                var lead_t = dist / 3.0;
                var lx = rx + e.vx * lead_t;
                var ly = ry + e.vy * lead_t;
                var lsx = Math.round(11 + (lx / VIEW_RANGE) * 10);
                var lsy = Math.round(7 - (ly / VIEW_RANGE) * 6);
                if (lsx >= 1 && lsx <= 20 && lsy >= 1 && lsy <= 12) {
                    var x_col = 14;
                    if (selected_weapon == W_CANNON && w_cannon_count > 0 &&
                        point_in_reticle(lsx, lsy, VIEW_CX, VIEW_CY, 2)) {
                        x_col = 10;
                    } else if (selected_weapon == W_BLADE && w_blade_count > 0 &&
                               point_in_reticle(lsx, lsy, VIEW_CX, VIEW_CY, 3)) {
                        x_col = 10;
                    } else if (selected_weapon == W_LASER && w_laser_count > 0 &&
                               point_in_reticle(lsx, lsy, VIEW_CX, VIEW_CY, 2)) {
                        x_col = 10;
                    }
                    drawText('x', x_col, lsx, lsy);
                }
            }
        }
    }

    // Ship
    drawText(fire_flash > 0 ? '*' : '@', fire_flash > 0 ? 12 : 10, VIEW_CX, VIEW_CY);

    // --- Sidebar ---
    for (var i = 0; i < enemies.length; i++) {
        var e = enemies[i];
        if (e.hp <= 0) continue;
        var marker = (current_target == i) ? '>' : ' ';
        drawText(marker + ' ' + e.name + ': ' + e.hp + ' ' +
                 e.dmg_close + '/' + e.dmg_far,
                 current_target == i ? 15 : 14, SIDE_X, i);
    }

    drawText(rep('-', 30), 8, SIDE_X, 4);
    drawText('Hull: ' + hull + '  Free: ' + free_space(), 14, SIDE_X, 5);
    drawText('L:' + w_laser_count + ' C:' + w_cannon_count +
             ' B:' + w_blade_count + ' M:' + w_missile_count, 14, SIDE_X, 6);
    drawText('Shells: ' + ammo_shells + '  Rockets: ' + ammo_rockets, 14, SIDE_X, 7);
    drawText('Heat L:' + laser_heat + '/' + LASER_HEAT_MAX +
             ' B:' + blade_heat + '/' + BLADE_HEAT_MAX, 14, SIDE_X, 8);
    drawText('Speed: ' + Math.round(Math.sqrt(ship_vx * ship_vx + ship_vy * ship_vy) * 10) / 10 +
             '  Max: ' + effective_max_speed(), 14, SIDE_X, 9);

    var wname = WEAPON_NAMES[selected_weapon];
    drawText('Weapon: [' + wname + '] (Tab)', 15, SIDE_X, 10);

    var lock_str;
    if (w_missile_count <= 0 || ammo_rockets <= 0) {
        lock_str = 'NO MISSILES';
    } else if (missile_lock >= MISSILE_LOCK_TIME) {
        lock_str = 'READY (L/Space)';
    } else if (missile_lock > 0) {
        lock_str = 'LOCKING ' + Math.floor(missile_lock * 100 / MISSILE_LOCK_TIME) + '%';
    } else {
        lock_str = 'LOCKING 0%';
    }
    drawText('Missile: ' + lock_str, 13, SIDE_X, 11);

    drawText('Arrows: move  X/Z: speed', 8, SIDE_X, 13);
    drawText('Space: fire  L: missile', 8, SIDE_X, 14);
    drawText('PgUp/PgDn: target Tab: wpn', 8, SIDE_X, 15);
    drawText('F: boost', 8, SIDE_X, 16);

    if (action_msg != '' && frame % 60 < 30) {
        drawText(action_msg, 12, SIDE_X, 17);
    }
}

function render_result() {
    drawText(result_message, 15, 23, 5);
    drawText('Press Enter for shop', 14, 18, 9);
}

// ==================== Input ====================

function onInput(key) {
    if (typeof key === 'string') {
        if (key.length === 0) return;
        key = key.charCodeAt(0);
    }

    if (state == STATE_BRIEFING) {
        if (key == K_ENTER || key == 13) { state = STATE_SHOP; cursor = 0; }
        return;
    }
    if (state == STATE_RESULT) {
        if (key == K_ENTER || key == 13) { state = STATE_SHOP; cursor = 0; }
        return;
    }

    if (state == STATE_SHOP) {
        if (key == K_UP || key == 87 || key == 119) {
            cursor--; if (cursor < 0) cursor = 3;
        } else if (key == K_DOWN || key == 83 || key == 115) {
            cursor++; if (cursor > 3) cursor = 0;
        } else if (key == K_ENTER || key == 13) {
            if (cursor == 0) state = STATE_SHOP_INSTALL;
            else if (cursor == 1) state = STATE_SHOP_AMMO;
            else if (cursor == 2) state = STATE_SHOP_REMOVE;
            else if (cursor == 3) start_combat();
        }
        return;
    }

    if (state == STATE_SHOP_INSTALL) {
        if (key == K_ESC) { state = STATE_SHOP; return; }
        if (key == 49 && credits >= 20 && free_space() >= laser_weight) {
            credits -= 20; w_laser_count++;
        } else if (key == 50 && credits >= 20 && free_space() >= cannon_weight) {
            credits -= 20; w_cannon_count++;
        } else if (key == 51 && credits >= 60 && free_space() >= blade_weight) {
            credits -= 60; w_blade_count++;
        } else if (key == 52 && credits >= 60 && free_space() >= missile_weight) {
            credits -= 60; w_missile_count++;
        }
        return;
    }

    if (state == STATE_SHOP_AMMO) {
        if (key == K_ESC) { state = STATE_SHOP; return; }
        if (key == 49 && credits >= 10) { credits -= 10; ammo_shells += 10; }
        else if (key == 50 && credits >= 20) { credits -= 20; ammo_rockets++; }
        return;
    }

    if (state == STATE_SHOP_REMOVE) {
        if (key == K_ESC) { state = STATE_SHOP; return; }
        if (key == 49 && w_laser_count > 0) { w_laser_count--; credits += 8; }
        else if (key == 50 && w_cannon_count > 0) { w_cannon_count--; credits += 8; }
        else if (key == 51 && w_blade_count > 0) { w_blade_count--; credits += 24; }
        else if (key == 52 && w_missile_count > 0) { w_missile_count--; credits += 24; }
        return;
    }

    if (state == STATE_COMBAT) {
        var maxv = effective_max_speed();
        if (key == K_LEFT || key == 97)  ship_vx = -maxv;
        else if (key == K_RIGHT || key == 100) ship_vx = maxv;
        else if (key == K_UP || key == 119)    ship_vy = maxv;
        else if (key == K_DOWN || key == 115)  ship_vy = -maxv;

        if (key == 88 || key == 120) { // X / x
            ship_max_speed = Math.min(3.0, ship_max_speed + 0.5);
        } else if (key == 90 || key == 122) { // Z / z
            ship_max_speed = Math.max(1.0, ship_max_speed - 0.5);
        }

        if ((key == 70 || key == 102) && afterburner_cooldown <= 0) { // F / f
            afterburner_frames = 90;
            afterburner_cooldown = 180;
            action_msg = 'AFTERBURNER!';
        }

        if (key == K_SPACE && fire_cooldown <= 0) {
            fire_selected_weapon();
            fire_cooldown = 6;
            fire_flash = 2;
        }

        if (key == 76 || key == 108) { // L / l
            fire_missile();
        }

        // PgUp / PgDown for target switching
        if (key == 33 || key == 36 || key == 91 || key == 44 || key == 81 || key == 87) {
            switch_target(-1);
        } else if (key == 34 || key == 93 || key == 46 || key == 82 || key == 83) {
            switch_target(1);
        }

        // Tab for weapon switching
        if (key == K_TAB) {
            cycle_weapon();
        }
        return;
    }
}

// ==================== Firing ====================

function fire_selected_weapon() {
    if (!weapon_installed(selected_weapon)) {
        action_msg = 'NO WEAPON';
        return;
    }

    if (selected_weapon == W_MISSILE) {
        fire_missile();
        return;
    }

    var hit_any = false;

    if (selected_weapon == W_LASER) {
        if (laser_heat >= LASER_HEAT_MAX) {
            action_msg = 'LASER OVERHEAT';
            return;
        }
        laser_heat = Math.min(LASER_HEAT_MAX, laser_heat + 2);

        // Laser: no lead, hit if enemy screen pos is within fixed reticle (r=2)
        for (var i = 0; i < enemies.length; i++) {
            var e = enemies[i];
            if (e.hp <= 0) continue;
            var rx = torus_delta(e.x, ship_x);
            var ry = torus_delta(e.y, ship_y);
            var rz = torus_delta(e.z, ship_z);
            var dist = Math.sqrt(rx * rx + ry * ry + rz * rz);
            if (dist >= laser_range) continue;

            var sx = Math.round(11 + (rx / VIEW_RANGE) * 10);
            var sy = Math.round(7 - (ry / VIEW_RANGE) * 6);
            if (sx < 1 || sx > 20 || sy < 1 || sy > 12) continue;

            if (point_in_reticle(sx, sy, VIEW_CX, VIEW_CY, 2)) {
                e.hp -= laser_dmg();
                hit_any = true;
            }
        }
        if (hit_any) action_msg = 'LASER HIT';
        else action_msg = 'LASER MISS';
    }
    else if (selected_weapon == W_CANNON) {
        if (ammo_shells <= 0) {
            action_msg = 'NO SHELLS';
            return;
        }
        ammo_shells--;

        // Kinetic: hit if lead marker 'x' is within fixed reticle (r=2)
        for (var i = 0; i < enemies.length; i++) {
            var e = enemies[i];
            if (e.hp <= 0) continue;
            var rx = torus_delta(e.x, ship_x);
            var ry = torus_delta(e.y, ship_y);
            var rz = torus_delta(e.z, ship_z);
            var dist = Math.sqrt(rx * rx + ry * ry + rz * rz);
            if (dist >= cannon_range) continue;

            var lead_t = dist / 3.0;
            var lx = rx + e.vx * lead_t;
            var ly = ry + e.vy * lead_t;
            var lsx = Math.round(11 + (lx / VIEW_RANGE) * 10);
            var lsy = Math.round(7 - (ly / VIEW_RANGE) * 6);

            if (point_in_reticle(lsx, lsy, VIEW_CX, VIEW_CY, 2) && Math.random() < 0.7) {
                e.hp -= cannon_dmg();
                hit_any = true;
            }
        }
        if (hit_any) action_msg = 'CANNON HIT';
        else action_msg = 'CANNON MISS';
    }
    else if (selected_weapon == W_BLADE) {
        if (blade_heat >= BLADE_HEAT_MAX) {
            action_msg = 'BLADE OVERHEAT';
            return;
        }
        blade_heat = BLADE_HEAT_MAX;

        // Blade: kinetic with lead, larger fixed reticle (r=3), close range
        for (var i = 0; i < enemies.length; i++) {
            var e = enemies[i];
            if (e.hp <= 0) continue;
            var rx = torus_delta(e.x, ship_x);
            var ry = torus_delta(e.y, ship_y);
            var rz = torus_delta(e.z, ship_z);
            var dist = Math.sqrt(rx * rx + ry * ry + rz * rz);
            if (dist >= blade_range) continue;

            var lead_t = dist / 3.0;
            var lx = rx + e.vx * lead_t;
            var ly = ry + e.vy * lead_t;
            var lsx = Math.round(11 + (lx / VIEW_RANGE) * 10);
            var lsy = Math.round(7 - (ly / VIEW_RANGE) * 6);

            if (point_in_reticle(lsx, lsy, VIEW_CX, VIEW_CY, 3)) {
                e.hp -= blade_dmg();
                hit_any = true;
            }
        }
        if (hit_any) action_msg = 'BLADE HIT';
        else action_msg = 'BLADE MISS';
    }
}

function fire_missile() {
    if (w_missile_count <= 0 || ammo_rockets <= 0) {
        action_msg = 'NO MISSILES';
        return;
    }
    if (missile_lock < MISSILE_LOCK_TIME) {
        action_msg = 'NO LOCK (' + Math.floor(missile_lock * 100 / MISSILE_LOCK_TIME) + '%)';
        return;
    }
    if (current_target < 0 || current_target >= enemies.length ||
        enemies[current_target].hp <= 0) return;

    missiles.push({
        x: ship_x, y: ship_y, z: ship_z,
        target: current_target,
        speed: 20,
        life: 200
    });
    ammo_rockets--;
    action_msg = 'MISSILE LAUNCHED';
}
