"use strict";
/**
 * @file BREAKOUT (for Last Call BBS)
 * @version 1.03
 *
 * Changes:
 *
 * v0.1 (2022-08-02):
 * - First implementation
 * - Playable breakout
 * - Block and paddle collision detection
 * - Blocks require multiple hits to break
 * - Displaying instructions
 * - Highscore tracking
 * - Initial release on Reddit
 *
 * v0.20 (2022-08-02):
 * - Fixed score not resetting to zero
 * - High scores sort fixed
 *
 * v0.21 (2022-08-05):
 * - Actually fixed highscore sorting
 * - Updated to support Classic BBS
 *
 * v0.22 (2022-08-06):
 * - Fixed high score asking to re-enter initials on reload.
 *
 * v0.23 (2022-08-06):
 * - API for save/load changed to allow default values.
 *
 * v1.00 (2026-12-28)
 * - Responsiveness has been improved through the use of Deepseek.
 *
 * v1.01 (2026-12-30)
 * - Added powerups dropped from fully destroyed blocks:
 *   L - enlarge paddle
 *   S - shrink paddle
 *   T - sticky ball
 *   C - double cannon
 *   M - triple balls
 *   F - piercing ball
 *   X - reset all effects
 *
 * v1.02 (2026-12-30)
 * - Initial lives increased to 5.
 * - Powerup L now adds one extra life (no longer enlarges paddle).
 *
 * v1.03 (2026-12-31)
 * - All coordinates passed to drawBox/drawText are integers (emulator compat).
 * - paddle_speed = 1.0 -> paddle_x stays integer.
 * - PADDLE_GLIDE_FRAMES = 6 -> several cells per single key press.
 * - Math.floor on ball/powerup positions at draw time.
 */

const KEY_LEFT  = 19;
const KEY_RIGHT = 20;
const KEY_SPACE = 32;
const KEY_ENTER = 10;

const max_lives         = 5;
let paddle_width        = 8;
const base_paddle_width = 8;
const min_paddle_width  = 4;
const max_paddle_width  = 14;
const paddle_height     = 2;
const block_width       = 6;
const block_height      = 2;
const window_width      = 54;
const window_bottom     = 20;
const puck_leak         = 30;
const board_width       = 5;
const board_height      = 3;
const xoff              = 12;
const yoff              = 0;
const block_life        = 2;

// How many frames the paddle keeps gliding after a key event.
// One tap = paddle_speed * PADDLE_GLIDE_FRAMES cells.
// Hold = paddle_speed cells per frame (bounded, independent of OS repeat).
const PADDLE_GLIDE_FRAMES = 6;

// Powerup settings
const POWERUP_DURATION = 300;
const POWERUP_SPEED    = 0.25;
const MAX_BALLS        = 12;

// paddle_speed = 1.0 keeps paddle_x integer (emulator-friendly).
let puck_speed       = 0.6;
let paddle_speed     = 1.0;
let running          = 1;
let buffer           = '';
let lives            = max_lives;
let score            = 0;
let highscores       = [];
let status           = '';
let paddle_x         = 0;
let paddle_glide     = 0;
let paddle_glide_dir = 0;
let last_move_x_dir  = 1;
let enter_score      = 0;
let blocks           = [];

// Multiple balls
let balls = [];

// Falling powerups: { x, y, type }
let powerups = [];

// Timed effects
let active_effects = { L: 0, S: 0, T: 0, C: 0, F: 0 };

function getName() { return 'Breakout'; }

function create_blocks()
{
    blocks = [];
    let sz = board_width * board_height;
    for (let i = 0; i < sz; i++)
    {
        blocks.push(block_life);
    }
}

function onConnect()
{
    running = 1;
    load_savedata();
    create_blocks();
    reset_effects();
    reset_puck();
}

function save_data()
{
    if (typeof _bbs_save !== 'undefined')
    {
        _bbs_save_type('breakout', 'highscores', highscores);
        _bbs_save();
    }
    else
    {
        saveData(JSON.stringify(highscores));
    }
}

function load_savedata()
{
    if (typeof _bbs_load !== 'undefined')
    {
        if (!_bbs_load()) return 0;
        highscores = _bbs_load_type('breakout', [], 'highscores');
        return 1;
    }
    else
    {
        let s = loadData();
        if (s != '')
        {
            highscores = JSON.parse(s);
        }
        else return 0;
    }

    return 1;
}

