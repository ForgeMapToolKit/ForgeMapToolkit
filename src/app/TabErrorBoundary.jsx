import { Component } from 'react';

/**
 * Catches a render error inside one tab. Without it React removes the whole
 * window's content, navigation included; with it the other tabs stay usable.
 * renderTab keys it by tab id, so changing the tab starts clean.
 */
export default class TabErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('[TabErrorBoundary]', error, info?.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="ctrl-col" role="alert">
        <div className="ctrl-block">
          <div className="ctrl-subtitle">This tab stopped working</div>
          <div className="ctrl-content">
            <span className="field-hint">{error.message || String(error)}</span>
            <button type="button" className="ctrl-btn-library" onClick={() => this.setState({ error: null })}>
              Reload tab
            </button>
          </div>
        </div>
      </div>
    );
  }
}
