import { useEffect } from 'react';
import { useStore, applyTheme } from './store/useStore';
import { registry } from './lib/registry';
import Header, { APP_TITLE, APP_SUBTITLE } from './components/Header';
import LeftPanel from './components/LeftPanel';
import RightPanel from './components/RightPanel';
import MapView from './components/MapView';
import AttributeTable from './components/AttributeTable';
import Footer from './components/Footer';
import Modals from './components/Modals';
import { Toasts, Busy } from './components/Overlays';

export default function App() {
  const view = useStore((s) => s.view);
  const setView = useStore((s) => s.setView);

  useEffect(() => {
    document.title = `${APP_TITLE} · ${APP_SUBTITLE}`;
    applyTheme(useStore.getState().theme);
    useStore.getState().init();
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (/input|textarea|select/i.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
      const s = useStore.getState();
      if (e.key === 'Escape') {
        if (registry.measuring) registry.cancelMeasure?.();
        else if (s.modal) s.closeModal();
        else s.clearTool();
      } else if (e.key === 'm' || e.key === 'M') { s.setView('map'); s.setTool('measure-distance'); }
      else if (e.key === 'a' || e.key === 'A') { s.setView('map'); s.setTool('measure-area'); }
      else if (e.key === 'e' || e.key === 'E') { s.setView('map'); s.setTool('edit'); }
      else if (e.key === 't' || e.key === 'T') s.toggleView();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="app">
      <Header />
      <div className="layout">
        <LeftPanel />
        <main className={`main ${view === 'table' ? 'table-view' : ''}`}>
          {/* the map stays mounted (just hidden) while the table is showing so tools and layers keep their state */}
          <MapView />
          {view === 'table' && <AttributeTable />}
          <div className="view-toggle" role="tablist" aria-label="Main view">
            <button role="tab" aria-selected={view === 'map'} className={view === 'map' ? 'active' : ''} onClick={() => setView('map')}>Map</button>
            <button role="tab" aria-selected={view === 'table'} className={view === 'table' ? 'active' : ''} onClick={() => setView('table')} title="Attribute table (T)">Table</button>
          </div>
        </main>
        <RightPanel />
      </div>
      <Footer />
      <Modals />
      <Busy />
      <Toasts />
    </div>
  );
}
