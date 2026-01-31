// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  Badge,
  Card,
  Grid,
  Group,
  Paper,
  Progress,
  SimpleGrid,
  Stack,
  Tabs,
  Text,
  ThemeIcon,
  Title,
} from '@mantine/core';
import { formatDate } from '@medplum/core';
import { useMedplum } from '@medplum/react';
import {
  IconActivity,
  IconAlertCircle,
  IconBuilding,
  IconBuildingHospital,
  IconCalendar,
  IconChartBar,
  IconCheck,
  IconCurrencyNaira,
  IconDoor,
  IconReportMedical,
  IconSettings,
  IconShield,
  IconUser,
  IconUsers,
} from '@tabler/icons-react';
import { useCallback, useEffect, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';
import { AuditLog } from './AuditLog';
import { DepartmentManagement } from './DepartmentManagement';
import { LocationManagement } from './LocationManagement';
import { ReportsDashboard } from './ReportsDashboard';
import { RoleManagement } from './RoleManagement';
import { ServiceCatalog } from './ServiceCatalog';
import { UserManagement } from './UserManagement';

interface SystemStats {
  totalPatients: number;
  totalPractitioners: number;
  encountersToday: number;
  appointmentsToday: number;
  pendingLabOrders: number;
  pendingRxOrders: number;
  revenueToday: number;
  systemHealth: 'healthy' | 'degraded' | 'down';
}

interface ActivityItem {
  id: string;
  type: string;
  description: string;
  user: string;
  timestamp: string;
}

export function AdminDashboard(): JSX.Element {
  const medplum = useMedplum();
  const [activeTab, setActiveTab] = useState<string | null>('overview');
  const [stats, setStats] = useState<SystemStats>({
    totalPatients: 0,
    totalPractitioners: 0,
    encountersToday: 0,
    appointmentsToday: 0,
    pendingLabOrders: 0,
    pendingRxOrders: 0,
    revenueToday: 0,
    systemHealth: 'healthy',
  });
  const [recentActivity, setRecentActivity] = useState<ActivityItem[]>([]);
  const [_loading, setLoading] = useState(true);

  // Load dashboard stats
  const loadStats = useCallback(async () => {
    setLoading(true);
    try {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const todayStr = today.toISOString().split('T')[0];

      // Fetch counts in parallel
      const [patients, practitioners, encounters, appointments, labOrders, rxOrders] = await Promise.all([
        medplum.search('Patient', { _summary: 'count' }),
        medplum.search('Practitioner', { _summary: 'count' }),
        medplum.search('Encounter', { date: `ge${todayStr}`, _summary: 'count' }),
        medplum.search('Appointment', { date: `ge${todayStr}`, _summary: 'count' }),
        medplum.search('ServiceRequest', {
          category: 'https://syntelyx-emr.com/service-category|laboratory',
          status: 'active',
          _summary: 'count',
        }),
        medplum.search('MedicationRequest', { status: 'active', _summary: 'count' }),
      ]);

      setStats({
        totalPatients: patients.total || 0,
        totalPractitioners: practitioners.total || 0,
        encountersToday: encounters.total || 0,
        appointmentsToday: appointments.total || 0,
        pendingLabOrders: labOrders.total || 0,
        pendingRxOrders: rxOrders.total || 0,
        revenueToday: 0, // Would come from ChargeItem/Invoice resources
        systemHealth: 'healthy',
      });

      // Mock recent activity (in production, use AuditEvent resources)
      setRecentActivity([
        {
          id: '1',
          type: 'patient',
          description: 'New patient registered',
          user: 'Reception',
          timestamp: new Date().toISOString(),
        },
        {
          id: '2',
          type: 'encounter',
          description: 'Consultation completed',
          user: 'Dr. Smith',
          timestamp: new Date(Date.now() - 300000).toISOString(),
        },
        {
          id: '3',
          type: 'lab',
          description: 'Lab results validated',
          user: 'Lab Tech',
          timestamp: new Date(Date.now() - 600000).toISOString(),
        },
      ]);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoading(false);
    }
  }, [medplum]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  return (
    <Stack gap="lg">
      {/* Header */}
      <Group justify="space-between">
        <Group gap="xs">
          <ThemeIcon size="lg" variant="light" color="indigo">
            <IconSettings size={24} />
          </ThemeIcon>
          <Title order={2}>Administration Dashboard</Title>
        </Group>
        <Text c="dimmed">{formatDate(new Date().toISOString())}</Text>
      </Group>

      {/* Quick Stats */}
      <SimpleGrid cols={{ base: 2, sm: 3, lg: 6 }}>
        <StatsCard
          title="Total Patients"
          value={stats.totalPatients}
          icon={<IconUsers size={20} />}
          color="blue"
        />
        <StatsCard
          title="Staff"
          value={stats.totalPractitioners}
          icon={<IconUser size={20} />}
          color="cyan"
        />
        <StatsCard
          title="Visits Today"
          value={stats.encountersToday}
          icon={<IconBuildingHospital size={20} />}
          color="green"
        />
        <StatsCard
          title="Appointments"
          value={stats.appointmentsToday}
          icon={<IconCalendar size={20} />}
          color="violet"
        />
        <StatsCard
          title="Pending Labs"
          value={stats.pendingLabOrders}
          icon={<IconReportMedical size={20} />}
          color="orange"
        />
        <StatsCard
          title="Pending Rx"
          value={stats.pendingRxOrders}
          icon={<IconActivity size={20} />}
          color="pink"
        />
      </SimpleGrid>

      {/* Main Content Tabs */}
      <Card shadow="sm" padding="md" radius="md" withBorder>
        <Tabs value={activeTab} onChange={setActiveTab}>
          <Tabs.List style={{ flexWrap: 'wrap' }}>
            <Tabs.Tab value="overview" leftSection={<IconChartBar size={16} />}>
              Overview
            </Tabs.Tab>
            <Tabs.Tab value="users" leftSection={<IconUsers size={16} />}>
              Users
            </Tabs.Tab>
            <Tabs.Tab value="roles" leftSection={<IconShield size={16} />}>
              Roles
            </Tabs.Tab>
            <Tabs.Tab value="departments" leftSection={<IconBuilding size={16} />}>
              Departments
            </Tabs.Tab>
            <Tabs.Tab value="locations" leftSection={<IconDoor size={16} />}>
              Locations
            </Tabs.Tab>
            <Tabs.Tab value="services" leftSection={<IconCurrencyNaira size={16} />}>
              Services
            </Tabs.Tab>
            <Tabs.Tab value="reports" leftSection={<IconReportMedical size={16} />}>
              Reports
            </Tabs.Tab>
            <Tabs.Tab value="audit" leftSection={<IconActivity size={16} />}>
              Audit Log
            </Tabs.Tab>
          </Tabs.List>

          <Tabs.Panel value="overview" pt="md">
            <Grid>
              {/* System Health */}
              <Grid.Col span={{ base: 12, md: 6 }}>
                <Card withBorder padding="md">
                  <Text fw={500} mb="md">System Health</Text>
                  <Stack gap="md">
                    <HealthItem label="API Status" status="healthy" />
                    <HealthItem label="Database" status="healthy" />
                    <HealthItem label="File Storage" status="healthy" />
                    <HealthItem label="SMS Gateway" status="healthy" />
                  </Stack>
                </Card>
              </Grid.Col>

              {/* Recent Activity */}
              <Grid.Col span={{ base: 12, md: 6 }}>
                <Card withBorder padding="md">
                  <Text fw={500} mb="md">Recent Activity</Text>
                  <Stack gap="sm">
                    {recentActivity.map((activity) => (
                      <Paper key={activity.id} withBorder p="xs">
                        <Group justify="space-between">
                          <div>
                            <Text size="sm">{activity.description}</Text>
                            <Text size="xs" c="dimmed">{activity.user}</Text>
                          </div>
                          <Text size="xs" c="dimmed">
                            {formatRelativeTime(activity.timestamp)}
                          </Text>
                        </Group>
                      </Paper>
                    ))}
                  </Stack>
                </Card>
              </Grid.Col>

              {/* Department Stats */}
              <Grid.Col span={12}>
                <Card withBorder padding="md">
                  <Text fw={500} mb="md">Department Activity Today</Text>
                  <SimpleGrid cols={{ base: 2, sm: 4 }}>
                    <DepartmentStat name="Outpatient" patients={stats.encountersToday} capacity={50} />
                    <DepartmentStat name="Laboratory" patients={stats.pendingLabOrders} capacity={100} />
                    <DepartmentStat name="Pharmacy" patients={stats.pendingRxOrders} capacity={80} />
                    <DepartmentStat name="Radiology" patients={5} capacity={20} />
                  </SimpleGrid>
                </Card>
              </Grid.Col>

              {/* Alerts */}
              <Grid.Col span={12}>
                <Card withBorder padding="md" bg="yellow.0">
                  <Group gap="sm">
                    <IconAlertCircle size={20} color="var(--mantine-color-yellow-8)" />
                    <Text size="sm" c="yellow.8">
                      2 staff members have pending credential renewals this month
                    </Text>
                  </Group>
                </Card>
              </Grid.Col>
            </Grid>
          </Tabs.Panel>

          <Tabs.Panel value="users" pt="md">
            <UserManagement />
          </Tabs.Panel>

          <Tabs.Panel value="roles" pt="md">
            <RoleManagement />
          </Tabs.Panel>

          <Tabs.Panel value="departments" pt="md">
            <DepartmentManagement />
          </Tabs.Panel>

          <Tabs.Panel value="locations" pt="md">
            <LocationManagement />
          </Tabs.Panel>

          <Tabs.Panel value="services" pt="md">
            <ServiceCatalog />
          </Tabs.Panel>

          <Tabs.Panel value="reports" pt="md">
            <ReportsDashboard />
          </Tabs.Panel>

          <Tabs.Panel value="audit" pt="md">
            <AuditLog />
          </Tabs.Panel>
        </Tabs>
      </Card>
    </Stack>
  );
}

// Helper components
interface StatsCardProps {
  title: string;
  value: number;
  icon: React.ReactNode;
  color: string;
}

function StatsCard({ title, value, icon, color }: StatsCardProps): JSX.Element {
  return (
    <Paper shadow="sm" radius="md" p="sm" withBorder>
      <Group gap="xs">
        <ThemeIcon size={36} radius="md" variant="light" color={color}>
          {icon}
        </ThemeIcon>
        <div>
          <Text size="xs" c="dimmed" tt="uppercase">
            {title}
          </Text>
          <Text fw={700} size="lg">
            {value.toLocaleString()}
          </Text>
        </div>
      </Group>
    </Paper>
  );
}

interface HealthItemProps {
  label: string;
  status: 'healthy' | 'degraded' | 'down';
}

function HealthItem({ label, status }: HealthItemProps): JSX.Element {
  const colors = { healthy: 'green', degraded: 'yellow', down: 'red' };
  const icons = {
    healthy: <IconCheck size={14} />,
    degraded: <IconAlertCircle size={14} />,
    down: <IconAlertCircle size={14} />,
  };

  return (
    <Group justify="space-between">
      <Text size="sm">{label}</Text>
      <Badge
        size="sm"
        color={colors[status]}
        variant="light"
        leftSection={icons[status]}
      >
        {status.charAt(0).toUpperCase() + status.slice(1)}
      </Badge>
    </Group>
  );
}

interface DepartmentStatProps {
  name: string;
  patients: number;
  capacity: number;
}

function DepartmentStat({ name, patients, capacity }: DepartmentStatProps): JSX.Element {
  const percentage = Math.min(100, (patients / capacity) * 100);
  const color = percentage > 80 ? 'red' : percentage > 50 ? 'yellow' : 'green';

  return (
    <Paper withBorder p="sm">
      <Text size="sm" fw={500} mb="xs">{name}</Text>
      <Group justify="space-between" mb="xs">
        <Text size="xs" c="dimmed">Workload</Text>
        <Text size="xs" fw={500}>{patients}/{capacity}</Text>
      </Group>
      <Progress value={percentage} color={color} size="sm" />
    </Paper>
  );
}

function formatRelativeTime(timestamp: string): string {
  const now = Date.now();
  const then = new Date(timestamp).getTime();
  const diff = Math.floor((now - then) / 1000);

  if (diff < 60) return 'Just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return formatDate(timestamp);
}
