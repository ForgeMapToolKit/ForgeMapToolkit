/**
 * MapNameInput — a text input for a map folder's name that suggests the folders
 * in the maps folder. MapNameField uses it; on its own it is for a map name
 * that is a setting, not a tab's map (Settings).
 *
 * A click or typing opens the list. Up/Down choose, Enter takes the marked
 * name, Escape closes. Any other name can still be typed: the list never
 * changes the text by itself.
 *
 * The list is a portal with a fixed position, because the columns the field
 * stands in clip what leaves them.
 */
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { matchMapNames, openingText, refreshMapNames, useMapNames } from './mapNames.js';
import './MapNameInput.css';

const MAX_HEIGHT = 280;   // px, see docs/TOKEN_GAPS.md

export default function MapNameInput({ value, onChange, inputRef = null, ...rest }) {
  const own = useRef(null);
  const list = useRef(null);
  const id = useId();
  const names = useMapNames();
  const [query, setQuery] = useState(null);   // null: closed
  const [active, setActive] = useState(-1);
  const [place, setPlace] = useState(null);

  const shown = useMemo(() => (query === null ? [] : matchMapNames(names, query)), [names, query]);
  const open = shown.length > 0 && !(shown.length === 1 && shown[0] === value);

  const close = () => setQuery(null);
  const show = () => {
    refreshMapNames();
    setQuery(openingText(names, value));
    setActive(-1);
  };
  const pick = (name) => { onChange(name); close(); };

  useLayoutEffect(() => {
    if (!open) return undefined;
    const update = () => {
      const el = own.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const below = window.innerHeight - r.bottom, above = r.top;
      const up = below < MAX_HEIGHT && above > below;
      setPlace({
        left: r.left, width: r.width, maxHeight: Math.min(MAX_HEIGHT, up ? above : below),
        ...(up ? { bottom: window.innerHeight - r.top } : { top: r.bottom }),
        // the portal stands outside the tab, where its colour is not inherited
        '--tab-color': getComputedStyle(el).getPropertyValue('--tab-color'),
      });
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [open]);

  useEffect(() => {
    if (open && active >= 0) list.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) { show(); return; }
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((i) => (i < 0 ? (step > 0 ? 0 : shown.length - 1) : (i + step + shown.length) % shown.length));
    } else if (open && e.key === 'Enter' && shown[active]) {
      e.preventDefault();
      pick(shown[active]);
    } else if (open && e.key === 'Escape') {
      e.stopPropagation();
      close();
    }
  };

  return (
    <>
      <input
        type="text"
        autoComplete="off"
        spellCheck={false}
        {...rest}
        ref={(el) => { own.current = el; if (inputRef) inputRef.current = el; }}
        value={value || ''}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-activedescendant={open && active >= 0 ? `${id}-${active}` : undefined}
        onChange={(e) => {
          const text = e.target.value;
          onChange(text);
          // Only for someone typing: a field filled by the MCP server's window
          // tools gets an Enter right after, which must not pick another map.
          if (!e.nativeEvent.isTrusted) return;
          setQuery(text);
          setActive(names.some((n) => n.toLowerCase() === text.trim().toLowerCase()) || !text.trim() ? -1 : 0);
        }}
        onClick={() => { if (!open) show(); }}
        onKeyDown={onKeyDown}
        onBlur={close}
      />
      {open && place && createPortal(
        <ul ref={list} id={id} className="mni-list" role="listbox" aria-label="Maps in the maps folder" style={place}
          onMouseDown={(e) => e.preventDefault()}>
          {shown.map((name, i) => (
            <li key={name} id={`${id}-${i}`} role="option" aria-selected={name === value}
              className={`mni-option${i === active ? ' is-active' : ''}${name === value ? ' is-current' : ''}`}
              onClick={() => pick(name)}>
              {name}
            </li>
          ))}
        </ul>,
        document.body,
      )}
    </>
  );
}
