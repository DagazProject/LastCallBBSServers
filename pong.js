"use strict";
/**
 * @file PONG (for Last Call BBS)
 * @version 0.3
 *
 * Modes:
 *   - VS CPU (Easy / Normal / Hard) — bot controls LEFT paddle, human controls RIGHT
 *   - 2 Players — P1 (RIGHT) uses Up/Down, P2 (LEFT) uses W/S
 *
 * v0.3: Sides swapped — right paddle is Player 1 (Arrows), left is CPU or P2 (W/S).
 */

// ---------- Key codes ----------
const KEY_UP    = 17;
const KEY_DOWN  = 18;
const KEY_ENTER = 10;
const KEY_W     = 119;   // 'w'
const KEY_S     = 115;   // 's'
const KEY_M     = 109;   // 'm' — return to menu
const KEY_1     = 49;
const KEY_2     = 50;
const KEY_3     = 51;
const KEY_4     = 52;

// ---------- Board layout ----------
const PADDLE_W   = 2;
const PADDLE_H   = 3;
const LEFT_PADDLE_X  = 13;
const RIGHT_PADDLE_X = 39;

const FIELD_X_MIN = 12;
const FIELD_X_MAX = 41;
const FIELD_Y_MIN = 1;
const FIELD_Y_MAX = 18;

const PADDLE_Y_MIN = 2;
const PADDLE_Y_MAX = 15;

// ---------- Physics ----------
const WIN_SCORE    = 5;
const BALL_SPEED   = 0.6;
const PLAYER_SPEED = 0.8;
const PADDLE_GLIDE_FRAMES = 4;
const SERVE_DELAY  = 20;

// ---------- Modes ----------
const MODE_MENU   = 0;
const MODE_VS_CPU = 1;
const MODE_2P     = 2;

// ---------- Bot difficulty ----------
const DIFF_EASY   = 0;
const DIFF_NORMAL = 1;
const DIFF_HARD   = 2;
const AI_SPEEDS  = [0.20, 0.35, 0.55];
const DIFF_NAMES = ['Easy', 'Normal', 'Hard'];

// ---------- State ----------
let game_mode       = MODE_MENU;
let bot_difficulty  = DIFF_NORMAL;
let menu_selection  = 1;   // 0=CPU Easy, 1=CPU Normal, 2=CPU Hard, 3=2P

let ball_x = 26.5;
let ball_y = 9.5;
let ball_vx = 0;
let ball_vy = 0;
let serve_delay = 0;

let left_paddle_y  = 8;
let right_paddle_y = 8;
let left_glide = 0,  left_glide_dir  = 0;
let right_glide = 0, right_glide_dir = 0;

let left_score  = 0;   // LEFT  = CPU or P2
let right_score = 0;   // RIGHT = YOU or P1
let running = 1;
let winner = 0;   // 0 = none, 1 = right (YOU/P1), 2 = left (CPU/P2)

function getName() { return 'Pong'; }
function fromChr(c) { return String.fromCharCode(c); }

function clamp_paddle(y) {
    if (y < PADDLE_Y_MIN) return PADDLE_Y_MIN;
    if (y > PADDLE_Y_MAX) return PADDLE_Y_MAX;
    return y;
}

// ---------- Lifecycle ----------

function onConnect() {
    game_mode = MODE_MENU;
    menu_selection = 1;
}

function reset_ball(serving_to_left) {
    ball_x = 26.5;
    ball_y = 9.5;
    ball_vy = (Math.random() - 0.5) * BALL_SPEED * 0.5;
    let vx_mag = Math.sqrt(Math.max(0, BALL_SPEED * BALL_SPEED - ball_vy * ball_vy));
    ball_vx = serving_to_left ? -vx_mag : vx_mag;
    serve_delay = SERVE_DELAY;
}

function reset_match() {
    left_score = 0;
    right_score = 0;
    left_paddle_y = 8;
    right_paddle_y = 8;
    left_glide = right_glide = 0;
    running = 1;
    winner = 0;
    reset_ball(Math.random() < 0.5);
}

// ---------- Collision ----------

