// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  Badge,
  Box,
  Card,
  Center,
  Grid,
  Group,
  Loader,
  Paper,
  SimpleGrid,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { formatHumanName } from '@medplum/core';
import type { Patient, Practitioner, Reference } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import { IconClock, IconStethoscope, IconUser, IconUsers } from '@tabler/icons-react';
import { useCallback, useEffect, useState } from 'react';
import type { JSX } from 'react';
import { FHIR_EXTENSIONS, type TriageLevel } from '../../types/syntelyx-emr';
import { showErrorNotification } from '../../utils/notifications';

export interface QueuePublicDisplayProps {
  /** Department/location ID to filter queue */
  readonly department?: string;
  /** Title to display */
  readonly title?: string;
  /** Facility name */
  readonly facilityName?: string;
  /** Whether to show patient names (privacy) - default false */
  readonly showPatientNames?: boolean;
  /** Auto-refresh interval in seconds - default 15 */
  readonly refreshInterval?: number;
  /** Number of items to show in "Now Serving" - default 3 */
  readonly nowServingCount?: number;
  /** Number of items to show in queue list - default 10 */
  readonly queueListCount?: number;
}

interface QueueItem {
  id: string;
  queueNumber: number;
  patientInitials: string;
  patientName: string;
  doctorName: string;
  roomNumber: string;
  status: 'waiting' | 'in-progress';
  priority: TriageLevel;
  waitTime: number;
}

/**
 * Public Queue Display for waiting room screens/TVs.
 * 
 * Features:
 * - Large, readable fonts for TV displays
 * - Privacy-friendly (shows initials by default, not full names)
 * - Auto-refreshing queue data
 * - Current time display
 * - "Now Serving" highlight section
 * - Queue position list
 * - Color-coded priority indicators
 */
