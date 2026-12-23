import ToolSlat from './ToolSlat.jsx';
import { CATEGORIES, getToolsByCategory } from '../data/toolRegistry.js';

/**
 * ToolRail — bottom selector of the TRACE system.
 *
 * One column per category, its tools stacked as stations under a ghost
 * caption; the grid wraps when the window is too narrow for every column.
 * Hover slides the station out of its bed.
 *
 * Props:
 *  - activeToolId:    currently focused/hovered tool id (null = none)
 *  - onSelect(id):    navigate to a tool
 *  - onToolFocus(id): hover intent for ProjectionStage
 *  - onToolBlur():    pointer left any slat
 */
const ToolRail = ({ activeToolId, onSelect, onToolFocus, onToolBlur }) => {
  // The rail shows every category in registry order. It used to repeat the key
  // list here, which meant adding a category silently omitted it from the home
  // screen — CATEGORIES is the single source of truth, so defer to it.
  const railCategories = CATEGORIES;

  return (
    <nav className="hs-rail">
      {railCategories.map(({ key, navLabel, homeLabel }) => {
        const tools = getToolsByCategory(key).filter(t => t.status !== 'coming-soon');
        if (!tools.length) return null;
        return (
          <div key={key} className="hs-rail-group">
            {/* Ghost category label — absolute, fades in on group hover */}
            <span className="hs-rail-group-label">
              {(navLabel || homeLabel || key).toUpperCase()}
            </span>
            {/* Slats — full height */}
            <div className="hs-rail-slats">
              {tools.map(tool => (
                <ToolSlat
                  key={tool.id}
                  tool={tool}
                  active={activeToolId === tool.id}
                  onSelect={onSelect}
                  onFocus={onToolFocus}
                  onBlur={onToolBlur}
                />
              ))}
            </div>
          </div>
        );
      })}
    </nav>
  );
};

export default ToolRail;