function lost()
{
    lives--;

    if (lives > 0)
    {
        reset_puck();
    }
    else
    {
        running = 0;
        if (score > 0)
        {
            buffer = '';
            enter_score = 1;
        }
    }
}

function set_hs()
{
    if (highscores == undefined) highscores = [];
    highscores.push({ name: buffer, hs: score });
    highscores.sort(function(a, b) { return b.hs - a.hs; });
    save_data();
}

function reset_puck()
{
    balls = [];
    balls.push({
        x: window_width / 2 + paddle_x + last_move_x_dir,
        y: window_bottom - paddle_height,
        dx: last_move_x_dir,
        dy: -1,
        attached: true,
        sticky: false,
        offset: last_move_x_dir
    });
    powerups = [];
}

function reset_effects()
{
    active_effects = { L: 0, S: 0, T: 0, C: 0, F: 0 };
    paddle_width = base_paddle_width;
}

function launch_ball(ball)
{
    if (!ball.attached) return;

    ball.attached = false;
    ball.sticky = false;
    ball.y -= 1;
    ball.dy = -1;

    if (active_effects.C > 0)
    {
        ball.dx = -1;

        if (balls.length < MAX_BALLS)
        {
            let bx = ball.x + 1;
            if (bx > 41) bx = 41;

            balls.push({
                x: bx,
                y: ball.y,
                dx: 1,
                dy: -1,
                attached: false,
                sticky: false,
                offset: 0
            });
        }
    }
    else
    {
        ball.dx = last_move_x_dir;
    }
}

function launch_attached_balls()
{
    let snapshot = balls.slice();

    for (let i = 0; i < snapshot.length; i++)
    {
        if (snapshot[i].attached)
        {
            launch_ball(snapshot[i]);
        }
    }
}

function release_sticky_balls()
{
    let snapshot = balls.slice();

    for (let i = 0; i < snapshot.length; i++)
    {
        let ball = snapshot[i];

        if (ball.attached && ball.sticky)
        {
            launch_ball(ball);
        }
    }
}

function triple_balls()
{
    let snapshot = balls.slice();

    for (let i = 0; i < snapshot.length; i++)
    {
        if (balls.length >= MAX_BALLS) break;

        let b = snapshot[i];

        let c1 = {
            x: b.x - 1,
            y: b.y,
            dx: b.dx === 0 ? 1 : -b.dx,
            dy: b.dy,
            attached: b.attached,
            sticky: b.sticky,
            offset: b.attached ? b.offset - 2 : 0
        };

        let c2 = {
            x: b.x + 1,
            y: b.y,
            dx: b.dx === 0 ? 1 : b.dx,
            dy: b.dy === 0 ? -1 : -b.dy,
            attached: b.attached,
            sticky: b.sticky,
            offset: b.attached ? b.offset + 2 : 0
        };

        if (c1.attached)
        {
            c1.y = b.y;
            c1.dy = b.dy;
        }

        if (c2.attached)
        {
            c2.y = b.y;
            c2.dy = b.dy;
        }

        balls.push(c1);

        if (balls.length < MAX_BALLS)
        {
            balls.push(c2);
        }
    }
}

function apply_powerup(type)
{
    if (type === 'L')
    {
        lives++;
    }
    else if (type === 'S')
    {
        paddle_width = Math.max(min_paddle_width, paddle_width - 2);
        active_effects.S = POWERUP_DURATION;
    }
    else if (type === 'T')
    {
        active_effects.T = POWERUP_DURATION;
    }
    else if (type === 'C')
    {
        active_effects.C = POWERUP_DURATION;
    }
    else if (type === 'F')
    {
        active_effects.F = POWERUP_DURATION;
    }
    else if (type === 'M')
    {
        triple_balls();
    }
    else if (type === 'X')
    {
        reset_effects();
        release_sticky_balls();
    }
}

function update_effects()
{
    for (let key in active_effects)
    {
        if (active_effects[key] > 0)
        {
            active_effects[key]--;

            if (active_effects[key] === 0)
            {
                if (key === 'S')
                {
                    paddle_width = base_paddle_width;
                }
                else if (key === 'T')
                {
                    release_sticky_balls();
                }
            }
        }
    }
}

