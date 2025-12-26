// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  ActionIcon,
  Badge,
  Card,
  Divider,
  Group,
  Loader,
  NativeSelect,
  Stack,
  Table,
  Text,
  Title,
  Tooltip,
} from '@mantine/core';
import { formatHumanName } from '@medplum/core';
import type { Encounter, Patient, Practitioner, Reference } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import {
  IconAlertCircle,
  IconCalendarCheck,
  IconHeartbeat,
  IconPill,
  IconRefresh,
  IconUser,
} from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { FHIR_EXTENSIONS } from '../../types/nigeria-emr';
import { showErrorNotification } from '../../utils/notifications';

interface InpatientInfo {
  readonly id: string;
  readonly encounter: Encounter;
  readonly patient: Patient;
  readonly attendingDoctor?: Practitioner;
  readonly bedNumber: string;
  readonly ward: string;
  readonly admissionDate: string;
  readonly expectedDischarge?: string;
  readonly diagnosis?: string;
  readonly pendingTasks: number;
  readonly medicationsDue: number;
  readonly vitalsDue: boolean;
  readonly dischargeStatus: 'not-planned' | 'planning' | 'ready';
}

const DISCHARGE_STATUS_CONFIG = {
  'not-planned': { label: 'Not Planned', color: 'gray' },
  planning: { label: 'Planning', color: 'yellow' },
  ready: { label: 'Ready', color: 'green' },
};

export interface WardDashboardProps {
  /** Title for the dashboard */
  readonly title?: string;
  /** Filter by specific ward */
  readonly wardFilter?: string;
  /** Callback when a patient is selected */
  readonly onPatientSelect?: (encounter: Encounter, patient: Patient) => void;
  /** Auto refresh interval in ms */
  readonly autoRefreshMs?: number;
}