function check_left_paddle() {
    if (ball_vx >= 0) return false;
    let bx = Math.floor(ball_x), by = Math.floor(ball_y), py = Math.floor(left_paddle_y);
    return bx >= LEFT_PADDLE_X && bx < LEFT_PADDLE_X + PADDLE_W &&
           by >= py && by < py + PADDLE_H;
}

function check_right_paddle() {
    if (ball_vx <= 0) return false;
    let bx = Math.floor(ball_x), by = Math.floor(ball_y), py = Math.floor(right_paddle_y);
    return bx >= RIGHT_PADDLE_X && bx < RIGHT_PADDLE_X + PADDLE_W &&
           by >= py && by < py + PADDLE_H;
}

function bounce_off_paddle(paddle_y, direction) {
    let center_y = paddle_y + PADDLE_H / 2 - 0.5;
    let rel = (ball_y - center_y) / (PADDLE_H / 2);
    if (rel < -1) rel = -1;
    if (rel >  1) rel =  1;

    let speed = Math.sqrt(ball_vx * ball_vx + ball_vy * ball_vy);
    let new_vy = rel * speed * 0.75;
    let new_vx = Math.sqrt(Math.max(0, speed * speed - new_vy * new_vy));

    ball_vx = direction * new_vx;
    ball_vy = new_vy;

    if (direction == 1) ball_x = LEFT_PADDLE_X + PADDLE_W + 0.5;
    else                ball_x = RIGHT_PADDLE_X - 0.5;
}

// ---------- Update ----------

function update_ball() {
    ball_x += ball_vx;
    ball_y += ball_vy;

    if (check_left_paddle())       bounce_off_paddle(left_paddle_y,  1);
    else if (check_right_paddle()) bounce_off_paddle(right_paddle_y, -1);

    if (ball_y <= FIELD_Y_MIN) { ball_y = FIELD_Y_MIN; ball_vy =  Math.abs(ball_vy); }
    if (ball_y >= FIELD_Y_MAX) { ball_y = FIELD_Y_MAX; ball_vy = -Math.abs(ball_vy); }

    if (ball_x < FIELD_X_MIN) {
        // Ball went past LEFT paddle -> RIGHT side scores
        right_score++;
        if (right_score >= WIN_SCORE) { winner = 1; running = 0; }
        else reset_ball(true);
    } else if (ball_x > FIELD_X_MAX) {
        // Ball went past RIGHT paddle -> LEFT side scores
        left_score++;
        if (left_score >= WIN_SCORE) { winner = 2; running = 0; }
        else reset_ball(false);
    }
}

function update_ai() {
    // AI now controls LEFT paddle
    let target_y;
    if (ball_vx < 0 && ball_x < 26) target_y = ball_y - 1;
    else                            target_y = 8;
    target_y = clamp_paddle(target_y);

    let speed = AI_SPEEDS[bot_difficulty];
    if (left_paddle_y < target_y - 0.5)      left_paddle_y += speed;
    else if (left_paddle_y > target_y + 0.5) left_paddle_y -= speed;
    left_paddle_y = clamp_paddle(left_paddle_y);
}

function update_left_player() {
    if (left_glide > 0) {
        left_paddle_y += PLAYER_SPEED * left_glide_dir;
        left_paddle_y = clamp_paddle(left_paddle_y);
        left_glide--;
    }
}

function update_right_player() {
    if (right_glide > 0) {
        right_paddle_y += PLAYER_SPEED * right_glide_dir;
        right_paddle_y = clamp_paddle(right_paddle_y);
        right_glide--;
    }
}

// ---------- Main loop ----------

