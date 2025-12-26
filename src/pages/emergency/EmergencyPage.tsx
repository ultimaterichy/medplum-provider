// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { Box, Button, Card, Group, Stack, Tabs, Text, Title } from '@mantine/core';
import type { Encounter, Patient } from '@medplum/fhirtypes';
import { IconArrowLeft, IconClipboardList, IconHeartbeat, IconListNumbers } from '@tabler/icons-react';
import { useCallback, useState } from 'react';
import type { JSX } from 'react';
import { useSearchParams } from 'react-router';
import { EmergencyQueue } from '../../components/clinical/emergency/EmergencyQueue';
import { ResuscitationRecord } from '../../components/clinical/emergency/ResuscitationRecord';
import { TriageForm } from '../../components/clinical/emergency/TriageForm';

type EmergencyTab = 'triage' | 'queue' | 'resuscitation';

export function EmergencyPage(): JSX.Element {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = (searchParams.get('tab') as EmergencyTab) || 'triage';

  // For resuscitation record that needs encounter/patient selection
  const [selectedEncounter, setSelectedEncounter] = useState<Encounter | undefined>();
  const [selectedPatient, setSelectedPatient] = useState<Patient | undefined>();

  const handleTabChange = useCallback(
    (value: string | null) => {
      if (value) {
        setSearchParams({ tab: value });
        // Clear selection when switching tabs
        if (value !== 'resuscitation') {
          setSelectedEncounter(undefined);
          setSelectedPatient(undefined);
        }
      }
    },
    [setSearchParams]
  );

  const handleTriageComplete = useCallback(
    (_encounter: Encounter) => {
      // Switch to queue view after successful triage
      setSearchParams({ tab: 'queue' });
    },
    [setSearchParams]
  );

  const handleBackToQueue = useCallback(() => {
    setSelectedEncounter(undefined);
    setSelectedPatient(undefined);
    setSearchParams({ tab: 'queue' });
  }, [setSearchParams]);

  return (
    <Box p="md" style={{ minHeight: '100%' }}>
      <Title order={2} mb="lg">
        Emergency Department
      </Title>

      <Tabs value={activeTab} onChange={handleTabChange}>
        <Tabs.List mb="md">
          <Tabs.Tab value="triage" leftSection={<IconClipboardList size={16} />}>
            Triage
          </Tabs.Tab>
          <Tabs.Tab value="queue" leftSection={<IconListNumbers size={16} />}>
            Emergency Queue
          </Tabs.Tab>
          <Tabs.Tab value="resuscitation" leftSection={<IconHeartbeat size={16} />}>
            Resuscitation Record
          </Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="triage">
          <TriageForm onComplete={handleTriageComplete} />
        </Tabs.Panel>

        <Tabs.Panel value="queue">
          <EmergencyQueue />
        </Tabs.Panel>

        <Tabs.Panel value="resuscitation">
          {selectedEncounter && selectedPatient ? (
            <Stack gap="md">
              <Group>
                <Button variant="subtle" leftSection={<IconArrowLeft size={16} />} onClick={handleBackToQueue}>
                  Back to Queue
                </Button>
              </Group>
              <ResuscitationRecord encounter={selectedEncounter} patient={selectedPatient} />
            </Stack>
          ) : (
            <Card withBorder padding="lg">
              <Stack gap="md">
                <Title order={4}>Select Patient for Resuscitation Record</Title>
                <Text c="dimmed">
                  To create a resuscitation record, first triage a patient through the Emergency Queue, then select them
                  from the queue to begin documenting the resuscitation event.
                </Text>
                <Text c="dimmed" size="sm">
                  Note: Resuscitation records are typically created for critical patients (Red or Orange triage level)
                  who require immediate life-saving interventions.
                </Text>
                <Button variant="light" onClick={() => setSearchParams({ tab: 'queue' })}>
                  Go to Emergency Queue
                </Button>
              </Stack>
            </Card>
          )}
        </Tabs.Panel>
      </Tabs>
    </Box>
  );
}
