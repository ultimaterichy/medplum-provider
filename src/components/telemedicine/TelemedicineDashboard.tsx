// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  ActionIcon,
  Badge,
  Button,
  Card,
  Grid,
  Group,
  Paper,
  Skeleton,
  Stack,
  Table,
  Tabs,
  Text,
  ThemeIcon,
  Title,
  Tooltip,
} from '@mantine/core';
import { formatDate, formatHumanName, getReferenceString } from '@medplum/core';
import type { Appointment, Encounter, Patient, Practitioner } from '@medplum/fhirtypes';
import { useMedplum, useMedplumProfile } from '@medplum/react';
import {
  IconCalendar,
  IconCheck,
  IconClock,
  IconHistory,
  IconPhone,
  IconPhoneCall,
  IconRefresh,
  IconUser,
  IconUsers,
  IconVideo,
  IconX,
} from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { useNavigate } from 'react-router';
import { showErrorNotification } from '../../utils/notifications';
import type { TelemedicineAppointment } from '../../types/telemedicine';
import { TELEMEDICINE_SERVICE_TYPE } from '../../types/telemedicine';

interface DashboardStats {
  scheduledToday: number;
  inProgress: number;
  completedToday: number;
  waitingPatients: number;
}

export function TelemedicineDashboard(): JSX.Element {
  const medplum = useMedplum();
  const profile = useMedplumProfile() as Practitioner | undefined;
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<string | null>('upcoming');
  const [appointments, setAppointments] = useState<TelemedicineAppointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<DashboardStats>({
    scheduledToday: 0,
    inProgress: 0,
    completedToday: 0,
    waitingPatients: 0,
  });

  const loadAppointments = useCallback(async () => {
    if (!profile?.id) return;

    setLoading(true);
    try {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const todayStr = today.toISOString().split('T')[0];

      const allAppointments = await medplum.searchResources('Appointment', {
        actor: getReferenceString(profile),
        date: `ge${todayStr}`,
        _sort: 'date',
        _count: '100',
      });

      const telemedAppointments = allAppointments.filter((apt) =>
        apt.serviceType?.some((st) =>
          st.coding?.some((c) => c.code === TELEMEDICINE_SERVICE_TYPE.code || c.display?.toLowerCase().includes('tele'))
        )
      );

      const appointmentsWithDetails: TelemedicineAppointment[] = await Promise.all(
        telemedAppointments.map(async (appointment) => {
          const patientRef = appointment.participant?.find((p) => p.actor?.reference?.startsWith('Patient/'));
          const patientId = patientRef?.actor?.reference?.split('/')[1];

          const patient = patientId ? await medplum.readResource('Patient', patientId).catch(() => undefined) : undefined;

          const roomUrl = appointment.extension?.find((e) =>
            e.url?.includes('telemedicine-room-url')
          )?.valueString;

          let status: TelemedicineAppointment['status'] = 'scheduled';
          if (appointment.status === 'cancelled') status = 'cancelled';
          else if (appointment.status === 'noshow') status = 'no-show';
          else if (appointment.status === 'fulfilled') status = 'completed';
          else if (appointment.status === 'checked-in') status = 'waiting';
          else if (appointment.status === 'arrived') status = 'waiting';

          return {
            appointment,
            patient,
            provider: profile,
            status,
            roomConfig: roomUrl
              ? {
                  roomUrl,
                  roomName: `appointment-${appointment.id}`,
                }
              : undefined,
          };
        })
      );

      setAppointments(appointmentsWithDetails);

      const todayAppts = appointmentsWithDetails.filter((a) => a.appointment.start?.startsWith(todayStr));
      setStats({
        scheduledToday: todayAppts.filter((a) => a.status === 'scheduled').length,
        inProgress: todayAppts.filter((a) => a.status === 'in-progress').length,
        completedToday: todayAppts.filter((a) => a.status === 'completed').length,
        waitingPatients: todayAppts.filter((a) => a.status === 'waiting').length,
      });
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoading(false);
    }
  }, [medplum, profile]);

  useEffect(() => {
    loadAppointments();
  }, [loadAppointments]);

  const categorizedAppointments = useMemo(() => {
    const today = new Date().toISOString().split('T')[0];

    return {
      upcoming: appointments.filter(
        (a) => ['scheduled', 'waiting'].includes(a.status) && a.appointment.start?.startsWith(today)
      ),
      inProgress: appointments.filter((a) => a.status === 'in-progress'),
      completed: appointments.filter((a) => a.status === 'completed'),
      future: appointments.filter(
        (a) => a.status === 'scheduled' && !a.appointment.start?.startsWith(today)
      ),
    };
  }, [appointments]);

  const handleStartCall = useCallback(
    (appointment: TelemedicineAppointment) => {
      navigate(`/telemedicine/call/${appointment.appointment.id}`);
    },
    [navigate]
  );

  const handleViewPatient = useCallback(
    (patientId: string) => {
      navigate(`/Patient/${patientId}`);
    },
    [navigate]
  );

  const getStatusBadge = (status: TelemedicineAppointment['status']): JSX.Element => {
    const colors: Record<TelemedicineAppointment['status'], string> = {
      scheduled: 'blue',
      waiting: 'yellow',
      'in-progress': 'green',
      completed: 'gray',
      cancelled: 'red',
      'no-show': 'orange',
    };

    return (
      <Badge color={colors[status]} variant="light" size="sm">
        {status.replace('-', ' ')}
      </Badge>
    );
  };

  if (loading) {
    return (
      <Stack gap="lg">
        <Skeleton height={60} />
        <Grid>
          {[1, 2, 3, 4].map((i) => (
            <Grid.Col key={i} span={{ base: 6, md: 3 }}>
              <Skeleton height={100} />
            </Grid.Col>
          ))}
        </Grid>
        <Skeleton height={400} />
      </Stack>
    );
  }

  return (
    <Stack gap="lg">
      <Group justify="space-between">
        <Group gap="xs">
          <ThemeIcon size="lg" variant="light" color="violet">
            <IconVideo size={24} />
          </ThemeIcon>
          <Title order={2}>Telemedicine</Title>
        </Group>
        <Group>
          <Text c="dimmed">{formatDate(new Date().toISOString())}</Text>
          <Tooltip label="Refresh">
            <ActionIcon variant="light" onClick={loadAppointments}>
              <IconRefresh size={18} />
            </ActionIcon>
          </Tooltip>
        </Group>
      </Group>

      <Grid>
        <Grid.Col span={{ base: 6, md: 3 }}>
          <StatsCard
            title="Scheduled Today"
            value={stats.scheduledToday}
            icon={<IconCalendar size={24} />}
            color="blue"
          />
        </Grid.Col>
        <Grid.Col span={{ base: 6, md: 3 }}>
          <StatsCard
            title="Waiting Now"
            value={stats.waitingPatients}
            icon={<IconUsers size={24} />}
            color="yellow"
          />
        </Grid.Col>
        <Grid.Col span={{ base: 6, md: 3 }}>
          <StatsCard
            title="In Progress"
            value={stats.inProgress}
            icon={<IconPhoneCall size={24} />}
            color="green"
          />
        </Grid.Col>
        <Grid.Col span={{ base: 6, md: 3 }}>
          <StatsCard
            title="Completed Today"
            value={stats.completedToday}
            icon={<IconCheck size={24} />}
            color="gray"
          />
        </Grid.Col>
      </Grid>

      {categorizedAppointments.upcoming.some((a) => a.status === 'waiting') && (
        <Card withBorder bg="yellow.0" p="md">
          <Group justify="space-between">
            <Group>
              <ThemeIcon color="yellow" variant="light" size="lg">
                <IconUsers size={20} />
              </ThemeIcon>
              <div>
                <Text fw={500}>Patients Waiting</Text>
                <Text size="sm" c="dimmed">
                  {categorizedAppointments.upcoming.filter((a) => a.status === 'waiting').length} patient(s) in waiting
                  room
                </Text>
              </div>
            </Group>
            <Button
              color="green"
              leftSection={<IconPhone size={16} />}
              onClick={() => {
                const waitingPatient = categorizedAppointments.upcoming.find((a) => a.status === 'waiting');
                if (waitingPatient) handleStartCall(waitingPatient);
              }}
            >
              Start Next Call
            </Button>
          </Group>
        </Card>
      )}

      <Card withBorder shadow="sm">
        <Tabs value={activeTab} onChange={setActiveTab}>
          <Tabs.List>
            <Tabs.Tab value="upcoming" leftSection={<IconClock size={16} />}>
              Today's Schedule
              {categorizedAppointments.upcoming.length > 0 && (
                <Badge size="xs" ml="xs" color="blue">
                  {categorizedAppointments.upcoming.length}
                </Badge>
              )}
            </Tabs.Tab>
            <Tabs.Tab value="future" leftSection={<IconCalendar size={16} />}>
              Upcoming
              {categorizedAppointments.future.length > 0 && (
                <Badge size="xs" ml="xs" color="gray">
                  {categorizedAppointments.future.length}
                </Badge>
              )}
            </Tabs.Tab>
            <Tabs.Tab value="history" leftSection={<IconHistory size={16} />}>
              Completed
            </Tabs.Tab>
          </Tabs.List>

          <Tabs.Panel value="upcoming" pt="md">
            <AppointmentTable
              appointments={categorizedAppointments.upcoming}
              onStartCall={handleStartCall}
              onViewPatient={handleViewPatient}
              getStatusBadge={getStatusBadge}
              showActions
            />
          </Tabs.Panel>

          <Tabs.Panel value="future" pt="md">
            <AppointmentTable
              appointments={categorizedAppointments.future}
              onStartCall={handleStartCall}
              onViewPatient={handleViewPatient}
              getStatusBadge={getStatusBadge}
            />
          </Tabs.Panel>

          <Tabs.Panel value="history" pt="md">
            <AppointmentTable
              appointments={categorizedAppointments.completed}
              onStartCall={handleStartCall}
              onViewPatient={handleViewPatient}
              getStatusBadge={getStatusBadge}
            />
          </Tabs.Panel>
        </Tabs>
      </Card>
    </Stack>
  );
}

