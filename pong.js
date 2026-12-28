"use strict";
/**
 * @file PONG (for Last Call BBS)
 * @version 0.1
 *
 * Player (left) vs AI (right).
 * Player controls left paddle with Up/Down keys.
 * First to WIN_SCORE points wins.
 *
 * Note: KEY_UP=17 / KEY_DOWN=18 assumed (same as snake example).
 * If these don't register on your LCB build, try 65 ('A') / 66 ('B')
 * or 119 ('w') / 115 ('s').
 */

const KEY_UP    = 17;
const KEY_DOWN  = 18;
const KEY_ENTER = 10;

const PADDLE_W   = 2;
const PADDLE_H   = 3;
const LEFT_PADDLE_X  = 13;   // occupies x = 13, 14
const RIGHT_PADDLE_X = 39;   // occupies x = 39, 40

const FIELD_X_MIN = 12;
const FIELD_X_MAX = 41;
const FIELD_Y_MIN = 1;
const FIELD_Y_MAX = 18;

const PADDLE_Y_MIN = 2;      // paddle never touches top wall
const PADDLE_Y_MAX = 15;     // paddle never touches bottom wall

const WIN_SCORE = 5;

const BALL_SPEED   = 0.6;
const PLAYER_SPEED = 0.8;
const AI_SPEED     = 0.35;
const PADDLE_GLIDE_FRAMES = 4;
const SERVE_DELAY  = 20;

let ball_x = 26.5;
let ball_y = 9.5;
let ball_vx = 0;
let ball_vy = 0;
let serve_delay = 0;

let left_paddle_y  = 8;
let right_paddle_y = 8;
let paddle_glide     = 0;
let paddle_glide_dir = 0;

let player_score = 0;
let ai_score = 0;
let running = 1;
let winner = 0;   // 0 = none, 1 = player, 2 = AI

function getName() { return 'Pong'; }
function fromChr(c) { return String.fromCharCode(c); }

function clamp_paddle(y) {
    if (y < PADDLE_Y_MIN) return PADDLE_Y_MIN;
    if (y > PADDLE_Y_MAX) return PADDLE_Y_MAX;
    return y;
}

function reset_ball(serving_to_player) {
    ball_x = 26.5;
    ball_y = 9.5;
    ball_vy = (Math.random() - 0.5) * BALL_SPEED * 0.5;
    let vx_mag = Math.sqrt(Math.max(0, BALL_SPEED * BALL_SPEED - ball_vy * ball_vy));
    ball_vx = serving_to_player ? -vx_mag : vx_mag;
    serve_delay = SERVE_DELAY;
}

function reset_match() {
    player_score = 0;
    ai_score = 0;
    left_paddle_y = 8;
    right_paddle_y = 8;
    running = 1;
    winner = 0;
    reset_ball(Math.random() < 0.5);
}

function onConnect() {
    reset_match();
}

function check_left_paddle() {
    if (ball_vx >= 0) return false;
    let bx = Math.floor(ball_x);
    let by = Math.floor(ball_y);
    let py = Math.floor(left_paddle_y);
    if (bx >= LEFT_PADDLE_X && bx < LEFT_PADDLE_X + PADDLE_W) {
        if (by >= py && by < py + PADDLE_H) return true;
    }
    return false;
}

function check_right_paddle() {
    if (ball_vx <= 0) return false;
    let bx = Math.floor(ball_x);
    let by = Math.floor(ball_y);
    let py = Math.floor(right_paddle_y);
    if (bx >= RIGHT_PADDLE_X && bx < RIGHT_PADDLE_X + PADDLE_W) {
        if (by >= py && by < py + PADDLE_H) return true;
    }
    return false;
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

    // Nudge ball out of paddle cell so it doesn't re-collide next frame
    if (direction == 1) ball_x = LEFT_PADDLE_X + PADDLE_W + 0.5;
    else                ball_x = RIGHT_PADDLE_X - 0.5;
}

