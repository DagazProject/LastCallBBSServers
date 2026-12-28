"use strict";

/**
 * SKI combinator calculus interpreter for Last Call BBS
 *
 * Controls:
 *   a-z, A-Z, 0-9, (), space  — input characters
 *   Enter (10 or 13)          — evaluate
 *   Backspace (8)             — delete last char
 *   :help   :clear            — commands (type full word + Enter)
 *
 * Reduction rules (normal order, lazy):
 *   I x     -> x
 *   K x y   -> x
 *   S x y z -> x z (y z)
 */

var COLOR_OUTPUT    = 14;
var COLOR_INPUT     = 14;
var COLOR_HINT      = 8;
var COLOR_ERROR     = 12;
var COLOR_PROMPT    = 15;
var COLOR_SEPARATOR = 8;

var SCREEN_WIDTH    = 54;
var OUTPUT_LINES    = 17;   // rows 0..16
var SEPARATOR_ROW   = 17;
var INPUT_ROW       = 18;
var HINT_ROW        = 19;

var MAX_LINE_LEN    = 54;
var MAX_INPUT_LEN   = 50;
var STEP_LIMIT      = 500;
var SIZE_LIMIT      = 10000;
var DEPTH_LIMIT     = 500;

// ---------- State ----------

var output_lines = [];    // array of {text, color}
var input_buffer = '';
var status_text  = '';
var status_error = false;

function getName() { return 'SKI'; }

// ---------- Helpers ----------

function is_blank(s) {
    for (var i = 0; i < s.length; i++) {
        var c = s.charAt(i);
        if (c !== ' ' && c !== '\t') return false;
    }
    return true;
}

function add_line(text, color) {
    output_lines.push({ text: text, color: color !== undefined ? color : COLOR_OUTPUT });
    if (output_lines.length > 600) output_lines.shift();
}

function add_wrapped(text, color) {
    if (text.length <= MAX_LINE_LEN) {
        add_line(text, color);
        return;
    }
    add_line(text.substring(0, MAX_LINE_LEN), color);
    add_wrapped('  ' + text.substring(MAX_LINE_LEN), color);
}

// ---------- Term ----------

function mk_comb(name) { return { k: 'c', n: name }; }
function mk_var(name)  { return { k: 'v', n: name }; }
function mk_app(l, r)  { return { k: 'a', l: l, r: r }; }

// ---------- Parser ----------

function parse(input) {
    var pos = 0;
    var len = input.length;

    function skip_ws() {
        while (pos < len) {
            var c = input.charAt(pos);
            if (c !== ' ' && c !== '\t') break;
            pos++;
        }
    }

    function peek() {
        skip_ws();
        return pos < len ? input.charAt(pos) : null;
    }

    function advance() {
        skip_ws();
        if (pos < len) {
            var c = input.charAt(pos);
            pos++;
            return c;
        }
        return null;
    }

    function parse_expr() {
        var terms = [];
        while (true) {
            var c = peek();
            if (c === null || c === ')') break;
            terms.push(parse_term());
        }
        if (terms.length === 0) {
            throw new Error('Empty or unexpected ")"');
        }
        var result = terms[0];
        for (var i = 1; i < terms.length; i++) {
            result = mk_app(result, terms[i]);
        }
        return result;
    }

    function parse_term() {
        var c = peek();
        if (c === '(') {
            advance();
            var inner = parse_expr();
            if (peek() !== ')') throw new Error('Missing ")"');
            advance();
            return inner;
        }
        if (c === ')') throw new Error('Unexpected ")"');
        if (c >= 'A' && c <= 'Z') {
            advance();
            return mk_comb(c);
        }
        if (c >= 'a' && c <= 'z') {
            advance();
            return mk_var(c);
        }
        throw new Error("Invalid char: '" + c + "'");
    }

    var result = parse_expr();
    if (peek() !== null) {
        throw new Error("Trailing: '" + peek() + "'");
    }
    return result;
}

// ---------- Pretty printer (minimal parens) ----------

function term_to_string(t) {
    if (t.k === 'a') {
        return term_to_string(t.l) + ' ' + term_arg_to_string(t.r);
    }
    return t.n;
}

function term_arg_to_string(t) {
    if (t.k === 'a') return '(' + term_to_string(t) + ')';
    return t.n;
}

// ---------- Reducer (normal order) ----------

function flatten(t) {
    var head = t;
    var args = [];
    while (head.k === 'a') {
        args.unshift(head.r);
        head = head.l;
    }
    return { head: head, args: args };
}

function apply_all(t, args) {
    var result = t;
    for (var i = 0; i < args.length; i++) {
        result = mk_app(result, args[i]);
    }
    return result;
}

function try_head_reduce(t) {
    var f = flatten(t);
    var h = f.head;
    var a = f.args;
    if (h.k !== 'c') return null;
    if (h.n === 'I') {
        if (a.length < 1) return null;
        return apply_all(a[0], a.slice(1));
    }
    if (h.n === 'K') {
        if (a.length < 2) return null;
        return apply_all(a[0], a.slice(2));
    }
    if (h.n === 'S') {
        if (a.length < 3) return null;
        var rx = a[0], ry = a[1], rz = a[2];
        var reduced = mk_app(mk_app(rx, rz), mk_app(ry, rz));
        return apply_all(reduced, a.slice(3));
    }
    return null;
}

function reduce_once(t) {
    var r = try_head_reduce(t);
    if (r) return r;
    if (t.k === 'a') {
        var lr = reduce_once(t.l);
        if (lr) return mk_app(lr, t.r);
        var rr = reduce_once(t.r);
        if (rr) return mk_app(t.l, rr);
    }
    return null;
}

