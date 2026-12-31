"use strict";

// ==================== Constants ====================
var KEY_SPACE = 32;
var KEY_ENTER = 10;

// Physics (MK-61 Lunar-2 style integration: a = T/m - g, dm/dt = -rate)
var G            = 1.62;    // Moon gravity, m/s^2
var DRY_MASS     = 1200;    // kg (dry mass)
var INITIAL_FUEL = 900;     // kg (sufficient for landing)
var T_MAX        = 15000;   // N, engine thrust
var FUEL_RATE    = 28;      // kg/s
var DT           = 0.1;     // s per frame (30 fps -> 3x time scale)

// Layout constants (54 x 20 screen)
var H_MAX        = 5000;    // m, top of altitude scale
var GROUND_Y     = 18;
var PLAY_X       = 6;       // playfield start col
var PLAY_W       = 24;      // playfield width
var SHIP_CX      = 17;      // ship center col

// Speed scale range (+/- m/s)
var V_SCALE_MAX  = 50;

// ==================== State ====================
var h;                  // altitude, m
var vy;                 // vertical velocity, m/s (positive = up, negative = down)
var fuel;               // kg
var mass;               // kg
var engine_frames;      // remaining thrust frames (impulse timer)
var game_state;         // 0 = playing, 1 = landed ok, 2 = crashed
var message;
var tick;               // animation frame counter
var stars;

function getName() { return 'Lunar Lander'; }

// ==================== Init ====================

function init_game() {
    h = 3000 + Math.random() * 2000;   // 3..5 km
    vy = 0;
    fuel = INITIAL_FUEL;
    mass = DRY_MASS + fuel;
    engine_frames = 0;
    game_state = 0;
    message = "";
    tick = 0;

    // Fixed starfield inside playfield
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
    // Map 0..5000m -> row 18..2
    var y = Math.round(GROUND_Y - (alt / H_MAX) * 16);
    if (y < 2) y = 2;
    if (y > GROUND_Y) y = GROUND_Y;
    return y;
}

function velocity_to_row(v) {
    // Center row 10 = 0 m/s, top row 2 = +50, bottom row 18 = -50
    var y = Math.round(10 - (v / V_SCALE_MAX) * 8);
    if (y < 2) y = 2;
    if (y > GROUND_Y) y = GROUND_Y;
    return y;
}

function render() {
    clearScreen();

    // --- 1. Starfield ---
    for (var i = 0; i < stars.length; i++) {
        drawText(".", 8, stars[i][0], stars[i][1]);
    }

    // --- 2. Lunar surface (24 chars) ---
    drawText("/\\_/\\___[======]___/\\_/\\", 10, PLAY_X, GROUND_Y);

    // --- 3. Ship and flame ---
    var ship_y = altitude_to_row(h);
    var engine_on = (engine_frames > 0 && fuel > 0 && game_state === 0);

    // Flame (below ship)
    if (engine_on) {
        var f1 = (Math.floor(tick / 2) % 2 === 0) ? "*" : "^";
        if (ship_y + 1 <= 17) {
            drawText(f1, 12, SHIP_CX, ship_y + 1);
        }
        if (ship_y + 2 <= 17 && Math.floor(tick / 2) % 2 === 0) {
            drawText("'", 14, SHIP_CX, ship_y + 2);
        }
    }

    // Ship (3 chars wide, 3 rows high)
    if (game_state === 2) {
        // Crashed: mark as X
        drawText(" X ", 12, SHIP_CX - 1, ship_y - 1);
    } else {
        drawText(" _ ", 14, SHIP_CX - 1, ship_y - 2);
        drawText("/#\\", 15, SHIP_CX - 1, ship_y - 1);
        drawText("\\_/", 14, SHIP_CX - 1, ship_y);
    }

    // --- 4. Left: Speed scale ---
    // Axis at col 4, labels at 0..2, marker '>' at col 3
    for (var y = 2; y <= GROUND_Y; y++) {
        var ax_color = (y >= 8 && y <= 12) ? 10 : 8; // safe zone +/-10 m/s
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

    // --- 5. Right: Altitude scale ---
    // Labels at 31..32, axis at 33, marker '<' at 34
    drawText("5k", 8, 31, 2);
    drawText("4k", 8, 31, 5);
    drawText("3k", 8, 31, 8);
    drawText("2k", 8, 31, 12);
    drawText("1k", 8, 31, 15);
    drawText("0 ", 14, 31, 18);

    for (var y2 = 2; y2 <= GROUND_Y; y2++) {
        var is_tick = (y2 == 2 || y2 == 5 || y2 == 8 || y2 == 12 || y2 == 15 || y2 == 18);
        drawText(is_tick ? "+" : "|", 8, 33, y2);
    }
    drawText("<", 15, 34, ship_y);

    // --- 6. Vertical separator ---
    for (var y3 = 1; y3 <= 18; y3++) {
        drawText("|", 8, 36, y3);
    }

    // --- 7. Telemetry panel (cols 38..53) ---
    var tx = 38;
    drawText("LUNAR LANDER", 15, tx, 1);
    drawText("------------", 8, tx, 2);

    drawText("ALT  : " + Math.floor(h) + " m", 14, tx, 4);
    var v_sign = vy >= 0 ? "+" : "";
    drawText("V/S  : " + v_sign + Math.round(vy) + " m/s", v_color, tx, 5);
    drawText("FUEL : " + Math.floor(fuel) + " kg", 14, tx, 6);
    drawText("MASS : " + Math.floor(mass) + " kg", 14, tx, 7);

    // Fuel bar (10 segments)
    var fuel_frac = Math.floor((fuel / INITIAL_FUEL) * 10);
    if (fuel_frac < 0) fuel_frac = 0;
    if (fuel_frac > 10) fuel_frac = 10;
    var bar = "";
    for (var b = 0; b < 10; b++) {
        bar += (b < fuel_frac) ? "#" : ".";
    }
    drawText("FUEL [" + bar + "]", fuel > 150 ? 14 : 12, tx, 9);

    // Engine indicator
    if (engine_on) {
        drawText("THRUST: [####] ON ", 12, tx, 10);
    } else {
        drawText("THRUST: [....] OFF", 8, tx, 10);
    }

    // Safe velocity indicator
    drawText("SAFE: |V| <= 10", 8, tx, 12);
    if (game_state === 0) {
        if (Math.abs(vy) <= 10) {
            drawText("STATUS: [ SAFE ]", 10, tx, 13);
        } else {
            drawText("STATUS: [ FAST ]", 12, tx, 13);
        }
    }

    // ETA to impact
    if (game_state === 0 && vy < -0.1) {
        var eta = h / (-vy);
        drawText("ETA  : " + Math.round(eta * 10) / 10 + " s", 8, tx, 15);
    }

    // Controls / Result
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
            // Each tap gives a 3-frame impulse (0.3s sim).
            // Holding Space (OS repeat) keeps engine continuous.
            engine_frames = 3;
        }
    } else if (key === KEY_ENTER) {
        if (game_state !== 0) {
            init_game();
        }
    }
}
