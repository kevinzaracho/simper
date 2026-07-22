import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('SIMPER crashed:', error, info.componentStack)
  }

  override render() {
    if (this.state.error) {
      return (
        <div
          data-testid="error-screen"
          style={{
            position: 'fixed',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            alignItems: 'center',
            justifyContent: 'center',
            background: '#1b2440',
            color: '#f4f2ec',
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
            textAlign: 'center',
            padding: 24,
          }}
        >
          <div style={{ fontSize: 34 }}>😵</div>
          <div style={{ fontSize: 18, fontWeight: 700 }}>The simulation hiccuped</div>
          <div style={{ fontSize: 12, opacity: 0.7, maxWidth: 480 }}>
            {this.state.error.message}
          </div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              marginTop: 8,
              padding: '10px 20px',
              borderRadius: 10,
              border: 'none',
              background: '#f08a75',
              color: '#2b3140',
              fontFamily: 'inherit',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Reload the neighborhood
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

const container = document.getElementById('root')
if (!container) throw new Error('missing #root')
createRoot(container).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
)
