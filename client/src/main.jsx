import { StrictMode, Component } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles/app.css';

class ErrorBoundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="fatal">
        <h2>Something went wrong</h2>
        <p>{String(this.state.error.message || this.state.error)}</p>
        <button className="btn accent" onClick={() => location.reload()}>Reload</button>
      </div>
    );
  }
}

createRoot(document.getElementById('root')).render(<StrictMode><ErrorBoundary><App /></ErrorBoundary></StrictMode>);
