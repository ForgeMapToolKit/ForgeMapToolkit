/**
 * ansi.jsx — renders a line of terminal output with its ANSI SGR colours.
 *
 * Replaces the `anser` package (MIT, Ionică Bizău), whose behaviour it keeps:
 * the same 16-colour table, the xterm 256-colour palette, 24-bit colour, and
 * the same mapping of bold/dim/italic/underline/blink/hidden/strikethrough/
 * reverse to inline styles. Escape sequences other than SGR are dropped.
 *
 * Unlike the old path (escape to HTML, then dangerouslySetInnerHTML), the
 * output is React elements, so process output can never become markup.
 */

const ANSI_COLORS = [
  ['0, 0, 0', '187, 0, 0', '0, 187, 0', '187, 187, 0', '0, 0, 187', '187, 0, 187', '0, 187, 187', '255,255,255'],
  ['85, 85, 85', '255, 85, 85', '0, 255, 0', '255, 255, 85', '85, 85, 255', '255, 85, 255', '85, 255, 255', '255, 255, 255'],
];

let palette = null;
function paletteColor(index) {
  if (!palette) {
    palette = [...ANSI_COLORS[0], ...ANSI_COLORS[1]];
    const levels = [0, 95, 135, 175, 215, 255];
    for (let r = 0; r < 6; r++) {
      for (let g = 0; g < 6; g++) {
        for (let b = 0; b < 6; b++) palette.push(`${levels[r]}, ${levels[g]}, ${levels[b]}`);
      }
    }
    for (let i = 0, level = 8; i < 24; i++, level += 10) palette.push(`${level}, ${level}, ${level}`);
  }
  return palette[index];
}

// ESC [ : the control sequence introducer every chunk starts after.
const ESC_CSI = String.fromCharCode(0x1b) + '[';
const SGR_RE = /^([!\x3c-\x3f]*)([\d;]*)([\x20-\x2c]*[\x40-\x7e])([\s\S]*)/m;

/**
 * Splits `text` into runs of { text, fg, bg, decorations }. Colours are
 * "r, g, b" strings, as anser kept them; null means the default.
 */
export function parseAnsi(text) {
  const chunks = String(text).split(ESC_CSI);
  const runs = [{ text: chunks.shift(), fg: null, bg: null, decorations: [] }];
  let fg = null;
  let bg = null;
  let decorations = [];
  const remove = (d) => {
    const i = decorations.indexOf(d);
    if (i !== -1) decorations.splice(i, 1);
  };

  for (const chunk of chunks) {
    const m = chunk.match(SGR_RE);
    if (!m) { runs.push({ text: chunk, fg: null, bg: null, decorations: [] }); continue; }
    const content = m[4];
    if (m[1] !== '' || m[3] !== 'm') { runs.push({ text: content, fg: null, bg: null, decorations: [] }); continue; }

    const nums = m[2].split(';');
    while (nums.length > 0) {
      const num = parseInt(nums.shift(), 10);
      if (Number.isNaN(num) || num === 0) { fg = bg = null; decorations = []; }
      else if (num === 1) decorations.push('bold');
      else if (num === 2) decorations.push('dim');
      else if (num === 3) decorations.push('italic');
      else if (num === 4) decorations.push('underline');
      else if (num === 5) decorations.push('blink');
      else if (num === 7) decorations.push('reverse');
      else if (num === 8) decorations.push('hidden');
      else if (num === 9) decorations.push('strikethrough');
      else if (num === 21) remove('bold');
      else if (num === 22) { remove('bold'); remove('dim'); }
      else if (num === 23) remove('italic');
      else if (num === 24) remove('underline');
      else if (num === 25) remove('blink');
      else if (num === 27) remove('reverse');
      else if (num === 28) remove('hidden');
      else if (num === 29) remove('strikethrough');
      else if (num === 39) fg = null;
      else if (num === 49) bg = null;
      else if (num >= 30 && num < 38) fg = ANSI_COLORS[0][num % 10];
      else if (num >= 90 && num < 98) fg = ANSI_COLORS[1][num % 10];
      else if (num >= 40 && num < 48) bg = ANSI_COLORS[0][num % 10];
      else if (num >= 100 && num < 108) bg = ANSI_COLORS[1][num % 10];
      else if ((num === 38 || num === 48) && nums.length >= 1) {
        const mode = nums.shift();
        let color = null;
        if (mode === '5' && nums.length >= 1) {
          const index = parseInt(nums.shift(), 10);
          if (index >= 0 && index <= 255) color = paletteColor(index);
        } else if (mode === '2' && nums.length >= 3) {
          const [r, g, b] = [nums.shift(), nums.shift(), nums.shift()].map((n) => parseInt(n, 10));
          if ([r, g, b].every((c) => c >= 0 && c <= 255)) color = `${r}, ${g}, ${b}`;
        }
        if (color !== null) { if (num === 38) fg = color; else bg = color; }
      }
    }

    let runFg = fg;
    let runBg = bg;
    const runDecorations = decorations.filter((d) => {
      if (d !== 'reverse') return true;
      // reversing with a colour unset defaults it: white text, black ground
      const f = runFg ?? ANSI_COLORS[0][7];
      const b = runBg ?? ANSI_COLORS[0][0];
      runFg = b;
      runBg = f;
      return false;
    });
    runs.push({ text: content, fg: runFg, bg: runBg, decorations: runDecorations });
  }
  return runs.filter((r) => r.text !== '');
}

function styleOf(run) {
  if (!run.fg && !run.bg && run.decorations.length === 0) return null;
  const style = {};
  if (run.fg) style.color = `rgb(${run.fg})`;
  if (run.bg) style.backgroundColor = `rgb(${run.bg})`;
  const text = [];
  for (const d of run.decorations) {
    if (d === 'bold') style.fontWeight = 'bold';
    else if (d === 'dim') style.opacity = 0.5;
    else if (d === 'italic') style.fontStyle = 'italic';
    else if (d === 'hidden') style.visibility = 'hidden';
    else if (d === 'strikethrough') text.push('line-through');
    else text.push(d); // underline, blink
  }
  if (text.length) style.textDecoration = text.join(' ');
  return style;
}

/** The runs of `text` as React children: plain strings and styled spans. */
export function renderAnsi(text) {
  return parseAnsi(text).map((run, i) => {
    const style = styleOf(run);
    return style ? <span key={i} style={style}>{run.text}</span> : run.text;
  });
}