// Iterative safety check: bail out if term is huge or deeply nested.
function term_is_safe(t) {
    var stack = [[t, 1]];
    var count = 0;
    while (stack.length > 0) {
        var pair = stack.pop();
        var n = pair[0], d = pair[1];
        count++;
        if (count > SIZE_LIMIT) return false;
        if (d > DEPTH_LIMIT) return false;
        if (n.k === 'a') {
            stack.push([n.l, d + 1]);
            stack.push([n.r, d + 1]);
        }
    }
    return true;
}

// ---------- Line submission ----------

function submit_line() {
    var line = input_buffer;
    input_buffer = '';
    if (is_blank(line)) return;

    if (line === ':clear') {
        output_lines = [];
        status_text = 'Cleared';
        status_error = false;
        return;
    }

    if (line === ':help') {
        add_line('SKI combinator calculus', COLOR_PROMPT);
        add_line('  I x     -> x', COLOR_OUTPUT);
        add_line('  K x y   -> x', COLOR_OUTPUT);
        add_line('  S x y z -> x z (y z)', COLOR_OUTPUT);
        add_line('', COLOR_OUTPUT);
        add_line('Enter: reduce   Backspace: delete', COLOR_HINT);
        add_line(':clear — clear output', COLOR_HINT);
        status_text = '';
        status_error = false;
        return;
    }

    add_line('> ' + line, COLOR_PROMPT);

    var term;
    try {
        term = parse(line);
    } catch (e) {
        add_line('Error: ' + e.message, COLOR_ERROR);
        status_text = 'Parse error';
        status_error = true;
        return;
    }

    add_wrapped('  ' + term_to_string(term), COLOR_OUTPUT);

    var current = term;
    var step = 0;
    while (step < STEP_LIMIT) {
        if (!term_is_safe(current)) {
            add_line('Term too large/complex, stopping', COLOR_ERROR);
            var ts = term_to_string(current);
            if (ts.length > 100) ts = ts.substring(0, 100) + '...';
            add_line('  ' + ts, COLOR_OUTPUT);
            status_text = 'Term too large';
            status_error = true;
            add_line('', COLOR_OUTPUT);
            return;
        }
        var next = reduce_once(current);
        if (!next) break;
        step++;
        add_wrapped('=> ' + term_to_string(next), COLOR_OUTPUT);
        current = next;
    }

    if (step >= STEP_LIMIT) {
        add_line('Step limit ' + STEP_LIMIT + ' (diverges?)', COLOR_ERROR);
        status_text = 'Step limit';
        status_error = true;
    } else {
        add_line('Result: ' + term_to_string(current) +
                 ' (' + step + ' step' + (step === 1 ? '' : 's') + ')', COLOR_PROMPT);
        status_text = 'Done (' + step + ' steps)';
        status_error = false;
    }
    add_line('', COLOR_OUTPUT);
}

// ---------- LCB lifecycle ----------

function onConnect() {
    output_lines = [];
    input_buffer = '';
    status_text = '';
    status_error = false;

    add_line('SKI combinator calculus', COLOR_PROMPT);
    add_line('', COLOR_OUTPUT);
    add_line('Reduction rules:', COLOR_OUTPUT);
    add_line('  I x     -> x', COLOR_OUTPUT);
    add_line('  K x y   -> x', COLOR_OUTPUT);
    add_line('  S x y z -> x z (y z)', COLOR_OUTPUT);
    add_line('', COLOR_OUTPUT);
    add_line('Uppercase: combinators', COLOR_OUTPUT);
    add_line('Lowercase: variables', COLOR_OUTPUT);
    add_line('', COLOR_OUTPUT);
    add_line('Enter: reduce   Backspace: delete', COLOR_HINT);
    add_line(':help   :clear', COLOR_HINT);
}

function onUpdate() {
    clearScreen();

    // Last OUTPUT_LINES lines of history
    var total = output_lines.length;
    var start = total > OUTPUT_LINES ? total - OUTPUT_LINES : 0;
    for (var i = 0; i < OUTPUT_LINES; i++) {
        var idx = start + i;
        if (idx < total) {
            drawText(output_lines[idx].text, output_lines[idx].color, 0, i);
        }
    }

    // Separator
    var sep = '';
    for (var j = 0; j < SCREEN_WIDTH; j++) sep += '-';
    drawText(sep, COLOR_SEPARATOR, 0, SEPARATOR_ROW);

    // Input line with cursor
    drawText('> ' + input_buffer + '_', COLOR_INPUT, 0, INPUT_ROW);

    // Hint / status
    if (status_text !== '') {
        drawText(status_text, status_error ? COLOR_ERROR : COLOR_HINT, 0, HINT_ROW);
    } else {
        drawText('Enter=reduce  Bksp=del  :help  :clear', COLOR_HINT, 0, HINT_ROW);
    }
}

function onInput(key) {
    // Backspace
    if (key === 8) {
        if (input_buffer.length > 0) {
            input_buffer = input_buffer.substring(0, input_buffer.length - 1);
        }
        status_text = '';
        status_error = false;
        return;
    }

    // Enter (LF or CR)
    if (key === 10 || key === 13) {
        submit_line();
        return;
    }

    // Printable ASCII (space through ~)
    if (key >= 32 && key <= 126) {
        if (input_buffer.length < MAX_INPUT_LEN) {
            input_buffer += String.fromCharCode(key);
            status_text = '';
            status_error = false;
        }
        return;
    }

    // Arrows (17-20) and other keys: ignored
}
