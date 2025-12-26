// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Card,
  Divider,
  Group,
  Loader,
  Modal,
  Radio,
  Stack,
  Tabs,
  Text,
  Textarea,
  Title,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { formatHumanName } from '@medplum/core';
import type { Appointment, Encounter, Patient, Practitioner, Reference } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import {
  IconBell,
  IconCalendar,
  IconCheck,
  IconCheckbox,
  IconRefresh,
  IconUser,
  IconUsers,
  IconX,
} from '@tabler/icons-react';
import { useCallback, useEffect, useState } from 'react';
import type { JSX } from 'react';
import { PriorityIndicator } from '../common/PriorityIndicator';
import { QueueStatusBadge } from '../common/QueueStatusBadge';
import {
  DEFAULT_TRIAGE_LEVEL,
  FHIR_EXTENSIONS,
  TRIAGE_EXTENSIONS,
  TRIAGE_LEVELS,
  type TriageLevel,
} from '../../types/nigeria-emr';
import { showErrorNotification } from '../../utils/notifications';

interface QueueItem {
  readonly id: string;
  readonly encounter: Encounter;
  readonly patientName: string;
  readonly patientBirthYear: string;
  readonly doctorName: string;
  readonly queueNumber: number;
  readonly status: 'waiting' | 'in-progress' | 'completed';
  readonly priority: TriageLevel;
  readonly waitTime: number;
  readonly checkInTime?: string;
}

interface AppointmentItem {
  readonly id: string;
  readonly appointment: Appointment;
  readonly patientName: string;
  readonly patientId?: string;
  readonly doctorName: string;
  readonly time: string;
  readonly status: Appointment['status'];
  readonly type?: string;
}

export interface QueueDisplayProps {
  /** Department ID to filter (optional - shows all if not provided) */
  readonly department?: string;
  /** Department name for display */
  readonly departmentName?: string;
  /** Title override */
  readonly title?: string;
}

interface CompletedItem {
  readonly id: string;
  readonly encounter: Encounter;
  readonly patientName: string;
  readonly doctorName: string;
  readonly completedTime: string;
  readonly duration: string;
  readonly type?: string;
}