interface StatsCardProps {
  title: string;
  value: number;
  icon: React.ReactNode;
  color: string;
}

function StatsCard({ title, value, icon, color }: StatsCardProps): JSX.Element {
  return (
    <Paper withBorder p="md" radius="md">
      <Group justify="space-between">
        <div>
          <Text size="xs" c="dimmed" tt="uppercase" fw={700}>
            {title}
          </Text>
          <Text fw={700} size="xl">
            {value}
          </Text>
        </div>
        <ThemeIcon size={48} radius="md" variant="light" color={color}>
          {icon}
        </ThemeIcon>
      </Group>
    </Paper>
  );
}

interface AppointmentTableProps {
  appointments: TelemedicineAppointment[];
  onStartCall: (apt: TelemedicineAppointment) => void;
  onViewPatient: (patientId: string) => void;
  getStatusBadge: (status: TelemedicineAppointment['status']) => JSX.Element;
  showActions?: boolean;
}

function AppointmentTable({
  appointments,
  onStartCall,
  onViewPatient,
  getStatusBadge,
  showActions,
}: AppointmentTableProps): JSX.Element {
  if (appointments.length === 0) {
    return (
      <Card withBorder p="xl" ta="center">
        <Stack align="center" gap="sm">
          <IconVideo size={48} color="gray" />
          <Text c="dimmed">No appointments in this category</Text>
        </Stack>
      </Card>
    );
  }

  return (
    <Table striped highlightOnHover>
      <Table.Thead>
        <Table.Tr>
          <Table.Th>Time</Table.Th>
          <Table.Th>Patient</Table.Th>
          <Table.Th>Reason</Table.Th>
          <Table.Th>Status</Table.Th>
          {showActions && <Table.Th>Actions</Table.Th>}
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {appointments.map((apt) => (
          <Table.Tr key={apt.appointment.id}>
            <Table.Td>
              <Text size="sm" fw={500}>
                {apt.appointment.start
                  ? new Date(apt.appointment.start).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : '-'}
              </Text>
              <Text size="xs" c="dimmed">
                {apt.appointment.minutesDuration || 30} min
              </Text>
            </Table.Td>
            <Table.Td>
              <Group gap="xs">
                <ThemeIcon size="sm" variant="light" radius="xl">
                  <IconUser size={12} />
                </ThemeIcon>
                <div>
                  <Text size="sm" fw={500}>
                    {apt.patient?.name?.[0] ? formatHumanName(apt.patient.name[0]) : 'Unknown Patient'}
                  </Text>
                  {apt.patient?.id && (
                    <Text
                      size="xs"
                      c="blue"
                      style={{ cursor: 'pointer' }}
                      onClick={() => onViewPatient(apt.patient!.id!)}
                    >
                      View Profile
                    </Text>
                  )}
                </div>
              </Group>
            </Table.Td>
            <Table.Td>
              <Text size="sm" lineClamp={1}>
                {apt.appointment.description || apt.appointment.serviceType?.[0]?.text || 'Video Consultation'}
              </Text>
            </Table.Td>
            <Table.Td>{getStatusBadge(apt.status)}</Table.Td>
            {showActions && (
              <Table.Td>
                <Group gap="xs">
                  {apt.status === 'waiting' && (
                    <Button
                      size="xs"
                      color="green"
                      leftSection={<IconPhone size={14} />}
                      onClick={() => onStartCall(apt)}
                    >
                      Start Call
                    </Button>
                  )}
                  {apt.status === 'scheduled' && (
                    <Button size="xs" variant="light" leftSection={<IconVideo size={14} />} onClick={() => onStartCall(apt)}>
                      Join
                    </Button>
                  )}
                </Group>
              </Table.Td>
            )}
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );
}