export function WardDashboard(props: WardDashboardProps): JSX.Element {
  const { title = 'Ward Dashboard', wardFilter, onPatientSelect, autoRefreshMs = 60000 } = props;

  const medplum = useMedplum();
  const [inpatients, setInpatients] = useState<InpatientInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedWard, setSelectedWard] = useState<string | null>(wardFilter || null);

  const fetchInpatients = useCallback(
    async (options: { silent?: boolean } = {}) => {
      if (!options.silent) {
        setRefreshing(true);
      }
      try {
        // Fetch all active inpatient encounters
        const encounters = await medplum.searchResources('Encounter', {
          class: 'IMP',
          status: 'in-progress',
          _count: '100',
          _sort: '-_lastUpdated',
        });

        const inpatientList: InpatientInfo[] = await Promise.all(
          encounters.map(async (encounter) => {
            // Get patient
            const patient = encounter.subject?.reference?.startsWith('Patient/')
              ? await medplum.readReference<Patient>(encounter.subject as Reference<Patient>)
              : undefined;

            // Get attending doctor
            const attendingParticipant = encounter.participant?.find((p) =>
              p.type?.some((t) => t.coding?.some((c) => c.code === 'ATND'))
            );
            const attendingDoctor = attendingParticipant?.individual?.reference?.startsWith('Practitioner/')
              ? await medplum.readReference<Practitioner>(attendingParticipant.individual as Reference<Practitioner>)
              : undefined;

            // Get extensions
            const extensions = encounter.extension ?? [];
            const bedNumberExt = extensions.find((ext) => ext.url === FHIR_EXTENSIONS.BED_NUMBER);
            const wardExt = extensions.find((ext) => ext.url === FHIR_EXTENSIONS.WARD_NAME);
            const expectedDischargeExt = extensions.find((ext) => ext.url === FHIR_EXTENSIONS.EXPECTED_DISCHARGE);

            // Get pending tasks for this encounter
            const tasks = await medplum.searchResources('Task', {
              encounter: `Encounter/${encounter.id}`,
              status: 'requested,accepted,in-progress',
              _count: '50',
            });

            // Count medication tasks due
            const medicationTasks = tasks.filter(
              (t) => t.code?.coding?.some((c) => c.code === 'medication-administration')
            );

            // Check if vitals are due (simplified - check if last vitals > 4 hours ago)
            const vitalsDue = true; // Simplified for now

            // Determine discharge status based on tasks or flags
            let dischargeStatus: 'not-planned' | 'planning' | 'ready' = 'not-planned';
            const dischargeTasks = tasks.filter((t) => t.code?.coding?.some((c) => c.code === 'discharge-planning'));
            if (dischargeTasks.length > 0) {
              const allComplete = dischargeTasks.every((t) => t.status === 'completed');
              dischargeStatus = allComplete ? 'ready' : 'planning';
            }

            return {
              id: encounter.id as string,
              encounter,
              patient: patient as Patient,
              attendingDoctor,
              bedNumber: bedNumberExt?.valueString || 'Unknown',
              ward: wardExt?.valueString || 'Unknown Ward',
              admissionDate: encounter.period?.start || '',
              expectedDischarge: expectedDischargeExt?.valueDateTime,
              diagnosis: encounter.reasonCode?.[0]?.text,
              pendingTasks: tasks.length,
              medicationsDue: medicationTasks.length,
              vitalsDue,
              dischargeStatus,
            };
          })
        );

        // Sort by ward then bed number
        inpatientList.sort((a, b) => {
          if (a.ward !== b.ward) {
            return a.ward.localeCompare(b.ward);
          }
          return a.bedNumber.localeCompare(b.bedNumber, undefined, { numeric: true });
        });

        setInpatients(inpatientList);
      } catch (error) {
        showErrorNotification(error);
      } finally {
        setLoading(false);
        if (!options.silent) {
          setRefreshing(false);
        }
      }
    },
    [medplum]
  );

  useEffect(() => {
    fetchInpatients({ silent: true }).catch(showErrorNotification);

    if (autoRefreshMs <= 0 || typeof window === 'undefined') {
      return;
    }

    const interval = window.setInterval(() => {
      fetchInpatients({ silent: true }).catch(showErrorNotification);
    }, autoRefreshMs);

    return () => {
      window.clearInterval(interval);
    };
  }, [autoRefreshMs, fetchInpatients]);

  const wards = useMemo(() => {
    if (!inpatients || inpatients.length === 0) {
      return [];
    }
    const wardSet = new Set(inpatients.map((p) => p.ward));
    return Array.from(wardSet).sort();
  }, [inpatients]);

  const filteredInpatients = useMemo(() => {
    if (!selectedWard) {
      return inpatients;
    }
    return inpatients.filter((p) => p.ward === selectedWard);
  }, [inpatients, selectedWard]);

  const summary = useMemo(() => {
    return {
      total: filteredInpatients.length,
      pendingTasks: filteredInpatients.reduce((sum, p) => sum + p.pendingTasks, 0),
      medicationsDue: filteredInpatients.reduce((sum, p) => sum + p.medicationsDue, 0),
      vitalsDue: filteredInpatients.filter((p) => p.vitalsDue).length,
      readyForDischarge: filteredInpatients.filter((p) => p.dischargeStatus === 'ready').length,
    };
  }, [filteredInpatients]);

  const formatDaysAdmitted = (admissionDate: string): string => {
    if (!admissionDate) return '—';
    const days = Math.floor((Date.now() - new Date(admissionDate).getTime()) / (1000 * 60 * 60 * 24));
    return days === 0 ? 'Today' : days === 1 ? '1 day' : `${days} days`;
  };

  const formatExpectedDischarge = (date?: string): string => {
    if (!date) return '—';
    const d = new Date(date);
    const today = new Date();
    const diffDays = Math.ceil((d.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

    if (diffDays < 0) return 'Overdue';
    if (diffDays === 0) return 'Today';
    if (diffDays === 1) return 'Tomorrow';
    return `${diffDays} days`;
  };

  return (
    <Stack gap="md">
      <Card withBorder padding="lg" shadow="sm">
        <Group justify="space-between" align="flex-start">
          <div>
            <Title order={3}>{title}</Title>
            <Text size="sm" c="dimmed">
              Overview of all inpatients, tasks, and care activities.
            </Text>
          </div>

          <Group gap="xs">
            <NativeSelect
              value={selectedWard || ''}
              onChange={(e) => setSelectedWard(e.currentTarget.value || null)}
              size="xs"
              style={{ width: 150 }}
              data={[{ value: '', label: 'All Wards' }, ...(wards || []).map((ward) => ({ value: ward, label: ward }))]}
            />
            <ActionIcon
              variant="light"
              onClick={() => fetchInpatients()}
              disabled={refreshing}
              aria-label="Refresh dashboard"
            >
              {refreshing ? <Loader size="xs" /> : <IconRefresh size={16} />}
            </ActionIcon>
          </Group>
        </Group>

        <Divider my="md" />

        <Group gap="xl">
          <Stack gap={2}>
            <Group gap="xs">
              <IconUser size={16} />
              <Text size="sm" c="dimmed">
                Total Patients
              </Text>
            </Group>
            <Text fw={700} size="xl">
              {summary.total}
            </Text>
          </Stack>

          <Stack gap={2}>
            <Group gap="xs">
              <IconAlertCircle size={16} color="var(--mantine-color-orange-6)" />
              <Text size="sm" c="dimmed">
                Pending Tasks
              </Text>
            </Group>
            <Text fw={700} size="xl" c={summary.pendingTasks > 0 ? 'orange' : undefined}>
              {summary.pendingTasks}
            </Text>
          </Stack>

          <Stack gap={2}>
            <Group gap="xs">
              <IconPill size={16} color="var(--mantine-color-blue-6)" />
              <Text size="sm" c="dimmed">
                Medications Due
              </Text>
            </Group>
            <Text fw={700} size="xl" c={summary.medicationsDue > 0 ? 'blue' : undefined}>
              {summary.medicationsDue}
            </Text>
          </Stack>

          <Stack gap={2}>
            <Group gap="xs">
              <IconHeartbeat size={16} color="var(--mantine-color-red-6)" />
              <Text size="sm" c="dimmed">
                Vitals Due
              </Text>
            </Group>
            <Text fw={700} size="xl" c={summary.vitalsDue > 0 ? 'red' : undefined}>
              {summary.vitalsDue}
            </Text>
          </Stack>

          <Stack gap={2}>
            <Group gap="xs">
              <IconCalendarCheck size={16} color="var(--mantine-color-green-6)" />
              <Text size="sm" c="dimmed">
                Ready for Discharge
              </Text>
            </Group>
            <Text fw={700} size="xl" c={summary.readyForDischarge > 0 ? 'green' : undefined}>
              {summary.readyForDischarge}
            </Text>
          </Stack>
        </Group>
      </Card>

      {loading ? (
        <Group justify="center" py="xl">
          <Loader />
        </Group>
      ) : filteredInpatients.length === 0 ? (
        <Card withBorder padding="lg">
          <Text c="dimmed">No inpatients found{selectedWard ? ` in ${selectedWard}` : ''}.</Text>
        </Card>
      ) : (
        <Card withBorder padding="md" shadow="sm">
          <Table striped highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Bed</Table.Th>
                <Table.Th>Patient</Table.Th>
                <Table.Th>Diagnosis</Table.Th>
                <Table.Th>Attending</Table.Th>
                <Table.Th>Admitted</Table.Th>
                <Table.Th>Exp. Discharge</Table.Th>
                <Table.Th>Tasks</Table.Th>
                <Table.Th>Status</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {filteredInpatients.map((inpatient) => (
                <Table.Tr
                  key={inpatient.id}
                  style={{ cursor: 'pointer' }}
                  onClick={() => onPatientSelect?.(inpatient.encounter, inpatient.patient)}
                >
                  <Table.Td>
                    <Text fw={600}>{inpatient.bedNumber}</Text>
                    <Text size="xs" c="dimmed">
                      {inpatient.ward}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Text fw={500}>
                      {inpatient.patient?.name?.[0]
                        ? formatHumanName(inpatient.patient.name[0])
                        : 'Unknown'}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm" lineClamp={1}>
                      {inpatient.diagnosis || '—'}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">
                      {inpatient.attendingDoctor?.name?.[0]
                        ? formatHumanName(inpatient.attendingDoctor.name[0])
                        : '—'}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">{formatDaysAdmitted(inpatient.admissionDate)}</Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm" c={inpatient.expectedDischarge && new Date(inpatient.expectedDischarge) < new Date() ? 'red' : undefined}>
                      {formatExpectedDischarge(inpatient.expectedDischarge)}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Group gap="xs">
                      {inpatient.pendingTasks > 0 && (
                        <Tooltip label={`${inpatient.pendingTasks} pending tasks`}>
                          <Badge size="sm" color="orange" variant="light">
                            {inpatient.pendingTasks}
                          </Badge>
                        </Tooltip>
                      )}
                      {inpatient.medicationsDue > 0 && (
                        <Tooltip label={`${inpatient.medicationsDue} medications due`}>
                          <Badge size="sm" color="blue" variant="light" leftSection={<IconPill size={10} />}>
                            {inpatient.medicationsDue}
                          </Badge>
                        </Tooltip>
                      )}
                      {inpatient.vitalsDue && (
                        <Tooltip label="Vitals due">
                          <Badge size="sm" color="red" variant="light" leftSection={<IconHeartbeat size={10} />}>
                            !
                          </Badge>
                        </Tooltip>
                      )}
                    </Group>
                  </Table.Td>
                  <Table.Td>
                    <Badge
                      size="sm"
                      color={DISCHARGE_STATUS_CONFIG[inpatient.dischargeStatus].color}
                      variant="light"
                    >
                      {DISCHARGE_STATUS_CONFIG[inpatient.dischargeStatus].label}
                    </Badge>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Card>
      )}
    </Stack>
  );
}
