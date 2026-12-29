"use strict";

var COLOR_OUTPUT    = 14;
var COLOR_INPUT     = 14;
var COLOR_HINT      = 8;
var COLOR_ERROR     = 12;
var COLOR_PROMPT    = 15;
var COLOR_SEPARATOR = 8;

var SCREEN_WIDTH    = 54;
var OUTPUT_LINES    = 17;
var SEPARATOR_ROW   = 17;
var INPUT_ROW       = 18;
var HINT_ROW        = 19;

var MAX_LINE_LEN    = 54;
var MAX_INPUT_LEN   = 50;
var STEP_LIMIT      = 500;
var SIZE_LIMIT      = 10000;
var DEPTH_LIMIT     = 500;
var GROWTH_LIMIT    = 10;
var STEPS_PER_FRAME = 3;

var output_lines = [];
var input_buffer = '';
var status_text  = '';
var status_error = false;

var custom_combinators = {};

// Incremental reduction state
var reduction_active    = false;
var reduction_term      = null;
var reduction_step      = 0;
var reduction_prev_size = 0;
var reduction_growth    = 0;

function getName() { return 'SKI'; }

function is_blank(s) {
    for (var i = 0; i < s.length; i++) {
        var c = s.charAt(i);
        if (c !== ' ' && c !== '\t') return false;
    }
    return true;
}

function trim(s) {
    var start = 0;
    var end = s.length;
    while (start < end) {
        var c = s.charAt(start);
        if (c !== ' ' && c !== '\t') break;
        start++;
    }
    while (end > start) {
        var c = s.charAt(end - 1);
        if (c !== ' ' && c !== '\t') break;
        end--;
    }
    return s.substring(start, end);
}

function add_line(text, color) {
    output_lines.push({ text: text, color: color !== undefined ? color : COLOR_OUTPUT });
    if (output_lines.length > 600) output_lines.shift();
}

function add_wrapped(text, color) {
    if (text.length <= MAX_LINE_LEN) { add_line(text, color); return; }
    add_line(text.substring(0, MAX_LINE_LEN), color);
    add_wrapped('  ' + text.substring(MAX_LINE_LEN), color);
}

// ---------- Term ----------

function mk_comb(name) { return { k: 'c', n: name }; }
function mk_var(name)  { return { k: 'v', n: name }; }
function mk_app(l, r)  { return { k: 'a', l: l, r: r }; }

function is_known_combinator(name) {
    if (name === 'I' || name === 'K' || name === 'S') return true;
    if (Object.prototype.hasOwnProperty.call(custom_combinators, name)) return true;
    return false;
}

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
        if (pos < len) { var c = input.charAt(pos); pos++; return c; }
        return null;
    }

    function parse_expr() {
        var terms = [];
        while (true) {
            var c = peek();
            if (c === null || c === ')') break;
            terms.push(parse_term());
        }
        if (terms.length === 0) throw new Error('Empty or unexpected ")"');
        var result = terms[0];
        for (var i = 1; i < terms.length; i++) result = mk_app(result, terms[i]);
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
            skip_ws();
            var scan = pos;
            var name = '';
            while (scan < len) {
                var sc = input.charAt(scan);
                if (sc >= 'A' && sc <= 'Z') { name += sc; scan++; }
                else break;
            }
            if (is_known_combinator(name)) { pos = scan; return mk_comb(name); }
            pos++;
            return mk_comb(c);
        }
        if (c >= 'a' && c <= 'z') { advance(); return mk_var(c); }
        throw new Error("Invalid char: '" + c + "'");
    }

    var result = parse_expr();
    if (peek() !== null) throw new Error("Trailing: '" + peek() + "'");
    return result;
}

// ---------- Pretty printer ----------

function term_to_string(t) {
    if (t.k === 'a') return term_to_string(t.l) + ' ' + term_arg_to_string(t.r);
    return t.n;
}

function term_arg_to_string(t) {
    if (t.k === 'a') return '(' + term_to_string(t) + ')';
    return t.n;
}

// ---------- Node counting ----------

function term_size(t) {
    var count = 0;
    var stack = [t];
    while (stack.length > 0) {
        var n = stack.pop();
        count++;
        if (n.k === 'a') { stack.push(n.l); stack.push(n.r); }
    }
    return count;
}

