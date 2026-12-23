/**
 * windowControl — the toolkit's window as the MCP server sees it.
 *
 * The generators of most tabs (Stars, Skybox Generator, Wave Normals, Trees,
 * Rock Erosion, Custom Props, the emitter tabs, …) run here in the window,
 * not in the main process, so an assistant that is to work every tab has to
 * work the window. electron/services/mcp-server.js calls the functions below
 * with webContents.executeJavaScript (window.__fmtControl.<fn>(<json>)), and
 * they do what a user does: open a tab and a section, read what it shows,
 * fill a field, press a button, answer a dialog. No tab knows about this, so
 * a tab added later is covered without a line here.
 *
 * Controls are named by a ref ("c12") handed out by read(); a ref stays with
 * its element for as long as that element lives. A control can be named by
 * its label too, which survives a re-render that replaces the element.
 */
import { TOOLS, CATEGORIES } from '../home/data/toolRegistry.js';

const CONTROL = 'button, a[href], [role=button], [role=tab], [role=switch], [role=option], input, select, textarea, summary';
const MAX_CONTROLS = 400;
const MAX_TEXT = 6000;

let navigate = null;
let activeId = () => null;
let nextRef = 1;

/** ForgeMapToolkit.jsx hands its navigation over once mounted. */
export function connectWindowControl({ open, current }) {
  navigate = open;
  activeId = current;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const visible = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';

function refOf(el) {
  if (!el.dataset.fmtRef) el.dataset.fmtRef = `c${nextRef++}`;
  return el.dataset.fmtRef;
}

const HEADING = '.ctrl-subtitle, .mp-subtitle, legend, label, [class*=label], [class*=title]';

/** The heading of the block a field sits in: what the user reads above it. */
function blockLabel(el) {
  let node = el;
  for (let depth = 0; node && depth < 5; depth++, node = node.parentElement) {
    // a heading before the field at this level, nearest first
    for (let sib = node.previousElementSibling; sib; sib = sib.previousElementSibling) {
      const head = sib.matches(HEADING) ? sib : sib.querySelector(HEADING);
      if (head && clean(head.textContent)) return clean(head.textContent);
    }
  }
  return '';
}

function labelOf(el) {
  const aria = el.getAttribute('aria-label');
  if (aria) return clean(aria);
  if (el.id) {
    const forLabel = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
    if (forLabel) return clean(forLabel.textContent);
  }
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') {
    const wrap = el.closest('label');
    const own = wrap ? clean(wrap.textContent) : '';
    return own || blockLabel(el) || clean(el.placeholder) || clean(el.title) || clean(el.name);
  }
  const text = clean(el.innerText || el.textContent);
  if (el.getAttribute('role') === 'switch') return text || blockLabel(el) || clean(el.title);
  return text || clean(el.title);
}

function kindOf(el) {
  const role = el.getAttribute('role');
  if (role === 'switch') return 'switch';
  if (role === 'tab') return 'tab';
  if (el.tagName === 'SELECT') return 'select';
  if (el.tagName === 'TEXTAREA') return 'text';
  if (el.tagName === 'INPUT') {
    const t = (el.type || 'text').toLowerCase();
    if (t === 'checkbox' || t === 'radio') return t;
    if (t === 'range' || t === 'number' || t === 'color' || t === 'file') return t;
    return 'text';
  }
  if (el.tagName === 'A') return 'link';
  return 'button';
}