function update_ball() {
    ball_x += ball_vx;
    ball_y += ball_vy;

    if (check_left_paddle())       bounce_off_paddle(left_paddle_y,  1);
    else if (check_right_paddle()) bounce_off_paddle(right_paddle_y, -1);

    // Top / bottom walls
    if (ball_y <= FIELD_Y_MIN) {
        ball_y = FIELD_Y_MIN;
        ball_vy = Math.abs(ball_vy);
    }
    if (ball_y >= FIELD_Y_MAX) {
        ball_y = FIELD_Y_MAX;
        ball_vy = -Math.abs(ball_vy);
    }

    // Scoring
    if (ball_x < FIELD_X_MIN) {
        ai_score++;
        if (ai_score >= WIN_SCORE) { winner = 2; running = 0; }
        else reset_ball(true);          // serve toward player
    } else if (ball_x > FIELD_X_MAX) {
        player_score++;
        if (player_score >= WIN_SCORE) { winner = 1; running = 0; }
        else reset_ball(false);         // serve toward AI
    }
}

function update_ai() {
    let target_y;
    if (ball_vx > 0 && ball_x > 26) {
        target_y = ball_y - 1;          // track ball coming toward AI
    } else {
        target_y = 8;                   // idle at center
    }
    target_y = clamp_paddle(target_y);

    if (right_paddle_y < target_y - 0.5)      right_paddle_y += AI_SPEED;
    else if (right_paddle_y > target_y + 0.5) right_paddle_y -= AI_SPEED;
    right_paddle_y = clamp_paddle(right_paddle_y);
}

function onUpdate() {
    if (running) {
        // Player paddle glide
        if (paddle_glide > 0) {
            left_paddle_y += PLAYER_SPEED * paddle_glide_dir;
            left_paddle_y = clamp_paddle(left_paddle_y);
            paddle_glide--;
        }
        update_ai();

        if (serve_delay > 0) serve_delay--;
        else                 update_ball();
    }

    // --- Draw ---
    clearScreen();
    drawBox(16, 11, 0, 32, 20);

    // Center net
    for (let y = 1; y <= 18; y += 2) {
        drawText('|', 4, 26, y);
    }

    // Paddles
    drawBox(10, LEFT_PADDLE_X,  Math.floor(left_paddle_y),  PADDLE_W, PADDLE_H);
    drawBox(14, RIGHT_PADDLE_X, Math.floor(right_paddle_y), PADDLE_W, PADDLE_H);

    // Ball
    drawText('O', 15, Math.floor(ball_x), Math.floor(ball_y));

    // Sidebar
    drawText('YOU: ' + player_score, 10, 44, 0);
    drawText('CPU: ' + ai_score,     12, 44, 1);

    drawText(' Controls ', 14, 43, 3);
    drawText('----------', 14, 43, 4);
    drawText(' Up/Down  ', 14, 43, 5);
    drawText('  Move   ', 14, 43, 6);
    drawText(' Your    ', 14, 43, 7);
    drawText(' Paddle  ', 14, 43, 8);

    drawText('First To', 14, 43, 10);
    drawText(' ' + WIN_SCORE + ' Points', 14, 43, 11);

    if (!running) {
        if (winner == 1) drawText('YOU WIN!', 12, 43, 13);
        else             drawText('CPU WINS', 10, 43, 13);
        drawText('Enter To', 14, 43, 15);
        drawText(' Replay ', 14, 43, 16);
    }
}

function onInput(key) {
    if (!running) {
        if (key == KEY_ENTER) reset_match();
        return;
    }
    if (key == KEY_UP) {
        paddle_glide_dir = -1;
        paddle_glide = PADDLE_GLIDE_FRAMES;
    } else if (key == KEY_DOWN) {
        paddle_glide_dir = 1;
        paddle_glide = PADDLE_GLIDE_FRAMES;
    }
}
