import { TemplateList } from '../components/TemplateList';
import { Screen } from '../components/ui';
import { TEMPLATES } from '../core';

export default function Goals() {
  return (
    <Screen title="Goal catalog">
      <p className="text-sm text-ink-300 mb-4">
        {TEMPLATES.length} goal templates. Tap one to try it out and see its weekly targets and difficulty tier.
      </p>
      <TemplateList linkFor={(t) => `/goals/${t.id}`} />
    </Screen>
  );
}