export function QueuePublicDisplay(props: QueuePublicDisplayProps): JSX.Element {
  const {
    department,
    title = 'Patient Queue',
    facilityName,
    showPatientNames = false,
    refreshInterval = 15,
    nowServingCount = 3,
    queueListCount = 10,
  } = props;

  const medplum = useMedplum();
  const [queueItems, setQueueItems] = useState<QueueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentTime, setCurrentTime] = useState(new Date());
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);

  // Update current time every second
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Fetch queue data
  const fetchQueue = useCallback(async () => {
    try {
      const searchParams: Record<string, string> = {
        class: 'AMB',
        'status:not': 'finished,cancelled',
        _count: '100',
        _sort: '-_lastUpdated',
      };

      if (department) {
        searchParams['location'] = department;
      }

      const encounters = await medplum.searchResources('Encounter', searchParams);
      const items: QueueItem[] = [];

      for (const encounter of encounters) {
        // Get patient info
        let patientName = 'Unknown';
        let patientInitials = 'XX';
        if (encounter.subject?.reference) {
          try {
            const patient = await medplum.readReference(encounter.subject as Reference<Patient>);
            if (patient && 'name' in patient && patient.name?.[0]) {
              patientName = formatHumanName(patient.name[0]);
              // Get initials
              const given = patient.name[0].given?.[0] || '';
              const family = patient.name[0].family || '';
              patientInitials = `${given.charAt(0)}${family.charAt(0)}`.toUpperCase() || 'XX';
            }
          } catch {
            // Ignore
          }
        }

        // Get practitioner/doctor info
        let doctorName = 'Unassigned';
        let roomNumber = '';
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
            // Ignore
          }
        }

        // Get room from location if available
        if (encounter.location?.[0]?.location?.display) {
          roomNumber = encounter.location[0].location.display;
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

        // Calculate status and wait time
        const status: 'waiting' | 'in-progress' =
          encounter.status === 'in-progress' ? 'in-progress' : 'waiting';

        const startTime = checkInTime || encounter.period?.start;
        const waitTime = startTime
          ? Math.floor((Date.now() - new Date(startTime).getTime()) / 60000)
          : 0;

        items.push({
          id: encounter.id as string,
          queueNumber,
          patientInitials,
          patientName,
          doctorName,
          roomNumber,
          status,
          priority,
          waitTime,
        });
      }

      // Sort: in-progress first, then by priority, then by queue number
      const priorityOrder: Record<TriageLevel, number> = {
        red: 0,
        orange: 1,
        yellow: 2,
        green: 3,
        blue: 4,
      };

      items.sort((a, b) => {
        if (a.status !== b.status) {
          return a.status === 'in-progress' ? -1 : 1;
        }
        if (priorityOrder[a.priority] !== priorityOrder[b.priority]) {
          return priorityOrder[a.priority] - priorityOrder[b.priority];
        }
        return a.queueNumber - b.queueNumber;
      });

      setQueueItems(items);
      setLastUpdate(new Date());
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoading(false);
    }
  }, [medplum, department]);

  // Initial fetch and auto-refresh
  useEffect(() => {
    fetchQueue();
    const interval = setInterval(fetchQueue, refreshInterval * 1000);
    return () => clearInterval(interval);
  }, [fetchQueue, refreshInterval]);

  // Get now serving (in-progress) and waiting items
  const nowServing = queueItems.filter((q) => q.status === 'in-progress').slice(0, nowServingCount);
  const waitingQueue = queueItems.filter((q) => q.status === 'waiting').slice(0, queueListCount);
  const totalWaiting = queueItems.filter((q) => q.status === 'waiting').length;

  // Format time
  const formatTime = (date: Date): string => {
    return date.toLocaleTimeString('en-NG', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    });
  };

  const formatDate = (date: Date): string => {
    return date.toLocaleDateString('en-NG', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  };

  // Priority colors
  const getPriorityColor = (priority: TriageLevel): string => {
    const colors: Record<TriageLevel, string> = {
      red: 'red',
      orange: 'orange',
      yellow: 'yellow',
      green: 'green',
      blue: 'blue',
    };
    return colors[priority];
  };

  if (loading) {
    return (
      <Center h="100vh" bg="dark.8">
        <Stack align="center" gap="md">
          <Loader size="xl" color="white" />
          <Text size="xl" c="white">
            Loading queue...
          </Text>
        </Stack>
      </Center>
    );
  }

  return (
    <Box
      style={{
        minHeight: '100vh',
        background: 'linear-gradient(135deg, #1a1b1e 0%, #2c2e33 100%)',
        padding: 'var(--mantine-spacing-xl)',
      }}
    >
      <Stack gap="xl">
        {/* Header */}
        <Paper
          p="lg"
          radius="lg"
          style={{
            background: 'linear-gradient(90deg, #228be6 0%, #1971c2 100%)',
          }}
        >
          <Group justify="space-between" align="center">
            <Stack gap={4}>
              {facilityName && (
                <Text size="lg" c="white" opacity={0.9}>
                  {facilityName}
                </Text>
              )}
              <Title order={1} c="white" style={{ fontSize: '2.5rem' }}>
                {title}
              </Title>
            </Stack>
            <Stack align="flex-end" gap={0}>
              <Text size="xl" c="white" fw={700} style={{ fontSize: '2rem' }}>
                {formatTime(currentTime)}
              </Text>
              <Text size="md" c="white" opacity={0.8}>
                {formatDate(currentTime)}
              </Text>
            </Stack>
          </Group>
        </Paper>

        <Grid gutter="xl">
          {/* Now Serving Section */}
          <Grid.Col span={{ base: 12, lg: 5 }}>
            <Card
              padding="xl"
              radius="lg"
              style={{
                background: 'linear-gradient(135deg, #40c057 0%, #2f9e44 100%)',
                minHeight: 400,
              }}
            >
              <Stack gap="lg">
                <Group gap="sm">
                  <IconStethoscope size={32} color="white" />
                  <Title order={2} c="white">
                    Now Serving
                  </Title>
                </Group>

                {nowServing.length === 0 ? (
                  <Center py="xl">
                    <Text size="xl" c="white" opacity={0.8}>
                      No patients being served
                    </Text>
                  </Center>
                ) : (
                  <Stack gap="md">
                    {nowServing.map((item) => (
                      <Paper
                        key={item.id}
                        p="lg"
                        radius="md"
                        style={{ backgroundColor: 'rgba(255,255,255,0.95)' }}
                      >
                        <Group justify="space-between" align="center">
                          <Group gap="md">
                            <Badge
                              size="xl"
                              radius="md"
                              color={getPriorityColor(item.priority)}
                              variant="filled"
                              style={{ fontSize: '1.5rem', padding: '1rem 1.5rem' }}
                            >
                              {item.queueNumber || '—'}
                            </Badge>
                            <Stack gap={2}>
                              <Text size="xl" fw={700}>
                                {showPatientNames ? item.patientName : item.patientInitials}
                              </Text>
                              {item.roomNumber && (
                                <Text size="md" c="dimmed">
                                  {item.roomNumber}
                                </Text>
                              )}
                            </Stack>
                          </Group>
                          <Stack gap={2} align="flex-end">
                            <Text size="lg" c="dimmed">
                              {item.doctorName}
                            </Text>
                          </Stack>
                        </Group>
                      </Paper>
                    ))}
                  </Stack>
                )}
              </Stack>
            </Card>
          </Grid.Col>

          {/* Waiting Queue Section */}
          <Grid.Col span={{ base: 12, lg: 7 }}>
            <Card padding="xl" radius="lg" bg="dark.6" style={{ minHeight: 400 }}>
              <Stack gap="lg">
                <Group justify="space-between">
                  <Group gap="sm">
                    <IconUsers size={28} color="var(--mantine-color-blue-4)" />
                    <Title order={2} c="white">
                      Waiting
                    </Title>
                  </Group>
                  <Badge size="xl" color="blue" variant="light" radius="md">
                    {totalWaiting} patient{totalWaiting !== 1 ? 's' : ''}
                  </Badge>
                </Group>

                {waitingQueue.length === 0 ? (
                  <Center py="xl">
                    <Text size="xl" c="dimmed">
                      No patients waiting
                    </Text>
                  </Center>
                ) : (
                  <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
                    {waitingQueue.map((item, index) => (
                      <Paper
                        key={item.id}
                        p="md"
                        radius="md"
                        style={{
                          backgroundColor: 'rgba(255,255,255,0.05)',
                          borderLeft: `4px solid var(--mantine-color-${getPriorityColor(item.priority)}-6)`,
                        }}
                      >
                        <Group justify="space-between" align="center">
                          <Group gap="md">
                            <Text
                              size="xl"
                              fw={700}
                              c="white"
                              style={{ minWidth: 50, textAlign: 'center' }}
                            >
                              {item.queueNumber || index + 1}
                            </Text>
                            <Stack gap={2}>
                              <Text size="lg" c="white" fw={500}>
                                {showPatientNames ? item.patientName : item.patientInitials}
                              </Text>
                              <Text size="sm" c="dimmed">
                                {item.doctorName}
                              </Text>
                            </Stack>
                          </Group>
                          <Group gap="xs">
                            <IconClock size={16} color="var(--mantine-color-gray-5)" />
                            <Text size="sm" c="dimmed">
                              {item.waitTime}m
                            </Text>
                          </Group>
                        </Group>
                      </Paper>
                    ))}
                  </SimpleGrid>
                )}

                {totalWaiting > queueListCount && (
                  <Text size="md" c="dimmed" ta="center">
                    + {totalWaiting - queueListCount} more waiting
                  </Text>
                )}
              </Stack>
            </Card>
          </Grid.Col>
        </Grid>

        {/* Footer */}
        <Group justify="space-between" px="md">
          <Group gap="xl">
            <Group gap="xs">
              <Badge color="red" size="sm" variant="filled" />
              <Text size="sm" c="dimmed">
                Emergency
              </Text>
            </Group>
            <Group gap="xs">
              <Badge color="orange" size="sm" variant="filled" />
              <Text size="sm" c="dimmed">
                Urgent
              </Text>
            </Group>
            <Group gap="xs">
              <Badge color="yellow" size="sm" variant="filled" />
              <Text size="sm" c="dimmed">
                Priority
              </Text>
            </Group>
            <Group gap="xs">
              <Badge color="green" size="sm" variant="filled" />
              <Text size="sm" c="dimmed">
                Standard
              </Text>
            </Group>
          </Group>
          <Group gap="xs">
            <IconUser size={16} color="var(--mantine-color-gray-5)" />
            <Text size="sm" c="dimmed">
              Last updated: {lastUpdate ? formatTime(lastUpdate) : '—'}
            </Text>
          </Group>
        </Group>
      </Stack>
    </Box>
  );
}
