// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  Accordion,
  Badge,
  Box,
  Collapse,
  Group,
  Paper,
  Skeleton,
  Stack,
  Text,
  ThemeIcon,
  UnstyledButton,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { formatHumanName, getReferenceString } from '@medplum/core';
import type { AllergyIntolerance, Condition, Coverage, MedicationRequest, Patient } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import {
  IconAlertTriangle,
  IconChevronDown,
  IconChevronUp,
  IconHeart,
  IconPill,
  IconShieldCheck,
} from '@tabler/icons-react';
import { useCallback, useEffect, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';

export interface PatientSummaryPanelProps {
  readonly patient: Patient;
  readonly defaultExpanded?: boolean;
  readonly compact?: boolean;
}

interface PatientSummaryData {
  allergies: AllergyIntolerance[];
  conditions: Condition[];
  medications: MedicationRequest[];
  coverage: Coverage | undefined;
}

const SEVERITY_COLORS: Record<string, string> = {
  severe: 'red',
  moderate: 'orange',
  mild: 'yellow',
};

export function PatientSummaryPanel(props: PatientSummaryPanelProps): JSX.Element {
  const { patient, defaultExpanded = false, compact = false } = props;

  const medplum = useMedplum();
  const [loading, setLoading] = useState(true);
  const [expanded, { toggle }] = useDisclosure(defaultExpanded);
  const [data, setData] = useState<PatientSummaryData>({
    allergies: [],
    conditions: [],
    medications: [],
    coverage: undefined,
  });

  const loadData = useCallback(async () => {
    if (!patient.id) return;

    setLoading(true);
    try {
      const patientRef = getReferenceString(patient);

      const [allergies, conditions, medications, coverages] = await Promise.all([
        medplum.searchResources('AllergyIntolerance', {
          patient: patientRef,
          'clinical-status': 'active',
          _sort: '-_lastUpdated',
          _count: '10',
        }),
        medplum.searchResources('Condition', {
          patient: patientRef,
          'clinical-status': 'active',
          _sort: '-_lastUpdated',
          _count: '10',
        }),
        medplum.searchResources('MedicationRequest', {
          patient: patientRef,
          status: 'active',
          _sort: '-_lastUpdated',
          _count: '10',
        }),
        medplum.searchResources('Coverage', {
          patient: patientRef,
          status: 'active',
          _count: '1',
        }),
      ]);

      setData({
        allergies,
        conditions,
        medications,
        coverage: coverages[0],
      });
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoading(false);
    }
  }, [medplum, patient]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const hasAllergies = data.allergies.length > 0;
  const hasConditions = data.conditions.length > 0;
  const hasMedications = data.medications.length > 0;

  if (compact) {
    return (
      <Paper withBorder p="sm" radius="md">
        <Stack gap="xs">
          <Group justify="space-between">
            <Text size="sm" fw={600}>
              Patient Summary
            </Text>
            <Group gap="xs">
              {hasAllergies && (
                <Badge color="red" size="sm" leftSection={<IconAlertTriangle size={12} />}>
                  {data.allergies.length} Allergy
                </Badge>
              )}
              {hasConditions && (
                <Badge color="blue" size="sm">
                  {data.conditions.length} Condition{data.conditions.length !== 1 ? 's' : ''}
                </Badge>
              )}
              {hasMedications && (
                <Badge color="grape" size="sm">
                  {data.medications.length} Med{data.medications.length !== 1 ? 's' : ''}
                </Badge>
              )}
              {data.coverage && (
                <Badge color="green" size="sm" leftSection={<IconShieldCheck size={12} />}>
                  Insured
                </Badge>
              )}
              {!hasAllergies && !hasConditions && !hasMedications && !data.coverage && (
                <Text size="xs" c="dimmed">No clinical data</Text>
              )}
            </Group>
          </Group>
        </Stack>
      </Paper>
    );
  }

  return (
    <Paper withBorder radius="md" style={{ overflow: 'hidden' }}>
      <UnstyledButton onClick={toggle} w="100%">
        <Group justify="space-between" p="sm" bg={expanded ? 'gray.0' : undefined}>
          <Group gap="sm">
            <Text size="sm" fw={600}>
              Patient Summary
            </Text>
            <Group gap={4}>
              {hasAllergies && (
                <Badge color="red" size="sm" variant="filled">
                  {data.allergies.length} Allergy
                </Badge>
              )}
              {hasConditions && (
                <Badge color="blue" size="sm" variant="light">
                  {data.conditions.length} Condition{data.conditions.length !== 1 ? 's' : ''}
                </Badge>
              )}
              {hasMedications && (
                <Badge color="grape" size="sm" variant="light">
                  {data.medications.length} Med{data.medications.length !== 1 ? 's' : ''}
                </Badge>
              )}
            </Group>
          </Group>
          <Group gap="xs">
            {data.coverage ? (
              <Badge color="green" size="sm" variant="light" leftSection={<IconShieldCheck size={12} />}>
                {data.coverage.payor?.[0]?.display || 'Insured'}
              </Badge>
            ) : (
              <Badge color="gray" size="sm" variant="light">
                No Insurance
              </Badge>
            )}
            {expanded ? <IconChevronUp size={16} /> : <IconChevronDown size={16} />}
          </Group>
        </Group>
      </UnstyledButton>

      <Collapse in={expanded}>
        {loading ? (
          <Box p="sm">
            <Stack gap="xs">
              <Skeleton height={30} />
              <Skeleton height={30} />
              <Skeleton height={30} />
            </Stack>
          </Box>
        ) : (
          <Accordion
            multiple
            variant="separated"
            defaultValue={[
              ...(hasAllergies ? ['allergies'] : []),
              ...(hasConditions ? ['conditions'] : []),
              ...(hasMedications ? ['medications'] : []),
            ]}
          >
            <Accordion.Item value="allergies">
              <Accordion.Control>
                <Group gap="xs">
                  <ThemeIcon size="sm" color="red" variant="light">
                    <IconAlertTriangle size={14} />
                  </ThemeIcon>
                  <Text size="sm" fw={500}>
                    Allergies
                  </Text>
                  {hasAllergies && (
                    <Badge color="red" size="xs">
                      {data.allergies.length}
                    </Badge>
                  )}
                </Group>
              </Accordion.Control>
              <Accordion.Panel>
                {hasAllergies ? (
                  <Stack gap="xs">
                    {data.allergies.map((allergy) => (
                      <Group key={allergy.id} justify="space-between">
                        <Text size="sm">
                          {allergy.code?.coding?.[0]?.display || allergy.code?.text || 'Unknown allergen'}
                        </Text>
                        <Group gap="xs">
                          {allergy.criticality && (
                            <Badge
                              size="xs"
                              color={SEVERITY_COLORS[allergy.criticality] || 'gray'}
                            >
                              {allergy.criticality}
                            </Badge>
                          )}
                          {allergy.reaction?.[0]?.manifestation?.[0]?.coding?.[0]?.display && (
                            <Text size="xs" c="dimmed">
                              {allergy.reaction[0].manifestation[0].coding[0].display}
                            </Text>
                          )}
                        </Group>
                      </Group>
                    ))}
                  </Stack>
                ) : (
                  <Text size="sm" c="dimmed" fs="italic">
                    No known allergies (NKA)
                  </Text>
                )}
              </Accordion.Panel>
            </Accordion.Item>

            <Accordion.Item value="conditions">
              <Accordion.Control>
                <Group gap="xs">
                  <ThemeIcon size="sm" color="blue" variant="light">
                    <IconHeart size={14} />
                  </ThemeIcon>
                  <Text size="sm" fw={500}>
                    Active Conditions
                  </Text>
                  {hasConditions && (
                    <Badge color="blue" size="xs">
                      {data.conditions.length}
                    </Badge>
                  )}
                </Group>
              </Accordion.Control>
              <Accordion.Panel>
                {hasConditions ? (
                  <Stack gap="xs">
                    {data.conditions.map((condition) => (
                      <Group key={condition.id} justify="space-between">
                        <Text size="sm">
                          {condition.code?.coding?.[0]?.display || condition.code?.text || 'Unknown condition'}
                        </Text>
                        {condition.onsetDateTime && (
                          <Text size="xs" c="dimmed">
                            Since {new Date(condition.onsetDateTime).toLocaleDateString()}
                          </Text>
                        )}
                      </Group>
                    ))}
                  </Stack>
                ) : (
                  <Text size="sm" c="dimmed" fs="italic">
                    No active conditions
                  </Text>
                )}
              </Accordion.Panel>
            </Accordion.Item>

            <Accordion.Item value="medications">
              <Accordion.Control>
                <Group gap="xs">
                  <ThemeIcon size="sm" color="grape" variant="light">
                    <IconPill size={14} />
                  </ThemeIcon>
                  <Text size="sm" fw={500}>
                    Current Medications
                  </Text>
                  {hasMedications && (
                    <Badge color="grape" size="xs">
                      {data.medications.length}
                    </Badge>
                  )}
                </Group>
              </Accordion.Control>
              <Accordion.Panel>
                {hasMedications ? (
                  <Stack gap="xs">
                    {data.medications.map((med) => {
                      const dosage = med.dosageInstruction?.[0];
                      const medName =
                        med.medicationCodeableConcept?.coding?.[0]?.display ||
                        med.medicationCodeableConcept?.text ||
                        med.medicationReference?.display ||
                        'Unknown medication';
                      const dosageText = dosage?.text || (dosage?.doseAndRate?.[0]?.doseQuantity
                        ? `${dosage.doseAndRate[0].doseQuantity.value} ${dosage.doseAndRate[0].doseQuantity.unit}`
                        : '');
                      const frequency = dosage?.timing?.code?.coding?.[0]?.code ||
                        dosage?.timing?.code?.text ||
                        '';
                      return (
                        <Group key={med.id} justify="space-between">
                          <Text size="sm">{medName}</Text>
                          {(dosageText || frequency) && (
                            <Text size="xs" c="dimmed">
                              {dosageText} {frequency}
                            </Text>
                          )}
                        </Group>
                      );
                    })}
                  </Stack>
                ) : (
                  <Text size="sm" c="dimmed" fs="italic">
                    No active medications
                  </Text>
                )}
              </Accordion.Panel>
            </Accordion.Item>
          </Accordion>
        )}
      </Collapse>
    </Paper>
  );
}