function spawn_powerup(x, y)
{
    let types = ['L', 'S', 'T', 'C', 'M', 'F', 'X'];
    let type = types[getRandomInt(types.length)];
    powerups.push({ x: x, y: y, type: type });
}

function update_powerups()
{
    let paddle_left = window_width / 2 - paddle_width / 2 + paddle_x;
    let paddle_y = window_bottom - paddle_height;

    for (let i = powerups.length - 1; i >= 0; i--)
    {
        let p = powerups[i];
        p.y += POWERUP_SPEED;

        if (p.y >= window_bottom)
        {
            powerups.splice(i, 1);
            continue;
        }

        if (intersects(p.x, p.y, 1, 1, paddle_left, paddle_y, paddle_width, paddle_height))
        {
            apply_powerup(p.type);
            powerups.splice(i, 1);
        }
    }
}

function draw_powerups()
{
    for (let i = 0; i < powerups.length; i++)
    {
        drawText(powerups[i].type, 14,
            Math.floor(powerups[i].x),
            Math.floor(powerups[i].y));
    }
}

function update_balls()
{
    for (let i = balls.length - 1; i >= 0; i--)
    {
        let ball = balls[i];

        if (ball.attached)
        {
            ball.x = window_width / 2 + paddle_x + ball.offset;
            ball.y = window_bottom - paddle_height;
            continue;
        }

        if (active_effects.F > 0)
        {
            is_block_collision(ball, true);
        }
        else
        {
            if (is_block_collision(ball, false))
            {
                ball.dy = -ball.dy;
                ball.y += ball.dy;
                ball.x += ball.dx;
                continue;
            }
        }

        if (is_paddle_collision(ball))
        {
            if (active_effects.T > 0)
            {
                ball.attached = true;
                ball.sticky = true;
                ball.offset = ball.x - (window_width / 2 + paddle_x);
                ball.y = window_bottom - paddle_height;
                ball.dy = -1;
                ball.dx = last_move_x_dir;
                continue;
            }
            else
            {
                ball.y--;
                ball.dy = -1;
                ball.dx = last_move_x_dir;
                continue;
            }
        }

        ball.x += puck_speed * ball.dx;
        ball.y += puck_speed * ball.dy;

        if (ball.y <= 0)
        {
            ball.y = 0;
            ball.dy = 1;
        }

        if (ball.x <= 12)
        {
            ball.x = 12;
            ball.dx = 1;
        }

        if (ball.x >= 41)
        {
            ball.x = 41;
            ball.dx = -1;
        }

        if (ball.y >= window_bottom)
        {
            balls.splice(i, 1);
            continue;
        }

        if (ball.x >= window_width)
        {
            ball.x = window_width;
        }
    }

    if (balls.length === 0 && running)
    {
        lost();
    }
}

function draw_balls()
{
    for (let i = 0; i < balls.length; i++)
    {
        drawText('☻', 16,
            Math.floor(balls[i].x),
            Math.floor(balls[i].y));
    }
}

function onUpdate()
{
    // --- Paddle glide: move every frame while glide counter > 0 ---
    if (paddle_glide > 0)
    {
        paddle_x += paddle_speed * paddle_glide_dir;
        if (paddle_x < -11) paddle_x = -11;
        if (paddle_x >  11) paddle_x =  11;
        paddle_glide--;
    }

    if (running)
    {
        update_effects();
        update_powerups();
        update_balls();
    }

    clearScreen();
    drawBox(16, xoff - 1, 0, board_width * block_width + 2, window_bottom);

    for (let y = 0; y < board_height; y++)
    {
        for (let x = 0; x < board_width; x++)
        {
            let index = y * board_width + x;
            let block = parseInt(blocks[index]);

            let block_temperature = Math.floor(12 / ((block) + 1));

            drawBox((12 - block_temperature),
                xoff + x * block_width, yoff + y * block_height,
                block_width, block_height);
        }
    }

    draw_paddle();

    drawText(' Highscores ', 14, 43, 10);
    drawText('------------', 14, 43, 11);

    if (highscores == undefined) highscores = [];
    for (let i = 0; i < highscores.length; i++)
    {
        let name = '' + highscores[i]['name'];
        let sc   = highscores[i]['hs'];
        drawText(' ' + name + ' ' + sc, 14, 43, 12 + i);
    }

    if (running)
    {
        draw_powerups();
        draw_balls();
    }
    else
    {
        drawText('GAME  OVER', 5, 22, 9);
        drawText('Enter', 14, 17, 11);
        drawText('Initials:', 14, 15, 12);
        drawText('' + buffer, 12, 25, 12);
    }

    drawText('' + status, 14, 1, 1);

    drawText('Instructions', 14, 43, 0);
    drawText('------------', 14, 43, 1);
    drawText(' <- Move -> ', 14, 43, 2);

    if (running)
    {
        drawText('  Spacebar  ', 14, 43, 4);
        drawText('  To Throw  ', 14, 43, 5);
    }
    else
    {
        drawText('  Enter For', 14, 43, 4);
        drawText('  New  Game', 14, 43, 5);
    }

    drawText('  Lives: ' + lives, 14, 43, 7);
    drawText('  Score: ' + score, 14, 43, 8);
}

