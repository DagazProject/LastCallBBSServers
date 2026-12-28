"use strict";

var KEY_UP    = 17;
var KEY_DOWN  = 18;
var KEY_LEFT  = 19;
var KEY_RIGHT = 20;
var KEY_ENTER = 10;

var GRID_W = 30;
var GRID_H = 18;
var GRID_X = 12;
var GRID_Y = 1;

var STATE_UNCAPTURED = 0;
var STATE_CAPTURED   = 1;
var STATE_TRAIL      = 2;

var WIN_PERCENT      = 80;
var MAX_LIVES        = 3;
var INITIAL_ENEMIES  = 3;
var PLAYER_INTERVAL  = 3;
var ENEMY_INTERVAL   = 4;

var grid;
var player_x, player_y;
var player_dir_x, player_dir_y;
var player_cooldown;
var enemy_cooldown;
var enemies;
var lives;
var score;
var running;
var game_over_msg;

function getName() { return 'Xonix'; }

function in_bounds(x, y) { return x >= 0 && x < GRID_W && y >= 0 && y < GRID_H; }

function make_grid(val) {
    var g = [];
    for (var y = 0; y < GRID_H; y++) {
        g.push([]);
        for (var x = 0; x < GRID_W; x++) g[y].push(val);
    }
    return g;
}

function count_captured() {
    var c = 0;
    for (var y = 0; y < GRID_H; y++)
        for (var x = 0; x < GRID_W; x++)
            if (grid[y][x] == STATE_CAPTURED) c++;
    return c;
}

function init_grid() {
    grid = make_grid(STATE_UNCAPTURED);
    for (var x = 0; x < GRID_W; x++) {
        grid[0][x] = STATE_CAPTURED;
        grid[GRID_H - 1][x] = STATE_CAPTURED;
    }
    for (var y = 0; y < GRID_H; y++) {
        grid[y][0] = STATE_CAPTURED;
        grid[y][GRID_W - 1] = STATE_CAPTURED;
    }
}

function spawn_enemies(count) {
    enemies = [];
    for (var i = 0; i < count; i++) {
        var ex, ey, tries = 0;
        do {
            ex = 2 + Math.floor(Math.random() * (GRID_W - 4));
            ey = 2 + Math.floor(Math.random() * (GRID_H - 4));
            tries++;
        } while (grid[ey][ex] != STATE_UNCAPTURED && tries < 300);

        var dx = Math.random() < 0.5 ? 1 : -1;
        var dy = Math.random() < 0.5 ? 1 : -1;
        enemies.push({ x: ex, y: ey, dx: dx, dy: dy });
    }
}

function reset_level() {
    init_grid();
    spawn_enemies(INITIAL_ENEMIES);
    player_x = Math.floor(GRID_W / 2);
    player_y = 0;
    player_dir_x = 0; player_dir_y = 0;
    player_cooldown = 0;
    enemy_cooldown = 0;
}

function reset_game() {
    reset_level();
    lives = MAX_LIVES;
    score = 0;
    running = 1;
    game_over_msg = '';
}

function onConnect() { reset_game(); }

function onDeath() {
    lives--;
    for (var y = 0; y < GRID_H; y++)
        for (var x = 0; x < GRID_W; x++)
            if (grid[y][x] == STATE_TRAIL) grid[y][x] = STATE_UNCAPTURED;

    if (lives <= 0) {
        running = 0;
        game_over_msg = 'GAME OVER';
    } else {
        player_x = Math.floor(GRID_W / 2);
        player_y = 0;
        player_dir_x = 0; player_dir_y = 0;
    }
}

function close_draw() {
    for (var y = 0; y < GRID_H; y++)
        for (var x = 0; x < GRID_W; x++)
            if (grid[y][x] == STATE_TRAIL) grid[y][x] = STATE_CAPTURED;

    var visited = make_grid(false);
    var queue = [];
    for (var i = 0; i < enemies.length; i++) {
        var e = enemies[i];
        if (!visited[e.y][e.x]) {
            visited[e.y][e.x] = true;
            queue.push([e.x, e.y]);
        }
    }
    var head = 0;
    while (head < queue.length) {
        var cell = queue[head++];
        var cx = cell[0], cy = cell[1];
        var neighbors = [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]];
        for (var k = 0; k < 4; k++) {
            var nx = neighbors[k][0], ny = neighbors[k][1];
            if (in_bounds(nx, ny) && !visited[ny][nx] && grid[ny][nx] == STATE_UNCAPTURED) {
                visited[ny][nx] = true;
                queue.push([nx, ny]);
            }
        }
    }

    for (var y2 = 0; y2 < GRID_H; y2++) {
        for (var x2 = 0; x2 < GRID_W; x2++) {
            if (grid[y2][x2] == STATE_UNCAPTURED && !visited[y2][x2]) {
                grid[y2][x2] = STATE_CAPTURED;
                score++;
            }
        }
    }

    var surviving = [];
    for (var j = 0; j < enemies.length; j++) {
        var en = enemies[j];
        if (grid[en.y][en.x] == STATE_UNCAPTURED) surviving.push(en);
    }
    enemies = surviving;

    var pct = (count_captured() * 100) / (GRID_W * GRID_H);
    if (pct >= WIN_PERCENT) {
        running = 0;
        game_over_msg = 'YOU WIN!';
    }
}

