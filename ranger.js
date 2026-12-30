"use strict";

// ==================== Constants ====================
var VIEW_W = 22, VIEW_H = 14;
var VIEW_CX = 11, VIEW_CY = 7;
var SIDE_X = 24;
var VIEW_RANGE = 120;       // world units visible from center to edge
var WORLD_SIZE = 600;       // torus period (4D torus = 3-torus in 3D)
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
var cursor = 0;
var result_message = '';
var missile_lock = 0;
var MISSILE_LOCK_TIME = 60;  // ~1 sec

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
    afterburner_frames = 0; afterburner_cooldown = 0;
    fire_cooldown = 0; fire_flash = 0; action_msg = '';
    missile_lock = 0;
}

function make_enemy(kind, x, y, z) {
    var e = {
        kind: kind, x: wrap_coord(x), y: wrap_coord(y), z: wrap_coord(z),
        vx: (Math.random() - 0.5) * 1.0,
        vy: (Math.random() - 0.5) * 1.0,
        vz: (Math.random() - 0.5) * 1.0,
        ai_timer: 60 + Math.floor(Math.random() * 120)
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
        var angle = Math.random() * Math.PI * 2;
        var dist = 120 + Math.random() * 160;
        var ex = ship_x + Math.cos(angle) * dist;
        var ey = ship_y + Math.sin(angle) * dist;
        var ez = ship_z + (Math.random() - 0.5) * 150;
        enemies.push(make_enemy(kinds[i], ex, ey, ez));
    }
    ship_vx = 0; ship_vy = 0;
    ship_max_speed = 2.5;
    afterburner_frames = 0; afterburner_cooldown = 0;
    fire_cooldown = 0; fire_flash = 0; action_msg = '';
    current_target = 0;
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

    // Decay velocity gently
    ship_vx *= 0.97;
    ship_vy *= 0.97;
    if (Math.abs(ship_vx) < 0.02) ship_vx = 0;
    if (Math.abs(ship_vy) < 0.02) ship_vy = 0;

    // Cool
    if (laser_heat > 0 && frame % 2 == 0) laser_heat--;
    if (blade_heat > 0 && frame % 2 == 0) blade_heat--;

    // Enemies
    for (var i = 0; i < enemies.length; i++) {
        var e = enemies[i];
        if (e.hp <= 0) continue;

        e.ai_timer--;
        if (e.ai_timer <= 0) {
            e.vx = (Math.random() - 0.5) * 1.0;
            e.vy = (Math.random() - 0.5) * 1.0;
            e.vz = (Math.random() - 0.5) * 1.0;
            // Mild approach bias when far
            var ddx = torus_delta(ship_x, e.x);
            var ddy = torus_delta(ship_y, e.y);
            var ddz = torus_delta(ship_z, e.z);
            var dd = Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz);
            if (dd > 150) {
                e.vx += (ddx / dd) * 0.2;
                e.vy += (ddy / dd) * 0.2;
                e.vz += (ddz / dd) * 0.2;
            }
            e.ai_timer = 60 + Math.floor(Math.random() * 120);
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

    // Missile lock timer
    if (current_target >= 0 && current_target < enemies.length &&
        enemies[current_target].hp > 0) {
        var te = enemies[current_target];
        var trx = torus_delta(te.x, ship_x);
        var try_ = torus_delta(te.y, ship_y);
        var tsx = 11 + (trx / VIEW_RANGE) * 10;
        var tsy = 7 - (try_ / VIEW_RANGE) * 6;
        if (tsx >= 1 && tsx <= 20 && tsy >= 1 && tsy <= 12) {
            missile_lock++;
        } else {
            missile_lock = 0;
        }
    } else {
        missile_lock = 0;
    }

    update_missiles();

    // Fix target
    if (current_target >= 0 && current_target < enemies.length &&
        enemies[current_target].hp <= 0) {
        current_target = -1;
        missile_lock = 0;
        for (var i = 0; i < enemies.length; i++) {
            if (enemies[i].hp > 0) { current_target = i; break; }
        }
    }

    // Win/lose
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
    drawText('Hull: ' + hull + '  Free: ' + free_space(), 14, 2, 2);
    drawText('Lasers: ' + w_laser_count + '  Dmg: ' + laser_dmg(), 14, 2, 3);
    drawText('Cannons: ' + w_cannon_count + '  Dmg: ' + cannon_dmg() +
             '  Shells: ' + ammo_shells, 14, 2, 4);
    drawText('Blades: ' + w_blade_count + '  Dmg: ' + blade_dmg(), 14, 2, 5);
    drawText('Missiles: ' + w_missile_count + '  Dmg: ' + missile_dmg() +
             '  Rockets: ' + ammo_rockets, 14, 2, 6);
    drawText('Credits: ' + credits, 14, 2, 7);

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
        drawText('1) Laser   (20 cr) 1 slot +' + laser_dmg_per + ' dmg', 14, 2, 11);
        drawText('2) Cannon  (20 cr) 2 slot +' + cannon_dmg_per + ' dmg', 14, 2, 12);
        drawText('3) Blade   (60 cr) 2 slot +' + blade_dmg_per + ' dmg', 14, 2, 13);
        drawText('4) Missile (60 cr) 3 slot +' + missile_dmg_per + ' dmg', 14, 2, 14);
        drawText('1-4: buy   Esc: back', 8, 2, 16);
    } else if (state == STATE_SHOP_AMMO) {
        drawText('Buy ammo:', 14, 2, 10);
        drawText('1) +10 Shells (10 cr)', 14, 2, 11);
        drawText('2) +1 Rocket  (20 cr)', 14, 2, 12);
        drawText('1-2: buy   Esc: back', 8, 2, 16);
    } else if (state == STATE_SHOP_REMOVE) {
        drawText('Sell weapons:', 14, 2, 10);
        drawText('1) Sell Laser   (+8 cr)', 14, 2, 11);
        drawText('2) Sell Cannon  (+8 cr)', 14, 2, 12);
        drawText('3) Sell Blade   (+24 cr)', 14, 2, 13);
        drawText('4) Sell Missile (+24 cr)', 14, 2, 14);
        drawText('1-4: sell  Esc: back', 8, 2, 16);
    }
}