function intersects(ax, ay, awidth, aheight, bx, by, bwidth, bheight)
{
    return (Math.abs((ax + awidth / 2) - (bx + bwidth / 2)) * 2 < (awidth + bwidth)) &&
           (Math.abs((ay + aheight / 2) - (by + bheight / 2)) * 2 < (aheight + bheight));
}

function is_block_collision(ball, piercing)
{
    let hit = false;

    for (let y = 0; y < board_height; y++)
    {
        for (let x = 0; x < board_width; x++)
        {
            let index = y * board_width + x;
            let block = parseInt(blocks[index]);

            if (block > 0)
            {
                let block_x = xoff + x * block_width;
                let block_y = yoff + y * block_height;

                if (intersects(ball.x, ball.y, 2, 2, block_x, block_y, block_width, block_height))
                {
                    if (piercing)
                    {
                        blocks[index] = 0;
                        score++;
                        spawn_powerup(block_x + block_width / 2, block_y + block_height / 2);
                        hit = true;
                    }
                    else
                    {
                        blocks[index] = block - 1;

                        if (blocks[index] === 0)
                        {
                            score++;
                            spawn_powerup(block_x + block_width / 2, block_y + block_height / 2);
                        }

                        return 1;
                    }
                }
            }
        }
    }

    return hit ? 1 : 0;
}

function is_paddle_collision(ball)
{
    let pady = window_bottom - paddle_height;
    let px   = window_width / 2 - paddle_width / 2 + paddle_x;

    if (ball.y >= pady + 0.1 && (ball.x >= px && ball.x <= px + paddle_width))
    {
        return 1;
    }

    return 0;
}

function draw_paddle()
{
    drawBox(10,
        Math.floor(window_width / 2 - paddle_width / 2 + paddle_x),
        window_bottom - paddle_height,
        paddle_width, paddle_height);
}

function onInput(key)
{
    let k = fromChr(key.toString());

    if (key == KEY_LEFT)
    {
        last_move_x_dir  = -1;
        paddle_glide_dir = -1;
        paddle_glide     = PADDLE_GLIDE_FRAMES;
    }
    else if (key == KEY_RIGHT)
    {
        last_move_x_dir  = 1;
        paddle_glide_dir = 1;
        paddle_glide     = PADDLE_GLIDE_FRAMES;
    }
    else if (key == KEY_SPACE)
    {
        if (running)
        {
            launch_attached_balls();
        }
    }
    else if (key == KEY_ENTER)
    {
        if (enter_score)
        {
            enter_score = 0;
            set_hs();
        }

        if (!running)
        {
            score = 0;
            create_blocks();
            running = 1;
            lives = max_lives;
            reset_effects();
            reset_puck();
            powerups = [];
        }
    }
    else
    {
        if (enter_score)
        {
            if (key == 8)
            {
                buffer = buffer.substring(0, buffer.length - 1);
            }
            else
            {
                if (buffer.length < 3)
                {
                    buffer += k.toUpperCase();
                }
            }
        }
    }
}

function getRandomInt(range) { return Math.floor(Math.random() * range); }

function getRandomFloat(min, max, decimals)
{
    const str = (Math.random() * (max - min) + min).toFixed(decimals);
    return parseFloat(str);
}

function fromChr(c) { return String.fromCharCode(c); }

function findData(a, s) { return a.indexOf(s); }
