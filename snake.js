"use strict";
/**
 * @file SNAKE (for Last Call BBS)
 * @version 0.1
 *
 * Classic snake game for Last Call BBS.
 * Based on the Breakout example.
 */

const KEY_UP       = 17;
const KEY_DOWN     = 18;
const KEY_LEFT     = 19;
const KEY_RIGHT    = 20;
const KEY_SPACE    = 32;
const KEY_ENTER    = 10;
const KEY_BACKSPACE = 8;

// Board layout (same as Breakout)
const BOARD_XOFF   = 11;
const BOARD_YOFF   = 0;
const BOARD_WIDTH  = 32;
const BOARD_HEIGHT = 20;

// Inner playable grid
const GRID_X = BOARD_XOFF + 1;      // 12
const GRID_Y = BOARD_YOFF + 1;      // 1
const GRID_WIDTH  = BOARD_WIDTH  - 2;  // 30
const GRID_HEIGHT = BOARD_HEIGHT - 2;  // 18

const INITIAL_LENGTH   = 3;
const INITIAL_INTERVAL = 8;
const MIN_INTERVAL     = 3;

let running = 1;
let won = 0;
let buffer = '';
let enter_score = 0;
let highscores = [];

let snake = [];
let direction_x = 1;
let direction_y = 0;
let pending_dx  = 1;
let pending_dy  = 0;
let food_x = 0;
let food_y = 0;
let score = 0;
let move_tick = 0;
let move_interval = INITIAL_INTERVAL;

function getName() { return 'Snake'; }

function getRandomInt(range) { return Math.floor(Math.random() * range); }

function fromChr(c) { return String.fromCharCode(c); }

// ---------- Game logic ----------

function reset_game() {
    buffer = '';
    enter_score = 0;
    snake = [];
    let cx = Math.floor(GRID_WIDTH / 2);
    let cy = Math.floor(GRID_HEIGHT / 2);
    for (let i = 0; i < INITIAL_LENGTH; i++) {
        snake.push({ x: cx - i, y: cy });
    }
    direction_x = 1;  direction_y = 0;
    pending_dx  = 1;  pending_dy  = 0;
    score = 0;
    move_tick = 0;
    move_interval = INITIAL_INTERVAL;
    won = 0;
    spawn_food();
    running = 1;
}

function spawn_food() {
    for (let tries = 0; tries < 500; tries++) {
        let fx = getRandomInt(GRID_WIDTH);
        let fy = getRandomInt(GRID_HEIGHT);
        if (!is_snake_cell(fx, fy)) {
            food_x = fx;
            food_y = fy;
            return 1;
        }
    }
    return 0; // no free cell found
}

function is_snake_cell(gx, gy) {
    for (let i = 0; i < snake.length; i++) {
        if (snake[i].x == gx && snake[i].y == gy) return 1;
    }
    return 0;
}

function game_over() {
    running = 0;
    if (score > 0) {
        enter_score = 1;
    }
}

function move_snake() {
    // Commit pending direction
    direction_x = pending_dx;
    direction_y = pending_dy;

    let head = snake[0];
    let new_x = head.x + direction_x;
    let new_y = head.y + direction_y;

    // Wall collision
    if (new_x < 0 || new_x >= GRID_WIDTH ||
        new_y < 0 || new_y >= GRID_HEIGHT) {
        game_over();
        return;
    }

    let will_grow = (new_x == food_x && new_y == food_y);
    // If not growing, tail will vacate, so skip last segment
    let check_len = will_grow ? snake.length : snake.length - 1;
    for (let i = 0; i < check_len; i++) {
        if (snake[i].x == new_x && snake[i].y == new_y) {
            game_over();
            return;
        }
    }

    snake.unshift({ x: new_x, y: new_y });

    if (will_grow) {
        score++;
        // Speed up every 3 foods
        if (score % 3 == 0 && move_interval > MIN_INTERVAL) {
            move_interval--;
        }
        if (!spawn_food()) {
            won = 1;
            game_over();
            return;
        }
    } else {
        snake.pop();
    }
}

// ---------- Lifecycle ----------

function onConnect() {
    running = 1;
    load_savedata();
    reset_game();
}

function save_data() {
    if (typeof _bbs_save !== 'undefined') {
        _bbs_save_type('snake', 'highscores', highscores);
        _bbs_save();
    } else {
        saveData(JSON.stringify(highscores));
    }
}

