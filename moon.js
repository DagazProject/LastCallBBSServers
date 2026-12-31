"use strict";

// ==================== Constants ====================
var KEY_SPACE = 32;
var KEY_ENTER = 10;

// Physics
var G            = 1.62;    // Moon gravity, m/s^2
var DRY_MASS     = 1200;    // kg
var T_MAX        = 15000;   // N
var FUEL_RATE    = 28;      // kg/s
var DT           = 0.1;     // s per frame
var TARGET_V     = -5;      // target touchdown velocity (m/s)

// Layout (54 x 20)
var H_MAX        = 5000;    // m, full scale
var H_ZOOM       = 300;     // m, zoom scale threshold
var GROUND_Y     = 18;
var PLAY_X       = 6;
var PLAY_W       = 24;
var SHIP_CX      = 17;

// Speed scale (+/- m/s)
var V_SCALE_MAX  = 50;

// ==================== State ====================
var h;
var vy;
var fuel;
var mass;
var initial_fuel;
var engine_frames;
var game_state;     // 0 = playing, 1 = success, 2 = crash
var message;
var tick;
var stars;

function getName() { return 'Lunar Lander'; }

// ==================== Fuel calculation ====================

// Height needed to land at TARGET_V using optimal suicide burn with F kg fuel
function required_height_for_fuel(F) {
    if (F <= 0) return 0;
    var Tb = F / FUEL_RATE;
    var M0 = DRY_MASS + F;
    var ve = T_MAX / FUEL_RATE;
    var ratio = M0 / DRY_MASS;
    var dv = ve * Math.log(ratio) - G * Tb;
    var v1 = TARGET_V - dv;
    if (v1 > 0) v1 = 0;
    var coast_h = (v1 * v1) / (2 * G);
    var int_dv = (ve / FUEL_RATE) * (F - DRY_MASS * Math.log(ratio))
                 - 0.5 * G * Tb * Tb;
    var burn_drop = (-v1) * Tb - int_dv;
    if (burn_drop < 0) burn_drop = 0;
    return coast_h + burn_drop;
}

// Minimum fuel for given altitude, plus 10% pilot margin
function compute_fuel_for_altitude(alt) {
    var lo = 10;
    var hi = 2000;
    for (var i = 0; i < 30; i++) {
        var mid = (lo + hi) / 2;
        if (required_height_for_fuel(mid) < alt) lo = mid;
        else hi = mid;
    }
    return Math.ceil(hi * 1.1);
}

// ==================== Init ====================

function init_game() {
    h = 3000 + Math.random() * 2000;   // 3..5 km
    initial_fuel = compute_fuel_for_altitude(h);
    fuel = initial_fuel;
    mass = DRY_MASS + fuel;
    vy = 0;
    engine_frames = 0;
    game_state = 0;
    message = "";
    tick = 0;

    stars = [
        [7, 1], [11, 0], [15, 3], [22, 1], [26, 4],
        [8, 6], [19, 5], [24, 8], [9, 10], [27, 12],
        [10, 13], [21, 11], [14, 9], [25, 2], [18, 14]
    ];
}

function onConnect() {
    init_game();
}

// ==================== Update ====================

function onUpdate() {
    tick++;

    if (game_state === 0) {
        var engine_on = false;
        if (engine_frames > 0 && fuel > 0) {
            engine_on = true;
            engine_frames--;
        }

        var a_up;
        if (engine_on) {
            var burn = FUEL_RATE * DT;
            if (burn > fuel) burn = fuel;
            fuel -= burn;
            mass = DRY_MASS + fuel;
            a_up = T_MAX / mass - G;
        } else {
            a_up = -G;
        }

        vy += a_up * DT;
        h += vy * DT;

        if (h <= 0) {
            h = 0;
            if (Math.abs(vy) <= 10) {
                game_state = 1;
                message = "TOUCHDOWN OK!";
            } else {
                game_state = 2;
                message = "CRASHED!";
            }
            engine_frames = 0;
        }
    }

    render();
}

// ==================== Render ====================

function altitude_to_row(alt) {
    var y;
    if (h >= H_ZOOM) {
        y = Math.round(GROUND_Y - (alt / H_MAX) * 16);
    } else {
        y = Math.round(GROUND_Y - (alt / H_ZOOM) * 16);
    }
    if (y < 2) y = 2;
    if (y > GROUND_Y) y = GROUND_Y;
    return y;
}

function velocity_to_row(v) {
    var y = Math.round(10 - (v / V_SCALE_MAX) * 8);
    if (y < 2) y = 2;
    if (y > GROUND_Y) y = GROUND_Y;
    return y;
}