function onUpdate() {
    if (game_mode == MODE_MENU) {
        draw_menu();
        return;
    }

    if (running) {
        update_right_player();          // Human / P1 always on RIGHT
        if (game_mode == MODE_VS_CPU) update_ai();          // CPU on LEFT
        else                          update_left_player(); // P2 on LEFT

        if (serve_delay > 0) serve_delay--;
        else                 update_ball();
    }

    clearScreen();
    drawBox(16, 11, 0, 32, 20);
    for (let y = 1; y <= 18; y += 2) drawText('|', 4, 26, y);

    drawBox(10, LEFT_PADDLE_X,  Math.floor(left_paddle_y),  PADDLE_W, PADDLE_H);
    drawBox(14, RIGHT_PADDLE_X, Math.floor(right_paddle_y), PADDLE_W, PADDLE_H);
    drawText('O', 15, Math.floor(ball_x), Math.floor(ball_y));

    // Sidebar
    let left_label  = (game_mode == MODE_VS_CPU) ? 'CPU' : 'P2';
    let right_label = (game_mode == MODE_VS_CPU) ? 'YOU' : 'P1';
    drawText(left_label  + ': ' + left_score,  10, 43, 0);
    drawText(right_label + ': ' + right_score, 12, 43, 1);
    if (game_mode == MODE_VS_CPU) {
        drawText(DIFF_NAMES[bot_difficulty], 14, 43, 2);
        drawText('Up/Down  ', 14, 43, 4);
        drawText(' Move    ', 14, 43, 5);
    } else {
        drawText('P2: W/S  ', 10, 43, 4);
        drawText('P1: Up/Dn', 12, 43, 5);
    }

    drawText('First To ' + WIN_SCORE, 14, 43, 7);
    drawText('M: Menu  ', 14, 43, 9);

    if (!running) {
        let win_msg;
        if (winner == 1) win_msg = (game_mode == MODE_VS_CPU) ? 'YOU WIN!' : 'P1 WINS!';
        else             win_msg = (game_mode == MODE_VS_CPU) ? 'CPU WINS' : 'P2 WINS!';
        drawText(win_msg, 12, 43, 11);
        drawText('Enter: Replay', 14, 43, 13);
        drawText('M: Menu    ', 14, 43, 14);
    }
}

function draw_menu() {
    clearScreen();
    drawBox(16, 11, 0, 32, 20);

    drawText('=== PONG ===', 14, 20, 3);
    drawText('Select Mode:', 14, 20, 6);

    let options = [
        'VS CPU (Easy)',
        'VS CPU (Normal)',
        'VS CPU (Hard)',
        '2 Players'
    ];

    for (let i = 0; i < options.length; i++) {
        let prefix = (i == menu_selection) ? '> ' : '  ';
        let color  = (i == menu_selection) ? 14 : 7;
        drawText(prefix + (i + 1) + ') ' + options[i], color, 14, 8 + i * 2);
    }

    drawText('Up/Down: Select', 10, 17, 17);
    drawText('Enter: Start',   10, 17, 18);
}

// ---------- Input ----------

function onInput(key) {
    // ---- Menu ----
    if (game_mode == MODE_MENU) {
        if (key == KEY_UP) {
            menu_selection--;
            if (menu_selection < 0) menu_selection = 3;
        } else if (key == KEY_DOWN) {
            menu_selection++;
            if (menu_selection > 3) menu_selection = 0;
        } else if (key == KEY_1) menu_selection = 0;
        else if (key == KEY_2) menu_selection = 1;
        else if (key == KEY_3) menu_selection = 2;
        else if (key == KEY_4) menu_selection = 3;
        else if (key == KEY_ENTER) {
            if (menu_selection < 3) {
                game_mode      = MODE_VS_CPU;
                bot_difficulty = menu_selection;
            } else {
                game_mode      = MODE_2P;
            }
            reset_match();
        }
        return;
    }

    // ---- In-game ----
    if (key == KEY_M) {
        game_mode = MODE_MENU;
        return;
    }

    if (!running) {
        if (key == KEY_ENTER) reset_match();
        return;
    }

    // RIGHT paddle (Player 1 / Human): Up / Down
    if (key == KEY_UP) {
        right_glide_dir = -1;
        right_glide = PADDLE_GLIDE_FRAMES;
    } else if (key == KEY_DOWN) {
        right_glide_dir = 1;
        right_glide = PADDLE_GLIDE_FRAMES;
    }

    // LEFT paddle (P2): W / S, only in 2P mode
    if (game_mode == MODE_2P) {
        if (key == KEY_W || key == 87) {
            left_glide_dir = -1;
            left_glide = PADDLE_GLIDE_FRAMES;
        } else if (key == KEY_S || key == 83) {
            left_glide_dir = 1;
            left_glide = PADDLE_GLIDE_FRAMES;
        }
    }
}