export function QueueDisplay(props: QueueDisplayProps): JSX.Element {
  const { department, departmentName, title } = props;

  const medplum = useMedplum();
  const [queueItems, setQueueItems] = useState<QueueItem[]>([]);
  const [appointmentItems, setAppointmentItems] = useState<AppointmentItem[]>([]);
  const [completedItems, setCompletedItems] = useState<CompletedItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Triage modal state
  const [triageModalOpened, { open: openTriageModal, close: closeTriageModal }] = useDisclosure(false);
  const [selectedAppointmentForTriage, setSelectedAppointmentForTriage] = useState<AppointmentItem | null>(null);
  const [selectedTriageLevel, setSelectedTriageLevel] = useState<TriageLevel>(DEFAULT_TRIAGE_LEVEL);
  const [triageNotes, setTriageNotes] = useState('');
  const [checkingIn, setCheckingIn] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<string | null>('appointments');

  const fetchAppointments = useCallback(async () => {
    try {
      // Get today's date range
      const today = new Date();
      const startOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate()).toISOString();
      // End of day is available if needed for filtering
      // const endOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1).toISOString();

      const appointments = await medplum.searchResources('Appointment', {
        date: `ge${startOfDay}`,
        _count: '50',
        _sort: 'date',
      });

      const items: AppointmentItem[] = [];

      for (const appointment of appointments) {
        // Get patient participant
        const patientParticipant = appointment.participant?.find((p) =>
          p.actor?.reference?.startsWith('Patient/')
        );
        let patientName = 'Unknown Patient';
        let patientId: string | undefined;

        if (patientParticipant?.actor?.display) {
          patientName = patientParticipant.actor.display;
        }
        if (patientParticipant?.actor?.reference) {
          patientId = patientParticipant.actor.reference.replace('Patient/', '');
        }

        // Get practitioner participant
        const practitionerParticipant = appointment.participant?.find((p) =>
          p.actor?.reference?.startsWith('Practitioner/')
        );
        let doctorName = 'Unassigned';
        if (practitionerParticipant?.actor?.display) {
          doctorName = practitionerParticipant.actor.display;
        }

        // Format time
        const time = appointment.start
          ? new Date(appointment.start).toLocaleTimeString('en-NG', {
              hour: '2-digit',
              minute: '2-digit',
            })
          : 'No time';

        // Get appointment type
        const type = appointment.appointmentType?.coding?.[0]?.display || appointment.appointmentType?.text;

        items.push({
          id: appointment.id as string,
          appointment,
          patientName,
          patientId,
          doctorName,
          time,
          status: appointment.status,
          type,
        });
      }

      setAppointmentItems(items);
    } catch (error) {
      showErrorNotification(error);
    }
  }, [medplum]);

  const fetchQueue = useCallback(
    async (options: { silent?: boolean } = {}) => {
      if (!options.silent) {
        setRefreshing(true);
      }
      try {
        // Build search params for encounters
        const searchParams: Record<string, string> = {
          class: 'AMB',
          'status:not': 'finished,cancelled',
          _count: '50',
          _sort: '-_lastUpdated',
        };

        // Add department filter if provided
        if (department) {
          searchParams['location'] = department;
        }

        const encounters = await medplum.searchResources('Encounter', searchParams);
        const items: QueueItem[] = [];

        for (const encounter of encounters) {
          // Get patient
          let patientName = 'Unknown';
          let patientBirthYear = '';
          if (encounter.subject?.reference) {
            try {
              const patient = await medplum.readReference(encounter.subject as Reference<Patient>);
              if (patient && 'name' in patient && patient.name?.[0]) {
                patientName = formatHumanName(patient.name[0]);
              }
              if (patient && 'birthDate' in patient && patient.birthDate) {
                patientBirthYear = new Date(patient.birthDate).getFullYear().toString();
              }
            } catch {
              // Patient not found
            }
          }

          // Get practitioner from encounter participant
          let doctorName = 'Unassigned';
          const practitionerParticipant = encounter.participant?.find(
            (p) => p.individual?.reference?.startsWith('Practitioner/')
          );
          if (practitionerParticipant?.individual?.reference) {
            // First try to use display name if available
            if (practitionerParticipant.individual.display) {
              doctorName = practitionerParticipant.individual.display;
            } else {
              // Otherwise fetch the practitioner
              try {
                const practitioner = await medplum.readReference(
                  practitionerParticipant.individual as Reference<Practitioner>
                );
                if (practitioner && 'name' in practitioner && practitioner.name?.[0]) {
                  doctorName = formatHumanName(practitioner.name[0]);
                }
              } catch {
                // Practitioner not found
              }
            }
          } else if (encounter.appointment?.[0]?.reference) {
            // Fallback: Get practitioner from linked appointment
            try {
              const appointmentRef = encounter.appointment[0].reference;
              const appointment = await medplum.readReference({ reference: appointmentRef } as Reference<Appointment>);
              if (appointment && 'participant' in appointment) {
                const apptPractitioner = appointment.participant?.find(
                  (p) => p.actor?.reference?.startsWith('Practitioner/')
                );
                if (apptPractitioner?.actor?.display) {
                  doctorName = apptPractitioner.actor.display;
                } else if (apptPractitioner?.actor?.reference) {
                  const practitioner = await medplum.readReference(
                    apptPractitioner.actor as Reference<Practitioner>
                  );
                  if (practitioner && 'name' in practitioner && practitioner.name?.[0]) {
                    doctorName = formatHumanName(practitioner.name[0]);
                  }
                }
              }
            } catch {
              // Appointment or practitioner not found
            }
          }

          // Get queue number and priority from extensions
          let queueNumber = 0;
          let priority: TriageLevel = 'green';
          let checkInTime: string | undefined;

          const extensions = encounter.extension ?? [];
          for (const ext of extensions) {
            if (ext.url === FHIR_EXTENSIONS.QUEUE_NUMBER && ext.valueInteger) {
              queueNumber = ext.valueInteger;
            }
            if (ext.url === FHIR_EXTENSIONS.PRIORITY && ext.valueCode) {
              priority = ext.valueCode as TriageLevel;
            }
            if (ext.url === FHIR_EXTENSIONS.CHECK_IN_TIME && ext.valueDateTime) {
              checkInTime = ext.valueDateTime;
            }
          }

          // Calculate status
          const status: 'waiting' | 'in-progress' | 'completed' =
            encounter.status === 'in-progress'
              ? 'in-progress'
              : encounter.status === 'finished'
                ? 'completed'
                : 'waiting';

          // Calculate wait time
          const startTime = checkInTime || encounter.period?.start;
          const waitTime = startTime
            ? Math.floor((Date.now() - new Date(startTime).getTime()) / 60000)
            : 0;

          items.push({
            id: encounter.id as string,
            encounter,
            patientName,
            patientBirthYear,
            doctorName,
            queueNumber,
            status,
            priority,
            waitTime,
            checkInTime,
          });
        }

        // Sort by priority (red first) then by queue number
        const priorityOrder: Record<TriageLevel, number> = {
          red: 0,
          orange: 1,
          yellow: 2,
          green: 3,
          blue: 4,
        };
        items.sort((a, b) => {
          if (a.status !== b.status) {
            // In-progress first, then waiting
            if (a.status === 'in-progress') return -1;
            if (b.status === 'in-progress') return 1;
          }
          if (priorityOrder[a.priority] !== priorityOrder[b.priority]) {
            return priorityOrder[a.priority] - priorityOrder[b.priority];
          }
          return a.queueNumber - b.queueNumber;
        });

        setQueueItems(items);

        // Fetch completed encounters for today
        const today = new Date();
        const startOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate()).toISOString();

        const completedSearchParams: Record<string, string> = {
          class: 'AMB',
          status: 'finished',
          date: `ge${startOfDay}`,
          _count: '50',
          _sort: '-_lastUpdated',
        };

        if (department) {
          completedSearchParams['location'] = department;
        }

        const completedEncounters = await medplum.searchResources('Encounter', completedSearchParams);
        const completed: CompletedItem[] = [];

        for (const encounter of completedEncounters) {
          // Get patient name
          let patientName = 'Unknown';
          if (encounter.subject?.reference) {
            try {
              const patient = await medplum.readReference(encounter.subject as Reference<Patient>);
              if (patient && 'name' in patient && patient.name?.[0]) {
                patientName = formatHumanName(patient.name[0]);
              }
            } catch {
              // Patient not found
            }
          }

          // Get doctor name
          let doctorName = 'Unassigned';
          const practitionerParticipant = encounter.participant?.find(
            (p) => p.individual?.reference?.startsWith('Practitioner/')
          );
          if (practitionerParticipant?.individual?.display) {
            doctorName = practitionerParticipant.individual.display;
          } else if (practitionerParticipant?.individual?.reference) {
            try {
              const practitioner = await medplum.readReference(
                practitionerParticipant.individual as Reference<Practitioner>
              );
              if (practitioner && 'name' in practitioner && practitioner.name?.[0]) {
                doctorName = formatHumanName(practitioner.name[0]);
              }
            } catch {
              // Practitioner not found
            }
          } else if (encounter.appointment?.[0]?.reference) {
            // Fallback to appointment
            try {
              const appointment = await medplum.readReference({
                reference: encounter.appointment[0].reference,
              } as Reference<Appointment>);
              if (appointment && 'participant' in appointment) {
                const apptPractitioner = appointment.participant?.find(
                  (p) => p.actor?.reference?.startsWith('Practitioner/')
                );
                if (apptPractitioner?.actor?.display) {
                  doctorName = apptPractitioner.actor.display;
                }
              }
            } catch {
              // Appointment not found
            }
          }

          // Calculate duration
          const startTime = encounter.period?.start;
          const endTime = encounter.period?.end;
          let duration = '—';
          if (startTime && endTime) {
            const durationMs = new Date(endTime).getTime() - new Date(startTime).getTime();
            const durationMins = Math.floor(durationMs / 60000);
            if (durationMins < 60) {
              duration = `${durationMins}m`;
            } else {
              const hours = Math.floor(durationMins / 60);
              const mins = durationMins % 60;
              duration = `${hours}h ${mins}m`;
            }
          }

          // Get completed time
          const completedTime = endTime
            ? new Date(endTime).toLocaleTimeString('en-NG', {
                hour: '2-digit',
                minute: '2-digit',
              })
            : '—';

          // Get encounter type
          const type = encounter.type?.[0]?.coding?.[0]?.display || encounter.type?.[0]?.text;

          completed.push({
            id: encounter.id as string,
            encounter,
            patientName,
            doctorName,
            completedTime,
            duration,
            type,
          });
        }

        setCompletedItems(completed);

        // Also fetch appointments
        await fetchAppointments();
      } catch (error) {
        showErrorNotification(error);
      } finally {
        setLoading(false);
        if (!options.silent) {
          setRefreshing(false);
        }
      }
    },
    [medplum, department, fetchAppointments]
  );

  useEffect(() => {
    fetchQueue({ silent: true }).catch(showErrorNotification);

    // Auto-refresh every 30 seconds
    const interval = setInterval(() => {
      fetchQueue({ silent: true }).catch(showErrorNotification);
    }, 30000);

    return () => clearInterval(interval);
  }, [fetchQueue]);

  // Open triage modal before check-in
  const handleStartCheckIn = useCallback(
    (item: AppointmentItem) => {
      setSelectedAppointmentForTriage(item);
      setSelectedTriageLevel(DEFAULT_TRIAGE_LEVEL);
      setTriageNotes('');
      openTriageModal();
    },
    [openTriageModal]
  );

  // Perform actual check-in with triage
  const handleCheckInWithTriage = useCallback(async () => {
    if (!selectedAppointmentForTriage) return;

    const item = selectedAppointmentForTriage;
    setCheckingIn(true);

    try {
      // Update appointment status to arrived
      await medplum.updateResource<Appointment>({
        ...item.appointment,
        status: 'arrived',
      });

      // Create an encounter for this appointment
      if (item.patientId) {
        // Get practitioner from appointment
        const practitionerParticipant = item.appointment.participant?.find((p) =>
          p.actor?.reference?.startsWith('Practitioner/')
        );

        const triageInfo = TRIAGE_LEVELS[selectedTriageLevel];

        const encounter: Encounter = {
          resourceType: 'Encounter',
          status: 'arrived',
          class: {
            system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode',
            code: 'AMB',
            display: 'ambulatory',
          },
          subject: {
            reference: `Patient/${item.patientId}`,
            display: item.patientName,
          },
          appointment: [{ reference: `Appointment/${item.id}` }],
          period: {
            start: new Date().toISOString(),
          },
          priority: {
            coding: [
              {
                system: 'https://nigeria-emr.com/triage-level',
                code: selectedTriageLevel,
                display: triageInfo.name,
              },
            ],
          },
          extension: [
            {
              url: FHIR_EXTENSIONS.QUEUE_NUMBER,
              valueInteger: Math.floor(Math.random() * 900) + 100,
            },
            {
              url: FHIR_EXTENSIONS.CHECK_IN_TIME,
              valueDateTime: new Date().toISOString(),
            },
            {
              url: FHIR_EXTENSIONS.PRIORITY,
              valueCode: selectedTriageLevel,
            },
            {
              url: TRIAGE_EXTENSIONS.LEVEL,
              valueCode: selectedTriageLevel,
            },
            {
              url: TRIAGE_EXTENSIONS.TARGET_MINUTES,
              valueInteger: triageInfo.targetMinutes,
            },
            ...(triageNotes.trim()
              ? [
                  {
                    url: TRIAGE_EXTENSIONS.NOTES,
                    valueString: triageNotes.trim(),
                  },
                ]
              : []),
            {
              url: TRIAGE_EXTENSIONS.TIMESTAMP,
              valueDateTime: new Date().toISOString(),
            },
          ],
        };

        // Add practitioner participant if available from appointment
        if (practitionerParticipant?.actor?.reference) {
          encounter.participant = [
            {
              individual: {
                reference: practitionerParticipant.actor.reference,
                display: practitionerParticipant.actor.display,
              },
            },
          ];
        }

        await medplum.createResource<Encounter>(encounter);
      }

      // Close modal and refresh
      closeTriageModal();
      setSelectedAppointmentForTriage(null);
      fetchQueue({ silent: true }).catch(showErrorNotification);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setCheckingIn(false);
    }
  }, [medplum, fetchQueue, selectedAppointmentForTriage, selectedTriageLevel, triageNotes, closeTriageModal]);

  const handleCancelAppointment = useCallback(
    async (item: AppointmentItem) => {
      try {
        await medplum.updateResource<Appointment>({
          ...item.appointment,
          status: 'cancelled',
        });

        // Refresh
        fetchQueue({ silent: true }).catch(showErrorNotification);
      } catch (error) {
        showErrorNotification(error);
      }
    },
    [medplum, fetchQueue]
  );

  const handleCallNext = useCallback(
    async (item: QueueItem) => {
      try {
        // Update encounter status to in-progress
        await medplum.updateResource<Encounter>({
          ...item.encounter,
          status: 'in-progress',
        });

        // Refresh queue
        fetchQueue({ silent: true }).catch(showErrorNotification);
      } catch (error) {
        showErrorNotification(error);
      }
    },
    [medplum, fetchQueue]
  );

  const handleMarkNoShow = useCallback(
    async (item: QueueItem) => {
      try {
        // Update encounter status to cancelled
        await medplum.updateResource<Encounter>({
          ...item.encounter,
          status: 'cancelled',
        });

        // Refresh queue
        fetchQueue({ silent: true }).catch(showErrorNotification);
      } catch (error) {
        showErrorNotification(error);
      }
    },
    [medplum, fetchQueue]
  );

  const handleComplete = useCallback(
    async (item: QueueItem) => {
      try {
        // Update encounter status to finished
        await medplum.updateResource<Encounter>({
          ...item.encounter,
          status: 'finished',
          period: {
            ...item.encounter.period,
            end: new Date().toISOString(),
          },
        });

        // Refresh queue
        fetchQueue({ silent: true }).catch(showErrorNotification);
      } catch (error) {
        showErrorNotification(error);
      }
    },
    [medplum, fetchQueue]
  );

  const waitingCount = queueItems.filter((q) => q.status === 'waiting').length;
  const inProgressCount = queueItems.filter((q) => q.status === 'in-progress').length;
  const pendingAppointments = appointmentItems.filter((a) => a.status === 'booked' || a.status === 'pending').length;

  if (loading) {
    return (
      <Stack align="center" p="xl">
        <Loader />
        <Text c="dimmed">Loading queue...</Text>
      </Stack>
    );
  }

  const getAppointmentStatusBadge = (status: Appointment['status']) => {
    switch (status) {
      case 'booked':
        return <Badge color="blue">Booked</Badge>;
      case 'arrived':
        return <Badge color="green">Arrived</Badge>;
      case 'fulfilled':
        return <Badge color="teal">Completed</Badge>;
      case 'cancelled':
        return <Badge color="red">Cancelled</Badge>;
      case 'noshow':
        return <Badge color="orange">No Show</Badge>;
      default:
        return <Badge color="gray">{status}</Badge>;
    }
  };

  return (
    <Stack gap="lg">
      <Card shadow="sm" padding="md" radius="md" withBorder>
        <Group justify="space-between">
          <Title order={3}>{title || departmentName || 'Patient Queue'}</Title>
          <Group gap="sm">
            <Badge color="cyan" size="lg" variant="light">
              Appointments: {pendingAppointments}
            </Badge>
            <Badge color="blue" size="lg" variant="light">
              Waiting: {waitingCount}
            </Badge>
            <Badge color="yellow" size="lg" variant="light">
              In Progress: {inProgressCount}
            </Badge>
            <Badge color="teal" size="lg" variant="light">
              Completed: {completedItems.length}
            </Badge>
            <ActionIcon
              variant="light"
              onClick={() => fetchQueue()}
              disabled={refreshing}
              aria-label="Refresh queue"
            >
              {refreshing ? <Loader size="xs" /> : <IconRefresh size={16} />}
            </ActionIcon>
          </Group>
        </Group>
      </Card>

      <Tabs value={activeTab} onChange={setActiveTab}>
        <Tabs.List>
          <Tabs.Tab value="appointments" leftSection={<IconCalendar size={16} />}>
            Today's Appointments ({appointmentItems.length})
          </Tabs.Tab>
          <Tabs.Tab value="queue" leftSection={<IconUsers size={16} />}>
            Active Queue ({queueItems.length})
          </Tabs.Tab>
          <Tabs.Tab value="completed" leftSection={<IconCheckbox size={16} />}>
            Completed ({completedItems.length})
          </Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="appointments" pt="md">
          {appointmentItems.length === 0 ? (
            <Card withBorder padding="xl">
              <Stack align="center" gap="md">
                <IconCalendar size={48} color="var(--mantine-color-gray-5)" />
                <Text c="dimmed">No appointments scheduled for today</Text>
              </Stack>
            </Card>
          ) : (
            <Stack gap="sm">
              {appointmentItems.map((item) => (
                <Card key={item.id} withBorder padding="md">
                  <Group justify="space-between">
                    <Group gap="md">
                      <Text fw={700} size="lg" c="blue">
                        {item.time}
                      </Text>
                      <Divider orientation="vertical" />
                      <div>
                        <Text fw={500}>{item.patientName}</Text>
                        <Text size="sm" c="dimmed">
                          {item.doctorName} {item.type && `• ${item.type}`}
                        </Text>
                      </div>
                    </Group>
                    <Group gap="sm">
                      {getAppointmentStatusBadge(item.status)}
                      {(item.status === 'booked' || item.status === 'pending') && (
                        <>
                          <Button
                            size="xs"
                            variant="light"
                            color="green"
                            leftSection={<IconCheck size={14} />}
                            onClick={() => handleStartCheckIn(item)}
                          >
                            Check In
                          </Button>
                          <ActionIcon
                            variant="light"
                            color="red"
                            onClick={() => handleCancelAppointment(item)}
                            aria-label="Cancel appointment"
                          >
                            <IconX size={14} />
                          </ActionIcon>
                        </>
                      )}
                    </Group>
                  </Group>
                </Card>
              ))}
            </Stack>
          )}
        </Tabs.Panel>

        <Tabs.Panel value="queue" pt="md">
          {queueItems.length === 0 ? (
            <Card withBorder padding="xl">
              <Stack align="center" gap="md">
                <IconUser size={48} color="var(--mantine-color-gray-5)" />
                <Text c="dimmed">No patients in queue</Text>
                <Text size="sm" c="dimmed">
                  Check in patients from the Appointments tab to add them to the queue
                </Text>
              </Stack>
            </Card>
          ) : (
            <Stack gap="sm">
              {/* Header */}
              <Group px="md" gap="md">
                <Text fw={600} size="sm" style={{ width: 50 }}>
                  #
                </Text>
                <Text fw={600} size="sm" style={{ width: 40 }}>
                  Priority
                </Text>
                <Text fw={600} size="sm" style={{ flex: 1 }}>
                  Patient
                </Text>
                <Text fw={600} size="sm" style={{ width: 150 }}>
                  Doctor
                </Text>
                <Text fw={600} size="sm" style={{ width: 80 }}>
                  Status
                </Text>
                <Text fw={600} size="sm" style={{ width: 60 }}>
                  Wait
                </Text>
                <Text fw={600} size="sm" style={{ width: 120 }}>
                  Actions
                </Text>
              </Group>

              <Divider />

              {queueItems.map((item) => (
                <Box
                  key={item.id}
                  px="md"
                  py="sm"
                  style={{
                    borderRadius: 8,
                    border: '1px solid var(--mantine-color-gray-3)',
                    backgroundColor:
                      item.status === 'in-progress'
                        ? 'var(--mantine-color-yellow-0)'
                        : 'var(--mantine-color-white)',
                  }}
                >
                  <Group gap="md">
                    <Text fw={700} size="lg" style={{ width: 50 }}>
                      {item.queueNumber || '—'}
                    </Text>

                    <Box style={{ width: 40 }}>
                      <PriorityIndicator level={item.priority} compact />
                    </Box>

                    <Box style={{ flex: 1 }}>
                      <Group gap="xs">
                        <IconUser size={16} />
                        <div>
                          <Text size="sm" fw={500}>
                            {item.patientName}
                          </Text>
                          {item.patientBirthYear && (
                            <Text size="xs" c="dimmed">
                              Born {item.patientBirthYear}
                            </Text>
                          )}
                        </div>
                      </Group>
                    </Box>

                    <Text size="sm" style={{ width: 150 }}>
                      {item.doctorName}
                    </Text>

                    <Box style={{ width: 80 }}>
                      <QueueStatusBadge status={item.status} size="sm" />
                    </Box>

                    <Text size="sm" c="dimmed" style={{ width: 60 }}>
                      {item.waitTime > 0 ? `${item.waitTime}m` : '—'}
                    </Text>

                    <Group gap="xs" style={{ width: 120 }}>
                      {item.status === 'waiting' && (
                        <>
                          <Button
                            size="xs"
                            variant="light"
                            color="blue"
                            onClick={() => handleCallNext(item)}
                            leftSection={<IconBell size={14} />}
                          >
                            Call
                          </Button>
                          <ActionIcon
                            variant="light"
                            color="red"
                            onClick={() => handleMarkNoShow(item)}
                            aria-label="Mark as no-show"
                          >
                            <IconX size={14} />
                          </ActionIcon>
                        </>
                      )}
                      {item.status === 'in-progress' && (
                        <Button size="xs" variant="light" color="green" onClick={() => handleComplete(item)}>
                          Complete
                        </Button>
                      )}
                    </Group>
                  </Group>
                </Box>
              ))}
            </Stack>
          )}
        </Tabs.Panel>

        <Tabs.Panel value="completed" pt="md">
          {completedItems.length === 0 ? (
            <Card withBorder padding="xl">
              <Stack align="center" gap="md">
                <IconCheckbox size={48} color="var(--mantine-color-gray-5)" />
                <Text c="dimmed">No completed visits today</Text>
              </Stack>
            </Card>
          ) : (
            <Stack gap="sm">
              {/* Header */}
              <Group px="md" gap="md">
                <Text fw={600} size="sm" style={{ width: 80 }}>
                  Time
                </Text>
                <Text fw={600} size="sm" style={{ flex: 1 }}>
                  Patient
                </Text>
                <Text fw={600} size="sm" style={{ width: 150 }}>
                  Doctor
                </Text>
                <Text fw={600} size="sm" style={{ width: 100 }}>
                  Type
                </Text>
                <Text fw={600} size="sm" style={{ width: 80 }}>
                  Duration
                </Text>
              </Group>

              <Divider />

              {completedItems.map((item) => (
                <Card key={item.id} withBorder padding="sm">
                  <Group gap="md">
                    <Text fw={500} size="sm" c="teal" style={{ width: 80 }}>
                      {item.completedTime}
                    </Text>

                    <Box style={{ flex: 1 }}>
                      <Group gap="xs">
                        <IconUser size={16} />
                        <Text size="sm" fw={500}>
                          {item.patientName}
                        </Text>
                      </Group>
                    </Box>

                    <Text size="sm" style={{ width: 150 }}>
                      {item.doctorName}
                    </Text>

                    <Text size="sm" c="dimmed" style={{ width: 100 }}>
                      {item.type || '—'}
                    </Text>

                    <Badge size="sm" variant="light" color="gray" style={{ width: 80 }}>
                      {item.duration}
                    </Badge>
                  </Group>
                </Card>
              ))}
            </Stack>
          )}
        </Tabs.Panel>
      </Tabs>

      {/* Triage Modal */}
      <Modal
        opened={triageModalOpened}
        onClose={closeTriageModal}
        title="Patient Check-In & Triage"
        size="lg"
      >
        {selectedAppointmentForTriage && (
          <Stack gap="md">
            {/* Patient Info */}
            <Card withBorder padding="sm">
              <Group gap="md">
                <IconUser size={24} />
                <div>
                  <Text fw={600}>{selectedAppointmentForTriage.patientName}</Text>
                  <Text size="sm" c="dimmed">
                    {selectedAppointmentForTriage.time} • {selectedAppointmentForTriage.doctorName}
                    {selectedAppointmentForTriage.type && ` • ${selectedAppointmentForTriage.type}`}
                  </Text>
                </div>
              </Group>
            </Card>

            {/* Triage Level Selection */}
            <div>
              <Text fw={600} mb="sm">
                Triage Priority
              </Text>
              <Radio.Group
                value={selectedTriageLevel}
                onChange={(value) => setSelectedTriageLevel(value as TriageLevel)}
              >
                <Stack gap="xs">
                  {(['green', 'blue', 'yellow', 'orange', 'red'] as TriageLevel[]).map((level) => {
                    const info = TRIAGE_LEVELS[level];
                    return (
                      <Card
                        key={level}
                        withBorder
                        padding="sm"
                        style={{
                          cursor: 'pointer',
                          borderColor:
                            selectedTriageLevel === level ? info.color : 'var(--mantine-color-gray-3)',
                          borderWidth: selectedTriageLevel === level ? 2 : 1,
                          backgroundColor: selectedTriageLevel === level ? info.backgroundColor : undefined,
                        }}
                        onClick={() => setSelectedTriageLevel(level)}
                      >
                        <Group justify="space-between">
                          <Group gap="sm">
                            <Radio value={level} />
                            <Box
                              style={{
                                width: 16,
                                height: 16,
                                borderRadius: '50%',
                                backgroundColor: info.color,
                              }}
                            />
                            <div>
                              <Text fw={500}>{info.name}</Text>
                              <Text size="xs" c="dimmed">
                                {info.description}
                              </Text>
                            </div>
                          </Group>
                          <Badge color="gray" variant="light" size="sm">
                            {info.targetMinutes === 0 ? 'Immediate' : `${info.targetMinutes} min`}
                          </Badge>
                        </Group>
                      </Card>
                    );
                  })}
                </Stack>
              </Radio.Group>
            </div>

            {/* Triage Notes */}
            <Textarea
              label="Triage Notes (Optional)"
              placeholder="Brief notes about patient's condition, chief complaint, or reason for visit..."
              minRows={2}
              value={triageNotes}
              onChange={(e) => setTriageNotes(e.currentTarget.value)}
            />

            {/* Actions */}
            <Group justify="flex-end" mt="md">
              <Button variant="subtle" onClick={closeTriageModal} disabled={checkingIn}>
                Cancel
              </Button>
              <Button
                color="green"
                leftSection={<IconCheck size={16} />}
                onClick={handleCheckInWithTriage}
                loading={checkingIn}
              >
                Complete Check-In
              </Button>
            </Group>
          </Stack>
        )}
      </Modal>
    </Stack>
  );
}