function render_combat() {
    drawText('+' + rep('-', 20) + '+', 8, 0, 0);
    drawText('+' + rep('-', 20) + '+', 8, 0, 13);
    for (var y = 1; y < 13; y++) {
        drawText('|', 8, 0, y);
        drawText('|', 8, 21, y);
    }

    // Pass 1: reticles and lead markers for current target
    if (current_target >= 0 && current_target < enemies.length &&
        enemies[current_target].hp > 0) {
        var te = enemies[current_target];
        var trx = torus_delta(te.x, ship_x);
        var try_ = torus_delta(te.y, ship_y);
        var trz = torus_delta(te.z, ship_z);
        var tdist = Math.sqrt(trx * trx + try_ * try_ + trz * trz);
        var tsx = Math.round(11 + (trx / VIEW_RANGE) * 10);
        var tsy = Math.round(7 - (try_ / VIEW_RANGE) * 6);
        var on_screen = (tsx >= 1 && tsx <= 20 && tsy >= 1 && tsy <= 12);

        if (on_screen) {
            // Laser reticle: cross pattern of '-' at distance 2
            if (w_laser_count > 0) {
                if (tsy >= 3) drawText('-', 11, tsx, tsy - 2);
                if (tsy <= 10) drawText('-', 11, tsx, tsy + 2);
                if (tsx >= 3) drawText('-', 11, tsx - 2, tsy);
                if (tsx <= 18) drawText('-', 11, tsx + 2, tsy);
            }
            // Missile lock indicator: '+' at distance 1, magenta
            if (w_missile_count > 0 && missile_lock >= MISSILE_LOCK_TIME) {
                if (tsy >= 2) drawText('+', 13, tsx, tsy - 1);
                if (tsy <= 11) drawText('+', 13, tsx, tsy + 1);
                if (tsx >= 2) drawText('+', 13, tsx - 1, tsy);
                if (tsx <= 19) drawText('+', 13, tsx + 1, tsy);
            }
            // Kinetic lead marker: 'x' at predicted position
            if (w_cannon_count > 0) {
                var lead_t = tdist / 5;
                var lx = trx + te.vx * lead_t;
                var ly = try_ + te.vy * lead_t;
                var lsx = Math.round(11 + (lx / VIEW_RANGE) * 10);
                var lsy = Math.round(7 - (ly / VIEW_RANGE) * 6);
                if (lsx >= 1 && lsx <= 20 && lsy >= 1 && lsy <= 12) {
                    drawText('x', 14, lsx, lsy);
                }
            }
        }
    }

    // Pass 2: enemies and border markers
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
            // Off-screen: marker on border in shortest-path direction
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
            if (current_target == i && w_missile_count > 0 &&
                missile_lock >= MISSILE_LOCK_TIME) {
                color = 13;
            }
            drawText(ch, color, sx, sy);
        }
    }

    // Pass 3: missiles (dots)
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

    // Ship
    drawText(fire_flash > 0 ? '*' : '@', fire_flash > 0 ? 12 : 10, VIEW_CX, VIEW_CY);

    // Sidebar
    for (var i = 0; i < enemies.length; i++) {
        var e = enemies[i];
        if (e.hp <= 0) continue;
        var pre = (current_target == i) ? '>' : ' ';
        var suf = (current_target == i) ? '<' : ' ';
        drawText(pre + ' ' + e.name + ': ' + e.hp + ' ' +
                 e.dmg_close + '/' + e.dmg_far + ' ' + suf,
                 current_target == i ? 15 : 14, SIDE_X, i);
    }

    drawText(rep('-', 30), 8, SIDE_X, 4);
    drawText('Hull: ' + hull + '  Free: ' + free_space(), 14, SIDE_X, 5);
    drawText('L:' + w_laser_count + ' C:' + w_cannon_count +
             ' B:' + w_blade_count + ' M:' + w_missile_count, 14, SIDE_X, 6);
    drawText('Shells: ' + ammo_shells + '  Rockets: ' + ammo_rockets, 14, SIDE_X, 7);
    drawText('Laser heat: ' + laser_heat + '/' + LASER_HEAT_MAX, 14, SIDE_X, 8);
    drawText('Blade heat: ' + blade_heat + '/' + BLADE_HEAT_MAX, 14, SIDE_X, 9);
    drawText('Speed: ' + Math.round(Math.sqrt(ship_vx * ship_vx + ship_vy * ship_vy) * 10) / 10 +
             '  Max: ' + effective_max_speed(), 14, SIDE_X, 10);
    var lock_str = (missile_lock >= MISSILE_LOCK_TIME) ? 'READY' :
                   (missile_lock > 0 ? Math.floor(missile_lock * 100 / MISSILE_LOCK_TIME) + '%' : '-');
    drawText('Missile lock: ' + lock_str, 14, SIDE_X, 11);
    drawText('Arrows: move  X/Z: speed', 8, SIDE_X, 13);
    drawText('Space: fire  L: missile', 8, SIDE_X, 14);
    drawText('Tab/E: target  F: boost', 8, SIDE_X, 15);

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
            fire_weapons();
            fire_cooldown = 6;
            fire_flash = 2;
        }

        if (key == 76 || key == 108) { // L / l
            fire_missile();
        }

        if (key == K_TAB || key == 69 || key == 101 || key == 81 || key == 113) {
            var next = current_target;
            if (next < 0) next = 0;
            for (var tries = 0; tries < enemies.length; tries++) {
                next = (next + 1) % enemies.length;
                if (enemies[next].hp > 0) {
                    current_target = next;
                    missile_lock = 0;
                    break;
                }
            }
        }
        return;
    }
}