function move_player() {
    if (player_dir_x == 0 && player_dir_y == 0) return;
    var nx = player_x + player_dir_x;
    var ny = player_y + player_dir_y;
    if (!in_bounds(nx, ny)) return;

    // NEW: player-enemy collision
    for (var i = 0; i < enemies.length; i++) {
        if (enemies[i].x == nx && enemies[i].y == ny) {
            onDeath();
            return;
        }
    }

    var was_drawing = (grid[player_y][player_x] == STATE_TRAIL);
    var target = grid[ny][nx];

    if (target == STATE_UNCAPTURED) {
        grid[ny][nx] = STATE_TRAIL;
        player_x = nx; player_y = ny;
    } else if (target == STATE_TRAIL) {
        player_x = nx; player_y = ny;
    } else {
        player_x = nx; player_y = ny;
        if (was_drawing) close_draw();
    }
}

// FIXED: perpendicular-first bounce, randomize, skip trail in bounce
function move_enemy(e) {
    var nx = e.x + e.dx;
    var ny = e.y + e.dy;

    // Forward cell is trail  player dies
    if (in_bounds(nx, ny) && grid[ny][nx] == STATE_TRAIL) return 'hit_trail';

    // Forward cell is uncaptured  move normally
    if (in_bounds(nx, ny) && grid[ny][nx] == STATE_UNCAPTURED) {
        e.x = nx; e.y = ny;
        return 'ok';
    }

    // Blocked — bounce. Try perpendicular first, then reverse.
    var dirs = [
        [e.dx, -e.dy],
        [-e.dx, e.dy],
        [-e.dx, -e.dy]
    ];
    // Randomize the two perpendicular options
    if (Math.random() < 0.5) {
        var tmp = dirs[0]; dirs[0] = dirs[1]; dirs[1] = tmp;
    }

    for (var i = 0; i < dirs.length; i++) {
        var ddx = dirs[i][0], ddy = dirs[i][1];
        var tx = e.x + ddx, ty = e.y + ddy;
        // Bounce skips trail cells (enemy prefers safe route, doesn't kill player)
        if (in_bounds(tx, ty) && grid[ty][tx] == STATE_UNCAPTURED) {
            e.dx = ddx; e.dy = ddy;
            e.x = tx; e.y = ty;
            return 'ok';
        }
    }

    // Truly trapped — stay put
    return 'ok';
}

function onUpdate() {
    if (running) {
        if (player_cooldown > 0) {
            player_cooldown--;
        } else if (player_dir_x != 0 || player_dir_y != 0) {
            move_player();
            player_cooldown = PLAYER_INTERVAL;
        }

        if (enemy_cooldown > 0) {
            enemy_cooldown--;
        } else {
            var hit = false;
            for (var i = 0; i < enemies.length; i++) {
                if (move_enemy(enemies[i]) == 'hit_trail') hit = true;
            }
            if (hit) onDeath();
            enemy_cooldown = ENEMY_INTERVAL;
        }
    }

    clearScreen();
    drawBox(16, 11, 0, 32, 20);

    for (var y = 0; y < GRID_H; y++) {
        var row_str = '';
        for (var x = 0; x < GRID_W; x++) {
            var cell = grid[y][x];
            if (cell == STATE_UNCAPTURED) row_str += '.';
            else if (cell == STATE_CAPTURED) row_str += '#';
            else row_str += '+';
        }
        drawText(row_str, 15, GRID_X, GRID_Y + y);
    }

    for (var j = 0; j < enemies.length; j++) {
        drawText('O', 12, GRID_X + enemies[j].x, GRID_Y + enemies[j].y);
    }
    drawText('@', 10, GRID_X + player_x, GRID_Y + player_y);

    var pct = Math.floor((count_captured() * 100) / (GRID_W * GRID_H));
    drawText(' XONIX ', 14, 44, 0);
    drawText('-------', 14, 44, 1);
    drawText(' Score: ' + score, 10, 44, 3);
    drawText(' Area:  ' + pct + '%', 10, 44, 4);
    drawText(' Goal:  ' + WIN_PERCENT + '%', 10, 44, 5);
    drawText(' Lives: ' + lives, 10, 44, 6);
    drawText('Arrows: Move', 14, 44, 8);

    if (!running) {
        drawText(game_over_msg, 12, 44, 10);
        drawText('Enter: New Game', 14, 44, 12);
    }
}

function onInput(key) {
    if (!running) {
        if (key == KEY_ENTER) reset_game();
        return;
    }
    if (key == KEY_LEFT)       { player_dir_x = -1; player_dir_y = 0; }
    else if (key == KEY_RIGHT) { player_dir_x = 1;  player_dir_y = 0; }
    else if (key == KEY_UP)    { player_dir_x = 0;  player_dir_y = -1; }
    else if (key == KEY_DOWN)  { player_dir_x = 0;  player_dir_y = 1; }
}
