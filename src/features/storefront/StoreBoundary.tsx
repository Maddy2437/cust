import { Component, type ReactNode } from "react";
export class StoreBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <main className="page-shell">
        <div className="empty-state" role="alert">
          <h1>Something went wrong</h1>
          <p>Reload the store to continue browsing.</p>
          <button
            type="button"
            className="primary-button"
            onClick={() => window.location.reload()}
          >
            Reload store
          </button>
        </div>
      </main>
    ) : (
      this.props.children
    );
  }
}