function fire_weapons() {
    if (current_target < 0 || current_target >= enemies.length ||
        enemies[current_target].hp <= 0) {
        current_target = -1;
        for (var i = 0; i < enemies.length; i++) {
            if (enemies[i].hp > 0) { current_target = i; break; }
        }
    }
    if (current_target < 0) return;
    var e = enemies[current_target];
    var rx = torus_delta(e.x, ship_x);
    var ry = torus_delta(e.y, ship_y);
    var rz = torus_delta(e.z, ship_z);
    var dist = Math.sqrt(rx * rx + ry * ry + rz * rz);

    if (w_laser_count > 0 && laser_heat < LASER_HEAT_MAX) {
        laser_heat = Math.min(LASER_HEAT_MAX, laser_heat + 2);
        if (dist < laser_range) {
            e.hp -= laser_dmg();
            action_msg = 'LASER HIT';
        }
    }
    if (w_cannon_count > 0 && ammo_shells > 0) {
        ammo_shells--;
        // Kinetic: lead the target (projectile speed ~5 units/frame)
        var lead_t = dist / 5;
        var lx = rx + e.vx * lead_t;
        var ly = ry + e.vy * lead_t;
        var lz = rz + e.vz * lead_t;
        var lead_dist = Math.sqrt(lx * lx + ly * ly + lz * lz);
        if (lead_dist < cannon_range && Math.random() < 0.7) {
            e.hp -= cannon_dmg();
            action_msg = 'CANNON HIT';
        }
    }
    if (w_blade_count > 0 && blade_heat < BLADE_HEAT_MAX) {
        blade_heat = BLADE_HEAT_MAX;
        if (dist < blade_range) {
            e.hp -= blade_dmg();
            action_msg = 'BLADE HIT';
        }
    }
}

function fire_missile() {
    if (w_missile_count <= 0 || ammo_rockets <= 0) return;
    if (missile_lock < MISSILE_LOCK_TIME) {
        action_msg = 'NO LOCK';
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