// ---------- Reducer ----------

function flatten(t) {
    var head = t;
    var args = [];
    while (head.k === 'a') { args.unshift(head.r); head = head.l; }
    return { head: head, args: args };
}

function apply_all(t, args) {
    var result = t;
    for (var i = 0; i < args.length; i++) result = mk_app(result, args[i]);
    return result;
}

function substitute(term, params, values) {
    if (term.k === 'v') {
        for (var i = 0; i < params.length; i++) {
            if (params[i] === term.n) return values[i];
        }
        return term;
    }
    if (term.k === 'c') return term;
    if (term.k === 'a') {
        return mk_app(substitute(term.l, params, values),
                      substitute(term.r, params, values));
    }
    return term;
}

function try_head_reduce(t) {
    var f = flatten(t);
    var h = f.head;
    var a = f.args;
    if (h.k !== 'c') return null;

    if (Object.prototype.hasOwnProperty.call(custom_combinators, h.n)) {
        var def = custom_combinators[h.n];
        if (a.length < def.params.length) return null;
        var used = a.slice(0, def.params.length);
        var rest = a.slice(def.params.length);
        var substituted = substitute(def.body, def.params, used);
        return apply_all(substituted, rest);
    }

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

function term_is_safe(t) {
    var stack = [[t, 1]];
    var count = 0;
    while (stack.length > 0) {
        var pair = stack.pop();
        var n = pair[0], d = pair[1];
        count++;
        if (count > SIZE_LIMIT) return false;
        if (d > DEPTH_LIMIT) return false;
        if (n.k === 'a') { stack.push([n.l, d + 1]); stack.push([n.r, d + 1]); }
    }
    return true;
}

// ---------- Definition delimiter search ----------

function find_definition_delimiter(s) {
    var depth, i, c;

    depth = 0;
    for (i = 1; i < s.length; i++) {
        c = s.charAt(i);
        if (c === '(') { depth++; continue; }
        if (c === ')') { depth--; continue; }
        if (depth === 0 && c === ':') return { pos: i, len: 1 };
    }

    depth = 0;
    for (i = 0; i < s.length - 1; i++) {
        c = s.charAt(i);
        if (c === '(') { depth++; continue; }
        if (c === ')') { depth--; continue; }
        if (depth !== 0) continue;
        if (c === '-' && s.charAt(i + 1) === '>') return { pos: i, len: 2 };
    }

    depth = 0;
    for (i = 0; i < s.length; i++) {
        c = s.charAt(i);
        if (c === '(') { depth++; continue; }
        if (c === ')') { depth--; continue; }
        if (depth === 0 && c === '=') return { pos: i, len: 1 };
    }

    return null;
}

function try_parse_definition(line) {
    var d = find_definition_delimiter(line);
    if (!d) return null;

    var left = trim(line.substring(0, d.pos));
    var right = trim(line.substring(d.pos + d.len));

    if (left.length === 0) return { error: 'Empty left side' };
    if (right.length === 0) return { error: 'Empty right side' };

    var i = 0;
    var name = '';
    while (i < left.length) {
        var c = left.charAt(i);
        if (c >= 'A' && c <= 'Z') { name += c; i++; }
        else break;
    }
    if (name.length === 0) return { error: 'Definition must start with uppercase name' };

    var params = [];
    while (i < left.length) {
        var c = left.charAt(i);
        if (c >= 'a' && c <= 'z') params.push(c);
        else if (c === ' ' || c === '\t') { /* skip */ }
        else return { error: "Invalid char in params: '" + c + "'" };
        i++;
    }

    if (params.length === 0) return { error: 'Need at least 1 parameter' };

    for (var a = 0; a < params.length; a++) {
        for (var b = a + 1; b < params.length; b++) {
            if (params[a] === params[b]) return { error: "Duplicate param '" + params[a] + "'" };
        }
    }

    var body;
    try { body = parse(right); }
    catch (e) { return { error: 'Body: ' + e.message }; }

    return { name: name, params: params, body: body };
}

// ---------- Incremental reduction ----------

function finish_reduction() {
    reduction_active = false;
    reduction_term = null;
    reduction_step = 0;
    reduction_prev_size = 0;
    reduction_growth = 0;
    add_line('', COLOR_OUTPUT);
}

function start_reduction(term) {
    add_wrapped('  ' + term_to_string(term), COLOR_OUTPUT);
    reduction_active = true;
    reduction_term = term;
    reduction_step = 0;
    reduction_prev_size = term_size(term);
    reduction_growth = 0;
    status_text = 'Reducing...';
    status_error = false;
}

function reduction_step_once() {
    if (!reduction_active) return;

    if (!term_is_safe(reduction_term)) {
        add_line('Term too large/complex, stopping', COLOR_ERROR);
        var ts = term_to_string(reduction_term);
        if (ts.length > 100) ts = ts.substring(0, 100) + '...';
        add_line('  ' + ts, COLOR_OUTPUT);
        status_text = 'Term too large';
        status_error = true;
        finish_reduction();
        return;
    }

    var next = reduce_once(reduction_term);
    if (!next) {
        add_line('Result: ' + term_to_string(reduction_term) +
                 ' (' + reduction_step + ' step' + (reduction_step === 1 ? '' : 's') + ')',
                 COLOR_PROMPT);
        status_text = 'Done (' + reduction_step + ' steps)';
        status_error = false;
        finish_reduction();
        return;
    }

    reduction_step++;
    var next_size = term_size(next);
    if (next_size > reduction_prev_size) reduction_growth++;
    else                                  reduction_growth = 0;
    reduction_prev_size = next_size;

    add_wrapped('=> ' + term_to_string(next), COLOR_OUTPUT);
    reduction_term = next;

    if (reduction_growth >= GROWTH_LIMIT) {
        add_line('Term grew for ' + GROWTH_LIMIT + ' steps - abort', COLOR_ERROR);
        add_line('Result: (aborted)', COLOR_PROMPT);
        status_text = 'Growth abort';
        status_error = true;
        finish_reduction();
        return;
    }
    if (reduction_step >= STEP_LIMIT) {
        add_line('Step limit ' + STEP_LIMIT + ' (diverges?)', COLOR_ERROR);
        status_text = 'Step limit';
        status_error = true;
        finish_reduction();
        return;
    }
}

// ---------- Line submission ----------

function submit_line() {
    var line = input_buffer;
    input_buffer = '';
    if (is_blank(line)) return;

    if (line.charAt(0) === ':') {
        if (line === ':clear') {
            output_lines = [];
            reduction_active = false;
            reduction_term = null;
            status_text = 'Cleared';
            status_error = false;
            return;
        }
        if (line === ':reset') {
            custom_combinators = {};
            reduction_active = false;
            reduction_term = null;
            add_line('All custom definitions cleared', COLOR_PROMPT);
            status_text = 'Definitions cleared';
            status_error = false;
            return;
        }
        if (line === ':help') {
            show_help();
            status_text = '';
            status_error = false;
            return;
        }
        add_line('Unknown command: ' + line, COLOR_ERROR);
        status_text = 'Unknown command';
        status_error = true;
        return;
    }

    add_line('> ' + line, COLOR_PROMPT);

    var def_try = try_parse_definition(line);
    if (def_try !== null) {
        if (def_try.error) {
            add_line('Def error: ' + def_try.error, COLOR_ERROR);
            status_text = 'Definition error';
            status_error = true;
            return;
        }
        custom_combinators[def_try.name] = {
            params: def_try.params,
            body: def_try.body
        };
        add_line('Defined: ' + def_try.name + def_try.params.join('') +
                 ' : ' + term_to_string(def_try.body), COLOR_PROMPT);
        status_text = 'Defined ' + def_try.name;
        status_error = false;
        return;
    }

    var term;
    try { term = parse(line); }
    catch (e) {
        add_line('Error: ' + e.message, COLOR_ERROR);
        status_text = 'Parse error';
        status_error = true;
        return;
    }

    start_reduction(term);
}

function show_help() {
    add_line('SKI + custom combinators', COLOR_PROMPT);
    add_line('  I x     -> x', COLOR_OUTPUT);
    add_line('  K x y   -> x', COLOR_OUTPUT);
    add_line('  S x y z -> x z (y z)', COLOR_OUTPUT);
    add_line('', COLOR_OUTPUT);
    add_line('Define:  Name params : body', COLOR_PROMPT);
    add_line('  Bfgx:f(gx)', COLOR_OUTPUT);
    add_line('  alt: Bfgx->f(gx)', COLOR_OUTPUT);
    add_line('  alt: Bfgx=f(gx)', COLOR_OUTPUT);
    add_line('', COLOR_OUTPUT);
    add_line('Name: uppercase  Params: lowercase', COLOR_OUTPUT);
    add_line('', COLOR_OUTPUT);
    add_line('Limits:', COLOR_HINT);
    add_line('  grows ' + GROWTH_LIMIT + ' steps in a row - abort', COLOR_HINT);
    add_line('  ' + STEP_LIMIT + ' total steps - abort', COLOR_HINT);
    add_line('  Enter during reduction = cancel', COLOR_HINT);
    add_line('', COLOR_OUTPUT);
    add_line(':clear - clear output', COLOR_HINT);
    add_line(':reset - clear definitions', COLOR_HINT);
}

// ---------- LCB lifecycle ----------

function onConnect() {
    output_lines = [];
    input_buffer = '';
    status_text = '';
    status_error = false;
    custom_combinators = {};
    reduction_active = false;
    reduction_term = null;
    reduction_step = 0;
    reduction_prev_size = 0;
    reduction_growth = 0;

    add_line('SKI combinator calculus', COLOR_PROMPT);
    add_line('', COLOR_OUTPUT);
    add_line('Rules: I x -> x', COLOR_OUTPUT);
    add_line('       K x y -> x', COLOR_OUTPUT);
    add_line('       S x y z -> x z (y z)', COLOR_OUTPUT);
    add_line('', COLOR_OUTPUT);
    add_line('Define: Name args : body', COLOR_OUTPUT);
    add_line('  e.g. Bfgx:f(gx)', COLOR_OUTPUT);
    add_line('', COLOR_OUTPUT);
    add_line('Enter: reduce  Bksp: delete', COLOR_HINT);
    add_line(':help  :reset  :clear', COLOR_HINT);
}

function onUpdate() {
    if (reduction_active) {
        for (var s = 0; s < STEPS_PER_FRAME && reduction_active; s++) {
            reduction_step_once();
        }
        if (reduction_active) {
            status_text = 'Reducing... step ' + reduction_step;
            status_error = false;
        }
    }

    clearScreen();

    var total = output_lines.length;
    var start = total > OUTPUT_LINES ? total - OUTPUT_LINES : 0;
    for (var i = 0; i < OUTPUT_LINES; i++) {
        var idx = start + i;
        if (idx < total) {
            drawText(output_lines[idx].text, output_lines[idx].color, 0, i);
        }
    }

    var sep = '';
    for (var j = 0; j < SCREEN_WIDTH; j++) sep += '-';
    drawText(sep, COLOR_SEPARATOR, 0, SEPARATOR_ROW);

    drawText('> ' + input_buffer + '_', COLOR_INPUT, 0, INPUT_ROW);

    if (status_text !== '') {
        drawText(status_text, status_error ? COLOR_ERROR : COLOR_HINT, 0, HINT_ROW);
    } else {
        drawText('Enter=go  Bksp=del  :help  :reset  :clear', COLOR_HINT, 0, HINT_ROW);
    }
}

function onInput(key) {
    // During reduction: Enter cancels, everything else is ignored
    if (reduction_active) {
        if (key === 10 || key === 13) {
            reduction_active = false;
            add_line('(cancelled)', COLOR_HINT);
            finish_reduction();
        }
        return;
    }

    if (key === 8) {
        if (input_buffer.length > 0) {
            input_buffer = input_buffer.substring(0, input_buffer.length - 1);
        }
        status_text = '';
        status_error = false;
        return;
    }
    if (key === 10 || key === 13) {
        submit_line();
        return;
    }
    if (key >= 32 && key <= 126) {
        if (input_buffer.length < MAX_INPUT_LEN) {
            input_buffer += String.fromCharCode(key);
            status_text = '';
            status_error = false;
        }
        return;
    }
}
