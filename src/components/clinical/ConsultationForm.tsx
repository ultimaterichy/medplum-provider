// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { Button, Card, Group, Stack, Textarea, Title } from '@mantine/core';
import type { Encounter, Patient } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import { useCallback, useState } from 'react';
import type { JSX } from 'react';
import { PatientBanner } from '../common/PatientBanner';

export interface ConsultationFormProps {
  readonly encounter: Encounter;
  readonly patient: Patient;
  readonly onSuccess: (encounter: Encounter) => void;
}

export function ConsultationForm(props: ConsultationFormProps): JSX.Element {
  const { encounter, patient, onSuccess } = props;
  const medplum = useMedplum();
  const [chiefComplaint, setChiefComplaint] = useState('');
  const [clinicalNotes, setClinicalNotes] = useState('');

  const handleSubmit = useCallback(async () => {
    if (!chiefComplaint.trim()) {
      return;
    }

    await medplum.updateResource({
      ...encounter,
      note: `${chiefComplaint}\n\n${clinicalNotes}`,
    });

    onSuccess?.(encounter);
  }, [encounter, chiefComplaint, clinicalNotes, onSuccess]);

  return (
    <Stack gap="md">
      <Card shadow="sm" padding="md" radius="md" withBorder>
        <Stack gap="md">
          <Title order={3}>Consultation</Title>

          <PatientBanner patient={patient} showAllergies showInsurance />

          <Stack gap="md">
            <Textarea
              label="Chief Complaint"
              placeholder="Enter patient's reason for visit"
              value={chiefComplaint}
              onChange={(e) => setChiefComplaint(e.target.value)}
              minRows={2}
              required
            />

            <Textarea
              label="Clinical Notes"
              placeholder="Enter clinical notes and plan..."
              value={clinicalNotes}
              onChange={(e) => setClinicalNotes(e.target.value)}
              minRows={4}
            />
          </Stack>

          <Group>
            <Button onClick={() => handleSubmit()} loading={false}>
              Save Consultation
            </Button>
          </Group>
        </Stack>
      </Card>
    </Stack>
  );
}
