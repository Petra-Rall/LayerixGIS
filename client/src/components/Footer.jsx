import { useMemo } from 'react';
import { useStore } from '../store/useStore';
import { filterFeatures } from '../lib/geo';
import { getColorInfo } from '../lib/style';

/** Bottom status strip from the original viewer: loaded sources + how many features are currently drawn. */
export default function Footer() {
  const layers = useStore((s) => s.layers);
  const activeId = useStore((s) => s.activeLayerId);
  const search = useStore((s) => s.search);

  const { visible, total } = useMemo(() => {
    let vis = 0;
    let tot = 0;
    for (const l of layers) {
      tot += l.features.length;
      if (!l.visible) continue;
      let list = l.id === activeId ? filterFeatures(l.features, search) : l.features;
      const info = getColorInfo(l);
      if (info.type === 'categorical') list = list.filter((f) => l.style.categoryActive?.[info.bucketMap.get(f.id)] !== false);
      vis += list.filter((f) => f.geometry).length;
    }
    return { visible: vis, total: tot };
  }, [layers, activeId, search]);

  const names = layers.map((l) => l.name.toUpperCase()).join(' + ');
  return (
    <footer className="footer">
      <span className="footer-source" title={names}>{names || 'NO SOURCE FILE LOADED'}</span>
      <span>{visible.toLocaleString()} / {total.toLocaleString()} FEATURES VISIBLE</span>
    </footer>
  );
}
