import { useState } from 'react';
import { useParams } from 'react-router';
import { GoalForm } from '../components/GoalForm';
import { ErrorText, Screen } from '../components/ui';
import { findTemplate } from '../core';

/** Try any goal template: see its weekly targets and difficulty tier. */
export default function GoalLab() {
  const { templateId = '' } = useParams();
  const t = findTemplate(templateId);
  const [nWeeks, setNWeeks] = useState(10);
  if (!t) {
    return (
      <Screen title="Goal" back="/goals">
        <ErrorText>Unknown goal.</ErrorText>
      </Screen>
    );
  }
  return (
    <Screen title={`${t.emoji} ${t.name}`} back="/goals">
      <GoalForm key={t.id} template={t} nWeeks={nWeeks} onWeeksChange={setNWeeks} />
    </Screen>
  );
}