function render() {
    clearScreen();

    // Starfield
    for (var i = 0; i < stars.length; i++) {
        drawText(".", 8, stars[i][0], stars[i][1]);
    }

    var zoomed = (h < H_ZOOM);

    // Surface: only when zoomed in (< 300m)
    if (zoomed) {
        drawText("/\\_/\\___[======]___/\\_/\\", 10, PLAY_X, GROUND_Y);
    }

    // Ship position
    var ship_y = altitude_to_row(h);
    var engine_on = (engine_frames > 0 && fuel > 0 && game_state === 0);

    // Flame
    if (engine_on) {
        var f1 = (Math.floor(tick / 2) % 2 === 0) ? "*" : "^";
        if (ship_y + 1 <= 17) {
            drawText(f1, 12, SHIP_CX, ship_y + 1);
        }
        if (ship_y + 2 <= 17 && Math.floor(tick / 2) % 2 === 0) {
            drawText("'", 14, SHIP_CX, ship_y + 2);
        }
    }

    // Ship (3x3)
    if (game_state === 2) {
        drawText(" X ", 12, SHIP_CX - 1, ship_y - 1);
    } else {
        drawText(" _ ", 14, SHIP_CX - 1, ship_y - 2);
        drawText("/#\\", 15, SHIP_CX - 1, ship_y - 1);
        drawText("\\_/", 14, SHIP_CX - 1, ship_y);
    }

    // --- Left: Speed scale ---
    for (var y = 2; y <= GROUND_Y; y++) {
        var ax_color = (y >= 8 && y <= 12) ? 10 : 8;
        var ax_char = (y % 4 === 2) ? "+" : "|";
        drawText(ax_char, ax_color, 4, y);
    }
    drawText("+50", 8, 0, 2);
    drawText("+25", 8, 0, 6);
    drawText("  0", 14, 0, 10);
    drawText("-25", 8, 0, 14);
    drawText("-50", 8, 0, 18);

    var v_row = velocity_to_row(vy);
    var v_color = (Math.abs(vy) <= 10) ? 10 : 12;
    drawText(">", v_color, 3, v_row);

    // --- Right: Altitude scale (dynamic) ---
    if (!zoomed) {
        // Full scale 5k..0
        drawText("5k", 8, 31, 2);
        drawText("4k", 8, 31, 5);
        drawText("3k", 8, 31, 8);
        drawText("2k", 8, 31, 12);
        drawText("1k", 8, 31, 15);
        drawText("0 ", 14, 31, 18);

        for (var y2 = 2; y2 <= GROUND_Y; y2++) {
            var is_tick = (y2 == 2 || y2 == 5 || y2 == 8 ||
                           y2 == 12 || y2 == 15 || y2 == 18);
            drawText(is_tick ? "+" : "|", 8, 33, y2);
        }
    } else {
        // Zoom scale 300..0
        drawText("300", 10, 31, 2);
        drawText("250", 10, 31, 5);
        drawText("200", 10, 31, 7);
        drawText("150", 10, 31, 10);
        drawText("100", 10, 31, 13);
        drawText(" 50", 10, 31, 15);
        drawText("  0", 14, 31, 18);

        var zoom_ticks = [2, 5, 7, 10, 13, 15, 18];
        for (var y2 = 2; y2 <= GROUND_Y; y2++) {
            var is_tick2 = false;
            for (var t = 0; t < zoom_ticks.length; t++) {
                if (zoom_ticks[t] === y2) { is_tick2 = true; break; }
            }
            drawText(is_tick2 ? "+" : "|", 10, 33, y2);
        }
    }

    drawText("<", 15, 34, ship_y);

    // Vertical separator
    for (var y3 = 1; y3 <= 18; y3++) {
        drawText("|", 8, 36, y3);
    }

    // --- Telemetry panel ---
    var tx = 38;
    drawText("LUNAR LANDER", 15, tx, 1);
    drawText("------------", 8, tx, 2);

    drawText("ALT  : " + Math.floor(h) + " m", 14, tx, 4);
    var v_sign = vy >= 0 ? "+" : "";
    drawText("V/S  : " + v_sign + Math.round(vy) + " m/s", v_color, tx, 5);
    drawText("FUEL : " + Math.floor(fuel) + " kg", 14, tx, 6);
    drawText("MASS : " + Math.floor(mass) + " kg", 14, tx, 7);

    // Fuel bar relative to initial_fuel
    var fuel_frac = Math.floor((fuel / initial_fuel) * 10);
    if (fuel_frac < 0) fuel_frac = 0;
    if (fuel_frac > 10) fuel_frac = 10;
    var bar = "";
    for (var b = 0; b < 10; b++) {
        bar += (b < fuel_frac) ? "#" : ".";
    }
    drawText("FUEL [" + bar + "]", fuel > initial_fuel * 0.15 ? 14 : 12, tx, 9);

    // Engine state
    if (engine_on) {
        drawText("THRUST: [####] ON ", 12, tx, 10);
    } else {
        drawText("THRUST: [....] OFF", 8, tx, 10);
    }

    drawText("SAFE: |V| <= 10", 8, tx, 12);
    if (game_state === 0) {
        if (Math.abs(vy) <= 10) {
            drawText("STATUS: [ SAFE ]", 10, tx, 13);
        } else {
            drawText("STATUS: [ FAST ]", 12, tx, 13);
        }
    }

    if (game_state === 0 && vy < -0.1) {
        var eta = h / (-vy);
        drawText("ETA  : " + Math.round(eta * 10) / 10 + " s", 8, tx, 15);
    }

    if (game_state === 0) {
        drawText("SPACE - THRUST", 14, tx, 17);
        drawText("ENTER - RESTART", 8, tx, 18);
    } else {
        drawText(message, game_state === 1 ? 10 : 12, tx, 17);
        drawText("ENTER - RESTART", 14, tx, 18);
    }
}

// ==================== Input ====================

function onInput(key) {
    if (key === KEY_SPACE) {
        if (game_state === 0 && fuel > 0) {
            engine_frames = 3;
        }
    } else if (key === KEY_ENTER) {
        if (game_state !== 0) {
            init_game();
        }
    }
}
