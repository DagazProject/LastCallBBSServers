"use strict";
/**
 * @file BREAKOUT (for Last Call BBS)
 * @version 0.23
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
 */

const KEY_LEFT  = 19;
const KEY_RIGHT = 20;
const KEY_SPACE = 32;
const KEY_ENTER = 10;

const max_lives      = 2;
const paddle_width   = 8;
const paddle_height  = 2;
const block_width    = 6;
const block_height   = 2;
const window_width   = 54;
const window_bottom  = 20;
const puck_leak      = 30;
const board_width    = 5;
const board_height   = 3;
const xoff           = 12;
const yoff           = 0;
const block_life     = 2;

// How many frames the paddle keeps gliding after a key event.
// This decouples motion from OS key-repeat rate.
const PADDLE_GLIDE_FRAMES = 4;

let puck_speed       = 0.6;
let paddle_speed     = 0.8;
let running          = 1;
let buffer           = '';
let puck_bounced     = 0;
let puck_bounce_leak = puck_leak;
let puck_char        = '☻';
let lives            = max_lives;
let score            = 0;
let highscores       = [];
let status           = '';
let paddle_x         = 0;
let paddle_glide     = 0;
let paddle_glide_dir = 0;
let puck_released    = 0;
let puck_x           = window_width / 2;
let puck_y           = window_bottom - paddle_height;
let puck_direction_x = -1;
let puck_direction_y = -1;
let last_move_x_dir  = 1;
let enter_score      = 0;
let blocks           = [];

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
}

function save_data()
{
    if (typeof _bbs_save !== 'undefined') // running inside a bbs
    {
        _bbs_save_type('breakout', 'highscores', highscores);
        _bbs_save();
    }
    else // we're not running inside a bbs, fall back on our save system
    {
        saveData(JSON.stringify(highscores));
    }
}

function load_savedata()
{
    if (typeof _bbs_load !== 'undefined') // running inside a bbs
    {
        if (!_bbs_load()) return 0;
        highscores = _bbs_load_type('breakout', [], 'highscores');
        return 1;
    }
    else // we're not running inside a bbs, fall back on our load system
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
    puck_released = 0;
    puck_x = window_width / 2;
    puck_y = window_bottom - paddle_height;
    puck_direction_y = -1;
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

    clearScreen();
    drawBox(16, xoff - 1, 0, board_width * block_width + 2, window_bottom);

    for (let y = 0; y < board_height; y++)
    {
        for (let x = 0; x < board_width; x++)
        {
            let index = y * board_width + x;
            let block = parseInt(blocks[index]);

            let block_temperature = parseInt(12 / ((block) + 1));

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
        draw_puck();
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

function draw_puck()
{
    if (puck_bounced) { puck_char = '☻'; puck_bounced = 0; puck_bounce_leak = puck_leak; }
    if (puck_bounce_leak > 0) { puck_bounce_leak--; }
    if (puck_char == '☻' && puck_bounce_leak == 0) { puck_char = '☻'; }

    drawText(puck_char, 16, puck_x, puck_y);

    if (puck_released)
    {
        if (is_block_collision())
        {
            puck_bounced = 1;
            puck_direction_y = 1;
            // puck_direction_x unchanged

            puck_y++;
            puck_x += puck_direction_x;
            return;
        }

        if (is_paddle_collision())
        {
            puck_bounced = 1;
            puck_y--;
            puck_direction_y = -1;
            puck_direction_x = last_move_x_dir;
            return;
        }

        puck_x += puck_speed * puck_direction_x;
        puck_y += puck_speed * puck_direction_y;

        if (puck_y <= 0)
        {
            puck_bounced = 1;
            puck_direction_y = 1;
        }

        if (puck_x <= 12)
        {
            puck_bounced = 1;
            puck_direction_x = 1;
        }

        if (puck_x >= 41)
        {
            puck_bounced = 1;
            puck_direction_x = -1;
        }

        if (puck_y >= window_bottom)
        {
            lost();
        }

        if (puck_x >= window_width)
        {
            puck_x = window_width;
        }
    }
    else
    {
        // Puck rides the paddle � no parseInt, so it tracks the paddle exactly.
        puck_x = window_width / 2 + paddle_x + last_move_x_dir;
    }
}

function intersects(ax, ay, awidth, aheight, bx, by, bwidth, bheight)
{
    return (Math.abs((ax + awidth / 2) - (bx + bwidth / 2)) * 2 < (awidth + bwidth)) &&
           (Math.abs((ay + aheight / 2) - (by + bheight / 2)) * 2 < (aheight + bheight));
}

function is_block_collision()
{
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

                if (intersects(puck_x, puck_y, 2, 2, block_x, block_y, block_width, block_height))
                {
                    blocks[index] = block - 1;
                    if (blocks[index] == 0) { score++; }
                    return 1;
                }
            }
        }
    }
    return 0;
}

function is_paddle_collision()
{
    // Use float positions everywhere so visuals and collision match.
    let pady = window_bottom - paddle_height;
    let px   = window_width / 2 - paddle_width / 2 + paddle_x;
    if (puck_y >= pady + 0.1 && (puck_x >= px && puck_x <= px + paddle_width))
    {
        return 1;
    }
    return 0;
}

function draw_paddle()
{
    drawBox(10,
        window_width / 2 - paddle_width / 2 + paddle_x,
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
        if (!puck_released)
        {
            puck_direction_x = last_move_x_dir;
            puck_direction_y = -1;
            puck_released = 1;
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
            puck_released = 0;
            reset_puck();
        }
    }
    else
    {
        if (enter_score)
        {
            if (key == 8) // backspace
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
