// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { Card, Stack, Tabs, Text, Title } from '@mantine/core';
import type { Patient } from '@medplum/fhirtypes';
import { useMedplumNavigate } from '@medplum/react';
import {
  IconFileText,
  IconHeartRateMonitor,
  IconPill,
  IconReportMedical,
  IconStethoscope,
  IconVirus,
  IconX,
} from '@tabler/icons-react';
import type { JSX } from 'react';
import { PatientBanner } from '../common/PatientBanner';

export interface PatientChartProps {
  readonly patient: Patient;
}

export function PatientChart(props: PatientChartProps): JSX.Element {
  const { patient } = props;
  const navigate = useMedplumNavigate();

  return (
    <Stack gap="lg">
      <PatientBanner patient={patient} showAllergies showInsurance />

      <Card shadow="sm" padding="md" withBorder>
        <Tabs defaultValue="summary">
          <Tabs.List>
            <Tabs.Tab value="summary" leftSection={<IconStethoscope size={20} />}>
              Summary
            </Tabs.Tab>
            <Tabs.Tab value="visits" leftSection={<IconFileText size={20} />}>
              Visits
            </Tabs.Tab>
            <Tabs.Tab value="vitals" leftSection={<IconHeartRateMonitor size={20} />}>
              Vitals
            </Tabs.Tab>
            <Tabs.Tab value="medications" leftSection={<IconPill size={20} />}>
              Medications
            </Tabs.Tab>
            <Tabs.Tab value="conditions" leftSection={<IconVirus size={20} />}>
              Conditions
            </Tabs.Tab>
            <Tabs.Tab value="labs" leftSection={<IconReportMedical size={20} />}>
              Lab Results
            </Tabs.Tab>
            <Tabs.Tab value="imaging" leftSection={<IconX size={20} />}>
              Imaging
            </Tabs.Tab>
            <Tabs.Tab value="documents" leftSection={<IconFileText size={20} />}>
              Documents
            </Tabs.Tab>
          </Tabs.List>

          <Tabs.Panel value="summary" pt="md">
            <Stack gap="md">
              <Title order={4}>Patient Summary</Title>
              <Text c="dimmed">
                View patient encounters, conditions, and medications.{' '}
                <Text
                  component="span"
                  c="blue"
                  style={{ cursor: 'pointer' }}
                  onClick={() => navigate(`/Patient/${patient.id}/Encounter`)}
                >
                  View all encounters
                </Text>
              </Text>
            </Stack>
          </Tabs.Panel>

          <Tabs.Panel value="visits" pt="md">
            <Stack gap="md">
              <Title order={4}>Patient Visits</Title>
              <Text c="dimmed">
                <Text
                  component="span"
                  c="blue"
                  style={{ cursor: 'pointer' }}
                  onClick={() => navigate(`/Patient/${patient.id}/Encounter?class=AMB`)}
                >
                  View ambulatory encounters
                </Text>
              </Text>
            </Stack>
          </Tabs.Panel>

          <Tabs.Panel value="vitals" pt="md">
            <Stack gap="md">
              <Title order={4}>Vital Signs</Title>
              <Text c="dimmed">
                <Text
                  component="span"
                  c="blue"
                  style={{ cursor: 'pointer' }}
                  onClick={() => navigate(`/Patient/${patient.id}/Observation`)}
                >
                  View observations
                </Text>
              </Text>
            </Stack>
          </Tabs.Panel>

          <Tabs.Panel value="medications" pt="md">
            <Stack gap="md">
              <Title order={4}>Medications</Title>
              <Text c="dimmed">
                <Text
                  component="span"
                  c="blue"
                  style={{ cursor: 'pointer' }}
                  onClick={() => navigate(`/Patient/${patient.id}/MedicationRequest`)}
                >
                  View medication requests
                </Text>
              </Text>
            </Stack>
          </Tabs.Panel>

          <Tabs.Panel value="conditions" pt="md">
            <Stack gap="md">
              <Title order={4}>Conditions</Title>
              <Text c="dimmed">
                <Text
                  component="span"
                  c="blue"
                  style={{ cursor: 'pointer' }}
                  onClick={() => navigate(`/Patient/${patient.id}/Condition`)}
                >
                  View conditions
                </Text>
              </Text>
            </Stack>
          </Tabs.Panel>

          <Tabs.Panel value="labs" pt="md">
            <Stack gap="md">
              <Title order={4}>Lab Results</Title>
              <Text c="dimmed">
                <Text
                  component="span"
                  c="blue"
                  style={{ cursor: 'pointer' }}
                  onClick={() => navigate(`/Patient/${patient.id}/DiagnosticReport`)}
                >
                  View diagnostic reports
                </Text>
              </Text>
            </Stack>
          </Tabs.Panel>

          <Tabs.Panel value="imaging" pt="md">
            <Stack gap="md">
              <Title order={4}>Imaging Studies</Title>
              <Text c="dimmed">
                <Text
                  component="span"
                  c="blue"
                  style={{ cursor: 'pointer' }}
                  onClick={() => navigate(`/Patient/${patient.id}/ImagingStudy`)}
                >
                  View imaging studies
                </Text>
              </Text>
            </Stack>
          </Tabs.Panel>

          <Tabs.Panel value="documents" pt="md">
            <Stack gap="md">
              <Title order={4}>Documents</Title>
              <Text c="dimmed">
                <Text
                  component="span"
                  c="blue"
                  style={{ cursor: 'pointer' }}
                  onClick={() => navigate(`/Patient/${patient.id}/DocumentReference`)}
                >
                  View documents
                </Text>
              </Text>
            </Stack>
          </Tabs.Panel>
        </Tabs>
      </Card>
    </Stack>
  );
}
