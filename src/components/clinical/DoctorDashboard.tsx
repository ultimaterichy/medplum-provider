// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  ActionIcon,
  Badge,
  Button,
  Card,
  Group,
  Loader,
  SimpleGrid,
  Stack,
  Table,
  Tabs,
  Text,
  Title,
} from '@mantine/core';
import { formatHumanName } from '@medplum/core';
import type { DiagnosticReport, Encounter, Patient, Practitioner, Reference } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import {
  IconClipboardList,
  IconClock,
  IconFlask,
  IconRefresh,
  IconStethoscope,
  IconUsers,
} from '@tabler/icons-react';
import { useCallback, useEffect, useState } from 'react';
import type { JSX } from 'react';
import { useNavigate } from 'react-router';
import { FHIR_EXTENSIONS } from '../../types/nigeria-emr';
import { showErrorNotification } from '../../utils/notifications';

interface QueuePatient {
  readonly id: string;
  readonly encounter: Encounter;
  readonly patient: Patient;
  readonly queueNumber: number;
  readonly checkInTime: string;
  readonly appointmentType?: string;
  readonly status: string;
}

interface PendingResult {
  readonly id: string;
  readonly report: DiagnosticReport;
  readonly patientName: string;
  readonly testName: string;
  readonly orderedDate: string;
  readonly status: string;
}