function describe(el) {
  const kind = kindOf(el);
  const out = { ref: refOf(el), kind, label: labelOf(el).slice(0, 120) };
  if (el.disabled || el.getAttribute('aria-disabled') === 'true') out.disabled = true;
  if (kind === 'switch') out.value = el.getAttribute('aria-checked') === 'true';
  else if (kind === 'checkbox' || kind === 'radio') out.value = el.checked;
  else if (kind === 'select') {
    out.value = el.value;
    out.options = [...el.options].map((o) => (o.value === o.text ? o.value : `${o.value} (${clean(o.text)})`)).slice(0, 60);
  } else if (kind !== 'button' && kind !== 'link' && kind !== 'tab' && kind !== 'file') {
    out.value = el.value;
    if (el.min) out.min = el.min;
    if (el.max) out.max = el.max;
    if (el.step && el.step !== 'any') out.step = el.step;
  }
  const pressed = el.getAttribute('aria-pressed') ?? el.getAttribute('aria-selected');
  if (pressed === 'true' || el.classList.contains('is-active') || el.classList.contains('active')) out.active = true;
  if (kind === 'button' && el.title && clean(el.title) !== out.label) out.hint = clean(el.title).slice(0, 160);
  return out;
}

// The outermost element of the newest dialog (.fmt-modal-overlay for the
// app's own luxuryAlert / luxuryConfirm), not its button row.
function openModal() {
  const all = [...document.querySelectorAll('[role=dialog], [role=alertdialog], [aria-modal=true], [class*=modal]')]
    .filter((m) => visible(m) && m.querySelector('button'));
  const outer = all.filter((m) => !all.some((o) => o !== m && o.contains(m)));
  return outer[outer.length - 1] || null;
}

function scope() {
  return openModal() || document.querySelector('.tab-content') || document.body;
}

function controlsIn(root) {
  return [...root.querySelectorAll(CONTROL)].filter(visible).slice(0, MAX_CONTROLS).map(describe);
}

function find(target) {
  if (!target) throw new Error('Name a control: its ref from read, or its label.');
  const byRef = document.querySelector(`[data-fmt-ref="${CSS.escape(String(target))}"]`);
  if (byRef) return byRef;
  const want = clean(target).toLowerCase();
  const all = [...scope().querySelectorAll(CONTROL)].filter(visible);
  const exact = all.filter((el) => labelOf(el).toLowerCase() === want);
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) throw new Error(`${exact.length} controls are labelled "${target}": use a ref from read (${exact.map(refOf).join(', ')}).`);
  const part = all.filter((el) => labelOf(el).toLowerCase().includes(want));
  if (part.length === 1) return part[0];
  if (part.length > 1) throw new Error(`"${target}" matches ${part.length} controls: use a ref from read (${part.slice(0, 12).map((el) => `${refOf(el)} ${labelOf(el).slice(0, 30)}`).join('; ')}).`);
  throw new Error(`No visible control "${target}". Read the tab again: refs change when a section is re-drawn.`);
}

function press(el) {
  el.scrollIntoView?.({ block: 'center' });
  const o = { bubbles: true, cancelable: true, view: window, button: 0 };
  el.dispatchEvent(new PointerEvent('pointerdown', o));
  el.dispatchEvent(new MouseEvent('mousedown', o));
  el.dispatchEvent(new PointerEvent('pointerup', o));
  el.dispatchEvent(new MouseEvent('mouseup', o));
  el.click();
}

// React keeps its own copy of a field's value: set it through the native
// setter, then fire the events its onChange / onBlur listen to.
function setValue(el, value) {
  const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype
    : el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  el.focus?.();
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, String(value));
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  el.blur?.();
  el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
}

/** After an action: what changed on screen, so one call tells the outcome. */
async function settle(ms = 400) {
  await wait(ms);
  const modal = openModal();
  return modal ? { modal: { text: clean(modal.innerText).slice(0, 1500), buttons: controlsIn(modal).filter((c) => c.kind === 'button').map((c) => c.label) } } : {};
}

/** Settings decide which folders and which program the toolkit may use: the user's to change. */
function refuseInSettings() {
  if (activeId() === 'settings') throw new Error('Settings are changed by the user only. Ask them to do it.');
}