function load_savedata() {
    if (typeof _bbs_load !== 'undefined') {
        if (!_bbs_load()) return 0;
        highscores = _bbs_load_type('snake', [], 'highscores');
        return 1;
    } else {
        let s = loadData();
        if (s != '') {
            highscores = JSON.parse(s);
        } else {
            return 0;
        }
    }
    return 1;
}

function set_hs() {
    if (highscores == undefined) highscores = [];
    highscores.push({ name: buffer, hs: score });
    highscores.sort(function(a, b) { return b.hs - a.hs; });
    if (highscores.length > 5) highscores = highscores.slice(0, 5);
    save_data();
}

// ---------- Drawing ----------

function draw_border() {
    drawBox(16, BOARD_XOFF, BOARD_YOFF, BOARD_WIDTH, BOARD_HEIGHT);
}

function draw_snake() {
    for (let i = 0; i < snake.length; i++) {
        let s  = snake[i];
        let px = GRID_X + s.x;
        let py = GRID_Y + s.y;
        if (i == 0) drawText('O', 14, px, py);
        else        drawText('o', 10, px, py);
    }
}

function draw_food() {
    drawText('*', 12, GRID_X + food_x, GRID_Y + food_y);
}

function draw_sidebar() {
    drawText('Instructions', 14, 43, 0);
    drawText('------------', 14, 43, 1);
    drawText(' Arrows Move', 14, 43, 2);
    drawText(' Eat Food To', 14, 43, 4);
    drawText(' Grow Longer', 14, 43, 5);
    drawText('  Score: ' + score, 14, 43, 7);
    drawText(' Length: ' + snake.length, 14, 43, 8);

    drawText(' Highscores ', 14, 43, 10);
    drawText('------------', 14, 43, 11);
    if (highscores == undefined) highscores = [];
    for (let i = 0; i < highscores.length && i < 5; i++) {
        let name = '' + highscores[i]['name'];
        let sc   = highscores[i]['hs'];
        drawText(' ' + name + ' ' + sc, 14, 43, 12 + i);
    }
}

function draw_game_over() {
    if (won) {
        drawText('YOU WIN!', 12, 20, 8);
    } else {
        drawText('GAME OVER', 10, 20, 8);
    }
    if (enter_score) {
        drawText('Enter', 14, 17, 11);
        drawText('Initials:', 14, 15, 12);
        drawText('' + buffer, 12, 25, 12);
    } else {
        drawText('Press', 14, 20, 11);
        drawText('Enter', 14, 20, 12);
    }
}

// ---------- Main loop ----------

function onUpdate() {
    clearScreen();
    draw_border();
    draw_sidebar();

    if (running) {
        move_tick++;
        if (move_tick >= move_interval) {
            move_tick = 0;
            move_snake();
        }
    }

    draw_snake();
    if (running) {
        draw_food();
    } else {
        draw_game_over();
    }
}

function onInput(key) {
    let k = fromChr(key.toString());

    // Score entry mode
    if (enter_score) {
        if (key == KEY_BACKSPACE) {
            buffer = buffer.substring(0, buffer.length - 1);
            return;
        }
        if (key == KEY_ENTER) {
            if (buffer.length == 0) buffer = '---';
            enter_score = 0;
            set_hs();
            return;  // user sees score first; second Enter restarts
        }
        if ((key >= 65 && key <= 90) || (key >= 97 && key <= 122) ||
            (key >= 48 && key <= 57)) {
            if (buffer.length < 3) {
                buffer += k.toUpperCase();
            }
        }
        return;
    }

    // Direction controls
    if (key == KEY_UP) {
        if (direction_y != 1) { pending_dx = 0; pending_dy = -1; }
    } else if (key == KEY_DOWN) {
        if (direction_y != -1) { pending_dx = 0; pending_dy = 1; }
    } else if (key == KEY_LEFT) {
        if (direction_x != 1) { pending_dx = -1; pending_dy = 0; }
    } else if (key == KEY_RIGHT) {
        if (direction_x != -1) { pending_dx = 1; pending_dy = 0; }
    } else if (key == KEY_ENTER || key == KEY_SPACE) {
        if (!running) reset_game();
    }
}
