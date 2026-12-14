import { useStore } from '../store/useStore';
import Icon from './Icon';

export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  const dismiss = useStore((s) => s.dismissToast);
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.type}`} role="status">
          <span>{t.message}</span>
          <button className="icon-btn" onClick={() => dismiss(t.id)} aria-label="Dismiss"><Icon name="x" size={13} /></button>
        </div>
      ))}
    </div>
  );
}

export function Busy() {
  const busy = useStore((s) => s.busy);
  if (!busy) return null;
  return (
    <div className="busy" role="alert" aria-busy="true">
      <div className="busy-card">
        <span className="spinner big" />
        <div>{busy.label}</div>
        {busy.progress !== undefined && <div className="bar"><i style={{ width: `${Math.round(busy.progress * 100)}%` }} /></div>}
      </div>
    </div>
  );
}
