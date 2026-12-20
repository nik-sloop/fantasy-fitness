import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Card, Screen } from '../components/ui';
import { CATEGORY_LABELS, TEMPLATES, TYPE_LABELS, type Category } from '../core';

const CATEGORIES = Object.keys(CATEGORY_LABELS) as Category[];

export default function Goals() {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<Category | 'all'>('all');

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return TEMPLATES.filter(
      (t) =>
        (cat === 'all' || t.category === cat) &&
        (!needle || t.name.toLowerCase().includes(needle) || t.description.toLowerCase().includes(needle)),
    );
  }, [q, cat]);

  return (
    <Screen title="Goal catalog">
      <p className="text-sm text-ink-300 mb-4">
        {TEMPLATES.length} goal templates. Tap one to try it out and see its weekly targets and difficulty tier.
      </p>
      <input
        type="search"
        placeholder="Search goals…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        className="w-full h-11 px-4 rounded-xl bg-white/5 border border-white/10 text-base placeholder:text-ink-500 focus:outline-none focus:border-lime-300/60"
      />
      <div className="flex gap-2 overflow-x-auto -mx-4 px-4 py-3 no-scrollbar">
        {(['all', ...CATEGORIES] as const).map((c) => (
          <button
            key={c}
            onClick={() => setCat(c)}
            className={`shrink-0 h-8 px-3 rounded-full text-sm font-semibold ${cat === c ? 'bg-lime-300 text-ink-950' : 'bg-white/5 text-ink-300'}`}
          >
            {c === 'all' ? 'All' : CATEGORY_LABELS[c]}
          </button>
        ))}
      </div>
      <div className="space-y-2">
        {filtered.map((t) => (
          <Link key={t.id} to={`/goals/${t.id}`} className="block">
            <Card className="flex items-center gap-3 py-3 active:bg-white/[0.07]">
              <span className="text-2xl w-9 text-center">{t.emoji}</span>
              <div className="flex-1 min-w-0">
                <p className="font-semibold">{t.name}</p>
                <p className="text-xs text-ink-400 truncate">{t.description}</p>
              </div>
              <span className="text-[11px] font-semibold text-ink-400 bg-white/5 rounded-md px-2 py-1 shrink-0">{TYPE_LABELS[t.type]}</span>
            </Card>
          </Link>
        ))}
        {filtered.length === 0 && <p className="text-center text-ink-400 py-8">No goals match “{q}”.</p>}
      </div>
    </Screen>
  );
}
