import { Component, type ReactNode } from "react";

/** Shows what went wrong instead of a blank page if any screen throws while rendering. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error) {
    console.error("Insurance Limit Control error:", error);
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="loading">
        <div className="card" style={{ maxWidth: 640 }}>
          <h2>Something went wrong on this screen</h2>
          <p className="note" style={{ marginTop: 8 }}>{this.state.error.message}</p>
          <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
            <button type="button" className="btn primary" onClick={() => this.setState({ error: null })}>Try again</button>
            <button type="button" className="btn" onClick={() => window.location.reload()}>Reload the app</button>
          </div>
        </div>
      </div>
    );
  }
}
