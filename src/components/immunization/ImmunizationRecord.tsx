// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  Badge,
  Button,
  Card,
  Group,
  Loader,
  ScrollArea,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import type { Immunization, Patient } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import { IconNeedle, IconPrinter, IconVaccine } from '@tabler/icons-react';
import dayjs from 'dayjs';
import { useCallback, useEffect, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';
import {
  CVX_SYSTEM,
  NIGERIA_NPI_VACCINES,
  OPTIONAL_VACCINES,
  calculatePatientAgeInDays,
  getVaccineStatus,
  type ImmunizationStatus,
} from '../../types/immunization';

export interface ImmunizationRecordProps {
  readonly patient: Patient;
  readonly onAdminister?: () => void;
}

export function ImmunizationRecord(props: ImmunizationRecordProps): JSX.Element {
  const { patient, onAdminister } = props;
  const medplum = useMedplum();

  const [immunizations, setImmunizations] = useState<Immunization[]>([]);
  const [loading, setLoading] = useState(true);
  const [vaccineStatuses, setVaccineStatuses] = useState<ImmunizationStatus[]>([]);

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

      const patientAge = calculatePatientAgeInDays(patient);
      const allVaccines = [...NIGERIA_NPI_VACCINES, ...OPTIONAL_VACCINES];
      const statuses = allVaccines.map((vaccine) => getVaccineStatus(vaccine, results, patientAge));
      setVaccineStatuses(statuses);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoading(false);
    }
  }, [medplum, patient]);

  const completedCount = vaccineStatuses.filter((s) => s.status === 'completed').length;
  const dueCount = vaccineStatuses.filter((s) => s.status === 'due').length;
  const overdueCount = vaccineStatuses.filter((s) => s.status === 'overdue').length;

  const getStatusBadge = (status: ImmunizationStatus['status']) => {
    switch (status) {
      case 'completed':
        return <Badge color="green">Completed</Badge>;
      case 'due':
        return <Badge color="blue">Due</Badge>;
      case 'overdue':
        return <Badge color="red">Overdue</Badge>;
      default:
        return <Badge color="gray">Not Due</Badge>;
    }
  };

  if (loading) {
    return (
      <Card withBorder>
        <Stack align="center" py="xl">
          <Loader />
          <Text>Loading immunization records...</Text>
        </Stack>
      </Card>
    );
  }

  return (
    <Stack gap="md">
      <Card withBorder>
        <Group justify="space-between" mb="md">
          <Group gap="xs">
            <IconVaccine size={24} />
            <Title order={4}>Immunization Record</Title>
          </Group>
          <Group gap="xs">
            <Button variant="light" leftSection={<IconPrinter size={16} />} size="sm">
              Print Card
            </Button>
            {onAdminister && (
              <Button leftSection={<IconNeedle size={16} />} size="sm" onClick={onAdminister}>
                Administer Vaccine
              </Button>
            )}
          </Group>
        </Group>

        <Group gap="xl" mb="md">
          <Stack gap={0}>
            <Text size="xs" c="dimmed">
              Completed
            </Text>
            <Text size="xl" fw={700} c="green">
              {completedCount}
            </Text>
          </Stack>
          <Stack gap={0}>
            <Text size="xs" c="dimmed">
              Due
            </Text>
            <Text size="xl" fw={700} c="blue">
              {dueCount}
            </Text>
          </Stack>
          <Stack gap={0}>
            <Text size="xs" c="dimmed">
              Overdue
            </Text>
            <Text size="xl" fw={700} c="red">
              {overdueCount}
            </Text>
          </Stack>
        </Group>
      </Card>

      <Card withBorder>
        <Title order={5} mb="md">
          NPI Vaccination Schedule
        </Title>
        <ScrollArea>
          <Table striped highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Vaccine</Table.Th>
                <Table.Th>Doses</Table.Th>
                <Table.Th>Schedule</Table.Th>
                <Table.Th>Last Given</Table.Th>
                <Table.Th>Status</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {vaccineStatuses
                .filter((s) => NIGERIA_NPI_VACCINES.some((v) => v.cvxCode === s.vaccine.cvxCode))
                .map((status) => (
                  <Table.Tr key={status.vaccine.cvxCode}>
                    <Table.Td>
                      <Text fw={500}>{status.vaccine.name}</Text>
                      <Text size="xs" c="dimmed">
                        CVX: {status.vaccine.cvxCode}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      {status.doseNumber} / {status.vaccine.doseSeries}
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm">{status.vaccine.scheduleAges.join(', ')}</Text>
                    </Table.Td>
                    <Table.Td>
                      {status.lastDoseDate ? dayjs(status.lastDoseDate).format('DD MMM YYYY') : '-'}
                    </Table.Td>
                    <Table.Td>{getStatusBadge(status.status)}</Table.Td>
                  </Table.Tr>
                ))}
            </Table.Tbody>
          </Table>
        </ScrollArea>
      </Card>

      <Card withBorder>
        <Title order={5} mb="md">
          Administration History
        </Title>
        <ScrollArea h={300}>
          <Table striped highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Date</Table.Th>
                <Table.Th>Vaccine</Table.Th>
                <Table.Th>Lot Number</Table.Th>
                <Table.Th>Site</Table.Th>
                <Table.Th>Administrator</Table.Th>
                <Table.Th>Status</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {immunizations.map((imm) => (
                <Table.Tr key={imm.id}>
                  <Table.Td>
                    {imm.occurrenceDateTime ? dayjs(imm.occurrenceDateTime).format('DD MMM YYYY') : '-'}
                  </Table.Td>
                  <Table.Td>
                    {imm.vaccineCode?.coding?.find((c) => c.system === CVX_SYSTEM)?.display ||
                      imm.vaccineCode?.text ||
                      'Unknown'}
                  </Table.Td>
                  <Table.Td>{imm.lotNumber || '-'}</Table.Td>
                  <Table.Td>{imm.site?.coding?.[0]?.display || imm.site?.text || '-'}</Table.Td>
                  <Table.Td>
                    {imm.performer?.[0]?.actor?.display || '-'}
                  </Table.Td>
                  <Table.Td>
                    <Badge color={imm.status === 'completed' ? 'green' : imm.status === 'not-done' ? 'red' : 'gray'}>
                      {imm.status}
                    </Badge>
                  </Table.Td>
                </Table.Tr>
              ))}
              {immunizations.length === 0 && (
                <Table.Tr>
                  <Table.Td colSpan={6}>
                    <Text ta="center" c="dimmed" py="md">
                      No immunization records found
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )}
            </Table.Tbody>
          </Table>
        </ScrollArea>
      </Card>
    </Stack>
  );
}