const api = {
  tabs() {
    return {
      current: activeId(),
      categories: CATEGORIES.map((c) => ({ key: c.key, label: c.navLabel })),
      tabs: TOOLS.map((t) => ({ id: t.id, label: t.label, category: t.category, status: t.status, about: t.navDescription || t.description })),
    };
  },

  async open({ tab, section } = {}) {
    if (tab) {
      const want = String(tab).toLowerCase();
      const tool = TOOLS.find((t) => t.id.toLowerCase() === want || t.label.toLowerCase() === want);
      if (!tool) throw new Error(`No tab "${tab}". Tabs: ${TOOLS.map((t) => t.id).join(', ')}.`);
      if (tool.status !== 'active') throw new Error(`${tool.label} is not available yet.`);
      if (!navigate) throw new Error('The window is still starting.');
      await navigate(tool.id);
      await wait(900);
    }
    if (section) {
      const items = [...document.querySelectorAll('.rail-item')].filter(visible);
      const name = (b) => clean(b.querySelector('.rail-item-label')?.textContent || b.textContent).toLowerCase();
      const want = clean(section).toLowerCase();
      const hit = items.find((b) => name(b) === want) || items.find((b) => name(b).includes(want));
      if (!hit) throw new Error(`No section "${section}". Sections: ${items.map(name).join(', ')}.`);
      press(hit);
      await wait(500);
    }
    return api.read();
  },

  read({ text = true } = {}) {
    const content = document.querySelector('.tab-content');
    const sections = [...document.querySelectorAll('.rail-item')].filter(visible).map((b) => ({
      label: clean(b.querySelector('.rail-item-label')?.textContent || b.textContent),
      active: b.classList.contains('is-active') || b.classList.contains('active') || b.getAttribute('aria-current') === 'true' || undefined,
    }));
    const modal = openModal();
    const out = {
      tab: activeId(),
      sections,
      controls: controlsIn(content || document.body),
    };
    if (text) out.text = clean((content || document.body).innerText).slice(0, MAX_TEXT);
    if (modal) out.modal = { text: clean(modal.innerText).slice(0, 1500), controls: controlsIn(modal) };
    return out;
  },

  async set({ control, value }) {
    refuseInSettings();
    const el = find(control);
    const kind = kindOf(el);
    if (el.disabled) throw new Error(`"${labelOf(el)}" is disabled.`);
    if (kind === 'switch' || kind === 'checkbox' || kind === 'radio') {
      const on = value === true || /^(true|on|1|yes)$/i.test(String(value));
      const now = kind === 'switch' ? el.getAttribute('aria-checked') === 'true' : el.checked;
      if (now !== on) press(el);
    } else if (kind === 'select') {
      const v = String(value);
      const opt = [...el.options].find((o) => o.value === v) || [...el.options].find((o) => clean(o.text).toLowerCase() === v.toLowerCase());
      if (!opt) throw new Error(`"${labelOf(el)}" has no option "${v}": ${[...el.options].map((o) => o.value).join(', ')}.`);
      setValue(el, opt.value);
    } else if (kind === 'file') {
      throw new Error('A file field opens the system dialog, which only the user can answer. Type a path into the field beside it, if the tab has one.');
    } else if (kind === 'button' || kind === 'link' || kind === 'tab') {
      throw new Error(`"${labelOf(el)}" is a ${kind}: use click.`);
    } else {
      setValue(el, value);
    }
    const after = await settle(250);
    return { control: describe(el), ...after };
  },

  async click({ control }) {
    refuseInSettings();
    const el = find(control);
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') throw new Error(`"${labelOf(el)}" is disabled.`);
    const label = labelOf(el);
    press(el);
    return { clicked: label, ...(await settle(600)) };
  },

  /** Waits until a text shows in the tab (or the modal), e.g. "Done", for generators that take a while. */
  async waitFor({ text, seconds = 30 }) {
    const want = clean(text).toLowerCase();
    const until = Date.now() + Math.min(300, Math.max(1, seconds)) * 1000;
    while (Date.now() < until) {
      const root = openModal() || document.querySelector('.tab-content') || document.body;
      if (clean(root.innerText).toLowerCase().includes(want)) return { found: true, ...(await settle(0)) };
      await wait(300);
    }
    return { found: false, ...(await settle(0)) };
  },
};

window.__fmtControl = api;