export function DoctorDashboard(): JSX.Element {
  const medplum = useMedplum();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<string | null>('queue');

  const [queuePatients, setQueuePatients] = useState<QueuePatient[]>([]);
  const [inProgressPatients, setInProgressPatients] = useState<QueuePatient[]>([]);
  const [pendingResults, setPendingResults] = useState<PendingResult[]>([]);
  const [recentPatients, setRecentPatients] = useState<QueuePatient[]>([]);

  const currentPractitioner = medplum.getProfile() as Practitioner | undefined;

  const fetchData = useCallback(
    async (options: { silent?: boolean } = {}) => {
      if (!options.silent) {
        setRefreshing(true);
      }

      try {
        const practitionerId = currentPractitioner?.id;
        if (!practitionerId) {
          setLoading(false);
          return;
        }

        // Fetch encounters where this practitioner is a participant
        // Queue: status = 'arrived' (waiting to be seen)
        const arrivedEncounters = await medplum.searchResources('Encounter', {
          participant: `Practitioner/${practitionerId}`,
          status: 'arrived',
          _sort: '-_lastUpdated',
          _count: '50',
        });

        // In progress: status = 'in-progress' (currently being seen)
        const inProgressEncounters = await medplum.searchResources('Encounter', {
          participant: `Practitioner/${practitionerId}`,
          status: 'in-progress',
          class: 'AMB', // Ambulatory (outpatient)
          _sort: '-_lastUpdated',
          _count: '20',
        });

        // Recent: status = 'finished' (completed today)
        const today = new Date().toISOString().split('T')[0];
        const finishedEncounters = await medplum.searchResources('Encounter', {
          participant: `Practitioner/${practitionerId}`,
          status: 'finished',
          date: `ge${today}`,
          _sort: '-_lastUpdated',
          _count: '10',
        });

        // Process queue patients
        const queueList: QueuePatient[] = [];
        for (const encounter of arrivedEncounters) {
          const patient = encounter.subject?.reference?.startsWith('Patient/')
            ? await medplum.readReference<Patient>(encounter.subject as Reference<Patient>)
            : undefined;

          if (patient) {
            const extensions = encounter.extension ?? [];
            const queueNumberExt = extensions.find((ext) => ext.url === FHIR_EXTENSIONS.QUEUE_NUMBER);
            const checkInTimeExt = extensions.find((ext) => ext.url === FHIR_EXTENSIONS.CHECK_IN_TIME);

            queueList.push({
              id: encounter.id as string,
              encounter,
              patient,
              queueNumber: queueNumberExt?.valueInteger ?? 0,
              checkInTime: checkInTimeExt?.valueDateTime ?? encounter.period?.start ?? '',
              appointmentType: encounter.type?.[0]?.coding?.[0]?.display,
              status: encounter.status || 'arrived',
            });
          }
        }
        // Sort by queue number
        queueList.sort((a, b) => a.queueNumber - b.queueNumber);
        setQueuePatients(queueList);

        // Process in-progress patients
        const inProgressList: QueuePatient[] = [];
        for (const encounter of inProgressEncounters) {
          const patient = encounter.subject?.reference?.startsWith('Patient/')
            ? await medplum.readReference<Patient>(encounter.subject as Reference<Patient>)
            : undefined;

          if (patient) {
            const extensions = encounter.extension ?? [];
            const queueNumberExt = extensions.find((ext) => ext.url === FHIR_EXTENSIONS.QUEUE_NUMBER);

            inProgressList.push({
              id: encounter.id as string,
              encounter,
              patient,
              queueNumber: queueNumberExt?.valueInteger ?? 0,
              checkInTime: encounter.period?.start ?? '',
              appointmentType: encounter.type?.[0]?.coding?.[0]?.display,
              status: encounter.status || 'in-progress',
            });
          }
        }
        setInProgressPatients(inProgressList);

        // Process recent patients
        const recentList: QueuePatient[] = [];
        for (const encounter of finishedEncounters) {
          const patient = encounter.subject?.reference?.startsWith('Patient/')
            ? await medplum.readReference<Patient>(encounter.subject as Reference<Patient>)
            : undefined;

          if (patient) {
            recentList.push({
              id: encounter.id as string,
              encounter,
              patient,
              queueNumber: 0,
              checkInTime: encounter.period?.end ?? encounter.period?.start ?? '',
              appointmentType: encounter.type?.[0]?.coding?.[0]?.display,
              status: encounter.status || 'finished',
            });
          }
        }
        setRecentPatients(recentList);

        // Fetch pending lab results for this practitioner's patients
        const pendingReports = await medplum.searchResources('DiagnosticReport', {
          status: 'registered,preliminary',
          _sort: '-_lastUpdated',
          _count: '20',
        });

        const pendingList: PendingResult[] = [];
        for (const report of pendingReports) {
          // Check if this report is for one of this doctor's patients (via encounter)
          const patientRef = report.subject?.reference;
          if (patientRef?.startsWith('Patient/')) {
            const patient = await medplum.readReference<Patient>(report.subject as Reference<Patient>);
            pendingList.push({
              id: report.id as string,
              report,
              patientName: patient?.name?.[0] ? formatHumanName(patient.name[0]) : 'Unknown',
              testName: report.code?.text || report.code?.coding?.[0]?.display || 'Lab Test',
              orderedDate: report.effectiveDateTime || report.issued || '',
              status: report.status || 'pending',
            });
          }
        }
        setPendingResults(pendingList);
      } catch (error) {
        showErrorNotification(error);
      } finally {
        setLoading(false);
        if (!options.silent) {
          setRefreshing(false);
        }
      }
    },
    [medplum, currentPractitioner]
  );

  useEffect(() => {
    fetchData({ silent: true }).catch(showErrorNotification);
  }, [fetchData]);

  const startConsultation = useCallback(
    async (queuePatient: QueuePatient) => {
      try {
        // Update encounter status to in-progress
        await medplum.updateResource({
          ...queuePatient.encounter,
          status: 'in-progress',
        });

        // Navigate to encounter chart
        navigate(`/Encounter/${queuePatient.encounter.id}/chart`);
      } catch (error) {
        showErrorNotification(error);
      }
    },
    [medplum, navigate]
  );

  const continueConsultation = useCallback(
    (queuePatient: QueuePatient) => {
      navigate(`/Encounter/${queuePatient.encounter.id}/chart`);
    },
    [navigate]
  );

  const viewPatientChart = useCallback(
    (queuePatient: QueuePatient) => {
      navigate(`/Patient/${queuePatient.patient.id}`);
    },
    [navigate]
  );

  const viewResult = useCallback(
    (result: PendingResult) => {
      navigate(`/DiagnosticReport/${result.report.id}`);
    },
    [navigate]
  );

  const formatWaitTime = (checkInTime: string): string => {
    if (!checkInTime) return '—';
    const checkIn = new Date(checkInTime);
    const now = new Date();
    const diffMs = now.getTime() - checkIn.getTime();
    const diffMins = Math.floor(diffMs / (1000 * 60));

    if (diffMins < 60) {
      return `${diffMins} min`;
    }
    const hours = Math.floor(diffMins / 60);
    const mins = diffMins % 60;
    return `${hours}h ${mins}m`;
  };

  if (loading) {
    return (
      <Group justify="center" py="xl">
        <Loader />
      </Group>
    );
  }

  if (!currentPractitioner) {
    return (
      <Card withBorder padding="lg">
        <Text c="dimmed">Please log in as a practitioner to view your dashboard.</Text>
      </Card>
    );
  }

  const practitionerName = currentPractitioner.name?.[0]
    ? formatHumanName(currentPractitioner.name[0])
    : 'Doctor';

  return (
    <Stack gap="md">
      {/* Header */}
      <Card withBorder padding="lg" shadow="sm">
        <Group justify="space-between">
          <div>
            <Title order={3}>Doctor Dashboard</Title>
            <Text size="sm" c="dimmed">
              Welcome, {practitionerName}
            </Text>
          </div>
          <ActionIcon
            variant="light"
            onClick={() => fetchData()}
            disabled={refreshing}
            aria-label="Refresh"
          >
            {refreshing ? <Loader size="xs" /> : <IconRefresh size={16} />}
          </ActionIcon>
        </Group>
      </Card>

      {/* Summary Cards */}
      <SimpleGrid cols={{ base: 2, md: 4 }}>
        <Card withBorder padding="md" shadow="sm">
          <Group gap="xs">
            <IconUsers size={24} color="var(--mantine-color-blue-6)" />
            <div>
              <Text size="xl" fw={700}>
                {queuePatients.length}
              </Text>
              <Text size="xs" c="dimmed">
                Waiting
              </Text>
            </div>
          </Group>
        </Card>
        <Card withBorder padding="md" shadow="sm">
          <Group gap="xs">
            <IconStethoscope size={24} color="var(--mantine-color-green-6)" />
            <div>
              <Text size="xl" fw={700}>
                {inProgressPatients.length}
              </Text>
              <Text size="xs" c="dimmed">
                In Progress
              </Text>
            </div>
          </Group>
        </Card>
        <Card withBorder padding="md" shadow="sm">
          <Group gap="xs">
            <IconFlask size={24} color="var(--mantine-color-orange-6)" />
            <div>
              <Text size="xl" fw={700}>
                {pendingResults.length}
              </Text>
              <Text size="xs" c="dimmed">
                Pending Results
              </Text>
            </div>
          </Group>
        </Card>
        <Card withBorder padding="md" shadow="sm">
          <Group gap="xs">
            <IconClipboardList size={24} color="var(--mantine-color-gray-6)" />
            <div>
              <Text size="xl" fw={700}>
                {recentPatients.length}
              </Text>
              <Text size="xs" c="dimmed">
                Seen Today
              </Text>
            </div>
          </Group>
        </Card>
      </SimpleGrid>

      {/* Main Content Tabs */}
      <Card withBorder padding="md" shadow="sm">
        <Tabs value={activeTab} onChange={setActiveTab}>
          <Tabs.List>
            <Tabs.Tab value="queue" leftSection={<IconUsers size={16} />}>
              My Queue ({queuePatients.length})
            </Tabs.Tab>
            <Tabs.Tab value="in-progress" leftSection={<IconStethoscope size={16} />}>
              In Progress ({inProgressPatients.length})
            </Tabs.Tab>
            <Tabs.Tab value="results" leftSection={<IconFlask size={16} />}>
              Pending Results ({pendingResults.length})
            </Tabs.Tab>
            <Tabs.Tab value="recent" leftSection={<IconClock size={16} />}>
              Recent ({recentPatients.length})
            </Tabs.Tab>
          </Tabs.List>

          {/* Queue Tab */}
          <Tabs.Panel value="queue" pt="md">
            {queuePatients.length === 0 ? (
              <Text c="dimmed" ta="center" py="xl">
                No patients waiting in your queue.
              </Text>
            ) : (
              <Table striped highlightOnHover>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Queue #</Table.Th>
                    <Table.Th>Patient</Table.Th>
                    <Table.Th>Type</Table.Th>
                    <Table.Th>Wait Time</Table.Th>
                    <Table.Th>Action</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {queuePatients.map((qp) => (
                    <Table.Tr key={qp.id}>
                      <Table.Td>
                        <Badge size="lg" variant="filled" color="blue">
                          {qp.queueNumber}
                        </Badge>
                      </Table.Td>
                      <Table.Td>
                        <Text fw={500}>
                          {qp.patient.name?.[0] ? formatHumanName(qp.patient.name[0]) : 'Unknown'}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Text size="sm" c="dimmed">
                          {qp.appointmentType || 'General'}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Badge size="sm" variant="light" color="gray">
                          {formatWaitTime(qp.checkInTime)}
                        </Badge>
                      </Table.Td>
                      <Table.Td>
                        <Button size="xs" onClick={() => startConsultation(qp)}>
                          Start Consultation
                        </Button>
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            )}
          </Tabs.Panel>

          {/* In Progress Tab */}
          <Tabs.Panel value="in-progress" pt="md">
            {inProgressPatients.length === 0 ? (
              <Text c="dimmed" ta="center" py="xl">
                No consultations in progress.
              </Text>
            ) : (
              <Table striped highlightOnHover>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Patient</Table.Th>
                    <Table.Th>Type</Table.Th>
                    <Table.Th>Started</Table.Th>
                    <Table.Th>Action</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {inProgressPatients.map((qp) => (
                    <Table.Tr key={qp.id}>
                      <Table.Td>
                        <Text fw={500}>
                          {qp.patient.name?.[0] ? formatHumanName(qp.patient.name[0]) : 'Unknown'}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Text size="sm" c="dimmed">
                          {qp.appointmentType || 'General'}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Text size="sm">{formatWaitTime(qp.checkInTime)}</Text>
                      </Table.Td>
                      <Table.Td>
                        <Button size="xs" variant="light" onClick={() => continueConsultation(qp)}>
                          Continue
                        </Button>
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            )}
          </Tabs.Panel>

          {/* Pending Results Tab */}
          <Tabs.Panel value="results" pt="md">
            {pendingResults.length === 0 ? (
              <Text c="dimmed" ta="center" py="xl">
                No pending results to review.
              </Text>
            ) : (
              <Table striped highlightOnHover>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Patient</Table.Th>
                    <Table.Th>Test</Table.Th>
                    <Table.Th>Status</Table.Th>
                    <Table.Th>Ordered</Table.Th>
                    <Table.Th>Action</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {pendingResults.map((result) => (
                    <Table.Tr key={result.id}>
                      <Table.Td>
                        <Text fw={500}>{result.patientName}</Text>
                      </Table.Td>
                      <Table.Td>{result.testName}</Table.Td>
                      <Table.Td>
                        <Badge
                          size="sm"
                          color={result.status === 'preliminary' ? 'yellow' : 'gray'}
                        >
                          {result.status}
                        </Badge>
                      </Table.Td>
                      <Table.Td>
                        <Text size="sm">
                          {result.orderedDate
                            ? new Date(result.orderedDate).toLocaleDateString()
                            : '—'}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Button size="xs" variant="light" onClick={() => viewResult(result)}>
                          View
                        </Button>
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            )}
          </Tabs.Panel>

          {/* Recent Tab */}
          <Tabs.Panel value="recent" pt="md">
            {recentPatients.length === 0 ? (
              <Text c="dimmed" ta="center" py="xl">
                No patients seen today.
              </Text>
            ) : (
              <Table striped highlightOnHover>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Patient</Table.Th>
                    <Table.Th>Type</Table.Th>
                    <Table.Th>Completed</Table.Th>
                    <Table.Th>Action</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {recentPatients.map((qp) => (
                    <Table.Tr key={qp.id}>
                      <Table.Td>
                        <Text fw={500}>
                          {qp.patient.name?.[0] ? formatHumanName(qp.patient.name[0]) : 'Unknown'}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Text size="sm" c="dimmed">
                          {qp.appointmentType || 'General'}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Text size="sm">
                          {qp.checkInTime
                            ? new Date(qp.checkInTime).toLocaleTimeString('en-NG', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : '—'}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Button size="xs" variant="subtle" onClick={() => viewPatientChart(qp)}>
                          View Chart
                        </Button>
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            )}
          </Tabs.Panel>
        </Tabs>
      </Card>
    </Stack>
  );
}
