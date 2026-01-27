// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  Badge,
  Card,
  Group,
  Paper,
  Progress,
  SimpleGrid,
  Stack,
  Text,
  ThemeIcon,
  Timeline,
  Title,
} from '@mantine/core';
import type { Immunization, Patient } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import { IconCheck, IconClock, IconVaccine, IconX } from '@tabler/icons-react';
import dayjs from 'dayjs';
import { useCallback, useEffect, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';
import {
  NIGERIA_IMMUNIZATION_SCHEDULE,
  NIGERIA_NPI_VACCINES,
  calculatePatientAgeInDays,
  getVaccineStatus,
  type ImmunizationScheduleEntry,
  type ImmunizationStatus,
} from '../../types/immunization';

export interface ImmunizationScheduleProps {
  readonly patient: Patient;
  readonly onVaccineClick?: (vaccineCode: string) => void;
}

export function ImmunizationSchedule(props: ImmunizationScheduleProps): JSX.Element {
  const { patient, onVaccineClick } = props;
  const medplum = useMedplum();

  const [immunizations, setImmunizations] = useState<Immunization[]>([]);
  const [loading, setLoading] = useState(true);
  const [vaccineStatuses, setVaccineStatuses] = useState<ImmunizationStatus[]>([]);

  const patientAge = calculatePatientAgeInDays(patient);

  useEffect(() => {
    loadImmunizations();
  }, [patient.id]);

  const loadImmunizations = useCallback(async () => {
    if (!patient.id) return;

    setLoading(true);
    try {
      const results = await medplum.searchResources('Immunization', {
        patient: `Patient/${patient.id}`,
        _sort: '-date',
        _count: '100',
      });

      setImmunizations(results);

      const statuses = NIGERIA_NPI_VACCINES.map((vaccine) => getVaccineStatus(vaccine, results, patientAge));
      setVaccineStatuses(statuses);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoading(false);
    }
  }, [medplum, patient, patientAge]);

  const getScheduleEntryStatus = (entry: ImmunizationScheduleEntry): 'completed' | 'current' | 'upcoming' | 'overdue' => {
    const entryStatuses = entry.vaccines.map((v) => vaccineStatuses.find((s) => s.vaccine.cvxCode === v.cvxCode));

    const allCompleted = entryStatuses.every((s) => s?.status === 'completed');
    const anyOverdue = entryStatuses.some((s) => s?.status === 'overdue');
    const anyDue = entryStatuses.some((s) => s?.status === 'due');

    if (allCompleted) return 'completed';
    if (anyOverdue) return 'overdue';
    if (anyDue || patientAge >= entry.ageInDays) return 'current';
    return 'upcoming';
  };

  const getTimelineIcon = (status: 'completed' | 'current' | 'upcoming' | 'overdue') => {
    switch (status) {
      case 'completed':
        return (
          <ThemeIcon color="green" size={24} radius="xl">
            <IconCheck size={14} />
          </ThemeIcon>
        );
      case 'overdue':
        return (
          <ThemeIcon color="red" size={24} radius="xl">
            <IconX size={14} />
          </ThemeIcon>
        );
      case 'current':
        return (
          <ThemeIcon color="blue" size={24} radius="xl">
            <IconVaccine size={14} />
          </ThemeIcon>
        );
      default:
        return (
          <ThemeIcon color="gray" size={24} radius="xl">
            <IconClock size={14} />
          </ThemeIcon>
        );
    }
  };

  const totalVaccines = NIGERIA_NPI_VACCINES.reduce((sum, v) => sum + v.doseSeries, 0);
  const completedDoses = vaccineStatuses.reduce((sum, s) => sum + s.doseNumber, 0);
  const progressPercent = totalVaccines > 0 ? (completedDoses / totalVaccines) * 100 : 0;

  const formatPatientAge = () => {
    if (patientAge < 7) return `${patientAge} days`;
    if (patientAge < 60) return `${Math.floor(patientAge / 7)} weeks`;
    if (patientAge < 365) return `${Math.floor(patientAge / 30)} months`;
    const years = Math.floor(patientAge / 365);
    const months = Math.floor((patientAge % 365) / 30);
    return `${years}y ${months}m`;
  };

  if (loading) {
    return (
      <Card withBorder>
        <Text>Loading schedule...</Text>
      </Card>
    );
  }

  return (
    <Stack gap="md">
      <Card withBorder>
        <Group justify="space-between" mb="md">
          <Group gap="xs">
            <IconVaccine size={24} />
            <Title order={4}>Nigeria NPI Immunization Schedule</Title>
          </Group>
          <Badge size="lg">Age: {formatPatientAge()}</Badge>
        </Group>

        <Stack gap="xs" mb="md">
          <Group justify="space-between">
            <Text size="sm" c="dimmed">
              Overall Progress
            </Text>
            <Text size="sm" fw={500}>
              {completedDoses} / {totalVaccines} doses
            </Text>
          </Group>
          <Progress value={progressPercent} color={progressPercent === 100 ? 'green' : 'blue'} size="lg" />
        </Stack>

        <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="xs">
          <Paper withBorder p="xs" radius="md" bg="green.0">
            <Stack gap={0} align="center">
              <Text size="xl" fw={700} c="green">
                {vaccineStatuses.filter((s) => s.status === 'completed').length}
              </Text>
              <Text size="xs" c="dimmed">
                Completed
              </Text>
            </Stack>
          </Paper>
          <Paper withBorder p="xs" radius="md" bg="blue.0">
            <Stack gap={0} align="center">
              <Text size="xl" fw={700} c="blue">
                {vaccineStatuses.filter((s) => s.status === 'due').length}
              </Text>
              <Text size="xs" c="dimmed">
                Due Now
              </Text>
            </Stack>
          </Paper>
          <Paper withBorder p="xs" radius="md" bg="red.0">
            <Stack gap={0} align="center">
              <Text size="xl" fw={700} c="red">
                {vaccineStatuses.filter((s) => s.status === 'overdue').length}
              </Text>
              <Text size="xs" c="dimmed">
                Overdue
              </Text>
            </Stack>
          </Paper>
          <Paper withBorder p="xs" radius="md" bg="gray.0">
            <Stack gap={0} align="center">
              <Text size="xl" fw={700} c="gray">
                {vaccineStatuses.filter((s) => s.status === 'not-due').length}
              </Text>
              <Text size="xs" c="dimmed">
                Upcoming
              </Text>
            </Stack>
          </Paper>
        </SimpleGrid>
      </Card>

      <Card withBorder>
        <Title order={5} mb="md">
          Schedule Timeline
        </Title>

        <Timeline active={NIGERIA_IMMUNIZATION_SCHEDULE.findIndex((e) => getScheduleEntryStatus(e) === 'current')} bulletSize={24}>
          {NIGERIA_IMMUNIZATION_SCHEDULE.map((entry, index) => {
            const status = getScheduleEntryStatus(entry);

            return (
              <Timeline.Item
                key={index}
                bullet={getTimelineIcon(status)}
                title={
                  <Group gap="xs">
                    <Text fw={500}>{entry.ageLabel}</Text>
                    {status === 'current' && (
                      <Badge size="xs" color="blue">
                        Current
                      </Badge>
                    )}
                    {status === 'overdue' && (
                      <Badge size="xs" color="red">
                        Overdue
                      </Badge>
                    )}
                  </Group>
                }
              >
                <Group gap="xs" mt="xs" wrap="wrap">
                  {entry.vaccines.map((vaccine) => {
                    const vaccineStatus = vaccineStatuses.find((s) => s.vaccine.cvxCode === vaccine.cvxCode);
                    const badgeColor =
                      vaccineStatus?.status === 'completed'
                        ? 'green'
                        : vaccineStatus?.status === 'overdue'
                          ? 'red'
                          : vaccineStatus?.status === 'due'
                            ? 'blue'
                            : 'gray';

                    return (
                      <Badge
                        key={vaccine.cvxCode}
                        variant={vaccineStatus?.status === 'completed' ? 'filled' : 'light'}
                        color={badgeColor}
                        style={{ cursor: onVaccineClick ? 'pointer' : 'default' }}
                        onClick={() => onVaccineClick?.(vaccine.cvxCode)}
                      >
                        {vaccine.shortName}
                        {vaccineStatus && vaccineStatus.doseNumber > 0 && ` (${vaccineStatus.doseNumber}/${vaccine.doseSeries})`}
                      </Badge>
                    );
                  })}
                </Group>
              </Timeline.Item>
            );
          })}
        </Timeline>
      </Card>
    </Stack>
  );
}
